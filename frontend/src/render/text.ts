// Text as ES-DE lays it out (Font.cpp and TextComponent.cpp): the line has the
// height of the font times the spacing, and the letter "S" is in its center.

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
}

type Measure = (text: string) => number;

export function changeCase(text: string, letterCase: unknown): string {
  if (letterCase === "uppercase") return text.toUpperCase();
  if (letterCase === "lowercase") return text.toLowerCase();
  if (letterCase === "capitalize") return text.replace(/(^|\s)\S/g, (first) => first.toUpperCase());
  return text;
}

/** Breaks at words. Beyond *maxLines*, the last line ends with "…". */
export function wrapText(text: string, maxWidth: number, maxLines: number, measure: Measure, ellipsis = true): string[] {
  const lines: string[] = [];
  const rests: string[] = []; // each line and all that comes after it in its paragraph
  for (const paragraph of text.split("\n")) {
    let line = "";
    let start = 0;
    const next = () => {
      rests.push(paragraph.slice(start));
      lines.push(line);
      start += line.length + 1;
    };
    for (const word of paragraph.split(" ")) {
      const longer = line ? `${line} ${word}` : word;
      if (line && measure(longer) > maxWidth) {
        next();
        line = word;
      } else {
        line = longer;
      }
    }
    next();
  }
  const visible = lines.slice(0, maxLines);
  const last = visible.length - 1;
  if (!ellipsis) return visible;
  if (lines.length > maxLines || measure(visible[last]) > maxWidth) {
    // As in ES-DE, the last line also has a part of the word that does not fit.
    visible[last] = shorten(rests[last], maxWidth, measure);
  }
  return visible;
}

function shorten(text: string, maxWidth: number, measure: Measure): string {
  let end = text.length;
  while (end > 0 && measure(`${text.slice(0, end)}…`) > maxWidth) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

/**
 * The size decides the layout: `0 0` is one line with the size of the text; `w 0`
 * breaks at *w* and grows down; `w h` crops what goes beyond the box.
 */
export function layoutText(
  text: string,
  size: [number, number],
  style: TextStyle,
  measure: Measure,
  // A container scrolls the text and does not crop it with "…".
  scrolls = false
): TextLayout {
  const lineHeight = Math.round(style.size) * style.lineSpacing;
  const [width, height] = size;
  let lines: string[];
  if (!width) {
    lines = [text.replace(/\n/g, " ")];
  } else if (height && height <= lineHeight) {
    lines = wrapText(text.replace(/\n/g, " "), Infinity, 1, measure);
    if (measure(lines[0]) > width) lines = [shorten(lines[0], width, measure)];
  } else {
    lines = wrapText(text, width, height ? Math.max(1, Math.floor(height / lineHeight + 0.01)) : Infinity, measure, !scrolls);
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
  return `${size}px ${family}`;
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
  const textHeight = layout.lines.length * layout.lineHeight;
  const free = box.height - textHeight;
  // A line higher than the box is centered in it.
  const top =
    free < 0 && layout.lines.length > 1 ? 0
    : free < 0 || style.verticalAlign === "center" ? free / 2
    : style.verticalAlign === "bottom" ? free
    : 0;
  const x = box.x + (style.align === "left" ? 0 : style.align === "right" ? box.width : box.width / 2);
  layout.lines.forEach((line, index) => {
    ctx.fillText(line, x, box.y + top + index * layout.lineHeight + (layout.lineHeight + letter) / 2);
  });
}
