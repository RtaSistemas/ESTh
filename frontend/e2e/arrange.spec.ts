import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BLUE, expect, RED, test, type Editor } from "./editor";

const theme = (...elements: string[]) => `<theme><view name="gamelist">${elements.join("")}</view></theme>`;
const box = (name: string, color: string, values: string) =>
  `<text name="${name}"><text>&#160;</text><backgroundColor>${color}</backgroundColor>${values}</text>`;
const pos = (xml: string, name: string) => xml.split(`name="${name}"`)[1].match(/<pos>([^<]*)/)![1].split(" ").map(Number);

const button = (editor: Editor, name: string) => editor.page.getByRole("button", { name, exact: true });

test("one element goes to the sides of the screen", async ({ editor }) => {
  await editor.importTheme(theme(box("a", "FF0000", "<pos>0.4 0.4</pos><size>0.2 0.1</size>")));
  await editor.row("a").click();
  await button(editor, "Right").click();
  await button(editor, "Bottom").click();
  await editor.expectPixel(0.9, 0.95, RED);
  expect(pos(await editor.exportTheme(), "a")).toEqual([0.8, 0.9]);
});

test("three elements align at the bottom, get equal spaces, and each tool is one Undo", async ({ editor }) => {
  await editor.importTheme(
    theme(
      box("a", "FF0000", "<pos>0.1 0.1</pos><size>0.1 0.1</size>"),
      box("b", "FF0000", "<pos>0.25 0.3</pos><size>0.1 0.2</size><origin>0.5 0.5</origin>"),
      box("c", "FF0000", "<pos>0.7 0.5</pos><size>0.2 0.3</size>")
    )
  );
  const before = await editor.exportTheme();
  for (const name of ["a", "b", "c"]) await editor.row(name).click({ modifiers: name === "a" ? [] : ["Shift"] });
  await button(editor, "Bottom").click();
  let xml = await editor.exportTheme();
  expect([pos(xml, "a")[1], pos(xml, "b")[1], pos(xml, "c")[1]]).toEqual([0.7, 0.7, 0.5]);
  await button(editor, "Across").click();
  xml = await editor.exportTheme();
  // From 0.1 to 0.9 there is 0.4 of space: 0.2 at each side of b, which has its origin in the center.
  expect([pos(xml, "a")[0], pos(xml, "b")[0], pos(xml, "c")[0]]).toEqual([0.1, 0.45, 0.7]);
  await editor.undo.click();
  await editor.undo.click();
  expect(await editor.exportTheme()).toBe(before);
});

test("the origin changes and the element stays", async ({ editor }) => {
  await editor.importTheme(theme(box("a", "FF0000", "<pos>0.4 0.4</pos><size>0.2 0.2</size>")));
  await editor.row("a").click();
  await button(editor, "Origin at the bottom right").click();
  await editor.expectPixel(0.41, 0.41, RED);
  expect(pos(await editor.exportTheme(), "a")).toEqual([0.6, 0.6]);
  await editor.undo.click();
  expect(pos(await editor.exportTheme(), "a")).toEqual([0.4, 0.4]);
});

test("a new text shows, and its background with only a color", async ({ editor }) => {
  await editor.importTheme(theme(box("a", "FF0000", "<pos>0 0</pos><size>0.1 0.1</size>")));
  await editor.addElement("text");
  await expect(editor.property("text")).toHaveValue("New text");
  await editor.moreProperties();
  await editor.page.getByLabel("Color of backgroundColor").fill("#0000ff");
  await editor.expectPixel(0.64, 0.42, BLUE);
  await editor.page.getByLabel("Code of backgroundColor").fill("FF000000");
  await editor.expectEmpty(0.64, 0.42);
  await expect(editor.page.getByLabel("Opacity of backgroundColor")).toHaveValue("0");
  expect(await editor.exportTheme()).toContain("<color>FFFFFFFF</color>");
});

test("Ctrl+D duplicates, and Ctrl+C with Ctrl+V takes it to the other view", async ({ editor }) => {
  await editor.importTheme(theme(box("a", "FF0000", "<pos>0.5 0.5</pos><size>0.2 0.2</size>")));
  await editor.row("a").click();
  await editor.page.keyboard.press("Control+d");
  await expect(editor.page.locator(".inspector-name")).toHaveText("text1");
  expect(pos(await editor.exportTheme(), "text1")).toEqual([0.51042, 0.51852]);
  await editor.page.keyboard.press("Control+c");
  await editor.showView("system");
  await editor.page.keyboard.press("Control+v");
  await editor.expectPixel(0.6, 0.6, RED);
  const xml = await editor.exportTheme();
  expect(xml).toMatch(/<view name="system">.*name="text2"/s);
  expect(pos(xml, "text2")).toEqual([0.51042, 0.51852]);
});

test("a handle in the middle of a side changes one length, and Shift keeps the ratio", async ({ editor }) => {
  await editor.importTheme(theme(box("a", "FF0000", "<pos>0.2 0.2</pos><size>0.2 0.2</size>")));
  await editor.row("a").click();
  await editor.drag([0.4, 0.3], [0.6, 0.5]);
  await editor.expectPixel(0.59, 0.3, RED);
  expect(await editor.exportTheme()).toContain("<size>0.40000 0.20000</size>");
  await editor.page.keyboard.down("Shift");
  await editor.drag([0.6, 0.4], [0.8, 0.41]);
  await editor.page.keyboard.up("Shift");
  await editor.expectPixel(0.79, 0.49, RED);
  expect(await editor.exportTheme()).toContain("<size>0.60000 0.30000</size>");
});

test("Shift keeps a drag in one direction", async ({ editor }) => {
  await editor.importTheme(theme(box("a", "FF0000", "<pos>0.2 0.2</pos><size>0.2 0.2</size>")));
  await editor.page.keyboard.down("Shift");
  await editor.drag([0.3, 0.3], [0.6, 0.35]);
  await editor.page.keyboard.up("Shift");
  await editor.expectPixel(0.65, 0.21, RED);
  expect(pos(await editor.exportTheme(), "a")).toEqual([0.5, 0.2]);
});

test("One down goes behind the next element only", async ({ editor }) => {
  const full = "<pos>0 0</pos><size>1 1</size>";
  await editor.importTheme(
    theme(box("a", "00FF00", full), box("b", "0000FF", `${full}<zIndex>45</zIndex>`), box("c", "FF0000", `${full}<zIndex>50</zIndex>`))
  );
  await editor.row("c").click();
  await button(editor, "One down").click();
  await editor.expectPixel(0.5, 0.5, BLUE);
  await expect(editor.property("zIndex")).toHaveValue("44");
  await editor.page.keyboard.press("Control+]");
  await editor.expectPixel(0.5, 0.5, RED);
});

test.describe("in a full theme", () => {
  const ratio = (name: string, content: string) => `<aspectRatio name="${name}"><view name="gamelist">${content}</view></aspectRatio>`;
  const part = (name: string, values: string) => `<text name="${name}">${values}</text>`;
  const FILES = {
    "capabilities.xml":
      "<themeCapabilities><aspectRatio>16:9</aspectRatio><aspectRatio>4:3</aspectRatio></themeCapabilities>",
    "theme.xml":
      `<theme><variables><left>0.1 0.1</left><right>0.6 0.4</right><tone>FF0000</tone></variables><view name="gamelist">` +
      box("a", "${tone}", "<size>0.2 0.2</size>") +
      box("b", "0000FF", "<size>0.2 0.2</size>") +
      box("v", "00FF00", "<size>0.1 0.1</size><pos>${left}</pos>") +
      box("w", "00FF00", "<size>0.1 0.1</size><pos>${right}</pos>") +
      `</view>${ratio("16:9", part("a", "<pos>0.3 0.6</pos>") + part("b", "<pos>0.6 0.7</pos>"))}` +
      `${ratio("4:3", part("a", "<pos>0 0</pos>") + part("b", "<pos>0.1 0</pos>"))}</theme>`,
  };
  const read = (folder: string) => readFileSync(join(folder, "theme.xml"), "utf8");
  const save = async (editor: Editor) => {
    await button(editor, "Save").click();
    await expect(editor.page.locator(".save-state")).toHaveText("Saved");
  };

  test("an alignment changes only the screen format of the preview, and tells it", async ({ editor }) => {
    const folder = await editor.openFolder(FILES);
    await editor.row("a").click();
    await editor.row("b").click({ modifiers: ["Shift"] });
    await expect(editor.page.getByText("Only on the 16:9 screen")).toBeVisible();
    await button(editor, "Top").click();
    await save(editor);
    expect(read(folder)).toBe(FILES["theme.xml"].replace("<pos>0.6 0.7</pos>", "<pos>0.60000 0.60000</pos>"));
  });

  test("a copy goes to the place of the position, with its variables", async ({ editor }) => {
    const folder = await editor.openFolder(FILES);
    await editor.row("a").click();
    await editor.row("b").click({ modifiers: ["Shift"] });
    await button(editor, "Duplicate selected").click();
    await expect(editor.page.getByRole("status").filter({ hasText: "The copies are in" })).toContainText('aspectRatio "16:9"');
    await expect(editor.row("a2")).toHaveAttribute("aria-pressed", "true");
    await expect(editor.row("b2")).toHaveAttribute("aria-pressed", "true");
    await save(editor);
    const copy = read(folder).split('name="a2"')[1].split("</text>\n")[0];
    expect(copy).toContain("<backgroundColor>${tone}</backgroundColor>");
    await editor.undo.click();
    await expect(editor.row("a2")).toHaveCount(0);
    await expect(editor.row("b2")).toHaveCount(0);
  });

  test("two variables are one question", async ({ editor }) => {
    const folder = await editor.openFolder(FILES);
    await editor.row("v").click();
    await editor.row("w").click({ modifiers: ["Shift"] });
    await editor.page.getByRole("button", { name: "Screen", exact: true }).click();
    await button(editor, "Bottom").click();
    const dialog = editor.page.getByRole("dialog");
    await expect(dialog).toContainText("left, right");
    await dialog.getByRole("button", { name: /Change the variables/ }).click();
    await expect(dialog).toHaveCount(0);
    await save(editor);
    expect(read(folder)).toContain("<left>0.10000 0.90000</left><right>0.60000 0.90000</right>");
    expect(read(folder)).toContain("<pos>${left}</pos>");
  });
});

test("the origin of a shared definition changes only where the position is, and nothing moves", async ({ editor }) => {
  const view = (content: string) => `<view name="gamelist">${content}</view>`;
  const part = (name: string, x: string) => `<text name="${name}"><pos>${x} 0.4</pos></text>`;
  const files = {
    "capabilities.xml": "<themeCapabilities><aspectRatio>16:9</aspectRatio><aspectRatio>4:3</aspectRatio></themeCapabilities>",
    "theme.xml":
      `<theme>${view(box("a, b", "FF0000", "<size>0.2 0.2</size><origin>0 0</origin>"))}` +
      `<aspectRatio name="16:9">${view(part("a", "0.1") + part("b", "0.5"))}</aspectRatio>` +
      `<aspectRatio name="4:3">${view(part("a", "0.2") + part("b", "0.6"))}</aspectRatio></theme>`,
  };
  const folder = await editor.openFolder(files);
  await editor.row("a").click();
  await button(editor, "Origin at the center").click();
  await button(editor, "Save").click();
  await expect(editor.page.locator(".save-state")).toHaveText("Saved");
  await editor.expectPixel(0.11, 0.59, RED);
  await editor.expectPixel(0.51, 0.41, RED);
  const xml = readFileSync(join(folder, "theme.xml"), "utf8");
  expect(xml.match(/<origin>[^<]*/g)).toEqual(["<origin>0 0", "<origin>0.50000 0.50000"]);
  expect(xml.split('name="4:3"')[1]).toBe(files["theme.xml"].split('name="4:3"')[1]);
});

test("without screen formats, the elements that share the origin also stay", async ({ editor }) => {
  await editor.openFolder({
    "capabilities.xml": "<themeCapabilities/>",
    "theme.xml": theme(
      `<text name="a, b"><text>&#160;</text><backgroundColor>FF0000</backgroundColor><size>0.2 0.2</size><origin>0 0</origin></text>`,
      `<text name="a"><pos>0.1 0.4</pos><origin>0 0</origin></text><text name="b"><pos>0.5 0.4</pos></text>`
    ),
  });
  await editor.row("b").click();
  await button(editor, "Origin at the center").click();
  await editor.expectPixel(0.51, 0.41, RED);
  await editor.expectPixel(0.69, 0.59, RED);
  await editor.expectPixel(0.11, 0.41, RED);
});
