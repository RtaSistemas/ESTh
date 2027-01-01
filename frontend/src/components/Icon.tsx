// Icons of the screen, drawn in 24x24 with strokes only. The one of an element type
// is decoration: a type without its own drawing has the generic one.

const PATHS = {
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  save: "M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
  file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  edit: "M4 20l1-4.5L16 4.5a2 2 0 0 1 3.5 3.5L8.5 19zM14 6.5l3.5 3.5",
  move: "M4 7a2 2 0 0 1 2-2h3l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM9 13h6M12.5 10.5 15 13l-2.5 2.5",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  chevron: "m6 9 6 6 6-6",
  hidden: "M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 9 6 9 6a16 16 0 0 1-2.4 3.2M6.5 7.5A15.5 15.5 0 0 0 3 12s3 6 9 6a9 9 0 0 0 4-.9",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  unlock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2",
  eye: "M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  keyboard: "M3 7h18v10H3zM6.5 10.5h.1M10 10.5h.1M13.5 10.5h.1M17 10.5h.1M8 13.8h8",
  right: "m9 6 6 6-6 6",
  panelLeft: "M4 5h16v14H4zM9.5 5v14",
  panelRight: "M4 5h16v14H4zM14.5 5v14",
  link: "M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.7-.9 1.4M12 16.5v.1",
  toFront: "M5 4h14M12 20V9m0 0-4 4m4-4 4 4",
  oneUp: "M12 19V6m0 0-5 5m5-5 5 5",
  oneDown: "M12 5v13m0 0-5-5m5 5 5-5",
  toBack: "M5 20h14M12 4v11m0 0-4-4m4 4 4-4",
  check: "m5 12.5 4.5 4.5L19 7.5",
  warning: "M12 4 2.5 20h19zM12 10v4.5M12 17.5v.1",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  play: "M8 5v14l11-7z",
  stop: "M7 7h10v10H7z",
  grid: "M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16",
  cursor: "m5 4 6 16 2.5-6.5L20 11z",
  alignLeft: "M4 4v16M8 7h11v3.5H8zM8 13.5h7V17H8z",
  alignRight: "M20 4v16M5 7h11v3.5H5zM9 13.5h7V17H9z",
  alignBottom: "M4 20h16M7 5h3.5v11H7zM13.5 9H17v7h-3.5z",
  distributeH: "M4 4v16M20 4v16M9.5 7h5v10h-5z",
  distributeV: "M4 4h16M4 20h16M7 9.5h10v5H7z",
  copy: "M9 9h11v11H9zM5.5 15H4V4h11v1.5",
  alignTop: "M4 4h16M7 8h3.5v11H7zM13.5 8H17v7h-3.5z",
  centerH: "M12 3v3M12 10v4M12 18v3M5 6h14v4H5zM8 14h8v4H8z",
  centerV: "M3 12h3M10 12h4M18 12h3M6 5h4v14H6zM14 8h4v8h-4z",
  element: "M5 5h14v14H5z",
  carousel: "M8 6h8v12H8zM5 8H3v8h2M19 8h2v8h-2",
  gridType: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  textlist: "M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1",
  image: "M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5h.1",
  text: "M5 7V5h14v2M12 5v14M9 19h6",
  video: "M4 5h16v14H4zM10 9.5v5l4.5-2.5z",
  animation: "M14 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM12.5 9.5v5l4-2.5zM2.5 8.5H6M2 12h2.5M2.5 15.5H6",
  badges: "M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9 13l-1.5 7L12 17.5 16.5 20 15 13",
  rating: "m12 4 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z",
  datetime: "M4 6h16v14H4zM4 10.5h16M8 3.5V8M16 3.5V8",
  gamelistinfo: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.5v.1",
  helpsystem: "M3 9a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM8 10v4M6 12h4M15 13.5h.1M17.5 11h.1",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2",
  systemstatus: "M3 8h15v8H3zM21 11v2M6 11v2M9 11v2M12 11v2",
} as const;

export type IconName = keyof typeof PATHS;

const TYPES: Record<string, IconName> = { grid: "gridType" };

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function TypeIcon({ type, size }: { type: string; size?: number }) {
  const name = TYPES[type] ?? (type in PATHS ? (type as IconName) : "element");
  return <Icon name={name} size={size} />;
}
