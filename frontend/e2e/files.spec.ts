// The path of the user's file, from the import to the download.

import { readFileSync } from "node:fs";
import { expect, png, RED, test } from "./editor";

const THEME = `<?xml version="1.0"?>
<theme>
  <!-- comment of the author -->
  <include>./colors.xml</include>
  <view name="gamelist">
    <image name="a"><pos>0.3 0.3</pos><size>0.4 0.4</size><path>./red.png</path></image>
  </view>
</theme>
`;

test("without an edit, the exported file is the same as the imported one", async ({ editor }) => {
  await editor.importTheme(THEME);
  await expect(editor.page.locator(".warnings")).toContainText("<include>");
  expect(await editor.exportTheme()).toBe(THEME);
});

test("an invalid value shows the cause and downloads nothing", async ({ editor }) => {
  await editor.importTheme(THEME);
  await editor.addElement("image");
  await editor.moreProperties();
  await editor.property("cornerRadius").fill("9999");
  let downloads = 0;
  editor.page.on("download", () => downloads++);

  await editor.openMenu();
  await editor.page.getByRole("button", { name: "Export theme.xml" }).click();

  await expect.poll(() => editor.dialogs.join()).toContain("cornerRadius");
  expect(downloads).toBe(0);
});

test("with the backend stopped, shows the cause and downloads nothing", async ({ editor }) => {
  await editor.importTheme(THEME);
  await editor.page.route("**/theme/serialize", (route) => route.abort());
  let downloads = 0;
  editor.page.on("download", () => downloads++);

  await editor.openMenu();
  await editor.page.getByRole("button", { name: "Export theme.xml" }).click();

  await expect.poll(() => editor.dialogs.join()).toContain("The backend did not respond");
  expect(downloads).toBe(0);
});

test("a file that is not a theme does not replace the project", async ({ editor }) => {
  await editor.importTheme(THEME);
  await editor.importInvalidTheme("<themeCapabilities/>");
  await expect.poll(() => editor.dialogs.join()).toContain("The theme was not imported");
  expect(await editor.exportTheme()).toBe(THEME);
});

test("a reload of the page keeps the theme and the images", async ({ editor }) => {
  await editor.importTheme(THEME);
  await editor.importAssets({ "red.png": png(RED) });
  await editor.expectPixel(0.5, 0.5, RED);

  // No wait: the reload must not lose the last edit.
  await editor.page.reload();

  await editor.expectPixel(0.5, 0.5, RED);
  expect(await editor.exportTheme()).toBe(THEME);
});

test("a theme without a folder gets its images, colors and variables one by one", async ({ editor }) => {
  const capabilities = '<themeCapabilities><colorScheme name="dark"><label>Dark</label></colorScheme></themeCapabilities>';
  const colors = `<theme><colorScheme name="dark"><variables><gameNameColor>FFCC00FF</gameNameColor></variables></colorScheme></theme>`;

  await editor.importTheme(`<theme><view name="gamelist">
    <text name="gameName"><pos>0.27 0.32</pos><size>0.12 0.41</size><text>Super Mario World</text><fontSize>0.045</fontSize><color>\${gameNameColor}</color></text>
    <image name="frame1"><pos>0.5 0.5</pos><size>0.8 0.8</size><origin>0.5 0.5</origin><zIndex>10</zIndex><path>./core/frame.png</path></image>
  </view></theme>`);
  // The text is the only yellow thing on the screen.
  const yellow = () =>
    editor.canvas.evaluate((node) => {
      const canvas = node as HTMLCanvasElement;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === 255 && data[i + 1] === 204 && data[i + 2] === 0) count++;
      }
      return count;
    });

  await editor.importAssets({ "core/frame.png": png(RED) });
  await editor.expectPixel(0.8, 0.8, RED);
  expect(await yellow()).toBe(0);
  await editor.importCapabilities(capabilities);
  await editor.importVariables(colors);
  await expect.poll(yellow).toBeGreaterThan(50);

  await editor.addElement("rating");
  for (const [name, values] of [["pos", ["1152", "648"]], ["size", ["384", "64.8"]]] as const) {
    await editor.property(name).nth(0).fill(values[0]);
    await editor.property(name).nth(1).fill(values[1]);
  }

  expect(await editor.exportTheme()).toMatch(/<rating name="rating1">\s*<pos>0.60000 0.60000<\/pos>\s*<size>0.20000 0.06000<\/size>/);
});
