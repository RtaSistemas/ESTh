// What the mouse selects, and what the editor locks and hides without a change in the theme.

import { BLUE, expect, RED, test, type Editor } from "./editor";

const theme = (...elements: string[]) => `<theme><view name="gamelist">${elements.join("")}</view></theme>`;
const box = (name: string, color: string, pos: string, size: string, rest = "") =>
  `<text name="${name}"><pos>${pos}</pos><size>${size}</size><text>&#160;</text><backgroundColor>${color}</backgroundColor>${rest}</text>`;
const pos = (xml: string, name: string) => xml.split(`name="${name}"`)[1].match(/<pos>([^<]*)/)![1].split(" ").map(Number);

const chosen = (editor: Editor) => editor.page.locator('.element-row[aria-pressed="true"] .element-name').allTextContents();
const button = (editor: Editor, name: string) => editor.page.getByRole("button", { name, exact: true });
const item = (editor: Editor, name: string) => editor.page.getByRole("menuitem", { name });

const BACK = box("back", "00FF00", "0 0", "1 1", "<zIndex>1</zIndex>");
const A = box("a", "FF0000", "0.2 0.2", "0.2 0.2", "<zIndex>10</zIndex>");
const B = box("b", "0000FF", "0.5 0.5", "0.2 0.2", "<zIndex>20</zIndex>");

async function rightClick(editor: Editor, x: number, y: number) {
  const area = (await editor.canvas.boundingBox())!;
  await editor.canvas.click({ button: "right", position: { x: x * area.width, y: y * area.height } });
}

test("what fills the screen is locked until the user unlocks it", async ({ editor }) => {
  await editor.importTheme(theme(BACK, A));
  await editor.expectPixel(0.8, 0.8, [0, 255, 0, 255]);
  const before = await editor.exportTheme();
  await editor.click(0.8, 0.8);
  expect(await chosen(editor)).toEqual([]);
  await editor.drag([0.8, 0.8], [0.9, 0.9]);
  expect(await editor.exportTheme()).toBe(before);

  await button(editor, "Unlock back").click({ force: true });
  await editor.click(0.8, 0.8);
  expect(await chosen(editor)).toEqual(["back"]);
});

test("a locked element lets the click go through, and the lock stays after a reload", async ({ editor }) => {
  await editor.importTheme(theme(A, box("cover", "0000FF", "0.2 0.2", "0.3 0.3", "<zIndex>30</zIndex>")));
  const before = await editor.exportTheme();
  await editor.click(0.3, 0.3);
  expect(await chosen(editor)).toEqual(["cover"]);
  await button(editor, "Lock cover").click({ force: true });
  await editor.click(0.3, 0.3);
  expect(await chosen(editor)).toEqual(["a"]);
  expect(await editor.exportTheme()).toBe(before);
  await editor.page.waitForTimeout(600);
  await editor.page.reload();
  await expect(button(editor, "Unlock cover")).toBeVisible();
});

test("a hidden element leaves the canvas and stays in the theme", async ({ editor }) => {
  await editor.importTheme(theme(A));
  const before = await editor.exportTheme();
  await editor.expectPixel(0.3, 0.3, RED);
  await button(editor, "Hide a").click({ force: true });
  await editor.expectEmpty(0.3, 0.3);
  expect(await editor.exportTheme()).toBe(before);
  await button(editor, "Show a").click();
  await editor.expectPixel(0.3, 0.3, RED);
});

test("an area selects what it touches, and Shift adds", async ({ editor }) => {
  await editor.importTheme(theme(BACK, A, B, box("c", "FF0000", "0.8 0.1", "0.1 0.1", "<zIndex>30</zIndex>")));
  await editor.expectPixel(0.3, 0.3, RED);
  await editor.drag([0.1, 0.1], [0.55, 0.55]);
  expect((await chosen(editor)).sort()).toEqual(["a", "b"]);
  await editor.page.keyboard.down("Shift");
  await editor.drag([0.95, 0.05], [0.85, 0.15]);
  await editor.page.keyboard.up("Shift");
  expect((await chosen(editor)).sort()).toEqual(["a", "b", "c"]);
  await editor.click(0.1, 0.9);
  expect(await chosen(editor)).toEqual([]);
  await editor.page.keyboard.press("Control+a");
  expect((await chosen(editor)).sort()).toEqual(["a", "b", "c"]);
});

test("a right-click shows what is behind, and its actions apply to the selection", async ({ editor }) => {
  await editor.importTheme(
    theme(BACK, box("under", "FF0000", "0.2 0.2", "0.4 0.4", "<zIndex>10</zIndex>"), box("over", "0000FF", "0.2 0.2", "0.4 0.4", "<zIndex>20</zIndex>"))
  );
  await editor.expectPixel(0.3, 0.3, BLUE);
  await rightClick(editor, 0.3, 0.3);
  expect(await chosen(editor)).toEqual(["over"]);
  const list = editor.page.getByRole("menuitemradio");
  await expect(list).toHaveText(["over", "under", "back"]);
  await list.filter({ hasText: "under" }).click();
  expect(await chosen(editor)).toEqual(["under"]);

  // The selection is under the mouse: it stays.
  await rightClick(editor, 0.3, 0.3);
  await item(editor, "To front").click();
  await editor.expectPixel(0.3, 0.3, RED);
  await rightClick(editor, 0.3, 0.3);
  await item(editor, "Hide in the editor").click();
  await editor.expectPixel(0.3, 0.3, BLUE);

  await rightClick(editor, 0.3, 0.3);
  await editor.page.keyboard.press("ArrowDown");
  await editor.page.keyboard.press("Escape");
  await expect(editor.page.getByRole("menu")).toHaveCount(0);
  expect(await chosen(editor)).toHaveLength(1);
});

test("a drag snaps to another element, and Alt moves freely", async ({ editor }) => {
  await editor.importTheme(theme(A, B));
  await editor.expectPixel(0.6, 0.6, BLUE);
  // 0.503 is less than 6 pixels from the right side of a, at 0.4, plus 0.1.
  await editor.drag([0.6, 0.6], [0.503, 0.75]);
  expect(pos(await editor.exportTheme(), "b")[0]).toBe(0.4);
  await editor.undo.click();
  await editor.page.keyboard.down("Alt");
  await editor.drag([0.6, 0.6], [0.503, 0.75]);
  await editor.page.keyboard.up("Alt");
  expect(pos(await editor.exportTheme(), "b")[0]).toBeCloseTo(0.403, 2);
  expect(pos(await editor.exportTheme(), "b")[0]).not.toBe(0.4);
});

test("a group moves live, and a locked member stays", async ({ editor }) => {
  await editor.importTheme(theme(A, B, box("c", "FF00FF", "0.75 0.1", "0.1 0.1")));
  for (const name of ["a", "b", "c"]) await editor.row(name).click({ modifiers: name === "a" ? [] : ["Shift"] });
  await button(editor, "Lock c").click({ force: true });
  const area = (await editor.canvas.boundingBox())!;
  await editor.page.mouse.move(area.x + 0.3 * area.width, area.y + 0.3 * area.height);
  await editor.page.mouse.down();
  await editor.page.mouse.move(area.x + 0.33 * area.width, area.y + 0.43 * area.height, { steps: 6 });
  await editor.expectPixel(0.6, 0.8, BLUE);
  await editor.page.mouse.up();
  const xml = await editor.exportTheme();
  expect(pos(xml, "a")[1]).toBeGreaterThan(0.3);
  expect(pos(xml, "c")).toEqual([0.75, 0.1]);
});

test("the panels close, and the canvas gets their space", async ({ editor }) => {
  await editor.importTheme(theme(BACK, A));
  const width = async () => (await editor.canvas.boundingBox())!.width;
  const before = await width();
  await editor.page.keyboard.press("Control+\\");
  await expect.poll(width).toBeGreaterThan(before + 100);
  await expect(editor.page.locator(".sidebar")).toBeHidden();
  await editor.page.getByRole("button", { name: "Panel of the properties" }).click();
  await expect(editor.page.locator(".sidebar")).toBeVisible();
  await expect(editor.page.locator(".elements")).toBeHidden();
});

test("the element of the line under the pointer gets an outline on the canvas", async ({ editor }) => {
  await editor.importTheme(theme(BACK, A));
  const marks = () =>
    editor.page.locator(".canvas-frame canvas").nth(1).evaluate((node) => {
      const canvas = node as HTMLCanvasElement;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      return data.some((value) => value > 0);
    });
  expect(await marks()).toBe(false);
  await editor.row("a").hover();
  await expect.poll(marks).toBe(true);
  await editor.page.getByLabel("Search elements").hover();
  await expect.poll(marks).toBe(false);
});
