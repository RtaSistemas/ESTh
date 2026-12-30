import type { FileEdits, ThemeElement, ThemeModel } from "./schema/types";

export const THEME_FILE = "theme.xml";

// Copy to edit. The original texts (`source`) are only referenced: copying them
// on each history step would waste memory.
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

/** The properties that the model changes in an element of a file. */
export function fileProperties(model: ThemeModel, file: string, place: number | string): Record<string, unknown> {
  const entry = model.files?.[file];
  return entry?.added?.[place]?.properties ?? entry?.edits[place] ?? {};
}

/** A key for a new element, which no other in the file uses. */
export function newKey(file: FileEdits | undefined): string {
  let number = 1;
  while (file?.added?.[`new${number}`]) number++;
  return `new${number}`;
}

/** All names written in the theme, also those of variants that are not on the screen. */
export function namesIn(texts: string[]): Set<string> {
  const names = texts.flatMap((text) => [...text.matchAll(/\sname\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]);
  return new Set(names.flatMap(([, double, single]) => (double ?? single).split(/[,\s]+/)));
}

/** The files, other than theme.xml, that have edits. */
export function editedFiles(model: ThemeModel): string[] {
  return Object.entries(model.files ?? {})
    .filter(([name, file]) => name !== THEME_FILE && isEdited(file))
    .map(([name]) => name);
}

/** Where the editor keeps the version of each file that it wrote. */
export function revisionKey(folder: string, file: string): string {
  return file === THEME_FILE ? folder : `${folder}/${file}`;
}

/**
 * The model that goes to the backend. A file without edits (after an Undo) matters
 * only if the editor already wrote it: then it goes back to the original. If not,
 * what is on the disk counts.
 */
export function outgoing(model: ThemeModel, revisions: Record<string, string>): ThemeModel {
  if (!model.files) return model;
  const files = Object.entries(model.files).filter(
    ([name, file]) => isEdited(file) || revisionKey(model.folder ?? "", name) in revisions
  );
  return { ...model, files: Object.fromEntries(files) };
}

/**
 * The model with the original text of *name*, for an edit in it. It applies to all
 * history steps: with the text, an Undo after a save also undoes the file on the
 * disk.
 */
export function withFile(model: ThemeModel, folder: string, name: string, source: string, saved: boolean): ThemeModel {
  const known = model.files?.[name];
  if (model.folder !== folder || (known && (saved || isEdited(known) || known.source === source))) return model;
  const file: FileEdits = name === THEME_FILE ? { edits: {} } : { source, edits: {} };
  return { ...model, files: { ...model.files, [name]: file } };
}

// ES-DE joins elements with the same type and name into one, so a repeated name
// would change the element that exists.
export function unusedName(type: string, elements: ThemeElement[], taken: Set<string> = new Set()): string {
  const used = new Set([...taken, ...elements.filter((el) => el.type === type).map((el) => el.name)]);
  let number = 1;
  while (used.has(`${type}${number}`)) number++;
  return `${type}${number}`;
}
