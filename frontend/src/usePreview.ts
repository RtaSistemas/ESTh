import { useEffect, useRef, useState } from "react";
import { postJson } from "./api";
import type { Preview, PreviewOptions } from "./items";
import { outgoing } from "./model";
import type { ThemeModel } from "./schema/types";

export interface Composed {
  preview: Preview;
  /** O modelo de que este preview foi feito. */
  base: ThemeModel;
}

/** Pede ao backend o tema montado, depois de uma pausa nas edições. */
export function usePreview(
  model: ThemeModel,
  options: Partial<PreviewOptions>,
  revisions: Record<string, string>,
  enabled: boolean
) {
  const [composed, setComposed] = useState<Composed | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Voltar à janela relê os arquivos: outro programa pode ter mudado um include.
  const [visits, setVisits] = useState(0);
  const shown = useRef<string | undefined>(undefined);

  useEffect(() => {
    const visit = () => setVisits((count) => count + 1);
    window.addEventListener("focus", visit);
    return () => window.removeEventListener("focus", visit);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let outdated = false;
    const isFirst = shown.current !== model.folder;
    const timeout = setTimeout(
      () => {
        postJson("/folder/preview", { model: outgoing(model, revisions), options })
          .then((response) => response.json())
          .then((preview: Preview) => {
            if (outdated) return;
            shown.current = model.folder;
            setComposed({ preview, base: model });
            setError(null);
          })
          .catch((cause) => {
            if (!outdated) setError(cause instanceof Error ? cause.message : String(cause));
          });
      },
      isFirst ? 0 : 200
    );
    return () => {
      outdated = true;
      clearTimeout(timeout);
    };
  }, [model, options, revisions, enabled, visits]);

  // O preview de outra pasta não vale para esta.
  const current = composed && composed.base.folder === model.folder ? composed : null;
  return { current, error: enabled ? error : null };
}
