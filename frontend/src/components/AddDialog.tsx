import { useEffect, useRef, useState } from "react";
import { isMain, type Destination } from "../items";
import type { Schema, ViewName } from "../schema/types";
import { DestinationList, destinationKey } from "./DestinationList";
import { TypeIcon } from "./Icon";

interface AddDialogProps {
  schema: Schema;
  view: ViewName;
  /** Tipos de que só pode haver um, e já há. */
  taken: string[];
  /** Vazio quando só a parte principal do theme.xml está aberta. */
  destinations: Destination[];
  /** O último destino escolhido. */
  start: Destination | null;
  onAdd: (type: string, destination: Destination | null) => void;
  onClose: () => void;
}

/** Que elemento criar, e em que lugar do tema. */
export function AddDialog({ schema, view, taken, destinations, start, onAdd, onClose }: AddDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [chosen, setChosen] = useState(start && destinationKey(start));
  const destination = destinations.find((each) => destinationKey(each) === chosen) ?? destinations.find(isMain) ?? null;

  return (
    <dialog ref={dialog} className="dialog add-dialog" aria-labelledby="add-title" onClose={onClose}>
      <h2 id="add-title">Adicionar elemento em {view}</h2>
      {destinations.length > 1 && (
        <fieldset className="destinations">
          <legend>Onde gravar: o elemento só aparece quando o ES-DE usa o trecho</legend>
          <DestinationList
            destinations={destinations}
            chosen={destination}
            onChoose={(each) => setChosen(destinationKey(each))}
          />
        </fieldset>
      )}
      <p className="type-title">Tipo</p>
      <div className="type-grid">
        {Object.entries(schema.elements)
          .filter(([, { views }]) => views.includes(view))
          .map(([type]) => (
            <button
              key={type}
              className="type-tile"
              disabled={taken.includes(type)}
              title={taken.includes(type) ? `Só pode haver um elemento ${type} por view.` : undefined}
              onClick={() => onAdd(type, destination)}
            >
              <TypeIcon type={type} size={22} />
              {type}
            </button>
          ))}
      </div>
      <div className="dialog-actions">
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancelar
        </button>
      </div>
    </dialog>
  );
}
