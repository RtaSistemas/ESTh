import { useEffect, useRef, useState } from "react";
import { drawOrder, type Item } from "../items";
import { isHidden } from "../render/elements";
import type { Schema, ViewName } from "../schema/types";

interface ElementListProps {
  items: Item[];
  schema: Schema | null;
  view: ViewName;
  onViewChange: (view: ViewName) => void;
  selected: string[];
  onSelect: (id: string, additive: boolean) => void;
  onAdd: (type: string) => void;
  onRemove: () => void;
  canRemove: boolean;
  /** Por que o que está selecionado não pode ser removido. */
  removeHint?: string;
}

/** Tudo o que a tela tem, do que está na frente ao que está no fundo. */
export function ElementList({
  items,
  schema,
  view,
  onViewChange,
  selected,
  onSelect,
  onAdd,
  onRemove,
  canRemove,
  removeHint,
}: ElementListProps) {
  const [filter, setFilter] = useState("");
  const [chosenType, setChosenType] = useState("");
  const list = useRef<HTMLUListElement>(null);

  // Quem seleciona no canvas vê a linha na lista.
  const last = selected[selected.length - 1];
  useEffect(() => {
    list.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [last]);

  const types = Object.entries(schema?.elements ?? {}).flatMap(([type, { views }]) => (views.includes(view) ? [type] : []));
  const type = types.includes(chosenType) ? chosenType : types[0] ?? "";
  const wanted = filter.trim().toLowerCase();
  const shown = schema
    ? drawOrder(items, schema)
        .reverse()
        .filter(({ element, locations }) =>
          [element.name, element.type, ...locations].some((text) => text.toLowerCase().includes(wanted))
        )
    : [];

  return (
    <aside className="elements" aria-label="Elementos">
      <div className="elements-header">
        <select className="select" aria-label="View do tema" value={view} onChange={(e) => onViewChange(e.target.value as ViewName)}>
          <option value="system">system</option>
          <option value="gamelist">gamelist</option>
        </select>
        <input
          className="text-input"
          type="search"
          aria-label="Procurar elemento"
          placeholder={`Procurar em ${items.length} elementos`}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <ul ref={list} className="elements-list">
        {shown.map(({ id, element, locations }) => (
          <li key={id}>
            <button
              className="element-row"
              aria-pressed={selected.includes(id)}
              title={locations.length ? `Definido em ${locations.join(", ")}` : undefined}
              onClick={(e) => onSelect(id, e.shiftKey || e.ctrlKey || e.metaKey)}
            >
              <span className="element-name">{element.name}</span>
              <span className="element-type">{element.type}</span>
              {isHidden(element) && (
                <span className="element-hidden">
                  {element.properties.scope === "menu" && element.properties.visible !== false ? "só no menu" : "oculto"}
                </span>
              )}
              {locations.length > 0 && (
                <span className="element-location">
                  <span>{locations[0]}</span>
                  {locations.length > 1 && ` e mais ${locations.length - 1}`}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      <div className="elements-footer">
        <select className="select" aria-label="Tipo do elemento novo" value={type} onChange={(e) => setChosenType(e.target.value)}>
          {types.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <button className="btn btn-primary" onClick={() => onAdd(type)} disabled={!type}>
          + Adicionar elemento
        </button>
        <button className="btn btn-danger" onClick={onRemove} disabled={!canRemove} title={removeHint ?? "Remover (Delete)"}>
          🗑 Remover selecionado{selected.length > 1 ? "s" : ""}
        </button>
      </div>
    </aside>
  );
}
