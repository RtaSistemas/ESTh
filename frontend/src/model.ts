import type { FileEdits, ThemeElement, ThemeModel } from "./schema/types";

export const THEME_FILE = "theme.xml";

// Cópia para editar. Os textos originais (`source`) são só referenciados:
// copiá-los a cada passo do histórico gastaria memória à toa.
export function cloneModel({ source, files, ...rest }: ThemeModel): ThemeModel {
  const copy: ThemeModel = structuredClone(rest);
  if (source !== undefined) copy.source = source;
  if (files) {
    copy.files = Object.fromEntries(
      Object.entries(files).map(([name, file]) => [name, cloneFile(file)])
    );
  }
  return copy;
}

function cloneFile({ source, ...rest }: FileEdits): FileEdits {
  const copy: FileEdits = structuredClone(rest);
  return source === undefined ? copy : { ...copy, source };
}

export const isEdited = ({ revision, edits, variables = {}, names = {}, removed = [], added = {}, newVariables = {} }: FileEdits) =>
  revision !== undefined ||
  [...Object.values(edits), variables, names, removed, added, newVariables].some((values) => Object.keys(values).length > 0);

/** As propriedades que o modelo muda em um elemento de um arquivo. */
export function fileProperties(model: ThemeModel, file: string, place: number | string): Record<string, unknown> {
  const entry = model.files?.[file];
  return entry?.added?.[place]?.properties ?? entry?.edits[place] ?? {};
}

/** Uma chave para um elemento novo, que nenhum outro do arquivo usa. */
export function newKey(file: FileEdits | undefined): string {
  let number = 1;
  while (file?.added?.[`new${number}`]) number++;
  return `new${number}`;
}

/** Todos os nomes escritos no tema, também os de variantes que não estão na tela. */
export function namesIn(texts: string[]): Set<string> {
  const names = texts.flatMap((text) => [...text.matchAll(/\sname\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]);
  return new Set(names.flatMap(([, double, single]) => (double ?? single).split(/[,\s]+/)));
}

/** Os arquivos, além do theme.xml, que têm edições. */
export function editedFiles(model: ThemeModel): string[] {
  return Object.entries(model.files ?? {})
    .filter(([name, file]) => name !== THEME_FILE && isEdited(file))
    .map(([name]) => name);
}

/** Onde o editor guarda a versão de cada arquivo que gravou. */
export function revisionKey(folder: string, file: string): string {
  return file === THEME_FILE ? folder : `${folder}/${file}`;
}

/**
 * O modelo que vai para o backend. Um arquivo sem edições (depois de um
 * Desfazer) só importa se o editor já o gravou: aí ele volta ao original.
 * Senão, vale o que está no disco.
 */
export function outgoing(model: ThemeModel, revisions: Record<string, string>): ThemeModel {
  if (!model.files) return model;
  const files = Object.entries(model.files).filter(
    ([name, file]) => isEdited(file) || revisionKey(model.folder ?? "", name) in revisions
  );
  return { ...model, files: Object.fromEntries(files) };
}

/**
 * O modelo com o texto original de *name*, para uma edição nele. Vale para
 * todos os passos do histórico: com o texto, um Desfazer depois de salvar
 * também desfaz o arquivo no disco.
 */
export function withFile(model: ThemeModel, folder: string, name: string, source: string, saved: boolean): ThemeModel {
  const known = model.files?.[name];
  if (model.folder !== folder || (known && (saved || isEdited(known) || known.source === source))) return model;
  const file: FileEdits = name === THEME_FILE ? { edits: {} } : { source, edits: {} };
  return { ...model, files: { ...model.files, [name]: file } };
}

// O ES-DE junta elementos de mesmo tipo e nome em um só, então um nome
// repetido alteraria o elemento que já existe.
export function unusedName(type: string, elements: ThemeElement[], taken: Set<string> = new Set()): string {
  const used = new Set([...taken, ...elements.filter((el) => el.type === type).map((el) => el.name)]);
  let number = 1;
  while (used.has(`${type}${number}`)) number++;
  return `${type}${number}`;
}
