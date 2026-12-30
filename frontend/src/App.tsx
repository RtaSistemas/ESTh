import { useEffect, useState, type ChangeEvent } from "react";
import { Canvas } from "./components/Canvas";
import { Inspector } from "./components/Inspector";
import { WarningsPanel } from "./components/WarningsPanel";
import { FolderDialog } from "./components/FolderDialog";
import { ApiError, folderImageUrl, postJson, request, upload } from "./api";
import { clearAssetFiles, loadAllAssetFiles, saveAssetFile } from "./assetStorage";
import { boxTopLeftToPos, resolveElementBox } from "./geometry";
import { cloneModel, unusedName } from "./model";
import { clearPersistedProject, loadPersistedProject, savePersistedProject } from "./persistence";
import type { ColorSchemeInfo, Schema, ThemeModel, ViewName } from "./schema/types";

// Modelo de partida: um elemento de cada tipo suportado, com valores
// tirados do exemplo do THEMES-DEV.md e do padrão de posição central do
// carrossel no Iconic — só para o editor não abrir vazio.
const SEED_MODEL: ThemeModel = {
  views: {
    system: [
      {
        type: "carousel",
        name: "systemCarousel",
        properties: {
          pos: [0, 0.38378],
          size: [1, 0.2324],
          origin: [0, 0],
          zIndex: 50,
          type: "horizontal",
          itemSize: [0.25, 0.155],
          itemScale: 1.2,
          maxItemCount: 3,
          horizontalOffset: 0,
          verticalOffset: 0,
        },
      },
    ],
    gamelist: [
      {
        type: "text",
        name: "gameName",
        properties: {
          pos: [0.27, 0.32],
          size: [0.12, 0.41],
          origin: [0.5, 0.5],
          zIndex: 40,
          text: "Super Mario World",
          fontPath: "",
          fontSize: 0.045,
          color: "${gameNameColor}",
          horizontalAlignment: "left",
          verticalAlignment: "center",
          letterCase: "none",
        },
      },
      {
        type: "image",
        name: "frame1",
        properties: {
          pos: [0.5, 0.5],
          size: [0.8, 0.8],
          origin: [0.5, 0.5],
          zIndex: 10,
          path: "./core/frame.png",
          tile: false,
          color: "FFFFFFFF",
          cornerRadius: 0,
        },
      },
    ],
  },
  warnings: [],
  variables: {},
};

export default function App() {
  const [schema, setSchema] = useState<Schema | null>(null);

  // Lido uma única vez (lazy initializer) — os demais useState abaixo
  // semeiam a partir daqui em vez de sempre começar do SEED_MODEL.
  const [persisted] = useState(() => loadPersistedProject());

  // Histórico para undo/redo: pilha de snapshots do modelo + ponteiro.
  // Cada mudança efetiva (mover, editar propriedade, adicionar, remover,
  // importar) empurra um novo snapshot e descarta o "futuro" se o usuário
  // havia dado undo antes de editar de novo — comportamento padrão de editor.
  // O histórico de undo em si não é persistido, só o snapshot atual.
  const [history, setHistory] = useState<ThemeModel[]>([persisted?.model ?? SEED_MODEL]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const model = history[historyIndex];

  function applyModelChange(updater: (prev: ThemeModel) => ThemeModel) {
    setHistory((prevHistory) => {
      const next = updater(prevHistory[historyIndex]);
      const truncated = prevHistory.slice(0, historyIndex + 1);
      return [...truncated, next];
    });
    setHistoryIndex((i) => i + 1);
  }

  function undo() {
    setHistoryIndex((i) => Math.max(0, i - 1));
  }

  function redo() {
    setHistoryIndex((i) => Math.min(history.length - 1, i + 1));
  }

  const [view, setView] = useState<ViewName>(persisted?.view ?? "gamelist");
  // Múltiplos índices selecionados (shift-clique adiciona/remove). Clique
  // sem shift substitui a seleção inteira por um único elemento.
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [newElementType, setNewElementType] = useState<string>("");

  const [colorSchemes, setColorSchemes] = useState<ColorSchemeInfo[]>(persisted?.colorSchemes ?? []);
  const [selectedScheme, setSelectedScheme] = useState<string>(persisted?.selectedScheme ?? "");
  // nome do esquema -> (nome da variável -> valor resolvido)
  const [variablesByScheme, setVariablesByScheme] = useState<Record<string, Record<string, string>>>(
    persisted?.variablesByScheme ?? {}
  );
  // path do asset como referenciado no XML -> objectURL local. O objectURL
  // em si não sobrevive a um reload, mas o arquivo por trás é persistido
  // no IndexedDB (assetStorage.ts) e recarregado no useEffect abaixo.
  const [assetMap, setAssetMap] = useState<Record<string, string>>({});

  const [revisions, setRevisions] = useState<Record<string, string>>(persisted?.revisions ?? {});
  const [choosingFolder, setChoosingFolder] = useState(false);
  const [saving, setSaving] = useState(false);
  // O modelo que está igual ao disco: qualquer edição cria outro objeto.
  const [savedModel, setSavedModel] = useState<ThemeModel | null>(null);

  // Tema aberto por pasta lê as imagens dela; os demais, as importadas.
  function resolveAsset(path: string): string | undefined {
    if (!model.folder) return assetMap[path];
    return path && !path.includes("${") ? folderImageUrl(model.folder, path) : undefined;
  }

  // Restaura assets salvos de uma sessão anterior — só uma vez, ao montar.
  useEffect(() => {
    loadAllAssetFiles().then((files) => {
      const urlMap: Record<string, string> = {};
      for (const [key, blob] of Object.entries(files)) {
        urlMap[key] = URL.createObjectURL(blob);
      }
      if (Object.keys(urlMap).length > 0) {
        setAssetMap((prev) => ({ ...urlMap, ...prev }));
      }
    });
  }, []);

  // Autosave: qualquer mudança no projeto grava no localStorage (debounce
  // curto pra não escrever a cada tecla ao digitar um número no Inspector).
  useEffect(() => {
    const save = () =>
      savePersistedProject({ model, view, selectedScheme, colorSchemes, variablesByScheme, revisions });
    const timeout = setTimeout(save, 400);
    // Recarregar ou fechar a página antes da pausa não perde a última edição.
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("pagehide", save);
    };
  }, [model, view, selectedScheme, colorSchemes, variablesByScheme, revisions]);

  function handleNewTheme() {
    const ok = window.confirm(
      "Isso descarta o tema atual (e o histórico de desfazer) e recomeça do zero. Continuar?"
    );
    if (!ok) return;
    clearPersistedProject();
    clearAssetFiles();
    setHistory([SEED_MODEL]);
    setHistoryIndex(0);
    setSelectedIndices([]);
    setView("gamelist");
    setColorSchemes([]);
    setSelectedScheme("");
    setVariablesByScheme({});
    setAssetMap({});
    setSavedModel(null);
  }

  useEffect(() => {
    request("/schema")
      .then((r) => r.json())
      .then((s: Schema) => {
        setSchema(s);
        const firstValidType = Object.entries(s.elements).find(([, def]) =>
          def.views.includes(view)
        )?.[0];
        if (firstValidType) setNewElementType(firstValidType);
      })
      .catch(() => {
        // Backend fora do ar não deve travar o editor — só desabilita
        // import/export/validação server-side; edição visual local segue ok.
        console.warn("Não foi possível carregar /schema do backend. Rode o backend em :8000.");
      });
  }, []);

  const elements = model.views[view];
  const selectedElement = selectedIndices.length === 1 ? elements[selectedIndices[0]] : null;
  const selectedElementDef = selectedElement && schema ? schema.elements[selectedElement.type] : null;

  const elementTypesForView = schema
    ? Object.entries(schema.elements)
        .filter(([, def]) => def.views.includes(view))
        .map(([tag]) => tag)
    : [];

  function handleSelect(index: number, additive: boolean) {
    setSelectedIndices((prev) => {
      if (!additive) return [index];
      return prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index];
    });
  }

  function updateProperty(propName: string, value: unknown) {
    if (selectedIndices.length !== 1) return;
    const index = selectedIndices[0];
    applyModelChange((prev) => {
      const next = cloneModel(prev);
      next.views[view][index].properties[propName] = value;
      return next;
    });
  }

  function moveElement(index: number, newPos: [number, number]) {
    applyModelChange((prev) => {
      const next = cloneModel(prev);
      next.views[view][index].properties.pos = newPos;
      return next;
    });
  }

  // Arrastar qualquer elemento de um grupo multi-selecionado move o grupo
  // inteiro junto, preservando a posição relativa entre eles.
  function moveManyElements(indices: number[], delta: [number, number]) {
    applyModelChange((prev) => {
      const next = cloneModel(prev);
      for (const index of indices) {
        const pos = (next.views[view][index].properties.pos as [number, number]) ?? [0, 0];
        next.views[view][index].properties.pos = [pos[0] + delta[0], pos[1] + delta[1]];
      }
      return next;
    });
  }

  // Um resize por handle pode afetar 1 elemento (seleção única) ou vários
  // de uma vez (grupo multi-selecionado) — sempre um snapshot só de undo,
  // nunca um por elemento.
  function resizeManyElements(updates: Array<{ index: number; size: [number, number]; pos: [number, number] }>) {
    applyModelChange((prev) => {
      const next = cloneModel(prev);
      for (const { index, size, pos } of updates) {
        next.views[view][index].properties.size = size;
        next.views[view][index].properties.pos = pos;
      }
      return next;
    });
  }

  // Alinha as bordas/centros de todos os elementos selecionados (>= 2) a
  // um valor de referência comum, calculado em pixels via geometry.ts —
  // nunca mistura aritmética normalizada com pixel fora dali.
  function alignSelected(mode: "left" | "top" | "centerH" | "centerV") {
    if (!schema || selectedIndices.length < 2) return;
    const reference = schema.referenceResolution;

    const items = selectedIndices.map((index) => {
      const el = elements[index];
      const pos = (el.properties.pos as [number, number]) ?? [0, 0];
      const size = (el.properties.size as [number, number]) ?? [0.2, 0.1];
      const origin = (el.properties.origin as [number, number]) ?? [0, 0];
      return { index, size, origin, box: resolveElementBox(pos, size, origin, reference) };
    });

    let target: number;
    if (mode === "left") target = Math.min(...items.map((i) => i.box.x));
    else if (mode === "top") target = Math.min(...items.map((i) => i.box.y));
    else if (mode === "centerH") {
      const centers = items.map((i) => i.box.x + i.box.width / 2);
      target = centers.reduce((a, b) => a + b, 0) / centers.length;
    } else {
      const centers = items.map((i) => i.box.y + i.box.height / 2);
      target = centers.reduce((a, b) => a + b, 0) / centers.length;
    }

    applyModelChange((prev) => {
      const next = cloneModel(prev);
      for (const { index, size, origin, box } of items) {
        const topLeft =
          mode === "left"
            ? { x: target, y: box.y }
            : mode === "top"
              ? { x: box.x, y: target }
              : mode === "centerH"
                ? { x: target - box.width / 2, y: box.y }
                : { x: box.x, y: target - box.height / 2 };
        next.views[view][index].properties.pos = boxTopLeftToPos(topLeft, size, origin, reference);
      }
      return next;
    });
  }

  function addElement() {
    if (!schema || !newElementType) return;
    const elementDef = schema.elements[newElementType];
    if (!elementDef) return;

    // Elementos "single" (primários, ex. carousel/grid/textlist) só podem
    // existir uma vez por view — reforça a regra do schema na UI.
    if (elementDef.instancesPerView === "single") {
      const alreadyExists = elements.some((el) => el.type === newElementType);
      if (alreadyExists) {
        alert(`Só pode haver um elemento "${newElementType}" por view.`);
        return;
      }
    }

    const name = unusedName(newElementType, elements);

    const properties: Record<string, unknown> = {};
    for (const propDef of elementDef.properties) {
      properties[propDef.name] =
        propDef.default ?? (propDef.name === "zIndex" ? elementDef.defaultZIndex : null);
    }

    applyModelChange((prev) => {
      const next = cloneModel(prev);
      next.views[view].push({ type: newElementType, name, properties });
      return next;
    });
    setSelectedIndices([elements.length]); // seleciona o recém-criado
  }

  function deleteSelectedElements() {
    if (selectedIndices.length === 0) return;
    applyModelChange((prev) => {
      const next = cloneModel(prev);
      // Descendente pra splice não invalidar os próximos índices da lista.
      for (const index of [...selectedIndices].sort((a, b) => b - a)) {
        next.views[view].splice(index, 1);
      }
      return next;
    });
    setSelectedIndices([]);
  }

  // Mostra a causa ao usuário; nada muda no projeto quando algo falha.
  async function attempt(action: string, work: () => Promise<void>) {
    try {
      await work();
    } catch (err) {
      alert(`${action}\n\n${err instanceof Error ? err.message : err}`);
    }
  }

  function handleExport() {
    return attempt("O tema não foi exportado.", async () => {
      const res = await postJson("/theme/serialize", model);
      // Os bytes exatos: ler como texto perderia o BOM e a codificação.
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "theme.xml";
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  function handleOpenFolder(path: string) {
    setChoosingFolder(false);
    return attempt("O tema não foi aberto.", async () => {
      const res = await postJson("/folder/open", { path });
      const opened: { model: ThemeModel; revision: string; colorSchemes: ColorSchemeInfo[] } =
        await res.json();
      applyModelChange(() => opened.model);
      setSavedModel(opened.model);
      setRevisions((prev) => ({ ...prev, [opened.model.folder!]: opened.revision }));
      setSelectedIndices([]);
      setColorSchemes(opened.colorSchemes);
      setSelectedScheme(opened.colorSchemes[0]?.name ?? "");
      setVariablesByScheme({});
    });
  }

  async function handleSave() {
    const folder = model.folder!;
    const save = (force: boolean) =>
      postJson("/folder/save", { model, revision: revisions[folder] ?? "", force });
    setSaving(true);
    await attempt("O tema não foi salvo.", async () => {
      const res = await save(false).catch((err) => {
        if (!(err instanceof ApiError) || err.status !== 409) throw err;
        const replace = window.confirm(
          `${err.message}.\n\nGravar mesmo assim? A versão que está no disco vai para a cópia de segurança.`
        );
        return replace ? save(true) : null;
      });
      if (!res) return;
      const { revision }: { revision: string } = await res.json();
      setRevisions((prev) => ({ ...prev, [folder]: revision }));
      setSavedModel(model);
    });
    setSaving(false);
  }

  function handleImportCapabilities(file: File) {
    return attempt("O capabilities.xml não foi importado.", async () => {
      const res = await upload("/capabilities/parse", file);
      const data: { colorSchemes: ColorSchemeInfo[] } = await res.json();
      setColorSchemes(data.colorSchemes);
      if (data.colorSchemes.length > 0 && !selectedScheme) {
        setSelectedScheme(data.colorSchemes[0].name);
      }
    });
  }

  function handleImportVariables(file: File, schemeName: string) {
    return attempt("As variáveis não foram importadas.", async () => {
      const res = await upload(`/variables/parse?scheme_name=${encodeURIComponent(schemeName)}`, file);
      const data: { schemeName: string; variables: Record<string, string> } = await res.json();
      setVariablesByScheme((prev) => ({ ...prev, [data.schemeName]: data.variables }));
    });
  }

  function handleImportAssets(files: FileList) {
    const nextMap: Record<string, string> = { ...assetMap };
    for (const file of Array.from(files)) {
      // webkitRelativePath preserva a estrutura da pasta escolhida, ex:
      // "meutema/core/frame.png" — normalizamos para bater com paths do
      // tipo "./core/frame.png" usados no XML.
      const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const withoutRoot = relative.split("/").slice(1).join("/");
      const key = `./${withoutRoot}`;
      nextMap[key] = URL.createObjectURL(file);
      // Fire-and-forget: persiste o arquivo pro IndexedDB pra sobreviver a
      // um reload — não bloqueia a UI nem falha a importação se der erro.
      saveAssetFile(key, file);
    }
    setAssetMap(nextMap);
  }

  function handleImport(file: File) {
    return attempt("O tema não foi importado.", async () => {
      const parsed: ThemeModel = await (await upload("/theme/parse", file)).json();
      applyModelChange(() => parsed);
      setSelectedIndices([]);
    });
  }

  // Limpa o campo depois de ler: sem isso, escolher de novo o mesmo arquivo
  // (depois de corrigi-lo, por exemplo) não dispara o onChange.
  function pickFile(e: ChangeEvent<HTMLInputElement>, use: (file: File) => void) {
    const file = e.target.files?.[0];
    if (file) use(file);
    e.target.value = "";
  }

  return (
    <div className="app-shell">
      <div className="app-main">
        <div className="brand-bar">
          <div className="brand">
            <span className="brand-mark">ES</span>
            <span className="brand-title">Theme Editor</span>
          </div>
          {model.folder && (
            <span className="folder-status" role="status" title={model.folder}>
              {savedModel === model && "✓ Salvo · "}
              {model.folder}
            </span>
          )}
        </div>

        <header className="topbar">
          <div className="toolbar-group">
            <select
              className="select"
              value={view}
              onChange={(e) => {
                const nextView = e.target.value as ViewName;
                setView(nextView);
                setSelectedIndices([]);
                const firstValid = schema
                  ? Object.entries(schema.elements).find(([, def]) => def.views.includes(nextView))?.[0]
                  : undefined;
                if (firstValid) setNewElementType(firstValid);
              }}
            >
              <option value="system">system</option>
              <option value="gamelist">gamelist</option>
            </select>

            <button className="btn" onClick={undo} disabled={historyIndex === 0} title="Desfazer">
              ↶ Desfazer
            </button>
            <button className="btn" onClick={redo} disabled={historyIndex === history.length - 1} title="Refazer">
              ↷ Refazer
            </button>
            <button className="btn" onClick={handleNewTheme} title="Descarta o tema atual e recomeça do zero">
              Novo tema
            </button>
          </div>

          <span className="toolbar-divider" />

          <div className="toolbar-group">
            <select className="select" value={newElementType} onChange={(e) => setNewElementType(e.target.value)}>
              {elementTypesForView.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
            <button className="btn btn-primary" onClick={addElement} disabled={!newElementType}>
              + Adicionar elemento
            </button>
            <button
              className="btn btn-danger"
              onClick={deleteSelectedElements}
              disabled={selectedIndices.length === 0}
            >
              🗑 Remover selecionado{selectedIndices.length > 1 ? "s" : ""}
            </button>
          </div>

          <span className="toolbar-divider" />

          <div className="toolbar-group">
            <button
              className="btn"
              onClick={() => alignSelected("left")}
              disabled={selectedIndices.length < 2}
              title="Alinha a borda esquerda de todos pela mais à esquerda"
            >
              ⇤ Esq.
            </button>
            <button
              className="btn"
              onClick={() => alignSelected("top")}
              disabled={selectedIndices.length < 2}
              title="Alinha a borda superior de todos pela mais acima"
            >
              ⤒ Topo
            </button>
            <button
              className="btn"
              onClick={() => alignSelected("centerH")}
              disabled={selectedIndices.length < 2}
              title="Centraliza todos no mesmo eixo horizontal"
            >
              ↔ Centro H
            </button>
            <button
              className="btn"
              onClick={() => alignSelected("centerV")}
              disabled={selectedIndices.length < 2}
              title="Centraliza todos no mesmo eixo vertical"
            >
              ↕ Centro V
            </button>
          </div>

          <span className="toolbar-divider" />

          <div className="toolbar-group">
            <button className="btn btn-primary" onClick={() => setChoosingFolder(true)}>
              Abrir pasta do tema
            </button>
            <button
              className="btn btn-primary"
              onClick={handleSave}
              disabled={!model.folder || saving}
              title={
                model.folder
                  ? "Grava no theme.xml da pasta e guarda a versão anterior em .esth-backup"
                  : "Abra o tema pela pasta para poder salvar nela"
              }
            >
              Salvar
            </button>
          </div>

          <span className="toolbar-divider" />

          <div className="toolbar-group">
            <label className="file-btn">
              Importar theme.xml
              <input
                type="file"
                accept=".xml"
                onChange={(e) => pickFile(e, handleImport)}
              />
            </label>
            <button className="btn" onClick={handleExport}>
              Exportar theme.xml
            </button>
          </div>

          <span className="toolbar-divider" />

          <div className="toolbar-group">
            <label className="file-btn">
              Importar capabilities.xml
              <input
                type="file"
                accept=".xml"
                onChange={(e) => pickFile(e, handleImportCapabilities)}
              />
            </label>

            {colorSchemes.length > 0 && (
              <>
                <select className="select" value={selectedScheme} onChange={(e) => setSelectedScheme(e.target.value)}>
                  {colorSchemes.map((cs) => (
                    <option key={cs.name} value={cs.name}>
                      {cs.displayName}
                    </option>
                  ))}
                </select>
                <label className="file-btn">
                  Importar variáveis
                  <input
                    type="file"
                    accept=".xml"
                    onChange={(e) => pickFile(e, (file) => handleImportVariables(file, selectedScheme))}
                  />
                </label>
                <span className="scheme-pill">{selectedScheme}</span>
              </>
            )}
          </div>

          <span className="toolbar-spacer" />

          <label className="file-btn">
            Importar pasta de assets
            <input
              type="file"
              // @ts-expect-error webkitdirectory não está no lib.dom.d.ts
              webkitdirectory=""
              onChange={(e) => e.target.files && handleImportAssets(e.target.files)}
            />
          </label>
        </header>

        <div className="viewport">
          {schema ? (
            <Canvas
              elements={elements}
              view={view}
              reference={schema.referenceResolution}
              selectedIndices={selectedIndices}
              onSelect={handleSelect}
              onMove={moveElement}
              onMoveMany={moveManyElements}
              onResizeMany={resizeManyElements}
              resolveAsset={resolveAsset}
              // Variáveis globais do tema (theme.xml, ex: fontes/spacerImage)
              // mescladas com as da colorScheme selecionada — estas últimas
              // têm precedência em caso de mesmo nome (mais específicas).
              variables={{ ...model.variables, ...variablesByScheme[selectedScheme] }}
            />
          ) : (
            <p className="viewport-loading">Carregando schema do backend...</p>
          )}
        </div>

        <WarningsPanel warnings={model.warnings ?? []} />
        {choosingFolder && (
          <FolderDialog
            start={model.folder}
            onOpen={handleOpenFolder}
            onClose={() => setChoosingFolder(false)}
          />
        )}
      </div>

      <Inspector
        element={selectedElement}
        elementDef={selectedElementDef}
        multiSelectedCount={selectedIndices.length}
        onChange={updateProperty}
      />
    </div>
  );
}
