import { useEffect, useState, type ReactNode } from "react";
import { ApiError, request } from "../api";
import { nameOf, placeOf, whenOf, type RecentTheme } from "../recent";
import { Icon } from "./Icon";

interface StartScreenProps {
  recent: RecentTheme[];
  onNew: () => void;
  onChooseFolder: () => void;
  onOpen: (folder: string) => void;
  onForget: (folder: string) => void;
  onImport: ReactNode;
  children?: ReactNode;
}

/** What shows when no theme is open. */
export function StartScreen({ recent, onNew, onChooseFolder, onOpen, onForget, onImport, children }: StartScreenProps) {
  // Folder -> why it cannot open.
  const [problems, setProblems] = useState<Record<string, string>>({});
  const folders = recent.map(({ folder }) => folder).join("\n");

  useEffect(() => {
    let isCurrent = true;
    const check = async (folder: string) => {
      try {
        const list = await (await request(`/folders?${new URLSearchParams({ path: folder })}`)).json();
        return list.isTheme ? "" : "The folder has no theme.xml.";
      } catch (cause) {
        // Without an answer from the backend, nothing is known about the folder.
        return cause instanceof ApiError ? "The folder is not there." : "";
      }
    };
    const checkAll = async () => {
      const all = folders ? folders.split("\n") : [];
      const found = await Promise.all(all.map(async (folder) => [folder, await check(folder)] as const));
      if (isCurrent) setProblems(Object.fromEntries(found));
    };
    void checkAll();
    // The user can connect a disk, or bring the folder back.
    window.addEventListener("focus", checkAll);
    return () => {
      isCurrent = false;
      window.removeEventListener("focus", checkAll);
    };
  }, [folders]);

  return (
    <main className="start">
      <div className="start-content">
        {children}
        <h1>What do you want to do?</h1>
        <div className="start-choices">
          <button type="button" className="start-choice is-first" onClick={onNew}>
            <Icon name="plus" size={26} />
            <span>
              <strong>New theme</strong>
              <small>A simple theme, ready to change. You select a list, a carousel or a grid.</small>
            </span>
          </button>
          <button type="button" className="start-choice" onClick={onChooseFolder}>
            <Icon name="folder" size={26} />
            <span>
              <strong>Open theme folder</strong>
              <small>A theme that is on this computer. ESTh finds the themes folder of ES-DE.</small>
            </span>
          </button>
        </div>
        {recent.length > 0 && (
          <>
            <h2 id="recent-title">Recent themes</h2>
            <ul className="recent-themes" aria-labelledby="recent-title">
              {recent.map(({ folder, opened, picture }) => {
                const problem = problems[folder];
                const name = nameOf(folder);
                return (
                  <li key={folder} className={problem ? "is-gone" : undefined} title={folder}>
                    <button type="button" className="recent-theme" disabled={!!problem} onClick={() => onOpen(folder)}>
                      <span className="recent-picture">
                        {problem ? <Icon name="warning" size={22} /> : picture ? <img src={picture} alt="" /> : <Icon name="image" size={22} />}
                      </span>
                      <strong>{name}</strong>
                      <span className="recent-note">{problem || [whenOf(opened), placeOf(folder)].filter(Boolean).join(" · ")}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon"
                      aria-label={`Remove ${name} from the list`}
                      title="Remove from the list. The folder does not change."
                      onClick={() => onForget(folder)}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <p className="start-file">
          <Icon name="file" size={14} />
          You have only one file? {onImport}
        </p>
      </div>
    </main>
  );
}
