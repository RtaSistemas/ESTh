// A new theme, from the name to the saved file, and the lists that show only when
// there is something to choose.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BLUE, type Editor, expect, png, test } from "./editor";

/** Fills the window and creates the theme in the folder of the test. */
async function create(editor: Editor, name: string, layout: string) {
  const { page } = editor;
  const dialog = page.getByRole("dialog", { name: "New theme" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: layout, exact: true }).click();
  await dialog.getByLabel("Folder path").fill(editor.folder);
  await dialog.getByRole("button", { name: "Go", exact: true }).click();
  await expect(dialog.getByText(join(editor.folder, name), { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Create theme" }).click();
  return dialog;
}
const startButton = (editor: Editor) => editor.page.getByRole("main").getByRole("button", { name: "New theme" });

test("the tutorial of CONTRIBUTING.md operates as it is written", async ({ editor }) => {
  const { page } = editor;
  const document = readFileSync(new URL("../../CONTRIBUTING.md", import.meta.url), "utf8");
  const tutorial = document.split("## The test tutorial\n")[1].split("\n## ")[0];
  const [text] = [...tutorial.matchAll(/```xml\n([\s\S]*?)```/g)].map((m) => m[1]);
  const status = page.locator(".folder-status");

  await startButton(editor).click(); // step 1
  await create(editor, "my-theme", "List");
  await expect(status).toContainText("Saved");
  const theme = join(editor.folder, "my-theme");
  for (const [, name] of tutorial.matchAll(/── ([\w.-]+)\/?  /g)) {
    expect(existsSync(join(theme, name)) || existsSync(join(theme, "images", name)), name).toBe(true);
  }

  await editor.expectPixel(0.3, 0.147, [0x3d, 0x7d, 0xff, 255]);
  await page.getByRole("tab", { name: "Variables" }).click(); // step 2
  await page.locator("#variable-accentColor").fill("FF8800");
  await page.locator("#variable-accentColor").press("Enter");
  await editor.expectPixel(0.3, 0.147, [0xff, 0x88, 0, 255]);

  await editor.drag([0.7, 0.25], [0.75, 0.25]); // step 3
  await expect(page.locator(".inspector-name")).toHaveText("game-image");
  await expect(editor.property("pos").first()).not.toHaveValue("1420.8");

  await editor.addElement("text"); // step 5
  await editor.property("pos").nth(0).fill("960");
  await editor.property("pos").nth(1).fill("972");
  await editor.property("text").fill("Hello");
  await editor.undo.click(); // step 6
  await expect(editor.property("text")).toHaveValue("New text");
  await page.getByRole("button", { name: "Redo" }).click();

  writeFileSync(join(theme, "images/logos/megadrive.png"), png(BLUE)); // step 7
  await editor.showView("system");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await editor.expectPixel(0.5, 0.47, BLUE);

  await page.getByRole("button", { name: "Save", exact: true }).click(); // step 8
  await expect(status).toContainText("Saved");
  const lines = (xml: string) => xml.split("\n").map((line) => line.trim()).filter(Boolean).join("\n");
  expect(lines(readFileSync(join(theme, "theme.xml"), "utf8"))).toContain(lines(text));
  expect(readFileSync(join(theme, "colors.xml"), "utf8")).toContain("<accentColor>FF8800</accentColor>");
});

test("a new theme does not replace a folder, and Undo gives back the previous work", async ({ editor }) => {
  const { page } = editor;
  await editor.importTheme("<theme><view name=\"gamelist\"/></theme>");
  await editor.addElement("rating");
  mkdirSync(join(editor.folder, "mine"));
  await editor.openMenu();
  await page.getByRole("button", { name: "New theme" }).click();
  const dialog = await create(editor, "mine", "Grid");
  await expect(dialog.getByRole("alert")).toContainText("already exists");
  await dialog.getByLabel("Name").fill("other");
  await dialog.getByLabel("Name").press("Enter");
  await expect(dialog).toBeHidden();
  await expect(editor.row("game-list")).toBeVisible();

  // Not inside the theme that was just made.
  await editor.openMenu();
  await page.getByRole("button", { name: "New theme" }).click();
  await dialog.getByLabel("Name").fill("inside");
  await dialog.getByLabel("Folder path").fill(join(editor.folder, "other"));
  await dialog.getByRole("button", { name: "Go", exact: true }).click();
  await expect(dialog.getByText("This folder is a theme")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Create theme" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await editor.undo.click();
  await expect(editor.row("rating1")).toBeVisible();
});

test("a list shows only with two choices, and no function goes away", async ({ editor }) => {
  const { page } = editor;
  await startButton(editor).click();
  await create(editor, "simple", "Carousel");
  await expect(page.getByLabel("System", { exact: true })).toBeVisible();
  for (const name of ["Variant", "Colors", "Font", "Screen"]) await expect(page.getByLabel(name, { exact: true })).toHaveCount(0);
  // All is in theme.xml: the list of elements shows the type and not the file.
  await expect(editor.row("game-list").locator(".element-location")).toHaveText("carousel");

  await editor.openMenu();
  await page.getByRole("button", { name: "Create variant or file" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a part of the theme" });
  await dialog.getByRole("button", { name: "Colors", exact: true }).click();
  await dialog.getByLabel("Name").fill("bright");
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByLabel("Colors", { exact: true })).toHaveValue("bright");

  // The first variant is the only one; the second brings the list.
  for (const name of ["big", "small"]) {
    await editor.openMenu();
    await page.getByRole("button", { name: "Create variant or file" }).click();
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByRole("button", { name: "Create", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByLabel("Variant", { exact: true })).toHaveCount(name === "big" ? 0 : 1);
  }
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".folder-status")).toContainText("Saved");
});

test("with one place in the theme, Move or copy has it selected", async ({ editor }) => {
  const { page } = editor;
  await startButton(editor).click();
  await create(editor, "one", "List");
  await editor.row("clock").click();
  await page.getByRole("button", { name: /Move or copy/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Copy", exact: true }).click();
  await expect(editor.row("clock2")).toBeVisible();
});

test("Remove the value takes the property out of the file, also when it is a variable", async ({ editor }) => {
  const { page } = editor;
  await startButton(editor).click();
  await create(editor, "less", "List");
  // In ES-DE, size has priority over maxSize: a new image can use maxSize only without size.
  await editor.addElement("image");
  await editor.property("maxSize").nth(0).fill("384");
  await editor.property("maxSize").nth(1).fill("108");
  await editor.about("size");
  await page.getByRole("button", { name: "Remove the value of size", exact: true }).click();
  await editor.row("game-name").click();
  await editor.about("color");
  await page.getByRole("button", { name: "Remove the value of color", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await editor.undo.click();
  await expect(page.locator(".prop-variable", { hasText: "textColor" })).toBeVisible();
  await page.getByRole("button", { name: "Redo" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".folder-status")).toContainText("Saved");
  const xml = readFileSync(join(editor.folder, "less", "theme.xml"), "utf8");
  const block = (tag: string, name: string) => xml.split(`<${tag} name="${name}">`)[1].split(`</${tag}>`)[0];
  expect(block("image", "image1")).toContain("<maxSize>0.20000 0.10000</maxSize>");
  expect(block("image", "image1")).not.toContain("<size>");
  expect(block("text", "game-name")).not.toContain("<color>");
});

test("an element can have the name of one in the other view, and Rename changes only its own view", async ({ editor }) => {
  const { page } = editor;
  await startButton(editor).click();
  await create(editor, "names", "List");
  const rename = async (from: string, to: string) => {
    await editor.row(from).click();
    await page.getByRole("button", { name: "Rename" }).click();
    await page.getByLabel("New name").fill(to);
    await page.keyboard.press("Enter");
    await expect(page.locator(".inspector-name")).toHaveText(to);
  };
  await editor.showView("system");
  await rename("game-count", "game-name"); // the gamelist has a <text name="game-name">
  await rename("background", "wall");
  await editor.showView("gamelist");
  await expect(editor.row("background")).toBeVisible();
  await expect(editor.row("wall")).toHaveCount(0);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".folder-status")).toContainText("Saved");
  const xml = readFileSync(join(editor.folder, "names", "theme.xml"), "utf8");
  const [system, gamelist] = xml.split('<view name="gamelist">');
  for (const name of ["wall", "game-name"]) expect(system).toContain(`name="${name}"`);
  for (const name of ["background", "game-name"]) expect(gamelist).toContain(`name="${name}"`);
});
