import type { Preview, PreviewOptions } from "../items";

interface PreviewOptionsBarProps {
  full: boolean;
  onFullChange: (full: boolean) => void;
  /** Ausente até o tema ser montado pela primeira vez. */
  preview: Preview | undefined;
  onChange: (option: keyof PreviewOptions, value: string) => void;
}

/** O que o usuário escolhe no menu do ES-DE. Só muda o preview, não o tema. */
export function PreviewOptionsBar({ full, onFullChange, preview, onChange }: PreviewOptionsBarProps) {
  const select = (
    label: string,
    option: keyof PreviewOptions,
    choices: Array<{ name: string; displayName: string }>
  ) =>
    choices.length > 0 && (
      <label className="preview-option">
        {label}
        <select
          className="select"
          value={preview!.selected[option]}
          onChange={(e) => onChange(option, e.target.value)}
        >
          {choices.map(({ name, displayName }) => (
            <option key={name} value={name}>
              {displayName}
            </option>
          ))}
        </select>
      </label>
    );
  const plain = (names: string[]) => names.map((name) => ({ name, displayName: name }));

  return (
    <div className="preview-options">
      <label className="preview-option">
        Mostrar
        <select
          className="select"
          value={full ? "full" : "file"}
          onChange={(e) => onFullChange(e.target.value === "full")}
        >
          <option value="full">Tema completo</option>
          <option value="file">Só o theme.xml</option>
        </select>
      </label>
      {full && preview && (
        <>
          {select("Variante", "variant", preview.options.variants)}
          {select("Cores", "colorScheme", preview.options.colorSchemes)}
          {select("Fonte", "fontSize", plain(preview.options.fontSizes))}
          {select("Tela", "aspectRatio", plain(preview.options.aspectRatios))}
          {select("Sistema", "system", preview.options.systems)}
        </>
      )}
    </div>
  );
}
