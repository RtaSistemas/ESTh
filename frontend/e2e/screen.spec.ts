// The screen of the editor: list of elements, keyboard, zoom, grid and what Undo
// joins in one step.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BLUE, type Editor, expect, png, RED, test } from "./editor";

const image = (name: string, color: "red" | "blue", rest: string) =>
  `<image name="${name}"><path>./${color}.png</path>${rest}</image>`;
const COVERED = `<theme><view name="gamelist">${
  image("under", "red", "<pos>0.4 0.4</pos><size>0.2 0.2</size><zIndex>1</zIndex>") +
  image("over", "blue", "<pos>0.1 0.1</pos><size>0.8 0.8</size><zIndex>2</zIndex>")
}</view></theme>`;
const ONE = `<theme><view name="gamelist">${image("a", "red", "<pos>0.2 0.2</pos><size>0.2 0.2</size>")}</view></theme>`;

async function load(editor: Editor, xml: string) {
  await editor.importTheme(xml);
  await editor.importAssets({ "red.png": png(RED), "blue.png": png(BLUE) });
}
const pos = async (editor: Editor) => (await editor.exportTheme()).match(/<pos>(.*?)<\/pos>/)![1];

async function openFolder(editor: Editor, files: Record<string, string>) {
  const { page } = editor;
  const folder = join(editor.folder, "theme");
  mkdirSync(folder);
  for (const [name, content] of Object.entries(files)) writeFileSync(join(folder, name), content);
  await editor.chooseFolder();
  await page.getByLabel("Folder path").fill(folder);
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await page.getByRole("button", { name: "Open this theme" }).click();
  await expect(page.locator(".folder-status")).toContainText("Saved");
  return folder;
}

test("the list selects what is covered, and the arrow keys move it", async ({ editor }) => {
  await load(editor, COVERED);
  // From front to back.
  await expect(editor.page.locator(".element-name")).toHaveText(["over", "under"]);
  await editor.click(0.5, 0.5);
  await expect(editor.row("over")).toHaveAttribute("aria-pressed", "true");

  await editor.row("under").click();
  await expect(editor.page.locator(".inspector-name")).toHaveText("under");
  await editor.page.keyboard.press("ArrowRight");
  await editor.page.keyboard.press("Shift+ArrowDown");
  expect(await pos(editor)).toBe("0.40052 0.40926"); // 1/1920 e 10/1080

  await editor.row("over").click({ modifiers: ["Shift"] });
  await expect(editor.page.getByText("2 elements selected")).toBeVisible();
  await editor.page.keyboard.press("Escape");
  await expect(editor.page.getByText("Select an element")).toBeVisible();

  await editor.page.getByLabel("Search elements").fill("UND");
  await expect(editor.page.locator(".element-name")).toHaveText(["under"]);
});

test("to type a number, or to move with the arrow keys, is one Undo step", async ({ editor }) => {
  await load(editor, ONE);
  await editor.click(0.3, 0.3);
  const x = editor.property("pos").first();
  await x.press("ControlOrMeta+a");
  await x.pressSequentially("236.2");
  await expect(x).toHaveValue("236.2");
  await editor.page.keyboard.press("ControlOrMeta+z");
  await expect(x).toHaveValue("384");
  await editor.page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(x).toHaveValue("236.2");

  // An empty field is not zero.
  await x.fill("");
  await x.blur();
  await expect(x).toHaveValue("236.2");

  for (let step = 0; step < 4; step++) await editor.page.keyboard.press("ArrowLeft");
  await editor.undo.click();
  await expect(x).toHaveValue("236.2");
  await editor.undo.click();
  await expect(x).toHaveValue("384");
});

test("Delete removes, but not while the user types", async ({ editor }) => {
  await load(editor, ONE);
  await editor.click(0.3, 0.3);
  await editor.property("path").press("End");
  await editor.page.keyboard.press("Backspace");
  await editor.page.keyboard.press("ArrowLeft");
  await expect(editor.property("path")).toHaveValue("./red.pn");
  await expect(editor.row("a")).toHaveCount(1);

  await editor.row("a").click();
  await editor.page.keyboard.press("Delete");
  await expect(editor.row("a")).toHaveCount(0);
});

test("the drag and the size snap to the grid", async ({ editor }) => {
  await load(editor, ONE);
  await editor.page.getByLabel("Grid").selectOption("0.1");
  await editor.drag([0.3, 0.3], [0.44, 0.52]);
  expect(await pos(editor)).toBe("0.30000 0.40000");

  await editor.drag([0.5, 0.6], [0.72, 0.88]);
  expect(await editor.exportTheme()).toContain("<size>0.40000 0.50000</size>");

  await editor.page.getByLabel("Grid").selectOption("");
  await editor.drag([0.5, 0.6], [0.533, 0.6]);
  expect(await pos(editor)).not.toBe("0.30000 0.40000");
});

test("the zoom fits in the window, enlarges at the pointer and keeps the positions", async ({ editor }) => {
  await load(editor, ONE);
  const { page } = editor;
  const width = async () => (await editor.canvas.boundingBox())!.width;
  await expect(page.locator(".zoom-value")).toHaveText("50%");
  const fitted = await width();
  await page.setViewportSize({ width: 1800, height: 1100 });
  await expect.poll(width).toBeGreaterThan(fitted + 100);
  await page.setViewportSize({ width: 1582, height: 1000 });
  await expect.poll(width).toBeCloseTo(fitted, 0);

  const before = (await editor.canvas.boundingBox())!;
  const at = [before.x + 0.3 * before.width, before.y + 0.3 * before.height] as const;
  await page.mouse.move(...at);
  await page.keyboard.down("Control");
  for (let turn = 0; turn < 6; turn++) await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect.poll(width).toBeGreaterThan(fitted * 2);
  const after = (await editor.canvas.boundingBox())!;
  // Vertically, the screen scrolls only after it is larger than the area.
  expect((at[0] - after.x) / after.width).toBeCloseTo(0.3, 2);

  await page.mouse.down();
  await page.mouse.move(at[0] + 0.1 * after.width, at[1], { steps: 4 });
  await page.mouse.up();
  const [x, y] = (await pos(editor)).split(" ").map(Number);
  expect(x).toBeCloseTo(0.3, 2);
  expect(y).toBeCloseTo(0.2, 2);

  await page.keyboard.press("0");
  await expect.poll(width).toBeCloseTo(fitted, 0);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(width).toBeCloseTo(fitted * 1.25, 0);
});

test("a zoom gesture draws the theme again only when it stops", async ({ editor }) => {
  await load(editor, ONE);
  const { page } = editor;
  await editor.canvas.evaluate((canvas) => {
    // Each new width of the canvas is one more drawing.
    new MutationObserver((changes) => {
      canvas.dataset.draws = String(Number(canvas.dataset.draws ?? 0) + changes.length);
    }).observe(canvas, { attributeFilter: ["width"] });
  });
  const width = (await editor.canvas.boundingBox())!.width;
  // The time of the page stops between the events: a busy computer does not make a pause.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await editor.canvas.hover();
  await page.keyboard.down("Control");
  for (let turn = 0; turn < 20; turn++) {
    await page.mouse.wheel(0, -20);
    await page.clock.runFor(16);
  }
  await page.keyboard.up("Control");
  await page.clock.runFor(1000);
  // The canvas becomes sharp again: one pixel of the drawing for each one on the page.
  await expect.poll(() => editor.canvas.evaluate((canvas: HTMLCanvasElement) =>
    Math.round(canvas.width / devicePixelRatio - canvas.getBoundingClientRect().width))).toBe(0);
  expect((await editor.canvas.boundingBox())!.width).toBeGreaterThan(width * 2);
  expect(Number(await editor.canvas.getAttribute("data-draws"))).toBeLessThan(8);
});

test("Ctrl+S ends the field, saves, and the status follows the disk", async ({ editor }) => {
  const folder = await openFolder(editor, { "theme.xml": ONE });
  const { page } = editor;
  const status = page.locator(".folder-status");
  await editor.row("a").click();
  await editor.property("pos").first().fill("960");
  await expect(status).toContainText("Not saved");
  // The status is still correct after a reload.
  await page.reload();
  await expect(status).toContainText("Not saved");
  await editor.row("a").click();
  await editor.property("pos").first().press("ControlOrMeta+s");
  await expect(status).toContainText("Saved");
  expect(readFileSync(join(folder, "theme.xml"), "utf8")).toBe(ONE.replace("0.2 0.2</pos>", "0.50000 0.20000</pos>"));
  await page.reload();
  await expect(status).toContainText("Saved");

  // A save in the middle of a sequence does not join it with what comes next.
  await editor.row("a").click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(status).toContainText("Saved");
  await page.keyboard.press("ArrowRight");
  await expect(status).toContainText("Not saved");
  await editor.undo.click();
  await expect(status).toContainText("Saved");
  expect(editor.dialogs).toEqual([]);
});

test("the list tells where each element is and shows the hidden ones", async ({ editor }) => {
  const clock = (name: string, scope: string) => `<clock name="${name}"><pos>0.5 0.5</pos><size>0.2 0.2</size><scope>${scope}</scope></clock>`;
  await openFolder(editor, {
    "theme.xml": `<theme><include>./more.xml</include><view name="gamelist">${clock("main", "view")}</view></theme>`,
    "more.xml": `<theme><view name="gamelist">${clock("main", "view")}${clock("menu", "menu")}</view></theme>`,
  });
  await expect(editor.row("main")).toContainText("theme.xml and 1 more");
  await expect(editor.row("menu")).toContainText("more.xml");
  await expect(editor.row("menu")).toContainText("menu only");
  // Not on the ES-DE screen, but with an outline when selected.
  await editor.expectPixel(0.6, 0.7, [0, 0, 0, 255]);
  await editor.row("menu").click();
  await expect(editor.page.locator(".inspector-name")).toHaveText("menu");
  await expect.poll(() => editor.pixel(0.6, 0.7)).not.toEqual([0, 0, 0, 255]);
});

test("a number that is a variable asks only when the user stops typing", async ({ editor }) => {
  const folder = await openFolder(editor, {
    "theme.xml":
      "<theme><variables><x>0.02</x></variables>" +
      '<view name="gamelist"><text name="t"><pos>0 0</pos><fontSize>${x}</fontSize></text></view></theme>',
  });
  const { page } = editor;
  await editor.row("t").click();
  const size = editor.property("fontSize");
  await size.press("ControlOrMeta+a");
  await size.pressSequentially("59.4");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(size).toHaveValue("59.4");
  // Ctrl+S ends the field: the question comes before the save.
  await size.press("ControlOrMeta+s");
  await page.getByRole("button", { name: "Change x" }).click();
  await expect(size).toHaveValue("59.4");
  expect(readFileSync(join(folder, "theme.xml"), "utf8")).toContain("<x>0.02</x>");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.locator(".folder-status")).toContainText("Saved");
  expect(readFileSync(join(folder, "theme.xml"), "utf8")).toContain("<x>0.055</x>");
});

test("an edit made while a file is imported does not break the history", async ({ editor }) => {
  await load(editor, ONE);
  let release = () => {};
  const late = new Promise<void>((resolve) => (release = resolve));
  await editor.page.route(/\/theme\/parse$/, async (route) => {
    await late;
    await route.continue();
  });
  const other = '<theme><view name="gamelist"><image name="later"><pos>0 0</pos><size>0.1 0.1</size></image></view></theme>';
  await editor.page.locator("label.file-btn", { hasText: "Import theme.xml" }).locator("input").setInputFiles({ name: "theme.xml", mimeType: "text/xml", buffer: Buffer.from(other) });
  // One step back during the request: the import goes after the step that is on the screen.
  await editor.row("a").click();
  await editor.page.keyboard.press("ArrowRight");
  await editor.page.getByRole("button", { name: "Undo" }).click();
  release();
  await expect(editor.row("later")).toBeVisible();
  await expect(editor.page.getByRole("button", { name: "Redo" })).toBeDisabled();
});

test("tells when the browser cannot keep the work", async ({ editor }) => {
  await editor.page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await load(editor, ONE);
  await expect(editor.page.getByRole("alert")).toContainText("cannot keep this work");
});
