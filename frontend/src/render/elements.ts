// Drawing of each element type, with the calculations of the ES-DE code
// (CarouselComponent, GridComponent, TextListComponent...). All in pixels of the
// reference screen; the element starts at 0,0.

import type { ThemeElement, ViewName } from "../schema/types";
import { css, parseColor } from "./color";
import { frameAt, type Animation } from "./animation";
import { drawImage, fitAxis, fitInside, isLarger, isOneColor, sourceSize, type ImageStyle, type Pair } from "./image";
import {
  clockText,
  dateText,
  FAVORITES,
  GAMES,
  HELP,
  metadata,
  RATING,
  systemData,
  type SampleSystem,
} from "./sample";
import { changeCase, drawLines, layoutText, measureWith, type TextStyle } from "./text";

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
const scaled = (value: Pair, [w, h]: Pair): Pair => [value[0] * w, value[1] * h];
const words = (value: string) => value.split(/[\s,]+/).filter(Boolean);

// ── Game media ───────────────────────────────────────────────────────────

// Common ratio of each type: the editor does not have the images of the games.
const MEDIA_SHAPE: Record<string, Pair> = {
  marquee: [400, 150],
  cover: [300, 400],
  backcover: [300, 400],
  "3dbox": [300, 380],
  physicalmedia: [300, 300],
  fanart: [640, 360],
};
const mediaShape = (type: string): Pair => MEDIA_SHAPE[words(type)[0]] ?? [400, 300];

function drawMedia(ctx: Ctx, x: number, y: number, [width, height]: Pair, label: string, radius = 0, dimming = 1) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, Math.min(radius, width / 2, height / 2));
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
  const pixels = size && scaled(size, scene.reference);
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
      return width && !height ? [width, width / 5] : [height * 5, height];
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
  ctx.globalAlpha *= num(element.properties, "opacity", 1);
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
function pictureOf(element: Drawable, scene: Scene): { image: HTMLImageElement | null; size: Pair } | null {
  const props = element.properties;
  const path = str(props, "path");
  if (element.type === "image" && path) {
    const image = scene.image(path);
    return image && { image, size: sourceSize(image) };
  }
  // With imageType, the sample game has the media, so `default` does not appear.
  if (str(props, "imageType")) return { image: null, size: mediaShape(str(props, "imageType")) };
  const fallback = str(props, "defaultImage") || str(props, "default");
  const image = fallback ? scene.image(fallback) : null;
  if (image) return { image, size: sourceSize(image) };
  return element.type === "video" && !fallback ? { image: null, size: [400, 300] } : null;
}

/** `interpolation`: without a value, only an image with an oblique rotation is smooth. */
const isNearest = (props: Drawable["properties"]) =>
  (str(props, "interpolation") || (num(props, "rotation") % 90 ? "linear" : "nearest")) === "nearest";

/** ES-DE shows hard edges: the image is larger than its file, and nothing makes it smooth. */
export function hasHardEdges(element: Drawable, scene: Scene): boolean {
  const props = element.properties;
  if (element.type !== "image" || props.tile === true || !isNearest(props)) return false;
  const image = pictureOf(element, scene)?.image;
  if (!image || isOneColor(image)) return false;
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
  if (!picture) return;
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
    nearest: isNearest(props),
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
      return `${GAMES.length}  ♥ ${FAVORITES}`;
  }
  let text = str(props, "text");
  if (field) text = metadata(field, scene.system) || str(props, "defaultValue");
  else if (str(props, "systemdata")) text = systemData(str(props, "systemdata"), scene.system);
  if (text === ":space:") return " ";
  return text || (scene.placeholders ? element.name : "");
}

function styleOf(props: Props, scene: Scene): TextStyle {
  return {
    family: scene.font(str(props, "fontPath")),
    // On a vertical screen, the size comes from the width.
    size: num(props, "fontSize", 0.045) * Math.min(...scene.reference),
    lineSpacing: num(props, "lineSpacing", 1.5),
    align: (str(props, "horizontalAlignment") || "left") as TextStyle["align"],
    verticalAlign: (str(props, "verticalAlignment") || "center") as TextStyle["verticalAlign"],
  };
}

function layoutOf(element: Drawable, size: Pair, scene: Scene) {
  const props = element.properties;
  const style = styleOf(props, scene);
  const text = changeCase(contentOf(element, scene), props.letterCase);
  // A container crops at complete lines and always starts at the top.
  const container =
    element.type === "text" && size[1] > 0 && props.containerType !== "horizontal" &&
    ((props.container as boolean | null) ?? props.metadata === "description");
  if (container) style.verticalAlign = "top";
  return { style, layout: layoutText(text, size, style, measureWith(style), container) };
}

function drawText(ctx: Ctx, element: Drawable, [width, height]: Pair, scene: Scene) {
  const props = element.properties;
  const size = pair(props, "size");
  const { style, layout } = layoutOf(element, size ? scaled(size, scene.reference) : [0, 0], scene);
  const [left, right] = pair(props, "backgroundMargins") ?? [0, 0];
  const [refW] = scene.reference;
  if (element.type === "clock") fillPadded(ctx, 0, width, height, props, scene);
  else {
    fillBox(ctx, -left * refW, 0, width + (left + right) * refW, height, props.backgroundColor,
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
  ctx.roundRect(x, y, width, height, Math.min(radius, width / 2, height / 2));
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
  const name = GAMES[((offset % GAMES.length) + GAMES.length) % GAMES.length];
  const media = words(str(props, "imageType"))[0] ?? "";
  return { name, image: "", media: media === "none" ? "" : media };
}

/** The selected item has its own colors; what it does not have comes from the others. */
function itemColors(props: Props, selected: boolean): ImageStyle {
  const saturation = num(props, "imageSaturation", 1);
  const common = { color: props.imageColor, colorEnd: props.imageColorEnd, gradientType: props.imageGradientType };
  if (!selected) return { ...common, saturation: num(props, "unfocusedItemSaturation", saturation) };
  if (!props.imageSelectedColor && !props.imageSelectedColorEnd) return { ...common, saturation };
  return {
    color: props.imageSelectedColor || props.imageColor,
    // A color of the selected item without a second one is a single color.
    colorEnd: props.imageSelectedColorEnd || (props.imageSelectedColor ? undefined : props.imageColorEnd),
    gradientType: props.imageSelectedGradientType,
    saturation,
  };
}

/** Draws an item with its center at 0,0. */
function drawEntry(ctx: Ctx, entry: Entry, item: Pair, scale: number, selected: boolean, props: Props, scene: Scene) {
  const image = entry.image ? scene.image(entry.image) : null;
  const relative = num(props, image || entry.media ? "imageRelativeScale" : "textRelativeScale", 1);
  const [width, height] = [item[0] * scale * relative, item[1] * scale * relative];
  const radius = num(props, "imageCornerRadius") * scene.reference[0];
  const dimming = selected ? 1 : num(props, "unfocusedItemDimming", 1);
  if (image || entry.media) {
    const source = image ? sourceSize(image) : mediaShape(entry.media);
    const box: Pair = props.imageFit === "contain" ? fitInside([width, height], source) : [width, height];
    const [x, y] = [aligned(box[0], width, props.itemHorizontalAlignment, "left", "right"),
      aligned(box[1], height, props.itemVerticalAlignment, "top", "bottom")];
    if (!image) {
      drawMedia(ctx, x, y, box, entry.name, radius, dimming);
      return;
    }
    drawImage(ctx, image, x, y, box[0], box[1], {
      ...itemColors(props, selected),
      cornerRadius: radius,
      crop: props.imageFit === "cover" ? pair(props, "imageCropPos") ?? [0.5, 0.5] : undefined,
      brightness: num(props, "imageBrightness"),
      dimming,
      nearest: props.imageInterpolation === "nearest",
    });
    return;
  }
  fillBox(ctx, -width / 2, -height / 2, width, height,
    (selected && props.textSelectedBackgroundColor) || props.textBackgroundColor,
    num(props, "textBackgroundCornerRadius") * scene.reference[0]);
  const style = styleOf(props, scene);
  style.size *= scale;
  style.align = (str(props, "itemHorizontalAlignment") || "center") as TextStyle["align"];
  style.verticalAlign = (str(props, "itemVerticalAlignment") || "center") as TextStyle["verticalAlign"];
  const text = changeCase(entry.name, props.letterCase);
  const layout = layoutText(text, [width, height], style, measureWith(style));
  const color = (selected && props.textSelectedColor) || props.textColor;
  drawLines(ctx, layout, { x: -width / 2, y: -height / 2, width, height }, style, css(parseColor(color)));
}

/** Start of something with *size* in a box *box* centered at zero. */
function aligned(size: number, box: number, value: unknown, start: string, end: string): number {
  if (value === start) return -box / 2;
  if (value === end) return box / 2 - size;
  return -size / 2;
}

function clipTo(ctx: Ctx, x: number, y: number, width: number, height: number) {
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

function drawCarousel(ctx: Ctx, element: Drawable, [width, height]: Pair, scene: Scene) {
  const props = element.properties;
  const type = str(props, "type") || "horizontal";
  const isWheel = type.endsWith("Wheel");
  const isHorizontal = type.startsWith("horizontal");
  const item = scaled(pair(props, "itemSize") ?? [0.25, 0.155], scene.reference);
  const itemScale = num(props, "itemScale", 1.2);

  clipTo(ctx, 0, 0, width, height);
  fillBox(ctx, 0, 0, width, height, props.color, 0, gradientOf(props, ""));

  const count = Math.max(0.5, num(props, "maxItemCount", 3));
  const reach = Math.ceil(count / 2) + 2;
  const before = isWheel ? num(props, "itemsBeforeCenter", 8) : reach;
  const after = isWheel ? num(props, "itemsAfterCenter", 8) : reach;
  // From the outside to the inside: the selected one is on top.
  const offsets = Array.from({ length: before + after + 1 }, (_, i) => i - before).sort(
    (a, b) => Math.abs(b) - Math.abs(a)
  );

  let x = (width - item[0]) / 2;
  let y = (height - item[1]) / 2;
  const horizontalAlign = str(props, "itemHorizontalAlignment");
  const verticalAlign = str(props, "itemVerticalAlignment");
  if (isWheel) {
    const [size, free, wheelAlign, itemAlign] = isHorizontal
      ? [item[1], height, str(props, "wheelVerticalAlignment"), verticalAlign]
      : [item[0], width, str(props, "wheelHorizontalAlignment"), horizontalAlign];
    // How much the selected item grows to each side, depending on the alignment.
    const grown = size * itemScale - size;
    const start = itemAlign === "left" || itemAlign === "top" ? 0 : itemAlign === "right" || itemAlign === "bottom" ? grown : grown / 2;
    let at = (free - size) / 2 + (start - grown / 2);
    if (wheelAlign === "left" || wheelAlign === "top") at = start;
    if (wheelAlign === "right" || wheelAlign === "bottom") at = free - size - grown + start;
    if (isHorizontal) y = at;
    else x = at;
  } else if (isHorizontal) {
    if (verticalAlign === "top") y = 0;
    if (verticalAlign === "bottom") y = height - item[1];
  } else {
    if (horizontalAlign === "left") x = 0;
    if (horizontalAlign === "right") x = width - item[0];
  }
  x += width * num(props, "horizontalOffset");
  y += height * num(props, "verticalOffset");

  const margins = pair(props, "selectedItemMargins") ?? [0, 0];
  const shift = scaled(pair(props, "selectedItemOffset") ?? [0, 0], scene.reference);
  const [originX, originY] = pair(props, "itemRotationOrigin") ?? [-3, 0.5];
  const unfocused = num(props, "unfocusedItemOpacity", 0.5);

  for (const offset of offsets) {
    const selected = offset === 0;
    const scale = selected ? itemScale : 1;
    ctx.save();
    ctx.globalAlpha *= selected ? 1 : unfocused;
    if (isWheel) {
      const angle = radians(num(props, "itemRotation", 7.5) * offset);
      if (isHorizontal) {
        // The wheel on its side: its center is below (or above) the items.
        const center: Pair = [x + item[0] / 2, y + item[1] / 2 - (originX - 0.5) * item[0]];
        ctx.translate(...center);
        ctx.rotate(angle);
        ctx.translate(-center[0], -center[1]);
      } else {
        const center: Pair = [x + originX * item[0], y + originY * item[1]];
        ctx.translate(...center);
        ctx.rotate(angle);
        ctx.translate(-center[0], -center[1]);
      }
      ctx.translate(x, y);
    } else {
      const margin = offset < 0 ? -margins[0] : offset > 0 ? margins[1] : 0;
      const step = (isHorizontal ? width : height) / count;
      const along = offset * step + margin * scene.reference[isHorizontal ? 0 : 1];
      ctx.translate(isHorizontal ? x + along : x, isHorizontal ? y : y + along);
    }
    if (selected) ctx.translate(...shift);
    // The item grows from the side to which it is aligned.
    const anchor = (value: string, start: string, end: string, size: number) =>
      value === start ? (size * scale) / 2 : value === end ? size - (size * scale) / 2 : size / 2;
    ctx.translate(
      anchor(horizontalAlign, "left", "right", item[0]),
      anchor(verticalAlign, "top", "bottom", item[1])
    );
    drawEntry(ctx, entryAt(offset, props, scene), item, scale, selected, props, scene);
    ctx.restore();
  }
}

/** Rows and columns that fit, and the margin that the focused item needs to grow. */
export function gridLayout(props: Props, [width, height]: Pair, reference: Pair) {
  const item = scaled(pair(props, "itemSize") ?? [0.15, 0.25], reference);
  const itemScale = num(props, "itemScale", 1.05);
  const grow = (size: number) => Math.max(0, (size * itemScale - size) / 2);
  const normalized = pair(props, "itemSpacing");
  // Without itemSpacing, only the space for the focused item to grow. -1 on one
  // axis repeats, in pixels, the spacing of the other.
  const spacing: Pair = normalized ? scaled(normalized, reference) : [grow(item[0]), grow(item[1])];
  if (normalized && normalized[0] < 0) spacing[0] = Math.max(0, spacing[1]);
  if (normalized && normalized[1] < 0) spacing[1] = Math.max(0, spacing[0]);
  const margin: Pair = props.scaleInwards === true ? [0, 0] : [grow(item[0]), grow(item[1])];
  const fitting = (axis: 0 | 1, area: number) =>
    (area - 2 * margin[axis] + spacing[axis]) / (item[axis] + spacing[axis]) + 1e-6;
  // The limit only prevents the drawing of thousands of very small items.
  const limit = (value: number) => Math.min(30, Math.max(1, value));
  return {
    item,
    itemScale,
    spacing,
    margin,
    columns: limit(Math.floor(fitting(0, width))),
    rows: limit(props.fractionalRows === true ? Math.ceil(fitting(1, height)) : Math.floor(fitting(1, height))),
  };
}

function drawGrid(ctx: Ctx, element: Drawable, size: Pair, scene: Scene) {
  const props = element.properties;
  const { item, itemScale, spacing, margin, columns, rows } = gridLayout(props, size, scene.reference);
  clipTo(ctx, 0, 0, size[0], size[1]);

  const cell = (index: number) => {
    const [column, row] = [index % columns, Math.floor(index / columns)];
    const selected = index === 0;
    const scale = selected ? itemScale : 1;
    let x = margin[0] + item[0] * (column + 0.5) + spacing[0] * column;
    let y = margin[1] + item[1] * (row + 0.5) + spacing[1] * row;
    if (props.scaleInwards === true) {
      // The focused item is the one in the corner: it grows inward.
      x += (item[0] * (scale - 1)) / 2;
      y += (item[1] * (scale - 1)) / 2;
    }
    const layer = (image: string, color: unknown, prefix: "background" | "selector") => {
      const relative = num(props, `${prefix}RelativeScale`, 1) * scale;
      const [w, h] = [item[0] * relative, item[1] * relative];
      const radius = num(props, `${prefix}CornerRadius`) * scene.reference[0];
      const picture = image ? scene.image(image) : null;
      if (picture) {
        drawImage(ctx, picture, -w / 2, -h / 2, w, h, {
          color: color || undefined,
          colorEnd: props[`${prefix}ColorEnd`],
          gradientType: props[`${prefix}GradientType`],
          cornerRadius: radius,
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
    drawEntry(ctx, entryAt(index, props, scene), item, scale, selected, props, scene);
    selector("top");
    ctx.restore();
  };
  // The focused item last, on top of its neighbors.
  for (let index = rows * columns - 1; index >= 0; index--) cell(index);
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
    const text = changeCase(favorite ? `★ ${name}` : name, props.letterCase);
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
  const part = (path: string, from: number, to: number, alpha: number) => {
    const image = path ? scene.image(path) : null;
    ctx.save();
    clipTo(ctx, width * from, 0, width * (to - from), height);
    for (let star = 0; star < 5; star++) {
      if (image) {
        drawImage(ctx, image, star * height, 0, height, height, { color: props.color, nearest: isNearest(props) });
      } else {
        const { rgb } = parseColor(props.color);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = rgb;
        starPath(ctx, (star + 0.5) * height, height / 2, height * 0.46);
        ctx.fill();
      }
    }
    ctx.restore();
  };
  part(str(props, "unfilledPath"), RATING / 5, 1, 0.3);
  part(str(props, "filledPath"), 0, RATING / 5, 1);
}

function starPath(ctx: Ctx, x: number, y: number, radius: number) {
  ctx.beginPath();
  for (let point = 0; point < 10; point++) {
    const reach = point % 2 ? radius * 0.45 : radius;
    const angle = (point * Math.PI) / 5 - Math.PI / 2;
    ctx.lineTo(x + reach * Math.cos(angle), y + reach * Math.sin(angle));
  }
  ctx.closePath();
}

const BADGES = ["collection", "folder", "favorite", "completed", "kidgame", "broken", "controller", "altemulator", "manual"];
/** The badges of the sample game. */
const ACTIVE_BADGES = ["favorite", "completed", "controller", "manual"];

/** Badges to show, in the order of the theme. Without `slots`, ES-DE shows none. */
export function badgesOf(slots: string): string[] {
  const named = words(slots);
  const all = named.includes("all") ? [...named, ...BADGES] : named;
  const known = [...new Set(all)].filter((badge) => BADGES.includes(badge));
  const active = known.filter((badge) => ACTIVE_BADGES.includes(badge));
  return active.length ? active : known.slice(0, 1);
}

function drawBadges(ctx: Ctx, element: Drawable, [width, height]: Pair, scene: Scene) {
  const props = element.properties;
  const [refW, refH] = scene.reference;
  const normalized = pair(props, "itemMargin") ?? [0.01, 0.01];
  const margin = [
    normalized[0] < 0 ? normalized[1] * refH : normalized[0] * refW,
    normalized[1] < 0 ? normalized[0] * refW : normalized[1] * refH,
  ];
  const isRow = props.direction !== "column";
  const badges = badgesOf(str(props, "slots"));
  const lines = Math.max(1, num(props, "lines", 3));
  if (!badges.length) return;
  let perLine = Math.max(1, num(props, "itemsPerLine", 4));
  if (perLine * lines < badges.length) perLine = badges.length;
  const [columns, rows] = isRow ? [perLine, lines] : [lines, perLine];
  const limit: Pair = [
    (width + margin[0] - columns * margin[0]) / columns,
    (height + margin[1] - rows * margin[1]) / rows,
  ];
  const images = badges.map((badge) => (element.icons?.[badge] ? scene.image(element.icons[badge]) : null));
  const sizes = images.map((image) => fitInside(limit, image ? sourceSize(image) : [1, 1]));
  const cell: Pair = [Math.max(...sizes.map(([w]) => w)), Math.max(...sizes.map(([, h]) => h))];
  // In the last line, only the remaining items are aligned.
  badges.forEach((badge, index) => {
    const line = Math.floor(index / perLine);
    const inLine = index % perLine;
    const [column, row] = isRow ? [inLine, line] : [line, inLine];
    const filled = isRow ? Math.min(perLine, badges.length - line * perLine) : Math.ceil(badges.length / perLine);
    const free = width - (filled * (cell[0] + margin[0]) - margin[0]);
    const align = str(props, "horizontalAlignment");
    const x = column * (cell[0] + margin[0]) + (align === "right" ? free : align === "center" ? free / 2 : 0);
    const y = row * (cell[1] + margin[1]);
    const image = images[index];
    if (image) drawImage(ctx, image, x, y, ...sizes[index], {
      color: props.badgeIconColor,
      colorEnd: props.badgeIconColorEnd,
      gradientType: props.badgeIconGradientType,
      nearest: isNearest(props),
    });
    else drawMedia(ctx, x, y, sizes[index], badge, sizes[index][0] * 0.15);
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
  const measure = measureWith(style);
  // The icons have the height of the letter "S" plus 25%.
  const height = style.size * 0.72 * 1.25;
  const [refW] = scene.reference;
  const gap = num(props, "iconTextSpacing", 0.00416) * refW;
  const spacing = num(props, "entrySpacing", 0.00833) * refW;
  const entries = HELP[scene.view]
    .filter(([entry]) => wanted.includes("all") || wanted.includes(entry))
    .map(([entry, label]) => {
      const path = BUTTONS[entry].map((button) => element.icons?.[button]).find(Boolean);
      const image = path ? scene.image(path) : null;
      const iconWidth = image ? fitAxis([0, height], sourceSize(image))[0] : height;
      const text = changeCase(label, props.letterCase === "none" ? "uppercase" : props.letterCase);
      return { entry, text, image, iconWidth, textWidth: measure(text) };
    });
  const total = entries.reduce((sum, { iconWidth, textWidth }) => sum + iconWidth + gap + textWidth + spacing, 0);
  return { style, entries, gap, spacing, size: [Math.max(1, total), height] as Pair };
}

function drawHelp(ctx: Ctx, element: Drawable, [width, height]: Pair, scene: Scene) {
  const props = element.properties;
  const { style, entries, gap, spacing } = helpLayout(element, scene);
  let x = spacing * (pair(props, "origin")?.[0] ?? 0);
  if (entries.length) fillPadded(ctx, x, width - spacing, height, props, scene);
  for (const { entry, text, image, iconWidth, textWidth } of entries) {
    const textFirst = props.entryLayout === "textFirst";
    const iconX = textFirst ? x + textWidth + gap : x;
    if (image) drawImage(ctx, image, iconX, 0, iconWidth, height, { color: props.iconColor });
    else drawBadgeLetter(ctx, iconX, height, LETTERS[entry], css(parseColor(props.iconColor)));
    drawLines(ctx, { lines: [text], width: textWidth, height, lineHeight: height },
      { x: textFirst ? x : x + iconWidth + gap, y: 0, width: textWidth, height }, style, css(parseColor(props.textColor)));
    x += iconWidth + gap + textWidth + spacing;
  }
}

function drawBadgeLetter(ctx: Ctx, x: number, size: number, letter: string, color: string) {
  ctx.save();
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
