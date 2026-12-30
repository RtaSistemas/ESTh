import { useEffect, useRef, useState } from "react";
import type { Destination } from "../items";
import { DestinationList } from "./DestinationList";

/** O que o backend respondeu: a mudança pronta, que ainda não foi feita. */
export interface MoveResult {
  /** Propriedades que ficam com outro valor no lugar novo. */
  changed: string[];
  apply: () => void;
}

interface MoveDialogProps {
  name: string;
  destinations: Destination[];
  /** Blocos que não valem para as opções escolhidas. */
  others: Destination[];
  onPrepare: (destination: Destination, copy: boolean) => Promise<MoveResult>;
  onClose: () => void;
}

/** Leva um elemento para outro lugar do tema, ou cria uma cópia dele lá. */
export function MoveDialog({ name, destinations, others, onPrepare, onClose }: MoveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [chosen, setChosen] = useState<Destination | null>(null);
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
      <h2 id="move-title">Mover ou copiar {name}</h2>
      <p>Isto muda o lugar em que o elemento está gravado, e não a posição dele na tela.</p>
      <p className="type-title">Lugares que estão na tela agora</p>
      <DestinationList destinations={destinations} chosen={chosen} onChoose={choose} />
      {others.length > 0 && (
        <>
          <p className="type-title">Outras variantes e proporções</p>
          <DestinationList destinations={others} chosen={chosen} onChoose={choose} />
        </>
      )}
      {chosen && others.includes(chosen) && (
        <p className="dialog-warning">
          Este lugar não vale para as opções escolhidas. Para ver o elemento lá, mude a opção acima do canvas.
        </p>
      )}
      {pending && (
        <p className="dialog-warning" role="alert">
          Neste lugar, estas propriedades ficam com outro valor: {pending.changed.join(", ")}. Isso acontece quando uma
          variável ou outra definição vale outra coisa lá.
        </p>
      )}
      {error && (
        <p className="dialog-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancelar
        </button>
        {pending ? (
          <button className="btn btn-primary" onClick={pending.apply}>
            {pending.copy ? "Copiar mesmo assim" : "Mover mesmo assim"}
          </button>
        ) : (
          <>
            <button className="btn" disabled={!chosen || busy} onClick={() => prepare(true)}>
              Copiar
            </button>
            <button className="btn btn-primary" disabled={!chosen || busy} onClick={() => prepare(false)}>
              Mover
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
