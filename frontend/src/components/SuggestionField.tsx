import { useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import type { Suggestion } from "../schema/types";

interface SuggestionFieldProps {
  name: string;
  value: string;
  suggestions: Suggestion[];
  /** ES-DE ignores more values than this. */
  max?: number | null;
  onChoose: (value: string) => void;
  /** The text field: a theme can also have a variable or other text here. */
  children: ReactNode;
}

/** A text field with the values that ES-DE knows. Some properties take more than one, in order. */
export function SuggestionField({ name, value, suggestions, max, onChoose, children }: SuggestionFieldProps) {
  const [isOpen, setIsOpen] = useState(false);
  const chosen = value.split(/[\s,]+/).filter(Boolean);
  const known = new Map(suggestions.map((each) => [each.value, each]));
  const canAdd =
    chosen.length > 0 && chosen.length < (max ?? Infinity) && chosen.every((each) => known.get(each)?.alone === false);

  function choose(next: string) {
    onChoose(next);
    setIsOpen(false);
  }

  return (
    <>
      <div className="path-field">
        {children}
        <button
          type="button"
          className="btn btn-icon"
          aria-label={`Show the values of ${name}`}
          aria-expanded={isOpen}
          title="Choose from the values that ES-DE knows"
          onClick={() => setIsOpen(!isOpen)}
        >
          <Icon name="chevron" size={14} />
        </button>
      </div>
      {isOpen && (
        <ul className="suggestions">
          {suggestions.map(({ value: option, help, alone }) => (
            <li key={option}>
              <button type="button" aria-pressed={chosen.includes(option)} onClick={() => choose(option)}>
                {option}
                <small>{help}</small>
              </button>
              {canAdd && !alone && !chosen.includes(option) && (
                <button
                  type="button"
                  className="btn btn-icon"
                  aria-label={`Use ${option} if the others do not exist`}
                  title="Also use this one, if a game does not have the others"
                  onClick={() => choose([...chosen, option].join(","))}
                >
                  <Icon name="plus" size={12} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
