import { useEffect, useRef } from "react";
import { locationOf, type Variable } from "../variables";

interface VariableDialogProps {
  property: string;
  element: string;
  /** From the variable nearest to the value to the farthest. */
  chain: Array<{ variable: Variable; uses: number }>;
  /** The name of the variable to change, or null to change only this value. */
  onChoose: (name: string | null) => void;
  onCancel: () => void;
}

/** Change the variable, in all places, or only the value that uses it? */
export function VariableDialog({ property, element, chain, onChoose, onCancel }: VariableDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog ref={dialog} className="dialog variable-dialog" aria-labelledby="variable-title" onClose={onCancel}>
      <h2 id="variable-title">This value comes from a variable</h2>
      <p>
        <code>{property}</code> of <code>{element}</code> uses <code>{chain[0].variable.name}</code>. Where to change it?
      </p>
      {chain.map(({ variable, uses }) => (
        <button key={variable.name} className="btn" disabled={variable.place === null} onClick={() => onChoose(variable.name)}>
          <strong>Change {variable.name}</strong>
          <span>
            Changes all places that use it ({uses} {uses === 1 ? "value" : "values"} in this preview). It is in{" "}
            {locationOf(variable)}.
          </span>
        </button>
      ))}
      <button className="btn" onClick={() => onChoose(null)}>
        <strong>Change only here</strong>
        <span>The value becomes fixed and stops following the variable, also in the other color schemes.</span>
      </button>
      <div className="dialog-actions">
        <span />
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
      </div>
    </dialog>
  );
}
