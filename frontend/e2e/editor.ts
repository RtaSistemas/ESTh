import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { test as base, expect, type Page } from "@playwright/test";

export type Rgba = [number, number, number, number];

export const RED: Rgba = [255, 0, 0, 255];
export const BLUE: Rgba = [0, 0, 255, 255];

/** PNG de 1x1 com uma cor só: o canvas estica, e a cor diz onde a imagem está. */
export function png([r, g, b, a]: Rgba): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header.set([8, 6], 8); // 8 bits por canal, RGBA
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from([0, r, g, b, a]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** O editor aberto no navegador. Posições do canvas são frações, como no ES-DE. */
export class Editor {
  readonly dialogs: string[] = [];

  constructor(readonly page: Page, readonly folder: string) {
    page.on("dialog", (dialog) => {
      this.dialogs.push(dialog.message());
      void dialog.accept();
    });
  }

  get canvas() {
    return this.page.locator("canvas").first();
  }

  get undo() {
    return this.page.getByRole("button", { name: "Desfazer" });
  }

  async open() {
    await this.page.goto("/");
    await expect(this.canvas).toBeVisible();
  }

  private async importFile(button: string, name: string, content: string) {
    await this.page
      .locator("label.file-btn", { hasText: button })
      .locator("input")
      .setInputFiles({ name, mimeType: "text/xml", buffer: Buffer.from(content) });
  }

  /** Importa e espera a chegada: o Desfazer só liga quando o modelo muda. */
  async importTheme(xml: string) {
    await this.importFile("Importar theme.xml", "theme.xml", xml);
    await expect(this.undo).toBeEnabled();
  }

  importInvalidTheme(xml: string) {
    return this.importFile("Importar theme.xml", "theme.xml", xml);
  }

  importCapabilities(xml: string) {
    return this.importFile("Importar capabilities.xml", "capabilities.xml", xml);
  }

  importVariables(xml: string) {
    return this.importFile("Importar variáveis", "colors.xml", xml);
  }

  async importAssets(files: Record<string, Buffer>) {
    const root = join(this.folder, "my-theme");
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    await this.page
      .locator("label.file-btn", { hasText: "Importar pasta de assets" })
      .locator("input")
      .setInputFiles(root);
  }

  openMenu() {
    return this.page.locator("summary", { hasText: "Arquivo" }).click();
  }

  /** A linha de um elemento na lista. */
  row(name: string) {
    return this.page.locator(".element-row", { has: this.page.locator(`.element-name:text-is("${name}")`) });
  }

  async exportTheme(): Promise<string> {
    const seen = this.dialogs.length;
    await this.openMenu();
    const [download] = await Promise.all([
      this.page.waitForEvent("download").catch(() => null),
      this.page.getByRole("button", { name: "Exportar theme.xml" }).click(),
    ]);
    if (!download) throw new Error(`Não exportou: ${this.dialogs.slice(seen).join() || "sem mensagem"}`);
    return readFileSync(await download.path(), "utf8");
  }

  async addElement(type: string) {
    await this.page.getByRole("button", { name: "Adicionar elemento" }).click();
    await this.page.getByRole("dialog").getByRole("button", { name: type, exact: true }).click();
  }

  showView(view: "system" | "gamelist") {
    return this.page.getByRole("button", { name: view, exact: true }).click();
  }

  property(name: string) {
    return this.page
      .locator(".prop-row", { has: this.page.locator(`label[title="${name}"]`) })
      .locator("input");
  }

  /** Cor desenhada em um ponto do canvas (sem o fundo da página). */
  pixel(x: number, y: number): Promise<Rgba> {
    return this.canvas.evaluate(
      (node, [px, py]) => {
        const canvas = node as HTMLCanvasElement;
        const at = [Math.floor(px * canvas.width), Math.floor(py * canvas.height)];
        return [...canvas.getContext("2d")!.getImageData(at[0], at[1], 1, 1).data] as Rgba;
      },
      [x, y] as const
    );
  }

  /** Espera a cor: as imagens carregam depois do primeiro desenho. */
  async expectPixel(x: number, y: number, color: Rgba) {
    await expect.poll(() => this.pixel(x, y), { message: `cor em ${x} ${y}` }).toEqual(color);
  }

  expectEmpty(x: number, y: number) {
    return this.expectPixel(x, y, [0, 0, 0, 0]);
  }

  /** Espera o canvas: ele some enquanto o tema de uma pasta é montado. */
  private async box() {
    await expect(this.canvas).toBeVisible();
    return (await this.canvas.boundingBox())!;
  }

  async click(x: number, y: number, modifiers: "Shift"[] = []) {
    const box = await this.box();
    await this.canvas.click({ position: { x: x * box.width, y: y * box.height }, modifiers });
  }

  async drag(from: [number, number], to: [number, number]) {
    const box = await this.box();
    const point = ([x, y]: [number, number]) => [box.x + x * box.width, box.y + y * box.height] as const;
    await this.page.mouse.move(...point(from));
    await this.page.mouse.down();
    await this.page.mouse.move(...point(to), { steps: 5 });
    await this.page.mouse.up();
  }
}

/** Cada teste recebe o editor aberto e falha se a página gerar um erro. */
export const test = base.extend<{ editor: Editor }>({
  editor: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // Não usa a pasta do teste: o nome dela tem acentos, e sem um locale UTF-8
    // o Chromium não abre esse caminho.
    const folder = mkdtempSync(join(tmpdir(), "esth-"));
    const editor = new Editor(page, folder);
    await editor.open();
    await use(editor);
    rmSync(folder, { recursive: true });
    expect(errors, "erros de JavaScript na página").toEqual([]);
  },
});

export { expect };
