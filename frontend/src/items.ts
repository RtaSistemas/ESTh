// O que o canvas mostra. No modo "Só o theme.xml", são os elementos do
// arquivo. No modo "Tema completo", são os elementos que o backend montou com
// os includes e as variantes; cada propriedade diz em que arquivo se grava.

import { fileProperties, THEME_FILE } from "./model";
import { resolveVariable } from "./schema/types";
import type { PropertyDef, Schema, ThemeElement, ThemeModel, ViewName } from "./schema/types";
import { chainOf, fromText, locationOf, variablesOf, type VariableDefinition } from "./variables";
import type { Drawable, SystemEntry } from "./render/elements";

export interface Source {
  file: string;
  /** Posição em `model.views[view]`, se está em uma <view> direta do theme.xml. */
  index: number | null;
  /** Senão, posição do elemento no arquivo, ou a chave dele se é novo; null quando não dá para editar. */
  place?: number | string | null;
  /** Os blocos em volta: `variant "list"`. */
  block?: string;
  /** O que está escrito, quando não é igual ao valor final. */
  raw?: string;
  /** As definições de variáveis que ele usa, em `Preview.variables`. */
  uses?: number[];
}

/** Onde uma edição é gravada: no modelo, ou em um lugar de um arquivo. */
export type Target = { index: number } | { file: string; place: number | string } | { file: string; variable: number | string };

/** Um bloco em que um elemento novo pode ficar. */
export interface Destination {
  file: string;
  /** Posição do bloco no arquivo; o 0 do theme.xml é a parte principal, que está no modelo. */
  container: number;
  block: string;
}

export const isMain = ({ file, container }: Destination) => file === THEME_FILE && container === 0;

/** Um lugar do tema em que o elemento está definido. */
export interface Home {
  target: Target;
  label: string;
}

export interface ComposedElement extends Drawable {
  sources: Record<string, Source>;
  indices: number[];
  /** Onde mais o elemento é definido, na ordem em que o ES-DE lê. */
  places?: Source[];
}

export interface Preview {
  options: Record<"variants" | "colorSchemes" | "systems", Array<{ name: string; displayName: string }>> &
    Record<"fontSizes" | "aspectRatios", string[]> &
    // Os que o ES-DE aceita e o tema ainda não tem.
    Partial<Record<"unusedFontSizes" | "unusedAspectRatios", string[]>>;
  selected: PreviewOptions;
  reference: [number, number];
  views: Record<ViewName, ComposedElement[]>;
  systemEntries: SystemEntry[];
  /** Texto dos includes. */
  files?: Record<string, string>;
  /** Os blocos que valem para as opções escolhidas. */
  destinations?: Destination[];
  /** Os outros blocos dos mesmos arquivos, como os de outra variante. */
  otherDestinations?: Destination[];
  /** Todas as definições de variáveis lidas, e a que vale no fim para cada nome. */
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
  /** Para desenhar: valores finais, com os padrões do schema. */
  element: Drawable;
  /** Para o painel: os valores como estão no arquivo. */
  edited: ThemeElement;
  indices: number[];
  /** Os lugares em que ele é definido, na ordem em que o ES-DE lê; vazio no modo "Só o theme.xml". */
  locations: string[];
  /** Onde o elemento começa, se ele não está no modelo. */
  place: Source | null;
  sources: Record<string, Source>;
  /** De onde ele pode ser removido; vazio enquanto não dá para saber. */
  homes: Home[];
}

/** Os elementos do fundo para a frente. Um empate fica na ordem do tema. */
export function drawOrder(items: Item[], schema: Schema): Item[] {
  const zIndexOf = ({ element }: Item) =>
    (element.properties.zIndex as number) ?? schema.elements[element.type]?.defaultZIndex ?? 0;
  return [...items].sort((a, b) => zIndexOf(a) - zIndexOf(b));
}

const targetOf = ({ index, file, place }: Source): Target | null =>
  index != null ? { index } : place != null ? { file, place } : null;

/** De onde vem o valor; uma propriedade que ninguém definiu vai para o elemento do theme.xml, ou para o primeiro lugar. */
function sourceOf(item: Item, property: string): Source | null {
  if (item.sources[property]) return item.sources[property];
  if (item.indices.length) return { file: THEME_FILE, index: item.indices[item.indices.length - 1] };
  return item.place;
}

/** O que uma edição altera; null enquanto não dá para saber. */
export function editTarget(item: Item, property: string): Target | null {
  const source = sourceOf(item, property);
  return source && targetOf(source);
}

/** Por que uma propriedade não pode ser editada; undefined quando pode. */
export function lockReason(item: Item, property: string): string | undefined {
  if (editTarget(item, property)) return undefined;
  const file = item.sources[property]?.file;
  return file ? `O editor não consegue gravar em ${file}.` : "O preview está sendo atualizado.";
}

export interface Origin {
  label: string;
  detail: string;
}

/** Onde a edição é gravada, quando não é em uma <view> direta do theme.xml. */
export function originOf(item: Item, property: string): Origin | undefined {
  const source = sourceOf(item, property);
  if (!source || source.index !== null || source.place == null) return undefined;
  const { raw } = source;
  const label = locationOf(source);
  const detail = [
    `${item.sources[property] ? "Está" : "Vai ser gravado"} em ${label}.`,
    "A mudança vale para tudo o que usa este trecho, como outros sistemas ou variantes.",
  ];
  if (raw?.includes("${")) detail.push(`No arquivo: ${raw}.`);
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

/** Um campo de texto ou de cor mostra o que está escrito; os outros, o valor final. */
const isText = ({ type }: PropertyDef) => type === "STRING" || type === "PATH" || type === "COLOR";

export function fileItems(model: ThemeModel, view: ViewName, schema: Schema, variables: Record<string, string>): Item[] {
  return model.views[view].map((element, index) => {
    const properties: Record<string, unknown> = {};
    const definitions = new Map(schema.elements[element.type]?.properties.map((each) => [each.name, each]));
    for (const [name, value] of Object.entries(element.properties)) {
      const definition = definitions.get(name);
      const text = typeof value === "string" ? resolveVariable(value, variables) : undefined;
      // Sem o valor da variável, um número fica com o padrão do ES-DE.
      if (text !== undefined && definition && !isText(definition)) properties[name] = text.includes("${") ? undefined : fromText(text, definition);
      else properties[name] = text ?? value;
    }
    return {
      id: String(index),
      element: withDefaults({ ...element, properties }, schema),
      // Um campo de número não mostra `${tamanho}`: fica o valor dela.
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
  const stale = names(elements) !== names(base.views[view]) || model.source !== base.source;
  // O mesmo para um include que mudou no disco desde a edição.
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
    // Uma variável editada depois do preview muda todos os valores que a usam.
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
      // Uma referência só o backend resolve: fica o valor anterior.
      if (!(typeof value === "string" && value.includes("${"))) properties[name] = value;
    };
    for (const where of places.map(place)) {
      if (where.place == null) continue;
      const before = editsOf(base, where);
      for (const [name, value] of Object.entries(editsOf(model, where))) {
        const source = sources[name];
        const isOther = source && (source.file !== where.file || source.place !== where.place);
        if (isOther || same(value, before[name])) continue;
        sources[name] = { ...where, raw: undefined };
        show(name, value);
      }
    }
    if (!stale) {
      for (const index of indices) {
        for (const [name, value] of Object.entries(elements[index].properties)) {
          const source = sources[name];
          if (source && source.index !== index) continue;
          const changed = !same(value, base.views[view][index].properties[name]);
          if (!source && !changed) continue;
          if (changed) {
            sources[name] = { file: THEME_FILE, index };
            show(name, value);
          } else if (textual.has(name)) {
            // Um número que é variável fica com o valor final.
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
 * O que mais sai do tema com estes lugares: `<view name="system, gamelist">` e
 * `name="a, b"` são um trecho só para vários elementos.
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
