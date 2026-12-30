// O canvas desenhado de verdade. Os testes leem a cor de pontos escolhidos em
// vez de comparar a tela inteira com uma foto: a letra dos rótulos muda de um
// computador para outro, a posição de um elemento não pode mudar.

import { BLUE, expect, png, RED, test, type Rgba } from "./editor";

const ASSETS = { "red.png": png(RED), "blue.png": png(BLUE) };

const image = (name: string, color: "red" | "blue", rest: string) =>
  `<image name="${name}"><path>./${color}.png</path>${rest}</image>`;
const theme = (...elements: string[]) =>
  `<theme><view name="gamelist">${elements.join("")}</view></theme>`;

test("desenha a imagem em pos, com size e origin", async ({ editor }) => {
  await editor.importTheme(
    theme(image("a", "red", "<pos>0.5 0.6</pos><size>0.4 0.2</size><origin>0.5 1</origin>"))
  );
  await editor.importAssets(ASSETS);

  // origin 0.5 1: a base do elemento fica em y = 0.6 e o centro em x = 0.5.
  for (const [x, y] of [[0.31, 0.42], [0.69, 0.42], [0.31, 0.58], [0.69, 0.58]]) {
    await editor.expectPixel(x, y, RED);
  }
  for (const [x, y] of [[0.29, 0.5], [0.71, 0.5], [0.5, 0.62]]) await editor.expectEmpty(x, y);
});

test("zIndex decide quem fica por cima, não a ordem no arquivo", async ({ editor }) => {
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

test("arrastar move o elemento e grava o novo pos", async ({ editor }) => {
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

test("arrastar um canto muda o tamanho e deixa o canto oposto parado", async ({ editor }) => {
  await editor.importTheme(theme(image("a", "red", "<pos>0.2 0.2</pos><size>0.2 0.2</size>")));
  await editor.importAssets(ASSETS);
  await editor.expectPixel(0.3, 0.3, RED);

  await editor.click(0.3, 0.3);
  await editor.drag([0.4, 0.4], [0.7, 0.8]);

  await editor.expectPixel(0.68, 0.78, RED);
  const xml = await editor.exportTheme();
  expect(xml).toContain("<pos>0.2 0.2</pos>"); // não mudou: fica como o autor escreveu
  expect(xml).toContain("<size>0.50000 0.60000</size>");
});

test("um grupo move junto e volta com um só Desfazer", async ({ editor }) => {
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

  await editor.page.getByTitle("Desfazer").click();
  await editor.expectPixel(0.15, 0.35, RED);
  await editor.expectPixel(0.35, 0.55, BLUE);
});

test("o grid desenha as linhas e colunas que cabem na área", async ({ editor }) => {
  // Largura 0.66 com itens de 0.15 e espaço de 0.05: cabem 3. Altura 0.5
  // com itens de 0.2 e espaço de 0.05: cabem 2.
  await editor.importTheme(
    theme(
      '<grid name="g"><pos>0.1 0.3</pos><size>0.66 0.5</size><itemSize>0.15 0.2</itemSize>' +
        "<itemSpacing>0.05 0.05</itemSpacing><itemScale>1</itemScale></grid>"
    )
  );
  await expect.poll(async () => (await editor.pixel(0.275, 0.4))[3]).toBeGreaterThan(0);

  const area = await editor.pixel(0.275, 0.4); // espaço entre a 1ª e a 2ª coluna
  const columns = [0.175, 0.375, 0.575];
  for (const y of [0.4, 0.65]) {
    for (const x of columns) expect(await editor.pixel(x, y), `item em ${x} ${y}`).not.toEqual(area);
    expect(await editor.pixel(0.73, y), "sobra à direita").toEqual(area);
    expect(await editor.pixel(0.475, y), "espaço entre colunas").toEqual(area);
  }
  expect(await editor.pixel(0.175, 0.525), "espaço entre linhas").toEqual(area);
});

test("um elemento sem pos aparece com contorno tracejado", async ({ editor }) => {
  await editor.importTheme("<theme/>");
  // Uma imagem nova não tem pos: o ES-DE não define um valor padrão.
  await editor.addElement("image");
  // Uma linha horizontal logo acima da base da caixa (0.02 + 0.1): dentro do
  // contorno, a cor alterna entre o traço claro e o vão.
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

test("cada tipo de elemento do schema aparece e pode ser exportado", async ({ editor, request }) => {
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
      await expect.poll(pixels, { message: `${type} em ${view}` }).not.toBe(before);
    }
  }

  const xml = await editor.exportTheme();
  for (const type of Object.keys(schema.elements)) expect(xml).toContain(`<${type} name="${type}1">`);
  expect(editor.dialogs).toEqual([]);
});

test("a cor de uma variável vale só para o preview", async ({ editor }) => {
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
