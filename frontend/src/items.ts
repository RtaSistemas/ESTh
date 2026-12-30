// O que o canvas mostra. No modo "Só o theme.xml", são os elementos do
// arquivo. No modo "Tema completo", são os elementos que o backend montou com
// os includes e as variantes; só dá para editar o que veio do theme.xml.

import { resolveVariable } from "./schema/types";
import type { Schema, ThemeElement, ThemeModel, ViewName } from "./schema/types";
import type { Drawable, SystemEntry } from "./render/elements";

export interface Source {
  file: string;
  /** Posição em `model.views[view]`; null quando não dá para editar. */
  index: number | null;
}

export interface ComposedElement extends Drawable {
  sources: Record<string, Source>;
  indices: number[];
  /** Também definido fora de uma <view> direta do theme.xml. */
  shared: boolean;
}

export interface Preview {
  options: Record<"variants" | "colorSchemes" | "systems", Array<{ name: string; displayName: string }>> &
    Record<"fontSizes" | "aspectRatios", string[]>;
  selected: PreviewOptions;
  reference: [number, number];
  views: Record<ViewName, ComposedElement[]>;
  systemEntries: SystemEntry[];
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
  /** Para desenhar: valores finais, com os padrões do schema. */
  element: Drawable;
  /** Para o painel: os valores como estão no arquivo. */
  edited: ThemeElement;
  indices: number[];
  sources: Record<string, Source>;
  /** Só existe no theme.xml: pode ser removido. */
  removable: boolean;
}

/** Posição do modelo que uma edição altera; null quando outro arquivo decide. */
export function editTarget(item: Item, property: string): number | null {
  const source = item.sources[property];
  if (source) return source.index;
  return item.indices.length ? item.indices[item.indices.length - 1] : null;
}

/** Por que uma propriedade não pode ser editada; undefined quando pode. */
export function lockReason(item: Item, property: string): string | undefined {
  if (editTarget(item, property) !== null) return undefined;
  const file = item.sources[property]?.file;
  if (!file) return "Este elemento não está no theme.xml.";
  return file === "theme.xml"
    ? "Vem de um bloco do theme.xml que o editor não altera (variante ou proporção)."
    : `Vem de ${file}. O editor só altera o theme.xml.`;
}

function withDefaults(element: Drawable, schema: Schema): Drawable {
  const properties: Record<string, unknown> = {};
  for (const { name, default: value } of schema.elements[element.type]?.properties ?? []) {
    if (value != null) properties[name] = value;
  }
  for (const [name, value] of Object.entries(element.properties)) if (value != null) properties[name] = value;
  return { ...element, properties };
}

export function fileItems(model: ThemeModel, view: ViewName, schema: Schema, variables: Record<string, string>): Item[] {
  return model.views[view].map((element, index) => {
    const properties: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(element.properties)) {
      properties[name] = typeof value === "string" ? resolveVariable(value, variables) : value;
    }
    return {
      id: String(index),
      element: withDefaults({ ...element, properties }, schema),
      edited: element,
      indices: [index],
      sources: {},
      removable: true,
    };
  });
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const names = (elements: ThemeElement[]) => elements.map(({ type, name }) => `${type} ${name}`).join("\n");

/**
 * *base* é o modelo de que o preview foi feito. Enquanto o próximo não chega,
 * as edições feitas depois aparecem por cima. Se elementos entraram ou saíram,
 * as posições já não valem: nada é editável até o próximo.
 */
export function composedItems(
  preview: Preview,
  base: ThemeModel,
  model: ThemeModel,
  view: ViewName,
  schema: Schema
): Item[] {
  const elements = model.views[view];
  const stale = names(elements) !== names(base.views[view]);
  // `name="a, b"` no arquivo são dois elementos: tirar um tiraria os dois.
  const uses = new Map<number, number>();
  for (const { indices } of preview.views[view]) for (const index of indices) uses.set(index, (uses.get(index) ?? 0) + 1);
  return preview.views[view].map((composed) => {
    const { sources: found, indices, shared, ...drawable } = composed;
    const sources = { ...found };
    const properties = { ...composed.properties };
    const raw: Record<string, unknown> = { ...composed.properties };
    if (!stale) {
      for (const index of indices) {
        for (const [name, value] of Object.entries(elements[index].properties)) {
          const source = sources[name];
          if (source && source.index !== index) continue;
          const changed = !same(value, base.views[view][index].properties[name]);
          if (!source && !changed) continue;
          sources[name] = { file: "theme.xml", index };
          raw[name] = value;
          // Uma referência só o backend resolve: fica o valor anterior.
          if (changed && !(typeof value === "string" && value.includes("${"))) properties[name] = value;
        }
      }
    }
    return {
      id: `${composed.type} ${composed.name}`,
      element: withDefaults({ ...drawable, properties }, schema),
      edited: { type: composed.type, name: composed.name, properties: raw },
      indices: stale ? [] : indices,
      sources: stale
        ? Object.fromEntries(Object.entries(sources).map(([name, { file }]) => [name, { file, index: null }]))
        : sources,
      removable: !stale && !shared && indices.length > 0 && indices.every((index) => uses.get(index) === 1),
    };
  });
}
