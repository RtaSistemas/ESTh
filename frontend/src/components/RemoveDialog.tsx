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

/** Which places to remove an element from, when it is not only in the main part of theme.xml. */
export function RemoveDialog({ items, preview, view, onRemove, onClose }: RemoveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [kept, setKept] = useState<string[]>([]);

  // Two blocks of the same file can have the same title: they are one line.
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
    // `name="a, b"` is one piece of text for two elements.
    for (const target of place.targets) if (!targets.some((each) => sameTarget(each, target))) targets.push(target);
  }
  const others = alsoRemoved(preview, view, items, targets);

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="remove-title" onClose={onClose}>
      <h2 id="remove-title">
        {items.length === 1 ? `Remove ${items[0].element.name}?` : `Remove ${items.length} elements?`}
      </h2>
      <p>
        The theme defines it in these places. Other variants, screens or systems that use the same part also change. Undo
        puts all of it back.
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
                {[items.length > 1 && name, here.length > 1 && `${here.length} parts`].filter(Boolean).join(", ")}
              </small>
            </span>
          </label>
        ))}
      </div>
      {others.length > 0 && (
        <p className="dialog-warning" role="alert">
          The same part defines other elements, which also leave: {others.join(", ")}.
        </p>
      )}
      <div className="dialog-actions">
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        <button className="btn btn-danger" disabled={targets.length === 0} onClick={() => onRemove(targets)}>
          Remove
        </button>
      </div>
    </dialog>
  );
}
