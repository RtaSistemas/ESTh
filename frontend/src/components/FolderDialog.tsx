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
  // Pasta em que a tela começa; sem ela, a pasta pessoal.
  start?: string;
  onOpen: (path: string) => void;
  onClose: () => void;
}

// O navegador não informa ao site o caminho de uma pasta escolhida, então
// quem lista as pastas é o backend.
export function FolderDialog({ start, onOpen, onClose }: FolderDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [list, setList] = useState<FolderList | null>(null);
  const [typed, setTyped] = useState(start ?? "");
  const [error, setError] = useState("");
  // Uma resposta lenta não pode trocar a pasta pedida depois, nem o que a pessoa digita.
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
      setError(err instanceof Error ? err.message : String(err));
      // A última pasta usada pode não existir mais.
      if (!list && path) await show();
    }
  }

  useEffect(() => {
    dialog.current?.showModal();
    void show(start);
    // Só ao abrir: depois, quem navega é a pessoa.
  }, []);

  return (
    <dialog ref={dialog} className="dialog folder-dialog" aria-labelledby="folder-title" onClose={onClose}>
      <h2 id="folder-title">Abrir pasta do tema</h2>
      <p>Escolha a pasta que contém o arquivo theme.xml.</p>

      <form
        className="folder-path"
        onSubmit={(e) => {
          e.preventDefault();
          void show(typed);
        }}
      >
        <input
          aria-label="Caminho da pasta"
          value={typed}
          onChange={(e) => {
            typing.current = true;
            setTyped(e.target.value);
          }}
        />
        <button className="btn">Ir</button>
      </form>
      {error && (
        <p className="folder-error" role="alert">
          {error}
        </p>
      )}

      {list && (
        <>
          <div className="folder-places">
            {list.places.map((place) => (
              <button key={place} className="btn" onClick={() => show(place)}>
                {place}
              </button>
            ))}
          </div>
          <ul className="folder-list" aria-label="Pastas">
            {list.parent && (
              <li>
                <button onClick={() => show(list.parent!)}>↑ Pasta acima</button>
              </li>
            )}
            {list.folders.map((folder) => (
              <li key={folder.path}>
                <button onClick={() => show(folder.path)}>
                  <span>{folder.name}</span>
                  {folder.isTheme && <span className="folder-badge">tema</span>}
                </button>
              </li>
            ))}
            {list.folders.length === 0 && <li className="folder-empty">Nenhuma subpasta.</li>}
          </ul>
        </>
      )}

      <div className="dialog-actions">
        <span>{list && !list.isTheme && "Esta pasta não tem theme.xml."}</span>
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancelar
        </button>
        <button className="btn btn-primary" disabled={!list?.isTheme} onClick={() => onOpen(list!.path)}>
          Abrir este tema
        </button>
      </div>
    </dialog>
  );
}
