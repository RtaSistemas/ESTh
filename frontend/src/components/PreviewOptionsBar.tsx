import type { Preview, PreviewOptions } from "../items";
import type { ColorSchemeInfo, ViewName } from "../schema/types";

interface PreviewOptionsBarProps {
  view: ViewName;
  onViewChange: (view: ViewName) => void;
  /** The theme came from a folder: the full theme can be shown. */
  hasFolder: boolean;
  /** The imported schemes, for the file mode. */
  schemes: ColorSchemeInfo[];
  scheme: string;
  onSchemeChange: (name: string) => void;
  full: boolean;
  onFullChange: (full: boolean) => void;
  /** Absent until the theme is built for the first time. */
  preview: Preview | undefined;
  onChange: (option: keyof PreviewOptions, value: string) => void;
}

/** What the user chooses in the ES-DE menu. It changes only the preview, not the theme. */
export function PreviewOptionsBar({
  view,
  onViewChange,
  hasFolder,
  schemes,
  scheme,
  onSchemeChange,
  full,
  onFullChange,
  preview,
  onChange,
}: PreviewOptionsBarProps) {
  // With only one choice there is nothing to choose: the list comes back with the second one.
  const select = (
    label: string,
    value: string,
    choices: Array<{ name: string; displayName: string }>,
    choose: (value: string) => void
  ) =>
    choices.length > 1 && (
      <label className="preview-option">
        <span>{label}</span>
        <select aria-label={label} value={value} onChange={(e) => choose(e.target.value)}>
          {choices.map(({ name, displayName }) => (
            <option key={name} value={name}>
              {displayName}
            </option>
          ))}
        </select>
      </label>
    );
  const option = (label: string, name: keyof PreviewOptions, choices: Array<{ name: string; displayName: string }>) =>
    select(label, preview!.selected[name], choices, (value) => onChange(name, value));
  const plain = (names: string[]) => names.map((name) => ({ name, displayName: name }));

  return (
    <div className="preview-options">
      <div className="segmented" role="group" aria-label="Theme view">
        {(["system", "gamelist"] as const).map((name) => (
          <button
            key={name}
            aria-pressed={view === name}
            title={name === "system" ? "The screen of the systems" : "The screen of the games of a system"}
            onClick={() => onViewChange(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {hasFolder && (
        <label className="preview-option">
          <span>Show</span>
          <select aria-label="Show" value={full ? "full" : "file"} onChange={(e) => onFullChange(e.target.value === "full")}>
            <option value="full">Full theme</option>
            <option value="file">Only theme.xml</option>
          </select>
        </label>
      )}
      {!full && select("Colors", scheme, schemes, onSchemeChange)}
      {full && preview && (
        <>
          {option("Variant", "variant", preview.options.variants)}
          {option("Colors", "colorScheme", preview.options.colorSchemes)}
          {option("Font", "fontSize", plain(preview.options.fontSizes))}
          {option("Screen", "aspectRatio", plain(preview.options.aspectRatios))}
          {option("System", "system", preview.options.systems)}
        </>
      )}
    </div>
  );
}
