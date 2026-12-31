// Open and save in the theme folder, with real files on the disk.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BLUE, type Editor, expect, png, RED, test } from "./editor";

const THEME =
  '<theme>\n  <include>./x.xml</include>\n  <view name="gamelist">\n    <image name="a">' +
  "<path>./core/ção.png</path><pos>0.3 0.3</pos><size>0.2 0.2</size></image>\n  </view>\n</theme>\n";

function createTheme(editor: Editor, name: string, xml = THEME) {
  const folder = join(editor.folder, name);
  mkdirSync(join(folder, "core"), { recursive: true });
  writeFileSync(join(folder, "theme.xml"), xml);
  writeFileSync(join(folder, "core", "ção.png"), png(RED));
  return folder;
}

const read = (folder: string) => readFileSync(join(folder, "theme.xml"), "utf8");
const status = (editor: Editor) => editor.page.locator(".folder-status");
const save = (editor: Editor) => editor.page.getByRole("button", { name: "Save", exact: true });

async function openFolder(editor: Editor, name: string) {
  const { page } = editor;
  await page.getByRole("button", { name: "Open theme folder" }).click();
  await page.getByLabel("Folder path").fill(editor.folder);
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await page.getByRole("button", { name: `${name} theme` }).click();
  await page.getByRole("button", { name: "Open this theme" }).click();
  await expect(status(editor)).toContainText(name);
}

test("opens the folder with the images, saves and keeps the original", async ({ editor }) => {
  await expect(save(editor)).toBeDisabled();
  const folder = createTheme(editor, "theme-a");
  await openFolder(editor, "theme-a");
  await editor.expectPixel(0.4, 0.4, RED);
  await expect(status(editor)).toContainText("Saved");

  await editor.drag([0.4, 0.4], [0.6, 0.6]);
  await expect(status(editor)).not.toContainText("Saved");
  await save(editor).click();
  await expect(status(editor)).toContainText("Saved");

  expect(read(folder)).toBe(THEME.replace("<pos>0.3 0.3</pos>", "<pos>0.50000 0.50000</pos>"));
  const backups = readdirSync(join(folder, ".esth-backup"));
  expect(backups).toHaveLength(1);
  expect(readFileSync(join(folder, ".esth-backup", backups[0]), "utf8")).toBe(THEME);

  // Undo and another save give the original file back.
  await editor.undo.click();
  await save(editor).click();
  await expect(status(editor)).toContainText("Saved");
  expect(read(folder)).toBe(THEME);
  expect(editor.dialogs).toEqual([]);
});

test("an undo of the open goes back to the folder of the previous theme", async ({ editor }) => {
  const a = createTheme(editor, "theme-a");
  const other = THEME.replace("./x.xml", "./other.xml");
  const b = createTheme(editor, "theme-b", other);
  await openFolder(editor, "theme-a");
  await editor.drag([0.4, 0.4], [0.6, 0.6]);
  await openFolder(editor, "theme-b");

  await editor.undo.click();
  await expect(status(editor)).toContainText("theme-a");
  await save(editor).click();
  await expect(status(editor)).toContainText("Saved");

  expect(read(a)).toContain("<pos>0.50000 0.50000</pos>");
  expect(read(b)).toBe(other);
});

test("a file changed by another program is replaced only after a confirmation", async ({ editor }) => {
  const folder = createTheme(editor, "theme-a");
  await openFolder(editor, "theme-a");
  await editor.drag([0.4, 0.4], [0.6, 0.6]);
  const other = THEME.replace("./x.xml", "./other.xml");
  writeFileSync(join(folder, "theme.xml"), other);

  await save(editor).click(); // the test accepts the question
  await expect(status(editor)).toContainText("Saved");

  expect(editor.dialogs.join()).toContain("another program changed");
  const [backup] = readdirSync(join(folder, ".esth-backup"));
  expect(readFileSync(join(folder, ".esth-backup", backup), "utf8")).toBe(other);
});

test("after a reload of the page, it still saves in the same folder", async ({ editor }) => {
  const folder = createTheme(editor, "theme-a");
  await openFolder(editor, "theme-a");
  await editor.drag([0.4, 0.4], [0.6, 0.6]);
  // No wait: the reload must not lose the last edit.
  await editor.page.reload();

  await editor.expectPixel(0.6, 0.6, RED);
  await save(editor).click();
  await expect(status(editor)).toContainText("Saved");
  expect(read(folder)).toContain("<pos>0.50000 0.50000</pos>");
  expect(editor.dialogs).toEqual([]);
});

test("a theme imported as a file is not written to the folder opened before", async ({ editor }) => {
  createTheme(editor, "theme-a");
  await openFolder(editor, "theme-a");
  await editor.importTheme(THEME.replace("./core/ção.png", "./blue.png"));
  await expect(status(editor)).toHaveCount(0);
  await expect(save(editor)).toBeDisabled();
  await editor.importAssets({ "blue.png": png(BLUE) });
  await editor.expectPixel(0.4, 0.4, BLUE);
});

test("a wrong path shows the cause in the folder chooser", async ({ editor }) => {
  const { page } = editor;
  await page.getByRole("button", { name: "Open theme folder" }).click();
  await expect(page.getByRole("list", { name: "Folders" })).toBeVisible();
  await page.getByLabel("Folder path").fill("/does/not/exist");
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("does not exist");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the folder chooser does not move while the first list loads, and keeps the cause of an error", async ({ editor }) => {
  const { page } = editor;
  let release = () => {};
  const late = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/folders$/, async (route) => {
    await late;
    await route.continue();
  });
  await page.getByRole("button", { name: "Open theme folder" }).click();
  const go = page.getByRole("button", { name: "Go", exact: true });
  const before = await go.boundingBox();
  await page.getByLabel("Folder path").fill("/does/not/exist");
  await go.click();
  await expect(page.getByRole("alert")).toContainText("does not exist");
  release();
  // A click on "Go" must not land on a folder that has just appeared there.
  await expect(page.getByRole("button", { name: "Parent folder" })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("does not exist");
  await expect(page.getByLabel("Folder path")).toHaveValue("/does/not/exist");
  expect(await go.boundingBox()).toEqual(before);
});

test("a path typed just after the first list arrives replaces the path of the list", async ({ editor }) => {
  const { page, folder } = editor;
  await page.getByRole("button", { name: "Open theme folder" }).click();
  await expect(page.getByLabel("Folder path")).not.toHaveValue("");
  await expect(page.getByLabel("Folder path")).toBeFocused();
  await page.keyboard.insertText(folder);
  await expect(page.getByLabel("Folder path")).toHaveValue(folder);
});
