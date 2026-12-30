import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { isAsking, isTyping, shortcutOf } from "../keys";

export const GRIDS = [0.01, 0.025, 0.05, 0.1];

// Mais que 200% faria um canvas grande demais para a memória do navegador.
const [MIN_ZOOM, MAX_ZOOM] = [0.1, 2];
const STEP = 1.25;
const limit = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

interface ViewportProps {
  /** Tamanho da tela do ES-DE, em pixels. */
  reference: [number, number];
  /** Distância entre as linhas, em fração da tela; null sem grade. */
  grid: number | null;
  onGridChange: (grid: number | null) => void;
  children: (scale: number) => ReactNode;
}

/** A área do canvas: cabe na janela até a pessoa escolher um zoom. */
export function Viewport({ reference, grid, onGridChange, children }: ViewportProps) {
  const frame = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<[number, number] | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  // O ponto do canvas que fica parado na tela durante um zoom.
  const anchor = useRef<{ x: number; y: number; at: [number, number] } | null>(null);

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => setArea([width, height]));
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  const border = 2;
  const fit = area && limit(Math.min((area[0] - border) / reference[0], (area[1] - border) / reference[1]));
  const scale = zoom ?? fit;

  const canvasBox = () => frame.current!.querySelector(".canvas-frame")?.getBoundingClientRect();

  function zoomTo(next: number, at?: [number, number]) {
    const box = canvasBox();
    if (box) {
      const { left, top, width, height } = frame.current!.getBoundingClientRect();
      const [x, y] = at ?? [left + width / 2, top + height / 2];
      anchor.current = { x: (x - box.left) / box.width, y: (y - box.top) / box.height, at: [x, y] };
    }
    setZoom(limit(next));
  }

  useLayoutEffect(() => {
    const box = canvasBox();
    if (!anchor.current || !box) return;
    const { x, y, at } = anchor.current;
    frame.current!.scrollLeft += box.left + x * box.width - at[0];
    frame.current!.scrollTop += box.top + y * box.height - at[1];
    anchor.current = null;
  }, [scale]);

  const listeners = useRef({ wheel: (_: WheelEvent) => {}, key: (_: KeyboardEvent) => {} });
  listeners.current = {
    wheel(event) {
      if (!scale || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault(); // senão o navegador aumenta a página inteira
      zoomTo(scale * Math.exp(-Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY), 50) * 0.004), [event.clientX, event.clientY]);
    },
    key(event) {
      if (!scale || isTyping(event) || isAsking()) return;
      const shortcut = shortcutOf(event);
      if (shortcut === "+" || shortcut === "=") zoomTo(scale * STEP);
      else if (shortcut === "-") zoomTo(scale / STEP);
      else if (shortcut === "0") setZoom(null);
    },
  };
  useEffect(() => {
    const node = frame.current!;
    const wheel = (event: WheelEvent) => listeners.current.wheel(event);
    const key = (event: KeyboardEvent) => listeners.current.key(event);
    // O React registra `wheel` como passivo, e aí o preventDefault não vale.
    node.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    return () => {
      node.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
    };
  }, []);

  return (
    <div className="viewport-area">
      <div className="viewport" ref={frame}>
        {scale !== null && children(scale)}
      </div>
      <div className="view-bar">
        <label className="view-grid" title="Mostra linhas e encaixa nelas o que você arrasta">
          <Icon name="grid" />
          <span>Grade</span>
          <select value={grid ?? ""} onChange={(e) => onGridChange(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Desligada</option>
            {GRIDS.map((step) => (
              <option key={step} value={step}>
                {step}
              </option>
            ))}
          </select>
        </label>
        <span className="toolbar-divider" />
        <div className="toolbar-group" role="group" aria-label="Zoom">
          <button className="btn btn-icon" aria-label="Diminuir o zoom" title="Diminuir (-)" onClick={() => zoomTo(scale! / STEP)}>
            <Icon name="minus" />
          </button>
          <output className="zoom-value">{Math.round((scale ?? 1) * 100)}%</output>
          <button className="btn btn-icon" aria-label="Aumentar o zoom" title="Aumentar (+)" onClick={() => zoomTo(scale! * STEP)}>
            <Icon name="plus" />
          </button>
          <button
            className="btn btn-icon"
            aria-label="Ajustar"
            disabled={zoom === null}
            title="Ajustar: mostrar a tela inteira (0)"
            onClick={() => setZoom(null)}
          >
            <Icon name="fit" />
          </button>
        </div>
      </div>
    </div>
  );
}
