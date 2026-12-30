// O tema completo: includes, variantes, proporção e fontes, com arquivos de
// verdade no disco.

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
  "parts/more.xml": `<theme>${gamelist(image("theirs", "../blue.png", "<pos>0.5 0.5</pos><size>0.2 0.2</size>"))}</theme>`,
  "red.png": png(RED),
  "blue.png": png(BLUE),
};

async function open(editor: Editor, files: Record<string, string | Buffer> = FILES) {
  const folder = join(editor.folder, "tema");
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), content);
  }
  const { page } = editor;
  await page.getByRole("button", { name: "Abrir pasta do tema" }).click();
  await page.getByLabel("Caminho da pasta").fill(folder);
  await page.getByRole("button", { name: "Ir", exact: true }).click();
  await page.getByRole("button", { name: "Abrir este tema" }).click();
  await expect(page.locator(".folder-status")).toContainText("tema");
  return folder;
}
const BLACK = [0, 0, 0, 255] as [number, number, number, number];

test("mostra o que vem de um include, e a variante escolhida", async ({ editor }) => {
  await open(editor);
  await editor.expectPixel(0.2, 0.2, RED);
  await editor.expectPixel(0.6, 0.6, BLUE);
  await editor.expectPixel(0.8, 0.8, BLACK);

  await editor.page.getByLabel("Variante").selectOption("right");
  await editor.expectPixel(0.8, 0.8, BLUE);
  await editor.expectPixel(0.6, 0.6, BLACK);

  await editor.page.getByLabel("Tela").selectOption("4:3");
  await expect
    .poll(async () => {
      const box = (await editor.canvas.boundingBox())!;
      return box.width / box.height;
    })
    .toBeCloseTo(4 / 3, 1);

  // A escolha continua depois de recarregar.
  await editor.page.reload();
  await expect(editor.page.getByLabel("Variante")).toHaveValue("right");

  await editor.page.getByLabel("Mostrar").selectOption("file");
  await editor.expectPixel(0.2, 0.2, RED);
  await expect.poll(async () => (await editor.pixel(0.8, 0.85))[2]).not.toBe(255);
});

test("edita só o que está no theme.xml, e só ele é gravado", async ({ editor }) => {
  const folder = await open(editor);
  await editor.expectPixel(0.6, 0.6, BLUE);

  // O que veio do include não se move; o painel diz de que arquivo veio.
  await editor.drag([0.6, 0.6], [0.3, 0.6]);
  await editor.expectPixel(0.6, 0.6, BLUE);
  await editor.click(0.6, 0.6);
  await expect(editor.page.getByTitle(/Vem de parts\/more\.xml/).first()).toBeVisible();
  await expect(editor.property("pos").first()).toBeDisabled();
  await expect(editor.page.getByRole("button", { name: "Remover selecionado" })).toBeDisabled();
  await expect(editor.page.locator(".folder-status")).toContainText("Salvo");

  await editor.drag([0.2, 0.2], [0.2, 0.7]);
  await editor.expectPixel(0.2, 0.7, RED);
  await editor.expectPixel(0.2, 0.2, BLACK);
  await expect(editor.property("pos").first()).toBeEnabled();

  await editor.page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(editor.page.locator(".folder-status")).toContainText("Salvo");
  expect(readFileSync(join(folder, "theme.xml"), "utf8")).toBe(
    THEME.replace("<pos>0.1 0.1</pos>", "<pos>0.10000 0.60000</pos>")
  );
  expect(readFileSync(join(folder, "parts/more.xml"), "utf8")).toBe(FILES["parts/more.xml"]);
  expect(editor.dialogs).toEqual([]);
});

test("um elemento novo entra no tema completo e pode ser removido", async ({ editor }) => {
  const folder = await open(editor);
  await editor.expectPixel(0.6, 0.6, BLUE);

  await editor.addElement("image");
  await expect(editor.page.locator(".inspector-name")).toHaveText("image1");
  await editor.property("path").fill("./blue.png");
  await editor.property("size").first().fill("0.2");
  await editor.expectPixel(0.05, 0.25, BLUE);

  await editor.page.getByRole("button", { name: "Remover selecionado" }).click();
  await editor.expectPixel(0.05, 0.25, BLACK);
  await editor.page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(editor.page.locator(".folder-status")).toContainText("Salvo");
  expect(readFileSync(join(folder, "theme.xml"), "utf8")).toBe(THEME);
});

test("usa a fonte do tema", async ({ editor }) => {
  const fonts = join("node_modules", "playwright-core", "lib", "vite", "traceViewer");
  const font = readdirSync(fonts).find((name) => name.endsWith(".ttf"))!;
  await open(editor, {
    "theme.xml": `<theme>${gamelist(
      '<text name="t"><text>A</text><fontPath>./letters.ttf</fontPath><pos>0.1 0.1</pos></text>'
    )}</theme>`,
    "letters.ttf": readFileSync(join(fonts, font)),
  });
  await expect
    .poll(() => editor.page.evaluate(() => [...document.fonts].filter((face) => face.status === "loaded").length))
    .toBe(1);
});

test("um valor que o ES-DE não aceita é explicado, e o preview volta ao corrigir", async ({ editor }) => {
  await open(editor);
  await editor.expectPixel(0.2, 0.2, RED);
  await editor.click(0.2, 0.2);
  await editor.property("opacity").fill("5");
  await expect(editor.page.locator(".preview-error")).toContainText("opacity");
  await editor.property("opacity").fill("1");
  await expect(editor.page.locator(".preview-error")).toHaveCount(0);
});
