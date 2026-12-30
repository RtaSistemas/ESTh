import { useEffect, useRef, useState, type FormEvent } from "react";
import { isMain, type Destination, type Preview, type PreviewOptions } from "../items";
import { DestinationList } from "./DestinationList";

export type OptionKind = Exclude<keyof PreviewOptions, "system">;
export type Creation =
  | { kind: OptionKind; name: string; label: string; source: string }
  | { kind: "file"; path: string; destination: Destination };

const KINDS = [
  { kind: "variant", label: "Variante", hint: "Outro desenho das telas, que a pessoa escolhe no menu do ES-DE." },
  { kind: "colorScheme", label: "Cores", hint: "Outro conjunto de valores para as variáveis do tema." },
  { kind: "aspectRatio", label: "Tela", hint: "Outra proporção de tela. O ES-DE só aceita as desta lista." },
  { kind: "fontSize", label: "Fonte", hint: "Outro tamanho de fonte. O ES-DE só aceita os desta lista." },
  { kind: "file", label: "Arquivo", hint: "Um arquivo sem elementos, para dividir o tema em partes menores." },
] as const;

interface CreateDialogProps {
  preview: Preview;
  /** Devolve a causa quando não deu. */
  onCreate: (creation: Creation) => Promise<string | null>;
  onClose: () => void;
}

/** Cria uma opção do tema, vazia ou como cópia de outra, ou um arquivo. */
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
      <h2 id="create-title">Criar uma parte do tema</h2>
      <div className="segmented" role="group" aria-label="O que criar">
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
          Cancelar
        </button>
        <button className="btn btn-primary" disabled={disabled || busy}>
          {busy ? "Conferindo o tema…" : "Criar"}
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
        <span>Nome</span>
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
            placeholder="Sem espaços, por exemplo big-list"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </label>
      {!unused && (
        <label className="form-field">
          <span>Rótulo</span>
          <input
            className="text-input"
            placeholder="Como aparece no menu do ES-DE"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
      )}
      <label className="form-field">
        <span>Começar</span>
        <select className="select-input" value={source} onChange={(e) => setSource(e.target.value)}>
          {existing.map((each) => (
            <option key={each.name} value={each.name}>
              Com uma cópia de {each.displayName}
            </option>
          ))}
          <option value="">Vazia</option>
        </select>
      </label>
      <p className="variables-note">
        {source
          ? "A cópia é independente nos blocos do tema. Um arquivo que o bloco inclui continua sendo dos dois."
          : "Só tem o que o tema mostra com todas as opções. Use Adicionar elemento para pôr mais."}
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
        <span>Caminho</span>
        <input
          className="text-input"
          autoFocus
          spellCheck={false}
          placeholder="Por exemplo, parts/clock.xml"
          value={path}
          onChange={(e) => setPath(e.target.value)}
        />
      </label>
      <p className="type-title">Quando o ES-DE lê o arquivo</p>
      <DestinationList destinations={destinations} chosen={destination} onChoose={setDestination} />
      <Actions {...actions} disabled={!path.trim() || !destination} />
    </form>
  );
}
