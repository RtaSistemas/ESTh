import { describe, expect, it } from "vitest";
import { countTypes, groupOf } from "../src/group";
import type { Item } from "../src/items";
import type { PropertyDef, Schema } from "../src/schema/types";

const prop = (name: string, type: PropertyDef["type"], more: Partial<PropertyDef> = {}): PropertyDef => ({
  name, type, default: null, minValue: null, maxValue: null, validValues: null, onlyWhen: null, ...more,
});
const element = (common: string[], ...properties: PropertyDef[]) =>
  ({ group: "secondary" as const, views: [], instancesPerView: "multiple" as const, defaultZIndex: 0, common, properties });

const SCHEMA: Schema = {
  referenceResolution: [1920, 1080],
  elements: {
    text: element(["pos", "text"],
      prop("pos", "NORMALIZED_PAIR"), prop("text", "STRING"), prop("path", "PATH"),
      prop("letterCase", "STRING", { validValues: ["none", "uppercase"] }),
      prop("opacity", "FLOAT", { default: 1, minValue: 0, maxValue: 1 }), prop("color", "COLOR", { default: "000000FF" })),
    image: element(["pos"],
      prop("pos", "NORMALIZED_PAIR"), prop("path", "PATH"),
      prop("letterCase", "STRING", { validValues: ["uppercase"] }),
      prop("opacity", "FLOAT", { default: 1, minValue: 0.2, maxValue: 2 }), prop("color", "COLOR", { default: "FFFFFFFF" })),
  },
};
const item = (type: string, properties: Record<string, unknown>, file = "theme.xml"): Item => {
  const own = { type, name: type, properties };
  return {
    id: type, element: own, edited: own, indices: [], locations: [], place: { file, index: null }, sources: {}, homes: [],
  };
};

describe("groupOf", () => {
  it("has only the properties of all, with the range of all", () => {
    const { elementDef } = groupOf([item("text", {}), item("image", {})], SCHEMA);
    expect(elementDef.properties.map(({ name }) => name)).toEqual(["pos", "path", "opacity", "color"]);
    expect(elementDef.common).toEqual(["pos"]);
    expect(elementDef.properties[2]).toMatchObject({ minValue: 0.2, maxValue: 1, default: 1 });
  });

  it("marks what is different: for a pair, the axis; a default counts as a value", () => {
    const { mixed, element: merged } = groupOf(
      [item("text", { pos: [0.1, 0.5], opacity: 1 }), item("image", { pos: [0.2, 0.5] })], SCHEMA);
    expect(mixed).toEqual({ pos: [true, false], color: [true, true] });
    expect(merged.properties).toEqual({ pos: [0.1, 0.5], opacity: 1 });
  });

  it("no path when the files are in different folders", () => {
    const { elementDef } = groupOf([item("text", {}, "theme.xml"), item("image", {}, "parts/a.xml")], SCHEMA);
    expect(elementDef.properties.map(({ name }) => name)).not.toContain("path");
  });

  it("counts the types", () => {
    expect(countTypes([item("text", {}), item("image", {}), item("text", {})])).toBe("2 text, 1 image");
  });
});
