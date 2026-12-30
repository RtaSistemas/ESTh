import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { drawImage } from "../src/render/image";

// jsdom has no canvas: only the number of images made matters here.
let made = 0;
const context = () =>
  new Proxy({}, { get: (_, name) => () => (name === "getTransform" ? { a: 1, b: 0 } : undefined), set: () => true }) as
    unknown as CanvasRenderingContext2D;
const picture = () => ({ naturalWidth: 10, naturalHeight: 10 }) as HTMLImageElement;

beforeEach(() => {
  made = 0;
  vi.spyOn(document, "createElement").mockImplementation(() => {
    made++;
    return { width: 0, height: 0, getContext: () => context() } as unknown as HTMLCanvasElement;
  });
});
afterEach(() => vi.restoreAllMocks());

const draw = (image: HTMLImageElement, size: number) =>
  drawImage(context(), image, 0, 0, size, size, { cornerRadius: 5 });

test("the images kept have a limit in size, and the ones in use stay", () => {
  const [used, old] = [picture(), picture()];
  draw(used, 1000);
  draw(old, 1000);
  for (let each = 0; each < 10; each++) {
    draw(picture(), 3000); // 9 million pixels
    draw(used, 1000);
  }
  expect(made).toBe(12);
  draw(old, 1000);
  expect(made).toBe(13);
});

test("one image larger than the limit is still kept", () => {
  const image = picture();
  draw(image, 9000);
  draw(image, 9000);
  expect(made).toBe(1);
});
