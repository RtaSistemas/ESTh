import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  clearPersistedProject,
  loadPersistedProject,
  savePersistedProject,
  type PersistedProject,
} from "../src/persistence";
import type { ThemeModel } from "../src/schema/types";

const SAMPLE_MODEL: ThemeModel = {
  views: {
    system: [],
    gamelist: [
      { type: "image", name: "frame1", properties: { pos: [0.5, 0.5], zIndex: 10 } },
    ],
  },
  warnings: [],
  variables: {},
};

const SAMPLE_PROJECT: PersistedProject = {
  model: SAMPLE_MODEL,
  view: "gamelist",
  selectedScheme: "dark",
  colorSchemes: [{ name: "dark", displayName: "Dark" }],
  variablesByScheme: { dark: { gameNameColor: "000000FF" } },
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe("loadPersistedProject", () => {
  it("returns null when nothing is stored", () => {
    expect(loadPersistedProject()).toBeNull();
  });

  it("returns null if the stored JSON is damaged: it must never stop the editor", () => {
    localStorage.setItem("esth:project:v1", "{ this is not valid json");
    expect(loadPersistedProject()).toBeNull();
  });

  it("returns null if the stored object has no valid model.views", () => {
    localStorage.setItem("esth:project:v1", JSON.stringify({ view: "gamelist" }));
    expect(loadPersistedProject()).toBeNull();
  });

  it("gets exactly what was stored", () => {
    savePersistedProject(SAMPLE_PROJECT);
    expect(loadPersistedProject()).toEqual(SAMPLE_PROJECT);
  });
});

describe("clearPersistedProject", () => {
  it("removes the stored project", () => {
    savePersistedProject(SAMPLE_PROJECT);
    clearPersistedProject();
    expect(loadPersistedProject()).toBeNull();
  });
});
