import { useState } from "react";
import { Icon } from "./Icon";
import { DraftInput } from "./DraftInput";
import { isColor, locationOf, pickColor, type Variable } from "../variables";

interface VariablesPanelProps {
  /** As que valem agora, com a posição que as identifica. */
  variables: Array<{ index: number; variable: Variable; uses: number }>;
  onChange: (index: number, text: string) => void;
  onAdd: () => void;
}

/** As variáveis do tema, com o valor do esquema de cores e das outras opções escolhidas. */
export function VariablesPanel({ variables, onChange, onAdd }: VariablesPanelProps) {
  const [filter, setFilter] = useState("");
  const wanted = filter.trim().toLowerCase();
  const groups = new Map<string, typeof variables>();
  for (const entry of variables) {
    const { name, value, raw } = entry.variable;
    if (![name, value, raw].some((text) => text.toLowerCase().includes(wanted))) continue;
    const location = locationOf(entry.variable);
    groups.set(location, [...(groups.get(location) ?? []), entry]);
  }

  return (
    <div className="inspector">
      <div className="inspector-body">
        <p className="variables-note">
          Uma mudança vale em todos os lugares que usam a variável. Para ver os valores de outro esquema de cores, troque
          a opção Cores.
        </p>
        <button className="btn variables-add" onClick={onAdd}>
          <Icon name="plus" />
          Nova variável
        </button>
        {variables.length === 0 && <p className="variables-note">Este tema não tem variáveis.</p>}
        <label className="search">
          <Icon name="search" size={14} />
          <input
            type="search"
            aria-label="Procurar variável"
            placeholder="Nome ou valor"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
        {[...groups].map(([location, entries]) => (
          <section key={location} aria-label={location}>
            <h3 className="variables-group">{location}</h3>
            {entries.map(({ index, variable: { name, raw, value, place }, uses }) => (
              <div key={index} className="variable">
                <label className="prop-label" htmlFor={`variable-${name}`}>
                  {name}
                </label>
                <span className="variable-uses" title="Valores que usam a variável nas duas telas do preview">
                  {uses}×
                </span>
                <div className="color-field">
                  {isColor(value) && (
                    <DraftInput
                      type="color"
                      aria-label={`Cor de ${name}`}
                      value={`#${value.slice(0, 6)}`}
                      // Uma referência a outra variável se muda na outra.
                      disabled={place === null || raw.includes("${")}
                      onCommit={(text) => onChange(index, pickColor(text, value))}
                    />
                  )}
                  <DraftInput
                    id={`variable-${name}`}
                    className="variable-text"
                    value={raw}
                    title={raw.includes("${") ? `Valor final: ${value}` : raw}
                    disabled={place === null}
                    onCommit={(text) => onChange(index, text)}
                  />
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
