// Abrir e salvar na pasta do tema, com arquivos de verdade no disco.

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
const save = (editor: Editor) => editor.page.getByRole("button", { name: "Salvar", exact: true });

async function openFolder(editor: Editor, name: string) {
  const { page } = editor;
  await page.getByRole("button", { name: "Abrir pasta do tema" }).click();
  await page.getByLabel("Caminho da pasta").fill(editor.folder);
  await page.getByRole("button", { name: "Ir", exact: true }).click();
  await page.getByRole("button", { name: `${name} tema` }).click();
  await page.getByRole("button", { name: "Abrir este tema" }).click();
  await expect(status(editor)).toContainText(name);
}

test("abre a pasta com as imagens, salva e guarda o original", async ({ editor }) => {
  await expect(save(editor)).toBeDisabled();
  const folder = createTheme(editor, "tema-a");
  await openFolder(editor, "tema-a");
  await editor.expectPixel(0.4, 0.4, RED);
  await expect(status(editor)).toContainText("Salvo");

  await editor.drag([0.4, 0.4], [0.6, 0.6]);
  await expect(status(editor)).not.toContainText("Salvo");
  await save(editor).click();
  await expect(status(editor)).toContainText("Salvo");

  expect(read(folder)).toBe(THEME.replace("<pos>0.3 0.3</pos>", "<pos>0.50000 0.50000</pos>"));
  const backups = readdirSync(join(folder, ".esth-backup"));
  expect(backups).toHaveLength(1);
  expect(readFileSync(join(folder, ".esth-backup", backups[0]), "utf8")).toBe(THEME);

  // Desfazer e salvar de novo devolve o arquivo original.
  await editor.page.getByTitle("Desfazer").click();
  await save(editor).click();
  await expect(status(editor)).toContainText("Salvo");
  expect(read(folder)).toBe(THEME);
  expect(editor.dialogs).toEqual([]);
});

test("desfazer a abertura volta para a pasta do tema anterior", async ({ editor }) => {
  const a = createTheme(editor, "tema-a");
  const other = THEME.replace("./x.xml", "./other.xml");
  const b = createTheme(editor, "tema-b", other);
  await openFolder(editor, "tema-a");
  await editor.drag([0.4, 0.4], [0.6, 0.6]);
  await openFolder(editor, "tema-b");

  await editor.page.getByTitle("Desfazer").click();
  await expect(status(editor)).toContainText("tema-a");
  await save(editor).click();
  await expect(status(editor)).toContainText("Salvo");

  expect(read(a)).toContain("<pos>0.50000 0.50000</pos>");
  expect(read(b)).toBe(other);
});

test("um arquivo mudado por outro programa só é trocado com confirmação", async ({ editor }) => {
  const folder = createTheme(editor, "tema-a");
  await openFolder(editor, "tema-a");
  await editor.drag([0.4, 0.4], [0.6, 0.6]);
  const other = THEME.replace("./x.xml", "./other.xml");
  writeFileSync(join(folder, "theme.xml"), other);

  await save(editor).click(); // o teste aceita a pergunta
  await expect(status(editor)).toContainText("Salvo");

  expect(editor.dialogs.join()).toContain("outro programa mudou");
  const [backup] = readdirSync(join(folder, ".esth-backup"));
  expect(readFileSync(join(folder, ".esth-backup", backup), "utf8")).toBe(other);
});

test("depois de recarregar a página, ainda salva na mesma pasta", async ({ editor }) => {
  const folder = createTheme(editor, "tema-a");
  await openFolder(editor, "tema-a");
  await editor.drag([0.4, 0.4], [0.6, 0.6]);
  await expect
    .poll(() => editor.page.evaluate(() => localStorage.getItem("esth:project:v1")))
    .toContain('"pos":[0.5');
  await editor.page.reload();

  await editor.expectPixel(0.6, 0.6, RED);
  await save(editor).click();
  await expect(status(editor)).toContainText("Salvo");
  expect(read(folder)).toContain("<pos>0.50000 0.50000</pos>");
  expect(editor.dialogs).toEqual([]);
});

test("um tema importado como arquivo não é gravado na pasta aberta antes", async ({ editor }) => {
  createTheme(editor, "tema-a");
  await openFolder(editor, "tema-a");
  await editor.importTheme(THEME.replace("./core/ção.png", "./blue.png"));
  await expect(status(editor)).toHaveCount(0);
  await expect(save(editor)).toBeDisabled();
  await editor.importAssets({ "blue.png": png(BLUE) });
  await editor.expectPixel(0.4, 0.4, BLUE);
});

test("um caminho errado mostra a causa na tela de escolha", async ({ editor }) => {
  const { page } = editor;
  await page.getByRole("button", { name: "Abrir pasta do tema" }).click();
  await expect(page.getByRole("list", { name: "Pastas" })).toBeVisible();
  await page.getByLabel("Caminho da pasta").fill("/nao/existe");
  await page.getByRole("button", { name: "Ir", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("não existe");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
