// ES-DE colors: RRGGBB or RRGGBBAA.

const HEX = /^[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?$/;

export interface Color {
  rgb: string; // "#rrggbb"
  alpha: number; // 0..1
}

/** A value that is not a color: usually a ${variable} that was not resolved. */
const UNKNOWN: Color = { rgb: "#999999", alpha: 1 };

export function parseColor(value: unknown): Color {
  if (typeof value !== "string" || !HEX.test(value)) return UNKNOWN;
  return {
    rgb: `#${value.slice(0, 6).toLowerCase()}`,
    alpha: value.length === 8 ? parseInt(value.slice(6), 16) / 255 : 1,
  };
}

export function css({ rgb, alpha }: Color): string {
  if (alpha === 1) return rgb;
  const channel = (at: number) => parseInt(rgb.slice(at, at + 2), 16);
  return `rgba(${channel(1)}, ${channel(3)}, ${channel(5)}, ${alpha})`;
}
