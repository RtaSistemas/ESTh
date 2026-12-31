import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

interface ContextMenuProps {
  /** The point of the page that the user clicked. */
  at: { x: number; y: number };
  onClose: () => void;
  children: ReactNode;
}

const MARGIN = 8;

/** The menu of a right-click; closes after a choice, with Esc or with a click outside. */
export function ContextMenu({ at, onClose, children }: ContextMenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(at);
  const close = useRef(onClose);
  close.current = onClose;

  // Near the border of the window, the menu goes back until all of it shows.
  useLayoutEffect(() => {
    const { width, height } = menu.current!.getBoundingClientRect();
    setPlace({
      x: Math.max(MARGIN, Math.min(at.x, window.innerWidth - width - MARGIN)),
      y: Math.max(MARGIN, Math.min(at.y, window.innerHeight - height - MARGIN)),
    });
    menu.current!.focus();
  }, [at]);

  useEffect(() => {
    const outside = (event: Event) => !menu.current?.contains(event.target as Node) && close.current();
    const leave = () => close.current();
    window.addEventListener("pointerdown", outside);
    window.addEventListener("blur", leave);
    window.addEventListener("resize", leave);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("blur", leave);
      window.removeEventListener("resize", leave);
    };
  }, []);

  function handleKey(event: KeyboardEvent) {
    // After Esc the menu is gone, and the editor would clear the selection with the same key.
    event.stopPropagation();
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      onClose();
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const choices = [...menu.current!.querySelectorAll<HTMLButtonElement>("button:enabled")];
    const now = choices.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "ArrowDown" ? now + 1 : now < 0 ? choices.length - 1 : now - 1;
    choices[(next + choices.length) % choices.length]?.focus();
  }

  return (
    <div
      ref={menu}
      className="context-menu"
      role="menu"
      tabIndex={-1}
      style={{ left: place.x, top: place.y }}
      onKeyDown={handleKey}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => (e.target as Element).closest("button") && onClose()}
    >
      {children}
    </div>
  );
}
