import { beforeEach, describe, expect, it } from "vitest";
import { forgetPictures, forgetTheme, loadRecent, nameOf, placeOf, rememberTheme, whenOf } from "../src/recent";

describe("recent themes", () => {
  beforeEach(() => localStorage.clear());

  it("the last one is first, without repetition, and there are six at most", () => {
    for (let i = 0; i < 8; i++) rememberTheme(`/themes/${i}`, i);
    rememberTheme("/themes/5", 9);
    expect(loadRecent().map(({ folder }) => folder.slice(-1))).toEqual(["5", "7", "6", "4", "3", "2"]);
    expect(loadRecent()[0].opened).toBe(9);
    expect(forgetTheme("/themes/7")).toHaveLength(5);
  });

  it("keeps the picture of a theme that opens again, until the space is necessary", () => {
    localStorage.setItem("esth:recent:v1", JSON.stringify([{ folder: "/a", opened: 1, picture: "data:x" }]));
    expect(rememberTheme("/a", 2)).toEqual([{ folder: "/a", opened: 2, picture: "data:x" }]);
    expect(forgetPictures()).toEqual([{ folder: "/a", opened: 2 }]);
  });

  it("a damaged list is an empty list", () => {
    for (const text of ["{", "{}", '[null, 3, {"folder": 1}]']) {
      localStorage.setItem("esth:recent:v1", text);
      expect(loadRecent()).toEqual([]);
    }
  });

  it("name and place, on each system", () => {
    expect([nameOf("/home/me/ES-DE/themes/mine"), placeOf("/home/me/ES-DE/themes/mine")]).toEqual(["mine", "ES-DE/themes"]);
    expect([nameOf("C:\\ES-DE\\themes\\mine"), placeOf("C:\\ES-DE\\themes\\mine")]).toEqual(["mine", "ES-DE/themes"]);
  });

  it("the time in words", () => {
    const now = new Date(2026, 5, 15, 0, 30).getTime();
    expect(whenOf(new Date(2026, 5, 15, 0, 5).getTime(), now)).toBe("Today, 00:05");
    expect(whenOf(new Date(2026, 5, 14, 23, 50).getTime(), now)).toBe("Yesterday");
    expect(whenOf(new Date(2026, 5, 12, 1, 0).getTime(), now)).toBe("3 days ago");
    expect(whenOf(new Date(2026, 0, 2).getTime(), now)).toBe("2026-01-02");
  });
});
