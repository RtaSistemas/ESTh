// Types of the internal model, which mirror backend/app/schema/es_de_elements.py
// and the payload of GET /schema. Kept in sync by hand for now; generating this
// from the backend is a possible improvement.

export type PropType =
  | "NORMALIZED_PAIR"
  | "PATH"
  | "BOOLEAN"
  | "COLOR"
  | "UNSIGNED_INTEGER"
  | "FLOAT"
  | "STRING";

/** `folder` is a folder with files, and not one file. */
export type AssetKind = "image" | "font" | "video" | "animation" | "folder";

/** A known value of a text property. */
export interface Suggestion {
  value: string;
  help: string;
  /** It does not go in a list with other values. */
  alone: boolean;
}

export interface PropertyDef {
  name: string;
  type: PropType;
  default: unknown;
  minValue: number | null;
  maxValue: number | null;
  validValues: string[] | null;
  suggestions?: Suggestion[];
  /** ES-DE ignores the values after these. */
  maxSuggestions?: number | null;
  /** The property has an effect only in this condition. */
  onlyWhen: string | null;
  /** The same condition: each property and its values (none: any value). Null when it depends on more than the element. */
  needs?: [name: string, values: unknown[]][] | null;
  /** What it does, in one or two sentences. */
  help?: string;
  /** The side of the screen that the number is a part of: "screen" is the two, for a pair. */
  unit?: "screen" | "width" | "height" | "shorter" | null;
  /** False when ES-DE uses it but the preview does not draw it. */
  inPreview?: boolean;
  /** The files that a PATH takes. */
  asset?: AssetKind | null;
}

export interface ElementDef {
  group: "primary" | "secondary";
  views: ("system" | "gamelist")[];
  instancesPerView: "single" | "multiple";
  defaultZIndex: number;
  /** What a new element needs to show something. */
  newValues?: Record<string, unknown>;
  /** What people change most: the panel shows it first. */
  common?: string[];
  properties: PropertyDef[];
}

export interface Schema {
  referenceResolution: [number, number];
  elements: Record<string, ElementDef>;
}

export interface ThemeElement {
  type: string;
  name: string;
  properties: Record<string, unknown>;
  // Position in the imported file; absent in an element created in the editor.
  // The backend uses it to find the text to change: never change or copy it.
  ref?: number;
  // Only in a moved or copied element: [property, text, attributes] as they were in
  // the theme. The export uses the text where the property did not change.
  base?: Array<[string, string, Record<string, string>]>;
}

export type ViewName = "system" | "gamelist";

/** Changes in elements that are not in `views`: the includes and the blocks of theme.xml. */
export interface FileEdits {
  // The text of the file before the edits; for theme.xml, it is the `source` of the model.
  source?: string;
  // The version on the disk, if the editor changed `source` itself (when it creates a
  // variant, for example); empty for a new file.
  revision?: string;
  // Position of the element in the file (`place`) -> property -> value.
  edits: Record<string, Record<string, unknown>>;
  // Position of the variable in the file -> text.
  variables?: Record<string, string>;
  // Key -> new variable. `container` is the position of the block, including those of color schemes.
  newVariables?: Record<string, { container: number; name: string; text: string }>;
  // Position of the element -> new name.
  names?: Record<string, string>;
  // Positions of the removed elements.
  removed?: number[];
  // Key -> new element. `container` is the position of the block in the file.
  added?: Record<string, ThemeElement & { container: number; view: ViewName }>;
}

export interface ThemeModel {
  views: Record<ViewName, ThemeElement[]>;
  warnings: string[];
  // Global variables of the theme (<variables> block directly under <theme>), which
  // do not depend on a colorScheme (example: font paths, spacerImage). Merged with
  // the variables of the selected colorScheme (variablesByScheme) before COLOR/PATH
  // is resolved for the canvas.
  variables: Record<string, string>;
  // Text of the imported theme.xml; absent in a theme created in the editor. The
  // export changes only what was edited in this text, so nothing else is lost.
  source?: string;
  // Folder that the theme came from. It is in the model, and not beside it, so that
  // Undo never joins the content of one theme with the folder of another.
  folder?: string;
  // Path in the theme -> edits in it.
  files?: Record<string, FileEdits>;
}

export interface ColorSchemeInfo {
  name: string;
  displayName: string;
}

// The value of a COLOR/PATH property can be a literal ("FFFFFFFF"), a complete
// variable reference ("${gameNameColor}") or a variable inside a longer text
// ("./_inc/images/${bgGradient}"). Replaces each "${name}" that it finds; one
// without a matching variable stays as it is (an unresolved reference, not an
// error).
export function resolveVariable(
  rawValue: string,
  variables: Record<string, string> | undefined
): string {
  if (!variables) return rawValue;
  return rawValue.replace(/\$\{([^}]+)\}/g, (whole, name) => variables[name] ?? whole);
}
