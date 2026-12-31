// Sample game: the editor does not read the gamelist of the user. The labels are
// those of ES-DE in English, which is how themes are usually made.

export const GAMES = [
  "Super Mario World",
  "Sonic the Hedgehog",
  "Street Fighter II",
  "Chrono Trigger",
  "Metroid",
  "Castlevania",
  "Mega Man X",
  "Contra",
  "Donkey Kong Country",
  "F-Zero",
  "Final Fight",
  "Gradius III",
  "Kirby Super Star",
  "Pilotwings",
  "R-Type",
  "Secret of Mana",
  "Star Fox",
  "Super Metroid",
  "Tetris Attack",
  "Zombies Ate My Neighbors",
];

/** How many of the first games are favorites (they get the star in the list). */
export const FAVORITES = 2;

export const RATING = 4.5;

const RELEASE_DATE = new Date(1990, 10, 21);
const LAST_PLAYED = new Date(2024, 0, 15, 20, 30);
const CLOCK = new Date(2024, 0, 15, 14, 32);

const SYSTEM_DATA: Record<string, string> = {
  gamecount: "20 games (2 favorites)",
  gamecountGames: "20 games",
  gamecountGamesNoText: "20",
  gamecountFavorites: "2 favorites",
  gamecountFavoritesNoText: "2",
};

const METADATA: Record<string, string> = {
  name: GAMES[0],
  description:
    "Mario and Luigi are on vacation in Dinosaur Land when Princess Toadstool disappears. " +
    "With the help of Yoshi, they cross seven worlds, forests, ghost houses and castles to " +
    "find her and to free the dinosaurs that Bowser has trapped inside magic eggs.",
  rating: String(RATING),
  developer: "Nintendo EAD",
  publisher: "Nintendo",
  genre: "Platform / Run Jump",
  players: "1-2",
  favorite: "yes",
  completed: "no",
  kidgame: "no",
  broken: "no",
  playcount: "4",
  playtime: "2 hours",
  altemulator: "",
};

export interface SampleSystem {
  name: string;
  fullName: string;
}

export function systemData(field: string, system: SampleSystem): string {
  if (field === "name") return system.name;
  if (field === "fullname") return system.fullName;
  return SYSTEM_DATA[field] ?? "";
}

export function metadata(field: string, system: SampleSystem): string {
  if (field === "systemName" || field === "sourceSystemName") return system.name;
  if (field === "systemFullname" || field === "sourceSystemFullname") return system.fullName;
  return METADATA[field] ?? "";
}

export function dateText(field: string, format: string, relative: boolean | null | undefined): string {
  const isLastPlayed = field === "lastplayed";
  if (relative ?? isLastPlayed) return isLastPlayed ? "9 days ago" : "34 years ago";
  return strftime(format, isLastPlayed ? LAST_PLAYED : RELEASE_DATE);
}

export function clockText(format: string): string {
  return strftime(format, CLOCK);
}

const two = (value: number) => String(value).padStart(2, "0");

const FIELDS: Record<string, (date: Date) => string> = {
  Y: (d) => String(d.getFullYear()),
  m: (d) => two(d.getMonth() + 1),
  d: (d) => two(d.getDate()),
  H: (d) => two(d.getHours()),
  M: (d) => two(d.getMinutes()),
  S: (d) => two(d.getSeconds()),
};

/** The six date codes of ES-DE (timeToString, in TimeUtil.cpp); any other code shows nothing. */
export function strftime(format: string, date: Date): string {
  return format.replace(/%(.?)/gs, (_, code) => FIELDS[code]?.(date) ?? "");
}

/** Buttons that ES-DE shows in the help bar, by view. */
export const HELP: Record<"system" | "gamelist", Array<[entry: string, label: string]>> = {
  system: [
    ["start", "menu"],
    ["a", "select"],
    ["x", "screensaver"],
    ["left/right", "choose"],
  ],
  gamelist: [
    ["back", "options"],
    ["start", "menu"],
    ["a", "select"],
    ["b", "back"],
    ["x", "view media"],
    ["y", "favorites"],
    ["left/right", "system"],
    ["thumbstickclick", "random"],
  ],
};
