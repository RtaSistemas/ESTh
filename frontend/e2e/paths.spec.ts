// Choosing a file of the theme, without typing a path.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { BLUE, RED, type Editor, expect, png, test } from "./editor";

async function openTheme(editor: Editor, files: Record<string, string | Buffer>) {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(editor.folder, name)), { recursive: true });
    writeFileSync(join(editor.folder, name), content);
  }
  const { page } = editor;
  await editor.chooseFolder();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Folder path").fill(editor.folder);
  await dialog.getByRole("button", { name: "Go", exact: true }).click();
  await dialog.getByRole("button", { name: "Open this theme" }).click();
  await expect(dialog).toBeHidden();
}
const image = '<image name="art"><pos>0 0</pos><size>1 1</size></image>';
const choose = (editor: Editor) => editor.page.getByRole("button", { name: "Choose a file for path" }).click();

test("one path for the images of all systems, in a file of another folder", async ({ editor }) => {
  const { page } = editor;
  await openTheme(editor, {
    "theme.xml": "<theme><include>./parts/system.xml</include></theme>",
    "parts/system.xml": `<theme><view name="system">${image}</view></theme>`,
    "images/art/megadrive.png": png(RED),
    "images/art/gb.png": png(BLUE),
    "images/one.png": png(BLUE),
  });
  await editor.showView("system");
  await editor.row("art").click();
  await choose(editor);
  const dialog = page.getByRole("dialog", { name: "Choose an image for path" });
  await expect(dialog.getByText("2 systems have this file")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Use" })).toBeDisabled();

  await dialog.getByLabel("Search the files").fill("one");
  await expect(dialog.getByRole("radio")).toHaveCount(1);
  await dialog.getByLabel("Search the files").fill("");
  await dialog.getByText("images/art/${system.theme}.png").click();
  await expect(dialog.locator("summary")).toContainText("systems do not have this file");
  await dialog.getByRole("button", { name: "Use" }).click();

  await expect(dialog).toBeHidden();
  await expect(editor.property("path")).toHaveValue("./../images/art/${system.theme}.png");
  await editor.expectPixel(0.5, 0.5, RED);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".folder-status")).toContainText("Saved");
  expect(readFileSync(join(editor.folder, "parts/system.xml"), "utf8")).toContain(
    "<path>./../images/art/${system.theme}.png</path>"
  );

  // It opens with the current value, and one Undo gives the previous one back.
  await choose(editor);
  await expect(dialog.getByRole("radio", { checked: true })).toHaveCount(1);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await editor.undo.click();
  await expect(editor.property("path")).toHaveValue("");
});

test("a theme without images gets ready paths, which operate when the files arrive", async ({ editor }) => {
  const { page } = editor;
  await openTheme(editor, { "theme.xml": `<theme><view name="system">${image}</view></theme>` });
  await editor.showView("system");
  await editor.row("art").click();
  await choose(editor);
  const dialog = page.getByRole("dialog", { name: "Choose an image for path" });
  await dialog.getByText("A background for each system").click();
  await expect(dialog).toContainText("images/art/megadrive.jpg");
  await dialog.getByRole("button", { name: "Use" }).click();
  await expect(editor.property("path")).toHaveValue("./images/art/${system.theme}.jpg");

  mkdirSync(join(editor.folder, "images/art"), { recursive: true });
  writeFileSync(join(editor.folder, "images/art/megadrive.jpg"), png(BLUE));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await editor.expectPixel(0.5, 0.5, BLUE);
});

test("an image larger than its file has hard edges, as in ES-DE, until the user makes it smooth", async ({ editor }) => {
  const { page } = editor;
  await openTheme(editor, {
    "theme.xml": '<theme><view name="system"><image name="art"><pos>0 0</pos><size>1 1</size><path>./two.png</path></image>' +
      '<image name="area"><pos>0 0</pos><size>1 0.2</size><path>./one.png</path></image></view></theme>',
    "two.png": png(RED, BLUE),
    "one.png": png(RED, RED),
  });
  await editor.showView("system");
  await editor.expectPixel(0.45, 0.5, RED);
  await editor.expectPixel(0.55, 0.5, BLUE);
  await editor.row("area").click(); // one color has no edges
  await expect(page.locator(".inspector-name")).toHaveText("area");
  await expect(page.locator(".inspector-notice")).toBeHidden();
  await editor.row("art").click();
  await expect(page.locator(".inspector-notice")).toContainText("larger than its file");
  await page.getByRole("button", { name: "Make it smooth" }).click();
  await expect(page.locator(".inspector-notice")).toBeHidden();
  await expect.poll(async () => (await editor.pixel(0.45, 0.5))[2]).toBeGreaterThan(50);

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".folder-status")).toContainText("Saved");
  expect(readFileSync(join(editor.folder, "theme.xml"), "utf8")).toContain("<interpolation>linear</interpolation>");
  await editor.undo.click();
  await editor.expectPixel(0.45, 0.5, RED);
});

test("an image without a size does not show, as in ES-DE, and the panel tells it", async ({ editor }) => {
  await openTheme(editor, {
    "theme.xml": '<theme><view name="system"><image name="back"><pos>0 0</pos><size>1 1</size><path>./red.png</path></image>' +
      '<image name="art"><pos>0 0</pos><zIndex>90</zIndex><path>./blue.png</path></image></view></theme>',
    "red.png": png(RED),
    "blue.png": png(BLUE),
  });
  await editor.showView("system");
  await editor.expectPixel(0.002, 0.002, RED);
  await editor.row("art").click();
  const notice = editor.page.locator(".inspector-notice");
  await expect(notice).toContainText("does not show an image without a size");
  await editor.property("size").first().fill("1920");
  await editor.property("size").last().fill("1080");
  await expect(notice).toBeHidden();
  await editor.expectPixel(0.7, 0.7, BLUE);
});
