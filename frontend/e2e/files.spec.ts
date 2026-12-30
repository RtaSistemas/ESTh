// O caminho do arquivo do usuário, do import ao download.

import { readFileSync } from "node:fs";
import { expect, png, RED, test } from "./editor";

const THEME = `<?xml version="1.0"?>
<theme>
  <!-- comentário do autor -->
  <include>./colors.xml</include>
  <view name="gamelist">
    <image name="a"><pos>0.3 0.3</pos><size>0.4 0.4</size><path>./red.png</path></image>
  </view>
</theme>
`;

test("sem edição, o arquivo exportado é igual ao importado", async ({ editor }) => {
  await editor.importTheme(THEME);
  await expect(editor.page.locator(".warnings")).toContainText("<include>");
  expect(await editor.exportTheme()).toBe(THEME);
});

test("um valor inválido mostra a causa e não baixa nada", async ({ editor }) => {
  await editor.importTheme(THEME);
  await editor.addElement("image");
  await editor.property("cornerRadius").fill("9");
  let downloads = 0;
  editor.page.on("download", () => downloads++);

  await editor.page.getByRole("button", { name: "Exportar theme.xml" }).click();

  await expect.poll(() => editor.dialogs.join()).toContain("cornerRadius");
  expect(downloads).toBe(0);
});

test("com o backend parado, mostra a causa e não baixa nada", async ({ editor }) => {
  await editor.page.route("**/theme/serialize", (route) => route.abort());
  let downloads = 0;
  editor.page.on("download", () => downloads++);

  await editor.page.getByRole("button", { name: "Exportar theme.xml" }).click();

  await expect.poll(() => editor.dialogs.join()).toContain("O backend não respondeu");
  expect(downloads).toBe(0);
});

test("um arquivo que não é um tema não substitui o projeto", async ({ editor }) => {
  await editor.importTheme(THEME);
  await editor.importInvalidTheme("<themeCapabilities/>");
  await expect.poll(() => editor.dialogs.join()).toContain("O tema não foi importado");
  expect(await editor.exportTheme()).toBe(THEME);
});

test("recarregar a página mantém o tema e as imagens", async ({ editor }) => {
  await editor.importTheme(THEME);
  await editor.importAssets({ "red.png": png(RED) });
  await editor.expectPixel(0.5, 0.5, RED);

  // O salvamento automático espera a pessoa parar de editar.
  await expect
    .poll(() => editor.page.evaluate(() => localStorage.getItem("esth:project:v1")))
    .toContain("comentário do autor");
  await editor.page.reload();

  await editor.expectPixel(0.5, 0.5, RED);
  expect(await editor.exportTheme()).toBe(THEME);
});

test("o tutorial do README funciona como está escrito", async ({ editor }) => {
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const tutorial = readme.split("## First theme in 10 minutes")[1].split("\n## ")[0];
  const [capabilities, colors, rating] = [...tutorial.matchAll(/```xml\n([\s\S]*?)```/g)].map((m) => m[1]);

  // O texto do tema de exemplo é a única coisa amarela da tela.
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

  await editor.importAssets({ "core/frame.png": png(RED) }); // passo 2
  await editor.expectPixel(0.8, 0.8, RED);
  expect(await yellow()).toBe(0);
  await editor.importCapabilities(capabilities); // passo 3
  await editor.importVariables(colors);
  await expect.poll(yellow).toBeGreaterThan(50);

  await editor.addElement("rating"); // passo 6
  for (const [name, values] of [["pos", ["0.6", "0.6"]], ["size", ["0.2", "0.06"]]] as const) {
    await editor.property(name).nth(0).fill(values[0]);
    await editor.property(name).nth(1).fill(values[1]);
  }

  const lines = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean).join("\n");
  expect(lines(await editor.exportTheme())).toContain(lines(rating)); // passo 8
});
