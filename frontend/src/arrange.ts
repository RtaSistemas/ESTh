// Aligns and distributes elements. All in pixels of the ES-DE screen: the result is how far each one moves.

import type { PixelBox } from "./geometry";

export type Side = "left" | "centerH" | "right" | "top" | "centerV" | "bottom";
export type Move = [number, number];

/** The box that a turned element fills on the screen. */
export function outline(box: PixelBox, rotation = 0, rotationOrigin: [number, number] = [0.5, 0.5]): PixelBox {
  if (!rotation) return box;
  const [sin, cos] = [Math.sin((rotation * Math.PI) / 180), Math.cos((rotation * Math.PI) / 180)];
  const pivot = [box.x + rotationOrigin[0] * box.width, box.y + rotationOrigin[1] * box.height];
  const corners = [0, 1].flatMap((h) =>
    [0, 1].map((v) => {
      const [x, y] = [box.x + h * box.width - pivot[0], box.y + v * box.height - pivot[1]];
      return { x: pivot[0] + x * cos - y * sin, y: pivot[1] + x * sin + y * cos, width: 0, height: 0 };
    })
  );
  return around(corners);
}

/** The smallest box with all of them in it. */
export function around(boxes: PixelBox[]): PixelBox {
  const [x, y] = [Math.min(...boxes.map((box) => box.x)), Math.min(...boxes.map((box) => box.y))];
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}

const PART: Record<Side, number> = { left: 0, centerH: 0.5, right: 1, top: 0, centerV: 0.5, bottom: 1 };

/** Puts one side, or the center, of each box on the same side of *target*. */
export function align(boxes: PixelBox[], side: Side, target: PixelBox): Move[] {
  const part = PART[side];
  const isAcross = side === "left" || side === "centerH" || side === "right";
  return boxes.map((box) =>
    isAcross
      ? [target.x - box.x + part * (target.width - box.width), 0]
      : [0, target.y - box.y + part * (target.height - box.height)]
  );
}

/** The same space between all of them. The first and the last stay. */
export function distribute(boxes: PixelBox[], axis: 0 | 1): Move[] {
  const start = (box: PixelBox) => (axis ? box.y : box.x);
  const length = (box: PixelBox) => (axis ? box.height : box.width);
  const order = boxes.map((_, index) => index).sort((a, b) => start(boxes[a]) - start(boxes[b]));
  const [first, last] = [boxes[order[0]], boxes[order[order.length - 1]]];
  const used = boxes.reduce((sum, box) => sum + length(box), 0);
  const gap = (start(last) + length(last) - start(first) - used) / (boxes.length - 1);
  const moves: Move[] = boxes.map(() => [0, 0]);
  let next = start(first);
  for (const index of order) {
    moves[index][axis] = next - start(boxes[index]);
    next += length(boxes[index]) + gap;
  }
  return moves;
}

/** The box fills the whole screen, or more. One pixel of tolerance: themes write 0.9999. */
export const covers = ({ x, y, width, height }: PixelBox, [screenW, screenH]: [number, number]) =>
  x <= 1 && y <= 1 && x + width >= screenW - 1 && y + height >= screenH - 1;

export const touches = (a: PixelBox, b: PixelBox) =>
  a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

/** The point is in the box, which can be turned. */
export function contains(
  box: PixelBox,
  point: { x: number; y: number },
  rotation = 0,
  rotationOrigin: [number, number] = [0.5, 0.5]
): boolean {
  // Turns the point back around the same pivot, in place of the box.
  const pivot = { x: box.x + rotationOrigin[0] * box.width, y: box.y + rotationOrigin[1] * box.height };
  const angle = (-rotation * Math.PI) / 180;
  const [dx, dy] = [point.x - pivot.x, point.y - pivot.y];
  const at = {
    x: pivot.x + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: pivot.y + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
  return touches(box, { ...at, width: 0, height: 0 });
}

/** The positions to which a side or a center can snap: on the x axis, and on the y axis. */
export type Lines = [number[], number[]];

/** The sides and the center of each box. */
export const linesOf = (boxes: PixelBox[]): Lines => [
  boxes.flatMap(({ x, width }) => [x, x + width / 2, x + width]),
  boxes.flatMap(({ y, height }) => [y, y + height / 2, y + height]),
];

/** The line that one of the *points* is nearest to, and the distance to it; null if all are farther than *reach*. */
export function nearestLine(points: number[], lines: number[], reach: number): { line: number; distance: number } | null {
  let found: { line: number; distance: number } | null = null;
  for (const point of points) {
    for (const line of lines) {
      const distance = line - point;
      if (Math.abs(distance) <= reach && (!found || Math.abs(distance) < Math.abs(found.distance))) found = { line, distance };
    }
  }
  return found;
}
