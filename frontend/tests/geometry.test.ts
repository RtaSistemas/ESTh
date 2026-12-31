// Mirrors backend/tests/test_geometry.py: geometry.ts is a manual copy of
// backend/app/geometry.py, so the central rule (resolve and invert are the exact
// inverse of each other) must be true on both sides.

import { describe, expect, it } from "vitest";
import { boxToPosAndSize, boxTopLeftToPos, resizeBox, resolveElementBox } from "../src/geometry";

const REFERENCE: [number, number] = [1920, 1080];

describe("resolveElementBox", () => {
  it("origin top-left: the box starts exactly at pos*reference", () => {
    const box = resolveElementBox([0.1, 0.2], [0.3, 0.4], [0, 0], REFERENCE);
    expect(box.x).toBeCloseTo(0.1 * 1920);
    expect(box.y).toBeCloseTo(0.2 * 1080);
    expect(box.width).toBeCloseTo(0.3 * 1920);
    expect(box.height).toBeCloseTo(0.4 * 1080);
  });

  it("origin (0.5, 0.5) with pos (0.5, 0.5) centers the element on the screen", () => {
    const box = resolveElementBox([0.5, 0.5], [0.2, 0.2], [0.5, 0.5], REFERENCE);
    expect(box.x + box.width / 2).toBeCloseTo(1920 / 2);
    expect(box.y + box.height / 2).toBeCloseTo(1080 / 2);
  });
});

describe("resolveElementBox + boxTopLeftToPos: round-trip", () => {
  const cases: Array<{ pos: [number, number]; size: [number, number]; origin: [number, number] }> = [
    { pos: [0, 0], size: [0.25, 0.155], origin: [0, 0] },
    { pos: [0.5, 0.5], size: [0.8, 0.8], origin: [0.5, 0.5] },
    { pos: [1, 1], size: [0.1, 0.1], origin: [1, 1] },
    { pos: [0.27, 0.32], size: [0.12, 0.41], origin: [0.5, 0.5] },
  ];

  it.each(cases)("gets the original pos back for %o", ({ pos, size, origin }) => {
    const box = resolveElementBox(pos, size, origin, REFERENCE);
    const recovered = boxTopLeftToPos({ x: box.x, y: box.y }, size, origin, REFERENCE);
    expect(recovered[0]).toBeCloseTo(pos[0]);
    expect(recovered[1]).toBeCloseTo(pos[1]);
  });
});

describe("boxToPosAndSize", () => {
  it("is the inverse of resolveElementBox when pos and size change together (resize)", () => {
    const originalPos: [number, number] = [0.5, 0.5];
    const originalSize: [number, number] = [0.8, 0.8];
    const origin: [number, number] = [0.5, 0.5];
    const box = resolveElementBox(originalPos, originalSize, origin, REFERENCE);

    // Simulates a resize: pulls the bottom right corner by 200 px on each axis, with
    // the top left corner fixed.
    const resized = { x: box.x, y: box.y, width: box.width + 200, height: box.height + 100 };
    const { pos, size } = boxToPosAndSize(resized, origin, REFERENCE);

    // resolveElementBox with the result must give
    // exatamente o box redimensionado (nw fixo, size maior).
    const rebuilt = resolveElementBox(pos, size, origin, REFERENCE);
    expect(rebuilt.x).toBeCloseTo(resized.x);
    expect(rebuilt.y).toBeCloseTo(resized.y);
    expect(rebuilt.width).toBeCloseTo(resized.width);
    expect(rebuilt.height).toBeCloseTo(resized.height);
  });
});

describe("resizeBox", () => {
  const box = { x: 100, y: 100, width: 200, height: 100 };

  it("a corner changes the two sides, and the opposite corner stays", () => {
    expect(resizeBox(box, [1, 1], { x: 400, y: 300 }, false)).toEqual({ x: 100, y: 100, width: 300, height: 200 });
    expect(resizeBox(box, [0, 0], { x: 50, y: 150 }, false)).toEqual({ x: 50, y: 150, width: 250, height: 50 });
  });

  it("a side changes only one", () => {
    expect(resizeBox(box, [1, 0.5], { x: 400, y: 999 }, false)).toEqual({ x: 100, y: 100, width: 300, height: 100 });
    expect(resizeBox(box, [0.5, 0], { x: 999, y: 50 }, false)).toEqual({ x: 100, y: 50, width: 200, height: 150 });
  });

  it("keeps the ratio: a corner follows the larger change, and a side grows from its center", () => {
    expect(resizeBox(box, [1, 1], { x: 500, y: 210 }, true)).toEqual({ x: 100, y: 100, width: 400, height: 200 });
    expect(resizeBox(box, [0, 0], { x: 200, y: 100 }, true)).toEqual({ x: 100, y: 100, width: 200, height: 100 });
    expect(resizeBox(box, [1, 0.5], { x: 500, y: 0 }, true)).toEqual({ x: 100, y: 50, width: 400, height: 200 });
  });

  it("past the fixed side the box turns over, and never gets to zero", () => {
    expect(resizeBox(box, [1, 0.5], { x: 40, y: 0 }, false)).toEqual({ x: 40, y: 100, width: 60, height: 100 });
    expect(resizeBox(box, [1, 0.5], { x: 100, y: 0 }, false)).toEqual({ x: 100, y: 100, width: 12, height: 100 });
  });
});
