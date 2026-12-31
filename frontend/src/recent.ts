// The themes that the user opened on this computer: only their folders, the time and a small
// picture. They stay in this browser.

const STORAGE_KEY = "esth:recent:v1";
const MAX_THEMES = 6;
const PICTURE_WIDTH = 480;

export interface RecentTheme {
  folder: string;
  /** When it was opened last, in milliseconds. */
  opened: number;
  /** The address of a small JPEG image, with the image inside. */
  picture?: string;
}

export function loadRecent(): RecentTheme[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((theme) => typeof theme?.folder === "string" && typeof theme.opened === "number") : [];
  } catch {
    return [];
  }
}

function store(list: RecentTheme[]): RecentTheme[] {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // No space: the list is only a help.
  }
  return list;
}

/** Puts the theme first in the list. */
export function rememberTheme(folder: string, now = Date.now()): RecentTheme[] {
  const list = loadRecent();
  const known = list.find((theme) => theme.folder === folder);
  return store([{ ...known, folder, opened: now }, ...list.filter((theme) => theme !== known)].slice(0, MAX_THEMES));
}

export const forgetTheme = (folder: string): RecentTheme[] => store(loadRecent().filter((theme) => theme.folder !== folder));

/** Gives the space of the pictures back: the work of the user is more important. */
export const forgetPictures = (): RecentTheme[] => store(loadRecent().map(({ folder, opened }) => ({ folder, opened })));

/** Keeps a small copy of the canvas. */
export function keepPicture(folder: string, canvas: HTMLCanvasElement): void {
  if (!canvas.width || !canvas.height) return;
  const small = document.createElement("canvas");
  small.width = PICTURE_WIDTH;
  small.height = Math.round((PICTURE_WIDTH * canvas.height) / canvas.width);
  const context = small.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  // Where the theme draws nothing, ES-DE is black.
  context.fillRect(0, 0, small.width, small.height);
  context.drawImage(canvas, 0, 0, small.width, small.height);
  const picture = small.toDataURL("image/jpeg", 0.75);
  store(loadRecent().map((theme) => (theme.folder === folder ? { ...theme, picture } : theme)));
}

const partsOf = (folder: string) => folder.split(/[\\/]/).filter(Boolean);

export const nameOf = (folder: string) => partsOf(folder).pop() ?? folder;

/** The two folders that contain it: `ES-DE/themes`. */
export const placeOf = (folder: string) => partsOf(folder).slice(-3, -1).join("/");

/** `Today, 14:10`, `Yesterday`, `3 days ago`, or the date. */
export function whenOf(time: number, now = Date.now()): string {
  const day = (value: number) => new Date(value).setHours(0, 0, 0, 0);
  // A day can have 23 or 25 hours.
  const days = Math.round((day(now) - day(time)) / 86_400_000);
  const two = (value: number) => String(value).padStart(2, "0");
  const date = new Date(time);
  if (days <= 0) return `Today, ${two(date.getHours())}:${two(date.getMinutes())}`;
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
