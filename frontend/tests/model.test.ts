import { describe, expect, it } from "vitest";
import { cloneModel, unusedName } from "../src/model";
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
