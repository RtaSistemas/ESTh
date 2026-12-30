import { useEffect, useRef, useState } from "react";
import { request } from "../api";

interface FolderList {
  path: string;
  parent: string | null;
  isTheme: boolean;
  folders: { name: string; path: string; isTheme: boolean }[];
  places: string[];
}

interface FolderDialogProps {
  // Folder in which the window starts; without it, the home folder.
  start?: string;
  onOpen: (path: string) => void;
  onClose: () => void;
}

// The browser does not tell the site the path of a chosen folder, so the
// backend lists the folders.
export function FolderDialog({ start, onOpen, onClose }: FolderDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [list, setList] = useState<FolderList | null>(null);
  const [typed, setTyped] = useState(start ?? "");
  const [error, setError] = useState("");
  // A slow response must not replace a folder requested later, or what the user types.
  const latest = useRef(0);
  const typing = useRef(false);

  async function show(path?: string) {
    const turn = ++latest.current;
    typing.current = false;
    try {
      const query = path ? `?path=${encodeURIComponent(path)}` : "";
      const next: FolderList = await (await request(`/folders${query}`)).json();
      if (turn !== latest.current) return;
      setList(next);
      if (!typing.current) setTyped(next.path);
      setError("");
    } catch (err) {
      if (turn !== latest.current) return;
      const cause = err instanceof Error ? err.message : String(err);
      setError(cause);
      if (list || !path) return;
      // Nothing to show yet: the home folder. The last used folder may not exist
      // any more, which needs no message; a path that the user typed does.
      const isTyped = path !== start;
      const next = show();
      typing.current = isTyped;
      await next;
      if (isTyped && latest.current === turn + 1) setError(cause);
    }
  }

  useEffect(() => {
    dialog.current?.showModal();
    void show(start);
    // Only on open: later, the user navigates.
  }, []);

  return (
    <dialog ref={dialog} className="dialog folder-dialog" aria-labelledby="folder-title" onClose={onClose}>
      <h2 id="folder-title">Open theme folder</h2>
      <p>Choose the folder that contains the file theme.xml.</p>

      <form
        className="folder-path"
        onSubmit={(e) => {
          e.preventDefault();
          void show(typed);
        }}
      >
        <input
          aria-label="Folder path"
          value={typed}
          onChange={(e) => {
            typing.current = true;
            setTyped(e.target.value);
          }}
        />
        <button className="btn">Go</button>
      </form>
      {error && (
        <p className="folder-error" role="alert">
          {error}
        </p>
      )}

      {!list && <ul className="folder-list" />}
      {list && (
        <>
          <div className="folder-places">
            {list.places.map((place) => (
              <button key={place} className="btn" onClick={() => show(place)}>
                {place}
              </button>
            ))}
          </div>
          <ul className="folder-list" aria-label="Folders">
            {list.parent && (
              <li>
                <button onClick={() => show(list.parent!)}>↑ Parent folder</button>
              </li>
            )}
            {list.folders.map((folder) => (
              <li key={folder.path}>
                <button onClick={() => show(folder.path)}>
                  <span>{folder.name}</span>
                  {folder.isTheme && <span className="folder-badge">theme</span>}
                </button>
              </li>
            ))}
            {list.folders.length === 0 && <li className="folder-empty">No subfolders.</li>}
          </ul>
        </>
      )}

      <div className="dialog-actions">
        <span>{list && !list.isTheme && "This folder has no theme.xml."}</span>
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={!list?.isTheme} onClick={() => onOpen(list!.path)}>
          Open this theme
        </button>
      </div>
    </dialog>
  );
}
