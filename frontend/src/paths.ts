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

/** One path with `${system.theme}`, and what the check of its images found (`GET /folder/images`). */
export interface ImageSet {
  path: string;
  systems: string[];
  /** The size of most of the images, if there is one. */
  usualSize: [number, number] | null;
  smaller: Array<{ system: string; size: [number, number]; times: number }>;
  misnamed: Array<{ file: string; system: string }>;
}

export interface ImageCheck {
  sets: ImageSet[];
  systems: Array<{ name: string; fullName: string }>;
  /** What a person writes, only letters and digits -> the name of the system in a theme. */
  names: Record<string, string>;
}

/** `images/logos/${system.theme}.png` is "logos"; `${system.theme}/images/logo.svg` is "logo.svg". */
export function setTitle(path: string): string {
  const [name, folder] = path.split("/").reverse();
  return name.startsWith(SYSTEM) && folder ? folder : name;
}

const suffixOf = (file: string) => /\.[^./]*$/.exec(file)?.[0].toLowerCase().replace("jpeg", "jpg") ?? "";

/** The system that the name of a file tells, such as `Super Nintendo.png`. */
export function guessSystem(file: string, names: Record<string, string>): string | undefined {
  const key = file.replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return new Map(Object.entries(names)).get(key);
}

/** Why the image cannot go to *pattern* yet; undefined when it can. *others*: the systems of the other images. */
export function addProblem(file: string, system: string, pattern: string, others: string[]): string | undefined {
  const wanted = suffixOf(pattern);
  if (suffixOf(file) !== wanted) return `ES-DE looks for ${wanted} files here. Convert this one first`;
  if (!system) return "Choose the system";
  if (others.includes(system)) return "Another image has this system";
  return undefined;
}
