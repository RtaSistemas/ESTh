import { describe, expect, it } from "vitest";
import { addProblem, guessSystem, setTitle, forSystem, pathFrom, readyPaths, type ThemeAssets } from "../src/paths";

describe("pathFrom", () => {
  it.each([
    ["theme.xml", "a.png", "./a.png"],
    ["theme.xml", "images/a.png", "./images/a.png"],
    ["parts/list.xml", "images/a.png", "./../images/a.png"],
    ["parts/list.xml", "parts/images/a.png", "./images/a.png"],
    ["a/b/list.xml", "a/c/x.png", "./../c/x.png"],
    ["a/a/list.xml", "a.png", "./../../a.png"],
  ])("in %s, %s is %s: ES-DE accepts only a path that starts with ./", (file, path, expected) => {
    expect(pathFrom(file, path)).toBe(expected);
  });
});

describe("readyPaths", () => {
  const assets = (...paths: string[]): ThemeAssets => ({
    files: [],
    bySystem: paths.map((path) => ({ path, systems: ["snes"] })),
    systems: ["gb", "snes"],
  });
  const shown = (found: ThemeAssets) => readyPaths("image", found).map(({ path }) => path);

  it("a theme without images gets a path for the backgrounds and one for the logos", () => {
    expect(shown(assets())).toEqual(["images/art/${system.theme}.jpg", "images/logos/${system.theme}.png"]);
  });

  it("does not offer a folder that the theme already uses, also with another type of file", () => {
    expect(shown(assets("images/logos/${system.theme}.svg"))).toEqual(["images/art/${system.theme}.jpg"]);
  });

  it("does not appear in a theme with its own sets, nor for fonts", () => {
    expect(shown(assets("x/${system.theme}.svg", "y/${system.theme}.svg"))).toEqual([]);
    expect(readyPaths("font", assets())).toEqual([]);
  });

  it("shows the name of the file of a system", () => {
    expect(forSystem("images/art/${system.theme}.jpg", "snes")).toBe("images/art/snes.jpg");
  });
});

describe("images for the systems", () => {
  const names = { snes: "snes", supernintendo: "snes" };
  const art = "images/art/${system.theme}.jpg";

  it("the title of a set is the part that is its own", () => {
    expect(setTitle("images/logos/${system.theme}.png")).toBe("logos");
    expect(setTitle("${system.theme}/images/logo.svg")).toBe("logo.svg");
    expect(setTitle("${system.theme}.png")).toBe("${system.theme}.png");
  });
  it("reads the system in the name of the file", () => {
    expect(guessSystem("Super-Nintendo.v2.PNG", names)).toBeUndefined();
    expect(guessSystem("Super Nintendo.PNG", names)).toBe("snes");
    expect(guessSystem("constructor.png", names)).toBeUndefined();
  });
  it("tells why an image is not ready", () => {
    expect(addProblem("a.JPEG", "snes", art, ["gb", ""])).toBeUndefined();
    expect(addProblem("a.png", "snes", art, [])).toMatch(/looks for .jpg/);
    expect(addProblem("a.jpg", "", art, [""])).toBe("Choose the system");
    expect(addProblem("a.jpg", "snes", art, ["snes"])).toMatch(/Another image/);
  });
});
