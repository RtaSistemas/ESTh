import { describe, expect, it } from "vitest";
import { forSystem, pathFrom, readyPaths, type ThemeAssets } from "../src/paths";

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
