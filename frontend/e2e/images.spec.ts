// The check of the images of a theme, and new images for the systems.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { BLUE, RED, type Editor, expect, png, test } from "./editor";

async function openTheme(editor: Editor, files: Record<string, string | Buffer>) {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(editor.folder, name)), { recursive: true });
    writeFileSync(join(editor.folder, name), content);
  }
  const { page } = editor;
  await editor.chooseFolder();
  await page.getByLabel("Folder path").fill(editor.folder);
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await page.getByRole("button", { name: "Open this theme" }).click();
  await expect(page.locator(".folder-status")).toContainText("Saved");
  await editor.showView("system");
  await editor.openMenu();
  await page.getByRole("button", { name: "Images of the theme" }).click();
  return page.getByRole("dialog");
}
const file = (name: string, buffer: Buffer) => ({ name, mimeType: "image/png", buffer });
const THEME = (path: string) =>
  `<theme><view name="system"><image name="art"><pos>0 0</pos><size>1 1</size><path>${path}</path></image></view></theme>`;
const wide = png(RED, RED, RED, RED);

test("shows the systems without an image, the small images and the wrong names", async ({ editor }) => {
  const dialog = await openTheme(editor, {
    "theme.xml": THEME("./art/${system.theme}.png"),
    ...Object.fromEntries(["snes", "gb", "nes"].map((name) => [`art/${name}.png`, png(...Array(40).fill(RED))])),
    "art/mega-drive.png": wide,
    "logos/snes.svg": "<svg/>",
    "logos/gb.svg": "<svg/>",
  });
  await expect(dialog.getByRole("heading", { name: "3 systems have it" })).toBeVisible();
  await expect(dialog.locator(".inspector-notice")).toContainText("mega-drive.png must be megadrive.png");
  await expect(dialog.getByLabel("Add the image of nes", { exact: true })).toHaveCount(0);
  await expect(dialog.locator(".images-add")).toHaveCount(16);
  await dialog.getByRole("button", { name: /^Show \d+ more$/ }).click();
  await expect(dialog.getByLabel("Add the image of psx", { exact: true })).toBeAttached();
  await dialog.getByRole("button", { name: /^logos/ }).click();
  await expect(dialog.getByRole("heading", { name: "2 systems have it" })).toBeVisible();
  await dialog.getByRole("button", { name: "Size" }).click();
  await expect(dialog.getByText("No image is smaller than the others of its set.")).toBeVisible();
});

test("the sample games show their art, and none of it goes into the theme", async ({ editor }) => {
  const { page } = editor;
  const art: string[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/sample/") && response.ok()) art.push(response.url().split("/sample/")[1]);
  });
  const view = '<grid name="g"><pos>0 0</pos><size>1 1</size><itemSize>0.15 0.2</itemSize><imageType>cover</imageType></grid>' +
    '<image name="i"><pos>0.5 0.5</pos><size>0.2 0.2</size><imageType>titlescreen, image</imageType></image>' +
    '<badges name="b"><pos>0 0.5</pos><slots>controller</slots></badges>';
  await openTheme(editor, { "theme.xml": `<theme><view name="gamelist">${view}</view></theme>` });
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await editor.showView("gamelist");
  await expect.poll(() => [...art].sort()).toEqual(
    ["controller.webp", "cover-0.webp", "cover-1.webp", "cover-2.webp", "cover-3.webp", "miximage-0.webp"]);
  expect(readdirSync(editor.folder)).toEqual(["theme.xml"]);
});

test("adds images with the names of the systems, asks before it replaces, and shows them at once", async ({ editor }) => {
  const { page } = editor;
  const dialog = await openTheme(editor, {
    "theme.xml": THEME("./art/${system.theme}.png"),
    "art/megadrive.png": png(RED),
    "art/gb.png": png(RED),
  });
  await editor.expectPixel(0.5, 0.5, RED);
  await dialog.getByLabel("Add images", { exact: true }).setInputFiles([
    file("Mega Drive.png", png(BLUE)),
    file("Sega Mark III.png", png(BLUE)),
    file("IMG_1.png", png(BLUE)),
    { ...file("nes.jpg", png(BLUE)), mimeType: "image/jpeg" },
  ]);
  await expect(dialog.getByLabel("System of Mega Drive.png")).toHaveValue("megadrive");
  await expect(dialog.getByLabel("System of Sega Mark III.png")).toHaveValue("mark3");
  await expect(dialog.getByText("ES-DE looks for .png files here")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Copy 1 image" })).toBeEnabled();
  await dialog.getByLabel("Replace the image that exists").check();
  await dialog.getByLabel("System of IMG_1.png").selectOption("mark3");
  await expect(dialog.getByText("Another image has this system")).toHaveCount(2);
  await dialog.getByLabel("System of IMG_1.png").selectOption("psx");
  await dialog.getByRole("button", { name: "Copy 3 images" }).click();

  await expect(dialog.getByRole("status")).toHaveText("3 images are in the theme now.");
  await expect(dialog.getByRole("heading", { name: "4 systems have it" })).toBeVisible();
  expect(readdirSync(join(editor.folder, "art")).sort()).toEqual(["gb.png", "mark3.png", "megadrive.png", "psx.png"]);
  expect(readFileSync(join(editor.folder, "art/megadrive.png"))).toEqual(png(BLUE));
  const [backup] = readdirSync(join(editor.folder, ".esth-backup/art"));
  expect(readFileSync(join(editor.folder, ".esth-backup/art", backup))).toEqual(png(RED));
  await dialog.getByRole("button", { name: "Close" }).click();
  await editor.expectPixel(0.5, 0.5, BLUE);
  await expect(page.locator(".save-state")).toHaveText("Saved");
});

test("a theme without images gets its first ones; Cancel copies nothing", async ({ editor }) => {
  const dialog = await openTheme(editor, { "theme.xml": THEME("") });
  await expect(dialog.getByText("This theme has no images with the name of a system")).toBeVisible();
  await dialog.getByLabel("Add images", { exact: true }).setInputFiles([file("gb.png", png(BLUE)), file("snes.png", png(BLUE))]);
  await dialog.getByLabel("Copy to").selectOption("images/logos/${system.theme}.png");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(existsSync(join(editor.folder, "images"))).toBe(false);
  await dialog.getByLabel("Add images", { exact: true }).setInputFiles([file("gb.png", png(BLUE)), file("snes.png", png(BLUE))]);
  await dialog.getByLabel("Copy to").selectOption("images/logos/${system.theme}.png");
  await dialog.getByRole("button", { name: "Copy 2 images" }).click();
  await expect(dialog.getByRole("heading", { name: "2 systems have it" })).toBeVisible();
  await dialog.getByLabel("Add the image of 3do", { exact: true }).setInputFiles(file("whatever.png", png(BLUE)));
  await expect(dialog.getByLabel("System of whatever.png")).toHaveValue("3do");
  await dialog.getByRole("button", { name: "Copy 1 image" }).click();
  await expect(dialog.getByRole("status")).toHaveText("1 image is in the theme now.");
  expect(existsSync(join(editor.folder, "images/logos/3do.png"))).toBe(true);
});
