import { useEffect, useRef, useState, type FormEvent } from "react";
import { isMain, type Destination, type Preview, type PreviewOptions } from "../items";
import { DestinationList } from "./DestinationList";

export type OptionKind = Exclude<keyof PreviewOptions, "system">;
export type Creation =
  | { kind: OptionKind; name: string; label: string; source: string }
  | { kind: "file"; path: string; destination: Destination };

const KINDS = [
  { kind: "variant", label: "Variant", hint: "Another design of the screens, which the user selects in the ES-DE menu." },
  { kind: "colorScheme", label: "Colors", hint: "Another set of values for the variables of the theme." },
  { kind: "aspectRatio", label: "Screen", hint: "Another aspect ratio. ES-DE accepts only those in this list." },
  { kind: "fontSize", label: "Font", hint: "Another font size. ES-DE accepts only those in this list." },
  { kind: "file", label: "File", hint: "A file without elements, to divide the theme into smaller parts." },
] as const;

interface CreateDialogProps {
  preview: Preview;
  /** Returns the cause when it fails. */
  onCreate: (creation: Creation) => Promise<string | null>;
  onClose: () => void;
}

/** Creates a theme option, empty or as a copy of another one, or a file. */
export function CreateDialog({ preview, onCreate, onClose }: CreateDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [kind, setKind] = useState<(typeof KINDS)[number]["kind"]>("variant");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create(creation: Creation) {
    setBusy(true);
    setError(await onCreate(creation));
    setBusy(false);
  }
  const shared = { busy, error, onCreate: create, onCancel: () => dialog.current?.close() };

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="create-title" onClose={onClose}>
      <h2 id="create-title">Create a part of the theme</h2>
      <div className="segmented" role="group" aria-label="What to create">
        {KINDS.map((each) => (
          <button
            key={each.kind}
            aria-pressed={each.kind === kind}
            onClick={() => {
              setKind(each.kind);
              setError(null);
            }}
          >
            {each.label}
          </button>
        ))}
      </div>
      <p>{KINDS.find((each) => each.kind === kind)!.hint}</p>
      {kind === "file" ? (
        <FileForm destinations={preview.destinations ?? []} {...shared} />
      ) : (
        <OptionForm key={kind} kind={kind} preview={preview} {...shared} />
      )}
    </dialog>
  );
}

interface FormProps {
  busy: boolean;
  error: string | null;
  onCreate: (creation: Creation) => void;
  onCancel: () => void;
}

function Actions({ busy, error, onCancel, disabled }: Omit<FormProps, "onCreate"> & { disabled: boolean }) {
  return (
    <>
      {error && (
        <p className="dialog-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={disabled || busy}>
          {busy ? "Checking the theme…" : "Create"}
        </button>
      </div>
    </>
  );
}

const plain = (names: string[]) => names.map((name) => ({ name, displayName: name }));

function OptionForm({ kind, preview, onCreate, ...actions }: FormProps & { kind: OptionKind; preview: Preview }) {
  const { options, selected } = preview;
  const { existing, unused } = {
    variant: { existing: options.variants, unused: null },
    colorScheme: { existing: options.colorSchemes, unused: null },
    fontSize: { existing: plain(options.fontSizes), unused: options.unusedFontSizes ?? [] },
    aspectRatio: { existing: plain(options.aspectRatios), unused: options.unusedAspectRatios ?? [] },
  }[kind];
  const [name, setName] = useState(unused?.[0] ?? "");
  const [label, setLabel] = useState("");
  const [source, setSource] = useState(selected[kind]);

  function submit(event: FormEvent) {
    event.preventDefault();
    onCreate({ kind, name: name.trim(), label: label.trim(), source });
  }

  return (
    <form className="create-form" onSubmit={submit}>
      <label className="form-field">
        <span>Name</span>
        {unused ? (
          <select className="select-input" value={name} onChange={(e) => setName(e.target.value)}>
            {unused.map((each) => (
              <option key={each}>{each}</option>
            ))}
          </select>
        ) : (
          <input
            className="text-input"
            autoFocus
            spellCheck={false}
            placeholder="No spaces, for example big-list"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </label>
      {!unused && (
        <label className="form-field">
          <span>Label</span>
          <input
            className="text-input"
            placeholder="As shown in the ES-DE menu"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
      )}
      <label className="form-field">
        <span>Start</span>
        <select className="select-input" value={source} onChange={(e) => setSource(e.target.value)}>
          {existing.map((each) => (
            <option key={each.name} value={each.name}>
              With a copy of {each.displayName}
            </option>
          ))}
          <option value="">Empty</option>
        </select>
      </label>
      <p className="variables-note">
        {source
          ? "The copy is independent in the blocks of the theme. Both use the same file if a block includes one."
          : "It has only what the theme shows with all options. Use Add element to put more in it."}
      </p>
      <Actions {...actions} disabled={!name.trim()} />
    </form>
  );
}

function FileForm({ destinations, onCreate, ...actions }: FormProps & { destinations: Destination[] }) {
  const [path, setPath] = useState("");
  const [destination, setDestination] = useState(destinations.find(isMain) ?? null);

  function submit(event: FormEvent) {
    event.preventDefault();
    onCreate({ kind: "file", path: path.trim(), destination: destination! });
  }

  return (
    <form className="create-form" onSubmit={submit}>
      <label className="form-field">
        <span>Path</span>
        <input
          className="text-input"
          autoFocus
          spellCheck={false}
          placeholder="For example, parts/clock.xml"
          value={path}
          onChange={(e) => setPath(e.target.value)}
        />
      </label>
      <p className="type-title">When ES-DE reads the file</p>
      <DestinationList destinations={destinations} chosen={destination} onChoose={setDestination} />
      <Actions {...actions} disabled={!path.trim() || !destination} />
    </form>
  );
}
