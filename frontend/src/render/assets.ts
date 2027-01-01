// Images, fonts and animations of the theme for the canvas. The drawing code asks by path and
// gets null until the file loads; the arrival of a file draws everything again.

import { useCallback, useEffect, useRef, useState } from "react";
import { loadIconFont } from "./iconFont";
import { loadAnimation, type Animation } from "./animation";

const FALLBACK_FONT = "sans-serif";
let nextFont = 1;

export interface Assets {
  image(path: string): HTMLImageElement | null;
  /** The art of a sample game (`artOf`, in sample.ts). It is part of the program. */
  sample(art: string): HTMLImageElement | null;
  font(path: string): string;
  animation(path: string): Animation | null;
  /** The file is there, but it is not an animation that the browser can read. */
  isBroken(path: string): boolean;
}

/** *key* changes when the addresses become those of another theme. */
export function useAssets(
  key: string,
  imageUrl: (path: string) => string | undefined,
  fontUrl: (path: string) => string | undefined,
  animationUrl: (path: string) => string | undefined
): Assets {
  const [, redraw] = useState(0);
  const mounted = useRef(true);
  const images = useRef(new Map<string, HTMLImageElement | null>());
  const fonts = useRef(new Map<string, string | null>());
  const animations = useRef(new Map<string, Animation | "loading" | "broken">());
  const currentKey = useRef(key);

  useEffect(() => {
    mounted.current = true;
    void loadIconFont().then(() => mounted.current && redraw((version) => version + 1));
    return () => void (mounted.current = false);
  }, []);

  if (currentKey.current !== key) {
    currentKey.current = key;
    images.current = new Map();
    fonts.current = new Map();
    animations.current = new Map();
  }

  const loaded = useCallback(() => {
    if (mounted.current) redraw((version) => version + 1);
  }, []);

  function load(url: string): HTMLImageElement | null {
    const known = images.current;
    if (known.has(url)) return known.get(url)!;
    known.set(url, null);
    const image = new Image();
    // In development, the images come from another port; without this, the browser
    // does not allow reading the canvas.
    image.crossOrigin = "anonymous";
    image.onload = () => {
      known.set(url, image);
      loaded();
    };
    image.src = url;
    return null;
  }

  return {
    image(path) {
      const url = imageUrl(path);
      return url ? load(url) : null;
    },
    sample: (art) => load(`/sample/${art}.webp`),
    font(path) {
      const url = path && fontUrl(path);
      if (!url) return FALLBACK_FONT;
      const known = fonts.current;
      if (known.has(url)) return known.get(url) ?? FALLBACK_FONT;
      known.set(url, null);
      const family = `theme-font-${nextFont++}`;
      new FontFace(family, `url("${url}")`).load().then(
        (face) => {
          document.fonts.add(face);
          known.set(url, `"${family}", ${FALLBACK_FONT}`);
          loaded();
        },
        () => undefined // a file that is not a font: the font of the computer stays
      );
      return FALLBACK_FONT;
    },
    animation(path) {
      const url = path && animationUrl(path);
      if (!url) return null;
      const known = animations.current;
      const found = known.get(url);
      if (found) return typeof found === "string" ? null : found;
      known.set(url, "loading");
      loadAnimation(url, path).then(
        (animation) => {
          known.set(url, animation);
          loaded();
        },
        () => {
          known.set(url, "broken");
          loaded();
        }
      );
      return null;
    },
    isBroken(path) {
      const url = path && animationUrl(path);
      return !!url && animations.current.get(url) === "broken";
    },
  };
}
