import { useEffect, useMemo, useRef, useState } from "react";
import { request } from "../api";
import { addProblem, forSystem, guessSystem, readyPaths, type ImageCheck } from "../paths";

interface AddImagesDialogProps {
  folder: string;
  check: ImageCheck;
  files: File[];
  /** The system of the only file, if the user started from it. */
  system?: string;
  /** The set that was on the screen. */
  start?: string;
  onAdded: (pattern: string, count: number) => void;
  onClose: () => void;
}

/** Copies files of the computer into the theme, with the names that ES-DE reads. */
export function AddImagesDialog({ folder, check, files, system, start, onAdded, onClose }: AddImagesDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const ready = readyPaths("image", { bySystem: check.sets, files: [], systems: [] });
  const [pattern, setPattern] = useState(start ?? ready[0].path);
  const [rows, setRows] = useState(() =>
    files.map((file) => ({ file, system: system ?? guessSystem(file.name, check.names) ?? "", replaces: false }))
  );
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const urls = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => urls.forEach((url) => URL.revokeObjectURL(url)), [urls]);

  const existing = new Set(check.sets.find(({ path }) => path === pattern)?.systems);
  const change = (index: number, part: Partial<(typeof rows)[0]>) => {
    setError(null);
    setRows(rows.map((row, each) => (each === index ? { ...row, ...part } : row)));
  };
  const problems = rows.map((row, index) =>
    addProblem(row.file.name, row.system, pattern, rows.flatMap((other, each) => (each === index ? [] : [other.system])))
  );
  const accepted = rows.filter((row, index) => !problems[index] && (row.replaces || !existing.has(row.system)));

  async function copy() {
    const body = new FormData();
    body.append("folder", folder);
    body.append("pattern", pattern);
    for (const row of accepted) {
      body.append("files", row.file);
      body.append("systems", row.system);
      if (row.replaces) body.append("replace", row.system);
    }
    setIsBusy(true);
    try {
      await request("/folder/images", { method: "POST", body });
      onAdded(pattern, accepted.length);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setIsBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="dialog images-dialog" aria-labelledby="add-images-title" onClose={onClose}>
      <h2 id="add-images-title">Add images to the theme</h2>
      <p>
        Choose the system of each image. ESTh copies the files into the theme with the names that ES-DE reads. Your files stay as
        they are.
      </p>
      <label className="form-field images-target">
        <span>Copy to</span>
        <select className="select-input" value={pattern} onChange={({ target }) => setPattern(target.value)}>
          {check.sets.map(({ path }) => (
            <option key={path}>{path}</option>
          ))}
          {ready.map(({ label, path }) => (
            <option key={path} value={path}>
              {label} ({path})
            </option>
          ))}
        </select>
      </label>
      <ul className="images-new">
        {rows.map((row, index) => (
          <li key={index}>
            <span className="path-thumb">
              <img src={urls[index]} alt="" />
            </span>
            <span>{row.file.name}</span>
            <select
              className="select-input"
              aria-label={`System of ${row.file.name}`}
              value={row.system}
              onChange={({ target }) => change(index, { system: target.value, replaces: false })}
            >
              <option value="">Choose a system</option>
              {check.systems.map(({ name, fullName }) => (
                <option key={name} value={name}>
                  {name}: {fullName}
                </option>
              ))}
            </select>
            {problems[index] ? (
              <span className="images-attention">{problems[index]}</span>
            ) : existing.has(row.system) ? (
              <label className="images-attention">
                <input type="checkbox" checked={row.replaces} onChange={({ target }) => change(index, { replaces: target.checked })} />
                Replace the image that exists
              </label>
            ) : (
              <span className="images-ready">{forSystem(pattern, row.system).split("/").pop()}</span>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p className="dialog-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <span>
          {accepted.length} of {rows.length} {rows.length === 1 ? "is" : "are"} ready. A replaced image goes to .esth-backup. Undo does
          not remove the copies.
        </span>
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={!accepted.length || isBusy} onClick={copy}>
          Copy {accepted.length} {accepted.length === 1 ? "image" : "images"}
        </button>
      </div>
    </dialog>
  );
}
