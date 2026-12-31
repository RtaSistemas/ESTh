// The variables of the theme: where each one comes from, who uses it, and what
// changes when it is edited.

import type { Item, Preview, Source } from "./items";
import { THEME_FILE } from "./model";
import type { PropertyDef, ThemeModel } from "./schema/types";

/** A definition that ES-DE read. The same variable can have more than one; the last one counts. */
export interface VariableDefinition {
  name: string;
  /** The final value, and the text written in the file. */
  value: string;
  raw: string;
  /** The definitions that the text uses. */
  uses: number[];
  file: string;
  /** Position of the variable in the file, or its key if it is new; null when it cannot be edited. */
  place: number | string | null;
  block: string;
}

export interface Variable extends VariableDefinition {
  /** The value is no longer that of the preview. */
  changed: boolean;
}

const REFERENCE = /^\$\{[^}]+\}$/;

export const locationOf = ({ file, block }: Pick<Source, "file" | "block">) => (block ? `${file} › ${block}` : file);

/** The definitions of the preview with the edits made after it. */
export function variablesOf(preview: Preview, base: ThemeModel, model: ThemeModel): Variable[] {
  const found: Variable[] = [];
  for (const definition of preview.variables ?? []) {
    const { file, place } = definition;
    const isKnown =
      model.source === base.source &&
      (file === THEME_FILE || (model.files?.[file]?.source ?? preview.files?.[file]) === preview.files?.[file]);
    const textIn = ({ files }: ThemeModel) =>
      files?.[file]?.newVariables?.[place ?? -1]?.text ?? files?.[file]?.variables?.[place ?? -1];
    const edit = isKnown ? textIn(model) : undefined;
    const changed = edit !== undefined && edit !== textIn(base);
    const raw = changed ? edit : definition.raw;
    // A variable that only points to another one (`${x}`) changes with it.
    const linked = !changed && REFERENCE.test(raw) && definition.uses.length === 1 ? found[definition.uses[0]] : null;
    found.push({
      ...definition,
      place: isKnown ? place : null,
      raw,
      // Only the backend resolves a new reference.
      value: linked?.changed ? linked.value : changed && !raw.includes("${") ? raw : definition.value,
      changed: changed || !!linked?.changed,
    });
  }
  return found;
}

/**
 * The variables that decide this value, from the nearest to the farthest. Empty if
 * the value is not exactly one variable of the theme.
 */
export function chainOf({ raw, uses }: Pick<Source, "raw" | "uses">, variables: Variable[]): Variable[] {
  if (!raw || !REFERENCE.test(raw) || uses?.length !== 1) return [];
  const next = variables[uses[0]];
  return next ? [next, ...chainOf(next, variables)] : [];
}

/** A free text is edited as it is written, with the variable in it. */
const isWritten = ({ type, validValues }: PropertyDef) => type === "PATH" || (type === "STRING" && !validValues);

/** The variables that an edit of this property can change. */
export function linkedVariables(item: Item, property: PropertyDef | undefined, variables: Variable[]): Variable[] {
  const source = item.sources[property?.name ?? ""];
  return !property || !source || isWritten(property) ? [] : chainOf(source, variables);
}

/** How many values of the two screens use each definition, directly or through another variable. */
export function countUses(preview: Preview): number[] {
  const definitions = preview.variables ?? [];
  const counts = definitions.map(() => 0);
  for (const { sources } of [...preview.views.system, ...preview.views.gamelist]) {
    for (const { uses = [] } of Object.values(sources)) {
      const reached = new Set<number>();
      const pending = [...uses];
      for (let index = pending.pop(); index !== undefined; index = pending.pop()) {
        if (reached.has(index)) continue;
        reached.add(index);
        pending.push(...definitions[index].uses);
      }
      for (const index of reached) counts[index]++;
    }
  }
  return counts;
}

/** The value as it is written in the file; the same format as the backend. */
export function toText(value: unknown): string {
  if (Array.isArray(value)) return value.map((part: number) => part.toFixed(5)).join(" ");
  return typeof value === "number" ? String(Number(value.toFixed(5))) : String(value ?? "");
}

/** The value of a text; undefined if only the backend knows it (a file path). */
export function fromText(text: string, { type }: PropertyDef): unknown {
  if (type === "PATH") return undefined;
  if (type === "NORMALIZED_PAIR") {
    const parts = text.trim().split(/\s+/).map(Number);
    return parts.length === 2 && parts.every(Number.isFinite) ? parts : undefined;
  }
  if (type === "FLOAT" || type === "UNSIGNED_INTEGER") return Number.isFinite(Number(text)) ? Number(text) : undefined;
  if (type === "BOOLEAN") return /^[1ty]/i.test(text.trim());
  return text;
}

/** Is the text a correct value for the property? A path or a free text always is. */
export function fits(text: string, definition: PropertyDef): boolean {
  if (definition.type === "COLOR") return isColor(text);
  if (definition.type === "BOOLEAN") return /^(true|false|yes|no|0|1)$/i.test(text);
  if (definition.validValues) return definition.validValues.includes(text);
  return definition.type === "PATH" || fromText(text, definition) !== undefined;
}

/**
 * The value of a property as the text of a new variable: what is written, or the
 * final value when it already uses a variable, which perhaps does not exist yet at
 * the start of the theme.
 */
export function textForVariable(item: Item, definition: PropertyDef): string {
  const source = item.sources[definition.name];
  if (source?.raw !== undefined && (definition.type === "PATH" || !source.uses?.length)) return source.raw;
  return toText(item.element.properties[definition.name]);
}

export const isColor = (text: string) => /^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(text);

/**
 * The chosen color, with the transparency of the previous one; without it, if the author
 * did not write it. A color that was invisible becomes visible: that is why the user chose one.
 */
export function pickColor(picked: string, before: string): string {
  const alpha = isColor(before) ? before.slice(6) : "FF";
  return picked.slice(1).toUpperCase() + (alpha === "00" ? "FF" : alpha);
}

/** 0 to 100. */
export const opacityOf = (color: string) => Math.round((parseInt(color.slice(6) || "FF", 16) / 255) * 100);

export function withOpacity(color: string, percent: number): string {
  const alpha = Math.round((Math.min(100, Math.max(0, percent)) / 100) * 255);
  return color.slice(0, 6) + alpha.toString(16).toUpperCase().padStart(2, "0");
}
