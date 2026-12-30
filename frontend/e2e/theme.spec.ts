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

test("cada edição é gravada no arquivo de onde o valor veio", async ({ editor }) => {
  const folder = await open(editor);
  const { page } = editor;
  const read = (name: string) => readFileSync(join(folder, name), "utf8");
  const save = async () => {
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.locator(".folder-status")).toContainText("Salvo");
  };
  await editor.expectPixel(0.6, 0.6, BLUE);

  // Do include.
  await editor.drag([0.6, 0.6], [0.6, 0.2]);
  await editor.expectPixel(0.6, 0.2, BLUE);
  await expect(page.locator(".prop-origin").first()).toHaveText("parts/more.xml");
  await expect(page.locator(".folder-status")).not.toContainText("Salvo");
  await save();
  const moved = FILES["parts/more.xml"].replace("<pos>0.5 0.5</pos>", "<pos>0.50000 0.10000</pos>");
  expect(read("parts/more.xml")).toBe(moved);
  expect(read("theme.xml")).toBe(THEME);

  // Da variante, no theme.xml, e de uma <view> direta.
  await page.getByLabel("Variante").selectOption("right");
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

  // Desfazer tudo e salvar devolve os arquivos do autor.
  const undo = page.getByRole("button", { name: "Desfazer" });
  for (let step = 0; step < 3; step++) await undo.click();
  await editor.expectPixel(0.8, 0.8, BLUE);
  await save();
  expect(read("theme.xml")).toBe(THEME);
  expect(read("parts/more.xml")).toBe(FILES["parts/more.xml"]);
  expect(editor.dialogs).toEqual([]);
});

test("um include mudado por outro programa só é trocado com confirmação", async ({ editor }) => {
  const folder = await open(editor);
  await editor.expectPixel(0.6, 0.6, BLUE);
  await editor.drag([0.6, 0.6], [0.6, 0.2]);
  await editor.expectPixel(0.6, 0.2, BLUE);
  // Recarregar a página não perde a edição.
  await editor.page.reload();
  await editor.expectPixel(0.6, 0.2, BLUE);

  const other = FILES["parts/more.xml"].replace("0.5 0.5", "0.4 0.4");
  writeFileSync(join(folder, "parts/more.xml"), other);
  await editor.page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(editor.page.locator(".folder-status")).toContainText("Salvo");
  expect(editor.dialogs.join()).toContain("more.xml");
  expect(readFileSync(join(folder, "parts/more.xml"), "utf8")).toContain("0.50000 0.10000");
  const [backup] = readdirSync(join(folder, ".esth-backup/parts"));
  expect(readFileSync(join(folder, ".esth-backup/parts", backup), "utf8")).toBe(other);
});

test("um elemento só do menu não aparece na tela", async ({ editor }) => {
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

test("um elemento novo entra no tema completo e pode ser removido", async ({ editor }) => {
  const folder = await open(editor);
  await editor.expectPixel(0.6, 0.6, BLUE);

  await editor.addElement("image");
  await expect(editor.page.locator(".inspector-name")).toHaveText("image1");
  await editor.property("path").fill("./blue.png");
  await editor.property("size").first().fill("0.2");
  await editor.expectPixel(0.36, 0.45, BLUE);

  await editor.page.getByRole("button", { name: "Remover selecionado" }).click();
  await editor.expectPixel(0.36, 0.45, BLACK);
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
    .poll(() =>
      // A Inter é da interface do editor.
      editor.page.evaluate(
        () => [...document.fonts].filter((face) => face.status === "loaded" && !face.family.includes("Inter")).length
      )
    )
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

test.describe("variáveis", () => {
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
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.locator(".folder-status")).toContainText("Salvo");
  };

  test("a edição pergunta onde mudar: só aqui, na variável, ou na variável da variável", async ({ editor }) => {
    const folder = await open(editor, VARIABLES);
    const read = (name: "theme.xml" | "colors.xml") => readFileSync(join(folder, name), "utf8");
    const { page } = editor;
    const expectColors = async (...colors: Array<typeof RED>) => {
      for (const [index, color] of colors.entries()) await editor.expectPixel(0.19 + 0.3 * index, 0.02, color);
    };
    const undo = page.getByRole("button", { name: "Desfazer" });
    await expectColors(RED, RED, RED);
    await editor.click(0.1, 0.1);
    await expect(page.locator(".prop-variable")).toContainText("Variável title");

    await pick(editor);
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expectColors(RED, RED, RED);

    await pick(editor);
    await page.getByRole("button", { name: "Mudar só aqui" }).click();
    await expectColors(GREEN, RED, RED);
    await undo.click();
    await expectColors(RED, RED, RED);

    await pick(editor);
    await page.getByRole("button", { name: "Mudar title" }).click();
    await expectColors(GREEN, GREEN, RED);
    await undo.click();
    await expectColors(RED, RED, RED);

    // A escolha fica, até a pessoa pedir a pergunta de novo.
    await expect(page.locator(".prop-variable")).toContainText("As mudanças vão para title");
    await page.getByRole("button", { name: "Perguntar de novo" }).click();
    await pick(editor);
    await page.getByRole("button", { name: "Mudar main" }).click();
    await expectColors(GREEN, GREEN, GREEN);
    await save(editor);
    expect(read("theme.xml")).toBe(VARIABLES["theme.xml"]);
    expect(read("colors.xml")).toBe(VARIABLES["colors.xml"].replace("<main>FF0000<", "<main>00FF00<"));

    // O outro esquema não mudou.
    await page.getByLabel("Cores").selectOption("light");
    await expectColors(BLUE, BLUE, BLUE);
    expect(editor.dialogs).toEqual([]);
  });

  test("uma cor vira uma variável com um valor para cada esquema", async ({ editor }) => {
    const theme = `<theme><include>./colors.xml</include>${gamelist(box("a", 0, "FF0000") + box("b", 0.3, "FF0000"))}</theme>`;
    const folder = await open(editor, { ...VARIABLES, "theme.xml": theme });
    const { page } = editor;
    const dialog = page.getByRole("dialog");
    const link = () => page.getByRole("button", { name: "Usar uma variável em backgroundColor", exact: true });
    await editor.expectPixel(0.19, 0.02, RED);
    await editor.click(0.1, 0.1);
    await link().click();
    await dialog.getByRole("button", { name: "Nova", exact: true }).click();
    await expect(dialog.getByRole("textbox", { name: "Valor" })).toHaveValue(/^FF0000/);
    await dialog.getByRole("textbox", { name: "Nome" }).fill("main");
    await dialog.getByRole("radio", { name: "Um valor para cada esquema" }).check();
    await dialog.getByRole("button", { name: "Criar e usar" }).click();
    await expect(dialog.getByRole("alert")).toContainText("já tem uma variável");
    await dialog.getByRole("textbox", { name: "Nome" }).fill("accent");
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".prop-variable")).toContainText("Variável accent");

    // Outro elemento usa a mesma variável, e a aba a muda só no esquema claro.
    await editor.click(0.4, 0.1);
    await link().click();
    await dialog.getByRole("radio", { name: "accent" }).check();
    await dialog.getByRole("button", { name: "Usar", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByLabel("Cores").selectOption("light");
    await page.getByRole("tab", { name: "Variáveis" }).click();
    await expect(page.getByRole("heading", { name: 'colors.xml › colorScheme "light"' })).toBeVisible();
    await page.getByLabel("accent", { exact: true }).fill("00FF00");
    for (const x of [0.19, 0.49]) await editor.expectPixel(x, 0.02, GREEN);
    await save(editor);
    const colors = readFileSync(join(folder, "colors.xml"), "utf8");
    expect(colors).toMatch(/<accent>FF0000(FF)?<.*<accent>00FF00</s);
    expect(readFileSync(join(folder, "theme.xml"), "utf8")).toBe(
      theme.replace(/>FF0000</g, ">${accent}<")
    );

    await page.getByLabel("Cores").selectOption("dark");
    for (const x of [0.19, 0.49]) await editor.expectPixel(x, 0.02, RED);
    for (let step = 0; step < 3; step++) await editor.undo.click();
    await save(editor);
    expect(readFileSync(join(folder, "theme.xml"), "utf8")).toBe(theme);
    expect(readFileSync(join(folder, "colors.xml"), "utf8")).toBe(VARIABLES["colors.xml"]);
    expect(editor.dialogs).toEqual([]);
  });

  test("a aba Variáveis cria uma variável do tema", async ({ editor }) => {
    const folder = await open(editor, VARIABLES);
    const { page } = editor;
    await page.getByRole("tab", { name: "Variáveis" }).click();
    await page.getByRole("button", { name: "Nova variável" }).click();
    await page.getByRole("textbox", { name: "Nome", exact: true }).fill("gap");
    await page.getByRole("textbox", { name: "Valor" }).fill("0.05");
    await page.getByRole("button", { name: "Criar", exact: true }).click();
    await expect(page.getByLabel("gap", { exact: true })).toHaveValue("0.05");
    await save(editor);
    expect(readFileSync(join(folder, "theme.xml"), "utf8")).toContain("<gap>0.05</gap>");
  });

  test("a aba Variáveis muda o esquema de cores escolhido", async ({ editor }) => {
    const folder = await open(editor, VARIABLES);
    const { page } = editor;
    await editor.expectPixel(0.19, 0.02, RED);
    await page.getByLabel("Cores").selectOption("light");
    await editor.expectPixel(0.19, 0.02, BLUE);

    await page.getByRole("tab", { name: "Variáveis" }).click();
    await expect(page.getByRole("heading", { name: 'colors.xml › colorScheme "light"' })).toBeVisible();
    await expect(page.locator(".variable-uses")).toHaveText(["3×", "2×"]);
    await expect(page.getByLabel("Cor de title")).toBeDisabled();
    await page.getByLabel("Procurar variável").fill("mai");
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

test("cria um elemento em uma variante, muda, salva e remove", async ({ editor }) => {
  const VARIANT = `<variant name="left">${gamelist('<image name="v"><pos>0 0</pos></image>')}</variant>`;
  const files = { ...FILES, "theme.xml": THEME.replace("</theme>", `${VARIANT}</theme>`) };
  const folder = await open(editor, files);
  const { page } = editor;
  const read = () => readFileSync(join(folder, "theme.xml"), "utf8");
  const save = async () => {
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.locator(".save-state")).toHaveText("Salvo");
  };

  await page.getByRole("button", { name: "Adicionar elemento" }).click();
  await expect(page.getByRole("radio", { name: "Parte principal do tema" })).toBeChecked();
  await page.getByRole("radio", { name: 'variant "left"' }).check();
  await page.getByRole("dialog").getByRole("button", { name: "image", exact: true }).click();
  await expect(page.locator(".inspector-name")).toHaveText("image1");
  await expect(page.locator(".inspector-header .prop-origin")).toHaveText('theme.xml › variant "left"');
  await editor.property("path").fill("./blue.png");
  await editor.expectPixel(0.5, 0.45, BLUE);
  // Antes de salvar, ele já se move como os outros.
  await editor.drag([0.5, 0.45], [0.5, 0.85]);
  await editor.expectPixel(0.5, 0.45, BLACK);
  await save();
  expect(read()).toMatch(/<variant name="left">.*<image name="image1">.*<\/variant>/s);
  expect(read()).toContain("<pos>0.35000 0.80000</pos>");

  // Depois de salvo, e com outro na mesma variante, sai com a tecla Delete.
  await editor.row("image1").click();
  await page.keyboard.press("Delete");
  await page.getByRole("dialog").getByRole("button", { name: "Remover", exact: true }).click();
  await expect(editor.row("image1")).toHaveCount(0);
  await editor.undo.click();
  await expect(editor.row("image1")).toHaveCount(1);
  // Arrastar, escolher a imagem e criar.
  for (let step = 0; step < 3; step++) await editor.undo.click();
  await expect(editor.row("image1")).toHaveCount(0);
  await save();
  expect(read()).toBe(files["theme.xml"]);
  expect(editor.dialogs).toEqual([]);
});

test("remover diz os lugares e o que mais sai junto", async ({ editor }) => {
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
  await page.getByRole("button", { name: "Remover selecionado" }).click();
  await expect(dialog.getByRole("alert")).toContainText("também saem: b.");
  // Só do theme.xml: os outros dois ficam.
  await dialog.getByRole("checkbox", { name: "parts/more.xml" }).uncheck();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Remover", exact: true }).click();
  await expect(editor.row("a")).toContainText("parts/more.xml");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.locator(".save-state")).toHaveText("Salvo");

  expect(readFileSync(join(folder, "theme.xml"), "utf8")).not.toContain("<image");
  expect(readFileSync(join(folder, "parts/more.xml"), "utf8")).toBe(files["parts/more.xml"]);
});

test("muda o nome no tema inteiro, também na variante que não está na tela", async ({ editor }) => {
  const folder = await open(editor);
  const { page } = editor;
  const dialog = page.getByRole("dialog");
  const read = (name: string) => readFileSync(join(folder, name), "utf8");
  const save = async () => {
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.locator(".save-state")).toHaveText("Salvo");
  };
  await editor.row("theirs").click();
  await page.getByRole("button", { name: "Mudar o nome" }).click();
  await dialog.getByLabel("Nome novo").fill("mine");
  await dialog.getByRole("button", { name: "Mudar o nome" }).click();
  await expect(dialog.getByRole("alert")).toContainText("já tem um <image>");
  await dialog.getByLabel("Nome novo").fill("photo");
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

test("move para o theme.xml e copia para outra variante", async ({ editor }) => {
  const folder = await open(editor);
  const { page } = editor;
  const dialog = page.getByRole("dialog");
  await editor.row("theirs").click();
  await page.getByRole("button", { name: "Mover ou copiar" }).click();
  await expect(dialog.getByRole("button", { name: "Mover", exact: true })).toBeDisabled();
  await dialog.getByRole("radio", { name: "Parte principal do tema" }).check();
  await dialog.getByRole("button", { name: "Mover", exact: true }).click();
  await expect(editor.row("theirs")).toContainText("theme.xml");
  await editor.expectPixel(0.6, 0.6, BLUE); // o caminho da imagem foi ajustado
  // Continua editável antes de salvar.
  await editor.drag([0.6, 0.6], [0.6, 0.2]);
  await editor.expectPixel(0.6, 0.2, BLUE);

  await page.getByRole("button", { name: "Mover ou copiar" }).click();
  await dialog.getByRole("radio", { name: 'variant "right"' }).check();
  await expect(dialog.locator(".dialog-warning")).toContainText("não vale para as opções");
  await dialog.getByRole("button", { name: "Copiar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(editor.row("theirs2")).toHaveCount(0);
  await page.getByLabel("Variante").selectOption("right");
  await expect(editor.row("theirs2")).toContainText('variant "right"');

  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.locator(".save-state")).toHaveText("Salvo");
  expect(readFileSync(join(folder, "parts/more.xml"), "utf8")).not.toContain("<image");
  const theme = readFileSync(join(folder, "theme.xml"), "utf8");
  expect(theme).toContain("<path>./blue.png</path>");
  expect(theme).toMatch(/<variant name="right">.*<image name="theirs2">.*<\/variant>/s);
  expect(editor.dialogs).toEqual([]);
});

for (const [moment, waits] of [["enquanto a pessoa digita", false], ["depois de ela escolher a pasta", true]] as const) {
  test(`a primeira lista de pastas, se chega ${moment}, não troca o caminho`, async ({ editor }) => {
    const { page } = editor;
    const folder = join(editor.folder, "tema");
    mkdirSync(folder);
    writeFileSync(join(folder, "theme.xml"), "<theme/>");
    let release = () => {};
    const late = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/folders$/, async (route) => {
      await late;
      await route.continue();
    });
    const first = page.waitForResponse(/\/folders$/);
    const path = page.getByLabel("Caminho da pasta");
    const go = page.getByRole("button", { name: "Ir", exact: true });
    await page.getByRole("button", { name: "Abrir pasta do tema" }).click();
    await path.fill(folder);
    if (waits) {
      await go.click();
      await expect(page.getByRole("button", { name: "Abrir este tema" })).toBeEnabled();
    }
    release();
    await (await first).finished();
    await page.waitForTimeout(100); // a página já recebeu a resposta; falta ela usar
    await expect(path).toHaveValue(folder);
    if (!waits) await go.click();
    await page.getByRole("button", { name: "Abrir este tema" }).click();
    await expect(page.locator(".folder-status")).toContainText("tema");
  });
}

test("cria uma variante como cópia, muda só ela, salva e desfaz", async ({ editor }) => {
  const folder = await open(editor);
  const { page } = editor;
  const dialog = page.getByRole("dialog");
  const read = (name: string) => readFileSync(join(folder, name), "utf8");
  const save = async () => {
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.locator(".save-state")).toHaveText("Salvo");
  };
  const start = async () => {
    await page.getByText("Arquivo", { exact: true }).click();
    await page.getByRole("button", { name: "Criar variante ou arquivo" }).click();
  };
  // Uma edição que ainda não foi salva também vai para a cópia.
  await page.getByLabel("Variante").selectOption("right");
  await editor.expectPixel(0.8, 0.8, BLUE);
  await editor.drag([0.8, 0.8], [0.8, 0.5]);
  await editor.expectPixel(0.8, 0.45, BLUE);

  await start();
  await dialog.getByLabel("Nome").fill("left");
  await dialog.getByRole("button", { name: "Criar", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText('já tem "left"');
  await dialog.getByLabel("Nome").fill("mine");
  await dialog.getByLabel("Rótulo").fill("My list");
  await dialog.getByRole("button", { name: "Criar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Variante")).toHaveValue("mine");
  await editor.expectPixel(0.8, 0.45, BLUE);
  await editor.drag([0.8, 0.5], [0.8, 0.2]);
  await editor.expectPixel(0.8, 0.2, BLUE);
  await page.getByLabel("Variante").selectOption("right");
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

test("cria um arquivo, e um elemento nele", async ({ editor }) => {
  const folder = await open(editor);
  const { page } = editor;
  const dialog = page.getByRole("dialog");
  await page.getByText("Arquivo", { exact: true }).click();
  await page.getByRole("button", { name: "Criar variante ou arquivo" }).click();
  await dialog.getByRole("button", { name: "Arquivo", exact: true }).click();
  await dialog.getByLabel("Caminho").fill("../x.xml");
  await dialog.getByRole("button", { name: "Criar", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("a partir da pasta do tema");
  await dialog.getByLabel("Caminho").fill("new/clock.xml");
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);

  await page.getByRole("button", { name: "Adicionar elemento" }).click();
  await dialog.getByRole("radio", { name: "new/clock.xml" }).check();
  await dialog.getByRole("button", { name: "clock", exact: true }).click();
  await expect(editor.row("clock1")).toContainText("new/clock.xml");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.locator(".save-state")).toHaveText("Salvo");
  expect(readFileSync(join(folder, "new/clock.xml"), "utf8")).toContain('<clock name="clock1">');
  expect(readFileSync(join(folder, "theme.xml"), "utf8")).toContain("<include>./new/clock.xml</include>");
  expect(editor.dialogs).toEqual([]);
});
