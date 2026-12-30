// As contas do desenho, conferidas com o código do ES-DE. O desenho em si é
// testado no navegador (e2e/).

import { describe, expect, it } from "vitest";
import { css, parseColor } from "../src/render/color";
import { badgesOf, gridLayout } from "../src/render/elements";
import { fitAxis, fitInside } from "../src/render/image";
import { dateText, strftime } from "../src/render/sample";
import { changeCase, layoutText, wrapText, type TextStyle } from "../src/render/text";

const measure = (text: string) => text.length * 10;
const STYLE: TextStyle = { family: "x", size: 20, lineSpacing: 1.5, align: "left", verticalAlign: "top" };

describe("texto", () => {
  it("quebra em palavras e marca o que não coube", () => {
    expect(wrapText("aa bb cc dd", 50, 2, measure)).toEqual(["aa bb", "cc dd"]);
    expect(wrapText("aa bb cc dd ee", 50, 2, measure)).toEqual(["aa bb", "cc d…"]);
    expect(wrapText("aa bb cc dd ee", 50, 2, measure, false)).toEqual(["aa bb", "cc dd"]);
    expect(wrapText("a\n\nb", 50, 9, measure)).toEqual(["a", "", "b"]);
  });

  it("size decide a disposição", () => {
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
  it("um eixo em zero segue a proporção", () => {
    expect(fitAxis([100, 0], [200, 50])).toEqual([100, 25]);
    expect(fitAxis([0, 100], [200, 50])).toEqual([400, 100]);
    expect(fitAxis([0, 0], [200, 50])).toEqual([200, 50]);
  });
  it("maxSize cabe na área, e também aumenta", () => {
    expect(fitInside([100, 100], [200, 50])).toEqual([100, 25]);
    expect(fitInside([400, 400], [200, 50])).toEqual([400, 100]);
  });
});

describe("grid", () => {
  const layout = (props: object) => gridLayout({ itemSize: [0.1, 0.1], ...props }, [1000, 550], [1000, 1000]);

  it("deixa margem para o item em foco crescer", () => {
    // Itens de 100 que crescem 20%: margem e espaço de 10.
    expect(layout({ itemScale: 1.2 })).toMatchObject({ columns: 9, rows: 4 });
    expect(layout({ itemScale: 1.2, scaleInwards: true, itemSpacing: [0, 0] })).toMatchObject({ columns: 10, rows: 5 });
    expect(layout({ itemScale: 1, itemSpacing: [0, 0], fractionalRows: true }).rows).toBe(6);
  });
  it("-1 em itemSpacing repete o outro eixo em pixels", () => {
    expect(layout({ itemSpacing: [0.05, -1] }).spacing).toEqual([50, 50]);
  });
});

it("cores com e sem transparência; uma referência não é cor", () => {
  expect(css(parseColor("FF8000"))).toBe("#ff8000");
  expect(css(parseColor("FF800080"))).toMatch(/^rgba\(255, 128, 0, 0\.50/);
  expect(css(parseColor("${x}"))).toBe("#999999");
});

it("datas: lastplayed é relativa por padrão, releasedate não", () => {
  expect(strftime("%d/%m/%Y %H:%M %q %%", new Date(2024, 0, 5, 7, 3))).toBe("05/01/2024 07:03 %q %");
  expect(dateText("releasedate", "%Y", null)).toBe("1990");
  expect(dateText("lastplayed", "%Y", null)).toBe("9 days ago");
  expect(dateText("lastplayed", "%Y", false)).toBe("2024");
});

it("badges seguem a ordem de slots, e sem slots não aparecem", () => {
  expect(badgesOf("")).toEqual([]);
  expect(badgesOf("manual, favorite nothing")).toEqual(["manual", "favorite"]);
  expect(badgesOf("manual all")[0]).toBe("manual");
});
