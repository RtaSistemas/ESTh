import { useEffect, useRef } from "react";
import { locationOf, type Variable } from "../variables";

interface VariableDialogProps {
  property: string;
  element: string;
  /** From the variable nearest to the value to the farthest. */
  chain: Array<{ variable: Variable; uses: number }>;
  /** The other variables that the same change needs. */
  others?: string[];
  /** One answer for all: change the variables, or only the values. */
  onChooseAll?: (changesVariables: boolean) => void;
  /** The name of the variable to change, or null to change only this value. */
  onChoose: (name: string | null) => void;
  onCancel: () => void;
}

/** Change the variable, in all places, or only the value that uses it? */
export function VariableDialog({ property, element, chain, others = [], onChoose, onChooseAll, onCancel }: VariableDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);

  const cancel = (
    <div className="dialog-actions">
      <span />
      <button className="btn" onClick={() => dialog.current?.close()}>
        Cancel
      </button>
    </div>
  );

  if (others.length && onChooseAll) {
    return (
      <dialog ref={dialog} className="dialog variable-dialog" aria-labelledby="variable-title" onClose={onCancel}>
        <h2 id="variable-title">These values come from variables</h2>
        <p>
          The change uses {others.length + 1} variables: <code>{[chain[0].variable.name, ...others].join(", ")}</code>. Where to
          change all of them?
        </p>
        <button className="btn" onClick={() => onChooseAll(true)}>
          <strong>Change the variables</strong>
          <span>Changes all places that use them.</span>
        </button>
        <button className="btn" onClick={() => onChooseAll(false)}>
          <strong>Change only here</strong>
          <span>The values become fixed and stop following the variables, also in the other color schemes.</span>
        </button>
        {cancel}
      </dialog>
    );
  }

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
      {cancel}
    </dialog>
  );
}
