import { isColor, opacityOf, pickColor, withOpacity } from "../variables";
import { DraftInput } from "./DraftInput";

interface ColorFieldProps {
  name: string;
  /** As it is in the file: a color or the name of a variable. */
  written: string;
  /** The final color. */
  color: string;
  atEnd: boolean;
  /** The selected elements have different colors. */
  isMixed?: boolean;
  onChange: (color: string) => void;
}

/** A color: from the chooser, as a code, and its opacity. */
export function ColorField({ name, written, color, atEnd, isMixed = false, onChange }: ColorFieldProps) {
  return (
    <div className="color-field">
      <DraftInput
        type="color"
        aria-label={`Color of ${name}`}
        value={`#${color.slice(0, 6)}`}
        atEnd={atEnd}
        onCommit={(text) => onChange(pickColor(text, color))}
      />
      <DraftInput
        className="color-code"
        aria-label={`Code of ${name}`}
        title="RRGGBB or RRGGBBAA"
        spellCheck={false}
        value={isMixed ? "" : written}
        placeholder={isMixed ? "Mixed" : undefined}
        accepts={(text) => isColor(text.trim().replace("#", ""))}
        atEnd={atEnd}
        onCommit={(text) => onChange(text.trim().replace("#", ""))}
      />
      {!isMixed && <DraftInput
        className="color-opacity"
        type="number"
        min={0}
        max={100}
        aria-label={`Opacity of ${name}`}
        title="Opacity: 0 is invisible, 100 is solid"
        value={String(opacityOf(color))}
        atEnd={atEnd}
        onCommit={(text) => onChange(withOpacity(color, Number(text)))}
      />}
      {!isMixed && <span className="color-unit">%</span>}
    </div>
  );
}
