// Imagens e fontes do tema para o canvas. Quem desenha pede pelo caminho e
// recebe null até carregar; a chegada de um arquivo desenha tudo de novo.

import { useCallback, useEffect, useRef, useState } from "react";

const FALLBACK_FONT = "sans-serif";
let nextFont = 1;

export interface Assets {
  image(path: string): HTMLImageElement | null;
  font(path: string): string;
}

/** *key* muda quando os endereços passam a ser de outro tema. */
export function useAssets(
  key: string,
  imageUrl: (path: string) => string | undefined,
  fontUrl: (path: string) => string | undefined
): Assets {
  const [, redraw] = useState(0);
  const mounted = useRef(true);
  const images = useRef(new Map<string, HTMLImageElement | null>());
  const fonts = useRef(new Map<string, string | null>());
  const currentKey = useRef(key);

  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  if (currentKey.current !== key) {
    currentKey.current = key;
    images.current = new Map();
    fonts.current = new Map();
  }

  const loaded = useCallback(() => {
    if (mounted.current) redraw((version) => version + 1);
  }, []);

  return {
    image(path) {
      const url = imageUrl(path);
      if (!url) return null;
      const known = images.current;
      if (known.has(url)) return known.get(url)!;
      known.set(url, null);
      const image = new Image();
      // No desenvolvimento, as imagens vêm de outra porta; sem isto, o
      // navegador proíbe ler o canvas.
      image.crossOrigin = "anonymous";
      image.onload = () => {
        known.set(url, image);
        loaded();
      };
      image.src = url;
      return null;
    },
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
        () => undefined // arquivo que não é fonte: fica a do computador
      );
      return FALLBACK_FONT;
    },
  };
}
