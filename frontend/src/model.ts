import type { ThemeElement, ThemeModel } from "./schema/types";

// Cópia para editar. `source` (o arquivo original, imutável) é só
// referenciado: copiá-lo a cada passo do histórico gastaria memória à toa.
export function cloneModel({ source, ...rest }: ThemeModel): ThemeModel {
  const copy: ThemeModel = structuredClone(rest);
  return source === undefined ? copy : { ...copy, source };
}

// O ES-DE junta elementos de mesmo tipo e nome em um só, então um nome
// repetido alteraria o elemento que já existe.
export function unusedName(type: string, elements: ThemeElement[]): string {
  const used = new Set(elements.filter((el) => el.type === type).map((el) => el.name));
  let number = 1;
  while (used.has(`${type}${number}`)) number++;
  return `${type}${number}`;
}
