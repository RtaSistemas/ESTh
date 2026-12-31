// Text as ES-DE lays it out (Font.cpp and TextComponent.cpp): the line has the
// height of the font times the spacing, and the letter "S" is in its center.

import { ICON_FONT } from "./iconFont";

export interface TextStyle {
  family: string;
  size: number; // pixels
  lineSpacing: number;
  align: "left" | "center" | "right";
  verticalAlign: "top" | "center" | "bottom";
}

export interface TextLayout {
  lines: string[];
  width: number;
  height: number;
  lineHeight: number;
  /** Only for a text that scrolls: from and to where it is visible, from the top of the box. */
  visible?: [top: number, bottom: number];
  /** A line that scrolls to the side: it starts at the left if it does not fit. */
  oneLine?: boolean;
}

type Measure = (text: string) => number;

export function changeCase(text: string, letterCase: unknown): string {
  if (letterCase === "uppercase") return text.toUpperCase();
  if (letterCase === "lowercase") return text.toLowerCase();
  if (letterCase === "capitalize") return text.replace(/(^|\s)\S/g, (first) => first.toUpperCase());
  return text;
}

/** The limits of a text in a box, as in Font::wrapText. */
export interface Limits {
  width: number;
  /** Without it, the text grows down as much as it needs. */
  height?: number;
  lineHeight: number;
}

/** A height that is exactly a number of lines can have a very small error. */
const SAME = 0.001;

/**
 * Breaks at words, or between letters when a word is longer than the line. A line that
 * does not fit in the height ends with "…". As in ES-DE, only a line that is too long
 * starts that check: a short paragraph after the end of the box is still there.
 */
export function wrapText(text: string, { width, height, lineHeight }: Limits, measure: Measure): string[] {
  const lines: string[] = [];
  const last = height === undefined ? Infinity : height - lineHeight;
  let used = 0;
  for (const paragraph of text.split("\n")) {
    used += lineHeight;
    let start = 0;
    for (;;) {
      const end = fitting(paragraph, start, width, measure);
      // In a box of exactly N lines, ES-DE does not break or cut the line before the last.
      if (end === paragraph.length || Math.abs(used - last) < SAME) break;
      if (used > last) {
        lines.push(shorten(paragraph.slice(start, end), width, measure));
        return lines;
      }
      const space = paragraph[end] === " " ? end : paragraph.lastIndexOf(" ", end - 1);
      const isWord = space >= start && space > 0;
      const stop = isWord ? space : Math.max(end, start + 1);
      lines.push(paragraph.slice(start, stop));
      start = isWord ? stop + 1 : stop;
      used += lineHeight;
    }
    if (start < paragraph.length || !paragraph) lines.push(paragraph.slice(start));
  }
  return lines;
}

/** Where the line that begins at *start* stops to fit. */
function fitting(text: string, start: number, width: number, measure: Measure): number {
  if (measure(text.slice(start)) <= width) return text.length;
  let [fits, tooLong] = [start, text.length];
  while (tooLong - fits > 1) {
    const middle = (fits + tooLong) >> 1;
    if (measure(text.slice(start, middle)) <= width) fits = middle;
    else tooLong = middle;
  }
  return fits;
}

function shorten(text: string, maxWidth: number, measure: Measure): string {
  let end = text.trimEnd().length;
  while (end > 0 && measure(`${text.slice(0, end)}…`) > maxWidth) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

/** How a text that does not fit moves: up in the box, or to the side in one line. */
export type Scroll = "vertical" | "verticalNoSnap" | "horizontal";

/**
 * The size decides the layout: `0 0` is one line with the size of the text; `w 0`
 * breaks at *w* and grows down; `w h` crops what goes beyond the box.
 */
export function layoutText(
  text: string,
  size: [number, number],
  style: TextStyle,
  measure: Measure,
  scroll?: Scroll
): TextLayout {
  const lineHeight = Math.round(style.size) * style.lineSpacing;
  const [width, height] = size;
  if (scroll === "horizontal" && width) {
    return { lines: [text.replace(/\n/g, " ")], width, height: height || lineHeight, lineHeight, visible: [0, height || lineHeight], oneLine: true };
  }
  if (scroll && width) {
    // ScrollableContainer: complete lines only, and with a large spacing it hides a part of the top.
    const lines = wrapText(text, { width, lineHeight }, measure);
    const shown = scroll === "vertical" ? Math.ceil(Math.max(1, Math.floor(height / lineHeight)) * lineHeight) : height;
    const top = style.lineSpacing > 1.2 ? Math.round((lineHeight - Math.round(style.size) * 1.2) / 2) : 0;
    return { lines, width, height: height || shown, lineHeight, visible: [top, Math.min(shown, lines.length * lineHeight)] };
  }
  let lines: string[];
  if (!width) {
    lines = [text.replace(/\n/g, " ")];
  } else if (height && height <= lineHeight) {
    const line = text.replace(/\n/g, " ");
    const end = fitting(line, 0, width, measure);
    lines = [end === line.length ? line : shorten(line.slice(0, end), width, measure)];
  } else {
    lines = wrapText(text, { width, height: height || undefined, lineHeight }, measure);
  }
  return {
    lines,
    width: width || Math.max(...lines.map(measure)),
    height: height || lines.length * lineHeight,
    lineHeight,
  };
}

let measuring: CanvasRenderingContext2D | null = null;

function fontOf({ family, size }: Pick<TextStyle, "family" | "size">): string {
  return `${size}px ${family}, "${ICON_FONT}"`;
}

export function measureWith(style: Pick<TextStyle, "family" | "size">): Measure {
  measuring ??= document.createElement("canvas").getContext("2d");
  return (text) => {
    if (!measuring) return text.length * style.size * 0.5;
    measuring.font = fontOf(style);
    return measuring.measureText(text).width;
  };
}

/** Draws the lines in a box; *color* already includes the transparency. */
export function drawLines(
  ctx: CanvasRenderingContext2D,
  layout: TextLayout,
  box: { x: number; y: number; width: number; height: number },
  style: TextStyle,
  color: string
) {
  ctx.font = fontOf(style);
  ctx.textAlign = style.align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  const letter = ctx.measureText("S").actualBoundingBoxAscent;
  if (layout.visible) {
    const [from, to] = layout.oneLine ? [0, box.height] : layout.visible;
    ctx.beginPath();
    ctx.rect(box.x, box.y + from, box.width, Math.max(0, to - from));
    ctx.clip();
    if (!layout.oneLine) style = { ...style, verticalAlign: "top" };
    else if (ctx.measureText(layout.lines[0]).width > box.width) ctx.textAlign = "left";
  }
  const align = ctx.textAlign;
  const textHeight = layout.lines.length * layout.lineHeight;
  const free = box.height - textHeight;
  // A line higher than the box is centered in it.
  const top =
    free < 0 && (layout.lines.length > 1 || (layout.visible && !layout.oneLine)) ? 0
    : free < 0 || style.verticalAlign === "center" ? free / 2
    : style.verticalAlign === "bottom" ? free
    : 0;
  const x = box.x + (align === "left" ? 0 : align === "right" ? box.width : box.width / 2);
  layout.lines.forEach((line, index) => {
    ctx.fillText(line, x, box.y + top + index * layout.lineHeight + (layout.lineHeight + letter) / 2);
  });
}
