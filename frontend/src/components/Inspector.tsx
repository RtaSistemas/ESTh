import { Fragment, useState, type ReactNode } from "react";
import { fromUnit, pixelsOf, toUnit, type Unit } from "../geometry";
import type { Group } from "../group";
import { isColor } from "../variables";
import { AnchorPicker } from "./AnchorPicker";
import { ColorField } from "./ColorField";
import { DraftInput } from "./DraftInput";
import { Icon, TypeIcon } from "./Icon";
import { PropertyHelp } from "./PropertyHelp";
import { SuggestionField } from "./SuggestionField";
import type { ElementDef, PropertyDef, ThemeElement } from "../schema/types";

interface InspectorProps {
  element: ThemeElement | null;
  elementDef: ElementDef | null;
  /** Several elements: `element` has what they have in common, and a change goes to all of them. */
  group?: { count: number; types: string; mixed: Group["mixed"] };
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
  /** The text of the value in the file, when it is not the same as the value: a variable. */
  written?: (propName: string) => string | undefined;
  /** How to show a part of the screen. Without it, the fields have the numbers of the file. */
  units?: { unit: Unit; reference: [number, number]; onChoose: (unit: Unit) => void };
  /** In a group, an axis that is null keeps the value of each element. */
  onChange: (propName: string, value: unknown) => void;
}

// Dynamic panel: it does not know "carousel" or "text". It only reads the
// PropertyDef of the schema and chooses the input by the `type`. A new element in
// the Python schema does not need a change in this file.
export function Inspector({
  element,
  elementDef,
  group,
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
  written,
  units,
  onChange,
}: InspectorProps) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(closedSections);
  // What the panel shows first: the usual properties, and those that the element has now. The set
  // does not change with the edits, because a field must not go to another place while the user types.
  const [first] = useState(() =>
    element && elementDef?.common
      ? new Set([
          ...elementDef.common,
          ...elementDef.properties
            .filter(({ name, default: standard }) => {
              const value = element.properties[name];
              // Without `origin`, the model of theme.xml also has the defaults.
              return value != null && value !== "" && (!!origin || textOf(value) !== textOf(standard));
            })
            .map(({ name }) => name),
        ])
      : null
  );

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
  const isSet = (name: string) => properties[name] != null;
  const mixedOf = (name: string) => group?.mixed[name];

  function renderNumber(
    propDef: PropertyDef,
    value: number | null | undefined,
    onCommit: (value: number) => void,
    axis?: 0 | 1
  ) {
    const link = variable?.(propDef.name);
    const isMixed = !!mixedOf(propDef.name)?.[axis ?? 0];
    const unit = units && propDef.unit ? units.unit : undefined;
    const pixels = unit ? pixelsOf(propDef.unit!, units!.reference)[axis ?? 0] : 1;
    // With this limit, a negative number is not a size: -1 is "the same as the other axis".
    const isCode = (number: number) => propDef.minValue === -1 && number < 0;
    const shown = (number: number) => (unit && !isCode(number) ? toUnit(number, pixels, unit) : number);
    // Without a value, the 0 0 in the fields is not a mistake of the user.
    const hasMin = propDef.minValue !== null && (axis === undefined || value != null);
    return (
      <div className="axis-field" key={axis}>
        {axis !== undefined && <span className="axis-tag">{(SIDES[propDef.unit ?? ""] ?? "XY")[axis]}</span>}
        <DraftInput
          type="number"
          step={unit === "px" || propDef.type === "UNSIGNED_INTEGER" ? 1 : unit ? 0.1 : axis === undefined ? 0.01 : 0.001}
          min={hasMin ? shown(propDef.minValue!) : undefined}
          max={propDef.maxValue === null ? undefined : shown(propDef.maxValue)}
          value={isMixed ? "" : value == null ? (axis === undefined ? "" : "0") : String(shown(value))}
          placeholder={isMixed ? "Mixed" : propDef.name === "zIndex" ? String(elementDef!.defaultZIndex) : undefined}
          // The question "where to change?" comes only when the user stops typing.
          atEnd={!!link && !link.changes}
          onCommit={(text) => onCommit(unit && !isCode(Number(text)) ? fromUnit(Number(text), pixels, unit) : Number(text))}
        />
        {unit && <span className="axis-unit">{unit}</span>}
      </div>
    );
  }

  function renderInput(propDef: PropertyDef): ReactNode {
    const { name } = propDef;
    const link = variable?.(name);
    const atEnd = !!link && !link.changes;
    const value = properties[name] ?? propDef.default;
    const isMixed = !!mixedOf(name);

    if (propDef.type === "NORMALIZED_PAIR") {
      const pair = (value as [number, number] | null) ?? null;
      const mixed = mixedOf(name) ?? [false, false];
      const change = (axis: 0 | 1) => (next: number) =>
        onChange(name, [0, 1].map((each) => (each === axis ? next : mixed[each] ? null : pair?.[each] ?? 0)));
      const fields = ([0, 1] as const).map((axis) => renderNumber(propDef, pair?.[axis], change(axis), axis));
      if (name !== "origin") return <div className="prop-pair">{fields}</div>;
      return (
        <div className="prop-origin-row">
          <AnchorPicker value={mixed.includes(true) ? null : pair ?? [0, 0]} onChange={(next) => onChange(name, next)} />
          <div className="prop-pair is-column">{fields}</div>
        </div>
      );
    }

    if (propDef.type === "FLOAT" || propDef.type === "UNSIGNED_INTEGER") {
      const field = renderNumber(propDef, value as number | null, (next) => onChange(name, next));
      if (name !== "zIndex" || !layer) return field;
      return (
        <div className="layer-row">
          {field}
          {LAYERS.map(({ to, label, title, icon }) => (
            <button
              key={to}
              type="button"
              className="btn btn-icon"
              aria-label={label}
              title={`${label}: ${title}`}
              disabled={to === "front" || to === "up" ? !layer.canRaise : !layer.canLower}
              onClick={() => layer.onMove(to)}
            >
              <Icon name={icon} size={14} />
            </button>
          ))}
        </div>
      );
    }

    if (propDef.type === "BOOLEAN") {
      return (
        <div className="switch-row">
          <label className="switch">
            <input
              type="checkbox"
              aria-label={name}
              checked={!isMixed && Boolean(value)}
              onChange={(e) => onChange(name, e.target.checked)}
            />
            <span className="switch-track" />
            <span className="switch-thumb" />
          </label>
          {isMixed && <span>Mixed</span>}
        </div>
      );
    }

    if (propDef.type === "STRING" && propDef.validValues) {
      return (
        <select
          className="select-input"
          value={isMixed ? "" : (value as string) ?? ""}
          onChange={(e) => onChange(name, e.target.value)}
        >
          {isMixed ? <option value="" disabled>Mixed</option> : value == null && <option value="">automatic</option>}
          {propDef.validValues.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      );
    }

    if (propDef.type === "COLOR") {
      const final = String(resolved?.[name] ?? value);
      return (
        <ColorField
          name={name}
          written={String(value ?? "")}
          color={isColor(final) ? final : "FFFFFFFF"}
          atEnd={atEnd}
          isMixed={isMixed}
          onChange={(next) => onChange(name, next)}
        />
      );
    }

    // PATH, free STRING and other types: simple text input
    const text = isMixed ? "" : (value as string) ?? "";
    const input = (
      <DraftInput
        className="text-input"
        type="text"
        value={text}
        placeholder={isMixed ? "Mixed" : undefined}
        allowEmpty
        onCommit={(next) => onChange(name, next)}
      />
    );
    if (propDef.type === "PATH" && propDef.asset !== "folder" && onChoosePath) {
      return (
        <div className="path-field">
          {input}
          <button
            type="button"
            className="btn btn-icon"
            aria-label={`Choose a file for ${name}`}
            title="Choose from the files of the theme"
            onClick={() => onChoosePath(name)}
          >
            <Icon name="folder" size={14} />
          </button>
        </div>
      );
    }
    if (!propDef.suggestions?.length) return input;
    return (
      <SuggestionField
        key={`${element!.type} ${element!.name}`}
        name={name}
        value={text}
        suggestions={propDef.suggestions}
        max={propDef.maxSuggestions}
        onChoose={(chosen) => onChange(name, chosen)}
      >
        {input}
      </SuggestionField>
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

  /** The other values of the element make ES-DE ignore this property. */
  function hasNoEffect({ needs }: PropertyDef): boolean {
    return !!needs?.some(([name, values]) => {
      const value = properties[name] ?? elementDef!.properties.find((each) => each.name === name)?.default;
      if (mixedOf(name) || (typeof value === "string" && value.includes("${"))) return false;
      if (value == null || value === "") return !values.includes(true);
      return values.length > 0 && !values.includes(value);
    });
  }

  function renderField(propDef: PropertyDef) {
    const { name } = propDef;
    const reason = lockReason?.(name);
    const from = origin?.(name);
    const link = variable?.(name);
    const showsPlace = isSet(name) && !!origin && (from?.label ?? "theme.xml") !== mainPlace;
    const isIgnored = isSet(name) && hasNoEffect(propDef);
    const text = mixedOf(name) ? "different values" : written?.(name) ?? textOf(properties[name]);
    return (
      <div key={name} className="prop-item">
        <PropertyHelp
          propDef={propDef}
          written={isSet(name) ? text : undefined}
          onRemove={isSet(name) && !reason ? () => onChange(name, null) : undefined}
          onUseVariable={onUseVariable && !reason ? () => onUseVariable(name) : undefined}
        />
        <fieldset
          className={`prop-field${isSet(name) ? "" : " is-default"}`}
          disabled={!!reason}
          title={reason ?? from?.detail}
        >
          <div className="prop-row">
            <label className="prop-label" title={name}>
              {breakable(name)}
              {reason && (
                <span className="prop-lock" role="img" aria-label={reason}>
                  <Icon name="lock" size={12} />
                </span>
              )}
            </label>
            {renderInput(propDef)}
          </div>
          {(link || showsPlace || isIgnored) && (
            <div className="prop-notes">
              {isIgnored && <p className="prop-ignored">No effect now. It needs: {propDef.onlyWhen}.</p>}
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
              {showsPlace && (
                <p className="prop-origin" title={from?.label}>
                  {from?.label ?? "theme.xml"}
                </p>
              )}
            </div>
          )}
        </fieldset>
      </div>
    );
  }

  const inOrder = SECTIONS.flatMap(({ title }) => elementDef.properties.filter((propDef) => sectionOf(propDef) === title));
  const isFirst = ({ name }: PropertyDef) => first === null || first.has(name);
  const place = inOrder.filter((propDef) => isFirst(propDef) && sectionOf(propDef) === PLACE);
  const look = inOrder.filter((propDef) => isFirst(propDef) && sectionOf(propDef) !== PLACE);
  const more = inOrder.filter((propDef) => !isFirst(propDef));

  const section = (title: string, content: ReactNode, extra?: ReactNode, count?: number) => (
    <section className="prop-section">
      <div className="section-title">
        <button className="section-toggle" aria-expanded={!closed.has(title)} onClick={() => toggle(title)}>
          {title}{" "}
          {count !== undefined && <span className="count">{count}</span>}
          <Icon name="chevron" size={14} />
        </button>
        {extra}
      </div>
      {!closed.has(title) && <div className="inspector-body">{content}</div>}
    </section>
  );

  return (
    <div className="inspector">
      <div className="inspector-header">
        {group ? (
          <>
            <h2>{group.count} elements selected</h2>
            <p className="inspector-hint">
              {group.types}. A change here applies to {group.count === 2 ? "both" : "all"} of them.
            </p>
          </>
        ) : (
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
        )}
        {mainPlace && <p className="prop-origin" title={mainPlace}>
            {mainPlace}
          </p>}
        {notice}
        {tools}
      </div>

      {place.length > 0 && section(PLACE, place.map(renderField), units && (
        <div className="segmented unit-choice" role="group" aria-label="Show sizes in">
          {(["px", "%"] as const).map((unit) => (
            <button
              key={unit}
              type="button"
              aria-pressed={units.unit === unit}
              title={unit === "px" ? `Pixels of a screen of ${units.reference.join(" × ")}` : "Parts of the screen, from 0 to 100"}
              onClick={() => units.onChoose(unit)}
            >
              {unit}
            </button>
          ))}
        </div>
      ))}
      {look.length > 0 && section("Content and look", look.map(renderField))}
      {more.length > 0 && section(
        MORE,
        more.map((propDef, index) => (
          <Fragment key={propDef.name}>
            {(!index || sectionOf(more[index - 1]) !== sectionOf(propDef)) && <h3>{sectionOf(propDef)}</h3>}
            {renderField(propDef)}
          </Fragment>
        )),
        undefined,
        more.length
      )}
    </div>
  );
}

const PLACE = "Position and size";
const MORE = "More properties";

/** The two numbers of a pair that is on one side of the screen only: left and right, or top and bottom. */
const SIDES: Record<string, string> = { width: "LR", height: "TB" };

const LAYERS = [
  { to: "front", label: "To front", title: "in front of all the others", icon: "toFront" },
  { to: "up", label: "One up", title: "in front of the next one (Ctrl+])", icon: "oneUp" },
  { to: "down", label: "One down", title: "behind the next one (Ctrl+[)", icon: "oneDown" },
  { to: "back", label: "To back", title: "behind all the others", icon: "toBack" },
] as const;

/** The value as the file has it. */
const textOf = (value: unknown) =>
  (Array.isArray(value) ? value : [value])
    .map((part) => (typeof part === "number" ? String(Math.round(part * 1e5) / 1e5) : String(part)))
    .join(" ");

// Only to arrange the panel: the value type and the property name count, never the
// element type. What does not fit goes to the last section.
const SECTIONS: Array<{ title: string; has: (propDef: PropertyDef) => boolean }> = [
  { title: PLACE, has: ({ name }) => /^(pos|size|origin|rotation.*|zIndex|(max|min|crop)Size)$/.test(name) },
  { title: "Text", has: ({ name, type }) => type !== "COLOR" && /font|^text|letter|line|(horizontal|vertical)Align|format|metadata|systemdata|container/i.test(name) },
  { title: "Image", has: ({ name, type }) => type === "PATH" || (type !== "COLOR" && /image|tile|corner|flip|interpolation/i.test(name) && !/gradient|saturation|brightness/i.test(name)) },
  { title: "Colors", has: ({ name, type }) => type === "COLOR" || /opacity|gradient|saturation|brightness|dimming/i.test(name) },
  { title: "Other", has: () => true },
];
const sectionOf = (propDef: PropertyDef) => SECTIONS.find(({ has }) => has(propDef))!.title;

/** The closed sections, the same for all elements while the page is open. */
let closedSections: ReadonlySet<string> = new Set([MORE]);

function mostCommon(values: string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** `horizontalAlignment` breaks the line between the words. */
const breakable = (name: string) =>
  name.split(/(?=[A-Z])/).flatMap((word, index) => (index ? [<wbr key={index} />, word] : [word]));
