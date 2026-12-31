import { useEffect, useRef, useState } from "react";
import type Konva from "konva";
import { Stage, Layer, Rect, Text as KonvaText, Label, Tag, Group, Shape } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { around } from "../arrange";
import { boxToPosAndSize, boxTopLeftToPos, resizeBox, resolveElementBox } from "../geometry";
import type { Handle, PixelBox } from "../geometry";
import { drawOrder, editTarget, type Item } from "../items";
import { isHidden, drawElement, elementSize, type Scene } from "../render/elements";
import type { Schema } from "../schema/types";

/** New position of an element and, if its size changed, the size property. */
export interface Placement {
  id: string;
  pos: [number, number];
  size?: { property: string; value: [number, number] };
}

interface CanvasProps {
  items: Item[];
  schema: Schema;
  scene: Scene;
  selected: string[];
  // additive = shift pressed (adds to/removes from the set); without shift, this
  // element replaces the whole selection.
  onSelect: (id: string, additive: boolean) => void;
  onDeselect: () => void;
  // One Undo step, for one element or for a group.
  onPlace: (placements: Placement[]) => void;
  /** Page pixels for each ES-DE pixel. */
  scale: number;
  /** Distance between the grid lines, as a fraction of the screen; null without a grid. */
  grid: number | null;
  /** Draws again at each screen refresh. */
  isPlaying: boolean;
}

// Only the blue tones of the app, so that the marks do not compete with the
// colors of the theme. Each one was checked against the canvas background
// (#141620): the first three have a contrast of 3.84:1 or more, and the fourth,
// used only as the selection outline and never as a fill, 7.16:1.
const CANVAS_HEX = {
  slateBlue: "#5d80ab", // contrast 4.41
  teal: "#458487", // contrast 4.21
  indigo: "#6272a5", // contrast 3.84
  lightBlue: "#4a90ff", // only for the selection outline
} as const;

// In the file mode, a background color shows the area of each element even without
// an image or a text. Only 3 hues: the types differ by opacity.
const FALLBACK_COLOR: Record<string, string> = {
  carousel: `${CANVAS_HEX.indigo}66`,
  grid: `${CANVAS_HEX.teal}66`,
  textlist: `${CANVAS_HEX.slateBlue}66`,
  image: `${CANVAS_HEX.slateBlue}e6`,
  text: `${CANVAS_HEX.teal}e6`,
  video: `${CANVAS_HEX.indigo}e6`,
  animation: `${CANVAS_HEX.teal}b3`,
  badges: `${CANVAS_HEX.slateBlue}b3`,
  rating: `${CANVAS_HEX.teal}b3`,
  datetime: `${CANVAS_HEX.indigo}73`,
  gamelistinfo: `${CANVAS_HEX.slateBlue}73`,
  helpsystem: `${CANVAS_HEX.teal}73`,
  clock: `${CANVAS_HEX.teal}4d`,
  systemstatus: `${CANVAS_HEX.indigo}4d`,
};

const SELECTION_COLOR = CANVAS_HEX.lightBlue;

// The handles of the selection: the corners, and the middle of each side.
const HANDLES: Array<{ name: string; handle: Handle; cursor: string }> = [
  { name: "n", handle: [0.5, 0], cursor: "ns-resize" },
  { name: "s", handle: [0.5, 1], cursor: "ns-resize" },
  { name: "w", handle: [0, 0.5], cursor: "ew-resize" },
  { name: "e", handle: [1, 0.5], cursor: "ew-resize" },
  { name: "nw", handle: [0, 0], cursor: "nwse-resize" },
  { name: "ne", handle: [1, 0], cursor: "nesw-resize" },
  { name: "sw", handle: [0, 1], cursor: "nesw-resize" },
  { name: "se", handle: [1, 1], cursor: "nwse-resize" },
];
/** A shorter side has no handle in the middle: the corners would be under it. In page pixels. */
const MIN_SIDE = 40;

// Some elements (image, video, text... see es_de_elements.py) have no default
// `pos` in ES-DE. All of them at 0 0 would hide each other; so each one gets its
// own place, with a dashed outline to show that it is not the real position in
// the theme.
const UNPOSITIONED_COLUMNS = 6;
const UNPOSITIONED_STEP = 0.05;
function fallbackPos(index: number): [number, number] {
  const slot = index % 24;
  return [
    0.02 + (slot % UNPOSITIONED_COLUMNS) * UNPOSITIONED_STEP,
    0.02 + Math.floor(slot / UNPOSITIONED_COLUMNS) * UNPOSITIONED_STEP,
  ];
}

interface Placed {
  item: Item;
  origin: [number, number];
  positioned: boolean;
  box: PixelBox;
  rotation: number;
  rotationOrigin: [number, number];
}

function place(item: Item, index: number, scene: Scene): Placed {
  const { properties } = item.element;
  const pair = (name: string) => properties[name] as [number, number] | undefined;
  const [width, height] = elementSize(item.element, scene);
  const origin = pair("origin") ?? [0, 0];
  const size: [number, number] = [width / scene.reference[0], height / scene.reference[1]];
  return {
    item,
    origin,
    positioned: pair("pos") != null || !scene.placeholders,
    // In the full theme, what has no `pos` is at 0 0, as in ES-DE.
    box: resolveElementBox(pair("pos") ?? (scene.placeholders ? fallbackPos(index) : [0, 0]), size, origin, scene.reference),
    rotation: (properties.rotation as number) ?? 0,
    rotationOrigin: pair("rotationOrigin") ?? [0.5, 0.5],
  };
}

/** The property that gives the size; null if the type has none or if it comes from another file. */
function sizeProperty(item: Item, schema: Schema): string | null {
  const known = schema.elements[item.element.type]?.properties.map(({ name }) => name) ?? [];
  if (!known.includes("size")) return null;
  const used = ["size", "maxSize", "cropSize"].find((name) => item.element.properties[name] != null) ?? "size";
  return editTarget(item, used) === null ? null : used;
}

/** `0.2 0`: ES-DE finds the other side, from the ratio of the picture or from the text. */
function hasFreeSide(item: Item, property: string): boolean {
  const value = item.element.properties[property] as [number, number] | undefined;
  return !!value && (value[0] === 0) !== (value[1] === 0);
}
const hasPicture = ({ element: { type } }: Item) => type === "image" || type === "video" || type === "animation";

const isMovable = (item: Item) => editTarget(item, "pos") !== null;

// Position/size of a group member as a fraction of the box around the whole
// group: so a group resize only applies these fractions to the new box, without
// special cases for 1 or N elements.
interface ResizeMember {
  placed: Placed;
  property: string;
  rel: { x: number; y: number; w: number; h: number };
}

interface ResizeState {
  handle: Handle;
  /** Before the drag, and now. */
  start: PixelBox;
  box: PixelBox;
  members: ResizeMember[];
}

function relativeBoxToAbsolute(groupBox: PixelBox, rel: ResizeMember["rel"]): PixelBox {
  return {
    x: groupBox.x + rel.x * groupBox.width,
    y: groupBox.y + rel.y * groupBox.height,
    width: rel.w * groupBox.width,
    height: rel.h * groupBox.height,
  };
}

export function Canvas({
  items,
  schema,
  scene,
  selected,
  onSelect,
  onDeselect,
  onPlace,
  scale: displayScale,
  grid,
  isPlaying,
}: CanvasProps) {
  const { reference } = scene;
  const [refW, refH] = reference;
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);

  const layer = useRef<Konva.Layer>(null);
  useEffect(() => {
    if (!isPlaying) return;
    let next = requestAnimationFrame(function draw() {
      layer.current?.batchDraw();
      next = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(next);
  }, [isPlaying]);

  // The handle under the mouse can disappear, and its cursor with it.
  useEffect(() => {
    layer.current?.getStage().container().style.removeProperty("cursor");
  }, [selected]);

  /** The nearest point of the grid, in pixels. */
  const snap = ({ x, y }: { x: number; y: number }) =>
    grid === null
      ? { x, y }
      : { x: Math.round(x / (grid * refW)) * grid * refW, y: Math.round(y / (grid * refH)) * grid * refH };

  const drawn = drawOrder(items, schema)
    .map((item) => {
      const placed = place(item, items.indexOf(item), scene);
      // During the resize, each member follows the box of the group live.
      const member = resizeState?.members.find(({ placed: { item: { id } } }) => id === item.id);
      return member ? { ...placed, box: relativeBoxToAbsolute(resizeState!.box, member.rel) } : placed;
    })
    // A hidden element, chosen in the list, appears only with its outline.
    .filter(({ item }) => scene.placeholders || !isHidden(item.element) || selected.includes(item.id));

  const chosen = drawn.filter(({ item }) => selected.includes(item.id));

  function handleDragEnd(dragged: Placed, topLeft: { x: number; y: number }) {
    const move = { x: topLeft.x - dragged.box.x, y: topLeft.y - dragged.box.y };
    // Dragging a group member moves the whole group by the same distance.
    const isGroup = chosen.length > 1 && chosen.includes(dragged);
    const moved = isGroup ? chosen.filter(({ item }) => isMovable(item)) : [dragged];
    onPlace(
      moved.map(({ item, box, origin }) => ({
        id: item.id,
        pos: boxTopLeftToPos(
          { x: box.x + move.x, y: box.y + move.y },
          [box.width / refW, box.height / refH],
          origin,
          reference
        ),
      }))
    );
  }

  const resizable = chosen.map((placed) => sizeProperty(placed.item, schema));
  const selectedBox = chosen.length ? around(chosen.map(({ box }) => box)) : null;
  const canResize =
    selectedBox !== null &&
    resizable.every((property) => property !== null) &&
    chosen.every(({ item, rotation }) => isMovable(item) && !rotation);

  function handleResizeDragStart(handle: Handle) {
    if (!selectedBox) return;
    setResizeState({
      handle,
      start: selectedBox,
      box: selectedBox,
      members: chosen.map((placed, index) => ({
        placed,
        property: resizable[index]!,
        rel: {
          x: (placed.box.x - selectedBox.x) / selectedBox.width,
          y: (placed.box.y - selectedBox.y) / selectedBox.height,
          w: placed.box.width / selectedBox.width,
          h: placed.box.height / selectedBox.height,
        },
      })),
    });
  }

  function groupBoxAt(e: KonvaEventObject<DragEvent>, handleSize: number): PixelBox {
    const { handle, start, members } = resizeState!;
    const point = snap({ x: e.target.x() + handleSize / 2, y: e.target.y() + handleSize / 2 });
    // A picture with a free side always has the ratio of its file.
    const keepsRatio =
      e.evt.shiftKey || members.some(({ placed: { item }, property }) => hasPicture(item) && hasFreeSide(item, property));
    return resizeBox(start, handle, point, keepsRatio);
  }

  function handleResizeDragEnd(e: KonvaEventObject<DragEvent>, handleSize: number) {
    if (!resizeState) return;
    const groupBox = groupBoxAt(e, handleSize);
    onPlace(
      resizeState.members.map(({ placed: { item, origin }, property, rel }) => {
        const { pos, size } = boxToPosAndSize(relativeBoxToAbsolute(groupBox, rel), origin, reference);
        // `0.2 0` stays "width 0.2, height free", but not if the user drags that side of a text.
        const before = item.element.properties[property] as [number, number];
        const isOneSide = !hasPicture(item) && resizeState.handle.includes(0.5);
        const value = hasFreeSide(item, property)
          ? (size.map((length, axis) =>
              before[axis] || (isOneSide && resizeState.handle[axis] !== 0.5) ? length : 0
            ) as [number, number])
          : size;
        return { id: item.id, pos, size: { property, value } };
      })
    );
    setResizeState(null);
  }

  return (
    <Stage
      width={refW * displayScale}
      height={refH * displayScale}
      scaleX={displayScale}
      scaleY={displayScale}
      className="canvas-frame"
      onClick={(e) => e.target === e.target.getStage() && onDeselect()}
    >
      <Layer ref={layer}>
        {/* ES-DE starts with a black screen. */}
        {!scene.placeholders && <Rect width={refW} height={refH} fill="#000000" listening={false} />}
        {drawn.map((placed) => {
          const { item, box, rotation, rotationOrigin, positioned } = placed;
          const { element, id } = item;
          const pivot = { x: rotationOrigin[0] * box.width, y: rotationOrigin[1] * box.height };
          const isSelected = selected.includes(id);
          const empty =
            scene.placeholders &&
            !(["text", "datetime", "gamelistinfo"].includes(element.type) ||
              (element.type === "image" && scene.image((element.properties.path as string) ?? "")) ||
              (element.type === "animation" && scene.animation((element.properties.path as string) ?? "")));
          return (
            <Group
              key={id}
              x={box.x + pivot.x}
              y={box.y + pivot.y}
              offsetX={pivot.x}
              offsetY={pivot.y}
              rotation={rotation}
              draggable={isMovable(item)}
              onClick={(e) => onSelect(id, e.evt.shiftKey)}
              onTap={() => onSelect(id, false)}
              onDragStart={() => !isSelected && onSelect(id, false)}
              onDragMove={(e) => {
                const at = snap({ x: e.target.x() - pivot.x, y: e.target.y() - pivot.y });
                // Shift: only in the direction in which it went farther.
                if (e.evt.shiftKey) {
                  if (Math.abs(at.x - box.x) < Math.abs(at.y - box.y)) at.x = box.x;
                  else at.y = box.y;
                }
                e.target.position({ x: at.x + pivot.x, y: at.y + pivot.y });
              }}
              onDragEnd={(e) => {
                const at = { x: e.target.x() - pivot.x, y: e.target.y() - pivot.y };
                // If the edit changes nothing, the element goes back to its place.
                e.target.position({ x: box.x + pivot.x, y: box.y + pivot.y });
                handleDragEnd(placed, at);
              }}
            >
              <Rect
                width={box.width}
                height={box.height}
                // Transparent still gets the click: the whole area of the element.
                fill={empty ? FALLBACK_COLOR[element.type] ?? "#88888855" : "#00000000"}
                cornerRadius={empty ? 4 / displayScale : 0}
              />
              <Shape
                listening={false}
                sceneFunc={(context) =>
                  drawElement(context._context, element, [box.width, box.height], scene)
                }
              />
              {(isSelected || !positioned) && (
                <Rect
                  width={box.width}
                  height={box.height}
                  stroke={isSelected ? SELECTION_COLOR : "#e8e9eccc"}
                  strokeWidth={(isSelected ? 2 : 1.5) / displayScale}
                  dash={positioned ? undefined : [6 / displayScale, 4 / displayScale]}
                  listening={false}
                />
              )}
            </Group>
          );
        })}
        {grid !== null && (
          <Shape
            listening={false}
            stroke="#7aa2f766"
            strokeWidth={1 / displayScale}
            sceneFunc={(context, shape) => {
              context.beginPath();
              for (let line = 1; line * grid < 1 - 1e-6; line++) {
                context.moveTo(line * grid * refW, 0);
                context.lineTo(line * grid * refW, refH);
                context.moveTo(0, line * grid * refH);
                context.lineTo(refW, line * grid * refH);
              }
              context.strokeShape(shape);
            }}
          />
        )}
        {/* Label above the element; without space, below it; if it fills the screen, inside.
            With the full theme, only the selected one has a label. */}
        {(scene.placeholders ? drawn : chosen).map(({ item, box, positioned }) => {
          const isSelected = selected.includes(item.id);
          const { type, name } = item.element;
          const fontSize = 11 / displayScale;
          const gap = 5 / displayScale;
          const tagHeight = fontSize + 8 / displayScale;
          const above = box.y - gap - tagHeight;
          const below = box.y + box.height + gap;
          const y = above >= 0 ? above : below + tagHeight <= refH ? below : box.y + gap;
          return (
            <Label key={`label-${item.id}`} x={Math.max(0, box.x)} y={y} listening={false}>
              <Tag fill={isSelected ? SELECTION_COLOR : "#0b0c0fcc"} cornerRadius={3 / displayScale} />
              <KonvaText
                text={positioned ? `${type}:${name}` : `${type}:${name} · no real pos`}
                fontSize={fontSize}
                fontFamily="Inter Variable, sans-serif"
                padding={4 / displayScale}
                fill={isSelected ? "#ffffff" : "#e8e9ec"}
                fontStyle={isSelected ? "bold" : "normal"}
              />
            </Label>
          );
        })}
        {canResize &&
          HANDLES.map(({ name, handle, cursor }) => {
            const isTooShort =
              (handle[0] === 0.5 && selectedBox.width * displayScale < MIN_SIDE) ||
              (handle[1] === 0.5 && selectedBox.height * displayScale < MIN_SIDE);
            if (isTooShort) return null;
            const handleSize = 8 / displayScale;
            const point = {
              x: selectedBox.x + handle[0] * selectedBox.width,
              y: selectedBox.y + handle[1] * selectedBox.height,
            };
            const showCursor = (e: KonvaEventObject<MouseEvent>, value: string) => {
              e.target.getStage()!.container().style.cursor = value;
            };
            return (
              <Rect
                key={name}
                x={point.x - handleSize / 2}
                y={point.y - handleSize / 2}
                width={handleSize}
                height={handleSize}
                fill="#ffffff"
                stroke={SELECTION_COLOR}
                strokeWidth={1.5 / displayScale}
                cornerRadius={2 / displayScale}
                draggable
                onMouseEnter={(e) => showCursor(e, cursor)}
                onMouseLeave={(e) => showCursor(e, "")}
                onDragStart={() => handleResizeDragStart(handle)}
                onDragMove={(e) =>
                  resizeState && setResizeState({ ...resizeState, box: groupBoxAt(e, handleSize) })
                }
                onDragEnd={(e) => handleResizeDragEnd(e, handleSize)}
              />
            );
          })}
      </Layer>
    </Stage>
  );
}
