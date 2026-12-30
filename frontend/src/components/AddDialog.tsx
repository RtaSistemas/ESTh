import { useEffect, useRef, useState } from "react";
import { isMain, type Destination } from "../items";
import type { Schema, ViewName } from "../schema/types";
import { DestinationList, destinationKey } from "./DestinationList";
import { TypeIcon } from "./Icon";

interface AddDialogProps {
  schema: Schema;
  view: ViewName;
  /** Types that allow only one element, and it is already there. */
  taken: string[];
  /** Empty when only the main part of theme.xml is open. */
  destinations: Destination[];
  /** The last chosen destination. */
  start: Destination | null;
  onAdd: (type: string, destination: Destination | null) => void;
  onClose: () => void;
}

/** Which element to create, and in which place of the theme. */
export function AddDialog({ schema, view, taken, destinations, start, onAdd, onClose }: AddDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [chosen, setChosen] = useState(start && destinationKey(start));
  const destination = destinations.find((each) => destinationKey(each) === chosen) ?? destinations.find(isMain) ?? null;

  return (
    <dialog ref={dialog} className="dialog add-dialog" aria-labelledby="add-title" onClose={onClose}>
      <h2 id="add-title">Add element to {view}</h2>
      {destinations.length > 1 && (
        <fieldset className="destinations">
          <legend>Where to write it: the element appears only when ES-DE uses that part</legend>
          <DestinationList
            destinations={destinations}
            chosen={destination}
            onChoose={(each) => setChosen(destinationKey(each))}
          />
        </fieldset>
      )}
      <p className="type-title">Type</p>
      <div className="type-grid">
        {Object.entries(schema.elements)
          .filter(([, { views }]) => views.includes(view))
          .map(([type]) => (
            <button
              key={type}
              className="type-tile"
              disabled={taken.includes(type)}
              title={taken.includes(type) ? `Only one ${type} element is possible in each view.` : undefined}
              onClick={() => onAdd(type, destination)}
            >
              <TypeIcon type={type} size={22} />
              {type}
            </button>
          ))}
      </div>
      <div className="dialog-actions">
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
      </div>
    </dialog>
  );
}
