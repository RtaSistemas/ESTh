import { useEffect, useRef, useState } from "react";
import { alsoRemoved, sameTarget, type Item, type Preview, type Target } from "../items";
import type { ViewName } from "../schema/types";

interface RemoveDialogProps {
  items: Item[];
  preview: Preview;
  view: ViewName;
  onRemove: (targets: Target[]) => void;
  onClose: () => void;
}

/** De que lugares tirar um elemento que não está só na parte principal do theme.xml. */
export function RemoveDialog({ items, preview, view, onRemove, onClose }: RemoveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [kept, setKept] = useState<string[]>([]);

  // Dois blocos do mesmo arquivo podem ter o mesmo título: ficam em uma linha.
  const places = new Map<string, { label: string; name: string; targets: Target[] }>();
  for (const { element, homes } of items) {
    for (const { target, label } of homes) {
      const key = `${element.type} ${element.name} ${label}`;
      const place = places.get(key) ?? { label, name: element.name, targets: [] };
      places.set(key, place);
      place.targets.push(target);
    }
  }
  const targets: Target[] = [];
  for (const [key, place] of places) {
    if (kept.includes(key)) continue;
    // `name="a, b"` é um trecho só para dois elementos.
    for (const target of place.targets) if (!targets.some((each) => sameTarget(each, target))) targets.push(target);
  }
  const others = alsoRemoved(preview, view, items, targets);

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="remove-title" onClose={onClose}>
      <h2 id="remove-title">
        {items.length === 1 ? `Remover ${items[0].element.name}?` : `Remover ${items.length} elementos?`}
      </h2>
      <p>
        O tema o define nestes lugares. Outras variantes, telas ou sistemas que usam o mesmo trecho também mudam. Desfazer
        traz tudo de volta.
      </p>
      <div className="destination-list">
        {[...places].map(([key, { label, name, targets: here }]) => (
          <label key={key} className="destination">
            <input
              type="checkbox"
              checked={!kept.includes(key)}
              onChange={() => setKept(kept.includes(key) ? kept.filter((each) => each !== key) : [...kept, key])}
            />
            <span>
              <strong>{label}</strong>
              <small>
                {[items.length > 1 && name, here.length > 1 && `${here.length} trechos`].filter(Boolean).join(", ")}
              </small>
            </span>
          </label>
        ))}
      </div>
      {others.length > 0 && (
        <p className="dialog-warning" role="alert">
          O mesmo trecho define outros elementos, que também saem: {others.join(", ")}.
        </p>
      )}
      <div className="dialog-actions">
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancelar
        </button>
        <button className="btn btn-danger" disabled={targets.length === 0} onClick={() => onRemove(targets)}>
          Remover
        </button>
      </div>
    </dialog>
  );
}
