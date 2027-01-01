import { useEffect, useRef, useState, type ReactNode } from "react";
import { folderImageUrl, request } from "../api";
import { forSystem, setTitle, type ImageCheck, type ImageSet } from "../paths";
import { AddImagesDialog } from "./AddImagesDialog";
import { Icon } from "./Icon";

interface ImagesDialogProps {
  folder: string;
  /** New images are in the folder: what is on the screen can be old. */
  onAdded: () => void;
  onClose: () => void;
}

/** Shown at first of each group; a button shows the others. */
const FIRST = 16;
const IMAGE_TYPES = ".png,.jpg,.jpeg,.gif,.webp,.svg";

/** What the theme has for each system, and which images are small. It changes nothing by itself. */
export function ImagesDialog({ folder, onAdded, onClose }: ImagesDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [check, setCheck] = useState<ImageCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"system" | "size">("system");
  const [path, setPath] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  // Counts the changes: the browser must read a replaced image again.
  const [version, setVersion] = useState(0);
  const [picked, setPicked] = useState<{ files: File[]; system?: string } | null>(null);
  const isAdding = picked !== null && check !== null;
  useEffect(() => {
    if (!isAdding) dialog.current?.showModal();
  }, [isAdding]);

  useEffect(() => {
    let isCurrent = true;
    request(`/folder/images?${new URLSearchParams({ folder })}`)
      .then((response) => response.json())
      .then(
        (found: ImageCheck) => isCurrent && setCheck(found),
        (cause: Error) => isCurrent && setError(cause.message)
      );
    return () => void (isCurrent = false);
  }, [folder, version]);

  const sets = check?.sets ?? [];
  const current = sets.find((each) => each.path === path) ?? sets[0];
  const small = sets.filter(({ smaller }) => smaller.length > 0);

  if (isAdding) {
    return (
      <AddImagesDialog
        folder={folder}
        check={check}
        files={picked.files}
        system={picked.system}
        start={current?.path}
        onAdded={(pattern, count) => {
          setPicked(null);
          setPath(pattern);
          setTab("system");
          setMessage(`${count} ${count === 1 ? "image is" : "images are"} in the theme now.`);
          setVersion((before) => before + 1);
          onAdded();
        }}
        onClose={() => setPicked(null)}
      />
    );
  }

  const picker = (label: ReactNode, name: string, className: string, system?: string) => (
    <label className={className} title={name}>
      {label}
      <input
        type="file"
        aria-label={name}
        accept={IMAGE_TYPES}
        multiple={!system}
        onChange={({ target }) => {
          if (target.files?.length) setPicked({ files: Array.from(target.files), system });
        }}
      />
    </label>
  );

  return (
    <dialog ref={dialog} className="dialog images-dialog" aria-labelledby="images-title" onClose={onClose}>
      <h2 id="images-title">Images of the theme</h2>
      <div className="segmented">
        <button aria-pressed={tab === "system"} onClick={() => setTab("system")}>
          By system
        </button>
        <button aria-pressed={tab === "size"} onClick={() => setTab("size")}>
          Size
        </button>
      </div>
      <div className="images-content">
        {error && (
          <p className="dialog-error" role="alert">
            {error}
          </p>
        )}
        {!check && !error && <p className="variables-note">Reading the images…</p>}
        {check && tab === "system" && !current && (
          <p className="variables-note">
            This theme has no images with the name of a system, such as <code>images/logos/megadrive.png</code>. Use{" "}
            <strong>Add images</strong> to make the first ones.
          </p>
        )}
        {check && tab === "system" && current && (
          <div className="images-columns">
            <div className="images-sets" role="group" aria-label="Sets of images">
              {sets.map((each) => (
                <button key={each.path} aria-pressed={each === current} title={each.path} onClick={() => setPath(each.path)}>
                  {setTitle(each.path)}
                  <span className="images-bar" style={{ "--part": each.systems.length / check.systems.length } as React.CSSProperties} />
                  <small>
                    {each.systems.length === check.systems.length
                      ? `All ${check.systems.length} systems`
                      : `${each.systems.length} of ${check.systems.length} systems`}
                  </small>
                </button>
              ))}
            </div>
            <SetOfImages key={current.path} set={current} check={check} imageUrl={(file) => folderImageUrl(folder, file, version)}>
              {(system) => picker(<Icon name="plus" size={14} />, `Add the image of ${system}`, "images-add", system)}
            </SetOfImages>
          </div>
        )}
        {check && tab === "size" && (
          <>
            {!small.length && <p className="variables-note">No image is smaller than the others of its set.</p>}
            {small.map((each) => (
              <section key={each.path}>
                <h3>
                  {setTitle(each.path)}: {each.smaller.length} smaller {each.smaller.length === 1 ? "image" : "images"}
                </h3>
                <p className="variables-note">
                  The other ones have {each.usualSize!.join(" × ")} pixels. ES-DE must make these larger, so they lose quality.
                </p>
                <ul className="images-sizes">
                  {each.smaller.map(({ system, size, times }) => (
                    <li key={system}>
                      <span className="path-thumb">
                        <img src={folderImageUrl(folder, forSystem(each.path, system), version)} alt="" loading="lazy" />
                      </span>
                      <span>{system}</span>
                      <span>{size.join(" × ")}</span>
                      <span className="images-attention">{times}× smaller</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
      <div className="dialog-actions">
        <span role="status">
          {message || (tab === "size" ? "ESTh does not change the images. Use an image program to make them larger." : <code>{current?.path}</code>)}
        </span>
        {check && picker("Add images", "Add images", "btn images-pick")}
        <button className="btn btn-primary" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}

interface SetOfImagesProps {
  set: ImageSet;
  check: ImageCheck;
  imageUrl: (file: string) => string;
  /** The button that adds the image of a system. */
  children: (system: string) => ReactNode;
}

function SetOfImages({ set, check, imageUrl, children }: SetOfImagesProps) {
  const [all, setAll] = useState<{ missing?: boolean; present?: boolean }>({});
  const present = new Set(set.systems);
  const missing = check.systems.filter(({ name }) => !present.has(name));
  const fullNames = new Map(check.systems.map(({ name, fullName }) => [name, fullName]));
  const more = (count: number, group: "missing" | "present") =>
    count > FIRST &&
    !all[group] && (
      <button className="btn" onClick={() => setAll({ ...all, [group]: true })}>
        Show {count - FIRST} more
      </button>
    );

  return (
    <div>
      {set.misnamed.length > 0 && (
        <p className="inspector-notice">
          <span>
            ES-DE does not read {set.misnamed.length === 1 ? "this file" : "these files"}, because the name is not the one of the
            system:
          </span>
          {set.misnamed.map(({ file, system }) => (
            <span key={file}>
              <code>{file}</code> must be <code>{forSystem(set.path, system).split("/").pop()}</code>
            </span>
          ))}
        </p>
      )}
      {missing.length > 0 && (
        <>
          <h3>
            {missing.length} {missing.length === 1 ? "system has" : "systems have"} no image here
          </h3>
          <p className="variables-note">A theme can leave systems out. It is an error only if the theme has no other image for them.</p>
          <ul className="images-grid">
            {(all.missing ? missing : missing.slice(0, FIRST)).map(({ name, fullName }) => (
              <li key={name} title={fullName}>
                {children(name)}
                {name}
              </li>
            ))}
          </ul>
          {more(missing.length, "missing")}
        </>
      )}
      <h3>
        {set.systems.length} {set.systems.length === 1 ? "system has" : "systems have"} it
      </h3>
      <ul className="images-grid">
        {(all.present ? set.systems : set.systems.slice(0, FIRST)).map((name) => (
          <li key={name} title={fullNames.get(name)}>
            <span>
              <img src={imageUrl(forSystem(set.path, name))} alt="" loading="lazy" />
            </span>
            {name}
          </li>
        ))}
      </ul>
      {more(set.systems.length, "present")}
    </div>
  );
}
