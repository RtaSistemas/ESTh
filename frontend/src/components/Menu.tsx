import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

/** A button that opens a list of actions; closes after one, with Esc or with a click outside. A `<details>` in it is a second list. */
export function Menu({ label, children }: { label: string; children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const isOutside = event instanceof KeyboardEvent ? event.key === "Escape" : !menu.current?.contains(event.target as Node);
      if (isOutside) menu.current?.removeAttribute("open");
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <details
      ref={menu}
      className="menu"
      // The next time, the second list is closed.
      onToggle={(e) => e.target === menu.current && menu.current.querySelector("details")?.removeAttribute("open")}
    >
      <summary className="btn">
        {label}
        <Icon name="chevron" size={14} />
      </summary>
      {/* The click on a <label> makes another one on the <input>: close only after it. */}
      <div className="menu-items" onClick={(e) => (e.target as Element).closest("button, input") && menu.current?.removeAttribute("open")}>
        {children}
      </div>
    </details>
  );
}
