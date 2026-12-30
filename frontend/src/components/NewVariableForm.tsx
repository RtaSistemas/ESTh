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
  { scope: "theme", label: "Um valor para o tema inteiro", detail: "Fica no começo do theme.xml." },
  {
    scope: "colorScheme",
    label: "Um valor para cada esquema de cores",
    detail: "Todos começam com o valor acima. Para mudar um deles, escolha o esquema e use a aba Variáveis.",
  },
  {
    scope: "fontSize",
    label: "Um valor para cada tamanho de fonte",
    detail: "Todos começam com o valor acima. Para mudar um deles, escolha o tamanho e use a aba Variáveis.",
  },
];

interface NewVariableFormProps {
  /** O valor de partida, quando ele já é o de uma propriedade. */
  value?: string;
  /** O que o tema oferece. */
  scopes: Scope[];
  submitLabel: string;
  /** Devolve a causa quando não deu. */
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
        <span>Nome</span>
        <input
          className="text-input"
          autoFocus
          spellCheck={false}
          placeholder="Por exemplo, mainColor"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="form-field">
        <span>Valor</span>
        <span className="color-field">
          {isColor(value) && (
            <DraftInput
              type="color"
              aria-label="Cor"
              value={`#${value.slice(0, 6)}`}
              onCommit={(text) => setValue(pickColor(text, value))}
            />
          )}
          <input
            className="variable-text"
            aria-label="Valor"
            spellCheck={false}
            placeholder="Uma cor como FF8800, um número, um caminho"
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
          Cancelar
        </button>
        <button className="btn btn-primary" disabled={busy || !name.trim() || !value.trim()}>
          {busy ? "Conferindo o tema…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
