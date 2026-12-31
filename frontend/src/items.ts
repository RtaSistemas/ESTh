// What the canvas shows. In the "Only theme.xml" mode, the elements of the file.
// In the "Full theme" mode, the elements that the backend built with the includes
// and the variants; each property tells in which file it is written.

import { fileProperties, THEME_FILE } from "./model";
import { resolveVariable } from "./schema/types";
import type { PropertyDef, Schema, ThemeElement, ThemeModel, ViewName } from "./schema/types";
import { chainOf, fromText, locationOf, variablesOf, type VariableDefinition } from "./variables";
import { isHidden, type Drawable, type SystemEntry } from "./render/elements";

export interface Source {
  file: string;
  /** Position in `model.views[view]`, if it is in a direct <view> of theme.xml. */
  index: number | null;
  /** If not, position of the element in the file, or its key if it is new; null when it cannot be edited. */
  place?: number | string | null;
  /** The blocks around it: `variant "list"`. */
  block?: string;
  /** The order in which ES-DE reads: the value with the highest number stays. */
  order?: number;
  /** The names of the `<aspectRatio>` around it, or around the `<include>` of its file. */
  aspectRatio?: string;
  /** What is written, when it is not the same as the final value. */
  raw?: string;
  /** The variable definitions that it uses, in `Preview.variables`. */
  uses?: number[];
}

/** Where an edit is written: in the model, or in a place of a file. */
export type Target = { index: number } | { file: string; place: number | string } | { file: string; variable: number | string };

/** A block in which a new element can go. */
export interface Destination {
  file: string;
  /** Position of the block in the file; 0 of theme.xml is the main part, which is in the model. */
  container: number;
  block: string;
}

export const isMain = ({ file, container }: Destination) => file === THEME_FILE && container === 0;

/** A place of the theme that defines the element. */
export interface Home {
  target: Target;
  label: string;
}

export interface ComposedElement extends Drawable {
  sources: Record<string, Source>;
  indices: number[];
  /** Where else the element is defined, in the order in which ES-DE reads. */
  places?: Source[];
}

export const ANIMATIONS = ["instant", "slide", "fade"] as const;
export type Animation = (typeof ANIMATIONS)[number];
export type ScreenChange =
  | "systemToSystem"
  | "systemToGamelist"
  | "gamelistToGamelist"
  | "gamelistToSystem"
  | "startupToSystem"
  | "startupToGamelist";

/** A `<transitions>` of capabilities.xml. */
export interface TransitionProfile {
  /** Empty in a new one: the backend makes it from the label. */
  name: string;
  label: string;
  selectable: boolean;
  /** Empty: the profile does not give it. */
  values: Record<ScreenChange, Animation | "">;
}

export interface Preview {
  options: Record<"variants" | "colorSchemes" | "systems", Array<{ name: string; displayName: string }>> &
    Record<"fontSizes" | "aspectRatios", string[]> &
    // Those that ES-DE accepts and the theme does not have yet.
    Partial<Record<"unusedFontSizes" | "unusedAspectRatios" | "hiddenTransitions", string[]>> & {
      transitions?: TransitionProfile[];
    };
  selected: PreviewOptions;
  /** The profile that a variant or an included file chooses; empty when ES-DE uses the first one. */
  chosenTransitions?: string;
  reference: [number, number];
  views: Record<ViewName, ComposedElement[]>;
  systemEntries: SystemEntry[];
  /** Text of the includes. */
  files?: Record<string, string>;
  /** The blocks that apply to the chosen options. */
  destinations?: Destination[];
  /** The other blocks of the same files, such as those of another variant. */
  otherDestinations?: Destination[];
  /** All variable definitions read, and the one that counts at the end for each name. */
  variables?: VariableDefinition[];
  currentVariables?: number[];
  warnings: string[];
}

export interface PreviewOptions {
  variant: string;
  colorScheme: string;
  fontSize: string;
  aspectRatio: string;
  system: string;
}

export interface Item {
  id: string;
  /** To draw: final values, with the defaults of the schema. */
  element: Drawable;
  /** For the panel: the values as they are in the file. */
  edited: ThemeElement;
  indices: number[];
  /** The places that define it, in the order in which ES-DE reads; empty in the "Only theme.xml" mode. */
  locations: string[];
  /** Where the element starts, if it is not in the model. */
  place: Source | null;
  sources: Record<string, Source>;
  /** Where it can be removed from; empty while this is not known. */
  homes: Home[];
}

/**
 * What the user locked or hid, only in the editor: never in the theme. Without a choice,
 * an element that fills the screen is locked, because it is behind all the others.
 */
export type EditorMarks = Record<string, { locked?: boolean; hidden?: boolean }>;

/** The name of the element in the marks: the same in the two modes, and other for each theme. */
export const markKey = (folder: string | undefined, view: ViewName, { type, name }: { type: string; name: string }) =>
  [folder ?? "", view, type, name].join("|");

const zIndexIn = (schema: Schema) => ({ element }: Item) =>
  (element.properties.zIndex as number) ?? schema.elements[element.type]?.defaultZIndex ?? 0;

const hasZIndex = ({ element }: Item, schema: Schema) =>
  !!schema.elements[element.type]?.properties.some(({ name }) => name === "zIndex");

/** The elements from back to front. A tie keeps the order of the theme. */
export function drawOrder(items: Item[], schema: Schema): Item[] {
  const zIndexOf = zIndexIn(schema);
  return [...items].sort((a, b) => zIndexOf(a) - zIndexOf(b));
}

/**
 * The values of `zIndex` that put *item* in front of or behind all the others; null
 * if it is already there. An element without this property is always on top in ES-DE.
 */
export function layerOf(item: Item, items: Item[], schema: Schema): { front: number | null; back: number | null } {
  const zIndexOf = zIndexIn(schema);
  const others = items
    .filter((each) => each.id !== item.id && hasZIndex(each, schema))
    .map(zIndexOf);
  if (!others.length) return { front: null, back: null };
  const [own, highest, lowest] = [zIndexOf(item), Math.max(...others), Math.min(...others)];
  return {
    front: own > highest ? null : Math.floor(highest) + 1,
    back: own < lowest ? null : Math.ceil(lowest) - 1,
  };
}

/**
 * The value of `zIndex` that puts *item* past the next one, in front of it (*isUp*) or
 * behind it; null if there is none. Those with the same number are passed together.
 */
export function stepOf(item: Item, items: Item[], schema: Schema, isUp: boolean): number | null {
  const zIndexOf = zIndexIn(schema);
  const order = drawOrder(items, schema).filter(
    (each) => each.id === item.id || (!isHidden(each.element) && hasZIndex(each, schema))
  );
  if (!isUp) order.reverse();
  const after = order.slice(order.findIndex(({ id }) => id === item.id) + 1);
  if (!after.length) return null;
  const near = zIndexOf(after[0]);
  const far = after.map(zIndexOf).find((each) => each !== near);
  const whole = isUp ? Math.floor(near) + 1 : Math.ceil(near) - 1;
  const fits = far === undefined || (isUp ? whole < far : whole > far);
  return fits ? whole : (near + far!) / 2;
}

const targetOf = ({ index, file, place }: Source): Target | null =>
  index != null ? { index } : place != null ? { file, place } : null;

/** Where the value comes from; a property that nobody defined goes to the element of theme.xml, or to the first place. */
function sourceOf(item: Item, property: string): Source | null {
  if (item.sources[property]) return item.sources[property];
  if (item.indices.length) return { file: THEME_FILE, index: item.indices[item.indices.length - 1] };
  return item.place;
}

/** The file in which the value is, or will be: a path with `./` starts at its folder. */
export const fileOf = (item: Item, property: string): string => sourceOf(item, property)?.file ?? THEME_FILE;

/**
 * Where a copy can go: the place of the position, and then the other places of the element, from
 * the last one that ES-DE reads. An early place can be without the variables of a later one.
 */
export function copyDestinations(item: Item, destinations: Destination[]): Destination[] {
  const later = Object.values(item.sources).sort((a, b) => (b.order ?? 0) - (a.order ?? 0));
  const found = [sourceOf(item, "pos"), ...later].flatMap((source) =>
    destinations.filter(({ file, block }) => file === source?.file && block === (source.block ?? ""))
  );
  return found.length ? [...new Set(found)] : [{ file: THEME_FILE, container: 0, block: "" }];
}

/**
 * ES-DE reads the place of *property* after that of *other*: a value of *other* that is
 * written there replaces the one that it has now.
 */
export function isLater(item: Item, property: string, other: string): boolean {
  const [source, before] = [item.sources[property], item.sources[other]];
  return !!source && (!before || (source.order ?? 0) > (before.order ?? 0));
}

/** The screen formats that the value belongs to; undefined when it applies to all. */
export const ratioOf = (item: Item, property: string): string | undefined => sourceOf(item, property)?.aspectRatio;

/** What an edit changes; null while this is not known. */
export function editTarget(item: Item, property: string): Target | null {
  const source = sourceOf(item, property);
  return source && targetOf(source);
}

/** Why a property cannot be edited; undefined when it can. */
export function lockReason(item: Item, property: string): string | undefined {
  if (editTarget(item, property)) return undefined;
  const file = item.sources[property]?.file;
  return file ? `The editor cannot write to ${file}.` : "The preview is being updated.";
}

export interface Origin {
  label: string;
  detail: string;
}

/** Where the edit is written, when it is not in a direct <view> of theme.xml. */
export function originOf(item: Item, property: string): Origin | undefined {
  const source = sourceOf(item, property);
  if (!source || source.index !== null || source.place == null) return undefined;
  const { raw } = source;
  const label = locationOf(source);
  const detail = [
    `${item.sources[property] ? "It is" : "It will be written"} in ${label}.`,
    "The change applies to all that use this piece, such as other systems or variants.",
  ];
  if (raw?.includes("${")) detail.push(`In the file: ${raw}.`);
  return { label, detail: detail.join(" ") };
}

function withDefaults(element: Drawable, schema: Schema): Drawable {
  const properties: Record<string, unknown> = {};
  for (const { name, default: value } of schema.elements[element.type]?.properties ?? []) {
    if (value != null) properties[name] = value;
  }
  for (const [name, value] of Object.entries(element.properties)) if (value != null) properties[name] = value;
  return { ...element, properties };
}

/** A text or color field shows what is written; the others, the final value. */
const isText = ({ type }: PropertyDef) => type === "STRING" || type === "PATH" || type === "COLOR";

export function fileItems(model: ThemeModel, view: ViewName, schema: Schema, variables: Record<string, string>): Item[] {
  return model.views[view].map((element, index) => {
    const properties: Record<string, unknown> = {};
    const definitions = new Map(schema.elements[element.type]?.properties.map((each) => [each.name, each]));
    for (const [name, value] of Object.entries(element.properties)) {
      const definition = definitions.get(name);
      const text = typeof value === "string" ? resolveVariable(value, variables) : undefined;
      // Without the value of the variable, a number has the default of ES-DE.
      if (text !== undefined && definition && !isText(definition)) properties[name] = text.includes("${") ? undefined : fromText(text, definition);
      else properties[name] = text ?? value;
    }
    return {
      id: String(index),
      element: withDefaults({ ...element, properties }, schema),
      // A number field does not show `${size}`: it has the value of the variable.
      edited: {
        ...element,
        properties: Object.fromEntries(
          Object.entries(element.properties).map(([name, value]) => {
            const definition = definitions.get(name);
            return [name, definition && !isText(definition) ? properties[name] : value];
          })
        ),
      },
      indices: [index],
      locations: [],
      place: null,
      sources: {},
      homes: [{ target: { index }, label: THEME_FILE }],
    };
  });
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const names = (elements: ThemeElement[]) => elements.map(({ type, name }) => `${type} ${name}`).join("\n");

/**
 * *base* is the model that the preview was made from. Until the next one arrives,
 * the edits made later appear on top. If elements came in or left, the positions
 * are no longer valid: nothing can be edited until the next one.
 */
export function composedItems(
  preview: Preview,
  base: ThemeModel,
  model: ThemeModel,
  view: ViewName,
  schema: Schema
): Item[] {
  const elements = model.views[view];
  const stale = names(elements) !== names(base.views[view]) || model.source !== base.source;
  // The same for an include that changed on the disk after the edit.
  const isKnown = (file: string) =>
    file === THEME_FILE || (model.files?.[file]?.source ?? preview.files?.[file]) === preview.files?.[file];
  const place = (source: Source): Source =>
    !stale && isKnown(source.file) ? source : { ...source, index: null, place: null };
  const editsOf = (from: ThemeModel, { file, place }: Source) => fileProperties(from, file, place ?? -1);
  const variables = variablesOf(preview, base, model);
  return preview.views[view].map((composed) => {
    const { sources: found, indices, places = [], ...drawable } = composed;
    const sources = Object.fromEntries(Object.entries(found).map(([name, source]) => [name, place(source)]));
    const properties = { ...composed.properties };
    const raw: Record<string, unknown> = { ...composed.properties };
    for (const [name, source] of Object.entries(found)) {
      const isText = typeof composed.properties[name] === "string";
      if (source.index === null && source.raw !== undefined && isText) raw[name] = source.raw;
    }
    // A variable edited after the preview changes all the values that use it.
    for (const definition of schema.elements[composed.type]?.properties ?? []) {
      const { name } = definition;
      const [variable] = sources[name] ? chainOf(sources[name], variables) : [];
      if (!variable?.changed) continue;
      const value = fromText(variable.value, definition);
      if (value === undefined) continue;
      properties[name] = value;
      if (typeof value !== "string") raw[name] = value;
    }
    const textual = new Set(schema.elements[composed.type]?.properties.filter(isText).map(({ name }) => name));
    const show = (name: string, value: unknown) => {
      if (typeof value !== "string" || textual.has(name)) raw[name] = value;
      // Only the backend resolves a reference: the previous value stays.
      if (!(typeof value === "string" && value.includes("${"))) properties[name] = value;
    };
    for (const where of places.map(place)) {
      if (where.place == null) continue;
      const before = editsOf(base, where);
      for (const [name, value] of Object.entries(editsOf(model, where))) {
        const source = sources[name];
        const isOther = source && (source.file !== where.file || source.place !== where.place);
        if ((isOther && (where.order ?? 0) <= (source.order ?? 0)) || same(value, before[name])) continue;
        sources[name] = { ...where, raw: undefined };
        show(name, value);
      }
    }
    if (!stale) {
      for (const index of indices) {
        const order = Math.max(0, ...Object.values(found).map((source) => (source.index === index ? source.order ?? 0 : 0)));
        for (const [name, value] of Object.entries(elements[index].properties)) {
          const source = sources[name];
          const changed = !same(value, base.views[view][index].properties[name]);
          if (source && source.index !== index && !(changed && order > (source.order ?? 0))) continue;
          if (!source && !changed) continue;
          if (changed) {
            sources[name] = { file: THEME_FILE, index, order };
            show(name, value);
          } else if (textual.has(name)) {
            // A number that is a variable has the final value.
            raw[name] = value;
          }
        }
      }
    }
    return {
      id: `${composed.type} ${composed.name}`,
      element: withDefaults({ ...drawable, properties }, schema),
      edited: { type: composed.type, name: composed.name, properties: raw },
      indices: stale ? [] : indices,
      locations: [...new Set([...(indices.length ? [THEME_FILE] : []), ...places.map(locationOf)])],
      place: places.length ? place(places[0]) : null,
      sources,
      homes: [
        ...(stale ? [] : indices.map((index) => ({ target: { index }, label: THEME_FILE }))),
        ...places.map(place).flatMap((where) => {
          const target = targetOf(where);
          return target ? [{ target, label: locationOf(where) }] : [];
        }),
      ],
    };
  });
}

export const sameTarget = (a: Target, b: Target) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What else leaves the theme with these places: `<view name="system, gamelist">` and
 * `name="a, b"` are one piece of text for more than one element.
 */
export function alsoRemoved(preview: Preview, view: ViewName, removed: Item[], targets: Target[]): string[] {
  const gone = new Set(removed.map(({ id }) => `${view} ${id}`));
  const found = Object.entries(preview.views).flatMap(([name, elements]) =>
    elements
      .filter(({ type, name: own, places = [], indices }) => {
        if (gone.has(`${name} ${type} ${own}`)) return false;
        const itsTargets = [
          ...(name === view ? indices.map((index) => ({ index })) : []),
          ...places.flatMap((source) => targetOf(source) ?? []),
        ];
        return itsTargets.some((itsTarget) => targets.some((target) => sameTarget(target, itsTarget)));
      })
      .map(({ name: own }) => (name === view ? own : `${own} (${name})`))
  );
  return [...new Set(found)];
}
