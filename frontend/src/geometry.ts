// Mirrors backend/app/geometry.py: the same logic, so that the canvas does not
// need the backend on each frame of a drag.

export interface PixelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function resolveElementBox(
  pos: [number, number],
  size: [number, number],
  origin: [number, number],
  reference: [number, number]
): PixelBox {
  const [refW, refH] = reference;
  const posPxX = pos[0] * refW;
  const posPxY = pos[1] * refH;
  const sizePxX = size[0] * refW;
  const sizePxY = size[1] * refH;

  return {
    x: posPxX - origin[0] * sizePxX,
    y: posPxY - origin[1] * sizePxY,
    width: sizePxX,
    height: sizePxY,
  };
}

// Inverse, used in the onDragEnd of Konva to write the normalized `pos`.
export function boxTopLeftToPos(
  topLeft: { x: number; y: number },
  size: [number, number],
  origin: [number, number],
  reference: [number, number]
): [number, number] {
  const [refW, refH] = reference;
  const sizePxX = size[0] * refW;
  const sizePxY = size[1] * refH;

  const posPxX = topLeft.x + origin[0] * sizePxX;
  const posPxY = topLeft.y + origin[1] * sizePxY;

  return [posPxX / refW, posPxY / refH];
}

// Inverse of resolveElementBox when pos AND size change together (resize with a
// handle): from the final rectangle in pixels and the current origin, returns the
// normalized pos and size, ready for the model.
export function boxToPosAndSize(
  box: PixelBox,
  origin: [number, number],
  reference: [number, number]
): { pos: [number, number]; size: [number, number] } {
  const [refW, refH] = reference;
  const size: [number, number] = [box.width / refW, box.height / refH];
  const pos = boxTopLeftToPos({ x: box.x, y: box.y }, size, origin, reference);
  return { pos, size };
}

/** The part of the box that a handle moves: 0 is left or top, 1 is right or bottom, 0.5 does not move. */
export type Handle = [0 | 0.5 | 1, 0 | 0.5 | 1];

const MIN_BOX_PX = 12; // prevents size 0

/** The box after the handle goes to *point*. The opposite side stays. */
export function resizeBox(box: PixelBox, handle: Handle, point: { x: number; y: number }, keepsRatio: boolean): PixelBox {
  const start = [box.x, box.y];
  const old = [box.width, box.height];
  const to = [point.x, point.y];
  const fixed = handle.map((part, axis) => start[axis] + (1 - part) * old[axis]);
  const isMoved = handle.map((part) => part !== 0.5);
  // On the other side of the fixed point, the box turns over.
  const goesBack = handle.map((part, axis) => (to[axis] === fixed[axis] ? part === 0 : to[axis] < fixed[axis]));
  let size = old.map((length, axis) => (isMoved[axis] ? Math.max(MIN_BOX_PX, Math.abs(to[axis] - fixed[axis])) : length));
  if (keepsRatio) {
    const factor = Math.max(...size.flatMap((length, axis) => (isMoved[axis] ? [length / (old[axis] || length)] : [])));
    size = old.map((length) => length * factor);
  }
  const [x, y] = size.map((length, axis) =>
    isMoved[axis] ? fixed[axis] - (goesBack[axis] ? length : 0) : start[axis] + (old[axis] - length) / 2
  );
  return { x, y, width: size[0], height: size[1] };
}

/** How the panel shows a part of the screen. The theme always has the part, from 0 to 1. */
export type Unit = "px" | "%";

/** The pixels of 1, on each axis, for a property with this `unit` of the schema. */
export function pixelsOf(unit: string, [width, height]: [number, number]): [number, number] {
  if (unit === "screen") return [width, height];
  const length = unit === "width" ? width : unit === "height" ? height : Math.min(width, height);
  return [length, length];
}

/** From the part of the screen to the number in the field. */
export function toUnit(value: number, pixels: number, unit: Unit): number {
  const [factor, round] = unit === "px" ? [pixels, 10] : [100, 100];
  return Math.round(value * factor * round) / round;
}

export const fromUnit = (shown: number, pixels: number, unit: Unit): number => shown / (unit === "px" ? pixels : 100);
