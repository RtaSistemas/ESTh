import type { Preview, PreviewOptions } from "../items";
import type { ColorSchemeInfo, ViewName } from "../schema/types";

interface PreviewOptionsBarProps {
  view: ViewName;
  onViewChange: (view: ViewName) => void;
  /** O tema veio de uma pasta: dá para mostrar o tema completo. */
  hasFolder: boolean;
  /** Os esquemas importados, para o modo do arquivo. */
  schemes: ColorSchemeInfo[];
  scheme: string;
  onSchemeChange: (name: string) => void;
  full: boolean;
  onFullChange: (full: boolean) => void;
  /** Ausente até o tema ser montado pela primeira vez. */
  preview: Preview | undefined;
  onChange: (option: keyof PreviewOptions, value: string) => void;
}

/** O que o usuário escolhe no menu do ES-DE. Só muda o preview, não o tema. */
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
  const select = (
    label: string,
    value: string,
    choices: Array<{ name: string; displayName: string }>,
    choose: (value: string) => void
  ) =>
    choices.length > 0 && (
      <label className="preview-option">
        <span>{label}</span>
        <select value={value} onChange={(e) => choose(e.target.value)}>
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
      <div className="segmented" role="group" aria-label="View do tema">
        {(["system", "gamelist"] as const).map((name) => (
          <button
            key={name}
            aria-pressed={view === name}
            title={name === "system" ? "A tela dos sistemas" : "A tela dos jogos de um sistema"}
            onClick={() => onViewChange(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {hasFolder && (
        <label className="preview-option">
          <span>Mostrar</span>
          <select value={full ? "full" : "file"} onChange={(e) => onFullChange(e.target.value === "full")}>
            <option value="full">Tema completo</option>
            <option value="file">Só o theme.xml</option>
          </select>
        </label>
      )}
      {!full && select("Cores", scheme, schemes, onSchemeChange)}
      {full && preview && (
        <>
          {option("Variante", "variant", preview.options.variants)}
          {option("Cores", "colorScheme", preview.options.colorSchemes)}
          {option("Fonte", "fontSize", plain(preview.options.fontSizes))}
          {option("Tela", "aspectRatio", plain(preview.options.aspectRatios))}
          {option("Sistema", "system", preview.options.systems)}
        </>
      )}
    </div>
  );
}
