const PARTS = [0, 0.5, 1];
const ROWS = ["top", "center", "bottom"];
const COLUMNS = ["left", "center", "right"];

interface AnchorPickerProps {
  /** Null when the selected elements have different points. */
  value: [number, number] | null;
  onChange: (value: [number, number]) => void;
}

/** The nine usual points of the element that can be at `pos`. */
export function AnchorPicker({ value, onChange }: AnchorPickerProps) {
  return (
    <div className="anchor-picker" role="group" aria-label="Point of the element that is at pos">
      {PARTS.flatMap((y, row) =>
        PARTS.map((x, column) => {
          const name = row === 1 && column === 1 ? "center" : `${ROWS[row]} ${COLUMNS[column]}`;
          return (
            <button
              key={name}
              type="button"
              aria-label={`Origin at the ${name}`}
              aria-pressed={value?.[0] === x && value[1] === y}
              title={`${name}: the element stays in its place`}
              onClick={() => onChange([x, y])}
            />
          );
        })
      )}
    </div>
  );
}
