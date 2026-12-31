import { describe, expect, it } from "vitest";
import { align, around, contains, covers, distribute, linesOf, nearestLine, outline, type Side } from "../src/arrange";

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const A = box(100, 50, 200, 40);
const B = box(400, 300, 100, 80);

describe("align", () => {
  it.each<[Side, [number, number][]]>([
    ["left", [[0, 0], [-300, 0]]],
    ["centerH", [[100, 0], [-150, 0]]],
    ["right", [[200, 0], [0, 0]]],
    ["top", [[0, 0], [0, -250]]],
    ["centerV", [[0, 145], [0, -125]]],
    ["bottom", [[0, 290], [0, 0]]],
  ])("%s, between the elements", (side, moves) => {
    expect(align([A, B], side, around([A, B]))).toEqual(moves);
  });

  it("one element, to the screen", () => {
    const screen = box(0, 0, 1920, 1080);
    expect(align([A], "right", screen)).toEqual([[1620, 0]]);
    expect(align([A], "bottom", screen)).toEqual([[0, 990]]);
    expect(align([A], "centerH", screen)).toEqual([[760, 0]]);
  });
});

describe("distribute", () => {
  it("makes the spaces equal, in the order of the screen and not of the selection", () => {
    const boxes = [box(900, 0, 100, 10), box(0, 0, 100, 10), box(150, 0, 200, 10)];
    expect(distribute(boxes, 0)).toEqual([[0, 0], [0, 0], [250, 0]]); // 300 of space at each side
  });

  it("also down", () => {
    expect(distribute([box(0, 0, 9, 10), box(5, 12, 9, 10), box(0, 90, 9, 10)], 1)).toEqual([[0, 0], [0, 33], [0, 0]]);
  });
});

describe("outline", () => {
  it("of a turned element is what it fills on the screen", () => {
    const turned = outline(box(100, 100, 200, 100), 90);
    expect([turned.x, turned.y, turned.width, turned.height].map(Math.round)).toEqual([150, 50, 100, 200]);
    const corner = outline(box(100, 100, 200, 100), 90, [0, 0]);
    expect([corner.x, corner.y, corner.width, corner.height].map(Math.round)).toEqual([0, 100, 100, 200]);
  });
});

describe("what is under the mouse, and the guides", () => {
  const box = { x: 100, y: 100, width: 200, height: 20 };

  it("follows the rotation of the box", () => {
    expect(contains(box, { x: 290, y: 110 })).toBe(true);
    // A quarter of a turn around the center: the box is 20 wide and 200 high.
    expect(contains(box, { x: 290, y: 110 }, 90)).toBe(false);
    expect(contains(box, { x: 200, y: 200 }, 90)).toBe(true);
  });

  it("knows what fills the screen, also with a value such as 0.9999", () => {
    expect(covers({ x: 0, y: 0, width: 1919.8, height: 1080 }, [1920, 1080])).toBe(true);
    expect(covers({ x: -50, y: -50, width: 2100, height: 1200 }, [1920, 1080])).toBe(true);
    expect(covers({ x: 0, y: 0, width: 1920, height: 1000 }, [1920, 1080])).toBe(false);
  });

  it("snaps to the nearest side or center in reach", () => {
    const [across, down] = linesOf([box]);
    expect(across).toEqual([100, 200, 300]);
    expect(down).toEqual([100, 110, 120]);
    expect(nearestLine([196, 240, 299], across, 6)).toEqual({ line: 300, distance: 1 });
    expect(nearestLine([150], across, 6)).toBeNull();
  });
});
