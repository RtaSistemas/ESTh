import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { test as base, expect, type Page } from "@playwright/test";

export type Rgba = [number, number, number, number];

export const RED: Rgba = [255, 0, 0, 255];
export const BLUE: Rgba = [0, 0, 255, 255];

/** A PNG of one line, with one pixel of each color: the canvas stretches it, and the color tells where the image is. */
export function png(...pixels: Rgba[]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(pixels.length, 0);
  header.writeUInt32BE(1, 4);
  header.set([8, 6], 8); // 8 bits for each channel, RGBA
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from([0, ...pixels.flat()]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// Short and unequal: at the usual 1 s, the test can see the same part of an animation each time.
const INTERVALS = Array.from({ length: 100 }, (_, i) => 50 + ((i * 37) % 100));

/** The editor open in the browser. Canvas positions are fractions, as in ES-DE. */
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
    return this.page.getByRole("button", { name: "Undo" });
  }

  async open() {
    await this.page.goto("/");
    await expect(this.page.getByRole("heading", { name: "What do you want to do?" })).toBeVisible();
  }

  private async importFile(button: string, name: string, content: string) {
    await this.page
      .locator("label.file-btn", { hasText: button })
      .locator("input")
      .setInputFiles({ name, mimeType: "text/xml", buffer: Buffer.from(content) });
  }

  /** Imports and waits for the arrival. */
  async importTheme(xml: string) {
    const arrival = this.page.waitForResponse(/\/theme\/parse$/);
    await this.importFile("Import theme.xml", "theme.xml", xml);
    await arrival;
    await expect(this.page.getByText("Theme without a folder")).toBeVisible();
    await expect(this.canvas).toBeVisible();
  }

  importInvalidTheme(xml: string) {
    return this.importFile("Import theme.xml", "theme.xml", xml);
  }

  importCapabilities(xml: string) {
    return this.importFile("Import capabilities.xml", "capabilities.xml", xml);
  }

  importVariables(xml: string) {
    return this.importFile("Import variables", "colors.xml", xml);
  }

  async importAssets(files: Record<string, Buffer>) {
    const root = join(this.folder, "my-theme");
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    await this.page
      .locator("label.file-btn", { hasText: "Import assets folder" })
      .locator("input")
      .setInputFiles(root);
  }

  /** Writes the files in a new folder and opens it. */
  async openFolder(files: Record<string, string | Buffer>): Promise<string> {
    const folder = join(this.folder, "theme");
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, name)), { recursive: true });
      writeFileSync(join(folder, name), content);
    }
    await this.chooseFolder();
    await this.page.getByLabel("Folder path").fill(folder);
    await this.page.getByRole("button", { name: "Go", exact: true }).click();
    await this.page.getByRole("button", { name: "Open this theme" }).click();
    await expect(this.page.locator(".folder-status")).toContainText("theme");
    return folder;
  }

  /** The window to open a folder: from the start screen, or from the menu. */
  async chooseFolder() {
    if (await this.canvas.isVisible()) await this.openMenu();
    await this.page.getByRole("button", { name: "Open theme folder" }).click();
  }

  openMenu() {
    return this.page.locator(".menu > summary").click();
  }

  /** The line of an element in the list. */
  row(name: string) {
    return this.page.locator(".element-row", { has: this.page.locator(`.element-name:text-is("${name}")`) });
  }

  async exportTheme(): Promise<string> {
    const seen = this.dialogs.length;
    await this.openMenu();
    const [download] = await Promise.all([
      this.page.waitForEvent("download").catch(() => null),
      this.page.getByRole("button", { name: "Export theme.xml" }).click(),
    ]);
    if (!download) throw new Error(`No export: ${this.dialogs.slice(seen).join() || "no message"}`);
    return readFileSync(await download.path(), "utf8");
  }

  async addElement(type: string) {
    await this.page.getByRole("button", { name: "Add element" }).click();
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

  /** Opens the list with the properties that are not among the usual ones. */
  moreProperties() {
    return this.page.getByRole("button", { name: /^More properties/ }).click();
  }

  /** Opens the explanation of a property: the commands for its value are there. */
  about(name: string) {
    return this.page.getByRole("button", { name: `About ${name}`, exact: true }).click();
  }

  /** Color drawn at a point of the canvas (without the page background). */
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

  /** Waits for the color: the images load after the first drawing. */
  async expectPixel(x: number, y: number, color: Rgba) {
    await expect.poll(() => this.pixel(x, y), { message: `color at ${x} ${y}`, intervals: INTERVALS }).toEqual(color);
  }

  expectEmpty(x: number, y: number) {
    return this.expectPixel(x, y, [0, 0, 0, 0]);
  }

  /** Waits for the canvas: it goes away while the theme of a folder is built. */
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

/** Each test gets the open editor and fails if the page makes an error. */
export const test = base.extend<{ editor: Editor }>({
  editor: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // Not the folder of the test: its name can have characters that Chromium cannot
    // open without a UTF-8 locale.
    const folder = mkdtempSync(join(tmpdir(), "esth-"));
    const editor = new Editor(page, folder);
    await editor.open();
    await use(editor);
    rmSync(folder, { recursive: true });
    expect(errors, "JavaScript errors in the page").toEqual([]);
  },
});

export { expect };
