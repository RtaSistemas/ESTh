// The start screen, the recent themes and the list of the shortcuts.
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, RED, test, type Editor } from "./editor";

const THEME =
  '<theme><view name="gamelist"><text name="a"><pos>0 0</pos><size>1 1</size><text>.</text><backgroundColor>FF0000</backgroundColor></text></view></theme>';

const heading = ({ page }: Editor) => page.getByRole("heading", { name: "What do you want to do?" });
const recent = ({ page }: Editor, name: string) => page.locator(".recent-themes li", { hasText: name });

/** Opens the folder of a new theme with this name. */
async function open(editor: Editor, name: string) {
  const folder = join(editor.folder, name);
  mkdirSync(folder);
  writeFileSync(join(folder, "theme.xml"), THEME);
  await editor.chooseFolder();
  await editor.page.getByLabel("Folder path").fill(folder);
  await editor.page.getByRole("button", { name: "Go", exact: true }).click();
  await editor.page.getByRole("button", { name: "Open this theme" }).click();
  await expect(editor.page.locator(".folder-status")).toContainText(name);
  await editor.expectPixel(0.5, 0.5, RED);
  return folder;
}

test("waits for the backend, tells it, and then goes on", async ({ page }) => {
  let isUp = false;
  await page.route(/\/schema$/, (route) => (isUp ? route.continue() : route.abort()));
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("The backend does not respond");
  isUp = true;
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a recent theme opens with one click, with a picture; a folder that is gone can leave the list", async ({ editor }) => {
  const { page } = editor;
  await expect(page.getByRole("heading", { name: "Recent themes" })).toHaveCount(0);
  const first = await open(editor, "first");
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("esth:recent:v1")!)[0].picture ?? ""))
    .toContain("data:image/jpeg");
  await open(editor, "second");
  await expect(page.locator(".save-state")).toHaveText("Saved");

  // A new visit, with all the work in its folder.
  await page.goto("/");
  await expect(heading(editor)).toBeVisible();
  await expect(page.locator(".recent-themes strong")).toHaveText(["second", "first"]);
  await expect(recent(editor, "first")).toContainText("Today");
  const color = await recent(editor, "first").locator("img").evaluate((image: HTMLImageElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    canvas.getContext("2d")!.drawImage(image, 0, 0, 1, 1);
    return [...canvas.getContext("2d")!.getImageData(0, 0, 1, 1).data];
  });
  expect(color[0]).toBeGreaterThan(230);
  expect(color[1]).toBeLessThan(25);

  renameSync(first, `${first}-moved`);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(recent(editor, "first")).toContainText("The folder is not there.");
  await page.getByRole("button", { name: "Remove first from the list" }).click();
  await expect(page.locator(".recent-themes strong")).toHaveText(["second"]);

  await recent(editor, "second").locator(".recent-theme").click();
  await editor.expectPixel(0.5, 0.5, RED);
  await expect(editor.undo).toBeDisabled();
});

test("the menu has the recent themes, and Undo goes back to work that is not saved", async ({ editor }) => {
  const { page } = editor;
  await open(editor, "first");
  await open(editor, "second");
  await editor.addElement("rating");
  await expect(page.locator(".save-state")).toHaveText("Not saved");
  await editor.openMenu();
  await page.locator(".submenu > summary").click();
  await expect(page.locator(".submenu-items button")).toHaveCount(1);
  await page.locator(".submenu-items button", { hasText: "first" }).click();
  await expect(page.locator(".folder-status")).toContainText("first");
  await expect(page.locator(".menu")).not.toHaveAttribute("open");
  await expect(page.locator(".notice")).toContainText("second has changes that are not saved");
  await editor.undo.click();
  await expect(page.locator(".folder-status")).toContainText("second");
  await expect(editor.row("rating1")).toBeVisible();
});

test("the picture follows a change with the element selected, without the marks of the selection", async ({ editor }) => {
  const { page } = editor;
  await open(editor, "green");
  await editor.row("a").click();
  const code = page.getByLabel("Code of backgroundColor");
  await code.fill("00FF00");
  await code.press("Tab");
  // The points of the picture where the frame, a handle and the label of the selection are on the canvas.
  const points = () =>
    page.evaluate(async () => {
      const image = new Image();
      image.src = JSON.parse(localStorage.getItem("esth:recent:v1")!)[0].picture ?? "";
      await image.decode().catch(() => null);
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [image.width || 1, image.height || 1];
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return [[1, 1], [1, 135], [20, 10], [240, 60]].map(([x, y]) => {
        const [red, green, blue] = context.getImageData(x, y, 1, 1).data;
        return red < 40 && green > 215 && blue < 40;
      });
    });
  await expect.poll(points).toEqual([true, true, true, true]);
  // The marks are still on the canvas.
  await expect.poll(() => editor.pixel(0.001, 0.5)).not.toEqual([0, 255, 0, 255]);
});

test("a new visit continues the work that is not saved, and not the start screen", async ({ editor }) => {
  await open(editor, "first");
  await editor.addElement("rating");
  await editor.page.goto("/");
  await expect(editor.row("rating1")).toBeVisible();
  await expect(heading(editor)).toHaveCount(0);
  await expect(editor.page.locator(".save-state")).toHaveText("Not saved");
});

test("a reload keeps the open theme, and the start screen imports a file", async ({ editor }) => {
  await editor.page.locator(".start-import input").setInputFiles({ name: "theme.xml", mimeType: "text/xml", buffer: Buffer.from(THEME) });
  await editor.expectPixel(0.5, 0.5, RED);
  await open(editor, "first");
  await editor.page.reload();
  await expect(editor.page.locator(".folder-status")).toContainText("first");
});

test("the list of the shortcuts: with the button and with ?", async ({ editor }) => {
  const { page } = editor;
  const dialog = page.getByRole("dialog", { name: "Keyboard and mouse" });
  await page.getByRole("button", { name: "Keyboard and mouse" }).click();
  await expect(dialog).toContainText("Hide the panels");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await page.keyboard.press("?");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toHaveCount(0);
  // In a field, it is only a character.
  await open(editor, "first");
  await page.getByLabel("Search elements").press("?");
  await expect(dialog).toHaveCount(0);
});
