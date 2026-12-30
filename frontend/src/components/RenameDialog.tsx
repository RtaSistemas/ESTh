import { useEffect, useRef, useState, type FormEvent } from "react";

interface RenameDialogProps {
  name: string;
  /** Devolve a causa quando o nome não serve. */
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
      <h2 id="rename-title">Mudar o nome de {name}</h2>
      <p>O nome muda em todo o tema, também nas variantes e nos arquivos que não estão na tela agora.</p>
      <form onSubmit={submit}>
        <input
          className="text-input"
          aria-label="Nome novo"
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
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={busy || !text.trim() || text.trim() === name}>
            Mudar o nome
          </button>
        </div>
      </form>
    </dialog>
  );
}
