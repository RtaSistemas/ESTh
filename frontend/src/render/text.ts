// Texto como o ES-DE o dispõe (Font.cpp e TextComponent.cpp): a linha tem a
// altura da fonte vezes o espaçamento, e a letra "S" fica no centro dela.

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

/** Quebra em palavras. Passou de *maxLines*, a última linha termina em "…". */
export function wrapText(text: string, maxWidth: number, maxLines: number, measure: Measure, ellipsis = true): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const longer = line ? `${line} ${word}` : word;
      if (line && measure(longer) > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = longer;
      }
    }
    lines.push(line);
  }
  const visible = lines.slice(0, maxLines);
  const last = visible.length - 1;
  if (!ellipsis) return visible;
  if (lines.length > maxLines || measure(visible[last]) > maxWidth) {
    visible[last] = shorten(visible[last], maxWidth, measure);
  }
  return visible;
}

function shorten(text: string, maxWidth: number, measure: Measure): string {
  let end = text.length;
  while (end > 0 && measure(`${text.slice(0, end)}…`) > maxWidth) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

/**
 * O tamanho decide a disposição: `0 0` é uma linha do tamanho do texto; `w 0`
 * quebra em *w* e cresce para baixo; `w h` corta o que passa da caixa.
 */
export function layoutText(
  text: string,
  size: [number, number],
  style: TextStyle,
  measure: Measure,
  // Um container rola o texto em vez de cortá-lo com "…".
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

export function fontOf({ family, size }: Pick<TextStyle, "family" | "size">): string {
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

/** Desenha as linhas em uma caixa; *color* já inclui a transparência. */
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
  // Uma linha mais alta que a caixa fica centralizada nela.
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
