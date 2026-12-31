// Images as ES-DE draws them (ImageComponent.cpp).

import { css, parseColor } from "./color";

export type Pair = [number, number];

export interface ImageStyle {
  color?: unknown;
  colorEnd?: unknown;
  gradientType?: unknown;
  brightness?: number;
  saturation?: number;
  dimming?: number;
  cornerRadius?: number; // pixels
  flipHorizontal?: boolean;
  flipVertical?: boolean;
  crop?: Pair; // cropPos; present = crop to fill
  tile?: { size: Pair; right: boolean; bottom: boolean };
  /** Repeats the pixels of an image that is larger than its file. */
  nearest?: boolean;
  /** Pixels: solid at the bottom, and invisible at this height. */
  fade?: number;
}

/** A canvas is a frame of an animation: the same one can have another content later. */
export type Picture = HTMLImageElement | HTMLCanvasElement;

const isFrame = (image: Picture): image is HTMLCanvasElement => !("naturalWidth" in image);

/** Original size. An SVG without dimensions has naturalWidth 0 in some browsers. */
export function sourceSize(image: Picture): Pair {
  if (isFrame(image)) return [image.width, image.height];
  return [image.naturalWidth || 1, image.naturalHeight || 1];
}

const isVector = (image: Picture) => !isFrame(image) && /^data:image\/svg|\.svg$/i.test(image.src);

/** Shown with more pixels than the file has. ES-DE makes an SVG again at each size. */
export function isLarger(image: Picture, [width, height]: Pair): boolean {
  const [w, h] = sourceSize(image);
  // The GPU counts it as larger only if no axis becomes smaller. Half a pixel is a rounding.
  return !isVector(image) && width >= w - 0.5 && height >= h - 0.5 && (width > w + 0.5 || height > h + 0.5);
}

const plain = new WeakMap<HTMLImageElement, boolean>();

/** One color only, as in the small files that a theme stretches to make a color area. */
export function isOneColor(image: HTMLImageElement): boolean {
  let known = plain.get(image);
  if (known === undefined) {
    const [width, height] = sourceSize(image);
    known = width * height <= 128 * 128;
    if (known) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const pixels = new Uint32Array(ctx.getImageData(0, 0, width, height).data.buffer);
      known = pixels.every((pixel) => pixel === pixels[0]);
    }
    plain.set(image, known);
  }
  return known;
}

/** The image with the pixels of the ES-DE screen, each one from the nearest pixel of the file. */
function enlarged(image: Picture, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** `size` with one axis at zero: the other comes from the ratio of the image. */
export function fitAxis([width, height]: Pair, [w, h]: Pair): Pair {
  if (!width && !height) return [w, h];
  if (!width) return [(height / h) * w, height];
  if (!height) return [width, (width / w) * h];
  return [width, height];
}

/** `maxSize`: the largest size that fits, in the ratio of the image. */
export function fitInside([maxWidth, maxHeight]: Pair, [w, h]: Pair): Pair {
  const scale = Math.min(maxWidth / w, maxHeight / h);
  return [w * scale, h * scale];
}

// A full screen at 200% has 8 million pixels, of 4 bytes each: the limit is the
// total size and not the number of images.
const MAX_CACHE_PIXELS = 64_000_000;
const cache = new Map<string, HTMLCanvasElement>(); // the last one used is at the end
let cachedPixels = 0;

function keep(key: string, result: HTMLCanvasElement) {
  cache.set(key, result);
  cachedPixels += result.width * result.height;
  for (const [oldest, { width, height }] of cache) {
    if (cachedPixels <= MAX_CACHE_PIXELS || oldest === key) break;
    cache.delete(oldest);
    cachedPixels -= width * height;
  }
}

const ids = new WeakMap<HTMLImageElement, number>();
let nextId = 1;

function idOf(image: HTMLImageElement): number {
  let id = ids.get(image);
  if (!id) ids.set(image, (id = nextId++));
  return id;
}

function isPlain(style: ImageStyle): boolean {
  const color = parseColor(style.color ?? "FFFFFFFF");
  return (
    color.rgb === "#ffffff" && color.alpha === 1 && !style.colorEnd &&
    !style.brightness && (style.saturation ?? 1) === 1 && (style.dimming ?? 1) === 1 &&
    !style.cornerRadius && !style.flipHorizontal && !style.flipVertical && !style.crop && !style.tile && !style.nearest && !style.fade
  );
}

export function drawImage(
  ctx: CanvasRenderingContext2D,
  image: Picture,
  x: number,
  y: number,
  width: number,
  height: number,
  style: ImageStyle = {}
) {
  if (width <= 0 || height <= 0) return;
  if (style.nearest && !style.crop && !style.tile && !isLarger(image, [width, height])) style = { ...style, nearest: false };
  if (isPlain(style)) {
    ctx.drawImage(image, x, y, width, height);
    return;
  }
  // The result is made separately, at the scale of the screen, and kept: dragging
  // one element draws all the others again.
  const { a, b } = ctx.getTransform();
  const scale = Math.min(4, Math.hypot(a, b) || 1);
  if (isFrame(image)) {
    ctx.drawImage(render(image, width, height, scale, style), x, y, width, height);
    return;
  }
  const key = JSON.stringify([idOf(image), width, height, scale, style]);
  let result = cache.get(key);
  if (result) {
    cache.delete(key);
    cache.set(key, result);
  } else {
    result = render(image, width, height, scale, style);
    keep(key, result);
  }
  ctx.drawImage(result, x, y, width, height);
}

function render(
  image: Picture,
  width: number,
  height: number,
  scale: number,
  style: ImageStyle
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const isShaded = !!style.brightness || (style.saturation ?? 1) !== 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: isShaded })!;
  ctx.scale(canvas.width / width, canvas.height / height);

  if (!isShaded && (style.dimming ?? 1) !== 1) ctx.filter = `brightness(${style.dimming})`;

  ctx.save();
  if (style.cornerRadius) {
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, Math.min(style.cornerRadius, width / 2, height / 2));
    ctx.clip();
  }
  if (style.flipHorizontal || style.flipVertical) {
    ctx.translate(style.flipHorizontal ? width : 0, style.flipVertical ? height : 0);
    ctx.scale(style.flipHorizontal ? -1 : 1, style.flipVertical ? -1 : 1);
  }
  const [w, h] = sourceSize(image);
  if (style.tile) {
    drawTiles(ctx, image, width, height, style.tile);
  } else if (style.crop) {
    const fill = Math.max(width / w, height / h);
    const source = style.nearest && isLarger(image, [w * fill, h * fill]) ? enlarged(image, w * fill, h * fill) : image;
    ctx.drawImage(source, (width - w * fill) * style.crop[0], (height - h * fill) * style.crop[1], w * fill, h * fill);
  } else {
    ctx.drawImage(style.nearest ? enlarged(image, width, height) : image, 0, 0, width, height);
  }
  ctx.restore();
  ctx.filter = "none";

  if (isShaded) shade(ctx, style);
  else tint(ctx, width, height, style);
  if (style.fade) {
    const mask = ctx.createLinearGradient(0, height, 0, height - style.fade);
    mask.addColorStop(0, "#000000ff");
    mask.addColorStop(1, "#00000000");
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, width, height);
  }
  return canvas;
}

/**
 * Brightness and saturation, with the calculations of core.glsl: a brightness adds the same to
 * each color, and nothing is cut before the multiplication by the color of the element.
 */
function shade(ctx: CanvasRenderingContext2D, style: ImageStyle) {
  const { width, height } = ctx.canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const { data } = image;
  const add = 0.3 * 255 * Math.min(2, Math.max(-2, style.brightness ?? 0));
  const saturation = Math.min(1, Math.max(0, style.saturation ?? 1));
  const start = channels(style.color ?? "FFFFFFFF");
  const end = style.colorEnd ? channels(style.colorEnd) : start;
  const dimming = style.dimming ?? 1;
  const vertical = style.gradientType === "vertical";
  const steps = vertical ? height : width;
  // The color of each row or column, so that a pixel only multiplies.
  const factors = new Float32Array(steps * 4);
  for (let step = 0; step < steps; step++) {
    const part = (step + 0.5) / steps;
    for (let channel = 0; channel < 4; channel++) {
      const value = start[channel] + (end[channel] - start[channel]) * part;
      factors[step * 4 + channel] = channel < 3 ? value * dimming : value;
    }
  }
  for (let y = 0, at = 0; y < height; y++) {
    for (let x = 0; x < width; x++, at += 4) {
      if (!data[at + 3]) continue;
      const red = data[at] + add;
      const green = data[at + 1] + add;
      const blue = data[at + 2] + add;
      const gray = (0.299 * red + 0.587 * green + 0.114 * blue) * (1 - saturation);
      const step = (vertical ? y : x) * 4;
      // The array of a canvas rounds, and cuts at 0 and 255.
      data[at] = (gray + red * saturation) * factors[step];
      data[at + 1] = (gray + green * saturation) * factors[step + 1];
      data[at + 2] = (gray + blue * saturation) * factors[step + 2];
      data[at + 3] *= factors[step + 3];
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** RRGGBBAA as four numbers from 0 to 1. */
function channels(value: unknown): number[] {
  const { rgb, alpha } = parseColor(value);
  return [...[1, 3, 5].map((at) => parseInt(rgb.slice(at, at + 2), 16) / 255), alpha];
}

/** Multiplies each pixel by the color, without painting what is transparent. */
function tint(ctx: CanvasRenderingContext2D, width: number, height: number, style: ImageStyle) {
  const start = parseColor(style.color ?? "FFFFFFFF");
  const end = style.colorEnd ? parseColor(style.colorEnd) : start;
  const fill = (from: string, to: string) => {
    if (from === to) return from;
    const vertical = style.gradientType === "vertical";
    const gradient = ctx.createLinearGradient(0, 0, vertical ? 0 : width, vertical ? height : 0);
    gradient.addColorStop(0, from);
    gradient.addColorStop(1, to);
    return gradient;
  };
  if (start.rgb !== "#ffffff" || end.rgb !== "#ffffff") {
    const shape = document.createElement("canvas");
    shape.width = ctx.canvas.width;
    shape.height = ctx.canvas.height;
    shape.getContext("2d")!.drawImage(ctx.canvas, 0, 0);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = fill(start.rgb, end.rgb);
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(shape, 0, 0, width, height);
  }
  if (start.alpha < 1 || end.alpha < 1) {
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = fill(css({ rgb: "#000000", alpha: start.alpha }), css({ rgb: "#000000", alpha: end.alpha }));
    ctx.fillRect(0, 0, width, height);
  }
  ctx.globalCompositeOperation = "source-over";
}

function drawTiles(
  ctx: CanvasRenderingContext2D,
  image: Picture,
  width: number,
  height: number,
  { size: [w, h], right, bottom }: NonNullable<ImageStyle["tile"]>
) {
  // Images of 1 pixel would cover the screen with millions of copies: one is
  // stretched, which gives the same drawing.
  if (sourceSize(image)[0] === 1 && sourceSize(image)[1] === 1) {
    ctx.drawImage(image, 0, 0, width, height);
    return;
  }
  const tile = document.createElement("canvas");
  const { a } = ctx.getTransform();
  tile.width = Math.max(1, Math.round(w * a));
  tile.height = Math.max(1, Math.round(h * a));
  tile.getContext("2d")!.drawImage(image, 0, 0, tile.width, tile.height);
  const pattern = ctx.createPattern(tile, "repeat")!;
  pattern.setTransform(
    new DOMMatrix([w / tile.width, 0, 0, h / tile.height, right ? width % w : 0, bottom ? height % h : 0])
  );
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
}
