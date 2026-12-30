import { describe, expect, it } from "vitest";
import { composedItems, type Preview } from "../src/items";
import type { PropertyDef, Schema, ThemeModel } from "../src/schema/types";
import { chainOf, countUses, fromText, isColor, linkedVariables, pickColor, toText, variablesOf } from "../src/variables";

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
// main -> title; title e main são usadas; spot é um par; mix junta duas.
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
        type: "text", name: "a", indices: [], shared: true, places: [],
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

describe("variáveis do tema", () => {
  it("a cadeia vai da variável mais próxima à mais distante, só para um valor que é uma variável inteira", () => {
    const variables = variablesOf(PREVIEW, BASE, BASE);
    expect(names(chainOf(source("${title}", [1]), variables))).toEqual(["title", "main"]);
    expect(chainOf(source("./${main}/${title}.png", [0, 1]), variables)).toEqual([]);
    expect(chainOf(source("${system.name}", []), variables)).toEqual([]);
  });

  it("um texto livre se edita como está escrito", () => {
    const variables = variablesOf(PREVIEW, BASE, BASE);
    const [item] = composedItems(PREVIEW, BASE, BASE, "gamelist", SCHEMA);
    const linked = (name: string) => names(linkedVariables(item, PROPS.find((p) => p.name === name), variables));
    expect(linked("color")).toEqual(["title", "main"]);
    expect(linked("pos")).toEqual(["spot"]);
    expect(linked("text")).toEqual([]);
    expect(names(linkedVariables(item, prop("text", "STRING", ["x"]), variables))).toEqual(["main"]);
  });

  it("conta os usos diretos e por outra variável, uma vez por valor", () => {
    expect(countUses(PREVIEW)).toEqual([3, 2, 1]);
  });

  it("uma edição aparece em tudo o que usa a variável, antes do próximo preview", () => {
    const model = withVariables({ 0: "0000FF", 2: "0.5 0.6" });
    const [main, title] = variablesOf(PREVIEW, BASE, model);
    expect([main.value, title.value, title.raw]).toEqual(["0000FF", "0000FF", "${main}"]);
    const [item] = composedItems(PREVIEW, BASE, model, "gamelist", SCHEMA);
    expect(item.element.properties).toMatchObject({ color: "0000FF", pos: [0.5, 0.6], text: "0000FF" });
    expect(item.edited.properties).toMatchObject({ color: "${title}", pos: [0.5, 0.6] });
    // O preview já mostra a edição: nada mais a sobrepor.
    expect(variablesOf(PREVIEW, model, model)[0].changed).toBe(false);
  });

  it("não edita se o arquivo ou o theme.xml não é mais o do preview", () => {
    const places = (model: ThemeModel) => variablesOf(PREVIEW, BASE, model).map(({ place }) => place);
    expect(places(BASE)).toEqual([0, 1, 2]);
    expect(places(withVariables({ 0: "0000FF" }, "<outro/>"))).toEqual([null, null, null]);
    expect(places({ ...BASE, source: "b" })).toEqual([null, null, null]);
  });
});

it("texto e valor se convertem nos dois sentidos", () => {
  expect([toText([0.1, 0.25]), toText(0.1 + 0.2), toText(true), toText("a")]).toEqual(["0.10000 0.25000", "0.3", "true", "a"]);
  const [, pair] = PROPS;
  expect([fromText("0.1  0.25", pair), fromText("0.1", pair), fromText("x y", pair)]).toEqual([[0.1, 0.25], undefined, undefined]);
  expect([fromText("0.3", prop("n", "FLOAT")), fromText("x", prop("n", "FLOAT"))]).toEqual([0.3, undefined]);
  expect([fromText("true", prop("b", "BOOLEAN")), fromText("false", prop("b", "BOOLEAN"))]).toEqual([true, false]);
  expect(fromText("a.png", prop("p", "PATH"))).toBeUndefined();
});

it("escolher uma cor mantém a transparência", () => {
  expect([pickColor("#00ff00", "FF000080"), pickColor("#00ff00", "FF0000"), pickColor("#00ff00", "${x}")]).toEqual([
    "00FF0080", "00FF00", "00FF00FF",
  ]);
  expect([isColor("FF00"), isColor("FF0000"), isColor("0.5 0.5")]).toEqual([false, true, false]);
});
