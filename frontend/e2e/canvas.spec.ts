// The canvas as it is really drawn. The tests read the color of chosen points and do
// not compare the screen with a photo: the letters of the labels change from one
// computer to another, the position of an element must not.

import { BLUE, expect, png, RED, test, type Rgba } from "./editor";

const ASSETS = { "red.png": png(RED), "blue.png": png(BLUE) };

const image = (name: string, color: "red" | "blue", rest: string) =>
  `<image name="${name}"><path>./${color}.png</path>${rest}</image>`;
const theme = (...elements: string[]) =>
  `<theme><view name="gamelist">${elements.join("")}</view></theme>`;

test("draws the image at pos, with size and origin", async ({ editor }) => {
  await editor.importTheme(
    theme(image("a", "red", "<pos>0.5 0.6</pos><size>0.4 0.2</size><origin>0.5 1</origin>"))
  );
  await editor.importAssets(ASSETS);

  // origin 0.5 1: the base of the element is at y = 0.6 and the center at x = 0.5.
  for (const [x, y] of [[0.31, 0.42], [0.69, 0.42], [0.31, 0.58], [0.69, 0.58]]) {
    await editor.expectPixel(x, y, RED);
  }
  for (const [x, y] of [[0.29, 0.5], [0.71, 0.5], [0.5, 0.62]]) await editor.expectEmpty(x, y);
});

test("zIndex decides what is on top, not the order in the file", async ({ editor }) => {
  const box = "<pos>0.3 0.3</pos><size>0.4 0.4</size>";
  await editor.importTheme(
    theme(
      image("top", "blue", `${box}<zIndex>20</zIndex>`),
      image("bottom", "red", `${box}<zIndex>10.5</zIndex>`)
    )
  );
  await editor.importAssets(ASSETS);

  await editor.expectPixel(0.5, 0.5, BLUE);
});

test("a drag moves the element and writes the new pos", async ({ editor }) => {
  await editor.importTheme(
    theme(image("a", "red", "<pos>0.3 0.4</pos><size>0.2 0.2</size><origin>0.5 0.5</origin>"))
  );
  await editor.importAssets(ASSETS);
  await editor.expectPixel(0.3, 0.4, RED);

  await editor.drag([0.3, 0.4], [0.6, 0.6]);

  await editor.expectPixel(0.6, 0.6, RED);
  await editor.expectEmpty(0.3, 0.4);
  expect(await editor.exportTheme()).toContain("<pos>0.60000 0.60000</pos>");
});

test("a drag of a corner changes the size and keeps the opposite corner still", async ({ editor }) => {
  await editor.importTheme(theme(image("a", "red", "<pos>0.2 0.2</pos><size>0.2 0.2</size>")));
  await editor.importAssets(ASSETS);
  await editor.expectPixel(0.3, 0.3, RED);

  await editor.click(0.3, 0.3);
  await editor.drag([0.4, 0.4], [0.7, 0.8]);

  await editor.expectPixel(0.68, 0.78, RED);
  const xml = await editor.exportTheme();
  expect(xml).toContain("<pos>0.2 0.2</pos>"); // did not change: it stays as the author wrote it
  expect(xml).toContain("<size>0.50000 0.60000</size>");
});

test("a group moves together and goes back with one Undo", async ({ editor }) => {
  await editor.importTheme(
    theme(
      image("a", "red", "<pos>0.1 0.3</pos><size>0.1 0.1</size>"),
      image("b", "blue", "<pos>0.3 0.5</pos><size>0.1 0.1</size>")
    )
  );
  await editor.importAssets(ASSETS);
  await editor.expectPixel(0.15, 0.35, RED);
  await editor.click(0.15, 0.35);
  await editor.click(0.35, 0.55, ["Shift"]);

  await editor.drag([0.15, 0.35], [0.55, 0.45]);

  await editor.expectPixel(0.55, 0.45, RED);
  await editor.expectPixel(0.75, 0.65, BLUE);

  await editor.undo.click();
  await editor.expectPixel(0.15, 0.35, RED);
  await editor.expectPixel(0.35, 0.55, BLUE);
});

test("the grid draws the rows and columns that fit in the area", async ({ editor }) => {
  // Width 0.66 with items of 0.15 and a spacing of 0.05: 3 fit. Height 0.5 with
  // items of 0.2 and a spacing of 0.05: 2 fit.
  await editor.importTheme(
    theme(
      '<grid name="g"><pos>0.1 0.3</pos><size>0.66 0.5</size><itemSize>0.15 0.2</itemSize><imageType>cover</imageType>' +
        "<itemSpacing>0.05 0.05</itemSpacing><itemScale>1</itemScale></grid>"
    )
  );
  await expect.poll(async () => (await editor.pixel(0.275, 0.4))[3]).toBeGreaterThan(0);

  const area = await editor.pixel(0.275, 0.4); // space between columns 1 and 2
  const columns = [0.175, 0.375, 0.575];
  for (const y of [0.4, 0.65]) {
    for (const x of columns) expect(await editor.pixel(x, y), `item at ${x} ${y}`).not.toEqual(area);
    expect(await editor.pixel(0.73, y), "rest at the right").toEqual(area);
    expect(await editor.pixel(0.475, y), "space between columns").toEqual(area);
  }
  expect(await editor.pixel(0.175, 0.525), "space between rows").toEqual(area);
});

test("an element without pos appears with a dashed outline", async ({ editor }) => {
  // ES-DE has no default for the pos of an image.
  await editor.importTheme('<theme><view name="gamelist"><image name="a"/></view></theme>');
  // A horizontal line just above the base of the box (0.02 + 0.1): inside the
  // outline, the color alternates between the light dash and the gap.
  const lightness = () =>
    editor.canvas.evaluate((node) => {
      const canvas = node as HTMLCanvasElement;
      const y = Math.round(0.12 * canvas.height);
      const { data } = canvas
        .getContext("2d")!
        .getImageData(0.05 * canvas.width, y, 0.14 * canvas.width, 1);
      const reds = Array.from({ length: data.length / 4 }, (_, i) => data[i * 4]);
      return Math.max(...reds) - Math.min(...reds);
    });
  await expect.poll(lightness).toBeGreaterThan(30);
});

test("each element type of the schema appears and can be exported", async ({ editor, request }) => {
  const schema = await (await request.get("http://localhost:8000/schema")).json();
  const pixels = () => editor.canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL());

  await editor.importTheme("<theme/>");
  for (const view of ["system", "gamelist"] as const) {
    await editor.showView(view);
    for (const [type, element] of Object.entries<{ views: string[] }>(schema.elements)) {
      if (!element.views.includes(view)) continue;
      const before = await pixels();
      await editor.addElement(type);
      await expect(editor.page.locator(".inspector-name")).toHaveText(`${type}1`);
      await expect.poll(pixels, { message: `${type} in ${view}` }).not.toBe(before);
    }
  }

  const xml = await editor.exportTheme();
  for (const type of Object.keys(schema.elements)) expect(xml).toContain(`<${type} name="${type}1">`);
  expect(editor.dialogs).toEqual([]);
});

test("the color of a variable applies only to the preview", async ({ editor }) => {
  const xml =
    "<theme><variables><mark>00FF00FF</mark></variables>" +
    '<view name="gamelist"><text name="t"><pos>0.1 0.3</pos><size>0.8 0.4</size>' +
    "<text>MMMMM</text><fontSize>0.3</fontSize><color>${mark}</color></text></view></theme>";
  await editor.importTheme(xml);

  const green: Rgba = [0, 255, 0, 255];
  const found = () =>
    editor.canvas.evaluate((node, color) => {
      const canvas = node as HTMLCanvasElement;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (color.every((c, k) => data[i + k] === c)) count++;
      return count;
    }, green);
  await expect.poll(found).toBeGreaterThan(500);
  expect(await editor.exportTheme()).toBe(xml);
});

test("To front puts an element over the others, and one Undo takes it back", async ({ editor }) => {
  await editor.importTheme(
    '<theme><view name="gamelist"><text name="over"><pos>0 0</pos><size>1 1</size><text>&#160;</text><backgroundColor>FF0000</backgroundColor><zIndex>70</zIndex></text>' +
      '<text name="under"><pos>0 0</pos><size>1 1</size><text>&#160;</text><backgroundColor>0000FF</backgroundColor></text></view></theme>'
  );
  await editor.expectPixel(0.5, 0.5, RED);
  await editor.row("under").click();
  await editor.page.getByRole("button", { name: "To front" }).click();
  await editor.expectPixel(0.5, 0.5, BLUE);
  await expect(editor.property("zIndex")).toHaveValue("71");
  await expect(editor.page.getByRole("button", { name: "To front" })).toBeDisabled();
  await editor.undo.click();
  await editor.expectPixel(0.5, 0.5, RED);
});
