import { useState } from "react";
import { Icon } from "./Icon";
import { DraftInput } from "./DraftInput";
import { isColor, locationOf, pickColor, type Variable } from "../variables";

interface VariablesPanelProps {
  /** Those that count now, with the position that identifies them. */
  variables: Array<{ index: number; variable: Variable; uses: number }>;
  onChange: (index: number, text: string) => void;
  onAdd: () => void;
}

/** The variables of the theme, with the value for the color scheme and the other chosen options. */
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
          A change applies to all places that use the variable. To see the values of another color scheme, change the
          Colors option.
        </p>
        <button className="btn variables-add" onClick={onAdd}>
          <Icon name="plus" />
          New variable
        </button>
        {variables.length === 0 && <p className="variables-note">This theme has no variables.</p>}
        <label className="search">
          <Icon name="search" size={14} />
          <input
            type="search"
            aria-label="Search variables"
            placeholder="Name or value"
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
                <span className="variable-uses" title="Values that use the variable in the two screens of the preview">
                  {uses}×
                </span>
                <div className="color-field">
                  {isColor(value) && (
                    <DraftInput
                      type="color"
                      aria-label={`Color of ${name}`}
                      value={`#${value.slice(0, 6)}`}
                      // A reference to another variable is changed in the other one.
                      disabled={place === null || raw.includes("${")}
                      onCommit={(text) => onChange(index, pickColor(text, value))}
                    />
                  )}
                  <DraftInput
                    id={`variable-${name}`}
                    className="variable-text"
                    value={raw}
                    title={raw.includes("${") ? `Final value: ${value}` : raw}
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
