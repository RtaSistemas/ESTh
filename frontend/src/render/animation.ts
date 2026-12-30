// GIF and Lottie animations as ES-DE plays them (GIFAnimComponent.cpp and
// LottieAnimComponent.cpp).

import type { Pair } from "./image";

export interface Animation {
  /** Original size, which gives the ratio. */
  size: Pair;
  frames: number;
  /** Milliseconds for each frame, at speed 1. */
  frameTime: number;
  /** A vector file has no pixels of its own. */
  isVector: boolean;
  /** The canvas is used again: draw it before the next call. *size* counts only for a vector file. */
  draw(frame: number, size: Pair): HTMLCanvasElement;
}

export interface Playback {
  speed: number;
  direction: string;
  /** 0 = without end. */
  iterations: number;
}

/** The frame on the screen *elapsed* milliseconds after the start. */
export function frameAt(elapsed: number, { frames, frameTime }: Pick<Animation, "frames" | "frameTime">, playback: Playback): number {
  if (frames < 2) return 0;
  const last = frames - 1;
  const { direction } = playback;
  const isAlternate = direction.startsWith("alternate");
  const startsBackwards = direction === "reverse" || direction === "alternateReverse";
  // ES-DE uses complete milliseconds, and cannot show more than one frame for each screen refresh.
  const step = Math.floor(elapsed / Math.max(1000 / 60, Math.floor(frameTime / playback.speed)));

  // Each pass after the first one of an alternate animation starts at the second frame:
  // the frame at the turn is not repeated.
  let pass = Math.floor(step / frames);
  let position = step % frames;
  if (isAlternate && step >= frames) {
    pass = 1 + Math.floor((step - frames) / last);
    position = 1 + ((step - frames) % last);
  }
  const passes = playback.iterations * (isAlternate ? 2 : 1);
  if (passes && pass >= passes) [pass, position] = [passes - 1, last]; // it stops at the end
  const isBackwards = startsBackwards !== (isAlternate && pass % 2 === 1);
  return isBackwards ? last - position : position;
}

/** Reads *url*; *path* tells the type, as in ES-DE. Fails if the file is not an animation. */
export async function loadAnimation(url: string, path: string): Promise<Animation> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`no file: ${path}`);
  if (path.endsWith(".json")) return lottie(await response.json());
  if (path.endsWith(".gif")) return gif(await response.arrayBuffer());
  throw new Error(`not a .gif or .json file: ${path}`);
}

// ── GIF ──────────────────────────────────────────────────────────────────

// 4 bytes for each pixel. A longer animation loses frames in the preview, not in the theme.
const MAX_PIXELS = 50_000_000;

async function gif(data: ArrayBuffer): Promise<Animation> {
  const { parseGIF, decompressFrame } = await import("gifuct-js");
  const parsed = parseGIF(data);
  const { width, height } = parsed.lsd;
  const pictures = parsed.frames.filter((frame) => "image" in frame);
  if (!pictures.length || !width || !height) throw new Error("no frames");

  const every = Math.ceil((pictures.length * width * height) / MAX_PIXELS);
  const kept: HTMLCanvasElement[] = [];
  const newCanvas = () => Object.assign(document.createElement("canvas"), { width, height });
  // A frame can have only the part of the image that changed.
  const canvas = newCanvas();
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const patch = document.createElement("canvas");
  let delay = 0;
  let clear: (() => void) | undefined;
  for (const [index, picture] of pictures.entries()) {
    if (index % 10 === 9) await new Promise((resume) => setTimeout(resume)); // the page continues to respond
    const frame = decompressFrame(picture, parsed.gct, true);
    const { left, top, width: w, height: h } = frame.dims;
    if (index === 0) delay = frame.delay;
    clear?.();
    clear = undefined;
    if (frame.disposalType === 2) clear = () => ctx.clearRect(left, top, w, h);
    if (frame.disposalType === 3) {
      const before = ctx.getImageData(0, 0, width, height);
      clear = () => ctx.putImageData(before, 0, 0);
    }
    if (w && h) {
      Object.assign(patch, { width: w, height: h });
      patch.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(frame.patch), w, h), 0, 0);
      ctx.drawImage(patch, left, top);
    }
    if (index % every === 0) {
      const copy = newCanvas();
      copy.getContext("2d")!.drawImage(canvas, 0, 0);
      kept.push(copy);
    }
  }
  return {
    size: [width, height],
    frames: pictures.length,
    // The time of the first frame is the time of all of them.
    frameTime: delay >= 20 && delay <= 1000 ? delay : 0,
    isVector: false,
    draw: (frame) => kept[Math.floor(frame / every)],
  };
}

// ── Lottie ───────────────────────────────────────────────────────────────

/** `op` is the frame where a layer, or the file, ends. */
interface Layer {
  ty: number;
  op: number;
}

interface LottieFile {
  w: number;
  h: number;
  op: number;
  layers: Layer[];
  assets?: Array<{ p?: string; u?: string; e?: number; layers?: Layer[] }>;
  fonts?: unknown;
  chars?: unknown;
}

const EMPTY_IMAGE = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const [NULL_LAYER, TEXT_LAYER, AUDIO_LAYER] = [3, 5, 6];

/**
 * The file as ES-DE shows it. The addresses that it can have for fonts, images and sounds go
 * away: a theme must not make the browser ask a site for something. And the frame `op` is
 * part of the animation, which is not so in the library of the browser.
 */
export function asInEsDe(file: LottieFile): LottieFile {
  // Other layers can use the position of a layer, so it stays, but empty.
  const layers = (all: Layer[]) =>
    all.map(({ ty, op, ...layer }) => ({
      ...layer,
      ty: ty === TEXT_LAYER || ty === AUDIO_LAYER ? NULL_LAYER : ty,
      op: op + 1,
    }));
  return {
    ...file,
    op: file.op + 1,
    fonts: undefined,
    chars: undefined,
    layers: layers(file.layers),
    assets: file.assets?.map((asset) => ({
      ...asset,
      ...(asset.layers && { layers: layers(asset.layers) }),
      ...(asset.p !== undefined && { u: "", e: 1, p: /^data:image\//.test(asset.p) ? asset.p : EMPTY_IMAGE }),
    })),
  };
}

async function lottie(file: LottieFile): Promise<Animation> {
  if (!Array.isArray(file?.layers) || !file.w || !file.h) throw new Error("not a Lottie file");
  // This version does not run the code (expressions) that a file can have.
  const { default: player } = await import("lottie-web/build/player/lottie_light_canvas");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const item = player.loadAnimation({
    renderer: "canvas",
    loop: false,
    autoplay: false,
    animationData: asInEsDe(file),
    rendererSettings: {
      context: ctx,
      // With `true`, the library keeps the styles of the canvas in a cache that is wrong after
      // a gradient or a new size: a line becomes thin and black. `draw` clears the canvas.
      clearCanvas: false,
      preserveAspectRatio: "none", // ES-DE fills the box of the element, also with another ratio
    },
  } as Parameters<typeof player.loadAnimation>[0]);
  if (!item.isLoaded) {
    await new Promise<void>((resolve, reject) => {
      item.addEventListener("DOMLoaded", () => resolve());
      item.addEventListener("data_failed", () => reject(new Error("not a Lottie file")));
      item.addEventListener("error", () => reject(new Error("not a Lottie file")));
    });
  }
  return {
    size: [file.w, file.h],
    frames: Math.max(1, Math.floor(item.totalFrames)),
    frameTime: 1000 / (item.frameRate || 60),
    isVector: true,
    draw(frame, [width, height]) {
      const [w, h] = [Math.max(1, Math.round(width)), Math.max(1, Math.round(height))];
      if (canvas.width !== w || canvas.height !== h) {
        Object.assign(canvas, { width: w, height: h });
        item.resize();
      }
      ctx.save();
      ctx.resetTransform();
      ctx.clearRect(0, 0, w, h);
      ctx.restore();
      item.goToAndStop(frame, true);
      return canvas;
    },
  };
}
