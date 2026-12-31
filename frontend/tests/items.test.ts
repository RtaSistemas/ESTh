import { describe, expect, it } from "vitest";
import { alsoRemoved, composedItems, copyDestinations, drawOrder, editTarget, isLater, fileItems, layerOf, lockReason, originOf, stepOf, type Item, type Preview } from "../src/items";
import { cloneModel, outgoing, withFile } from "../src/model";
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
const composed = (name: string, properties: object, sources: object, indices: number[]) =>
  ({ type: "text", name, properties, sources, indices }) as Preview["views"]["gamelist"][number];
const PREVIEW = {
  views: {
    system: [],
    gamelist: [
      composed("a", { pos: [0.1, 0.1], fontSize: 0.2, color: "FF0000" }, {
        pos: { file: "theme.xml", index: 0 },
        fontSize: { file: "sizes/big.xml", index: null },
        color: { file: "theme.xml", index: 0 },
      }, [0]),
      composed("b", { pos: [0.2, 0.2] }, { pos: { file: "theme.xml", index: 1 } }, [1]),
      composed("c", { pos: [0.2, 0.2] }, { pos: { file: "theme.xml", index: 1 } }, [1]),
      composed("x", { pos: [0.3, 0.3] }, { pos: { file: "other.xml", index: null } }, []),
    ],
  },
} as unknown as Preview;

const items = (model = MODEL) => composedItems(PREVIEW, MODEL, model, "gamelist", SCHEMA);

describe("composedItems", () => {
  it("does not edit what the backend cannot write", () => {
    const [a, , , x] = items();
    expect(editTarget(a, "pos")).toEqual({ index: 0 });
    expect(editTarget(a, "opacity")).toEqual({ index: 0 });
    expect(lockReason(a, "pos")).toBeUndefined();
    expect(editTarget(a, "fontSize")).toBeNull();
    expect(lockReason(a, "fontSize")).toContain("sizes/big.xml");
    expect(editTarget(x, "pos")).toBeNull();
    expect(editTarget(x, "opacity")).toBeNull();
  });

  it("draws the final value and shows the text of the file in the panel", () => {
    const [a, b] = items();
    expect(a.element.properties).toEqual({ pos: [0.1, 0.1], fontSize: 0.2, color: "FF0000" });
    expect(a.edited.properties.color).toBe("${ink}");
    expect(b.element.properties.color).toBe("000000FF"); // the default of ES-DE
  });

  it("shows the edit before the next preview arrives", () => {
    const model = cloneModel(MODEL);
    model.views.gamelist[0].properties.pos = [0.9, 0.9];
    model.views.gamelist[0].properties.fontSize = 0.7; // another file decides
    const [a] = items(model);
    expect(a.element.properties.pos).toEqual([0.9, 0.9]);
    expect(a.element.properties.fontSize).toBe(0.2);
  });

  it("edits nothing with old positions, after an element is removed", () => {
    const model = cloneModel(MODEL);
    model.views.gamelist.shift();
    for (const item of items(model)) {
      expect(editTarget(item, "pos")).toBeNull();
      expect(editTarget(item, "opacity")).toBeNull();
      expect(item.homes).toEqual([]);
    }
  });

  it("tells the places from which each element can be removed", () => {
    expect(items().map(({ homes }) => homes.map(({ target }) => target))).toEqual([
      [{ index: 0 }],
      [{ index: 1 }],
      [{ index: 1 }],
      [],
    ]);
  });
});

it("fileItems resolves the variables only to draw", () => {
  const [a] = fileItems(MODEL, "gamelist", SCHEMA, { ink: "00FF00" });
  expect(a.element.properties.color).toBe("00FF00");
  expect(a.edited.properties.color).toBe("${ink}");
  expect(editTarget(a, "fontSize")).toEqual({ index: 0 });
});

describe("other files of the theme", () => {
  const more = (place: number, raw?: string) => ({ file: "more.xml", index: null, place, block: 'variant "list"', raw });
  const THEIRS = {
    files: { "more.xml": "<theme/>" },
    views: {
      system: [],
      gamelist: [
        {
          ...composed("t", { pos: [0.3, 0.3], path: "img/a.png" }, { pos: more(4), path: more(2, "../${x}.png") }, []),
          places: [more(2), more(4)],
        },
      ],
    },
  } as unknown as Preview;
  const empty: ThemeModel = { views: { system: [], gamelist: [] }, warnings: [], variables: {}, folder: "/t", source: "a" };
  const edited = (place: number, values: object, source = "<theme/>"): ThemeModel => ({
    ...empty,
    files: { "more.xml": { source, edits: { [place]: { ...values } } } },
  });
  const show = (model: ThemeModel, base = empty) => composedItems(THEIRS, base, model, "gamelist", SCHEMA)[0];

  it("each value is written where it is; a new value, in the first place", () => {
    const item = show(empty);
    expect(editTarget(item, "pos")).toEqual({ file: "more.xml", place: 4 });
    expect(editTarget(item, "opacity")).toEqual({ file: "more.xml", place: 2 });
    expect(item.edited.properties.path).toBe("../${x}.png");
    expect(item.element.properties.path).toBe("img/a.png");
    expect(originOf(item, "pos")!.label).toBe('more.xml › variant "list"');
    expect(originOf(item, "path")!.detail).toContain("../${x}.png");
  });

  it("shows the edit, unless another place decides the value", () => {
    expect(show(edited(4, { pos: [0.8, 0.8] })).element.properties.pos).toEqual([0.8, 0.8]);
    expect(show(edited(2, { pos: [0.8, 0.8] })).element.properties.pos).toEqual([0.3, 0.3]);
    expect(show(edited(2, { fontSize: 0.7 })).element.properties.fontSize).toBe(0.7);
  });

  it("does not edit when the file or theme.xml is not that of the preview any more", () => {
    expect(editTarget(show(edited(4, { pos: [0, 0] }, "<other/>")), "pos")).toBeNull();
    expect(editTarget(show({ ...empty, source: "b" }), "pos")).toBeNull();
  });

  it("sends a file without edits only if the editor already wrote it", () => {
    const undone = { ...empty, files: { "more.xml": { source: "<theme/>", edits: { 2: {} } } } };
    expect(outgoing(undone, { "/t": "x" }).files).toEqual({});
    expect(Object.keys(outgoing(undone, { "/t/more.xml": "x" }).files!)).toEqual(["more.xml"]);
    expect(Object.keys(outgoing(edited(2, { pos: [0, 0] }), {}).files!)).toEqual(["more.xml"]);
  });

  it("the original text is replaced only while there are no edits and no save", () => {
    const source = (model: ThemeModel, saved = false) => withFile(model, "/t", "more.xml", "new", saved).files?.["more.xml"].source;
    const undone = { ...empty, files: { "more.xml": { source: "velho", edits: {} } } };
    expect(source(empty)).toBe("new");
    expect(source(undone)).toBe("new");
    expect(source(undone, true)).toBe("velho");
    expect(source(edited(2, { pos: [0, 0] }, "velho"))).toBe("velho");
    expect(withFile(empty, "/other", "more.xml", "new", false)).toBe(empty);
  });

  it("a clone does not share the edits with the original", () => {
    const model = edited(2, { pos: [0, 0] });
    cloneModel(model).files!["more.xml"].edits[2].pos = [1, 1];
    expect(model.files!["more.xml"].edits[2].pos).toEqual([0, 0]);
  });
});

it("alsoRemoved counts only those in the same piece", () => {
  const at = (place: number) => ({ file: "more.xml", place, block: "", ref: null });
  const el = (name: string, indices: number[], places: object[] = []) => ({ type: "text", name, properties: {}, sources: {}, indices, places });
  const preview = {
    files: { "more.xml": "<theme/>" },
    views: { gamelist: [el("a", [], [at(1)]), el("b", [], [at(1)]), el("c", [], [at(2)]), el("d", [0])], system: [el("a", [], [at(1)]), el("d", [0])] },
  } as unknown as Preview;
  const [a, , , d] = preview.views.gamelist.map(({ type, name }) => ({ id: `${type} ${name}` })) as Item[];
  expect(alsoRemoved(preview, "gamelist", [a], [{ file: "more.xml", place: 1 }])).toEqual(["b", "a (system)"]);
  // Index 0 of the gamelist is not index 0 of the system view.
  expect(alsoRemoved(preview, "gamelist", [d], [{ index: 0 }])).toEqual([]);
});

describe("layerOf", () => {
  const schema = {
    elements: {
      image: { defaultZIndex: 30, properties: [{ name: "zIndex" }] },
      carousel: { defaultZIndex: 50, properties: [{ name: "zIndex" }] },
      helpsystem: { defaultZIndex: 900, properties: [] },
    },
  } as unknown as Schema;
  const item = (id: string, type: string, zIndex?: number) => ({ id, element: { type, name: id, properties: { zIndex } } }) as unknown as Item;
  const all = [item("a", "image"), item("b", "carousel"), item("c", "image", -2), item("help", "helpsystem")];

  it("goes past all the others, except those that ES-DE always draws on top", () => {
    expect(layerOf(all[0], all, schema)).toEqual({ front: 51, back: -3 });
  });
  it("stays when it is already there, and moves out of a tie", () => {
    expect(layerOf(all[1], all, schema).front).toBeNull();
    expect(layerOf(all[2], all, schema).back).toBeNull();
    expect(layerOf(all[0], [all[0], item("d", "image")], schema)).toEqual({ front: 31, back: 29 });
    expect(layerOf(all[0], [all[0]], schema)).toEqual({ front: null, back: null });
  });
  it("a fraction goes to the next integer", () => {
    expect(layerOf(all[0], [all[0], item("d", "image", 40.5)], schema)).toEqual({ front: 41, back: null });
  });
});

describe("stepOf", () => {
  const schema = {
    referenceResolution: [1920, 1080],
    elements: { image: { defaultZIndex: 30, properties: [{ name: "zIndex" }] }, clock: { defaultZIndex: 900, properties: [] } },
  } as unknown as Schema;
  const item = (name: string, zIndex?: number, visible = true, type = "image") =>
    ({ id: name, element: { type, name, properties: { zIndex, visible } } }) as unknown as Item;
  /** The order from back to front after the step. */
  const after = (all: Item[], name: string, isUp: boolean) => {
    const value = stepOf(all.find(({ id }) => id === name)!, all, schema, isUp);
    if (value === null) return null;
    return drawOrder(all.map((each) => (each.id === name ? item(name, value) : each)), schema).map(({ id }) => id).join("");
  };

  it("goes past one element", () => {
    const all = [item("a", 10), item("b", 20), item("c", 30)];
    expect([after(all, "a", true), after(all, "c", false), after(all, "c", true), after(all, "a", false)]).toEqual(["bac", "acb", null, null]);
    expect(stepOf(all[0], all, schema, true)).toBe(21);
  });

  it("finds a number between two that are near, and goes past a tie together when there is none", () => {
    expect(after([item("a", 10), item("b", 20), item("c", 20.5)], "a", true)).toBe("bac");
    expect(after([item("a"), item("b"), item("c")], "a", true)).toBe("bca");
    expect(after([item("a"), item("b"), item("c")], "b", true)).toBe("acb");
    expect(after([item("a"), item("b"), item("c")], "c", false)).toBe("cab");
  });

  it("a hidden element does not count, nor one that is always on top", () => {
    expect(after([item("a", 10), item("b", 20, false), item("c", 30)], "a", true)).toBe("bca");
    expect(after([item("a", 10), item("t", undefined, true, "clock")], "a", true)).toBeNull();
  });
});

it("isLater: the place that ES-DE reads after the value can replace it", () => {
  const item = {
    indices: [0],
    sources: {
      pos: { file: "ratio.xml", index: null, place: 3, order: 9 },
      origin: { file: "theme.xml", index: 0, order: 2 },
    },
  } as unknown as Item;
  expect([isLater(item, "pos", "origin"), isLater(item, "origin", "pos"), isLater(item, "pos", "size")]).toEqual([true, false, true]);
});

it("copyDestinations: the place of the position, and then the last ones", () => {
  const main = { file: "theme.xml", container: 0, block: "" };
  const variant = { file: "theme.xml", container: 2, block: 'variant "a"' };
  const wide = { file: "wide.xml", container: 0, block: "" };
  const item = {
    indices: [0],
    sources: {
      pos: { file: "theme.xml", index: 0, order: 1 },
      size: { file: "theme.xml", index: null, block: 'variant "a"', place: 1, order: 5 },
      color: { file: "wide.xml", index: null, place: 1, order: 9 },
    },
  } as unknown as Item;
  expect(copyDestinations(item, [main, variant, wide])).toEqual([main, wide, variant]);
  expect(copyDestinations({ indices: [], sources: {}, place: null } as unknown as Item, [wide])).toEqual([main]);
});
