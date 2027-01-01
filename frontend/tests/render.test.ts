// The calculations of the drawing, checked against the ES-DE code. The drawing itself is
// tested in the browser (e2e/).

import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { css, parseColor } from "../src/render/color";
import { badgeLayout, badgesOf, drawElement, elementSize, gridLayout, hasHardEdges, hasNoSize, type Drawable, type Scene } from "../src/render/elements";
import { fitAxis, fitInside } from "../src/render/image";
import { GAMES, artOf, dateText, strftime } from "../src/render/sample";
import { changeCase, layoutText, wrapText, type TextStyle } from "../src/render/text";

const measure = (text: string) => text.length * 10;
const STYLE: TextStyle = { family: "x", size: 20, lineSpacing: 1.5, align: "left", verticalAlign: "top" };

describe("text", () => {
  const lines = (text: string, width: number, height?: number) => wrapText(text, { width, height, lineHeight: 30 }, measure);

  it("breaks at words and marks what did not fit", () => {
    expect(lines("aa bb cc dd", 50, 65)).toEqual(["aa bb", "cc dd"]);
    expect(lines("aa bb cc dd ee", 50, 65)).toEqual(["aa bb", "cc d…"]);
    expect(lines("aa bb cc dd ee", 50)).toEqual(["aa bb", "cc dd", "ee"]);
    expect(lines("a\n\nb", 50)).toEqual(["a", "", "b"]);
    // The part of the word that fits, and not only the complete words.
    expect(lines("aa bbbbbb", 60, 35)).toEqual(["aa bb…"]);
  });

  it("breaks between letters when a word is longer than the line", () => {
    expect(lines("Commodore 64", 70)).toEqual(["Commodo", "re 64"]);
    expect(lines("aa bbbbbbbb", 50)).toEqual(["aa", "bbbbb", "bbb"]);
    expect(lines("abc", 5)).toEqual(["a", "b", "c"]);
  });

  it("only a line that is too long gets the mark, as in ES-DE", () => {
    expect(lines("aa\nbb\ncc", 60, 65)).toEqual(["aa", "bb", "cc"]);
    // In a box of exactly N lines, the line before the last goes out of it.
    expect(lines("aa bb cc dd ee", 50, 90)).toEqual(["aa bb", "cc dd ee"]);
  });

  it("a text that scrolls shows complete lines, and no mark", () => {
    const up = layoutText("aa bb cc dd ee ff", [50, 65], STYLE, measure, "vertical");
    expect(up).toMatchObject({ lines: ["aa bb", "cc dd", "ee ff"], height: 65, visible: [3, 60] });
    expect(layoutText("aa bb", [50, 65], STYLE, measure, "vertical").visible).toEqual([3, 30]);
    expect(layoutText("aa bb cc dd ee ff", [50, 65], STYLE, measure, "verticalNoSnap").visible).toEqual([3, 65]);
    expect(layoutText("aa bb cc", [30, 65], STYLE, measure, "horizontal").lines).toEqual(["aa bb cc"]);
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

describe("sizes", () => {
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
    expect(layout({ itemSpacing: [-1, -1] }).spacing).toEqual([0, 0]);
  });
  it("-1 in itemSize makes a square", () => {
    const item = (itemSize: number[]) => gridLayout({ itemSize }, [1000, 500], [1000, 500]).item;
    expect(item([-1, 0.2])).toEqual([100, 100]);
    expect(item([0.2, -1])).toEqual([200, 200]);
    expect(item([-1, -1])).toEqual([150, 125]);
  });
  it("cuts the area after the last complete row", () => {
    expect(layout({ itemScale: 1, itemSpacing: [0, 0] })).toMatchObject({ rows: 5, height: 500 });
    expect(layout({ itemScale: 1.4, itemSpacing: [0, 0] }).showsNext).toBe(true);
    expect(layout({ itemScale: 1.4 }).showsNext).toBe(false);
  });
});

it("colors with and without transparency; a reference is not a color", () => {
  expect(css(parseColor("FF8000"))).toBe("#ff8000");
  expect(css(parseColor("FF800080"))).toMatch(/^rgba\(255, 128, 0, 0\.50/);
  expect(css(parseColor("${x}"))).toBe("#999999");
});

it("dates: lastplayed is relative by default, releasedate is not", () => {
  expect(strftime("%d/%m/%Y %H:%M %q %%", new Date(2024, 0, 5, 7, 3))).toBe("05/01/2024 07:03  ");
  // ES-DE has no names of months or days.
  expect(strftime("%b %d, %A", new Date(2024, 0, 5))).toBe(" 05, ");
  expect(dateText("releasedate", "%Y", null)).toBe("1992");
  expect(dateText("lastplayed", "%Y", null)).toBe("9 days ago");
  expect(dateText("lastplayed", "%Y", false)).toBe("2024");
});

it("badges follow the order of slots, and do not appear without slots", () => {
  expect(badgesOf("")).toEqual([]);
  expect(badgesOf("manual, favorite nothing")).toEqual(["manual", "favorite"]);
  expect(badgesOf("manual all")[0]).toBe("manual");
});

describe("badges", () => {
  const place = (props: object, slots: number, shown: number) =>
    badgeLayout({ itemMargin: [0, 0], ...props }, [300, 300], [1000, 1000], slots, Array(shown).fill([1, 1]))
      .map(({ x, y, size }) => [x, y, size[0]]);

  it("the badges that the game does not have also make the others smaller", () => {
    expect(place({ lines: 1, itemsPerLine: 3 }, 3, 1)).toEqual([[0, 0, 100]]);
    expect(place({ lines: 1, itemsPerLine: 3 }, 6, 1)).toEqual([[0, 0, 50]]);
  });
  it("the first column is on the right with the alignment to the right", () => {
    const props = { direction: "column", lines: 3, itemsPerLine: 3, horizontalAlignment: "right" };
    expect(place(props, 4, 4).map(([x]) => x)).toEqual([200, 200, 200, 100]);
  });
  it("only the last line moves", () => {
    const x = (horizontalAlignment: string) =>
      place({ lines: 3, itemsPerLine: 3, horizontalAlignment }, 4, 4).map(([left]) => left);
    expect(x("right")).toEqual([0, 100, 200, 200]);
    expect(x("center")).toEqual([0, 100, 200, 100]);
  });
});

it("ES-DE does not show an image without a size", () => {
  const image = (properties: object) => hasNoSize({ type: "image", name: "a", properties } as Drawable);
  expect(image({ path: "./a.png", size: null })).toBe(true);
  expect(image({ size: [0.1, 0] })).toBe(false);
  expect(image({ maxSize: [0.1, 0.1] })).toBe(false);
});

it("a negative size counts as not defined, as in ES-DE", () => {
  const scene = { reference: [1000, 500], view: "gamelist", image: () => null, systemEntries: [] } as unknown as Scene;
  const size = (properties: object) => elementSize({ type: "rating", name: "a", properties } as Drawable, scene);
  expect(size({ size: [-1, 0.1] })).toEqual(size({ size: [0, 0.1] }));
  expect(size({ size: [0.1, -1] }).every((side) => side >= 0)).toBe(true);
});

it(":space: is a space only in defaultValue, as in ES-DE", () => {
  const drawn = (properties: object) => {
    const texts: string[] = [];
    const canvas = new Proxy({}, {
      get: (_, name) => (name === "fillText" ? (text: string) => texts.push(text) : name === "measureText" ? () => ({ width: 10 }) : () => {}),
      set: () => true,
    });
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => canvas) as unknown as typeof get;
    const scene = { reference: [1000, 500], view: "gamelist", system: {}, font: () => "a", image: () => null } as unknown as Scene;
    drawElement(canvas as CanvasRenderingContext2D, { type: "text", name: "a", properties: { size: [1, 1], ...properties } } as Drawable, [1000, 500], scene);
    HTMLCanvasElement.prototype.getContext = get;
    return texts.join("").trim();
  };
  expect(drawn({ text: ":space:" })).toBe(":space:");
  expect(drawn({ metadata: "unknown", defaultValue: ":space:" })).toBe("");
});

describe("art of the sample games", () => {
  it("follows the order of imageType, as ES-DE does", () => {
    expect(artOf("cover", 0)).toBe("cover-0");
    expect(artOf("backcover, 3dbox", 2)).toBe("3dbox-2");
    expect(artOf("image", 1)).toBe("miximage-1");
    expect(artOf("titlescreen", 0)).toBeNull();
    expect(artOf("none", 0)).toBeNull();
    expect(artOf("", 0)).toBeNull();
  });

  it("does not repeat: the games after the fourth have no art", () => {
    const art = GAMES.map((_, game) => artOf("cover", game)).filter(Boolean);
    expect(art).toEqual(["cover-0", "cover-1", "cover-2", "cover-3"]);
    expect(new Set(GAMES).size).toBe(GAMES.length);
  });

  it("is in the program, for each type and game", () => {
    for (const type of ["cover", "3dbox", "marquee", "screenshot", "miximage", "physicalmedia", "fanart"]) {
      for (let game = 0; game < 4; game++) expect(existsSync(`public/sample/${artOf(type, game)}.webp`)).toBe(true);
    }
  });

  it("gives no advice about hard edges: the images of the user have another size", () => {
    const art = Object.assign(document.createElement("canvas"), { naturalWidth: 10, naturalHeight: 10 });
    const scene = { reference: [1000, 500], view: "gamelist", image: () => null, sample: () => art } as unknown as Scene;
    const image = { type: "image", name: "a", properties: { imageType: "cover", size: [1, 1] } } as Drawable;
    expect(hasHardEdges(image, scene)).toBe(false);
  });
});
