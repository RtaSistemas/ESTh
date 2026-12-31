import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { isAsking, isTyping, shortcutOf } from "../keys";

const GRIDS = [0.01, 0.025, 0.05, 0.1];

// More than 200% would make a canvas too large for the memory of the browser.
const [MIN_ZOOM, MAX_ZOOM] = [0.1, 2];
const STEP = 1.25;
// Without another zoom step in this time, the gesture ended.
const REDRAW_AFTER_MS = 120;
const limit = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

interface ViewportProps {
  /** Size of the ES-DE screen, in pixels. */
  reference: [number, number];
  /** Distance between the lines, as a fraction of the screen; null without a grid. */
  grid: number | null;
  onGridChange: (grid: number | null) => void;
  /** What the user drags snaps to the other elements. */
  guides: boolean;
  onGuidesChange: (guides: boolean) => void;
  /** Absent when the view has no animation. */
  onPlay?: () => void;
  isPlaying: boolean;
  children: (scale: number) => ReactNode;
}

/** The canvas area: it fits in the window until the user chooses a zoom. */
export function Viewport({ reference, grid, onGridChange, guides, onGuidesChange, onPlay, isPlaying, children }: ViewportProps) {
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

  // A drawing of a full theme takes longer than one zoom step: during the gesture the
  // browser stretches the last drawing, and the canvas draws again at the end.
  const [lastDrawn, setLastDrawn] = useState<number | null>(null);
  const drawn = lastDrawn ?? scale;
  // A drag keeps the drawing that it started with: Konva finds the elements in it.
  const [isPressed, setIsPressed] = useState(false);
  useEffect(() => {
    if (!isPressed) return;
    const release = () => setIsPressed(false);
    const events = ["pointerup", "pointercancel", "blur"];
    events.forEach((event) => window.addEventListener(event, release));
    return () => events.forEach((event) => window.removeEventListener(event, release));
  }, [isPressed]);
  useEffect(() => {
    if (isPressed || scale === lastDrawn) return;
    const timer = setTimeout(() => setLastDrawn(scale), REDRAW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [scale, lastDrawn, isPressed]);
  const drawing = useMemo(() => drawn !== null && children(drawn), [children, drawn]);
  const isStretched = scale !== null && scale !== drawn;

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
        <div
          className="canvas-stretch"
          style={isStretched ? { width: reference[0] * scale, height: reference[1] * scale } : undefined}
          onPointerDownCapture={() => setIsPressed(true)}
        >
          <div style={isStretched ? { width: reference[0] * drawn!, transform: `scale(${scale / drawn!})`, transformOrigin: "0 0" } : undefined}>
            {drawing}
          </div>
        </div>
      </div>
      <div className="view-bar">
        {onPlay && (
          <>
            <button className="btn" title={isPlaying ? "Stops the animations" : "Plays the animations of this view"} onClick={onPlay}>
              <Icon name={isPlaying ? "stop" : "play"} />
              {isPlaying ? "Stop" : "Play"}
            </button>
            <span className="toolbar-divider" />
          </>
        )}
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
        <label
          className="view-grid"
          title={grid === null ? "What you drag snaps to the other elements and to the screen. Hold Alt to move freely." : "With a grid, what you drag snaps to the grid"}
        >
          <Icon name="alignLeft" />
          <span>Guides</span>
          <select value={guides ? "on" : ""} disabled={grid !== null} onChange={(e) => onGuidesChange(e.target.value === "on")}>
            <option value="on">On</option>
            <option value="">Off</option>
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
