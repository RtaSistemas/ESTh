import { forwardRef, useImperativeHandle, useState } from "react";
import { Group, Label, Layer, Line, Rect, Tag, Text } from "react-konva";
import type { PixelBox } from "../geometry";

/** The place of an element, with its rotation. */
export interface Outline {
  box: PixelBox;
  rotation: number;
  rotationOrigin: [number, number];
}

export interface Marks {
  /** What a click would select. */
  hover?: Outline & { name: string };
  /** The area that the user draws, and what is in it. */
  area?: PixelBox;
  touched?: Outline[];
  /** The lines to which the drag snapped, on each axis. */
  guides?: [number | null, number | null];
  /** Where the dragged element is. */
  position?: { box: PixelBox; text: string };
}

export interface MarksHandle {
  /** Replaces all the marks. */
  show: (marks: Marks) => void;
}

interface CanvasMarksProps {
  reference: [number, number];
  scale: number;
}

/** --accent and --on-accent of styles.css. The dark edge keeps it visible on a light theme. */
export const SELECTION = "#00eaff";
export const ON_SELECTION = "#03191c";
const HOVER = "#a6f7ff";
// Not a cyan: a guide must not look like the outline of the selection.
const GUIDE = "#ff5fa2";

/**
 * The marks that follow the mouse. They have their own layer and state: a move of the
 * mouse does not draw the theme again.
 */
export const CanvasMarks = forwardRef<MarksHandle, CanvasMarksProps>(function CanvasMarks({ reference, scale }, ref) {
  const [{ hover, area, touched = [], guides = [null, null], position }, setMarks] = useState<Marks>({});
  useImperativeHandle(ref, () => ({ show: setMarks }), []);
  const [width, height] = reference;
  const px = 1 / scale;

  const outline = ({ box, rotation, rotationOrigin }: Outline, key: string | number, stroke: string, dash?: number[]) => {
    const pivot = { x: rotationOrigin[0] * box.width, y: rotationOrigin[1] * box.height };
    return (
      <Group key={key} x={box.x + pivot.x} y={box.y + pivot.y} offsetX={pivot.x} offsetY={pivot.y} rotation={rotation}>
        <Rect width={box.width} height={box.height} stroke={ON_SELECTION} strokeWidth={3 * px} />
        <Rect width={box.width} height={box.height} stroke={stroke} strokeWidth={1.5 * px} dash={dash} />
      </Group>
    );
  };
  const label = (x: number, y: number, text: string, fill: string, color: string) => (
    <Label x={Math.max(0, x)} y={y}>
      <Tag fill={fill} cornerRadius={3 * px} />
      <Text text={text} fontSize={11 * px} fontFamily="Inter Variable, sans-serif" padding={4 * px} fill={color} />
    </Label>
  );
  const tagHeight = 19 * px;
  const gap = 5 * px;

  return (
    <Layer listening={false}>
      {hover && outline(hover, "hover", HOVER, [5 * px, 3 * px])}
      {hover &&
        label(
          hover.box.x,
          hover.box.y - gap - tagHeight >= 0 ? hover.box.y - gap - tagHeight : hover.box.y + gap,
          hover.name,
          "#0b0c0fdd",
          "#e8e9ec"
        )}
      {touched.map((each, index) => outline(each, index, SELECTION))}
      {area && <Rect {...area} stroke={ON_SELECTION} strokeWidth={3 * px} />}
      {area && <Rect {...area} fill={`${SELECTION}24`} stroke={SELECTION} strokeWidth={px} />}
      {guides[0] !== null && <Line points={[guides[0], 0, guides[0], height]} stroke={GUIDE} strokeWidth={px} />}
      {guides[1] !== null && <Line points={[0, guides[1], width, guides[1]]} stroke={GUIDE} strokeWidth={px} />}
      {position &&
        label(
          position.box.x,
          Math.min(position.box.y + position.box.height + gap, height - tagHeight),
          position.text,
          GUIDE,
          "#1b0710"
        )}
    </Layer>
  );
});
