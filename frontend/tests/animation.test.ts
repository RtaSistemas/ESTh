// Which frame ES-DE shows (GIFAnimComponent.cpp), and what a Lottie file must not do.

import { describe, expect, it } from "vitest";
import { frameAt, asInEsDe } from "../src/render/animation";

const frames = (count: number, direction: string, { iterations = 0, speed = 1 } = {}) =>
  Array.from({ length: count }, (_, step) =>
    frameAt(step * 100 + 50, { frames: 4, frameTime: 100 }, { direction, iterations, speed })
  ).join("");

describe("frameAt", () => {
  it("plays in each direction, and does not repeat the frame at the turn", () => {
    expect(frames(9, "normal")).toBe("012301230");
    expect(frames(9, "reverse")).toBe("321032103");
    expect(frames(9, "alternate")).toBe("012321012");
    expect(frames(9, "alternateReverse")).toBe("321012321");
  });

  it("stops at the last frame of the last iteration", () => {
    expect(frames(10, "normal", { iterations: 2 })).toBe("0123012333");
    expect(frames(6, "reverse", { iterations: 1 })).toBe("321000");
    // One iteration goes and comes back.
    expect(frames(9, "alternate", { iterations: 1 })).toBe("012321000");
  });

  it("changes the time of each frame with the speed", () => {
    expect(frames(5, "normal", { speed: 2 })).toBe("13131");
    expect(frames(9, "normal", { speed: 0.5 })).toBe("001122330");
  });

  it("does not divide by zero", () => {
    expect(frameAt(1000, { frames: 1, frameTime: 0 }, { direction: "alternate", iterations: 0, speed: 1 })).toBe(0);
    expect(frameAt(20, { frames: 4, frameTime: 0 }, { direction: "normal", iterations: 0, speed: 1 })).toBe(1);
  });
});

it("a Lottie file cannot ask a site for a font, an image or a sound", () => {
  const file = asInEsDe({
    w: 1,
    h: 1,
    op: 10,
    fonts: { list: [{ fPath: "https://example.com/a.css", origin: 1 }] },
    layers: [{ ty: 4, op: 10 }, { ty: 5, op: 5 }],
    assets: [
      { u: "https://example.com/", p: "a.png", e: 0 },
      { u: "", p: "data:image/png;base64,AA", e: 1 },
      { layers: [{ ty: 5, op: 1 }, { ty: 6, op: 1 }, { ty: 2, op: 1 }] },
    ],
  });
  expect(JSON.stringify(file)).not.toContain("example.com");
  expect(file.fonts).toBeUndefined();
  expect(file.layers.map(({ ty }) => ty)).toEqual([4, 3]);
  expect(file.assets![1].p).toBe("data:image/png;base64,AA");
  expect(file.assets![2].layers!.map(({ ty }) => ty)).toEqual([3, 3, 2]);
});

it("the frame where a Lottie file or a layer ends is part of it", () => {
  const file = asInEsDe({ w: 1, h: 1, op: 10, layers: [{ ty: 4, op: 5 }], assets: [{ layers: [{ ty: 4, op: 3 }] }] });
  expect([file.op, file.layers[0].op, file.assets![0].layers![0].op]).toEqual([11, 6, 4]);
});
