import { useEffect, useRef, useState } from "react";
import { folderImageUrl, request } from "../api";
import { forSystem, pathFrom, readyPaths, type ThemeAssets } from "../paths";
import type { AssetKind } from "../schema/types";
import { Icon } from "./Icon";

interface PathDialogProps {
  folder: string;
  property: string;
  kind: AssetKind;
  /** The file of the theme that has the property. */
  file: string;
  /** What is written now. */
  current: string;
  /** The system that the preview shows. */
  system?: string;
  onChoose: (path: string) => void;
  onClose: () => void;
}

/** A theme can have thousands of files. */
const SHOWN = 100;

/** Chooses a file of the theme, or one path for the files of all systems. */
export function PathDialog({ folder, property, kind, file, current, system, onChoose, onClose }: PathDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [assets, setAssets] = useState<ThemeAssets | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);

  // At each opening: the user copies files to the folder while the editor is open.
  useEffect(() => {
    let isCurrent = true;
    request(`/folder/assets?${new URLSearchParams({ folder, kind })}`)
      .then((response) => response.json())
      .then(
        (found: ThemeAssets) => {
          if (!isCurrent) return;
          setAssets(found);
          const all = [...found.bySystem.map(({ path }) => path), ...found.files];
          setChosen((before) => before ?? all.find((path) => pathFrom(file, path) === current) ?? null);
        },
        (cause: Error) => isCurrent && setError(cause.message)
      );
    return () => void (isCurrent = false);
  }, [folder, kind, file, current]);

  const wanted = filter.trim().toLowerCase();
  const has = (text: string) => text.toLowerCase().includes(wanted);
  const sets = assets?.bySystem.filter(({ path }) => has(path)) ?? [];
  const files = assets?.files.filter(has) ?? [];
  const ready = assets ? readyPaths(kind, assets).filter(({ label, path }) => has(`${label} ${path}`)) : [];
  const chosenSet = assets?.bySystem.find(({ path }) => path === chosen);
  const chosenReady = ready.find(({ path }) => path === chosen);
  const missing = chosenSet && assets!.systems.filter((name) => !chosenSet.systems.includes(name));

  const option = (path: string, title: string, note: string, image?: string) => (
    <label key={path} className="destination">
      <input type="radio" name="path" checked={chosen === path} onChange={() => setChosen(path)} />
      <span className="path-thumb">
        {image && (kind === "image" || image.toLowerCase().endsWith(".gif")) ? (
          <img src={folderImageUrl(folder, image)} alt="" loading="lazy" />
        ) : (
          <Icon name={kind === "font" ? "text" : kind} />
        )}
      </span>
      <span>
        <strong>{title}</strong>
        <small>{note}</small>
      </span>
    </label>
  );

  return (
    <dialog ref={dialog} className="dialog path-dialog" aria-labelledby="path-title" onClose={onClose}>
      <h2 id="path-title">
        Choose {kind === "image" || kind === "animation" ? "an" : "a"} {kind} for {property}
      </h2>
      <label className="search">
        <Icon name="search" size={14} />
        <input
          type="search"
          aria-label="Search the files"
          placeholder="Name of a file or folder"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      </label>
      <div className="destination-list">
        {sets.length > 0 && <h3>One for each system</h3>}
        {sets.map(({ path, systems }) =>
          option(
            path,
            path,
            `${systems.length} ${systems.length === 1 ? "system has" : "systems have"} this file`,
            forSystem(path, system && systems.includes(system) ? system : systems[0])
          )
        )}
        {ready.length > 0 && <h3>Ready to use, when you add the files</h3>}
        {ready.map(({ label, path }) => option(path, label, path))}
        {files.length > 0 && <h3>The same for all systems</h3>}
        {files.slice(0, SHOWN).map((path) => {
          const slash = path.lastIndexOf("/") + 1;
          return option(path, path.slice(slash), path.slice(0, slash) || "folder of the theme", path);
        })}
        {files.length > SHOWN && (
          <p className="variables-note">{files.length - SHOWN} more. Write part of the name to find them.</p>
        )}
        {!assets && !error && <p className="variables-note">Reading the folder…</p>}
        {assets && !sets.length && !files.length && (
          <p className="variables-note">
            {wanted ? "No file with this text." : `The folder of the theme has no ${kind} files.`}
          </p>
        )}
      </div>
      {error && (
        <p className="dialog-error" role="alert">
          {error}
        </p>
      )}
      <div className="path-result">
        {chosen && (
          <>
            <code>{pathFrom(file, chosen)}</code>
            {chosenReady && (
              <p>
                Then put the files in the theme, with the name of each system: <code>{forSystem(chosen, "megadrive")}</code>,{" "}
                <code>{forSystem(chosen, "gb")}</code>…
              </p>
            )}
            {missing && missing.length > 0 && (
              <details>
                <summary>{missing.length} systems do not have this file</summary>
                <p>{missing.join(", ")}</p>
              </details>
            )}
          </>
        )}
      </div>
      <div className="dialog-actions">
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={!chosen} onClick={() => onChoose(pathFrom(file, chosen!))}>
          Use
        </button>
      </div>
    </dialog>
  );
}
