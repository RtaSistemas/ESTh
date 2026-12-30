import { useEffect, useState } from "react";
import { Icon } from "./Icon";

// O que o editor não mostra do tema importado. O export mantém tudo isso.
export function WarningsPanel({ warnings }: { warnings: string[] }) {
  const [open, setOpen] = useState(true);
  // Outro tema (ou desfazer a importação): mostra a lista de novo.
  const key = warnings.join("\n");
  useEffect(() => setOpen(true), [key]);

  if (warnings.length === 0) return null;

  const counts = new Map<string, number>();
  for (const warning of warnings) counts.set(warning, (counts.get(warning) ?? 0) + 1);

  return (
    <section className="warnings" aria-label="Avisos da importação">
      <button className="warnings-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="warning" size={14} />
        {warnings.length === 1 ? "1 aviso" : `${warnings.length} avisos`} da importação
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <>
          <p className="warnings-note">
            O preview não mostra estes itens. O arquivo exportado mantém todos eles como estavam.
          </p>
          <ul className="warnings-list">
            {[...counts].map(([warning, count]) => (
              <li key={warning}>
                {warning}
                {count > 1 && ` (×${count})`}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
