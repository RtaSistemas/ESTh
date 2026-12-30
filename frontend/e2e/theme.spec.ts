// The full theme: includes, variants, aspect ratio and fonts, with real files on
// the disk.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { BLUE, type Editor, expect, png, RED, test } from "./editor";

const image = (name: string, path: string, rest = "") => `<image name="${name}"><path>${path}</path>${rest}</image>`;
const gamelist = (content: string) => `<view name="gamelist">${content}</view>`;

const THEME = `<theme>
  <include>./parts/more.xml</include>
  ${gamelist(image("mine", "./red.png", "<pos>0.1 0.1</pos><size>0.2 0.2</size>"))}
  <variant name="right">${gamelist('<image name="theirs"><pos>0.7 0.7</pos></image>')}</variant>
</theme>`;
const FILES = {
  "theme.xml": THEME,
  "capabilities.xml":
    '<themeCapabilities><variant name="left"><label>Left</label></variant><variant name="right"><label>Right</label></variant>' +
    "<aspectRatio>16:9</aspectRatio><aspectRatio>4:3</aspectRatio></themeCapabilities>",
  "parts/more.xml": `<theme>${gamelist(image("theirs", "./../blue.png", "<pos>0.5 0.5</pos><size>0.2 0.2</size>"))}</theme>`,
  "red.png": png(RED),
  "blue.png": png(BLUE),
};

async function open(editor: Editor, files: Record<string, string | Buffer> = FILES) {
  const folder = join(editor.folder, "theme");
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), content);
  }
  const { page } = editor;
  await page.getByRole("button", { name: "Open theme folder" }).click();
  await page.getByLabel("Folder path").fill(folder);
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await page.getByRole("button", { name: "Open this theme" }).click();
  await expect(page.locator(".folder-status")).toContainText("theme");
  return folder;
}
const BLACK = [0, 0, 0, 255] as [number, number, number, number];

test("shows what comes from an include, and the chosen variant", async ({ editor }) => {
  await open(editor);
  await editor.expectPixel(0.2, 0.2, RED);
  await editor.expectPixel(0.6, 0.6, BLUE);
  await editor.expectPixel(0.8, 0.8, BLACK);

  await editor.page.getByLabel("Variant").selectOption("right");
  await editor.expectPixel(0.8, 0.8, BLUE);
  await editor.expectPixel(0.6, 0.6, BLACK);

  await editor.page.getByLabel("Screen").selectOption("4:3");
  await expect
    .poll(async () => {
      const box = (await editor.canvas.boundingBox())!;
      return box.width / box.height;
    })
    .toBeCloseTo(4 / 3, 1);

  // The choice stays after a reload.
  await editor.page.reload();
  await expect(editor.page.getByLabel("Variant")).toHaveValue("right");

  await editor.page.getByLabel("Show").selectOption("file");
  await editor.expectPixel(0.2, 0.2, RED);
  await expect.poll(async () => (await editor.pixel(0.8, 0.85))[2]).not.toBe(255);
});

test("each edit is written in the file that the value came from", async ({ editor }) => {
  const folder = await open(editor);
  const { page } = editor;
  const read = (name: string) => readFileSync(join(folder, name), "utf8");
  const save = async () => {
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".folder-status")).toContainText("Saved");
  };
  await editor.expectPixel(0.6, 0.6, BLUE);

  // Do include.
  await editor.drag([0.6, 0.6], [0.6, 0.2]);
  await editor.expectPixel(0.6, 0.2, BLUE);
  await expect(page.locator(".prop-origin").first()).toHaveText("parts/more.xml");
  await expect(page.locator(".folder-status")).not.toContainText("Saved");
  await save();
  const moved = FILES["parts/more.xml"].replace("<pos>0.5 0.5</pos>", "<pos>0.50000 0.10000</pos>");
  expect(read("parts/more.xml")).toBe(moved);
  expect(read("theme.xml")).toBe(THEME);

  // From the variant, in theme.xml, and from a direct <view>.
  await page.getByLabel("Variant").selectOption("right");
  await editor.expectPixel(0.8, 0.8, BLUE);
  await editor.drag([0.8, 0.8], [0.8, 0.5]);
  await editor.expectPixel(0.8, 0.5, BLUE);
  await expect(page.locator(".prop-field .prop-origin")).toHaveText('theme.xml › variant "right"');
  await expect(page.locator(".prop-field:disabled")).toHaveCount(0);
  await editor.drag([0.2, 0.2], [0.2, 0.7]);
  await editor.expectPixel(0.2, 0.7, RED);
  await save();
  expect(read("theme.xml")).toBe(
    THEME.replace("<pos>0.1 0.1</pos>", "<pos>0.10000 0.60000</pos>").replace(
      "<pos>0.7 0.7</pos>",
      "<pos>0.70000 0.40000</pos>"
    )
  );
  expect(read("parts/more.xml")).toBe(moved);

  // An undo of all and a save give the author's files back.
  const undo = page.getByRole("button", { name: "Undo" });
  for (let step = 0; step < 3; step++) await undo.click();
  await editor.expectPixel(0.8, 0.8, BLUE);
  await save();
  expect(read("theme.xml")).toBe(THEME);
  expect(read("parts/more.xml")).toBe(FILES["parts/more.xml"]);
  expect(editor.dialogs).toEqual([]);
});

test("an include changed by another program is replaced only after a confirmation", async ({ editor }) => {
  const folder = await open(editor);
  await editor.expectPixel(0.6, 0.6, BLUE);
  await editor.drag([0.6, 0.6], [0.6, 0.2]);
  await editor.expectPixel(0.6, 0.2, BLUE);
  // A reload of the page does not lose the edit.
  await editor.page.reload();
  await editor.expectPixel(0.6, 0.2, BLUE);

  const other = FILES["parts/more.xml"].replace("0.5 0.5", "0.4 0.4");
  writeFileSync(join(folder, "parts/more.xml"), other);
  await editor.page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor.page.locator(".folder-status")).toContainText("Saved");
  expect(editor.dialogs.join()).toContain("more.xml");
  expect(readFileSync(join(folder, "parts/more.xml"), "utf8")).toContain("0.50000 0.10000");
  const [backup] = readdirSync(join(folder, ".esth-backup/parts"));
  expect(readFileSync(join(folder, ".esth-backup/parts", backup), "utf8")).toBe(other);
});

test("an element only for the menu does not appear on the screen", async ({ editor }) => {
  const clock = (name: string, y: number, scope: string) =>
    `<clock name="${name}"><pos>0 ${y}</pos><size>0.2 0.2</size><backgroundColor>FF0000</backgroundColor>${scope}</clock>`;
  await open(editor, {
    "theme.xml": `<theme>${gamelist(
      clock("a", 0, "") + clock("b", 0.4, "<scope>menu</scope>") + clock("c", 0.7, "<scope>none</scope>")
    )}</theme>`,
  });
  await editor.expectPixel(0.19, 0.02, RED);
  await editor.expectPixel(0.19, 0.42, BLACK);
  await editor.expectPixel(0.19, 0.72, BLACK);
});

test("a new element goes into the full theme and can be removed", async ({ editor }) => {
  const folder = await open(editor);
  await editor.expectPixel(0.6, 0.6, BLUE);

  await editor.addElement("image");
  await expect(editor.page.locator(".inspector-name")).toHaveText("image1");
  await editor.property("path").fill("./blue.png");
  await editor.property("size").first().fill("0.2");
  await editor.expectPixel(0.36, 0.45, BLUE);

  await editor.page.getByRole("button", { name: "Remove selected" }).click();
  await editor.expectPixel(0.36, 0.45, BLACK);
  await editor.page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor.page.locator(".folder-status")).toContainText("Saved");
  expect(readFileSync(join(folder, "theme.xml"), "utf8")).toBe(THEME);
});

test("uses the font of the theme", async ({ editor }) => {
  const fonts = join("node_modules", "playwright-core", "lib", "vite", "traceViewer");
  const font = readdirSync(fonts).find((name) => name.endsWith(".ttf"))!;
  await open(editor, {
    "theme.xml": `<theme>${gamelist(
      '<text name="t"><text>A</text><fontPath>./letters.ttf</fontPath><pos>0.1 0.1</pos></text>'
    )}</theme>`,
    "letters.ttf": readFileSync(join(fonts, font)),
  });
  await expect
    .poll(() =>
      // Inter belongs to the interface of the editor.
      editor.page.evaluate(
        () => [...document.fonts].filter((face) => face.status === "loaded" && !face.family.includes("Inter")).length
      )
    )
    .toBe(1);
});

test("a value that ES-DE does not accept is explained, and the preview comes back after the correction", async ({ editor }) => {
  await open(editor);
  await editor.expectPixel(0.2, 0.2, RED);
  await editor.click(0.2, 0.2);
  await editor.property("opacity").fill("5");
  await expect(editor.page.locator(".preview-error")).toContainText("opacity");
  await editor.property("opacity").fill("1");
  await expect(editor.page.locator(".preview-error")).toHaveCount(0);
});

test.describe("variables", () => {
  const box = (name: string, x: number, color: string) =>
    `<clock name="${name}"><pos>${x} 0</pos><size>0.2 0.2</size><backgroundColor>${color}</backgroundColor></clock>`;
  const VARIABLES = {
    "theme.xml": `<theme><include>./colors.xml</include>${gamelist(
      box("a", 0, "${title}") + box("b", 0.3, "${title}") + box("c", 0.6, "${main}")
    )}</theme>`,
    "capabilities.xml": '<themeCapabilities><colorScheme name="dark"/><colorScheme name="light"/></themeCapabilities>',
    "colors.xml":
      '<theme><colorScheme name="dark"><variables><main>FF0000</main><title>${main}</title></variables></colorScheme>' +
      '<colorScheme name="light"><variables><main>0000FF</main><title>${main}</title></variables></colorScheme></theme>',
  };
  const GREEN = [0, 255, 0, 255] as typeof RED;

  const pick = (editor: Editor) => editor.property("backgroundColor").fill("#00ff00");
  const save = async ({ page }: Editor) => {
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".folder-status")).toContainText("Saved");
  };

  test("the edit asks where to change: only here, in the variable, or in the variable of the variable", async ({ editor }) => {
    const folder = await open(editor, VARIABLES);
    const read = (name: "theme.xml" | "colors.xml") => readFileSync(join(folder, name), "utf8");
    const { page } = editor;
    const expectColors = async (...colors: Array<typeof RED>) => {
      for (const [index, color] of colors.entries()) await editor.expectPixel(0.19 + 0.3 * index, 0.02, color);
    };
    const undo = page.getByRole("button", { name: "Undo" });
    await expectColors(RED, RED, RED);
    await editor.click(0.1, 0.1);
    await expect(page.locator(".prop-variable")).toContainText("Variable title");

    await pick(editor);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expectColors(RED, RED, RED);

    await pick(editor);
    await page.getByRole("button", { name: "Change only here" }).click();
    await expectColors(GREEN, RED, RED);
    await undo.click();
    await expectColors(RED, RED, RED);

    await pick(editor);
    await page.getByRole("button", { name: "Change title" }).click();
    await expectColors(GREEN, GREEN, RED);
    await undo.click();
    await expectColors(RED, RED, RED);

    // The choice stays, until the user requests the question again.
    await expect(page.locator(".prop-variable")).toContainText("The changes go to title");
    await page.getByRole("button", { name: "Ask again" }).click();
    await pick(editor);
    await page.getByRole("button", { name: "Change main" }).click();
    await expectColors(GREEN, GREEN, GREEN);
    await save(editor);
    expect(read("theme.xml")).toBe(VARIABLES["theme.xml"]);
    expect(read("colors.xml")).toBe(VARIABLES["colors.xml"].replace("<main>FF0000<", "<main>00FF00<"));

    // The other scheme did not change.
    await page.getByLabel("Colors", { exact: true }).selectOption("light");
    await expectColors(BLUE, BLUE, BLUE);
    expect(editor.dialogs).toEqual([]);
  });

  test("a color becomes a variable with one value for each scheme", async ({ editor }) => {
    const theme = `<theme><include>./colors.xml</include>${gamelist(box("a", 0, "FF0000") + box("b", 0.3, "FF0000"))}</theme>`;
    const folder = await open(editor, { ...VARIABLES, "theme.xml": theme });
    const { page } = editor;
    const dialog = page.getByRole("dialog");
    const link = () => page.getByRole("button", { name: "Use a variable in backgroundColor", exact: true });
    await editor.expectPixel(0.19, 0.02, RED);
    await editor.click(0.1, 0.1);
    await link().click();
    await dialog.getByRole("button", { name: "New", exact: true }).click();
    await expect(dialog.getByRole("textbox", { name: "Value" })).toHaveValue(/^FF0000/);
    await dialog.getByRole("textbox", { name: "Name" }).fill("main");
    await dialog.getByRole("radio", { name: "One value for each color scheme" }).check();
    await dialog.getByRole("button", { name: "Create and use" }).click();
    await expect(dialog.getByRole("alert")).toContainText("already has a variable");
    await dialog.getByRole("textbox", { name: "Name" }).fill("accent");
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".prop-variable")).toContainText("Variable accent");

    // Another element uses the same variable, and the tab changes it only in the light scheme.
    await editor.click(0.4, 0.1);
    await link().click();
    await dialog.getByRole("radio", { name: "accent" }).check();
    await dialog.getByRole("button", { name: "Use", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByLabel("Colors", { exact: true }).selectOption("light");
    await page.getByRole("tab", { name: "Variables" }).click();
    await expect(page.getByRole("heading", { name: 'colors.xml › colorScheme "light"' })).toBeVisible();
    await page.getByLabel("accent", { exact: true }).fill("00FF00");
    for (const x of [0.19, 0.49]) await editor.expectPixel(x, 0.02, GREEN);
    await save(editor);
    const colors = readFileSync(join(folder, "colors.xml"), "utf8");
    expect(colors).toMatch(/<accent>FF0000(FF)?<.*<accent>00FF00</s);
    expect(readFileSync(join(folder, "theme.xml"), "utf8")).toBe(
      theme.replace(/>FF0000</g, ">${accent}<")
    );

    await page.getByLabel("Colors", { exact: true }).selectOption("dark");
    for (const x of [0.19, 0.49]) await editor.expectPixel(x, 0.02, RED);
    for (let step = 0; step < 3; step++) await editor.undo.click();
    await save(editor);
    expect(readFileSync(join(folder, "theme.xml"), "utf8")).toBe(theme);
    expect(readFileSync(join(folder, "colors.xml"), "utf8")).toBe(VARIABLES["colors.xml"]);
    expect(editor.dialogs).toEqual([]);
  });

  test("the Variables tab creates a theme variable", async ({ editor }) => {
    const folder = await open(editor, VARIABLES);
    const { page } = editor;
    await page.getByRole("tab", { name: "Variables" }).click();
    await page.getByRole("button", { name: "New variable" }).click();
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("gap");
    await page.getByRole("textbox", { name: "Value" }).fill("0.05");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByLabel("gap", { exact: true })).toHaveValue("0.05");
    await save(editor);
    expect(readFileSync(join(folder, "theme.xml"), "utf8")).toContain("<gap>0.05</gap>");
  });

  test("the Variables tab changes the chosen color scheme", async ({ editor }) => {
    const folder = await open(editor, VARIABLES);
    const { page } = editor;
    await editor.expectPixel(0.19, 0.02, RED);
    await page.getByLabel("Colors", { exact: true }).selectOption("light");
    await editor.expectPixel(0.19, 0.02, BLUE);

    await page.getByRole("tab", { name: "Variables" }).click();
    await expect(page.getByRole("heading", { name: 'colors.xml › colorScheme "light"' })).toBeVisible();
    await expect(page.locator(".variable-uses")).toHaveText(["3×", "2×"]);
    await expect(page.getByLabel("Color of title")).toBeDisabled();
    await page.getByLabel("Search variables").fill("mai");
    await page.getByLabel("main", { exact: true }).fill("00FF00");
    await editor.expectPixel(0.19, 0.02, GREEN);
    await editor.expectPixel(0.79, 0.02, GREEN);
    await save(editor);
    expect(readFileSync(join(folder, "colors.xml"), "utf8")).toBe(
      VARIABLES["colors.xml"].replace("<main>0000FF<", "<main>00FF00<")
    );

    await editor.click(0.1, 0.1);
    await expect(page.locator(".inspector-name")).toHaveText("a");
  });
});

test("creates an element in a variant, changes, saves and removes it", async ({ editor }) => {
  const VARIANT = `<variant name="left">${gamelist('<image name="v"><pos>0 0</pos></image>')}</variant>`;
  const files = { ...FILES, "theme.xml": THEME.replace("</theme>", `${VARIANT}</theme>`) };
  const folder = await open(editor, files);
  const { page } = editor;
  const read = () => readFileSync(join(folder, "theme.xml"), "utf8");
  const save = async () => {
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".save-state")).toHaveText("Saved");
  };

  await page.getByRole("button", { name: "Add element" }).click();
  await expect(page.getByRole("radio", { name: "Main part of the theme" })).toBeChecked();
  await page.getByRole("radio", { name: 'variant "left"' }).check();
  await page.getByRole("dialog").getByRole("button", { name: "image", exact: true }).click();
  await expect(page.locator(".inspector-name")).toHaveText("image1");
  await expect(page.locator(".inspector-header .prop-origin")).toHaveText('theme.xml › variant "left"');
  await editor.property("path").fill("./blue.png");
  await editor.expectPixel(0.5, 0.45, BLUE);
  // Before the save, it already moves like the others.
  await editor.drag([0.5, 0.45], [0.5, 0.85]);
  await editor.expectPixel(0.5, 0.45, BLACK);
  await save();
  expect(read()).toMatch(/<variant name="left">.*<image name="image1">.*<\/variant>/s);
  expect(read()).toContain("<pos>0.35000 0.80000</pos>");

  // After the save, and with another one in the same variant, it leaves with the Delete key.
  await editor.row("image1").click();
  await page.keyboard.press("Delete");
  await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(editor.row("image1")).toHaveCount(0);
  await editor.undo.click();
  await expect(editor.row("image1")).toHaveCount(1);
  // Drag, choose the image and create.
  for (let step = 0; step < 3; step++) await editor.undo.click();
  await expect(editor.row("image1")).toHaveCount(0);
  await save();
  expect(read()).toBe(files["theme.xml"]);
  expect(editor.dialogs).toEqual([]);
});

test("the removal tells the places and what else leaves", async ({ editor }) => {
  const image = (name: string) => `<image name="${name}"><path>./blue.png</path><pos>0.1 0.1</pos><size>0.1 0.1</size></image>`;
  const files = {
    ...FILES,
    "theme.xml": `<theme><include>./parts/more.xml</include>${gamelist(image("a"))}</theme>`,
    "parts/more.xml": `<theme>${gamelist(image("a, b"))}${gamelist(image("c"))}</theme>`,
  };
  const folder = await open(editor, files);
  const { page } = editor;
  const dialog = page.getByRole("dialog");
  await editor.row("a").click();
  await page.getByRole("button", { name: "Remove selected" }).click();
  await expect(dialog.getByRole("alert")).toContainText("also leave: b.");
  // Only from theme.xml: the other two stay.
  await dialog.getByRole("checkbox", { name: "parts/more.xml" }).uncheck();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(editor.row("a")).toContainText("parts/more.xml");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".save-state")).toHaveText("Saved");

  expect(readFileSync(join(folder, "theme.xml"), "utf8")).not.toContain("<image");
  expect(readFileSync(join(folder, "parts/more.xml"), "utf8")).toBe(files["parts/more.xml"]);
});

test("changes the name in the whole theme, also in the variant that is not on the screen", async ({ editor }) => {
  const folder = await open(editor);
  const { page } = editor;
  const dialog = page.getByRole("dialog");
  const read = (name: string) => readFileSync(join(folder, name), "utf8");
  const save = async () => {
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".save-state")).toHaveText("Saved");
  };
  await editor.row("theirs").click();
  await page.getByRole("button", { name: "Rename" }).click();
  await dialog.getByLabel("New name").fill("mine");
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(dialog.getByRole("alert")).toContainText("already has a <image>");
  await dialog.getByLabel("New name").fill("photo");
  await page.keyboard.press("Enter");
  await expect(page.locator(".inspector-name")).toHaveText("photo");
  await save();
  expect(read("theme.xml")).toBe(THEME.replace("theirs", "photo"));
  expect(read("parts/more.xml")).toBe(FILES["parts/more.xml"].replace("theirs", "photo"));

  await editor.undo.click();
  await save();
  expect(read("theme.xml")).toBe(THEME);
  expect(read("parts/more.xml")).toBe(FILES["parts/more.xml"]);
});

test("moves to theme.xml and copies to another variant", async ({ editor }) => {
  const folder = await open(editor);
  const { page } = editor;
  const dialog = page.getByRole("dialog");
  await editor.row("theirs").click();
  await page.getByRole("button", { name: "Move or copy" }).click();
  await expect(dialog.getByRole("button", { name: "Move", exact: true })).toBeDisabled();
  await dialog.getByRole("radio", { name: "Main part of the theme" }).check();
  await dialog.getByRole("button", { name: "Move", exact: true }).click();
  await expect(editor.row("theirs")).toContainText("theme.xml");
  await editor.expectPixel(0.6, 0.6, BLUE); // the path of the image was corrected
  // It can still be edited before the save.
  await editor.drag([0.6, 0.6], [0.6, 0.2]);
  await editor.expectPixel(0.6, 0.2, BLUE);

  await page.getByRole("button", { name: "Move or copy" }).click();
  await dialog.getByRole("radio", { name: 'variant "right"' }).check();
  await expect(dialog.locator(".dialog-warning")).toContainText("does not apply to the chosen options");
  await dialog.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(editor.row("theirs2")).toHaveCount(0);
  await page.getByLabel("Variant").selectOption("right");
  await expect(editor.row("theirs2")).toContainText('variant "right"');

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  expect(readFileSync(join(folder, "parts/more.xml"), "utf8")).not.toContain("<image");
  const theme = readFileSync(join(folder, "theme.xml"), "utf8");
  expect(theme).toContain("<path>./blue.png</path>");
  expect(theme).toMatch(/<variant name="right">.*<image name="theirs2">.*<\/variant>/s);
  expect(editor.dialogs).toEqual([]);
});

for (const [moment, waits] of [["while the user types", false], ["after the user chooses the folder", true]] as const) {
  test(`the first list of folders, if it arrives ${moment}, does not replace the path`, async ({ editor }) => {
    const { page } = editor;
    const folder = join(editor.folder, "theme");
    mkdirSync(folder);
    writeFileSync(join(folder, "theme.xml"), "<theme/>");
    let release = () => {};
    const late = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/folders$/, async (route) => {
      await late;
      await route.continue();
    });
    const first = page.waitForResponse(/\/folders$/);
    const path = page.getByLabel("Folder path");
    const go = page.getByRole("button", { name: "Go", exact: true });
    await page.getByRole("button", { name: "Open theme folder" }).click();
    await path.fill(folder);
    if (waits) {
      await go.click();
      await expect(page.getByRole("button", { name: "Open this theme" })).toBeEnabled();
    }
    release();
    await (await first).finished();
    await page.waitForTimeout(100); // the page already has the response; it only has to use it
    await expect(path).toHaveValue(folder);
    if (!waits) await go.click();
    await page.getByRole("button", { name: "Open this theme" }).click();
    await expect(page.locator(".folder-status")).toContainText("theme");
  });
}

test("creates a variant as a copy, changes only it, saves and undoes", async ({ editor }) => {
  const folder = await open(editor);
  const { page } = editor;
  const dialog = page.getByRole("dialog");
  const read = (name: string) => readFileSync(join(folder, name), "utf8");
  const save = async () => {
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".save-state")).toHaveText("Saved");
  };
  const start = async () => {
    await page.getByText("File", { exact: true }).click();
    await page.getByRole("button", { name: "Create variant or file" }).click();
  };
  // An edit that is not saved yet also goes to the copy.
  await page.getByLabel("Variant").selectOption("right");
  await editor.expectPixel(0.8, 0.8, BLUE);
  await editor.drag([0.8, 0.8], [0.8, 0.5]);
  await editor.expectPixel(0.8, 0.45, BLUE);

  await start();
  await dialog.getByLabel("Name").fill("left");
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText('already has "left"');
  await dialog.getByLabel("Name").fill("mine");
  await dialog.getByLabel("Label").fill("My list");
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Variant")).toHaveValue("mine");
  await editor.expectPixel(0.8, 0.45, BLUE);
  await editor.drag([0.8, 0.5], [0.8, 0.2]);
  await editor.expectPixel(0.8, 0.2, BLUE);
  await page.getByLabel("Variant").selectOption("right");
  await editor.expectPixel(0.8, 0.45, BLUE);
  await editor.expectPixel(0.8, 0.2, BLACK);

  await save();
  expect(read("capabilities.xml")).toMatch(/<variant name="mine">\s*<label>My list<\/label>/);
  expect(read("theme.xml")).toMatch(/<variant name="right">.*<variant name="mine">/s);
  for (let step = 0; step < 3; step++) await editor.undo.click();
  await save();
  for (const name of ["theme.xml", "capabilities.xml", "parts/more.xml"] as const) expect(read(name)).toBe(FILES[name]);
  expect(editor.dialogs).toEqual([]);
});

test("creates a file, and an element in it", async ({ editor }) => {
  const folder = await open(editor);
  const { page } = editor;
  const dialog = page.getByRole("dialog");
  await page.getByText("File", { exact: true }).click();
  await page.getByRole("button", { name: "Create variant or file" }).click();
  await dialog.getByRole("button", { name: "File", exact: true }).click();
  await dialog.getByLabel("Path").fill("../x.xml");
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("from the theme folder");
  await dialog.getByLabel("Path").fill("new/clock.xml");
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);

  await page.getByRole("button", { name: "Add element" }).click();
  await dialog.getByRole("radio", { name: "new/clock.xml" }).check();
  await dialog.getByRole("button", { name: "clock", exact: true }).click();
  await expect(editor.row("clock1")).toContainText("new/clock.xml");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  expect(readFileSync(join(folder, "new/clock.xml"), "utf8")).toContain('<clock name="clock1">');
  expect(readFileSync(join(folder, "theme.xml"), "utf8")).toContain("<include>./new/clock.xml</include>");
  expect(editor.dialogs).toEqual([]);
});

test("makes and changes transitions, saves and undoes", async ({ editor }) => {
  const folder = await open(editor);
  const { page } = editor;
  const dialog = page.getByRole("dialog");
  const profiles = dialog.getByRole("group", { name: "Profiles" });
  const read = () => readFileSync(join(folder, "capabilities.xml"), "utf8");
  const start = async () => {
    await page.getByText("File", { exact: true }).click();
    await page.getByRole("button", { name: "Transitions", exact: true }).click();
  };
  const apply = async () => {
    await dialog.getByRole("button", { name: "Apply" }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".save-state")).toHaveText("Saved");
  };
  await start();
  await expect(dialog).toContainText("This theme has no profile");
  await expect(dialog.getByRole("button", { name: "Apply" })).toBeDisabled();
  await dialog.getByRole("button", { name: "New profile" }).click();
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Write a label");
  await dialog.getByLabel("Label").fill("Soft");
  await dialog.getByRole("button", { name: "Fade" }).click();
  await dialog.getByRole("combobox", { name: "System to game list" }).selectOption("slide");
  await dialog.getByRole("combobox", { name: "Start to system" }).selectOption("");
  await dialog.getByRole("checkbox", { name: "Slide" }).uncheck();
  await apply();
  const saved = read();
  expect(saved).toMatch(/<transitions name="soft">\s*<label>Soft<\/label>\s*<selectable>true</);
  expect(saved).toMatch(/<systemToSystem>fade<.*<systemToGamelist>slide</s);
  expect(saved).not.toContain("startupToSystem");
  expect(saved).toMatch(/<suppressTransitionProfiles>\s*<entry>builtin-slide<\/entry>\s*<\/supp/);

  // A second one takes the place of the first; then the first one goes away.
  await start();
  await dialog.getByRole("button", { name: "New profile" }).click();
  await dialog.getByLabel("Label").fill("Quick");
  await expect(profiles.getByRole("button", { name: /Soft/ })).toContainText("ES-DE uses this one");
  await dialog.getByRole("button", { name: "Use this one" }).click();
  await expect(profiles.getByRole("button", { name: /Quick/ })).toContainText("ES-DE uses this one");
  await profiles.getByRole("button", { name: /Soft/ }).click();
  await dialog.getByRole("button", { name: "Remove profile" }).click();
  await apply();
  expect(read()).toContain('<transitions name="quick">');
  expect(read()).not.toContain('name="soft"');

  await editor.undo.click();
  await editor.undo.click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  expect(read()).toBe(FILES["capabilities.xml"]);
  expect(editor.dialogs).toEqual([]);
});
