import { useState, type ReactNode } from "react";
import { isColor } from "../variables";
import { AnchorPicker } from "./AnchorPicker";
import { ColorField } from "./ColorField";
import { DraftInput } from "./DraftInput";
import { Icon, TypeIcon } from "./Icon";
import { SuggestionField } from "./SuggestionField";
import type { ElementDef, PropertyDef, ThemeElement } from "../schema/types";

interface InspectorProps {
  element: ThemeElement | null;
  elementDef: ElementDef | null;
  // Size of the set selected on the canvas. > 1 shows a summary and not the
  // properties: use the tools to edit more than one element.
  multiSelectedCount?: number;
  onRename?: () => void;
  /** Absent when only theme.xml is on the screen. */
  onMove?: () => void;
  /** Tools for the selection, one element or more. */
  tools?: ReactNode;
  /** What the user must know about the element. */
  notice?: ReactNode;
  // Why a property cannot be edited; undefined when it can.
  lockReason?: (propName: string) => string | undefined;
  // Where the edit is written, when it is not in the main place of theme.xml.
  origin?: (propName: string) => { label: string; detail: string } | undefined;
  // The final values, to show the color of a variable.
  resolved?: Record<string, unknown>;
  // The variable that the value comes from, and the one that the edits change, if already chosen.
  variable?: (propName: string) => { name: string; changes?: string } | undefined;
  onForgetVariable?: (name: string) => void;
  /** Absent when only theme.xml is on the screen. */
  onUseVariable?: (propName: string) => void;
  /** Absent when the theme is not in a folder. */
  onChoosePath?: (propName: string) => void;
  /** To put the element in front of or behind the others: all of them, or the next one. */
  layer?: { canRaise: boolean; canLower: boolean; onMove: (to: "front" | "up" | "down" | "back") => void };
  onChange: (propName: string, value: unknown) => void;
}

// Dynamic panel: it does not know "carousel" or "text". It only reads the
// PropertyDef of the schema and chooses the input by the `type`. A new element in
// the Python schema does not need a change in this file.
export function Inspector({
  element,
  elementDef,
  multiSelectedCount,
  tools,
  onRename,
  onMove,
  notice,
  lockReason,
  origin,
  resolved,
  variable,
  onForgetVariable,
  onUseVariable,
  onChoosePath,
  layer,
  onChange,
}: InspectorProps) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(closedSections);

  if (multiSelectedCount && multiSelectedCount > 1) {
    return (
      <div className="inspector">
        <div className="inspector-header">
          <h2>{multiSelectedCount} elements selected</h2>
          <p className="inspector-hint">Drag to move all of them together, or use these tools.</p>
          {tools}
        </div>
      </div>
    );
  }

  if (!element || !elementDef) {
    return (
      <div className="inspector">
        <div className="inspector-empty">
          <Icon name="cursor" size={28} />
          <p>Select an element on the canvas or in the list.</p>
        </div>
      </div>
    );
  }

  const { properties } = element;

  function renderProperty(propDef: PropertyDef) {
    const link = variable?.(propDef.name);
    // The question "where to change?" comes only when the user stops typing.
    const atEnd = !!link && !link.changes;
    const value = properties[propDef.name] ?? propDef.default;

    if (propDef.type === "NORMALIZED_PAIR") {
      const [x, y] = (value as [number, number]) ?? [0, 0];
      // Without a value, the 0 0 in the fields is not a mistake of the user.
      const min = value == null ? undefined : propDef.minValue ?? undefined;
      return (
        <div className="prop-row">
          <label className="prop-label" title={propDef.name}>{breakable(propDef.name)}</label>
          <div className="prop-pair">
            <div className="axis-field">
              <span className="axis-tag">X</span>
              <DraftInput
                type="number"
                step={0.001}
                min={min}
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
                min={min}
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
            placeholder={propDef.name === "zIndex" ? `${elementDef!.defaultZIndex} (default)` : undefined}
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
            value={(value as string) ?? ""}
            onChange={(e) => onChange(propDef.name, e.target.value)}
          >
            {value == null && <option value="">automatic</option>}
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
      const final = String(resolved?.[propDef.name] ?? value);
      const color = isColor(final) ? final : "FFFFFFFF";
      return (
        <div className="prop-row">
          <label className="prop-label" title={propDef.name}>{breakable(propDef.name)}</label>
          <ColorField
            name={propDef.name}
            written={String(value ?? "")}
            color={color}
            atEnd={atEnd}
            onChange={(next) => onChange(propDef.name, next)}
          />
        </div>
      );
    }

    // PATH, free STRING and other types: simple text input
    const input = (
      <DraftInput
        className="text-input"
        type="text"
        value={(value as string) ?? ""}
        allowEmpty
        onCommit={(text) => onChange(propDef.name, text)}
      />
    );
    return (
      <div className="prop-row">
        <label className="prop-label" title={propDef.name}>{breakable(propDef.name)}</label>
        {propDef.type === "PATH" && onChoosePath ? (
          <div className="path-field">
            {input}
            <button
              type="button"
              className="btn btn-icon"
              aria-label={`Choose a file for ${propDef.name}`}
              title="Choose from the files of the theme"
              onClick={() => onChoosePath(propDef.name)}
            >
              <Icon name="folder" size={14} />
            </button>
          </div>
        ) : propDef.suggestions?.length ? (
          <SuggestionField
            key={`${element!.type} ${element!.name}`}
            name={propDef.name}
            value={(value as string) ?? ""}
            suggestions={propDef.suggestions}
            max={propDef.maxSuggestions}
            onChoose={(chosen) => onChange(propDef.name, chosen)}
          >
            {input}
          </SuggestionField>
        ) : (
          input
        )}
      </div>
    );
  }

  // Almost all comes from the same place: it appears once, and only the exceptions at the property.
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
        {propDef.name === "origin" && (
          <AnchorPicker
            value={(properties.origin ?? propDef.default ?? [0, 0]) as [number, number]}
            onChange={(next) => onChange("origin", next)}
          />
        )}
        {propDef.name === "zIndex" && layer && (
          <div className="layer-buttons">
            <button type="button" className="btn" disabled={!layer.canRaise} title="In front of all the others" onClick={() => layer.onMove("front")}>
              To front
            </button>
            <button type="button" className="btn" disabled={!layer.canRaise} title="In front of the next one (Ctrl+])" onClick={() => layer.onMove("up")}>
              One up
            </button>
            <button type="button" className="btn" disabled={!layer.canLower} title="Behind the next one (Ctrl+[)" onClick={() => layer.onMove("down")}>
              One down
            </button>
            <button type="button" className="btn" disabled={!layer.canLower} title="Behind all the others" onClick={() => layer.onMove("back")}>
              To back
            </button>
          </div>
        )}
        {isSet && !reason && (
          <button
            type="button"
            className="prop-link prop-clear"
            aria-label={`Remove the value of ${propDef.name}`}
            title="Remove this value"
            onClick={() => onChange(propDef.name, null)}
          >
            <Icon name="close" size={12} />
          </button>
        )}
        {onUseVariable && !reason && (
          <button
            type="button"
            className="prop-link"
            aria-label={`Use a variable in ${propDef.name}`}
            title="Use a variable"
            onClick={() => onUseVariable(propDef.name)}
          >
            <Icon name="link" size={12} />
          </button>
        )}
        {link && (
          <p className="prop-variable">
            <Icon name="link" size={12} />
            <span>
              Variable {link.name}
              {link.changes && (
                <>
                  . The changes go to {link.changes}.{" "}
                  <button type="button" onClick={() => onForgetVariable?.(link.name)}>
                    Ask again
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
          {/* The color comes from the group in the schema (primary/secondary), not from the tag name. */}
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
            <button className="btn btn-icon" aria-label="Rename" title="Rename (F2)" onClick={onRename}>
              <Icon name="edit" />
            </button>
          )}
          {onMove && (
            <button
              className="btn btn-icon"
              aria-label="Move or copy"
              title="Move or copy to another place in the theme"
              onClick={onMove}
            >
              <Icon name="move" />
            </button>
          )}
        </div>
        {mainPlace && <p className="prop-origin" title={mainPlace}>
            {mainPlace}
          </p>}
        {notice}
        {tools}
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

// Only to arrange the panel: the value type and the property name count, never the
// element type. What does not fit goes to the last section.
const SECTIONS: Array<{ title: string; has: (propDef: PropertyDef) => boolean }> = [
  { title: "Position and size", has: ({ name }) => /^(pos|size|origin|rotation.*|zIndex|(max|min|crop)Size)$/.test(name) },
  { title: "Colors", has: ({ name, type }) => type === "COLOR" || /opacity|gradient|saturation|brightness/i.test(name) },
  { title: "Image", has: ({ name, type }) => (type === "PATH" && !name.startsWith("font")) || /image|tile|corner|flip|interpolation/i.test(name) },
  { title: "Text", has: ({ name }) => /font|text|letter|line|align|format|metadata|systemdata/i.test(name) },
  { title: "Other", has: () => true },
];
const sectionOf = (propDef: PropertyDef) => SECTIONS.find(({ has }) => has(propDef))!.title;

/** The closed sections, the same for all elements while the page is open. */
let closedSections: ReadonlySet<string> = new Set();

function mostCommon(values: string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** `horizontalAlignment` breaks the line between the words. */
const breakable = (name: string) =>
  name.split(/(?=[A-Z])/).flatMap((word, index) => (index ? [<wbr key={index} />, word] : [word]));
