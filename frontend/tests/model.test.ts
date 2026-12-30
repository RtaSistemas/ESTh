import { describe, expect, it } from "vitest";
import { cloneModel, editedFiles, namesIn, newKey, unusedName } from "../src/model";
import type { ThemeModel } from "../src/schema/types";

const image = (name: string) => ({ type: "image", name, properties: { pos: [0, 0] }, ref: 3 });
const model = (source?: string): ThemeModel => ({
  views: { system: [], gamelist: [image("a")] },
  warnings: [],
  variables: {},
  ...(source === undefined ? {} : { source }),
});

describe("cloneModel", () => {
  it("mantém o arquivo original e a posição do elemento — o export depende dos dois", () => {
    const copy = cloneModel(model("<theme/>"));
    expect(copy).toEqual(model("<theme/>"));
  });

  it("não altera o modelo anterior, que é um passo do Desfazer", () => {
    const before = model();
    cloneModel(before).views.gamelist[0].properties.pos = [1, 1];
    expect(before.views.gamelist[0].properties.pos).toEqual([0, 0]);
  });
});

describe("unusedName", () => {
  it("não repete um nome depois de remover um elemento do meio", () => {
    expect(unusedName("image", [image("image2")])).toBe("image1");
    expect(unusedName("image", [image("image1"), image("image2")])).toBe("image3");
  });
});

it("criar e remover em um arquivo é uma edição dele", () => {
  const changed = (changes: object) => editedFiles({ ...model(""), files: { "a.xml": { source: "", edits: {}, ...changes } } });
  const added = { new1: { container: 1, view: "system" as const, ...image("n") } };
  expect(changed({ removed: [], added: {} })).toEqual([]);
  expect(changed({ removed: [0] })).toEqual(["a.xml"]);
  expect(changed({ revision: "" })).toEqual(["a.xml"]); // um arquivo novo
  expect(changed({ names: {} })).toEqual([]);
  expect(changed({ names: { 0: "b" } })).toEqual(["a.xml"]);
  expect(changed({ added })).toEqual(["a.xml"]);

  const before: ThemeModel = { ...model(""), files: { "a.xml": { edits: {}, removed: [0], added } } };
  const file = cloneModel(before).files!["a.xml"];
  file.removed!.push(1);
  file.added!.new1.properties.pos = [1, 1];
  expect(before.files!["a.xml"].removed).toEqual([0]);
  expect(added.new1.properties.pos).toEqual([0, 0]);
  expect([newKey(undefined), newKey(file)]).toEqual(["new1", "new2"]);
});

it("um nome novo não repete o de uma variante que não está na tela", () => {
  const taken = namesIn([`<variant name="x"><image name='image1, image2'/></variant>`, '<text name = "a"/>']);
  expect([...taken].sort()).toEqual(["a", "image1", "image2", "x"]);
  expect(unusedName("image", [image("image3")], taken)).toBe("image4");
});
