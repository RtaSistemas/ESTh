import { useState, type ReactNode } from "react";
import { pickColor } from "../variables";
import { DraftInput } from "./DraftInput";
import { Icon, TypeIcon } from "./Icon";
import type { ElementDef, PropertyDef, ThemeElement } from "../schema/types";

interface InspectorProps {
  element: ThemeElement | null;
  elementDef: ElementDef | null;
  // Tamanho do conjunto selecionado no canvas. > 1 mostra um resumo em
  // vez de propriedades (editar várias de tipos possivelmente diferentes
  // ao mesmo tempo não é o escopo — use os botões de alinhar na toolbar).
  multiSelectedCount?: number;
  onRename?: () => void;
  /** Ausente quando só o theme.xml está na tela. */
  onMove?: () => void;
  /** O que dá para fazer com o conjunto. */
  groupActions?: ReactNode;
  // Por que uma propriedade não pode ser editada; undefined quando pode.
  lockReason?: (propName: string) => string | undefined;
  // Onde a edição é gravada, quando não é no lugar principal do theme.xml.
  origin?: (propName: string) => { label: string; detail: string } | undefined;
  // Os valores finais, para mostrar a cor de uma variável.
  resolved?: Record<string, unknown>;
  // A variável de que o valor vem, e a que as edições mudam, se já foi escolhida.
  variable?: (propName: string) => { name: string; changes?: string } | undefined;
  onForgetVariable?: (name: string) => void;
  /** Ausente quando só o theme.xml está na tela. */
  onUseVariable?: (propName: string) => void;
  onChange: (propName: string, value: unknown) => void;
}

// Painel dinâmico: não conhece "carousel" ou "text" — só sabe ler
// PropertyDef do schema e escolher o input certo pelo `type`. Adicionar um
// elemento novo ao schema Python não exige tocar neste arquivo.
export function Inspector({
  element,
  elementDef,
  multiSelectedCount,
  groupActions,
  onRename,
  onMove,
  lockReason,
  origin,
  resolved,
  variable,
  onForgetVariable,
  onUseVariable,
  onChange,
}: InspectorProps) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(closedSections);

  if (multiSelectedCount && multiSelectedCount > 1) {
    return (
      <div className="inspector">
        <div className="inspector-header">
          <h2>{multiSelectedCount} elementos selecionados</h2>
          <p className="inspector-hint">Arraste para mover todos juntos, ou alinhe:</p>
          {groupActions}
        </div>
      </div>
    );
  }

  if (!element || !elementDef) {
    return (
      <div className="inspector">
        <div className="inspector-empty">
          <Icon name="cursor" size={28} />
          <p>Selecione um elemento no canvas ou na lista.</p>
        </div>
      </div>
    );
  }

  const { properties } = element;

  function renderProperty(propDef: PropertyDef) {
    const link = variable?.(propDef.name);
    // A pergunta "onde mudar?" só vem quando a pessoa termina de digitar.
    const atEnd = !!link && !link.changes;
    const value = properties[propDef.name] ?? propDef.default;

    if (propDef.type === "NORMALIZED_PAIR") {
      const [x, y] = (value as [number, number]) ?? [0, 0];
      return (
        <div className="prop-row">
          <label className="prop-label" title={propDef.name}>{breakable(propDef.name)}</label>
          <div className="prop-pair">
            <div className="axis-field">
              <span className="axis-tag">X</span>
              <DraftInput
                type="number"
                step={0.001}
                min={propDef.minValue ?? undefined}
                max={propDef.maxValue ?? undefined}
                value={String(x)}
                atEnd={atEnd}
                onCommit={(text) => onChange(propDef.name, [Number(text), y])}
              />
            </div>
            <div className="axis-field">
              <span className="axis-tag">Y</span>
              <DraftInput
                type="number"
                step={0.001}
                min={propDef.minValue ?? undefined}
                max={propDef.maxValue ?? undefined}
                value={String(y)}
                atEnd={atEnd}
                onCommit={(text) => onChange(propDef.name, [x, Number(text)])}
              />
            </div>
          </div>
        </div>
      );
    }

    if (propDef.type === "FLOAT" || propDef.type === "UNSIGNED_INTEGER") {
      return (
        <div className="prop-row">
          <label className="prop-label" title={propDef.name}>{breakable(propDef.name)}</label>
          <DraftInput
            className="number-input"
            type="number"
            step={propDef.type === "FLOAT" ? 0.01 : 1}
            min={propDef.minValue ?? undefined}
            max={propDef.maxValue ?? undefined}
            value={String(value ?? "")}
            atEnd={atEnd}
            onCommit={(text) => onChange(propDef.name, Number(text))}
          />
        </div>
      );
    }

    if (propDef.type === "BOOLEAN") {
      return (
        <div className="prop-row">
          <label className="prop-label" title={propDef.name}>{breakable(propDef.name)}</label>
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
          <label className="prop-label" title={propDef.name}>{breakable(propDef.name)}</label>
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
          <label className="prop-label" title={propDef.name}>{breakable(propDef.name)}</label>
          <div className="color-field">
            <DraftInput
              type="color"
              value={`#${hex}`}
              atEnd={atEnd}
              onCommit={(text) => onChange(propDef.name, pickColor(text, color))}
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
        <label className="prop-label" title={propDef.name}>{breakable(propDef.name)}</label>
        <DraftInput
          className="text-input"
          type="text"
          value={(value as string) ?? ""}
          allowEmpty
          onCommit={(text) => onChange(propDef.name, text)}
        />
      </div>
    );
  }

  // Quase tudo vem do mesmo lugar: ele aparece uma vez, e só as exceções na propriedade.
  const places = elementDef.properties.flatMap(({ name }) =>
    name in properties && origin ? [origin(name)?.label ?? "theme.xml"] : []
  );
  const mainPlace = mostCommon(places);

  function toggle(title: string) {
    const next = new Set(closed);
    if (!next.delete(title)) next.add(title);
    closedSections = next;
    setClosed(next);
  }

  function renderField(propDef: PropertyDef) {
    const reason = lockReason?.(propDef.name);
    const from = origin?.(propDef.name);
    const link = variable?.(propDef.name);
    const isSet = propDef.name in properties && properties[propDef.name] != null;
    return (
      <fieldset
        key={propDef.name}
        className={`prop-field${isSet ? "" : " is-default"}`}
        disabled={!!reason}
        title={reason ?? from?.detail}
      >
        {reason && (
          <span className="prop-lock" role="img" aria-label={reason}>
            <Icon name="lock" size={12} />
          </span>
        )}
        {renderProperty(propDef)}
        {onUseVariable && !reason && (
          <button
            type="button"
            className="prop-link"
            aria-label={`Usar uma variável em ${propDef.name}`}
            title="Usar uma variável"
            onClick={() => onUseVariable(propDef.name)}
          >
            <Icon name="link" size={12} />
          </button>
        )}
        {link && (
          <p className="prop-variable">
            <Icon name="link" size={12} />
            <span>
              Variável {link.name}
              {link.changes && (
                <>
                  . As mudanças vão para {link.changes}.{" "}
                  <button type="button" onClick={() => onForgetVariable?.(link.name)}>
                    Perguntar de novo
                  </button>
                </>
              )}
            </span>
          </p>
        )}
        {isSet && origin && (from?.label ?? "theme.xml") !== mainPlace && (
          <p className="prop-origin" title={from?.label}>
            {from?.label ?? "theme.xml"}
          </p>
        )}
      </fieldset>
    );
  }

  return (
    <div className="inspector">
      <div className="inspector-header">
        <div className="inspector-title">
          {/* A cor vem do grupo do schema (primary/secondary), não do nome da tag. */}
          <span
            className="type-badge"
            style={
              {
                "--type-badge-color":
                  elementDef.group === "primary" ? "var(--badge-primary-group)" : "var(--badge-secondary-group)",
              } as React.CSSProperties
            }
          >
            <TypeIcon type={element.type} size={14} />
            {element.type}
          </span>
          <p className="inspector-name">{element.name}</p>
          {onRename && (
            <button className="btn btn-icon" aria-label="Mudar o nome" title="Mudar o nome (F2)" onClick={onRename}>
              <Icon name="edit" />
            </button>
          )}
          {onMove && (
            <button
              className="btn btn-icon"
              aria-label="Mover ou copiar"
              title="Mover ou copiar para outro lugar do tema"
              onClick={onMove}
            >
              <Icon name="move" />
            </button>
          )}
        </div>
        {mainPlace && <p className="prop-origin" title={mainPlace}>
            {mainPlace}
          </p>}
      </div>

      {SECTIONS.map(({ title }) => {
        const shown = elementDef.properties.filter((propDef) => sectionOf(propDef) === title);
        return (
          shown.length > 0 && (
            <section key={title} className="prop-section">
              <button className="section-toggle" aria-expanded={!closed.has(title)} onClick={() => toggle(title)}>
                {title}
                <Icon name="chevron" size={14} />
              </button>
              {!closed.has(title) && <div className="inspector-body">{shown.map(renderField)}</div>}
            </section>
          )
        );
      })}
    </div>
  );
}

// Só para arrumar o painel: vale o tipo do valor e o nome da propriedade, nunca
// o tipo do elemento. O que não se encaixa fica na última seção.
const SECTIONS: Array<{ title: string; has: (propDef: PropertyDef) => boolean }> = [
  { title: "Posição e tamanho", has: ({ name }) => /^(pos|size|origin|rotation.*|zIndex|(max|min|crop)Size)$/.test(name) },
  { title: "Cores", has: ({ name, type }) => type === "COLOR" || /opacity|gradient|saturation|brightness/i.test(name) },
  { title: "Imagem", has: ({ name, type }) => (type === "PATH" && !name.startsWith("font")) || /image|tile|corner|flip|interpolation/i.test(name) },
  { title: "Texto", has: ({ name }) => /font|text|letter|line|align|format|metadata|systemdata/i.test(name) },
  { title: "Outras", has: () => true },
];
const sectionOf = (propDef: PropertyDef) => SECTIONS.find(({ has }) => has(propDef))!.title;

/** As seções fechadas, iguais para todos os elementos enquanto a página está aberta. */
let closedSections: ReadonlySet<string> = new Set();

function mostCommon(values: string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** `horizontalAlignment` quebra a linha entre as palavras. */
const breakable = (name: string) =>
  name.split(/(?=[A-Z])/).flatMap((word, index) => (index ? [<wbr key={index} />, word] : [word]));
