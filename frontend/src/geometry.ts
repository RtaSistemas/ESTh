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
