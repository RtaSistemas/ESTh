// The <animation> element: GIF and Lottie files, still and in motion.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BLUE, RED, type Rgba, expect, test } from "./editor";

/** A GIF of 1 pixel, with one frame of 200 ms for each color: red is 0 and blue is 1. */
const gif = (...colors: number[]) =>
  Buffer.concat([
    Buffer.from("GIF89a", "latin1"),
    Buffer.from([1, 0, 1, 0, 0x80, 0, 0, 255, 0, 0, 0, 0, 255]),
    ...colors.map((color) =>
      Buffer.from([0x21, 0xf9, 4, 0, 20, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, color ? 0x4c : 0x44, 1, 0])
    ),
    Buffer.from([0x3b]),
  ]);

/** A red square with a blue border that fills the left half in the first 10 frames, and the right half in the last 10. */
const LOTTIE = {
  v: "5.7.0", fr: 10, ip: 0, op: 20, w: 200, h: 100, assets: [],
  fonts: { list: [{ fName: "a", fFamily: "a", fStyle: "a", origin: 3, fPath: "https://example.com/font.css" }] },
  layers: [{
    ty: 4, ind: 1, ip: 0, op: 20, st: 0,
    ks: {
      o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] },
      p: { a: 1, k: [{ t: 0, s: [50, 50], h: 1 }, { t: 10, s: [150, 50], h: 1 }] },
    },
    shapes: [{
      ty: "gr",
      it: [
        { ty: "rc", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 } },
        { ty: "st", c: { a: 0, k: [0, 0, 1, 1] }, o: { a: 0, k: 100 }, w: { a: 0, k: 40 }, lc: 1, lj: 1, ml: 4 },
        { ty: "fl", c: { a: 0, k: [1, 0, 0, 1] }, o: { a: 0, k: 100 }, r: 1 },
        { ty: "tr", p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
      ],
    }],
  }],
};
const BLACK: Rgba = [0, 0, 0, 255];

const animation = (name: string, properties: string) => `<animation name="${name}">${properties}</animation>`;

test("shows, plays and edits the animations of a theme, and asks no site for a file", async ({ editor }) => {
  const { page, folder } = editor;
  const asked: string[] = [];
  page.on("request", (sent) => /localhost|127\.0\.0\.1|^(data|blob):/.test(sent.url()) || asked.push(sent.url()));
  mkdirSync(join(folder, "fx"));
  writeFileSync(join(folder, "fx/blink.gif"), gif(0, 1));
  writeFileSync(join(folder, "fx/square.json"), JSON.stringify(LOTTIE));
  writeFileSync(join(folder, "fx/data.json"), "{}");
  const theme = `<theme><view name="system">${[
    animation("blink", "<pos>0 0</pos><size>0.4 0.4</size><path>./fx/blink.gif</path>"),
    // Another ratio than the file: ES-DE fills the box.
    animation("square", "<pos>0.5 0</pos><size>0.4 0.8</size><path>./fx/square.json</path>"),
    animation("wrong", "<pos>0 0.6</pos><size>0.2 0.2</size><path>./fx/data.json</path>"),
    // Without `pos` and `size`: 0.3 0.3 and 0.2 0.2.
    animation("plain", "<path>./fx/square.json</path><stationary>always</stationary>"),
  ].join("")}</view></theme>`;
  writeFileSync(join(folder, "theme.xml"), theme);
  await page.getByRole("button", { name: "Open theme folder" }).click();
  await page.getByLabel("Folder path").fill(folder);
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await page.getByRole("button", { name: "Open this theme" }).click();
  await expect(page.locator(".folder-status")).toContainText("Saved");
  await editor.showView("system");

  // Still: the frame in the middle.
  await editor.expectPixel(0.2, 0.2, BLUE);
  await editor.expectPixel(0.8, 0.4, RED);
  await editor.expectPixel(0.6, 0.4, BLACK);
  await editor.expectPixel(0.45, 0.45, RED);
  await editor.expectPixel(0.35, 0.45, BLACK);
  // The border, in the two sizes of the same file.
  await editor.expectPixel(0.88, 0.4, BLUE);
  await editor.expectPixel(0.49, 0.4, BLUE);

  await page.getByRole("button", { name: "Play" }).click();
  await editor.expectPixel(0.2, 0.2, RED);
  await editor.expectPixel(0.2, 0.2, BLUE);
  await editor.expectPixel(0.6, 0.4, RED);
  await editor.expectPixel(0.8, 0.4, RED);
  await page.getByRole("button", { name: "Stop" }).click();
  await editor.expectPixel(0.6, 0.4, BLACK);

  await editor.row("wrong").click();
  await expect(page.locator(".inspector-notice")).toContainText("cannot read this file");
  await editor.row("plain").click();
  await expect(page.locator(".inspector-notice")).toContainText("2 different .json animations");
  await editor.property("speed").fill("2");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".folder-status")).toContainText("Saved");
  const saved = readFileSync(join(folder, "theme.xml"), "utf8");
  expect(saved).toContain("<stationary>always</stationary>");
  expect(saved).toMatch(/<speed>2(\.0+)?<\/speed>/);
  expect(asked).toEqual([]);
});

test("a new animation, with a file chosen from the theme", async ({ editor }) => {
  const { page, folder } = editor;
  writeFileSync(join(folder, "blink.gif"), gif(0, 1));
  writeFileSync(join(folder, "theme.xml"), '<theme><view name="system"/></theme>');
  await page.getByRole("button", { name: "Open theme folder" }).click();
  await page.getByLabel("Folder path").fill(folder);
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await page.getByRole("button", { name: "Open this theme" }).click();
  await expect(page.locator(".folder-status")).toContainText("Saved");
  await editor.showView("system");
  await expect(page.getByRole("button", { name: "Play" })).toHaveCount(0);
  await editor.addElement("animation");
  await page.getByRole("button", { name: /Choose/ }).first().click();
  await page.getByRole("dialog").getByText("blink.gif").click();
  await page.getByRole("button", { name: "Use", exact: true }).click();
  await editor.expectPixel(0.4, 0.4, BLUE);
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
});
