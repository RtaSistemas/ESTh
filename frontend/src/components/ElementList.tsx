import { useEffect, useRef, useState } from "react";
import { drawOrder, type Item } from "../items";
import { isHidden } from "../render/elements";
import type { Schema } from "../schema/types";
import { Icon, TypeIcon } from "./Icon";

interface ElementListProps {
  items: Item[];
  schema: Schema | null;
  selected: string[];
  onSelect: (id: string, additive: boolean) => void;
  onAdd: () => void;
  onRemove: () => void;
  canRemove: boolean;
}

/** Tudo o que a tela tem, do que está na frente ao que está no fundo. */
export function ElementList({ items, schema, selected, onSelect, onAdd, onRemove, canRemove }: ElementListProps) {
  const [filter, setFilter] = useState("");
  const list = useRef<HTMLUListElement>(null);

  // Quem seleciona no canvas vê a linha na lista.
  const last = selected[selected.length - 1];
  useEffect(() => {
    list.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [last]);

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
      <div className="panel-header">
        <h2>
          Elementos <span className="count">{items.length}</span>
        </h2>
        <button
          className="btn btn-icon"
          aria-label="Remover selecionado"
          title="Remover selecionado (Delete)"
          onClick={onRemove}
          disabled={!canRemove}
        >
          <Icon name="trash" />
        </button>
        <button
          className="btn btn-icon btn-accent"
          aria-label="Adicionar elemento"
          title="Adicionar elemento"
          onClick={onAdd}
          disabled={!schema}
        >
          <Icon name="plus" />
        </button>
      </div>
      <label className="search">
        <Icon name="search" size={14} />
        <input
          type="search"
          aria-label="Procurar elemento"
          placeholder="Nome, tipo ou arquivo"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      <ul ref={list} className="elements-list">
        {shown.map(({ id, element, locations }) => {
          const inMenu = element.properties.scope === "menu" && element.properties.visible !== false;
          const hidden = isHidden(element) ? (inMenu ? "só no menu" : "oculto") : null;
          return (
            <li key={id}>
              <button
                className={`element-row${hidden ? " is-hidden" : ""}`}
                aria-pressed={selected.includes(id)}
                title={[element.type, ...locations].join("\n")}
                onClick={(e) => onSelect(id, e.shiftKey || e.ctrlKey || e.metaKey)}
              >
                <TypeIcon type={element.type} />
                <span className="element-text">
                  <span className="element-name">{element.name}</span>
                  <span className="element-location">
                    <span>{locations[0] ?? element.type}</span>
                    {locations.length > 1 && ` e mais ${locations.length - 1}`}
                  </span>
                </span>
                {hidden && (
                  <span className="element-hidden">
                    <Icon name="hidden" size={13} />
                    {hidden}
                  </span>
                )}
              </button>
            </li>
          );
        })}
        {shown.length === 0 && <li className="elements-empty">{wanted ? "Nada encontrado." : "Nenhum elemento."}</li>}
      </ul>
    </aside>
  );
}
