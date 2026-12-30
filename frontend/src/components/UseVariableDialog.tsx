import { useEffect, useRef, useState } from "react";
import { isColor, locationOf, type Variable } from "../variables";
import { Icon } from "./Icon";
import { NewVariableForm, type NewVariable, type Scope } from "./NewVariableForm";

interface UseVariableDialogProps {
  /** Absent to only create a variable. */
  property?: string;
  element?: string;
  /** The current value of the property. */
  value?: string;
  /** Those that are correct for the property. */
  variables: Variable[];
  scopes: Scope[];
  /** Both return the cause when they fail. */
  onUse: (name: string) => Promise<string | null>;
  onCreate: (variable: NewVariable) => Promise<string | null>;
  onClose: () => void;
}

/** Creates a variable, or connects a property to a new or existing variable. */
export function UseVariableDialog(props: UseVariableDialogProps) {
  const { property, element, value, variables, scopes, onUse, onCreate, onClose } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [creates, setCreates] = useState(!property || variables.length === 0);
  const [filter, setFilter] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wanted = filter.trim().toLowerCase();
  const shown = variables.filter(({ name, value: text }) => `${name} ${text}`.toLowerCase().includes(wanted));

  async function use() {
    setBusy(true);
    setError(await onUse(chosen!));
    setBusy(false);
  }

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="use-variable-title" onClose={onClose}>
      <h2 id="use-variable-title">{property ? `Use a variable in ${property}` : "New variable"}</h2>
      <p>
        {property
          ? `${property} of ${element} will follow the variable. A change of the variable changes all places that use it.`
          : "After you create the variable, use the chain button beside a property to connect the two."}
      </p>
      {property && variables.length > 0 && (
        <div className="segmented" role="group" aria-label="Which variable">
          <button aria-pressed={!creates} onClick={() => setCreates(false)}>
            From the theme
          </button>
          <button aria-pressed={creates} onClick={() => setCreates(true)}>
            New
          </button>
        </div>
      )}
      {creates ? (
        <NewVariableForm
          value={value}
          scopes={scopes}
          submitLabel={property ? "Create and use" : "Create"}
          onCreate={onCreate}
          onCancel={() => dialog.current?.close()}
        />
      ) : (
        <>
          <label className="search">
            <Icon name="search" size={14} />
            <input
              type="search"
              aria-label="Search theme variables"
              placeholder="Name or value"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
          <div className="destination-list">
            {shown.map((variable) => (
              <label key={variable.name} className="destination">
                <input
                  type="radio"
                  name="variable"
                  checked={chosen === variable.name}
                  onChange={() => {
                    setChosen(variable.name);
                    setError(null);
                  }}
                />
                <span>
                  <strong>{variable.name}</strong>
                  <small>{locationOf(variable)}</small>
                </span>
                <span className="variable-value">
                  {isColor(variable.value) && <span className="swatch" style={{ background: `#${variable.value}` }} />}
                  {variable.value}
                </span>
              </label>
            ))}
            {shown.length === 0 && <p className="variables-note">No variable with this text.</p>}
          </div>
          {error && (
            <p className="dialog-error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button className="btn" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className="btn btn-primary" disabled={!chosen || busy} onClick={use}>
              {busy ? "Checking the theme…" : "Use"}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
