import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PropertyDef } from "../schema/types";
import { Icon } from "./Icon";

interface PropertyHelpProps {
  propDef: PropertyDef;
  /** What the file has; undefined when the theme does not set the property. */
  written?: string;
  /** Absent when there is no value to remove. */
  onRemove?: () => void;
  /** Absent when a variable cannot be used here. */
  onUseVariable?: () => void;
}

const MARGIN = 8;

/** The `?` of a property: what it does, what is in the file, and what else can be done with it. */
export function PropertyHelp({ propDef, written, onRemove, onUseVariable }: PropertyHelpProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [place, setPlace] = useState({ left: 0, top: 0 });
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const { name } = propDef;

  // At the left of the panel, so that it does not cover the fields.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const from = button.current!.getBoundingClientRect();
    const panel = button.current!.closest(".inspector")?.getBoundingClientRect() ?? from;
    const { width, height } = card.current!.getBoundingClientRect();
    setPlace({
      left: Math.max(MARGIN, panel.left - width - MARGIN),
      top: Math.max(MARGIN, Math.min(from.top - 12, window.innerHeight - height - MARGIN)),
    });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const close = () => setIsOpen(false);
    const outside = ({ target }: Event) => {
      if (!card.current?.contains(target as Node) && !button.current?.contains(target as Node)) close();
    };
    // First here: with nothing open, the editor clears the selection with the same key.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
      button.current?.focus();
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", escape, true);
    };
  }, [isOpen]);

  const act = (action: () => void) => () => {
    setIsOpen(false);
    action();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="prop-help"
        aria-label={`About ${name}`}
        aria-expanded={isOpen}
        title="What this property does"
        onClick={() => setIsOpen(!isOpen)}
      >
        <Icon name="help" size={14} />
      </button>
      {isOpen && (
        <div ref={card} className="help-card" role="group" aria-label={`Help for ${name}`} style={place}>
          <h3>{name}</h3>
          <p>{propDef.help}</p>
          {propDef.onlyWhen && <p>It has an effect only when {propDef.onlyWhen}.</p>}
          {propDef.inPreview === false && <p>ES-DE uses it, but the preview does not show it.</p>}
          <p className="help-file">
            {written === undefined ? (
              "Not in the file: ES-DE uses its default."
            ) : (
              <>
                In the file: <code>{`<${name}>${written}</${name}>`}</code>
              </>
            )}
          </p>
          {(onUseVariable || onRemove) && (
            <div className="help-actions">
              {onUseVariable && (
                <button type="button" className="btn" aria-label={`Use a variable in ${name}`} onClick={act(onUseVariable)}>
                  <Icon name="link" size={13} />
                  Use a variable
                </button>
              )}
              {onRemove && (
                <button type="button" className="btn" aria-label={`Remove the value of ${name}`} onClick={act(onRemove)}>
                  <Icon name="close" size={13} />
                  Remove the value
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
