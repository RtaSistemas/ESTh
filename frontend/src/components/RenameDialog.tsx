import { useEffect, useRef, useState, type FormEvent } from "react";

interface RenameDialogProps {
  name: string;
  /** Returns the cause when the name is not correct. */
  onRename: (name: string) => Promise<string | null>;
  onClose: () => void;
}

export function RenameDialog({ name, onRename, onClose }: RenameDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [text, setText] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(await onRename(text.trim()));
    setBusy(false);
  }

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="rename-title" onClose={onClose}>
      <h2 id="rename-title">Rename {name}</h2>
      <p>The name changes in all the variants and files of the theme, also in those that are not on the screen now. An element with this name in the other view does not change, unless one block of the theme defines the two.</p>
      <form onSubmit={submit}>
        <input
          className="text-input"
          aria-label="New name"
          autoFocus
          value={text}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setText(e.target.value)}
        />
        {error && (
          <p className="dialog-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy || !text.trim() || text.trim() === name}>
            Rename
          </button>
        </div>
      </form>
    </dialog>
  );
}
