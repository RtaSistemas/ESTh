import { describe, expect, it } from "vitest";
import { composedItems, editTarget, fileItems, lockReason, type Preview } from "../src/items";
import { cloneModel } from "../src/model";
import type { PropertyDef, Schema, ThemeModel } from "../src/schema/types";

const prop = (name: string, type: PropertyDef["type"], value: unknown = null): PropertyDef => ({
  name, type, default: value, minValue: null, maxValue: null, validValues: null, onlyWhen: null,
});
const SCHEMA: Schema = {
  referenceResolution: [1920, 1080],
  elements: {
    text: {
      group: "secondary", views: ["gamelist"], instancesPerView: "multiple", defaultZIndex: 40,
      properties: [prop("pos", "NORMALIZED_PAIR"), prop("fontSize", "FLOAT", 0.045), prop("color", "COLOR", "000000FF")],
    },
  },
};
const MODEL: ThemeModel = {
  views: {
    system: [],
    gamelist: [
      { type: "text", name: "a", properties: { pos: [0.1, 0.1], fontSize: 0.045, color: "${ink}" }, ref: 3 },
      { type: "text", name: "b, c", properties: { pos: [0.2, 0.2] }, ref: 7 },
    ],
  },
  warnings: [],
  variables: {},
};
const composed = (name: string, properties: object, sources: object, indices: number[], shared = false) =>
  ({ type: "text", name, properties, sources, indices, shared }) as Preview["views"]["gamelist"][number];
const PREVIEW = {
  views: {
    system: [],
    gamelist: [
      composed("a", { pos: [0.1, 0.1], fontSize: 0.2, color: "FF0000" }, {
        pos: { file: "theme.xml", index: 0 },
        fontSize: { file: "sizes/big.xml", index: null },
        color: { file: "theme.xml", index: 0 },
      }, [0], true),
      composed("b", { pos: [0.2, 0.2] }, { pos: { file: "theme.xml", index: 1 } }, [1]),
      composed("c", { pos: [0.2, 0.2] }, { pos: { file: "theme.xml", index: 1 } }, [1]),
      composed("x", { pos: [0.3, 0.3] }, { pos: { file: "other.xml", index: null } }, [], true),
    ],
  },
} as unknown as Preview;

const items = (model = MODEL) => composedItems(PREVIEW, MODEL, model, "gamelist", SCHEMA);

describe("composedItems", () => {
  it("só edita o que veio do theme.xml, ou o que nenhum arquivo definiu", () => {
    const [a, , , x] = items();
    expect(editTarget(a, "pos")).toBe(0);
    expect(editTarget(a, "opacity")).toBe(0);
    expect(lockReason(a, "pos")).toBeUndefined();
    expect(editTarget(a, "fontSize")).toBeNull();
    expect(lockReason(a, "fontSize")).toContain("sizes/big.xml");
    expect(editTarget(x, "pos")).toBeNull();
    expect(editTarget(x, "opacity")).toBeNull();
  });

  it("desenha o valor final e mostra no painel o texto do arquivo", () => {
    const [a, b] = items();
    expect(a.element.properties).toEqual({ pos: [0.1, 0.1], fontSize: 0.2, color: "FF0000" });
    expect(a.edited.properties.color).toBe("${ink}");
    expect(b.element.properties.color).toBe("000000FF"); // o padrão do ES-DE
  });

  it("mostra a edição antes de o próximo preview chegar", () => {
    const model = cloneModel(MODEL);
    model.views.gamelist[0].properties.pos = [0.9, 0.9];
    model.views.gamelist[0].properties.fontSize = 0.7; // outro arquivo decide
    const [a] = items(model);
    expect(a.element.properties.pos).toEqual([0.9, 0.9]);
    expect(a.element.properties.fontSize).toBe(0.2);
  });

  it("não edita nada com posições antigas, depois de remover um elemento", () => {
    const model = cloneModel(MODEL);
    model.views.gamelist.shift();
    for (const item of items(model)) {
      expect(editTarget(item, "pos")).toBeNull();
      expect(editTarget(item, "opacity")).toBeNull();
      expect(item.removable).toBe(false);
    }
  });

  it("só remove o que existe apenas no theme.xml e em um elemento só", () => {
    expect(items().map(({ removable }) => removable)).toEqual([false, false, false, false]);
    const alone = { views: { ...PREVIEW.views, gamelist: [PREVIEW.views.gamelist[1]] } } as Preview;
    expect(composedItems(alone, MODEL, MODEL, "gamelist", SCHEMA)[0].removable).toBe(true);
  });
});

it("fileItems resolve as variáveis só para desenhar", () => {
  const [a] = fileItems(MODEL, "gamelist", SCHEMA, { ink: "00FF00" });
  expect(a.element.properties.color).toBe("00FF00");
  expect(a.edited.properties.color).toBe("${ink}");
  expect(editTarget(a, "fontSize")).toBe(0);
});
