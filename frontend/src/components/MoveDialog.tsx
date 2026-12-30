import { useEffect, useRef, useState } from "react";
import type { Destination } from "../items";
import { DestinationList } from "./DestinationList";

/** What the backend answered: the change, ready but not made yet. */
export interface MoveResult {
  /** Properties that get another value in the new place. */
  changed: string[];
  apply: () => void;
}

interface MoveDialogProps {
  name: string;
  destinations: Destination[];
  /** Blocks that do not apply to the chosen options. */
  others: Destination[];
  onPrepare: (destination: Destination, copy: boolean) => Promise<MoveResult>;
  onClose: () => void;
}

/** Takes an element to another place in the theme, or creates a copy of it there. */
export function MoveDialog({ name, destinations, others, onPrepare, onClose }: MoveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [chosen, setChosen] = useState<Destination | null>(destinations.length + others.length === 1 ? destinations[0] : null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<(MoveResult & { copy: boolean }) | null>(null);
  const [busy, setBusy] = useState(false);

  function choose(destination: Destination) {
    setChosen(destination);
    setError(null);
    setPending(null);
  }

  async function prepare(copy: boolean) {
    setBusy(true);
    setError(null);
    try {
      const result = await onPrepare(chosen!, copy);
      if (result.changed.length) setPending({ ...result, copy });
      else result.apply();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
    setBusy(false);
  }

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="move-title" onClose={onClose}>
      <h2 id="move-title">Move or copy {name}</h2>
      <p>This changes the place where the element is written, not its position on the screen.</p>
      <p className="type-title">Places that are on the screen now</p>
      <DestinationList destinations={destinations} chosen={chosen} onChoose={choose} />
      {others.length > 0 && (
        <>
          <p className="type-title">Other variants and aspect ratios</p>
          <DestinationList destinations={others} chosen={chosen} onChoose={choose} />
        </>
      )}
      {chosen && others.includes(chosen) && (
        <p className="dialog-warning">
          This place does not apply to the chosen options. To see the element there, change the option above the canvas.
        </p>
      )}
      {pending && (
        <p className="dialog-warning" role="alert">
          In this place, these properties get another value: {pending.changed.join(", ")}. This occurs when a variable or
          another definition has another value there.
        </p>
      )}
      {error && (
        <p className="dialog-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        {pending ? (
          <button className="btn btn-primary" onClick={pending.apply}>
            {pending.copy ? "Copy anyway" : "Move anyway"}
          </button>
        ) : (
          <>
            <button className="btn" disabled={!chosen || busy} onClick={() => prepare(true)}>
              Copy
            </button>
            <button className="btn btn-primary" disabled={!chosen || busy} onClick={() => prepare(false)}>
              Move
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
