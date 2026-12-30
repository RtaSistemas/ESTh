import { useEffect, useRef, useState, type FormEvent } from "react";
import { FolderPicker, type FolderList } from "./FolderPicker";
import { TypeIcon } from "./Icon";

const LAYOUTS = [
  { layout: "list", label: "List", icon: "textlist", hint: "Names on the left; image and description on the right." },
  { layout: "carousel", label: "Carousel", icon: "carousel", hint: "A row of covers, with the description below." },
  { layout: "grid", label: "Grid", icon: "grid", hint: "Many covers on the left, with the description on the right." },
] as const;

export interface NewTheme {
  parent: string;
  name: string;
  layout: (typeof LAYOUTS)[number]["layout"];
}

interface NewThemeDialogProps {
  /** Returns the cause when it fails. */
  onCreate: (theme: NewTheme) => Promise<string | null>;
  onClose: () => void;
}

/** The name, the layout and the place of a new theme. */
export function NewThemeDialog({ onCreate, onClose }: NewThemeDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [name, setName] = useState("");
  const [layout, setLayout] = useState<NewTheme["layout"]>("list");
  const [list, setList] = useState<FolderList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const separator = list?.path.includes("\\") ? "\\" : "/";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(await onCreate({ parent: list!.path, name: name.trim(), layout }));
    setBusy(false);
  }

  return (
    <dialog ref={dialog} className="dialog folder-dialog new-theme-dialog" aria-labelledby="new-theme-title" onClose={onClose}>
      <h2 id="new-theme-title">New theme</h2>
      {/* The path below is a form too, and a form cannot be in another one. */}
      <form id="new-theme" onSubmit={submit}>
        <label className="form-field">
          <span>Name</span>
          <input
            className="text-input"
            autoFocus
            spellCheck={false}
            placeholder="For example, my-theme"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      </form>
      <p className="type-title">How the games are shown</p>
      <div className="type-grid" role="group" aria-label="Layout">
        {LAYOUTS.map((each) => (
          <button
            key={each.layout}
            className="type-tile"
            aria-pressed={each.layout === layout}
            title={each.hint}
            onClick={() => setLayout(each.layout)}
          >
            <TypeIcon type={each.icon} size={22} />
            {each.label}
          </button>
        ))}
      </div>
      <p className="variables-note">{LAYOUTS.find((each) => each.layout === layout)!.hint}</p>
      <p className="type-title">Where to make the folder</p>
      <FolderPicker onShow={setList} />
      {error && (
        <p className="dialog-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <span>
          {list?.isTheme
            ? "This folder is a theme. Go to the folder that contains it."
            : list && name.trim() && `${list.path.replace(/[\\/]$/, "")}${separator}${name.trim()}`}
        </span>
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        <button className="btn btn-primary" form="new-theme" disabled={busy || !name.trim() || !list || list.isTheme}>
          Create theme
        </button>
      </div>
    </dialog>
  );
}
