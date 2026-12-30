import { useEffect, useRef } from "react";
import { locationOf, type Variable } from "../variables";

interface VariableDialogProps {
  property: string;
  element: string;
  /** Da variável mais próxima do valor à mais distante. */
  chain: Array<{ variable: Variable; uses: number }>;
  /** O nome da variável a mudar, ou null para mudar só este valor. */
  onChoose: (name: string | null) => void;
  onCancel: () => void;
}

/** Mudar a variável, em todos os lugares, ou só o valor que a usa? */
export function VariableDialog({ property, element, chain, onChoose, onCancel }: VariableDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog ref={dialog} className="folder-dialog variable-dialog" aria-labelledby="variable-title" onClose={onCancel}>
      <h2 id="variable-title">Este valor vem de uma variável</h2>
      <p>
        <code>{property}</code> de <code>{element}</code> usa <code>{chain[0].variable.name}</code>. Onde mudar?
      </p>
      {chain.map(({ variable, uses }) => (
        <button key={variable.name} className="btn" disabled={variable.place === null} onClick={() => onChoose(variable.name)}>
          <strong>Mudar {variable.name}</strong>
          <span>
            Muda em todos os lugares que a usam ({uses} {uses === 1 ? "valor" : "valores"} neste preview). Fica em{" "}
            {locationOf(variable)}.
          </span>
        </button>
      ))}
      <button className="btn" onClick={() => onChoose(null)}>
        <strong>Mudar só aqui</strong>
        <span>O valor fica fixo e deixa de acompanhar a variável, também nos outros esquemas de cores.</span>
      </button>
      <div className="folder-actions">
        <span />
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancelar
        </button>
      </div>
    </dialog>
  );
}
