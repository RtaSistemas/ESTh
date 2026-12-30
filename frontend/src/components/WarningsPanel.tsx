import { useEffect, useState } from "react";
import { Icon } from "./Icon";

// What the editor does not show of the imported theme. The export keeps all of it.
export function WarningsPanel({ warnings }: { warnings: string[] }) {
  const [open, setOpen] = useState(true);
  // Another theme (or an undo of the import): shows the list again.
  const key = warnings.join("\n");
  useEffect(() => setOpen(true), [key]);

  if (warnings.length === 0) return null;

  const counts = new Map<string, number>();
  for (const warning of warnings) counts.set(warning, (counts.get(warning) ?? 0) + 1);

  return (
    <section className="warnings" aria-label="Import warnings">
      <button className="warnings-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="warning" size={14} />
        {warnings.length === 1 ? "1 warning" : `${warnings.length} warnings`} from the import
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <>
          <p className="warnings-note">
            The preview does not show these items. The exported file keeps all of them as they were.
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
