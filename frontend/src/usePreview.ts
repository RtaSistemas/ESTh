import { useEffect, useRef, useState } from "react";
import { postJson } from "./api";
import type { Preview, PreviewOptions } from "./items";
import { outgoing } from "./model";
import type { ThemeModel } from "./schema/types";

export interface Composed {
  preview: Preview;
  /** The model that this preview was made from. */
  base: ThemeModel;
}

/** Asks the backend for the built theme, after a pause in the edits. */
export function usePreview(
  model: ThemeModel,
  options: Partial<PreviewOptions>,
  revisions: Record<string, string>,
  enabled: boolean,
  /** Changes when the editor writes images: the check of the paths reads the folder. */
  images: number
) {
  const [composed, setComposed] = useState<Composed | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A return to the window reads the files again: another program can have changed an include.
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
  }, [model, options, revisions, enabled, visits, images]);

  // The preview of another folder does not apply to this one.
  const current = composed && composed.base.folder === model.folder ? composed : null;
  return { current, error: enabled ? error : null };
}
