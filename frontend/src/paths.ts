// The paths that the user can choose for a property.

import type { AssetKind } from "./schema/types";

/** The files in the folder of the theme (`GET /folder/assets`), with paths from that folder. */
export interface ThemeAssets {
  files: string[];
  /** One path with `${system.theme}`, and the systems that have the file. */
  bySystem: Array<{ path: string; systems: string[] }>;
  /** The names of all systems of ES-DE. */
  systems: string[];
}

const SYSTEM = "${system.theme}";

/** *path* as ES-DE reads it in *file*: it starts with `./`, which is the folder of that file. */
export function pathFrom(file: string, path: string): string {
  const from = file.split("/").slice(0, -1);
  const to = path.split("/");
  while (from.length && to.length > 1 && from[0] === to[0]) {
    from.shift();
    to.shift();
  }
  // `../a.png` alone does not operate in ES-DE.
  return ["."].concat(from.map(() => ".."), to).join("/");
}

/** Paths for files that the user does not have yet. */
const READY: Array<{ label: string; path: string }> = [
  { label: "A background for each system", path: `images/art/${SYSTEM}.jpg` },
  { label: "A logo for each system", path: `images/logos/${SYSTEM}.png` },
];

/** Those that are useful: a theme that already has its own sets does not need them. */
export function readyPaths(kind: AssetKind, { bySystem }: ThemeAssets) {
  if (kind !== "image" || bySystem.length > 1) return [];
  const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/"));
  return READY.filter(({ path }) => !bySystem.some((found) => folderOf(found.path) === folderOf(path)));
}

export const forSystem = (path: string, system: string) => path.replace(SYSTEM, system);
