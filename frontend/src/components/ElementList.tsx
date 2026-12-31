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
  /** Only in the editor: the mouse does not take a locked one, and the canvas does not show a concealed one. */
  locked: Set<string>;
  concealed: Set<string>;
  onLock: (id: string) => void;
  onConceal: (id: string) => void;
  onHover: (id: string | null) => void;
  onMenu: (id: string, at: { x: number; y: number }) => void;
  onAdd: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
  canRemove: boolean;
  /** The theme has only one place for elements: its name on each line would tell nothing. */
  isOnePlace: boolean;
}

/** All that the screen has, from front to back. */
export function ElementList({ 
  items,
  schema,
  selected,
  onSelect,
  locked,
  concealed,
  onLock,
  onConceal,
  onHover,
  onMenu,
  onAdd,
  onDuplicate,
  onRemove,
  canRemove,
  isOnePlace,
}: ElementListProps) {
  const [filter, setFilter] = useState("");
  const list = useRef<HTMLUListElement>(null);

  // Who selects on the canvas sees the line in the list.
  const last = selected[selected.length - 1];
  useEffect(() => {
    list.current?.querySelector('.element-row[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest" });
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
    <aside className="elements" aria-label="Elements">
      <div className="panel-header">
        <h2>
          Elements <span className="count">{items.length}</span>
        </h2>
        <button
          className="btn btn-icon"
          aria-label="Duplicate selected"
          title="Duplicate selected (Ctrl+D)"
          onClick={onDuplicate}
          disabled={!canRemove}
        >
          <Icon name="copy" />
        </button>
        <button
          className="btn btn-icon"
          aria-label="Remove selected"
          title="Remove selected (Delete)"
          onClick={onRemove}
          disabled={!canRemove}
        >
          <Icon name="trash" />
        </button>
        <button
          className="btn btn-icon btn-accent"
          aria-label="Add element"
          title="Add element"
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
          aria-label="Search elements"
          placeholder="Name, type or file"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      <ul ref={list} className="elements-list">
        {shown.map(({ id, element, locations }) => {
          const inMenu = element.properties.scope === "menu" && element.properties.visible !== false;
          const hidden = isHidden(element) ? (inMenu ? "menu only" : "hidden") : null;
          const [isLocked, isConcealed] = [locked.has(id), concealed.has(id)];
          return (
            <li
              key={id}
              className={isLocked || isConcealed ? "is-marked" : undefined}
              onMouseEnter={() => onHover(id)}
              onMouseLeave={() => onHover(null)}
              onContextMenu={(e) => {
                e.preventDefault();
                // The menu key of the keyboard has no mouse position.
                const { left, bottom } = e.currentTarget.getBoundingClientRect();
                onMenu(id, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: left, y: bottom });
              }}
            >
              <button
                className={`element-row${hidden || isConcealed ? " is-hidden" : ""}`}
                aria-pressed={selected.includes(id)}
                title={[element.type, ...locations].join("\n")}
                onClick={(e) => onSelect(id, e.shiftKey || e.ctrlKey || e.metaKey)}
              >
                <TypeIcon type={element.type} />
                <span className="element-text">
                  <span className="element-name">{element.name}</span>
                  <span className="element-location">
                    <span>{isOnePlace ? element.type : locations[0] ?? element.type}</span>
                    {!isOnePlace && locations.length > 1 && ` and ${locations.length - 1} more`}
                  </span>
                </span>
                {hidden && (
                  <span className="element-hidden">
                    <Icon name="hidden" size={13} />
                    {hidden}
                  </span>
                )}
              </button>
              <span className="element-marks">
                {/* The theme already hides it: the eye would change nothing. */}
                {!hidden && (
                  <button
                    className="btn btn-icon"
                    aria-label={`${isConcealed ? "Show" : "Hide"} ${element.name}`}
                    title={isConcealed ? "Show on the canvas" : "Hide on the canvas. The theme does not change."}
                    aria-pressed={isConcealed}
                    onClick={() => onConceal(id)}
                  >
                    <Icon name={isConcealed ? "hidden" : "eye"} size={14} />
                  </button>
                )}
                <button
                  className="btn btn-icon"
                  aria-label={`${isLocked ? "Unlock" : "Lock"} ${element.name}`}
                  title={isLocked ? "Unlock: the mouse can move it on the canvas" : "Lock: the mouse does not select or move it on the canvas"}
                  aria-pressed={isLocked}
                  onClick={() => onLock(id)}
                >
                  <Icon name={isLocked ? "lock" : "unlock"} size={14} />
                </button>
              </span>
            </li>
          );
        })}
        {shown.length === 0 && <li className="elements-empty">{wanted ? "Nothing found." : "No elements."}</li>}
      </ul>
    </aside>
  );
}
