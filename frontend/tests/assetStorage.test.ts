// @vitest-environment node
//
// Runs in Node, not jsdom: the structured clone of fake-indexeddb does not know the
// File/Blob of jsdom (the value comes back as an empty object). It is a problem of
// the test environment, not of the code. assetStorage.ts does not use the DOM, only
// IndexedDB, so Node is a correct environment for it.
import { beforeEach, describe, expect, it } from "vitest";
import { clearAssetFiles, loadAllAssetFiles, saveAssetFile } from "../src/assetStorage";

// IndexedDB (fake-indexeddb, see tests/setup.ts) has no simple "reset" between
// tests: each test cleans what it created.
beforeEach(async () => {
  await clearAssetFiles();
});

describe("assetStorage", () => {
  it("loadAllAssetFiles returns nothing when nothing was stored", async () => {
    expect(await loadAllAssetFiles()).toEqual({});
  });

  it("stores and gets a file by the path", async () => {
    const file = new File(["fake content"], "frame.png", { type: "image/png" });
    await saveAssetFile("./core/frame.png", file);

    const files = await loadAllAssetFiles();
    expect(Object.keys(files)).toEqual(["./core/frame.png"]);
    expect(files["./core/frame.png"].size).toBe(file.size);
  });

  it("saveAssetFile with the same key replaces the previous file", async () => {
    await saveAssetFile("./core/frame.png", new File(["a"], "frame.png"));
    await saveAssetFile("./core/frame.png", new File(["bb"], "frame.png"));

    const files = await loadAllAssetFiles();
    expect(Object.keys(files)).toHaveLength(1);
    expect(files["./core/frame.png"].size).toBe(2);
  });

  it("clearAssetFiles removes all stored files", async () => {
    await saveAssetFile("./core/frame.png", new File(["a"], "frame.png"));
    await clearAssetFiles();
    expect(await loadAllAssetFiles()).toEqual({});
  });
});
