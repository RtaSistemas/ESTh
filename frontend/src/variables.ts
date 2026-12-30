// As variáveis do tema: de onde vem cada uma, quem a usa, e o que muda quando
// ela é editada.

import type { Item, Preview, Source } from "./items";
import { THEME_FILE } from "./model";
import type { PropertyDef, ThemeModel } from "./schema/types";

/** Uma definição que o ES-DE leu. A mesma variável pode ter várias; vale a última. */
export interface VariableDefinition {
  name: string;
  /** O valor final, e o texto escrito no arquivo. */
  value: string;
  raw: string;
  /** As definições que o texto usa. */
  uses: number[];
  file: string;
  /** Posição da variável no arquivo, ou a chave dela se é nova; null quando não dá para editar. */
  place: number | string | null;
  block: string;
}

export interface Variable extends VariableDefinition {
  /** O valor já não é o do preview. */
  changed: boolean;
}

const REFERENCE = /^\$\{[^}]+\}$/;

export const locationOf = ({ file, block }: Pick<Source, "file" | "block">) => (block ? `${file} › ${block}` : file);

/** As definições do preview com as edições feitas depois dele. */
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
    // Uma variável que só aponta para outra (`${x}`) muda junto com ela.
    const linked = !changed && REFERENCE.test(raw) && definition.uses.length === 1 ? found[definition.uses[0]] : null;
    found.push({
      ...definition,
      place: isKnown ? place : null,
      raw,
      // Uma referência nova só o backend resolve.
      value: linked?.changed ? linked.value : changed && !raw.includes("${") ? raw : definition.value,
      changed: changed || !!linked?.changed,
    });
  }
  return found;
}

/**
 * As variáveis que decidem este valor, da mais próxima à mais distante. Vazia
 * se o valor não é exatamente uma variável do tema.
 */
export function chainOf({ raw, uses }: Pick<Source, "raw" | "uses">, variables: Variable[]): Variable[] {
  if (!raw || !REFERENCE.test(raw) || uses?.length !== 1) return [];
  const next = variables[uses[0]];
  return next ? [next, ...chainOf(next, variables)] : [];
}

/** Um texto livre se edita como está escrito, com a variável dentro. */
export const isWritten = ({ type, validValues }: PropertyDef) => type === "PATH" || (type === "STRING" && !validValues);

/** As variáveis que uma edição desta propriedade pode mudar. */
export function linkedVariables(item: Item, property: PropertyDef | undefined, variables: Variable[]): Variable[] {
  const source = item.sources[property?.name ?? ""];
  return !property || !source || isWritten(property) ? [] : chainOf(source, variables);
}

/** Quantos valores das duas telas usam cada definição, direto ou por outra variável. */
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

/** O valor como se escreve no arquivo; o mesmo formato do backend. */
export function toText(value: unknown): string {
  if (Array.isArray(value)) return value.map((part: number) => part.toFixed(5)).join(" ");
  return typeof value === "number" ? String(Number(value.toFixed(5))) : String(value ?? "");
}

/** O valor de um texto; undefined se só o backend sabe (um caminho de arquivo). */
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

/** O texto serve de valor para a propriedade? Um caminho ou texto livre sempre serve. */
export function fits(text: string, definition: PropertyDef): boolean {
  if (definition.type === "COLOR") return isColor(text);
  if (definition.type === "BOOLEAN") return /^(true|false|yes|no|0|1)$/i.test(text);
  if (definition.validValues) return definition.validValues.includes(text);
  return definition.type === "PATH" || fromText(text, definition) !== undefined;
}

/**
 * O valor de uma propriedade como texto de uma variável nova: o que está escrito,
 * ou o valor final quando ele já usa uma variável, que talvez ainda não exista
 * no começo do tema.
 */
export function textForVariable(item: Item, definition: PropertyDef): string {
  const source = item.sources[definition.name];
  if (source?.raw !== undefined && (definition.type === "PATH" || !source.uses?.length)) return source.raw;
  return toText(item.element.properties[definition.name]);
}

export const isColor = (text: string) => /^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(text);

/** A cor escolhida, com a transparência da anterior; sem ela, se o autor não a escreveu. */
export const pickColor = (picked: string, before: string) =>
  picked.slice(1).toUpperCase() + (isColor(before) ? before.slice(6) : "FF");
