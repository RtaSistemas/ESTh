// Sample games: the editor does not read the gamelist of the user. The games are not real.
// The labels are those of ES-DE in English, which is how themes are usually made.

/** The first ones have art, in `public/sample`. It is for the preview only: no theme gets it. */
export const GAMES = [
  "Iron Lion",
  "Box3D",
  "Iron Lion II",
  "Iron Lion III",
  "Blue Comet",
  "Castle of Embers",
  "Deep Harbor",
  "Drift Signal",
  "Emerald Path",
  "Forgotten Orbit",
  "Glass Mountain",
  "Hollow Lantern",
  "Iron Meadow",
  "Jade Circuit",
  "Kite and Thunder",
  "Lunar Orchard",
  "Midnight Ferry",
  "Northern Static",
  "Paper Kingdom",
  "Quiet Volcano",
];
const WITH_ART = 4;

const ART = ["miximage", "screenshot", "cover", "3dbox", "marquee", "physicalmedia", "fanart"];
/** The controller of the sample games, for a theme without its own badge. */
export const CONTROLLER_ART = "controller";

/** The image of a game for a list of `imageType`: the first type that it has. null: no image. */
export function artOf(imageType: string, game: number): string | null {
  // In ES-DE, `image` is a short form of `miximage, screenshot, titlescreen, cover`.
  const types = imageType.split(/[\s,]+/).map((type) => (type === "image" ? "miximage" : type));
  const type = game < WITH_ART && types.find((each) => ART.includes(each));
  return type ? `${type}-${game}` : null;
}

/** How many of the first games are favorites (they get the star in the list). */
export const FAVORITES = 4;

export const RATING = 4.5;

const RELEASE_DATE = new Date(1992, 8, 21);
const LAST_PLAYED = new Date(2024, 0, 15, 20, 30);
const CLOCK = new Date(2024, 0, 15, 14, 32);

const SYSTEM_DATA: Record<string, string> = {
  gamecount: "20 games (4 favorites)",
  gamecountGames: "20 games",
  gamecountGamesNoText: "20",
  gamecountFavorites: "4 favorites",
  gamecountFavoritesNoText: "4",
};

const METADATA: Record<string, string> = {
  name: GAMES[0],
  description:
    "The machines of the city do not obey any more. A young pilot starts the Iron Lion, the " +
    "only robot that can stop them. Cross the harbor, the towers and the old factory, find the " +
    "person who gave the order, and switch on the lights of the city before the moon goes down.",
  rating: String(RATING),
  developer: "Box3D Studio",
  publisher: "Box3D",
  genre: "Action / Platform",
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
  if (relative ?? isLastPlayed) return isLastPlayed ? "9 days ago" : "31 years ago";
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
