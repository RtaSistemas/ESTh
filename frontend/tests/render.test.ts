// The calculations of the drawing, checked against the ES-DE code. The drawing itself is
// testado no navegador (e2e/).

import { describe, expect, it } from "vitest";
import { css, parseColor } from "../src/render/color";
import { badgesOf, gridLayout } from "../src/render/elements";
import { fitAxis, fitInside } from "../src/render/image";
import { dateText, strftime } from "../src/render/sample";
import { changeCase, layoutText, wrapText, type TextStyle } from "../src/render/text";

const measure = (text: string) => text.length * 10;
const STYLE: TextStyle = { family: "x", size: 20, lineSpacing: 1.5, align: "left", verticalAlign: "top" };

describe("text", () => {
  it("breaks at words and marks what did not fit", () => {
    expect(wrapText("aa bb cc dd", 50, 2, measure)).toEqual(["aa bb", "cc dd"]);
    expect(wrapText("aa bb cc dd ee", 50, 2, measure)).toEqual(["aa bb", "cc d…"]);
    expect(wrapText("aa bb cc dd ee", 50, 2, measure, false)).toEqual(["aa bb", "cc dd"]);
    expect(wrapText("a\n\nb", 50, 9, measure)).toEqual(["a", "", "b"]);
    // The part of the word that fits, and not only the complete words.
    expect(wrapText("aa bbbbbb", 60, 1, measure)).toEqual(["aa bb…"]);
    expect(wrapText("aa\nbb", 60, 1, measure)).toEqual(["aa…"]);
  });

  it("size decides the layout", () => {
    expect(layoutText("aa bb", [0, 0], STYLE, measure)).toMatchObject({ lines: ["aa bb"], width: 50, height: 30 });
    expect(layoutText("aa bb", [30, 0], STYLE, measure)).toMatchObject({ lines: ["aa", "bb"], width: 30, height: 60 });
    expect(layoutText("aa bb", [30, 20], STYLE, measure).lines).toEqual(["aa…"]);
    expect(layoutText("aa bb cc", [30, 65], STYLE, measure).lines).toHaveLength(2);
  });

  it("letterCase", () => {
    expect(["uppercase", "lowercase", "capitalize", "none"].map((mode) => changeCase("oi Mundo", mode)))
      .toEqual(["OI MUNDO", "oi mundo", "Oi Mundo", "oi Mundo"]);
  });
});

describe("tamanhos", () => {
  it("one axis at zero follows the ratio", () => {
    expect(fitAxis([100, 0], [200, 50])).toEqual([100, 25]);
    expect(fitAxis([0, 100], [200, 50])).toEqual([400, 100]);
    expect(fitAxis([0, 0], [200, 50])).toEqual([200, 50]);
  });
  it("maxSize fits in the area, and also enlarges", () => {
    expect(fitInside([100, 100], [200, 50])).toEqual([100, 25]);
    expect(fitInside([400, 400], [200, 50])).toEqual([400, 100]);
  });
});

describe("grid", () => {
  const layout = (props: object) => gridLayout({ itemSize: [0.1, 0.1], ...props }, [1000, 550], [1000, 1000]);

  it("leaves a margin for the focused item to grow", () => {
    // Items of 100 that grow 20%: a margin and a spacing of 10.
    expect(layout({ itemScale: 1.2 })).toMatchObject({ columns: 9, rows: 4 });
    expect(layout({ itemScale: 1.2, scaleInwards: true, itemSpacing: [0, 0] })).toMatchObject({ columns: 10, rows: 5 });
    expect(layout({ itemScale: 1, itemSpacing: [0, 0], fractionalRows: true }).rows).toBe(6);
  });
  it("-1 in itemSpacing repeats the other axis in pixels", () => {
    expect(layout({ itemSpacing: [0.05, -1] }).spacing).toEqual([50, 50]);
  });
});

it("colors with and without transparency; a reference is not a color", () => {
  expect(css(parseColor("FF8000"))).toBe("#ff8000");
  expect(css(parseColor("FF800080"))).toMatch(/^rgba\(255, 128, 0, 0\.50/);
  expect(css(parseColor("${x}"))).toBe("#999999");
});

it("dates: lastplayed is relative by default, releasedate is not", () => {
  expect(strftime("%d/%m/%Y %H:%M %q %%", new Date(2024, 0, 5, 7, 3))).toBe("05/01/2024 07:03 %q %");
  expect(dateText("releasedate", "%Y", null)).toBe("1990");
  expect(dateText("lastplayed", "%Y", null)).toBe("9 days ago");
  expect(dateText("lastplayed", "%Y", false)).toBe("2024");
});

it("badges follow the order of slots, and do not appear without slots", () => {
  expect(badgesOf("")).toEqual([]);
  expect(badgesOf("manual, favorite nothing")).toEqual(["manual", "favorite"]);
  expect(badgesOf("manual all")[0]).toBe("manual");
});
