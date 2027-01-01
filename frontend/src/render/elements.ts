// Drawing of each element type, with the calculations of the ES-DE code
// (CarouselComponent, GridComponent, TextListComponent...). All in pixels of the
// reference screen; the element starts at 0,0.

import type { ThemeElement, ViewName } from "../schema/types";
import { carouselLayout } from "./carousel";
import { css, parseColor } from "./color";
import { frameAt, type Animation } from "./animation";
import { GAMEPAD, STAR } from "./iconFont";
import { drawImage, fitAxis, fitInside, isLarger, isOneColor, sourceSize, type ImageStyle, type Pair } from "./image";
import {
  clockText,
  dateText,
  FAVORITES,
  GAMES,
  CONTROLLER_ART,
  artOf,
  HELP,
  metadata,
  RATING,
  systemData,
  type SampleSystem,
} from "./sample";
import { changeCase, drawLines, layoutText, measureWith, type Scroll, type TextStyle } from "./text";

export interface SystemEntry {
  name: string;
  image: string | null;
  text: string;
}

export interface Scene {
  view: ViewName;
  reference: Pair;
  system: SampleSystem;
  /** List of the `system` view; the chosen one is in the middle. */
  systemEntries: SystemEntry[];
  /** null: it does not exist or did not load yet. */
  image(path: string): HTMLImageElement | null;
  /** The art of a sample game. null: it did not load yet. */
  sample(art: string): HTMLImageElement | null;
  /** null: it does not exist, is not an animation, or did not load yet. */
  animation(path: string): Animation | null;
  /** Milliseconds since the animations started; null while they do not play. */
  time(): number | null;
  /** CSS name of the font; without it, a common font of the computer. */
  font(path: string): string;
  /** Also shows what is empty, to have something to edit. */
  placeholders: boolean;
}

/** Element with the defaults of the schema already filled in. */
export type Drawable = ThemeElement & { icons?: Record<string, string> };

/** Without `size` or a content that gives a size. */
const UNKNOWN_SIZE: Pair = [0.2, 0.1];

type Ctx = CanvasRenderingContext2D;
type Props = Record<string, unknown>;

const num = (props: Props, name: string, fallback = 0) =>
  typeof props[name] === "number" ? (props[name] as number) : fallback;
const str = (props: Props, name: string) => (typeof props[name] === "string" ? (props[name] as string) : "");
const pair = (props: Props, name: string): Pair | null =>
  Array.isArray(props[name]) ? (props[name] as Pair) : null;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const scaled = (value: Pair, [w, h]: Pair): Pair => [value[0] * w, value[1] * h];
const words = (value: string) => value.split(/[\s,]+/).filter(Boolean);

// ── Game media ───────────────────────────────────────────────────────────

// Common ratio of each type, for the sample games and the types without art.
const MEDIA_SHAPE: Record<string, Pair> = {
  marquee: [400, 150],
  cover: [300, 400],
  backcover: [300, 400],
  "3dbox": [333, 520],
  physicalmedia: [480, 323],
  fanart: [640, 360],
};
const mediaShape = (type: string): Pair => MEDIA_SHAPE[words(type)[0]] ?? [400, 300];

function drawMedia(ctx: Ctx, x: number, y: number, [width, height]: Pair, label: string, radius = 0, dimming = 1, fade?: number) {
  if (fade) {
    const { a, b } = ctx.getTransform();
    const scale = Math.hypot(a, b) || 1;
    const copy = document.createElement("canvas");
    copy.width = Math.max(1, Math.round(width * scale));
    copy.height = Math.max(1, Math.round(height * scale));
    const inside = copy.getContext("2d")!;
    inside.scale(copy.width / width, copy.height / height);
    drawMedia(inside, 0, 0, [width, height], label, radius, dimming);
    drawImage(ctx, copy, x, y, width, height, { fade });
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, Math.max(0, Math.min(radius, width / 2, height / 2)));
  ctx.fillStyle = "#6b7488";
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = "#a9b1c6";
  ctx.lineWidth = 4;
  ctx.stroke();
  const size = Math.min(height * 0.3, width / Math.max(4, label.length * 0.6), 40);
  ctx.font = `${size}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, x + width / 2, y + height / 2);
  if (dimming < 1) {
    ctx.fillStyle = `rgba(0, 0, 0, ${1 - dimming})`;
    ctx.fillRect(x, y, width, height);
  }
  ctx.restore();
}

// ── Size ───────────────────────────────────────────────────────────────

/** Size in pixels, as ES-DE calculates it from the content. */
export function elementSize(element: Drawable, scene: Scene): Pair {
  const props = element.properties;
  const size = pair(props, "size");
  // A negative axis has no meaning in ES-DE: it counts as not defined.
  const pixels = size && scaled([Math.max(0, size[0]), Math.max(0, size[1])], scene.reference);
  const unknown = scaled(UNKNOWN_SIZE, scene.reference);
  switch (element.type) {
    case "image":
    case "video": {
      const source = pictureOf(element, scene)?.size;
      const max = pair(props, "maxSize");
      const crop = pair(props, "cropSize");
      if (pixels) {
        if (pixels[0] && pixels[1]) return pixels;
        return source ? fitAxis(pixels, source) : [pixels[0] || pixels[1], pixels[1] || pixels[0]];
      }
      if (max) {
        const limit = scaled(max, scene.reference);
        return source ? fitInside(limit, source) : limit;
      }
      if (crop) return scaled(crop, scene.reference);
      return source ?? unknown;
    }
    case "animation": {
      const source = scene.animation(str(props, "path"))?.size;
      const max = pair(props, "maxSize");
      const [width, height] = pixels ?? (max ? scaled(max, scene.reference) : scaled([0.2, 0.2], scene.reference));
      if (!source) return [width || height, height || width];
      // ES-DE removes the fraction of a pixel.
      const [w, h] = !pixels && max ? fitInside([width, height], source) : fitAxis([width, height], source);
      return [Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h))];
    }
    case "text":
    case "datetime":
    case "gamelistinfo":
    case "clock": {
      // Without size, ES-DE uses one line with the size of the text. In the file
      // mode, the box is only there to have something to edit.
      if (!size && scene.placeholders && element.type !== "clock") return unknown;
      const { width, height } = layoutOf(element, pixels ?? [0, 0], scene).layout;
      return [Math.max(width, 1), height];
    }
    case "rating": {
      const [width, height] = pixels ?? [0, 0];
      // The ratio of the theme's own image, and not always a square.
      const image = str(props, "filledPath") ? scene.image(str(props, "filledPath")) : null;
      const [w, h] = image ? sourceSize(image) : [1, 1];
      return height || !width ? [height * (w / h) * 5, height] : [width, (width * h) / w / 5];
    }
    case "helpsystem":
      return helpLayout(element, scene).size;
    case "systemstatus":
      return statusLayout(element, scene).size;
    default:
      return pixels ?? unknown;
  }
}

/** Not on the screen: the editor does not show the menu of ES-DE. */
export const isHidden = ({ properties }: Drawable) =>
  properties.visible === false || properties.scope === "menu" || properties.scope === "none";

export function drawElement(ctx: Ctx, element: Drawable, size: Pair, scene: Scene) {
  if (isHidden(element)) return;
  ctx.save();
  // The opacity of a help bar does not include its background.
  if (element.type !== "helpsystem") ctx.globalAlpha *= num(element.properties, "opacity", 1);
  DRAW[element.type]?.(ctx, element, size, scene);
  ctx.restore();
}

const DRAW: Record<string, (ctx: Ctx, element: Drawable, size: Pair, scene: Scene) => void> = {
  image: drawPicture,
  video: drawPicture,
  animation: drawAnimation,
  text: drawText,
  datetime: drawText,
  gamelistinfo: drawText,
  clock: drawText,
  carousel: drawCarousel,
  grid: drawGrid,
  textlist: drawTextlist,
  rating: drawRating,
  badges: drawBadges,
  helpsystem: drawHelp,
  systemstatus: drawStatus,
};

// ── image, video ─────────────────────────────────────────────────────────

/** What an image/video shows: a file of the theme or the media of a game. */
function pictureOf(element: Drawable, scene: Scene): { image: HTMLImageElement | null; size: Pair; isSample?: boolean } | null {
  const props = element.properties;
  const path = str(props, "path");
  if (element.type === "image" && path) {
    const image = scene.image(path);
    return image && { image, size: sourceSize(image) };
  }
  // With imageType, the sample game has the media, so `default` does not appear.
  const imageType = str(props, "imageType");
  if (imageType) {
    const art = artOf(imageType, 0);
    const image = art ? scene.sample(art) : null;
    return { image, size: image ? sourceSize(image) : mediaShape(imageType), isSample: true };
  }
  const fallback = str(props, "defaultImage") || str(props, "default");
  const image = fallback ? scene.image(fallback) : null;
  if (image) return { image, size: sourceSize(image) };
  if (element.type !== "video" || fallback) return null;
  // The video of the game: a picture of it. A video of the theme stays a box.
  const isOfGame = scene.view === "gamelist" && !path;
  return { image: isOfGame ? scene.sample(artOf("screenshot", 0)!) : null, size: [400, 300], isSample: true };
}

/** ES-DE does not show an image without one of these, although it knows the size of the file. */
export const hasNoSize = ({ type, properties }: Drawable) =>
  type === "image" && !["size", "maxSize", "cropSize"].some((name) => pair(properties, name)?.some(Boolean));

/** `interpolation`: without a value, only an image with an oblique rotation is smooth. */
const isNearest = (props: Drawable["properties"]) =>
  (str(props, "interpolation") || (num(props, "rotation") % 90 ? "linear" : "nearest")) === "nearest";

/** ES-DE shows hard edges: the image is larger than its file, and nothing makes it smooth. */
export function hasHardEdges(element: Drawable, scene: Scene): boolean {
  const props = element.properties;
  if (element.type !== "image" || props.tile === true || !isNearest(props)) return false;
  const picture = pictureOf(element, scene);
  const image = picture?.image;
  // The images of the user have another size than those of the sample game.
  if (!image || picture.isSample || isOneColor(image)) return false;
  const [width, height] = elementSize(element, scene);
  const [w, h] = sourceSize(image);
  // A cropped image fills the area: its real size comes from its ratio.
  const isCrop = !pair(props, "size") && !pair(props, "maxSize") && pair(props, "cropSize");
  const fill = Math.max(width / w, height / h);
  return isLarger(image, isCrop ? [w * fill, h * fill] : [width, height]);
}

const colorsOf = (props: Props): ImageStyle => ({
  color: props.color,
  colorEnd: props.colorEnd,
  gradientType: props.gradientType,
  brightness: num(props, "brightness"),
  saturation: num(props, "saturation", 1),
});

function drawPicture(ctx: Ctx, element: Drawable, [width, height]: Pair, scene: Scene) {
  const props = element.properties;
  const picture = pictureOf(element, scene);
  if (!picture || (hasNoSize(element) && !scene.placeholders)) return;
  const cornerRadius =
    num(props, element.type === "video" ? "imageCornerRadius" : "cornerRadius") * scene.reference[0];
  if (!picture.image) {
    const label = words(str(props, "imageType"))[0] ?? "video";
    drawMedia(ctx, 0, 0, [width, height], label, cornerRadius);
    return;
  }
  const style: ImageStyle = {
    ...colorsOf(props),
    cornerRadius,
    flipHorizontal: props.flipHorizontal === true,
    flipVertical: props.flipVertical === true,
    nearest: picture.isSample ? props.interpolation === "nearest" : isNearest(props),
  };
  if (!pair(props, "size") && !pair(props, "maxSize") && pair(props, "cropSize")) {
    style.crop = pair(props, "cropPos") ?? [0.5, 0.5];
  }
  if (props.tile === true) {
    const tileSize = scaled(pair(props, "tileSize") ?? [0, 0], scene.reference);
    style.tile = {
      size: fitAxis(tileSize, picture.size),
      right: props.tileHorizontalAlignment === "right",
      bottom: props.tileVerticalAlignment !== "top",
    };
  }
  drawImage(ctx, picture.image, 0, 0, width, height, style);
}

function drawAnimation(ctx: Ctx, { properties: props }: Drawable, [width, height]: Pair, scene: Scene) {
  const animation = scene.animation(str(props, "path"));
  if (!animation) return;
  const time = scene.time();
  // The first and the last frame are often empty.
  const frame = time === null ? Math.floor(animation.frames / 2) : frameAt(time, animation, {
    speed: num(props, "speed", 1),
    direction: str(props, "direction"),
    iterations: num(props, "iterationCount"),
  });
  const factor = num(props, "scaleFactor", 1);
  drawImage(ctx, animation.draw(frame, [width * factor, height * factor]), 0, 0, width, height, {
    ...colorsOf(props),
    cornerRadius: num(props, "cornerRadius") * scene.reference[0],
    nearest: isNearest(props),
  });
}

// ── text, datetime, gamelistinfo, clock ──────────────────────────────────

function contentOf(element: Drawable, scene: Scene): string {
  const props = element.properties;
  const field = str(props, "metadata");
  switch (element.type) {
    case "datetime":
      return dateText(field, str(props, "format"), props.displayRelative as boolean | null);
    case "clock":
      return clockText(str(props, "format"));
    case "gamelistinfo":
      return `${GAMEPAD} ${GAMES.length}  ${STAR} ${FAVORITES}`;
  }
  let text = str(props, "text");
  if (field) text = metadata(field, scene.system) || str(props, "defaultValue").replace(/^:space:$/, " ");
  else if (str(props, "systemdata")) text = systemData(str(props, "systemdata"), scene.system);
  return text || (scene.placeholders ? element.name : "");
}

function styleOf(props: Props, scene: Scene, spacing = 1.5): TextStyle {
  return {
    family: scene.font(str(props, "fontPath")),
    // On a vertical screen, the size comes from the width.
    size: num(props, "fontSize", 0.045) * Math.min(...scene.reference),
    lineSpacing: num(props, "lineSpacing", spacing),
    align: (str(props, "horizontalAlignment") || "left") as TextStyle["align"],
    verticalAlign: (str(props, "verticalAlignment") || "center") as TextStyle["verticalAlign"],
  };
}

/** A text moves in its box if the theme asks for it; a description does it by default. */
function scrollOf({ type, properties: props }: Drawable): Scroll | undefined {
  if (type !== "text") return undefined;
  const asked = props.container as boolean | null | undefined;
  if (!(asked ?? props.metadata === "description")) return undefined;
  if (asked && props.containerType === "horizontal") return "horizontal";
  // The number of games can only move to the side.
  if (str(props, "systemdata").startsWith("gamecount")) return undefined;
  return props.containerVerticalSnap === false ? "verticalNoSnap" : "vertical";
}

function layoutOf(element: Drawable, size: Pair, scene: Scene) {
  const props = element.properties;
  const style = styleOf(props, scene, element.type === "clock" ? 1 : 1.5);
  const text = changeCase(contentOf(element, scene), props.letterCase);
  const box: Pair = [Math.round(size[0]), Math.round(size[1])];
  return { text, style, layout: layoutText(text, box, style, measureWith(style), scrollOf(element)) };
}

function drawText(ctx: Ctx, element: Drawable, [width, height]: Pair, scene: Scene) {
  const props = element.properties;
  const size = pair(props, "size");
  const { text, style, layout } = layoutOf(element, size ? scaled(size, scene.reference) : [0, 0], scene);
  const [left, right] = pair(props, "backgroundMargins") ?? [0, 0];
  const [refW] = scene.reference;
  if (!text) return; // no text, no background; but a theme can use &#160; to make a color area
  if (element.type === "clock") fillPadded(ctx, 0, width, height, props, scene);
  else {
    const [top, bottom] = layout.visible ?? [0, height];
    fillBox(ctx, -left * refW, top, width + (left + right) * refW, bottom - top, props.backgroundColor,
      num(props, "backgroundCornerRadius") * refW);
  }
  drawLines(ctx, layout, { x: 0, y: 0, width, height }, style, css(parseColor(props.color)));
}

/** The second color of a rectangle, and its direction. */
interface Gradient {
  end: unknown;
  vertical: boolean;
}

/** `backgroundColorEnd` and `backgroundGradientType`, for the prefix `background`. */
const gradientOf = (props: Props, prefix: string): Gradient => ({
  end: props[prefix ? `${prefix}ColorEnd` : "colorEnd"],
  vertical: props[prefix ? `${prefix}GradientType` : "gradientType"] === "vertical",
});

function fillBox(
  ctx: Ctx, x: number, y: number, width: number, height: number, color: unknown, radius = 0, gradient?: Gradient
) {
  const start = parseColor(color);
  const end = gradient?.end ? parseColor(gradient.end) : start;
  if (!color || !(start.alpha || end.alpha)) return;
  if (gradient?.end) {
    const fill = ctx.createLinearGradient(x, y, gradient.vertical ? x : x + width, gradient.vertical ? y + height : y);
    fill.addColorStop(0, css(start));
    fill.addColorStop(1, css(end));
    ctx.fillStyle = fill;
  } else ctx.fillStyle = css(start);
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, Math.max(0, Math.min(radius, width / 2, height / 2)));
  ctx.fill();
}

/** The background of `helpsystem`, `clock` and `systemstatus`: the padding is outside the element. */
function fillPadded(ctx: Ctx, x: number, width: number, height: number, props: Props, scene: Scene) {
  const [refW, refH] = scene.reference;
  const [left, right] = pair(props, "backgroundHorizontalPadding") ?? [0, 0];
  const [top, bottom] = pair(props, "backgroundVerticalPadding") ?? [0, 0];
  fillBox(ctx, x - left * refW, -top * refH, width + (left + right) * refW, height + (top + bottom) * refH,
    props.backgroundColor, num(props, "backgroundCornerRadius") * refW, gradientOf(props, "background"));
}

// ── Carousel and grid items ──────────────────────────────────────────────

interface Entry {
  name: string;
  image: string;
  /** Media type, when the item is a game. */
  media: string;
  /** The art of a sample game. */
  art?: string | null;
}

/** The item *offset* positions after the selected one. The list goes around. */
function entryAt(offset: number, props: Props, scene: Scene): Entry {
  if (scene.view === "system") {
    const entries = scene.systemEntries;
    if (!entries.length) {
      const image = str(props, "staticImage") || str(props, "defaultImage");
      return { name: str(props, "text") || scene.system.fullName, image, media: "" };
    }
    const middle = Math.floor(entries.length / 2);
    const entry = entries[(((middle + offset) % entries.length) + entries.length) % entries.length];
    return { name: entry.text, image: entry.image ?? "", media: "" };
  }
  const game = ((offset % GAMES.length) + GAMES.length) % GAMES.length;
  const imageType = str(props, "imageType");
  const media = words(imageType)[0] ?? "";
  return { name: GAMES[game], image: "", media: media === "none" ? "" : media, art: artOf(imageType, game) };
}

/** The selected item has its own colors; what it does not have comes from the others. */
function itemColors(props: Props, selected: boolean, inCarousel: boolean): ImageStyle {
  const saturation = num(props, "imageSaturation", 1);
  const common = { color: props.imageColor, colorEnd: props.imageColorEnd, gradientType: props.imageGradientType };
  if (!selected) return { ...common, saturation: num(props, "unfocusedItemSaturation", saturation) };
  if (!props.imageSelectedColor && !props.imageSelectedColorEnd) return { ...common, saturation };
  return {
    // With only a second color, a carousel starts with white, and not with the color of the others.
    color: props.imageSelectedColor || (inCarousel ? undefined : props.imageColor),
    // A color of the selected item without a second one is a single color.
    colorEnd: props.imageSelectedColorEnd || (props.imageSelectedColor ? undefined : props.imageColorEnd),
    gradientType: props.imageSelectedGradientType,
    saturation,
  };
}

interface EntryStyle {
  /** The size of the item before `scale`. */
  box: Pair;
  scale: number;
  selected: boolean;
  /** ES-DE makes the round corners with `itemScale`, also for the items that are not selected. */
  radiusScale: number;
  /** Where the content is in the box: 0, 0.5 or 1 on each axis. */
  origin?: Pair;
  /** Only in a carousel: ES-DE also makes the letters for the selected item. */
  carouselFont?: number;
}

/** Draws an item with the center of its box at 0,0. */
function drawEntry(ctx: Ctx, entry: Entry, props: Props, scene: Scene, style: EntryStyle, reflection = false) {
  const { box, scale, selected, radiusScale, origin = [0.5, 0.5], carouselFont } = style;
  const image = entry.art ? scene.sample(entry.art) : entry.image ? scene.image(entry.image) : null;
  const dimming = selected ? 1 : num(props, "unfocusedItemDimming", 1);
  if (image || entry.media) {
    const relative = num(props, "imageRelativeScale", 1) * scale;
    const [width, height] = [box[0] * relative, box[1] * relative];
    const radius = num(props, "imageCornerRadius") * scene.reference[0] * radiusScale * scale;
    const source = image ? sourceSize(image) : mediaShape(entry.media);
    const isWhole = props.imageFit !== "fill" && props.imageFit !== "cover";
    const size: Pair = isWhole ? fitInside([width, height], source) : [width, height];
    const [x, y] = [(width - size[0]) * origin[0] - width / 2, (height - size[1]) * origin[1] - height / 2];
    if (reflection) {
      // A mirror below the image.
      ctx.translate(0, 2 * (y + size[1]));
      ctx.scale(1, -1);
      ctx.globalAlpha *= num(props, "reflectionsOpacity", 0.5);
    }
    const falloff = reflection ? num(props, "reflectionsFalloff", 1) : 0;
    const fade = falloff > 0 ? size[1] / falloff : undefined;
    if (!image) {
      drawMedia(ctx, x, y, size, entry.name, radius, dimming, fade);
      return;
    }
    drawImage(ctx, image, x, y, size[0], size[1], {
      ...itemColors(props, selected, carouselFont !== undefined),
      cornerRadius: radius,
      crop: props.imageFit === "cover" ? pair(props, "imageCropPos") ?? [0.5, 0.5] : undefined,
      brightness: num(props, "imageBrightness"),
      dimming,
      nearest: props.imageInterpolation === "nearest",
      fade,
    });
    return;
  }
  if (reflection) return;
  // In a carousel, `textRelativeScale` changes only the space of the text, and not its background.
  const relative = num(props, "textRelativeScale", 1);
  const isCarousel = carouselFont !== undefined;
  const [width, height] = isCarousel ? box : [box[0] * relative, box[1] * relative];
  ctx.scale(scale, scale);
  fillBox(ctx, -width / 2, -height / 2, width, height,
    (selected && props.textSelectedBackgroundColor) || props.textBackgroundColor,
    num(props, "textBackgroundCornerRadius") * scene.reference[0] * radiusScale);
  const text = styleOf(props, scene);
  text.size *= carouselFont ?? 1;
  text.align = (["left", "center", "right"] as const)[origin[0] * 2];
  text.verticalAlign = (["top", "center", "bottom"] as const)[origin[1] * 2];
  const area: Pair = isCarousel ? [width * relative, height * relative] : [width, height];
  const scroll = props.textHorizontalScrolling === true ? "horizontal" : undefined;
  const layout = layoutText(changeCase(entry.name, props.letterCase), area, text, measureWith(text), scroll);
  const color = (selected && props.textSelectedColor) || props.textColor;
  drawLines(ctx, layout, { x: -area[0] / 2, y: -height / 2, width: area[0], height }, text, css(parseColor(color)));
}

function clipTo(ctx: Ctx, x: number, y: number, width: number, height: number) {
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
}

function drawCarousel(ctx: Ctx, element: Drawable, size: Pair, scene: Scene) {
  const props = element.properties;
  clipTo(ctx, 0, 0, size[0], size[1]);
  fillBox(ctx, 0, 0, size[0], size[1], props.color, 0, gradientOf(props, ""));

  const { item, base, baseScale, origin, items } = carouselLayout(props, size, scene.reference);
  const reflects = props.reflections === true && !str(props, "type").match(/vertical|Wheel/);
  for (const { offset, matrix, scale } of items) {
    if (!scale) continue;
    const selected = offset === 0;
    const entry = entryAt(offset, props, scene);
    const style = { box: base, scale, selected, radiusScale: baseScale, origin, carouselFont: baseScale };
    for (const reflection of reflects ? [false, true] : [false]) {
      ctx.save();
      ctx.globalAlpha *= selected ? 1 : num(props, "unfocusedItemOpacity", 0.5);
      ctx.transform(...matrix);
      // The content grows from the point where it is aligned.
      ctx.translate(
        item[0] * origin[0] + base[0] * scale * (0.5 - origin[0]),
        item[1] * origin[1] + base[1] * scale * (0.5 - origin[1])
      );
      drawEntry(ctx, entry, props, scene, style, reflection);
      ctx.restore();
    }
  }
}

/** Rows and columns that fit, and the margin that the focused item needs to grow. */
export function gridLayout(props: Props, [width, height]: Pair, reference: Pair) {
  const [sizeX, sizeY] = pair(props, "itemSize") ?? [0.15, 0.25];
  // -1 on one axis makes a square; on both, ES-DE uses the default.
  const side = sizeX === -1 ? clamp(sizeY, 0.05, 1) * Math.min(...reference) : clamp(sizeX, 0.05, 1) * reference[0];
  const item: Pair =
    sizeX === -1 && sizeY === -1 ? scaled([0.15, 0.25], reference)
    : sizeX === -1 || sizeY === -1 ? [side, side]
    : scaled([clamp(sizeX, 0.05, 1), clamp(sizeY, 0.05, 1)], reference);
  const itemScale = clamp(num(props, "itemScale", 1.05), 0.5, 2);
  const inwards = props.scaleInwards === true && itemScale > 1;
  const grow = (size: number) => Math.max(0, (size * itemScale - size) / 2);
  const normalized = pair(props, "itemSpacing");
  // Without itemSpacing, only the space for the focused item to grow. -1 on one
  // axis repeats, in pixels, the spacing of the other.
  const spacing: Pair = normalized
    ? scaled([clamp(normalized[0], 0, 0.1), clamp(normalized[1], 0, 0.1)], reference)
    : [grow(item[0]), grow(item[1])];
  if (normalized && normalized[0] === -1) spacing[0] = spacing[1];
  else if (normalized && normalized[1] === -1) spacing[1] = spacing[0];
  const margin: Pair = inwards ? [0, 0] : [grow(item[0]), grow(item[1])];
  const fitting = (axis: 0 | 1, area: number) =>
    (area - 2 * margin[axis] + spacing[axis]) / (item[axis] + spacing[axis]) + 1e-6;
  // The limit only prevents the drawing of thousands of very small items.
  const limit = (value: number) => Math.min(30, Math.max(1, value));
  const isFractional = props.fractionalRows === true;
  const rows = limit(isFractional ? Math.ceil(fitting(1, height)) : Math.floor(fitting(1, height)));
  return {
    item,
    itemScale,
    inwards,
    spacing,
    margin,
    columns: limit(Math.floor(fitting(0, width))),
    rows,
    // Complete rows only: ES-DE cuts the rest of the area. The margin of the last row
    // can show the start of the next one.
    height: isFractional || height <= item[1] ? height : rows * (item[1] + spacing[1]) + margin[1] * 2 - spacing[1],
    showsNext: !isFractional && spacing[1] < margin[1],
  };
}

function drawGrid(ctx: Ctx, element: Drawable, size: Pair, scene: Scene) {
  const props = element.properties;
  const layout = gridLayout(props, size, scene.reference);
  const { item, itemScale, inwards, spacing, margin, columns, rows } = layout;
  clipTo(ctx, 0, 0, size[0], layout.height);

  const cell = (index: number) => {
    const [column, row] = [index % columns, Math.floor(index / columns)];
    const selected = index === 0;
    const scale = selected ? itemScale : 1;
    let x = margin[0] + item[0] * (column + 0.5) + spacing[0] * column;
    let y = margin[1] + item[1] * (row + 0.5) + spacing[1] * row;
    if (inwards && selected) {
      // The focused item is the first one: it grows inward, away from the sides that it touches.
      const isTall = y + (item[1] / 2) * itemScale > size[1];
      x += item[0] * (scale - 1) * (columns === 1 ? -0.5 : 0.5);
      y += item[1] * (scale - 1) * (isTall ? -0.5 : 0.5);
    }
    // A background image follows the others only if there is a saturation for them.
    const others = props.unfocusedItemSaturation;
    const saturation = typeof others !== "number" ? 1 : selected ? num(props, "imageSaturation", 1) : others;
    const layer = (image: string, color: unknown, prefix: "background" | "selector") => {
      const relative = clamp(num(props, `${prefix}RelativeScale`, 1), 0.2, 1) * scale;
      const [w, h] = [item[0] * relative, item[1] * relative];
      const radius = num(props, `${prefix}CornerRadius`) * scene.reference[0] * Math.max(1, itemScale) * scale;
      const picture = image ? scene.image(image) : null;
      if (picture) {
        // ES-DE looks at the colors of the background also for the second color of the selector.
        const end = props.backgroundColorEnd;
        const hasEnd = !!end && end !== (props.backgroundColor || "FFFFFFFF");
        drawImage(ctx, picture, -w / 2, -h / 2, w, h, {
          color: color || undefined,
          colorEnd: hasEnd && color ? props[`${prefix}ColorEnd`] : undefined,
          gradientType: props[`${prefix}GradientType`],
          cornerRadius: radius,
          saturation: prefix === "background" ? saturation : 1,
          dimming: selected ? 1 : num(props, "unfocusedItemDimming", 1),
        });
      } else if (color) {
        fillBox(ctx, -w / 2, -h / 2, w, h, color, radius, gradientOf(props, prefix));
      }
    };
    const selector = (when: string) => {
      if (selected && (str(props, "selectorLayer") || "top") === when) {
        layer(str(props, "selectorImage"), props.selectorColor, "selector");
      }
    };
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha *= selected ? 1 : num(props, "unfocusedItemOpacity", 1);
    selector("bottom");
    layer(str(props, "backgroundImage"), props.backgroundColor, "background");
    selector("middle");
    const style = { box: item, scale, selected, radiusScale: Math.max(1, itemScale) };
    drawEntry(ctx, entryAt(index, props, scene), props, scene, style);
    selector("top");
    ctx.restore();
  };
  // The focused item last, on top of its neighbors; the others in their order.
  const count = (rows + (layout.showsNext ? 1 : 0)) * columns;
  for (let index = 1; index < count; index++) cell(index);
  cell(0);
}

function drawTextlist(ctx: Ctx, element: Drawable, [width, height]: Pair, scene: Scene) {
  const props = element.properties;
  const [refW, refH] = scene.reference;
  const style = styleOf(props, scene);
  const rowHeight = style.size * style.lineSpacing;
  const rows = Math.max(1, Math.floor((height + (rowHeight - style.size) / 2) / rowHeight));
  const margin = num(props, "horizontalMargin") * refW;

  const systems = scene.view === "system";
  const middle = Math.floor(scene.systemEntries.length / 2);
  const names = systems
    ? [...scene.systemEntries.slice(middle), ...scene.systemEntries.slice(0, middle)].map((entry) => entry.text)
    : GAMES;

  const selectorWidth = (props.selectorWidth as number | null) != null ? num(props, "selectorWidth") * refW : width;
  const selectorHeight = (props.selectorHeight as number | null) != null ? num(props, "selectorHeight") * refH : style.size * 1.5;
  const selectorX = num(props, "selectorHorizontalOffset") * refW;
  const selectorY = num(props, "selectorVerticalOffset") * refH;
  const selectorImage = str(props, "selectorImagePath") ? scene.image(str(props, "selectorImagePath")) : null;
  if (selectorImage) {
    const tile = props.selectorImageTile === true
      ? { size: sourceSize(selectorImage), right: false, bottom: true }
      : undefined;
    drawImage(ctx, selectorImage, selectorX, selectorY, selectorWidth, selectorHeight, {
      color: props.selectorColor, colorEnd: props.selectorColorEnd, gradientType: props.selectorGradientType, tile,
    });
  } else {
    fillBox(ctx, selectorX, selectorY, selectorWidth, selectorHeight, props.selectorColor, 0, gradientOf(props, "selector"));
  }

  const background = scaled(pair(props, "selectedBackgroundMargins") ?? [0, 0], [refW, refW]);
  const left = margin - background[0];
  clipTo(ctx, left, 0, width - margin * 2 + background[0] + background[1], height);

  // The distance between the lines follows lineSpacing; the height of each text does not.
  const textHeight = style.size * 1.5;
  const measure = measureWith(style);
  names.slice(0, rows).forEach((name, index) => {
    const favorite = !systems && index < FAVORITES;
    const text = changeCase(favorite ? `${STAR}  ${name}` : name, props.letterCase);
    const textWidth = measure(text);
    let x = margin;
    if (style.align === "center") x = Math.max(margin, (width - textWidth) / 2);
    if (style.align === "right") x = Math.max(margin, width - textWidth - margin);
    const y = index * rowHeight;
    if (index === 0) {
      fillBox(ctx, x - background[0], y, textWidth + background[0] + background[1], textHeight,
        props.selectedBackgroundColor, num(props, "selectedBackgroundCornerRadius") * refW);
    }
    const color = (index === 0 && props.selectedColor) || props.primaryColor;
    drawLines(ctx, { lines: [text], width: textWidth, height: textHeight, lineHeight: textHeight },
      { x, y, width: textWidth, height: textHeight }, { ...style, align: "left" }, css(parseColor(color)));
  });
}

// ── rating, badges ───────────────────────────────────────────────────────

function drawRating(ctx: Ctx, element: Drawable, [width, height]: Pair, scene: Scene) {
  const props = element.properties;
  const step = width / 5;
  const part = (path: string, from: number, to: number, isFilled: boolean) => {
    const image = path ? scene.image(path) : null;
    ctx.save();
    clipTo(ctx, width * from, 0, width * (to - from), height);
    for (let star = 0; star < 5; star++) {
      if (image) {
        drawImage(ctx, image, star * step, 0, step, height, { color: props.color, nearest: isNearest(props) });
        continue;
      }
      ctx.fillStyle = ctx.strokeStyle = css(parseColor(props.color));
      ctx.lineWidth = height * 0.03;
      ctx.lineJoin = "round";
      starPath(ctx, (star + 0.5) * step, height * 0.53, height * 0.39);
      if (isFilled) ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  };
  // The empty icons are also below the filled ones, unless `overlay` is off.
  part(str(props, "unfilledPath"), props.overlay === false ? RATING / 5 : 0, 1, false);
  part(str(props, "filledPath"), 0, RATING / 5, true);
}

function starPath(ctx: Ctx, x: number, y: number, radius: number) {
  ctx.beginPath();
  for (let point = 0; point < 10; point++) {
    const reach = point % 2 ? radius * 0.55 : radius;
    const angle = (point * Math.PI) / 5 - Math.PI / 2;
    ctx.lineTo(x + reach * Math.cos(angle), y + reach * Math.sin(angle));
  }
  ctx.closePath();
}

const BADGES = ["collection", "folder", "favorite", "completed", "kidgame", "broken", "controller", "altemulator", "manual"];
/** The badges of the sample game. */
const ACTIVE_BADGES = ["favorite", "completed", "controller", "manual"];

/** The badges that the theme asks for, in its order. Without `slots`, ES-DE shows none. */
export function slotsOf(slots: string): string[] {
  const named = words(slots.toLowerCase());
  const all = named.includes("all") ? [...named, ...BADGES] : named;
  return [...new Set(all)].filter((badge) => BADGES.includes(badge));
}

/** Badges to show for the sample game. */
export function badgesOf(slots: string): string[] {
  const known = slotsOf(slots);
  const active = known.filter((badge) => ACTIVE_BADGES.includes(badge));
  return active.length ? active : known.slice(0, 1);
}

/** The place and the size of each badge (FlexboxComponent.cpp). *sources*: the images to show. */
export function badgeLayout(props: Props, size: Pair, reference: Pair, slots: number, sources: Pair[]) {
  const box: Pair = [clamp(size[0], reference[0] * 0.03, reference[0]), clamp(size[1], reference[1] * 0.03, reference[1])];
  const [marginX, marginY] = pair(props, "itemMargin") ?? [0.01, 0.01];
  const margin = [
    clamp(Math.round(marginX === -1 ? marginY * reference[1] : marginX * reference[0]), 0, box[0] / 2),
    clamp(Math.round(marginY === -1 ? marginX * reference[0] : marginY * reference[1]), 0, box[1] / 2),
  ];
  const isRow = props.direction !== "column";
  const align = str(props, "horizontalAlignment");
  const lines = Math.max(1, num(props, "lines", 3));
  let perLine = Math.max(1, num(props, "itemsPerLine", 4));
  // The badges that the game does not have also count.
  if (perLine * lines < slots) perLine = slots;
  const [columns, rows] = isRow ? [perLine, lines] : [lines, perLine];
  const limit: Pair = [
    (box[0] + margin[0] - columns * margin[0]) / columns,
    (box[1] + margin[1] - rows * margin[1]) / rows,
  ];
  // The first badge gives the largest width of the others.
  const first = fitInside(limit, sources[0]);
  const sizes = sources.map((source, index) => (index ? fitInside([first[0], limit[1]], source) : first));
  const highest = Math.max(...sizes.map(([, h]) => h));
  const step = [Math.round(first[0]) + margin[0], highest + margin[1]];

  const count = sources.length;
  const free = (used: number) => box[0] - used * step[0] + margin[0];
  return sizes.map(([width, height], index) => {
    const line = Math.floor(index / perLine);
    const inLine = index % perLine;
    let x = (isRow ? inLine : line) * step[0];
    if (isRow) {
      // Only a line that is not complete moves to the side.
      const missing = line === Math.floor(count / perLine) ? perLine - (count % perLine) : 0;
      if (align === "right") x += Math.round(free(perLine)) + missing * step[0];
      if (align === "center") x += Math.round(free(perLine) / 2) + (missing * step[0]) / 2;
    } else {
      if (align === "right") x = box[0] - x - Math.round(first[0]); // the first line is on the right
      if (align === "center") x += Math.round(free(Math.ceil(count / perLine)) / 2);
    }
    const y = (isRow ? line : inLine) * step[1] + Math.max(0, Math.floor((Math.round(highest) - height) / 2));
    return { x, y, size: [width, height] as Pair };
  });
}

function drawBadges(ctx: Ctx, element: Drawable, size: Pair, scene: Scene) {
  const props = element.properties;
  const slots = str(props, "slots");
  const badges = badgesOf(slots);
  if (!badges.length) return;
  const images = badges.map((badge) => (element.icons?.[badge] ? scene.image(element.icons[badge]) : null));
  const sources = images.map((image): Pair => (image ? sourceSize(image) : [1, 1]));
  badgeLayout(props, size, scene.reference, slotsOf(slots).length, sources).forEach(({ x, y, size: [w, h] }, index) => {
    const image = images[index];
    if (image) drawImage(ctx, image, x, y, w, h, {
      color: props.badgeIconColor,
      colorEnd: props.badgeIconColorEnd,
      gradientType: props.badgeIconGradientType,
      nearest: isNearest(props),
    });
    else {
      const art = badges[index] === "controller" ? scene.sample(CONTROLLER_ART) : null;
      drawMedia(ctx, x, y, [w, h], art ? "" : badges[index], w * 0.15);
      if (!art) return;
      const [width, height] = fitInside([w * 0.86, h * 0.86], sourceSize(art));
      drawImage(ctx, art, x + (w - width) / 2, y + (h - height) / 2, width, height, {});
    }
  });
}

// ── helpsystem, systemstatus ─────────────────────────────────────────────

const BUTTONS: Record<string, string[]> = {
  a: ["button_a_XBOX", "button_a_SNES"],
  b: ["button_b_XBOX", "button_b_SNES"],
  x: ["button_x_XBOX", "button_x_SNES"],
  y: ["button_y_XBOX", "button_y_SNES"],
  start: ["button_start_XBOX", "button_start_SNES"],
  back: ["button_back_XBOX", "button_back_SNES"],
  "left/right": ["dpad_leftright"],
  "up/down": ["dpad_updown"],
  thumbstickclick: ["thumbstick_click"],
};
/** Letter drawn when the theme does not have the icon of the button. */
const LETTERS: Record<string, string> = {
  a: "A", b: "B", x: "X", y: "Y", start: "≡", back: "▣", "left/right": "✥", "up/down": "✥", thumbstickclick: "◉",
};

function helpLayout(element: Drawable, scene: Scene) {
  const props = element.properties;
  const style: TextStyle = { ...styleOf(props, scene), align: "left", verticalAlign: "center" };
  const wanted = words(str(props, "entries") || "all");
  // The icons have the height of the letter "S" plus 25%. The scale is that of the icons to the
  // letters: below 1 the letters are smaller, and above 1 the icons are.
  const height = style.size * 0.72 * 1.25;
  const relative = clamp(num(props, "entryRelativeScale", 1), 0.2, 3);
  style.size *= Math.min(1, relative);
  const iconHeight = height / Math.max(1, relative);
  const measure = measureWith(style);
  const [refW] = scene.reference;
  const gap = num(props, "iconTextSpacing", 0.00416) * refW;
  const spacing = num(props, "entrySpacing", 0.00833) * refW;
  const entries = HELP[scene.view]
    .filter(([entry]) => wanted.includes("all") || wanted.includes(entry))
    .map(([entry, label]) => {
      const path = BUTTONS[entry].map((button) => element.icons?.[button]).find(Boolean);
      const image = path ? scene.image(path) : null;
      const iconWidth = image ? fitAxis([0, iconHeight], sourceSize(image))[0] : iconHeight;
      const text = changeCase(label, props.letterCase === "none" ? "uppercase" : props.letterCase);
      return { entry, text, image, iconWidth, textWidth: measure(text) };
    });
  const total = entries.reduce((sum, { iconWidth, textWidth }) => sum + iconWidth + gap + textWidth + spacing, 0);
  return { style, entries, gap, spacing, iconHeight, size: [Math.max(1, total), height] as Pair };
}

function drawHelp(ctx: Ctx, element: Drawable, [width, height]: Pair, scene: Scene) {
  const props = element.properties;
  const { style, entries, gap, spacing, iconHeight } = helpLayout(element, scene);
  let x = spacing * (pair(props, "origin")?.[0] ?? 0);
  if (entries.length) fillPadded(ctx, x, width - spacing, height, props, scene);
  ctx.globalAlpha *= clamp(num(props, "opacity", 1), 0.2, 1);
  const iconY = (height - iconHeight) / 2;
  for (const { entry, text, image, iconWidth, textWidth } of entries) {
    const textFirst = props.entryLayout === "textFirst";
    const iconX = textFirst ? x + textWidth + gap : x;
    if (image) drawImage(ctx, image, iconX, iconY, iconWidth, iconHeight, { color: props.iconColor });
    else drawBadgeLetter(ctx, iconX, iconY, iconHeight, LETTERS[entry], css(parseColor(props.iconColor)));
    drawLines(ctx, { lines: [text], width: textWidth, height, lineHeight: height },
      { x: textFirst ? x : x + iconWidth + gap, y: 0, width: textWidth, height }, style, css(parseColor(props.textColor)));
    x += iconWidth + gap + textWidth + spacing;
  }
}

function drawBadgeLetter(ctx: Ctx, x: number, y: number, size: number, letter: string, color: string) {
  ctx.save();
  ctx.translate(0, y);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = size * 0.08;
  ctx.beginPath();
  ctx.arc(x + size / 2, size / 2, size * 0.45, 0, 2 * Math.PI);
  if (letter === "✥") {
    // Directional pad: a cross.
    const [arm, from] = [size * 0.3, x + size * 0.05];
    ctx.fillRect(from, (size - arm) / 2, size * 0.9, arm);
    ctx.fillRect(x + (size - arm) / 2, size * 0.05, arm, size * 0.9);
    ctx.restore();
    return;
  }
  ctx.stroke();
  ctx.font = `bold ${size * 0.55}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(letter, x + size / 2, size * 0.54);
  ctx.restore();
}

/** The sample computer has Wi-Fi and a battery. */
const STATUS: Record<string, string> = { wifi: "icon_wifi", battery: "icon_battery_high" };

function statusLayout(element: Drawable, scene: Scene) {
  const props = element.properties;
  const height = num(props, "height", 0.035) * Math.min(...scene.reference);
  const spacing = num(props, "entrySpacing", 0.005) * scene.reference[0];
  const wanted = words(str(props, "entries") || "all");
  const entries = Object.entries(STATUS)
    .filter(([entry]) => wanted.includes("all") || wanted.includes(entry))
    .map(([entry, icon]) => {
      const path = element.icons?.[icon];
      const image = path ? scene.image(path) : null;
      return { entry, image, width: image ? fitAxis([0, height], sourceSize(image))[0] : height * 1.3 };
    });
  const total = entries.reduce((sum, { width }) => sum + width, 0) + spacing * Math.max(0, entries.length - 1);
  return { entries, spacing, size: [Math.max(1, total), height] as Pair };
}

function drawStatus(ctx: Ctx, element: Drawable, [total, height]: Pair, scene: Scene) {
  const { entries, spacing } = statusLayout(element, scene);
  if (entries.length) fillPadded(ctx, 0, total, height, element.properties, scene);
  const color = css(parseColor(element.properties.color));
  let x = 0;
  for (const { entry, image, width } of entries) {
    if (image) {
      drawImage(ctx, image, x, 0, width, height, { color: element.properties.color });
    } else if (entry === "battery") {
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = height * 0.08;
      ctx.strokeRect(x + height * 0.05, height * 0.25, width * 0.85, height * 0.5);
      ctx.fillRect(x + height * 0.15, height * 0.35, width * 0.55, height * 0.3);
      ctx.fillRect(x + width * 0.92, height * 0.4, width * 0.07, height * 0.2);
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = height * 0.1;
      for (const radius of [0.25, 0.5, 0.75]) {
        ctx.beginPath();
        ctx.arc(x + width / 2, height * 0.9, height * radius, -Math.PI * 0.75, -Math.PI * 0.25);
        ctx.stroke();
      }
    }
    x += width + spacing;
  }
}
