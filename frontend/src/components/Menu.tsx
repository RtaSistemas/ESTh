import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

/** Um botão que abre uma lista de ações; fecha depois de uma, com Esc ou com um clique fora. */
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
    <details ref={menu} className="menu">
      <summary className="btn">
        {label}
        <Icon name="chevron" size={14} />
      </summary>
      {/* O clique em um <label> gera outro no <input>: fecha só depois dele. */}
      <div className="menu-items" onClick={(e) => (e.target as Element).closest("button, input") && menu.current?.removeAttribute("open")}>
        {children}
      </div>
    </details>
  );
}
