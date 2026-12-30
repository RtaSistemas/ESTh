import { pickColor } from "../variables";
import type { ElementDef, PropertyDef, ThemeElement } from "../schema/types";

interface InspectorProps {
  element: ThemeElement | null;
  elementDef: ElementDef | null;
  // Tamanho do conjunto selecionado no canvas. > 1 mostra um resumo em
  // vez de propriedades (editar várias de tipos possivelmente diferentes
  // ao mesmo tempo não é o escopo — use os botões de alinhar na toolbar).
  multiSelectedCount?: number;
  // Por que uma propriedade não pode ser editada; undefined quando pode.
  lockReason?: (propName: string) => string | undefined;
  // Onde a edição é gravada, quando não é no lugar principal do theme.xml.
  origin?: (propName: string) => { label: string; detail: string } | undefined;
  // Os valores finais, para mostrar a cor de uma variável.
  resolved?: Record<string, unknown>;
  // A variável de que o valor vem, e a que as edições mudam, se já foi escolhida.
  variable?: (propName: string) => { name: string; changes?: string } | undefined;
  onForgetVariable?: (name: string) => void;
  onChange: (propName: string, value: unknown) => void;
}

// Painel dinâmico: não conhece "carousel" ou "text" — só sabe ler
// PropertyDef do schema e escolher o input certo pelo `type`. Adicionar um
// elemento novo ao schema Python não exige tocar neste arquivo.
export function Inspector({
  element,
  elementDef,
  multiSelectedCount,
  lockReason,
  origin,
  resolved,
  variable,
  onForgetVariable,
  onChange,
}: InspectorProps) {
  if (multiSelectedCount && multiSelectedCount > 1) {
    return (
      <div className="inspector">
        <div className="inspector-empty">
          {multiSelectedCount} elementos selecionados. Use os botões de alinhar na toolbar, ou
          clique em um só (sem shift) para editar propriedades.
        </div>
      </div>
    );
  }

  if (!element || !elementDef) {
    return (
      <div className="inspector">
        <div className="inspector-empty">Selecione um elemento no canvas.</div>
      </div>
    );
  }

  const { properties } = element;

  function renderProperty(propDef: PropertyDef) {
    const value = properties[propDef.name] ?? propDef.default;

    if (propDef.type === "NORMALIZED_PAIR") {
      const [x, y] = (value as [number, number]) ?? [0, 0];
      return (
        <div className="prop-row">
          <label className="prop-label">{propDef.name}</label>
          <div className="prop-pair">
            <div className="axis-field">
              <span className="axis-tag">X</span>
              <input
                type="number"
                step={0.001}
                min={propDef.minValue ?? undefined}
                max={propDef.maxValue ?? undefined}
                value={x}
                onChange={(e) => onChange(propDef.name, [Number(e.target.value), y])}
              />
            </div>
            <div className="axis-field">
              <span className="axis-tag">Y</span>
              <input
                type="number"
                step={0.001}
                min={propDef.minValue ?? undefined}
                max={propDef.maxValue ?? undefined}
                value={y}
                onChange={(e) => onChange(propDef.name, [x, Number(e.target.value)])}
              />
            </div>
          </div>
        </div>
      );
    }

    if (propDef.type === "FLOAT" || propDef.type === "UNSIGNED_INTEGER") {
      return (
        <div className="prop-row">
          <label className="prop-label">{propDef.name}</label>
          <input
            className="number-input"
            type="number"
            step={propDef.type === "FLOAT" ? 0.01 : 1}
            min={propDef.minValue ?? undefined}
            max={propDef.maxValue ?? undefined}
            value={(value as number) ?? ""}
            onChange={(e) => onChange(propDef.name, Number(e.target.value))}
          />
        </div>
      );
    }

    if (propDef.type === "BOOLEAN") {
      return (
        <div className="prop-row">
          <label className="prop-label">{propDef.name}</label>
          <label className="switch">
            <input
              type="checkbox"
              checked={Boolean(value)}
              onChange={(e) => onChange(propDef.name, e.target.checked)}
            />
            <span className="switch-track" />
            <span className="switch-thumb" />
          </label>
        </div>
      );
    }

    if (propDef.type === "STRING" && propDef.validValues) {
      return (
        <div className="prop-row">
          <label className="prop-label">{propDef.name}</label>
          <select
            className="select-input"
            value={value as string}
            onChange={(e) => onChange(propDef.name, e.target.value)}
          >
            {propDef.validValues.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (propDef.type === "COLOR") {
      const color = String(resolved?.[propDef.name] ?? value ?? "FFFFFFFF");
      const hex = color.slice(0, 6);
      return (
        <div className="prop-row">
          <label className="prop-label">{propDef.name}</label>
          <div className="color-field">
            <input
              type="color"
              value={`#${hex}`}
              onChange={(e) => onChange(propDef.name, pickColor(e.target.value, color))}
            />
            <span className="color-field-hex">
              {String(value).includes("${") ? String(value) : `#${value ?? hex}`}
            </span>
          </div>
        </div>
      );
    }

    // PATH, STRING livre e demais tipos: input de texto simples
    return (
      <div className="prop-row">
        <label className="prop-label">{propDef.name}</label>
        <input
          className="text-input"
          type="text"
          value={(value as string) ?? ""}
          onChange={(e) => onChange(propDef.name, e.target.value)}
        />
      </div>
    );
  }

  return (
    <div className="inspector">
      <div className="inspector-header">
        <p className="inspector-eyebrow">Propriedades</p>
        <div className="inspector-type-row">
          {/* Cor do badge vem do grupo do schema (primary/secondary), não
              do nome da tag — instancesPerView já vem do mesmo campo. */}
          <span
            className="type-badge"
            style={
              {
                "--type-badge-color":
                  elementDef.group === "primary"
                    ? "var(--badge-primary-group)"
                    : "var(--badge-secondary-group)",
              } as React.CSSProperties
            }
          >
            {element.type}
          </span>
        </div>
        <p className="inspector-name">{element.name}</p>
      </div>

      <div className="inspector-body">
        {elementDef.properties.map((propDef) => {
          const reason = lockReason?.(propDef.name);
          const from = origin?.(propDef.name);
          const link = variable?.(propDef.name);
          return (
            <fieldset key={propDef.name} className="prop-field" disabled={!!reason} title={reason ?? from?.detail}>
              {reason && <span className="prop-lock" aria-label={reason}>🔒</span>}
              {renderProperty(propDef)}
              {link && (
                <p className="prop-variable">
                  Variável {link.name}
                  {link.changes && (
                    <>
                      . As mudanças vão para {link.changes}.{" "}
                      <button type="button" onClick={() => onForgetVariable?.(link.name)}>
                        Perguntar de novo
                      </button>
                    </>
                  )}
                </p>
              )}
              {from && <p className="prop-origin">{from.label}</p>}
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}
