// The numbers come from CarouselComponent.h. The same settings were compared with the screen of
// ES-DE 3.5.0.

import { describe, expect, it } from "vitest";
import { carouselLayout, type CarouselItem } from "../src/render/carousel";
import type { Pair } from "../src/render/image";

const SCREEN: Pair = [1000, 500];
const LINE = { itemSize: [0.1, 0.2], itemScale: 1, maxItemCount: 5 }; // items of 100 × 100, one each 200

const layout = (props: Record<string, unknown>, size: Pair = SCREEN) => carouselLayout({ ...LINE, ...props }, size, SCREEN);
const itemAt = (items: CarouselItem[], offset: number) => items.find((item) => item.offset === offset)!;
/** Where the start of the item goes. */
const placeOf = (props: Record<string, unknown>, offset: number, size?: Pair) =>
  itemAt(layout(props, size).items, offset).matrix.slice(4).map((value) => Math.round(value * 100) / 100);
const scaleOf = (props: Record<string, unknown>, offset: number) => itemAt(layout(props).items, offset).scale;

describe("carousel in a line", () => {
  it("puts the selected item in the center and the others at equal distances", () => {
    expect([-1, 0, 1].map((offset) => placeOf({}, offset))).toEqual([[250, 200], [450, 200], [650, 200]]);
    expect(placeOf({ type: "vertical" }, 1)).toEqual([450, 300]);
  });

  it("makes the space larger or smaller little by little", () => {
    const more = { itemLinearSpacing: [0, 0.1] };
    expect([1, 2].map((offset) => placeOf(more, offset)[0])).toEqual([670, 910]);
    const less = { itemLinearSpacing: [-0.1, 0] };
    expect([-1, -2].map((offset) => placeOf(less, offset)[0])).toEqual([270, 130]);
    expect(placeOf(less, 1)[0]).toBe(650);
  });

  it("makes the items larger or smaller little by little, and not the selected one", () => {
    const props = { itemLinearScale: [-0.2, 0.1] };
    expect([-2, 0, 2].map((offset) => scaleOf(props, offset))).toEqual([0.6, 1, 1.2]);
    expect(scaleOf({ itemLinearScale: [-0.5, 0] }, -3)).toBe(0);
  });

  it("measures the margins on the side of the carousel, and the two numbers of the offset on the same side", () => {
    const props = { selectedItemMargins: [0.05, 0.1], selectedItemOffset: [0.02, -0.02] };
    expect([-1, 0, 1].map((offset) => placeOf(props, offset))).toEqual([[200, 200], [470, 180], [750, 200]]);
    expect([-1, 0].map((offset) => placeOf({ ...props, type: "vertical" }, offset))).toEqual([[450, 75], [460, 190]]);
  });

  it("puts the items on a diagonal line", () => {
    expect(placeOf({ itemDiagonalOffset: 0.1 }, 2)).toEqual([850, 100]);
    expect(placeOf({ itemDiagonalOffset: 0.1, type: "vertical" }, -1)).toEqual([550, 100]);
  });

  it("draws in the order of itemStacking", () => {
    const orderOf = (itemStacking?: string) => layout({ maxItemCount: 2, itemStacking }).items.map(({ offset }) => offset);
    expect(orderOf()).toEqual([-2, -1, 3, 2, 1, 0]);
    expect(orderOf("ascending")).toEqual([-2, -1, 0, 1, 2, 3]);
    expect(orderOf("descendingRaised")).toEqual([3, 2, 1, -1, -2, 0]);
  });

  it("gives space to the reflection, and ignores the alignment of another type", () => {
    expect(placeOf({ reflections: true }, 0)).toEqual([450, 150]);
    expect(placeOf({ reflections: true, itemVerticalAlignment: "bottom" }, 0)).toEqual([450, 300]);
    expect(layout({ itemHorizontalAlignment: "left", itemVerticalAlignment: "top" }).origin).toEqual([0.5, 0]);
    expect(layout({ itemHorizontalAlignment: "left", itemVerticalAlignment: "top", type: "vertical" }).origin).toEqual([0, 0.5]);
  });

  it("prepares the items for the size of the selected one", () => {
    expect(layout({ itemScale: 2 })).toMatchObject({ base: [200, 200], baseScale: 2 });
    expect([0, 1].map((offset) => scaleOf({ itemScale: 2 }, offset))).toEqual([1, 0.5]);
    expect([0, 1].map((offset) => scaleOf({ itemScale: 0.5 }, offset))).toEqual([0.5, 1]);
  });
});

describe("carousel in a wheel", () => {
  const WHEEL = { type: "verticalWheel", itemRotation: 90, itemRotationOrigin: [-1, 0.5], itemsBeforeCenter: 1, itemsAfterCenter: 2 };

  it("shows the items before and after, the selected one on top, without the offset of a line", () => {
    expect(layout(WHEEL).items.map(({ offset }) => offset)).toEqual([-1, 2, 1, 0]);
    expect(placeOf({ ...WHEEL, selectedItemOffset: [0.1, 0.1] }, 0)).toEqual([450, 200]);
  });

  it("turns the items around the center of the wheel, or keeps them straight", () => {
    // The center of the wheel is at 350,250. The start of the item is at 100,-50 from it.
    expect(placeOf(WHEEL, 1)).toEqual([400, 350]);
    const straight = itemAt(layout({ ...WHEEL, itemAxisHorizontal: true }).items, 1);
    expect(straight.matrix.slice(0, 4)).toEqual([1, 0, 0, 1]);
  });

  it("keeps the selected item of a horizontal wheel in the center and not turned", () => {
    const { matrix } = itemAt(layout({ ...WHEEL, type: "horizontalWheel" }).items, 0);
    expect(matrix.map((value) => Math.round(value) + 0)).toEqual([1, 0, 0, 1, 450, 200]);
  });
});
