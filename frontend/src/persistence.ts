// Local storage of the project (localStorage): without it, closing the tab or
// reloading would lose the whole theme, because the state is only in the memory
// of React.
//
// Assets (image files imported from a folder) are not here, because localStorage
// does not accept binary data and has no space for it; IndexedDB keeps them
// (assetStorage.ts). If IndexedDB fails or is not available, an image `path` shows
// the placeholder until the folder is imported again, the same as for any path
// that is not resolved.

import type { Unit } from "./geometry";
import type { EditorMarks, PreviewOptions } from "./items";
import type { ColorSchemeInfo, ThemeModel, ViewName } from "./schema/types";

const STORAGE_KEY = "esth:project:v1";

export type Panel = "left" | "right";

export interface PersistedProject {
  model: ThemeModel;
  view: ViewName;
  selectedScheme: string;
  colorSchemes: ColorSchemeInfo[];
  variablesByScheme: Record<string, Record<string, string>>;
  // folder -> version of the theme.xml that the editor opened or wrote last
  revisions?: Record<string, string>;
  // Full theme (with the includes) or only theme.xml.
  fullTheme?: boolean;
  options?: Partial<PreviewOptions>;
  // What the user locked or hid, only in the editor.
  marks?: EditorMarks;
  // The panels that are closed.
  closed?: Panel[];
  // How the panel shows the sizes.
  unit?: Unit;
  // The model is the same as what was opened or written last.
  saved?: boolean;
}

function isThemeModel(value: unknown): value is ThemeModel {
  return (
    !!value &&
    typeof value === "object" &&
    "views" in value &&
    !!(value as ThemeModel).views &&
    typeof (value as ThemeModel).views === "object"
  );
}

export function loadPersistedProject(): PersistedProject | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !isThemeModel(parsed.model)) return null;
    return parsed as PersistedProject;
  } catch {
    // Damaged JSON, localStorage not available (private mode in some browsers),
    // etc. The restore is best effort and must never stop the editor: it starts
    // with the start screen.
    return null;
  }
}

/** False if the browser refused it: localStorage has a size limit. */
export function savePersistedProject(project: PersistedProject): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    return true;
  } catch {
    // An old project must not come back in place of this one.
    clearPersistedProject();
    return false;
  }
}

/** A new visit, and not a reload of the page or the button to go back. */
export function isNewVisit(): boolean {
  const [visit] = performance.getEntriesByType?.("navigation") ?? [];
  return !visit || (visit as PerformanceNavigationTiming).type === "navigate";
}

export function clearPersistedProject(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // the same
  }
}
