import { useEffect, useRef, useState } from "react";
import { isColor, locationOf, type Variable } from "../variables";
import { Icon } from "./Icon";
import { NewVariableForm, type NewVariable, type Scope } from "./NewVariableForm";

interface UseVariableDialogProps {
  /** Ausente para só criar uma variável. */
  property?: string;
  element?: string;
  /** O valor atual da propriedade. */
  value?: string;
  /** As que servem para a propriedade. */
  variables: Variable[];
  scopes: Scope[];
  /** As duas devolvem a causa quando não deu. */
  onUse: (name: string) => Promise<string | null>;
  onCreate: (variable: NewVariable) => Promise<string | null>;
  onClose: () => void;
}

/** Cria uma variável, ou liga uma propriedade a uma variável nova ou que já existe. */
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
      <h2 id="use-variable-title">{property ? `Usar uma variável em ${property}` : "Nova variável"}</h2>
      <p>
        {property
          ? `${property} de ${element} passa a acompanhar a variável. Mudar a variável muda todos os lugares que a usam.`
          : "Depois de criar a variável, use o botão de corrente ao lado de uma propriedade para ligar as duas."}
      </p>
      {property && variables.length > 0 && (
        <div className="segmented" role="group" aria-label="Que variável">
          <button aria-pressed={!creates} onClick={() => setCreates(false)}>
            Do tema
          </button>
          <button aria-pressed={creates} onClick={() => setCreates(true)}>
            Nova
          </button>
        </div>
      )}
      {creates ? (
        <NewVariableForm
          value={value}
          scopes={scopes}
          submitLabel={property ? "Criar e usar" : "Criar"}
          onCreate={onCreate}
          onCancel={() => dialog.current?.close()}
        />
      ) : (
        <>
          <label className="search">
            <Icon name="search" size={14} />
            <input
              type="search"
              aria-label="Procurar variável do tema"
              placeholder="Nome ou valor"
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
            {shown.length === 0 && <p className="variables-note">Nenhuma variável com este texto.</p>}
          </div>
          {error && (
            <p className="dialog-error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button className="btn" onClick={() => dialog.current?.close()}>
              Cancelar
            </button>
            <button className="btn btn-primary" disabled={!chosen || busy} onClick={use}>
              {busy ? "Conferindo o tema…" : "Usar"}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
