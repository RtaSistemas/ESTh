// A tela do editor: lista de elementos, teclado, zoom, grade e o que o
// Desfazer junta em um passo.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BLUE, type Editor, expect, png, RED, test } from "./editor";

const image = (name: string, color: "red" | "blue", rest: string) =>
  `<image name="${name}"><path>./${color}.png</path>${rest}</image>`;
const COVERED = `<theme><view name="gamelist">${
  image("under", "red", "<pos>0.4 0.4</pos><size>0.2 0.2</size><zIndex>1</zIndex>") +
  image("over", "blue", "<pos>0 0</pos><size>1 1</size><zIndex>2</zIndex>")
}</view></theme>`;
const ONE = `<theme><view name="gamelist">${image("a", "red", "<pos>0.2 0.2</pos><size>0.2 0.2</size>")}</view></theme>`;

async function load(editor: Editor, xml: string) {
  await editor.importTheme(xml);
  await editor.importAssets({ "red.png": png(RED), "blue.png": png(BLUE) });
}
const pos = async (editor: Editor) => (await editor.exportTheme()).match(/<pos>(.*?)<\/pos>/)![1];

async function openFolder(editor: Editor, files: Record<string, string>) {
  const { page } = editor;
  const folder = join(editor.folder, "tema");
  mkdirSync(folder);
  for (const [name, content] of Object.entries(files)) writeFileSync(join(folder, name), content);
  await page.getByRole("button", { name: "Abrir pasta do tema" }).click();
  await page.getByLabel("Caminho da pasta").fill(folder);
  await page.getByRole("button", { name: "Ir", exact: true }).click();
  await page.getByRole("button", { name: "Abrir este tema" }).click();
  await expect(page.locator(".folder-status")).toContainText("✓ Salvo");
  return folder;
}

test("a lista seleciona o que está coberto, e as setas o movem", async ({ editor }) => {
  await load(editor, COVERED);
  // Do que está na frente ao que está no fundo.
  await expect(editor.page.locator(".element-name")).toHaveText(["over", "under"]);
  await editor.click(0.5, 0.5);
  await expect(editor.row("over")).toHaveAttribute("aria-pressed", "true");

  await editor.row("under").click();
  await expect(editor.page.locator(".inspector-name")).toHaveText("under");
  await editor.page.keyboard.press("ArrowRight");
  await editor.page.keyboard.press("Shift+ArrowDown");
  expect(await pos(editor)).toBe("0.40052 0.40926"); // 1/1920 e 10/1080

  await editor.row("over").click({ modifiers: ["Shift"] });
  await expect(editor.page.getByText("2 elementos selecionados")).toBeVisible();
  await editor.page.keyboard.press("Escape");
  await expect(editor.page.getByText("Selecione um elemento")).toBeVisible();

  await editor.page.getByLabel("Procurar elemento").fill("UND");
  await expect(editor.page.locator(".element-name")).toHaveText(["under"]);
});

test("digitar um número, ou mover com as setas, é um passo só do Desfazer", async ({ editor }) => {
  await load(editor, ONE);
  await editor.click(0.3, 0.3);
  const x = editor.property("pos").first();
  await x.press("ControlOrMeta+a");
  await x.pressSequentially("0.123");
  await expect(x).toHaveValue("0.123");
  await editor.page.keyboard.press("ControlOrMeta+z");
  await expect(x).toHaveValue("0.2");
  await editor.page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(x).toHaveValue("0.123");

  // Um campo vazio não é zero.
  await x.fill("");
  await x.blur();
  await expect(x).toHaveValue("0.123");

  for (let step = 0; step < 4; step++) await editor.page.keyboard.press("ArrowLeft");
  await editor.undo.click();
  await expect(x).toHaveValue("0.123");
  await editor.undo.click();
  await expect(x).toHaveValue("0.2");
});

test("Delete remove, mas não enquanto a pessoa digita", async ({ editor }) => {
  await load(editor, ONE);
  await editor.click(0.3, 0.3);
  await editor.property("path").press("End");
  await editor.page.keyboard.press("Backspace");
  await editor.page.keyboard.press("ArrowLeft");
  await expect(editor.property("path")).toHaveValue("./red.pn");
  await expect(editor.row("a")).toHaveCount(1);

  await editor.row("a").click();
  await editor.page.keyboard.press("Delete");
  await expect(editor.row("a")).toHaveCount(0);
});

test("a grade encaixa o arraste e o tamanho", async ({ editor }) => {
  await load(editor, ONE);
  await editor.page.getByLabel("Grade").selectOption("0.1");
  await editor.drag([0.3, 0.3], [0.44, 0.52]);
  expect(await pos(editor)).toBe("0.30000 0.40000");

  await editor.drag([0.5, 0.6], [0.72, 0.88]);
  expect(await editor.exportTheme()).toContain("<size>0.40000 0.50000</size>");

  await editor.page.getByLabel("Grade").selectOption("");
  await editor.drag([0.5, 0.6], [0.533, 0.6]);
  expect(await pos(editor)).not.toBe("0.30000 0.40000");
});

test("o zoom cabe na janela, aumenta no ponteiro e mantém as posições", async ({ editor }) => {
  await load(editor, ONE);
  const { page } = editor;
  const width = async () => (await editor.canvas.boundingBox())!.width;
  await expect(page.locator(".zoom-value")).toHaveText("50%");
  const fitted = await width();
  await page.setViewportSize({ width: 1800, height: 1100 });
  await expect.poll(width).toBeGreaterThan(fitted + 100);
  await page.setViewportSize({ width: 1526, height: 1000 });
  await expect.poll(width).toBeCloseTo(fitted, 0);

  const before = (await editor.canvas.boundingBox())!;
  const at = [before.x + 0.3 * before.width, before.y + 0.3 * before.height] as const;
  await page.mouse.move(...at);
  await page.keyboard.down("Control");
  for (let turn = 0; turn < 6; turn++) await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect.poll(width).toBeGreaterThan(fitted * 2);
  const after = (await editor.canvas.boundingBox())!;
  // Na vertical a tela só rola depois de passar da área.
  expect((at[0] - after.x) / after.width).toBeCloseTo(0.3, 2);

  await page.mouse.down();
  await page.mouse.move(at[0] + 0.1 * after.width, at[1], { steps: 4 });
  await page.mouse.up();
  const [x, y] = (await pos(editor)).split(" ").map(Number);
  expect(x).toBeCloseTo(0.3, 2);
  expect(y).toBeCloseTo(0.2, 2);

  await page.keyboard.press("0");
  await expect.poll(width).toBeCloseTo(fitted, 0);
  await page.getByRole("button", { name: "Aumentar o zoom" }).click();
  await expect.poll(width).toBeCloseTo(fitted * 1.25, 0);
});

test("Ctrl+S termina o campo, salva, e o aviso acompanha o disco", async ({ editor }) => {
  const folder = await openFolder(editor, { "theme.xml": ONE });
  const { page } = editor;
  const status = page.locator(".folder-status");
  await editor.row("a").click();
  await editor.property("pos").first().fill("0.5");
  await expect(status).toContainText("● Não salvo");
  // O aviso continua certo depois de recarregar.
  await page.reload();
  await expect(status).toContainText("● Não salvo");
  await editor.row("a").click();
  await editor.property("pos").first().press("ControlOrMeta+s");
  await expect(status).toContainText("✓ Salvo");
  expect(readFileSync(join(folder, "theme.xml"), "utf8")).toBe(ONE.replace("0.2 0.2</pos>", "0.50000 0.20000</pos>"));
  await page.reload();
  await expect(status).toContainText("✓ Salvo");

  // Salvar no meio de uma sequência não a junta com o que vem depois.
  await editor.row("a").click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(status).toContainText("✓ Salvo");
  await page.keyboard.press("ArrowRight");
  await expect(status).toContainText("● Não salvo");
  await editor.undo.click();
  await expect(status).toContainText("✓ Salvo");
  expect(editor.dialogs).toEqual([]);
});

test("a lista diz onde cada elemento está e mostra os ocultos", async ({ editor }) => {
  const clock = (name: string, scope: string) => `<clock name="${name}"><pos>0.5 0.5</pos><size>0.2 0.2</size><scope>${scope}</scope></clock>`;
  await openFolder(editor, {
    "theme.xml": `<theme><include>./more.xml</include><view name="gamelist">${clock("main", "view")}</view></theme>`,
    "more.xml": `<theme><view name="gamelist">${clock("main", "view")}${clock("menu", "menu")}</view></theme>`,
  });
  await expect(editor.row("main")).toContainText("theme.xml e mais 1");
  await expect(editor.row("menu")).toContainText("more.xml");
  await expect(editor.row("menu")).toContainText("só no menu");
  // Fora da tela do ES-DE, mas com contorno quando selecionado.
  await editor.expectPixel(0.6, 0.7, [0, 0, 0, 255]);
  await editor.row("menu").click();
  await expect(editor.page.locator(".inspector-name")).toHaveText("menu");
  await expect.poll(() => editor.pixel(0.6, 0.7)).not.toEqual([0, 0, 0, 255]);
  await expect(editor.page.getByRole("button", { name: "Remover selecionado" })).toBeDisabled();
});

test("um número que é variável só pergunta quando a pessoa termina", async ({ editor }) => {
  const folder = await openFolder(editor, {
    "theme.xml":
      "<theme><variables><x>0.02</x></variables>" +
      '<view name="gamelist"><text name="t"><pos>0 0</pos><fontSize>${x}</fontSize></text></view></theme>',
  });
  const { page } = editor;
  await editor.row("t").click();
  const size = editor.property("fontSize");
  await size.press("ControlOrMeta+a");
  await size.pressSequentially("0.055");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(size).toHaveValue("0.055");
  // Ctrl+S termina o campo: a pergunta vem antes de salvar.
  await size.press("ControlOrMeta+s");
  await page.getByRole("button", { name: "Mudar x" }).click();
  await expect(size).toHaveValue("0.055");
  expect(readFileSync(join(folder, "theme.xml"), "utf8")).toContain("<x>0.02</x>");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.locator(".folder-status")).toContainText("✓ Salvo");
  expect(readFileSync(join(folder, "theme.xml"), "utf8")).toContain("<x>0.055</x>");
});
