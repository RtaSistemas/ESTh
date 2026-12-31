// Several elements in the panel, as if they were one: the properties that all of them have, and
// which of the values are different.

import { fileOf, type Item } from "./items";
import type { ElementDef, PropertyDef, Schema, ThemeElement } from "./schema/types";

export interface Group {
  element: ThemeElement;
  elementDef: ElementDef;
  /** Only the properties with more than one value; for a pair, which axis is different. */
  mixed: Record<string, [boolean, boolean]>;
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const folderOf = (file: string) => file.slice(0, file.lastIndexOf("/") + 1);

/** The narrowest range: a number in it is correct in all of them. */
const limit = (values: Array<number | null>, pick: (...numbers: number[]) => number) => {
  const known = values.filter((value): value is number => value !== null);
  return known.length ? pick(...known) : null;
};

export function groupOf(items: Item[], schema: Schema): Group {
  const definitions = items.map(({ element }) => schema.elements[element.type]);
  const properties: Record<string, unknown> = {};
  const mixed: Group["mixed"] = {};
  const shared: PropertyDef[] = [];

  for (const first of definitions[0].properties) {
    const each = definitions.map((definition) => definition.properties.find(({ name }) => name === first.name));
    const known = each.filter((definition): definition is PropertyDef => !!definition);
    if (known.length < items.length) continue;
    if (known.some(({ type, validValues }) => type !== first.type || !same(validValues, first.validValues))) continue;
    // A path starts at the folder of its file: the same text would be another image.
    if (first.type === "PATH" && new Set(items.map((item) => folderOf(fileOf(item, first.name)))).size > 1) continue;

    const written = items.map(({ edited }) => edited.properties[first.name] ?? null);
    const values = written.map((value, index) => value ?? known[index].default ?? null);
    const isSame = values.every((value) => same(value, values[0]));
    if (!isSame) {
      const axis = (at: 0 | 1) => !values.every((value) => Array.isArray(value) && Array.isArray(values[0]) && value[at] === values[0][at]);
      mixed[first.name] = first.type === "NORMALIZED_PAIR" ? [axis(0), axis(1)] : [true, true];
    }
    if (written.some((value) => value !== null)) {
      properties[first.name] = values.find((value) => value !== null);
    }
    shared.push({
      ...first,
      default: isSame ? values[0] : null,
      minValue: limit(known.map(({ minValue }) => minValue), Math.max),
      maxValue: limit(known.map(({ maxValue }) => maxValue), Math.min),
    });
  }
  const names = new Set(shared.map(({ name }) => name));
  return {
    element: { type: "", name: "", properties },
    elementDef: {
      ...definitions[0],
      properties: shared,
      common: [...new Set(definitions.flatMap(({ common }) => common ?? []))].filter((name) => names.has(name)),
    },
    mixed,
  };
}

/** `2 text, 1 image`: how many elements of each type. */
export function countTypes(items: Item[]): string {
  const counts = new Map<string, number>();
  for (const { element } of items) counts.set(element.type, (counts.get(element.type) ?? 0) + 1);
  return [...counts].map(([type, count]) => `${count} ${type}`).join(", ");
}
