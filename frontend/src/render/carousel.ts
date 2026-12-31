// Where the carousel puts each item, step by step as CarouselComponent::render in ES-DE does it
// when no item moves. All in pixels of the reference screen.

import type { Pair } from "./image";

/** As in a canvas: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = [number, number, number, number, number, number];

export interface CarouselItem {
  /** Distance from the selected item, which is 0. */
  offset: number;
  /** From the area of the item, which starts at 0,0 and has the size `item`, to the carousel. */
  matrix: Matrix;
  /** Multiplies `base`. */
  scale: number;
}

export interface CarouselLayout {
  /** `itemSize`. */
  item: Pair;
  /** The size of the content before `scale`: ES-DE prepares it for the selected item. */
  base: Pair;
  /** How much the letters and the round corners grow with `base`. */
  baseScale: number;
  /** The point of the item where the content is: 0 left or top, 0.5 center, 1 right or bottom. */
  origin: Pair;
  /** In the order of the drawing: the last one is on top. */
  items: CarouselItem[];
}

type Props = Record<string, unknown>;

const num = (props: Props, name: string, fallback: number, low = -Infinity, high = Infinity) =>
  Math.min(high, Math.max(low, typeof props[name] === "number" ? (props[name] as number) : fallback));

const pair = (props: Props, name: string, fallback: Pair, low = -Infinity, high = Infinity): Pair => {
  const value = Array.isArray(props[name]) ? (props[name] as Pair) : fallback;
  return [Math.min(high, Math.max(low, value[0])), Math.min(high, Math.max(low, value[1]))];
};

const multiply = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [
  a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f,
];
const move = (matrix: Matrix, x: number, y: number) => multiply(matrix, [1, 0, 0, 1, x, y]);
function turn(matrix: Matrix, degrees: number): Matrix {
  const angle = (degrees * Math.PI) / 180;
  return multiply(matrix, [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0]);
}
const turnAround = (matrix: Matrix, degrees: number, x: number, y: number) =>
  move(turn(move(matrix, x, y), degrees), -x, -y);

const PLACE: Record<string, number> = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 };
const placeOf = (props: Props, name: string) => PLACE[props[name] as string] ?? 0.5;

export function carouselLayout(props: Props, [width, height]: Pair, reference: Pair): CarouselLayout {
  const type = ["vertical", "horizontalWheel", "verticalWheel"].find((each) => each === props.type) ?? "horizontal";
  const isWheel = type.endsWith("Wheel");
  const size = pair(props, "itemSize", [0.25, 0.155], 0.05, 1);
  const item: Pair = [size[0] * reference[0], size[1] * reference[1]];
  const itemScale = num(props, "itemScale", 1.2, 0.2, 3);
  const baseScale = Math.max(1, itemScale);
  // Each type reads only the alignment that it can use.
  const origin: Pair = [
    type.startsWith("vertical") ? placeOf(props, "itemHorizontalAlignment") : 0.5,
    type !== "vertical" ? placeOf(props, "itemVerticalAlignment") : 0.5,
  ];
  const start: Pair = isWheel
    ? wheelStart(props, type, [width, height], item, itemScale, origin)
    : lineStart(props, type, [width, height], item, itemScale, origin);
  start[0] += width * num(props, "horizontalOffset", 0, -1, 1);
  start[1] += height * num(props, "verticalOffset", 0, -1, 1);

  const place = isWheel ? wheelPlace(props, type, item) : linePlace(props, type, [width, height], item, reference);
  const [scaleBefore, scaleAfter] = isWheel ? [0, 0] : pair(props, "itemLinearScale", [0, 0], -0.5, 1);
  const items = (isWheel ? wheelOrder(props) : lineOrder(props, type, [width, height], item)).map((offset) => {
    let scale = offset === 0 ? itemScale : 1;
    scale += Math.abs(offset) * (offset < 0 ? scaleBefore : scaleAfter);
    return { offset, matrix: place(offset, start), scale: Math.max(0, scale / baseScale) };
  });
  return { item, base: [item[0] * baseScale, item[1] * baseScale], baseScale, origin, items };
}

// ── In a line ────────────────────────────────────────────────────────────

const stepOf = (props: Props, length: number) => length / num(props, "maxItemCount", 3, 0.5, 30);

function lineStart(props: Props, type: string, [width, height]: Pair, item: Pair, itemScale: number, origin: Pair): Pair {
  if (type === "vertical") return [(width - item[0]) * origin[0], (height - item[1]) / 2];
  // The reflection needs the space of one more item.
  const reflects = props.reflections === true;
  if (origin[1] === 0.5) return [(width - item[0]) / 2, (height - item[1] * (reflects ? 2 : 1)) / 2];
  const below = reflects ? item[1] * itemScale : 0;
  return [(width - item[0]) / 2, origin[1] === 1 ? height - item[1] - below : 0];
}

function linePlace(props: Props, type: string, [width, height]: Pair, item: Pair, reference: Pair) {
  const axis = type === "vertical" ? 1 : 0;
  const step = stepOf(props, axis ? height : width);
  const margins = pair(props, "selectedItemMargins", [0, 0], -1, 1);
  const [spaceBefore, spaceAfter] = pair(props, "itemLinearSpacing", [0, 0], -0.5, 1);
  const selected = pair(props, "selectedItemOffset", [0, 0], -1, 1);
  const diagonal = num(props, "itemDiagonalOffset", 0, -0.5, 0.5) * reference[1 - axis];
  const rotation = num(props, "itemAxisRotation", 0);

  return (offset: number, start: Pair): Matrix => {
    const distance = Math.abs(offset);
    const linear = offset < 0 ? spaceBefore : spaceAfter;
    // More space adds up; less space grows with the square.
    const grown = linear > 0 ? distance * (distance + 1) * 0.5 : -(distance * distance);
    const margin = offset < 0 ? -margins[0] : offset > 0 ? margins[1] : 0;
    const along = offset * step + Math.sign(offset) * grown * step * Math.abs(linear) + margin * reference[axis];
    // The two numbers are parts of the same side of the screen.
    const own: Pair = offset === 0 ? [selected[0] * reference[axis], selected[1] * reference[axis]] : [0, 0];
    const matrix: Matrix = [1, 0, 0, 1, start[0] + own[0] + (axis ? 0 : along), start[1] + own[1] + (axis ? along : 0)];
    const turned = rotation ? turnAround(matrix, rotation, item[0] / 2, item[1] / 2) : matrix;
    // With itemAxisRotation, the diagonal turns with the item.
    return axis ? move(turned, -diagonal * offset, 0) : move(turned, 0, -diagonal * offset);
  };
}

function lineOrder(props: Props, type: string, area: Pair, item: Pair): number[] {
  const axis = type === "vertical" ? 1 : 0;
  const step = stepOf(props, area[axis]);
  const reach = Math.ceil(num(props, "maxItemCount", 3, 0.5, 30) / 2) + 1;
  // A carousel that is not in the center shows more items at one side.
  const moved = num(props, axis ? "verticalOffset" : "horizontalOffset", 0, -1, 1);
  const more = moved ? Math.ceil((area[axis] * Math.abs(moved)) / Math.min(item[axis], step)) : 0;
  const first = -reach - (moved > 0 ? more : 0);
  const last = reach + 1 + (moved < 0 ? more : 0);
  const all = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const others = all.filter((offset) => offset !== 0);
  switch (props.itemStacking) {
    case "ascending":
      return all;
    case "ascendingRaised":
      return [...others, 0];
    case "descending":
      return all.reverse();
    case "descendingRaised":
      return [...others.reverse(), 0];
    default:
      return inward(all);
  }
}

/** Each side from the outside to the inside; the selected one is on top. */
const inward = (all: number[]) => [
  ...all.filter((offset) => offset < 0),
  ...all.filter((offset) => offset > 0).reverse(),
  0,
];

// ── In a wheel ───────────────────────────────────────────────────────────

function wheelOrder(props: Props): number[] {
  const before = Math.round(num(props, "itemsBeforeCenter", 8, 0, 20));
  const after = Math.round(num(props, "itemsAfterCenter", 8, 0, 20));
  return inward(Array.from({ length: before + after + 1 }, (_, i) => i - before));
}

function wheelStart(props: Props, type: string, [width, height]: Pair, item: Pair, itemScale: number, origin: Pair): Pair {
  if (type === "horizontalWheel") {
    const grown = item[1] * itemScale - item[1];
    const wheel = placeOf(props, "wheelVerticalAlignment");
    const x = width / 2 - item[1] / 2;
    // The item is on its side here: it starts at its lower left corner.
    if (wheel === 0) return [x, item[0] - (item[0] - item[1]) / 2 + grown * origin[1]];
    if (wheel === 1) return [x, height + (item[0] - item[1]) / 2 - grown * (1 - origin[1])];
    return [x, height / 2 + item[0] / 2 + grown * (origin[1] - 0.5)];
  }
  const grown = item[0] * itemScale - item[0];
  const wheel = placeOf(props, "wheelHorizontalAlignment");
  const y = (height - item[1]) / 2;
  if (wheel === 0) return [grown * origin[0], y];
  if (wheel === 1) return [width - item[0] - grown * (1 - origin[0]), y];
  return [(width - item[0]) / 2 + grown * (origin[0] - 0.5), y];
}

function wheelPlace(props: Props, type: string, item: Pair) {
  const isHorizontal = type === "horizontalWheel";
  const isStraight = props.itemAxisHorizontal === true;
  const rotation = num(props, "itemRotation", 7.5);
  const center = pair(props, "itemRotationOrigin", [-3, 0.5]);
  const [x, y] = [center[0] * item[0], isStraight ? 0 : center[1] * item[1]];

  return (offset: number, start: Pair): Matrix => {
    let matrix: Matrix = [1, 0, 0, 1, ...start];
    // A horizontal wheel is a vertical one on its side, with each item turned back.
    if (isHorizontal) matrix = turn(matrix, -90);
    const turned = turnAround(matrix, rotation * offset, x, y);
    // Straight items take only the position on the wheel.
    if (isStraight) matrix = [matrix[0], matrix[1], matrix[2], matrix[3], turned[4], turned[5]];
    else matrix = turned;
    return isHorizontal ? turnAround(matrix, 90, item[0] / 2, item[1] / 2) : matrix;
  };
}
