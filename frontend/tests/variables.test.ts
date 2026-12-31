import { describe, expect, it } from "vitest";
import { composedItems, fileItems, type Preview } from "../src/items";
import type { PropertyDef, Schema, ThemeModel } from "../src/schema/types";
import { chainOf, countUses, fits, fromText, isColor, linkedVariables, opacityOf, pickColor, textForVariable, toText, variablesOf, withOpacity } from "../src/variables";

const prop = (name: string, type: PropertyDef["type"], validValues: string[] | null = null): PropertyDef => ({
  name, type, default: null, minValue: null, maxValue: null, validValues, onlyWhen: null,
});
const PROPS = [prop("color", "COLOR"), prop("pos", "NORMALIZED_PAIR"), prop("text", "STRING"), prop("path", "PATH")];
const SCHEMA: Schema = {
  referenceResolution: [1920, 1080],
  elements: {
    text: { group: "secondary", views: ["gamelist"], instancesPerView: "multiple", defaultZIndex: 40, properties: PROPS },
  },
};
const define = (name: string, raw: string, value: string, uses: number[], place: number) => ({
  name, raw, value, uses, place, file: "colors.xml", block: 'colorScheme "dark"',
});
const source = (raw: string, uses: number[]) => ({ file: "theme.xml", index: null, place: 0, raw, uses });
// main -> title; title and main are used; spot is a pair; mix joins two.
const PREVIEW = {
  files: { "colors.xml": "<theme/>" },
  variables: [
    define("main", "FF0000", "FF0000", [], 0),
    define("title", "${main}", "FF0000", [0], 1),
    define("spot", "0.1 0.2", "0.1 0.2", [], 2),
  ],
  views: {
    system: [],
    gamelist: [
      {
        type: "text", name: "a", indices: [], places: [],
        properties: { color: "FF0000", pos: [0.1, 0.2], text: "FF0000", path: "" },
        sources: {
          color: source("${title}", [1]),
          pos: source("${spot}", [2]),
          text: source("${main}", [0]),
          path: source("./${main}/${title}.png", [0, 1]),
        },
      },
    ],
  },
} as unknown as Preview;
const BASE: ThemeModel = { views: { system: [], gamelist: [] }, warnings: [], variables: {}, folder: "/t", source: "a" };
const withVariables = (variables: Record<string, string>, text = "<theme/>"): ThemeModel => ({
  ...BASE, files: { "colors.xml": { source: text, edits: {}, variables } },
});
const names = (list: Array<{ name: string }>) => list.map(({ name }) => name);

describe("variables of the theme", () => {
  it("the chain goes from the nearest variable to the farthest, only for a value that is one whole variable", () => {
    const variables = variablesOf(PREVIEW, BASE, BASE);
    expect(names(chainOf(source("${title}", [1]), variables))).toEqual(["title", "main"]);
    expect(chainOf(source("./${main}/${title}.png", [0, 1]), variables)).toEqual([]);
    expect(chainOf(source("${system.name}", []), variables)).toEqual([]);
  });

  it("a free text is edited as it is written", () => {
    const variables = variablesOf(PREVIEW, BASE, BASE);
    const [item] = composedItems(PREVIEW, BASE, BASE, "gamelist", SCHEMA);
    const linked = (name: string) => names(linkedVariables(item, PROPS.find((p) => p.name === name), variables));
    expect(linked("color")).toEqual(["title", "main"]);
    expect(linked("pos")).toEqual(["spot"]);
    expect(linked("text")).toEqual([]);
    expect(names(linkedVariables(item, prop("text", "STRING", ["x"]), variables))).toEqual(["main"]);
  });

  it("counts the direct uses and those through another variable, once for each value", () => {
    expect(countUses(PREVIEW)).toEqual([3, 2, 1]);
  });

  it("an edit appears in all that uses the variable, before the next preview", () => {
    const model = withVariables({ 0: "0000FF", 2: "0.5 0.6" });
    const [main, title] = variablesOf(PREVIEW, BASE, model);
    expect([main.value, title.value, title.raw]).toEqual(["0000FF", "0000FF", "${main}"]);
    const [item] = composedItems(PREVIEW, BASE, model, "gamelist", SCHEMA);
    expect(item.element.properties).toMatchObject({ color: "0000FF", pos: [0.5, 0.6], text: "0000FF" });
    expect(item.edited.properties).toMatchObject({ color: "${title}", pos: [0.5, 0.6] });
    // The preview already shows the edit: nothing more to put on top.
    expect(variablesOf(PREVIEW, model, model)[0].changed).toBe(false);
  });

  it("does not edit if the file or theme.xml is not that of the preview any more", () => {
    const places = (model: ThemeModel) => variablesOf(PREVIEW, BASE, model).map(({ place }) => place);
    expect(places(BASE)).toEqual([0, 1, 2]);
    expect(places(withVariables({ 0: "0000FF" }, "<other/>"))).toEqual([null, null, null]);
    expect(places({ ...BASE, source: "b" })).toEqual([null, null, null]);
  });
});

it("text and value convert in both directions", () => {
  expect([toText([0.1, 0.25]), toText(0.1 + 0.2), toText(true), toText("a")]).toEqual(["0.10000 0.25000", "0.3", "true", "a"]);
  const [, pair] = PROPS;
  expect([fromText("0.1  0.25", pair), fromText("0.1", pair), fromText("x y", pair)]).toEqual([[0.1, 0.25], undefined, undefined]);
  expect([fromText("0.3", prop("n", "FLOAT")), fromText("x", prop("n", "FLOAT"))]).toEqual([0.3, undefined]);
  expect([fromText("true", prop("b", "BOOLEAN")), fromText("false", prop("b", "BOOLEAN"))]).toEqual([true, false]);
  expect(fromText("a.png", prop("p", "PATH"))).toBeUndefined();
});

it("the choice of a color makes an invisible one visible", () => {
  expect(pickColor("#00ff00", "FF000000")).toBe("00FF00FF");
});

it("the opacity of a color, in percent", () => {
  expect(["FF0000", "FF0000FF", "FF000080", "FF000000"].map(opacityOf)).toEqual([100, 100, 50, 0]);
  expect([withOpacity("FF0000", 50), withOpacity("FF0000FF", 0), withOpacity("FF000000", 120)]).toEqual(["FF000080", "FF000000", "FF0000FF"]);
});

it("the choice of a color keeps the transparency", () => {
  expect([pickColor("#00ff00", "FF000080"), pickColor("#00ff00", "FF0000"), pickColor("#00ff00", "${x}")]).toEqual([
    "00FF0080", "00FF00", "00FF00FF",
  ]);
  expect([isColor("FF00"), isColor("FF0000"), isColor("0.5 0.5")]).toEqual([false, true, false]);
});

describe("new variables", () => {
  it("offers only those that are correct for the property", () => {
    const cases: Array<[string, PropertyDef, boolean]> = [
      ["FF0000", prop("c", "COLOR"), true],
      ["abc", prop("c", "COLOR"), false],
      ["0.1 0.2", prop("p", "NORMALIZED_PAIR"), true],
      ["0.1", prop("p", "NORMALIZED_PAIR"), false],
      ["0.1", prop("f", "FLOAT"), true],
      ["x", prop("f", "FLOAT"), false],
      ["true", prop("b", "BOOLEAN"), true],
      ["0.5", prop("b", "BOOLEAN"), false],
      ["left", prop("s", "STRING", ["left"]), true],
      ["up", prop("s", "STRING", ["left"]), false],
      ["./a.png", prop("x", "PATH"), true],
    ];
    for (const [text, definition, expected] of cases) expect([text, fits(text, definition)]).toEqual([text, expected]);
  });

  it("starts with the final value, but a path stays as it is written", () => {
    const [item] = composedItems(PREVIEW, BASE, BASE, "gamelist", SCHEMA);
    const text = (name: string) => textForVariable(item, PROPS.find((each) => each.name === name)!);
    expect([text("color"), text("pos"), text("path")]).toEqual(["FF0000", "0.10000 0.20000", "./${main}/${title}.png"]);
  });

  it("are edited by their key, before a save", () => {
    const preview = {
      ...PREVIEW, variables: [{ ...PREVIEW.variables![0], place: "new1" }, ...PREVIEW.variables!.slice(1)],
    };
    const created = (text: string): ThemeModel => ({
      ...BASE,
      files: { "colors.xml": { source: "<theme/>", edits: {}, newVariables: { new1: { container: 0, name: "main", text } } } },
    });
    expect(variablesOf(preview, created("FF0000"), created("00FF00"))[0]).toMatchObject({ value: "00FF00", changed: true });
    expect(variablesOf(preview, created("FF0000"), created("FF0000"))[0].changed).toBe(false);
  });
});

it("a number or pair that is a variable appears with its value, or with the default", () => {
  const model: ThemeModel = {
    ...BASE,
    views: { system: [], gamelist: [{ type: "text", name: "a", properties: { pos: "${spot}", color: "${main}" } }] },
  };
  const [known] = fileItems(model, "gamelist", SCHEMA, { spot: "0.1 0.2", main: "FF0000" });
  expect(known.element.properties).toEqual({ pos: [0.1, 0.2], color: "FF0000" });
  expect(known.edited.properties).toEqual({ pos: [0.1, 0.2], color: "${main}" });
  const [unknown] = fileItems(model, "gamelist", SCHEMA, {});
  expect(unknown.element.properties.pos).toBeUndefined();
});
