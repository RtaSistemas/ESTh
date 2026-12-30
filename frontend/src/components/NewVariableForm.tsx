import { useState, type FormEvent } from "react";
import { isColor, pickColor } from "../variables";
import { DraftInput } from "./DraftInput";

export type Scope = "theme" | "colorScheme" | "fontSize";
export interface NewVariable {
  name: string;
  value: string;
  scope: Scope;
}

const SCOPES: Array<{ scope: Scope; label: string; detail: string }> = [
  { scope: "theme", label: "One value for the whole theme", detail: "It goes at the start of theme.xml." },
  {
    scope: "colorScheme",
    label: "One value for each color scheme",
    detail: "All start with the value above. To change one of them, select the scheme and use the Variables tab.",
  },
  {
    scope: "fontSize",
    label: "One value for each font size",
    detail: "All start with the value above. To change one of them, select the size and use the Variables tab.",
  },
];

interface NewVariableFormProps {
  /** The starting value, when it is already that of a property. */
  value?: string;
  /** What the theme offers. */
  scopes: Scope[];
  submitLabel: string;
  /** Returns the cause when it fails. */
  onCreate: (variable: NewVariable) => Promise<string | null>;
  onCancel: () => void;
}

export function NewVariableForm({ value: start = "", scopes, submitLabel, onCreate, onCancel }: NewVariableFormProps) {
  const [name, setName] = useState("");
  const [value, setValue] = useState(start);
  const [scope, setScope] = useState<Scope>("theme");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(await onCreate({ name: name.trim(), value: value.trim(), scope }));
    setBusy(false);
  }

  return (
    <form className="variable-form" onSubmit={submit}>
      <label className="form-field">
        <span>Name</span>
        <input
          className="text-input"
          autoFocus
          spellCheck={false}
          placeholder="For example, mainColor"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="form-field">
        <span>Value</span>
        <span className="color-field">
          {isColor(value) && (
            <DraftInput
              type="color"
              aria-label="Color"
              value={`#${value.slice(0, 6)}`}
              onCommit={(text) => setValue(pickColor(text, value))}
            />
          )}
          <input
            className="variable-text"
            aria-label="Value"
            spellCheck={false}
            placeholder="A color such as FF8800, a number, a path"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </span>
      </label>
      {scopes.length > 1 && (
        <div className="destination-list">
          {SCOPES.filter((each) => scopes.includes(each.scope)).map((each) => (
            <label key={each.scope} className="destination">
              <input type="radio" name="scope" checked={each.scope === scope} onChange={() => setScope(each.scope)} />
              <span>
                <strong>{each.label}</strong>
                <small>{each.detail}</small>
              </span>
            </label>
          ))}
        </div>
      )}
      {error && (
        <p className="dialog-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={busy || !name.trim() || !value.trim()}>
          {busy ? "Checking the theme…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
