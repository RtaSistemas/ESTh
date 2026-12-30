import { useState } from "react";
import { Stage, Layer, Rect, Text as KonvaText, Label, Tag, Group, Shape } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { boxToPosAndSize, boxTopLeftToPos, resolveElementBox } from "../geometry";
import type { PixelBox } from "../geometry";
import { drawOrder, editTarget, type Item } from "../items";
import { isHidden, drawElement, elementSize, type Scene } from "../render/elements";
import type { Schema } from "../schema/types";

/** Nova posição de um elemento e, se ele mudou de tamanho, a propriedade do tamanho. */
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
  // additive = shift pressionado (adiciona/remove do conjunto); sem
  // shift, substitui a seleção inteira por esse único elemento.
  onSelect: (id: string, additive: boolean) => void;
  onDeselect: () => void;
  // Um passo só no Desfazer, com um elemento ou com um grupo.
  onPlace: (placements: Placement[]) => void;
  /** Pixels da página por pixel do ES-DE. */
  scale: number;
  /** Distância entre as linhas da grade, em fração da tela; null sem grade. */
  grid: number | null;
}

// Só os tons que aparecem na referência de esquema de cores do app
// ($primary): nada de laranja/amarelo/magenta/verde/vermelho inventados.
// Cada hex checado com validate_palette.js `contrast()` contra
// --bg-canvas #141620 — as 3 primeiras >= 3.84:1, a 4ª (usada só como
// contorno de seleção, nunca como fill) em 7.16:1.
const CANVAS_HEX = {
  slateBlue: "#5d80ab", // contraste 4.41
  teal: "#458487", // contraste 4.21
  indigo: "#6272a5", // contraste 3.84
  lightBlue: "#4a90ff", // reservado pro contorno de seleção
} as const;

// No modo do arquivo, uma cor de fundo mostra a área de cada elemento mesmo
// sem imagem ou texto. Só 3 matizes: os tipos diferenciam por opacidade.
const FALLBACK_COLOR: Record<string, string> = {
  carousel: `${CANVAS_HEX.indigo}66`,
  grid: `${CANVAS_HEX.teal}66`,
  textlist: `${CANVAS_HEX.slateBlue}66`,
  image: `${CANVAS_HEX.slateBlue}e6`,
  text: `${CANVAS_HEX.teal}e6`,
  video: `${CANVAS_HEX.indigo}e6`,
  badges: `${CANVAS_HEX.slateBlue}b3`,
  rating: `${CANVAS_HEX.teal}b3`,
  datetime: `${CANVAS_HEX.indigo}73`,
  gamelistinfo: `${CANVAS_HEX.slateBlue}73`,
  helpsystem: `${CANVAS_HEX.teal}73`,
  clock: `${CANVAS_HEX.teal}4d`,
  systemstatus: `${CANVAS_HEX.indigo}4d`,
};

const SELECTION_COLOR = CANVAS_HEX.lightBlue;

// ---------------------------------------------------------------------------
// Resize por arraste: 4 handles nos cantos do elemento selecionado. Move
// o canto oposto ao que está sendo arrastado fica fixo; o canto arrastado
// vira o novo x/y ou x+width/y+height, conforme o caso — dá pra calcular
// os dois a partir só do ponto fixo + ponto arrastado, sem se importar
// qual canto é qual.
// ---------------------------------------------------------------------------

type Corner = "nw" | "ne" | "sw" | "se";

const MIN_BOX_PX = 12; // tamanho mínimo em pixels de referência, evita size 0

function cornerPoint(corner: Corner, box: PixelBox): { x: number; y: number } {
  switch (corner) {
    case "nw":
      return { x: box.x, y: box.y };
    case "ne":
      return { x: box.x + box.width, y: box.y };
    case "sw":
      return { x: box.x, y: box.y + box.height };
    case "se":
      return { x: box.x + box.width, y: box.y + box.height };
  }
}

const OPPOSITE_CORNER: Record<Corner, Corner> = { nw: "se", ne: "sw", sw: "ne", se: "nw" };

function fixedPointForCorner(corner: Corner, box: PixelBox): { x: number; y: number } {
  return cornerPoint(OPPOSITE_CORNER[corner], box);
}

function boxFromTwoCorners(a: { x: number; y: number }, b: { x: number; y: number }): PixelBox {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.max(MIN_BOX_PX, Math.abs(b.x - a.x)),
    height: Math.max(MIN_BOX_PX, Math.abs(b.y - a.y)),
  };
}

// Alguns elementos (image, video, text... ver es_de_elements.py) não têm um
// `pos` padrão no ES-DE. Empilhar todos em 0 0 os deixaria iguais; em vez
// disso cada um ganha um lugar, com contorno tracejado para mostrar que não é
// a posição real do tema.
const UNPOSITIONED_COLUMNS = 6;
const UNPOSITIONED_STEP = 0.05;
function fallbackPos(index: number): [number, number] {
  const slot = index % 24;
  return [
    0.02 + (slot % UNPOSITIONED_COLUMNS) * UNPOSITIONED_STEP,
    0.02 + Math.floor(slot / UNPOSITIONED_COLUMNS) * UNPOSITIONED_STEP,
  ];
}

function unionBox(boxes: PixelBox[]): PixelBox {
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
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
    // No tema completo, o que não tem `pos` fica em 0 0, como no ES-DE.
    box: resolveElementBox(pair("pos") ?? (scene.placeholders ? fallbackPos(index) : [0, 0]), size, origin, scene.reference),
    rotation: (properties.rotation as number) ?? 0,
    rotationOrigin: pair("rotationOrigin") ?? [0.5, 0.5],
  };
}

/** A propriedade que dá o tamanho; null se o tipo não tem uma ou se vem de outro arquivo. */
function sizeProperty(item: Item, schema: Schema): string | null {
  const known = schema.elements[item.element.type]?.properties.map(({ name }) => name) ?? [];
  if (!known.includes("size")) return null;
  const used = ["size", "maxSize", "cropSize"].find((name) => item.element.properties[name] != null) ?? "size";
  return editTarget(item, used) === null ? null : used;
}

const isMovable = (item: Item) => editTarget(item, "pos") !== null;

// Posição/tamanho de um membro do grupo como fração da caixa delimitadora
// do grupo inteiro — assim, redimensionar o grupo é só reaplicar essas
// frações sobre a nova caixa, sem casos especiais pra 1 ou N elementos.
interface ResizeMember {
  placed: Placed;
  property: string;
  rel: { x: number; y: number; w: number; h: number };
}

interface ResizeState {
  fixedPoint: { x: number; y: number };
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
}: CanvasProps) {
  const { reference } = scene;
  const [refW, refH] = reference;
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);

  /** O ponto da grade mais próximo, em pixels. */
  const snap = ({ x, y }: { x: number; y: number }) =>
    grid === null
      ? { x, y }
      : { x: Math.round(x / (grid * refW)) * grid * refW, y: Math.round(y / (grid * refH)) * grid * refH };

  const drawn = drawOrder(items, schema)
    .map((item) => {
      const placed = place(item, items.indexOf(item), scene);
      // Durante o resize, cada membro segue a caixa do grupo ao vivo.
      const member = resizeState?.members.find(({ placed: { item: { id } } }) => id === item.id);
      return member ? { ...placed, box: relativeBoxToAbsolute(resizeState!.box, member.rel) } : placed;
    })
    // Um elemento oculto, escolhido na lista, aparece só com o contorno.
    .filter(({ item }) => scene.placeholders || !isHidden(item.element) || selected.includes(item.id));

  const chosen = drawn.filter(({ item }) => selected.includes(item.id));

  function handleDragEnd(dragged: Placed, topLeft: { x: number; y: number }) {
    const move = { x: topLeft.x - dragged.box.x, y: topLeft.y - dragged.box.y };
    // Arrastar um membro do grupo move o grupo inteiro pela mesma distância.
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
  const selectedBox = chosen.length ? unionBox(chosen.map(({ box }) => box)) : null;
  const canResize =
    selectedBox !== null &&
    resizable.every((property) => property !== null) &&
    chosen.every(({ item, rotation }) => isMovable(item) && !rotation);

  function handleResizeDragStart(corner: Corner) {
    if (!selectedBox) return;
    setResizeState({
      fixedPoint: fixedPointForCorner(corner, selectedBox),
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
    const corner = snap({ x: e.target.x() + handleSize / 2, y: e.target.y() + handleSize / 2 });
    return boxFromTwoCorners(resizeState!.fixedPoint, corner);
  }

  function handleResizeDragEnd(e: KonvaEventObject<DragEvent>, handleSize: number) {
    if (!resizeState) return;
    const groupBox = groupBoxAt(e, handleSize);
    onPlace(
      resizeState.members.map(({ placed: { item, origin }, property, rel }) => {
        const { pos, size } = boxToPosAndSize(relativeBoxToAbsolute(groupBox, rel), origin, reference);
        // `0.2 0` continua sendo "largura 0.2, altura pela proporção".
        const before = item.element.properties[property] as [number, number] | undefined;
        const value: [number, number] =
          before && (before[0] === 0) !== (before[1] === 0)
            ? [before[0] && size[0], before[1] && size[1]]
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
      <Layer>
        {/* O ES-DE começa com a tela preta. */}
        {!scene.placeholders && <Rect width={refW} height={refH} fill="#000000" listening={false} />}
        {drawn.map((placed) => {
          const { item, box, rotation, rotationOrigin, positioned } = placed;
          const { element, id } = item;
          const pivot = { x: rotationOrigin[0] * box.width, y: rotationOrigin[1] * box.height };
          const isSelected = selected.includes(id);
          const empty =
            scene.placeholders &&
            !(["text", "datetime", "gamelistinfo"].includes(element.type) ||
              (element.type === "image" && scene.image((element.properties.path as string) ?? "")));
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
                e.target.position({ x: at.x + pivot.x, y: at.y + pivot.y });
              }}
              onDragEnd={(e) => {
                const at = { x: e.target.x() - pivot.x, y: e.target.y() - pivot.y };
                // Se a edição não mudar nada, o elemento volta ao lugar.
                e.target.position({ x: box.x + pivot.x, y: box.y + pivot.y });
                handleDragEnd(placed, at);
              }}
            >
              <Rect
                width={box.width}
                height={box.height}
                // Transparente ainda recebe o clique: a área inteira do elemento.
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
        {/* Rótulo acima do elemento; sem espaço, abaixo; se ocupa a tela toda, dentro.
            Com o tema completo, só o selecionado tem rótulo. */}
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
                text={positioned ? `${type}:${name}` : `${type}:${name} · sem pos real`}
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
          (["nw", "ne", "sw", "se"] as Corner[]).map((corner) => {
            const handleSize = 8 / displayScale;
            const point = cornerPoint(corner, selectedBox);
            return (
              <Rect
                key={`resize-handle-${corner}`}
                x={point.x - handleSize / 2}
                y={point.y - handleSize / 2}
                width={handleSize}
                height={handleSize}
                fill="#ffffff"
                stroke={SELECTION_COLOR}
                strokeWidth={1.5 / displayScale}
                cornerRadius={2 / displayScale}
                draggable
                onDragStart={() => handleResizeDragStart(corner)}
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
