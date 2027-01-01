import { useEffect, useImperativeHandle, useRef, useState, type MutableRefObject, type Ref } from "react";
import type Konva from "konva";
import { Stage, Layer, Rect, Text as KonvaText, Label, Tag, Group, Shape } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { around, contains, linesOf, nearestLine, outline, touches, type Lines } from "../arrange";
import { boxToPosAndSize, boxTopLeftToPos, resizeBox, resolveElementBox } from "../geometry";
import type { Handle, PixelBox } from "../geometry";
import { drawOrder, editTarget, type Item } from "../items";
import { isHidden, drawElement, elementSize, type Scene } from "../render/elements";
import type { Schema } from "../schema/types";
import { CanvasMarks, ON_SELECTION, SELECTION, type MarksHandle } from "./CanvasMarks";

/** New position of an element and, if its size changed, the size property. */
export interface Placement {
  id: string;
  pos: [number, number];
  size?: { property: string; value: [number, number] };
}

/** What is only of the editor: the frame and the handles of the selection, the labels and the grid. */
const MARK = "mark";

export interface CanvasHandle {
  /** Gives the drawing without the marks. It is only valid during the call. */
  withoutMarks: (use: (canvas: HTMLCanvasElement) => void) => void;
}

interface CanvasProps {
  handle?: Ref<CanvasHandle>;
  items: Item[];
  schema: Schema;
  scene: Scene;
  selected: string[];
  // additive = shift pressed (adds to/removes from the set); without shift, this
  // element replaces the whole selection.
  onSelect: (id: string, additive: boolean) => void;
  /** The elements in an area; additive = they join the selection. */
  onSelectArea: (ids: string[], additive: boolean) => void;
  /** The mouse does not select or move these. */
  locked: Set<string>;
  /** The canvas does not show these, except the outline of a selected one. */
  concealed: Set<string>;
  /** A right-click: what is at the point, from front to back. */
  onMenu: (ids: string[], at: { x: number; y: number }) => void;
  /** Receives the function that shows an element of the list on the canvas. */
  hover: MutableRefObject<(id: string | null) => void>;
  // One Undo step, for one element or for a group.
  onPlace: (placements: Placement[]) => void;
  /** Page pixels for each ES-DE pixel. */
  scale: number;
  /** Distance between the grid lines, as a fraction of the screen; null without a grid. */
  grid: number | null;
  /** What the user drags snaps to the other elements and to the screen. */
  guides: boolean;
  /** Draws again at each screen refresh. */
  isPlaying: boolean;
}

// Quiet tones, so that the areas do not compete with the colors of the theme.
// Each one has a contrast of 3.84:1 or more on a dark background.
const CANVAS_HEX = {
  slateBlue: "#5d80ab", // contrast 4.41
  teal: "#458487", // contrast 4.21
  indigo: "#6272a5", // contrast 3.84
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
/** An element nearer than this to a line snaps to it. In page pixels. */
const SNAP_REACH = 6;
/** A shorter move of the mouse is a click. In page pixels. */
const MIN_AREA = 3;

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
  handle,
  items,
  schema,
  scene,
  selected,
  onSelect,
  onSelectArea,
  locked,
  concealed,
  onMenu,
  hover,
  onPlace,
  scale: displayScale,
  grid,
  guides,
  isPlaying,
}: CanvasProps) {
  const { reference } = scene;
  const [refW, refH] = reference;
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);

  const layer = useRef<Konva.Layer>(null);
  const marks = useRef<MarksHandle>(null);
  useImperativeHandle(handle, () => ({
    withoutMarks: (use) => {
      const drawn = layer.current;
      if (!drawn) return;
      const hidden = drawn.find(`.${MARK}`);
      hidden.forEach((node) => node.hide());
      drawn.draw();
      use(drawn.getNativeCanvasElement());
      hidden.forEach((node) => node.show());
      drawn.draw();
    },
  }), []);
  const nodes = useRef(new Map<string, Konva.Group>());
  // The label and the handles stay behind during a drag: they go away until its end.
  const [isMoving, setIsMoving] = useState(false);
  // Found once for each drag: the others do not move.
  const lines = useRef<Lines | null>(null);
  const isDrawingArea = useRef(false);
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
  useEffect(() => {
    if (!isDrawingArea.current) marks.current?.show({});
  }, [items, selected, concealed, locked]);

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
    .filter(
      ({ item }) =>
        selected.includes(item.id) || (!concealed.has(item.id) && (scene.placeholders || !isHidden(item.element)))
    );

  const chosen = drawn.filter(({ item }) => selected.includes(item.id));

  const canMove = ({ item }: Placed) => isMovable(item) && !locked.has(item.id);
  const outlineOf = ({ box, rotation, rotationOrigin }: Placed) => outline(box, rotation, rotationOrigin);

  hover.current = (id) => {
    if (isMoving || resizeState || isDrawingArea.current) return;
    const placed = id !== null && !selected.includes(id) && drawn.find(({ item }) => item.id === id);
    marks.current?.show(placed ? { hover: { ...placed, name: placed.item.element.name } } : {});
  };

  /** Dragging a group member moves the whole group by the same distance. */
  const movedWith = (dragged: Placed) =>
    chosen.length > 1 && chosen.includes(dragged) ? chosen.filter(canMove) : [dragged];

  /** The lines of the screen and of all that does not move. */
  function linesWithout(moved: Placed[]): Lines {
    return (lines.current ??= linesOf([
      { x: 0, y: 0, width: refW, height: refH },
      ...drawn
        .filter((each) => !moved.includes(each) && !concealed.has(each.item.id) && !isHidden(each.item.element))
        .map(outlineOf),
    ]));
  }

  const usesGuides = (event: MouseEvent) => guides && grid === null && !event.altKey;

  function handleDragMove(e: KonvaEventObject<DragEvent>, dragged: Placed) {
    const { box, rotationOrigin } = dragged;
    const pivot = { x: rotationOrigin[0] * box.width, y: rotationOrigin[1] * box.height };
    const at = snap({ x: e.target.x() - pivot.x, y: e.target.y() - pivot.y });
    const move = [at.x - box.x, at.y - box.y];
    // Shift: only in the direction in which it went farther.
    const still = e.evt.shiftKey ? (Math.abs(move[0]) < Math.abs(move[1]) ? 0 : 1) : null;
    if (still !== null) move[still] = 0;

    const moved = movedWith(dragged);
    const found: [number | null, number | null] = [null, null];
    if (usesGuides(e.evt)) {
      const all = around(moved.map(outlineOf));
      const own = linesOf([{ ...all, x: all.x + move[0], y: all.y + move[1] }]);
      const others = linesWithout(moved);
      for (const axis of [0, 1]) {
        const near = axis === still ? null : nearestLine(own[axis], others[axis], SNAP_REACH / displayScale);
        if (!near) continue;
        move[axis] += near.distance;
        found[axis] = near.line;
      }
    }
    for (const each of moved) {
      const [left, top] = [each.box.x + each.rotationOrigin[0] * each.box.width, each.box.y + each.rotationOrigin[1] * each.box.height];
      nodes.current.get(each.item.id)?.position({ x: left + move[0], y: top + move[1] });
    }
    const now = { ...box, x: box.x + move[0], y: box.y + move[1] };
    marks.current?.show({ guides: found, position: { box: now, text: `${Math.round(now.x)}, ${Math.round(now.y)}` } });
  }

  function handleDragEnd(dragged: Placed) {
    const { box: from, rotationOrigin } = dragged;
    const node = nodes.current.get(dragged.item.id)!;
    const move = {
      x: node.x() - from.x - rotationOrigin[0] * from.width,
      y: node.y() - from.y - rotationOrigin[1] * from.height,
    };
    const moved = movedWith(dragged);
    // If the edit changes nothing, the elements go back to their places.
    for (const { item, box, rotationOrigin: [h, v] } of moved) {
      nodes.current.get(item.id)?.position({ x: box.x + h * box.width, y: box.y + v * box.height });
    }
    lines.current = null;
    setIsMoving(false);
    marks.current?.show({});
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
    chosen.every((placed) => canMove(placed) && !placed.rotation);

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
    const found: [number | null, number | null] = [null, null];
    // With a fixed ratio, one side decides the other: it cannot stop at a line of its own.
    if (usesGuides(e.evt) && !keepsRatio) {
      const others = linesWithout(chosen);
      for (const [axis, name] of (["x", "y"] as const).entries()) {
        const near = handle[axis] === 0.5 ? null : nearestLine([point[name]], others[axis], SNAP_REACH / displayScale);
        if (!near) continue;
        point[name] = near.line;
        found[axis] = near.line;
      }
    }
    const box = resizeBox(start, handle, point, keepsRatio);
    marks.current?.show({ guides: found, position: { box, text: `${Math.round(box.width)} × ${Math.round(box.height)}` } });
    return box;
  }

  function handleResizeDragEnd(e: KonvaEventObject<DragEvent>, handleSize: number) {
    if (!resizeState) return;
    const groupBox = groupBoxAt(e, handleSize);
    lines.current = null;
    marks.current?.show({});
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

  /** Draws an area from an empty place. A click there only clears the selection. */
  function startArea(e: KonvaEventObject<MouseEvent>) {
    const stage = e.target.getStage()!;
    if (e.target !== stage || e.evt.button !== 0) return;
    const start = stage.getRelativePointerPosition();
    if (!start) return;
    isDrawingArea.current = true;
    let found: Placed[] | null = null;
    // The mouse can leave the canvas during the drag.
    const move = (event: MouseEvent) => {
      stage.setPointersPositions(event);
      const end = stage.getRelativePointerPosition()!;
      const area = {
        x: Math.min(start.x, end.x),
        y: Math.min(start.y, end.y),
        width: Math.abs(end.x - start.x),
        height: Math.abs(end.y - start.y),
      };
      if (!found && Math.max(area.width, area.height) * displayScale < MIN_AREA) return;
      found = drawn.filter((each) => !locked.has(each.item.id) && !concealed.has(each.item.id) && touches(outlineOf(each), area));
      marks.current?.show({ area, touched: found });
    };
    const end = (event: MouseEvent) => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", end);
      isDrawingArea.current = false;
      marks.current?.show({});
      onSelectArea(found?.map(({ item }) => item.id) ?? [], event.shiftKey);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", end);
  }

  function openMenu(e: KonvaEventObject<PointerEvent>) {
    e.evt.preventDefault();
    const stage = e.target.getStage()!;
    stage.setPointersPositions(e.evt);
    const point = stage.getRelativePointerPosition();
    if (!point) return;
    const found = drawn.filter(({ box, rotation, rotationOrigin }) => contains(box, point, rotation, rotationOrigin));
    onMenu(found.map(({ item }) => item.id).reverse(), { x: e.evt.clientX, y: e.evt.clientY });
  }

  return (
    <Stage
      width={refW * displayScale}
      height={refH * displayScale}
      scaleX={displayScale}
      scaleY={displayScale}
      className="canvas-frame"
      onMouseDown={startArea}
      onContextMenu={openMenu}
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
              ref={(node) => {
                if (node) nodes.current.set(id, node);
                else nodes.current.delete(id);
              }}
              // The mouse goes through a locked one, to what is behind it.
              listening={!locked.has(id)}
              draggable={canMove(placed)}
              onMouseEnter={() => hover.current(id)}
              onMouseLeave={(e) => {
                hover.current(null);
                e.target.getStage()!.container().style.cursor = "";
              }}
              onMouseMove={(e) => {
                e.target.getStage()!.container().style.cursor = isSelected && canMove(placed) ? "move" : "pointer";
              }}
              onClick={(e) => e.evt.button === 0 && onSelect(id, e.evt.shiftKey)}
              onTap={() => onSelect(id, false)}
              onDragStart={() => {
                setIsMoving(true);
                marks.current?.show({});
                if (!isSelected) onSelect(id, false);
              }}
              onDragMove={(e) => handleDragMove(e, placed)}
              onDragEnd={() => handleDragEnd(placed)}
            >
              <Rect
                width={box.width}
                height={box.height}
                // Transparent still gets the click: the whole area of the element.
                fill={empty && !concealed.has(id) ? FALLBACK_COLOR[element.type] ?? "#88888855" : "#00000000"}
                cornerRadius={empty ? 4 / displayScale : 0}
              />
              {!concealed.has(id) && (
                <Shape
                  listening={false}
                  sceneFunc={(context) => drawElement(context._context, element, [box.width, box.height], scene)}
                />
              )}
              {isSelected && (
                <Rect
                  name={MARK}
                  width={box.width}
                  height={box.height}
                  stroke={ON_SELECTION}
                  strokeWidth={4 / displayScale}
                  listening={false}
                />
              )}
              {(isSelected || !positioned) && (
                <Rect
                  name={MARK}
                  width={box.width}
                  height={box.height}
                  stroke={isSelected ? SELECTION : "#e8e9eccc"}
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
            name={MARK}
            listening={false}
            stroke={`${SELECTION}66`}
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
        {(isMoving ? [] : scene.placeholders ? drawn : chosen).map(({ item, box, positioned }) => {
          const isSelected = selected.includes(item.id);
          const { type, name } = item.element;
          const fontSize = 11 / displayScale;
          const gap = 5 / displayScale;
          const tagHeight = fontSize + 8 / displayScale;
          const above = box.y - gap - tagHeight;
          const below = box.y + box.height + gap;
          const y = above >= 0 ? above : below + tagHeight <= refH ? below : box.y + gap;
          return (
            <Label name={MARK} key={`label-${item.id}`} x={Math.max(0, box.x)} y={y} listening={false}>
              <Tag fill={isSelected ? SELECTION : "#0b0c0fcc"} cornerRadius={3 / displayScale} />
              <KonvaText
                text={positioned ? `${type}:${name}` : `${type}:${name} · no real pos`}
                fontSize={fontSize}
                fontFamily="Inter Variable, sans-serif"
                padding={4 / displayScale}
                fill={isSelected ? ON_SELECTION : "#e8e9ec"}
                fontStyle={isSelected ? "bold" : "normal"}
              />
            </Label>
          );
        })}
        {canResize && !isMoving &&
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
                name={MARK}
                key={name}
                x={point.x - handleSize / 2}
                y={point.y - handleSize / 2}
                width={handleSize}
                height={handleSize}
                fill="#ffffff"
                stroke={SELECTION}
                strokeWidth={1.5 / displayScale}
                cornerRadius={2 / displayScale}
                shadowColor={ON_SELECTION}
                shadowBlur={3 / displayScale}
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
      <CanvasMarks ref={marks} reference={reference} scale={displayScale} />
    </Stage>
  );
}
