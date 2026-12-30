import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { isAsking, isTyping, shortcutOf } from "../keys";

export const GRIDS = [0.01, 0.025, 0.05, 0.1];

// More than 200% would make a canvas too large for the memory of the browser.
const [MIN_ZOOM, MAX_ZOOM] = [0.1, 2];
const STEP = 1.25;
const limit = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

interface ViewportProps {
  /** Size of the ES-DE screen, in pixels. */
  reference: [number, number];
  /** Distance between the lines, as a fraction of the screen; null without a grid. */
  grid: number | null;
  onGridChange: (grid: number | null) => void;
  children: (scale: number) => ReactNode;
}

/** The canvas area: it fits in the window until the user chooses a zoom. */
export function Viewport({ reference, grid, onGridChange, children }: ViewportProps) {
  const frame = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<[number, number] | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  // The point of the canvas that stays still on the screen during a zoom.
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
      event.preventDefault(); // without this, the browser zooms the whole page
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
    // React registers `wheel` as passive, and then preventDefault has no effect.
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
        <label className="view-grid" title="Shows lines, and what you drag snaps to them">
          <Icon name="grid" />
          <span>Grid</span>
          <select value={grid ?? ""} onChange={(e) => onGridChange(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Off</option>
            {GRIDS.map((step) => (
              <option key={step} value={step}>
                {step}
              </option>
            ))}
          </select>
        </label>
        <span className="toolbar-divider" />
        <div className="toolbar-group" role="group" aria-label="Zoom">
          <button className="btn btn-icon" aria-label="Zoom out" title="Zoom out (-)" onClick={() => zoomTo(scale! / STEP)}>
            <Icon name="minus" />
          </button>
          <output className="zoom-value">{Math.round((scale ?? 1) * 100)}%</output>
          <button className="btn btn-icon" aria-label="Zoom in" title="Zoom in (+)" onClick={() => zoomTo(scale! * STEP)}>
            <Icon name="plus" />
          </button>
          <button
            className="btn btn-icon"
            aria-label="Fit"
            disabled={zoom === null}
            title="Fit: show the whole screen (0)"
            onClick={() => setZoom(null)}
          >
            <Icon name="fit" />
          </button>
        </div>
      </div>
    </div>
  );
}
