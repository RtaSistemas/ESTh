import { expect, test, type Editor } from "./editor";

const theme = (...elements: string[]) => `<theme><view name="gamelist">${elements.join("")}</view></theme>`;
const text = (name: string, values: string) => `<text name="${name}"><text>${name}</text>${values}</text>`;
const valuesOf = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}>([^<]*)`, "g"))].map((match) => match[1]);

async function select(editor: Editor, ...names: string[]) {
  for (const name of names) await editor.row(name).click({ modifiers: name === names[0] ? [] : ["Shift"] });
}

test("a change in the panel goes to all the selected elements, in one Undo step", async ({ editor }) => {
  await editor.importTheme(
    theme(
      text("a", "<pos>0.1 0.1</pos><size>0.2 0.1</size><fontSize>0.03</fontSize>"),
      text("b", "<pos>0.3 0.4</pos><size>0.2 0.1</size><fontSize>0.05</fontSize>")
    )
  );
  const before = await editor.exportTheme();
  await select(editor, "a", "b");
  await expect(editor.page.getByText("2 text. A change here applies to both of them.")).toBeVisible();
  await expect(editor.property("fontSize")).toHaveAttribute("placeholder", "Mixed");
  await expect(editor.property("size").first()).toHaveValue("384");

  await editor.property("fontSize").pressSequentially("43.2");
  await expect(editor.property("fontSize")).toHaveValue("43.2");
  expect(valuesOf(await editor.exportTheme(), "fontSize").map(Number)).toEqual([0.04, 0.04]);
  await editor.undo.click();
  expect(await editor.exportTheme()).toBe(before);

  // Only the axis that changed: x stays different in each one.
  await editor.property("pos").nth(1).fill("540");
  const pos = valuesOf(await editor.exportTheme(), "pos").map((pair) => pair.split(" ").map(Number));
  expect(pos).toEqual([[0.1, 0.5], [0.3, 0.5]]);
});

test("the origin of a group changes, and no element moves", async ({ editor }) => {
  await editor.importTheme(
    theme(text("a", "<pos>0.1 0.1</pos><size>0.2 0.1</size>"), text("b", "<pos>0.3 0.4</pos><size>0.4 0.2</size>"))
  );
  await select(editor, "a", "b");
  await editor.page.getByRole("button", { name: "Origin at the bottom right" }).click();
  const xml = await editor.exportTheme();
  expect(valuesOf(xml, "pos").map((pair) => pair.split(" ").map(Number))).toEqual([[0.3, 0.2], [0.7, 0.6]]);
  expect(valuesOf(xml, "origin").map((pair) => pair.split(" ").map(Number))).toEqual([[1, 1], [1, 1]]);
});

test("a variable of a group asks one time", async ({ editor }) => {
  const { page } = editor;
  await editor.openFolder({
    "theme.xml":
      "<theme><variables><big>0.05</big></variables>" +
      theme(
        text("a", "<pos>0.1 0.1</pos><fontSize>${big}</fontSize>"),
        text("b", "<pos>0.3 0.4</pos><fontSize>${big}</fontSize>")
      ).slice("<theme>".length),
  });
  await select(editor, "a", "b");
  await expect(page.locator(".prop-variable")).toContainText("Variable big");
  await editor.property("fontSize").fill("43.2");
  await editor.property("fontSize").press("Tab");
  await page.getByRole("button", { name: "Change big" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(editor.property("fontSize")).toHaveValue("43.2");
  await editor.undo.click();
  await expect(editor.property("fontSize")).toHaveValue("54");
});

test("the unit changes only the panel, and stays after a reload", async ({ editor }) => {
  const xml = theme(text("a", "<pos>0.1 0.1</pos><size>0.2 0.1</size>"));
  await editor.importTheme(xml);
  await editor.row("a").click();
  await expect(editor.property("pos").first()).toHaveValue("192");
  await editor.page.getByRole("button", { name: "%", exact: true }).click();
  await expect(editor.property("pos").first()).toHaveValue("10");
  expect(await editor.exportTheme()).toBe(xml);
  await editor.page.reload();
  await editor.row("a").click();
  await expect(editor.property("pos").first()).toHaveValue("10");
});

test("the explanation of a property; Esc closes it and keeps the selection", async ({ editor }) => {
  await editor.importTheme(theme(text("a", "<pos>0.1 0.1</pos><size>0.2 0.1</size>")));
  await editor.row("a").click();
  await editor.about("size");
  const card = editor.page.getByRole("group", { name: "Help for size" });
  await expect(card).toContainText("<size>0.2 0.1</size>");
  await editor.page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(editor.page.locator(".inspector-name")).toHaveText("a");
});
