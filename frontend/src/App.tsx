import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { Canvas, type Placement } from "./components/Canvas";
import { Inspector } from "./components/Inspector";
import { WarningsPanel } from "./components/WarningsPanel";
import { FolderDialog } from "./components/FolderDialog";
import { ApiError, folderFontUrl, folderImageUrl, postJson, request, upload } from "./api";
import { clearAssetFiles, loadAllAssetFiles, saveAssetFile } from "./assetStorage";
import { composedItems, editTarget, fileItems, lockReason, originOf, type Item, type PreviewOptions, type Target } from "./items";
import { THEME_FILE, cloneModel, editedFiles, outgoing, revisionKey, unusedName, withFile } from "./model";
import { clearPersistedProject, loadPersistedProject, savePersistedProject } from "./persistence";
import { useAssets } from "./render/assets";
import { elementSize, type Scene } from "./render/elements";
import { usePreview } from "./usePreview";
import { PreviewOptionsBar } from "./components/PreviewOptionsBar";
import { VariableDialog } from "./components/VariableDialog";
import { VariablesPanel } from "./components/VariablesPanel";
import { countUses, linkedVariables, toText, variablesOf, type Variable } from "./variables";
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

interface Change {
  id: string;
  property: string;
  value: unknown;
}

/** Nome de variável -> a variável que as edições mudam, ou null para mudar só o valor. */
type Answers = Record<string, string | null>;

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
  // Elementos selecionados (shift-clique adiciona/remove), pelo `id` do item.
  const [selected, setSelected] = useState<string[]>([]);
  const [fullTheme, setFullTheme] = useState(persisted?.fullTheme ?? true);
  const [options, setOptions] = useState<Partial<PreviewOptions>>(persisted?.options ?? {});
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
  // Para as próximas edições não perguntarem de novo. Só guarda "em todos os lugares".
  const [answers, setAnswers] = useState<Answers>({});
  const [question, setQuestion] = useState<{ changes: Change[]; change: Change; answers: Answers } | null>(null);
  const [tab, setTab] = useState<"element" | "variables">("element");
  const [choosingFolder, setChoosingFolder] = useState(false);
  const [saving, setSaving] = useState(false);
  // O modelo que está igual ao disco: qualquer edição cria outro objeto.
  const [savedModel, setSavedModel] = useState<ThemeModel | null>(null);

  // Tema aberto por pasta lê as imagens dela; os demais, as importadas.
  function resolveAsset(path: string): string | undefined {
    if (!model.folder) return assetMap[path];
    return path && !path.includes("${") ? folderImageUrl(model.folder, path) : undefined;
  }

  function resolveFont(path: string): string | undefined {
    return model.folder && path && !path.includes("${") ? folderFontUrl(model.folder, path) : undefined;
  }

  const assets = useAssets(model.folder ?? "", resolveAsset, resolveFont);
  const isFull = fullTheme && !!model.folder;
  const { current: composed, error: previewError } = usePreview(model, options, revisions, isFull);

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
      savePersistedProject({ model, view, selectedScheme, colorSchemes, variablesByScheme, revisions, fullTheme, options });
    const timeout = setTimeout(save, 400);
    // Recarregar ou fechar a página antes da pausa não perde a última edição.
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("pagehide", save);
    };
  }, [model, view, selectedScheme, colorSchemes, variablesByScheme, revisions, fullTheme, options]);

  function handleNewTheme() {
    const ok = window.confirm(
      "Isso descarta o tema atual (e o histórico de desfazer) e recomeça do zero. Continuar?"
    );
    if (!ok) return;
    clearPersistedProject();
    clearAssetFiles();
    setHistory([SEED_MODEL]);
    setHistoryIndex(0);
    setSelected([]);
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
  // Variáveis globais do tema mescladas com as do esquema de cor escolhido,
  // que têm precedência. Só para o modo do arquivo: com o tema completo, o
  // backend já resolveu tudo.
  const definitions = useMemo(
    () => (composed ? variablesOf(composed.preview, composed.base, model) : []),
    [composed, model]
  );
  const uses = useMemo(() => (composed ? countUses(composed.preview) : []), [composed]);
  const editedVariables = Object.fromEntries(
    definitions.flatMap(({ file, block, place, name }) => {
      const text = file === THEME_FILE && !block ? model.files?.[THEME_FILE]?.variables?.[place ?? -1] : undefined;
      return text === undefined ? [] : [[name, text]];
    })
  );
  const variables = { ...model.variables, ...editedVariables, ...variablesByScheme[selectedScheme] };
  const items = useMemo<Item[]>(() => {
    if (!schema) return [];
    if (!isFull) return fileItems(model, view, schema, variables);
    return composed ? composedItems(composed.preview, composed.base, model, view, schema) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schema, isFull, composed, model, view, variablesByScheme, selectedScheme]);

  const system = composed?.preview.options.systems.find(({ name }) => name === composed.preview.selected.system);
  const scene: Scene = {
    view,
    reference: (isFull && composed?.preview.reference) || schema?.referenceResolution || [1920, 1080],
    system: {
      name: (isFull && system?.name) || "snes",
      fullName: (isFull && system?.displayName) || "Nintendo SNES (Super Nintendo)",
    },
    systemEntries: (isFull && composed?.preview.systemEntries) || [],
    placeholders: !isFull,
    ...assets,
  };

  // Um elemento pode ter saído do tema desde que foi selecionado.
  const selectedItems = items.filter(({ id }) => selected.includes(id));
  const selectedItem = selectedItems.length === 1 ? selectedItems[0] : null;
  const selectedElementDef = selectedItem && schema ? schema.elements[selectedItem.element.type] : null;

  const elementTypesForView = schema
    ? Object.entries(schema.elements)
        .filter(([, def]) => def.views.includes(view))
        .map(([tag]) => tag)
    : [];

  function handleSelect(id: string, additive: boolean) {
    setTab("element");
    setSelected((prev) => {
      if (!additive) return [id];
      return prev.includes(id) ? prev.filter((other) => other !== id) : [...prev, id];
    });
  }

  const linkedTo = (item: Item, property: string): Variable[] =>
    isFull
      ? linkedVariables(item, schema?.elements[item.element.type]?.properties.find(({ name }) => name === property), definitions)
      : [];

  /** As mudanças, cada uma no lugar onde o valor está; pergunta antes, se ele é uma variável. */
  function edit(changes: Change[], answered: Answers = {}) {
    const found: Array<{ target: Target; property: string; value: unknown }> = [];
    for (const change of changes) {
      const { id, property, value } = change;
      const item = items.find((candidate) => candidate.id === id);
      const target = item && editTarget(item, property);
      if (!item || !target) continue;
      const chain = linkedTo(item, property);
      if (!chain.length) {
        found.push({ target, property, value });
        continue;
      }
      // Redimensionar manda também a posição, que pode não ter mudado; e o
      // seletor de cor repete a cor antiga quando a pergunta aparece.
      if (toText(value).toLowerCase() === toText(item.element.properties[property]).toLowerCase()) continue;
      const answer = { ...answers, ...answered }[chain[0].name];
      const variable = chain.find(({ name, place }) => name === answer && place !== null);
      // Uma escolha antiga pode ser de uma variável que não decide mais o valor.
      if (answer === undefined || (answer !== null && !variable)) {
        setQuestion({ changes, change, answers: answered });
        return;
      }
      found.push({
        target: variable ? { file: variable.file, variable: variable.place! } : target,
        property,
        value: variable ? toText(value) : value,
      });
    }
    apply(found);
  }

  function answerQuestion(name: string | null) {
    const { changes, change, answers: before } = question!;
    const [{ name: asked }] = linkedTo(items.find(({ id }) => id === change.id)!, change.property);
    setQuestion(null);
    if (name !== null) setAnswers((prev) => ({ ...prev, [asked]: name }));
    edit(changes, { ...before, [asked]: name });
  }

  function changeVariable(index: number, text: string) {
    const { file, place } = definitions[index];
    if (place !== null) apply([{ target: { file, variable: place }, property: "", value: text }]);
  }

  /** Um passo do Desfazer com todas as mudanças. */
  function apply(found: Array<{ target: Target; property: string; value: unknown }>) {
    if (!found.length) return;

    // O texto original de cada arquivo entra em todos os passos do histórico.
    const files = new Set(found.flatMap(({ target }) => ("file" in target ? [target.file] : [])));
    const prepare = (step: ThemeModel) =>
      [...files].reduce((prepared, name) => {
        const saved = revisionKey(model.folder!, name) in revisions;
        return withFile(prepared, model.folder!, name, composed?.preview.files?.[name] ?? "", saved);
      }, step);
    const past = history.slice(0, historyIndex + 1).map(prepare);
    const next = cloneModel(past[historyIndex]);
    for (const { target, property, value } of found) {
      if ("index" in target) next.views[view][target.index].properties[property] = value;
      else if ("variable" in target) (next.files![target.file].variables ??= {})[target.variable] = value as string;
      else (next.files![target.file].edits[target.place] ??= {})[property] = value;
    }
    setHistory([...past, next]);
    setHistoryIndex(historyIndex + 1);
    // `prepare` troca os objetos do histórico, e "salvo" é um deles.
    setSavedModel((saved) => past[history.indexOf(saved!)] ?? saved);
  }

  function updateProperty(property: string, value: unknown) {
    if (selectedItem) edit([{ id: selectedItem.id, property, value }]);
  }

  function placeElements(placements: Placement[]) {
    edit(
      placements.flatMap(({ id, pos, size }) => [
        ...(size ? [{ id, property: size.property, value: size.value }] : []),
        { id, property: "pos", value: pos },
      ])
    );
  }

  // Alinha as bordas ou os centros dos elementos selecionados (2 ou mais).
  function alignSelected(mode: "left" | "top" | "centerH" | "centerV") {
    const axis = mode === "left" || mode === "centerH" ? 0 : 1;
    const isCenter = mode === "centerH" || mode === "centerV";
    const boxes = selectedItems.map(({ id, element }) => {
      const pos = (element.properties.pos as [number, number]) ?? [0, 0];
      const origin = (element.properties.origin as [number, number]) ?? [0, 0];
      const size = elementSize(element, scene)[axis] / scene.reference[axis];
      return { id, pos, size, start: pos[axis] - origin[axis] * size };
    });
    const centers = boxes.map(({ start, size }) => start + size / 2);
    const target = isCenter
      ? centers.reduce((a, b) => a + b, 0) / centers.length
      : Math.min(...boxes.map(({ start }) => start));
    edit(
      boxes.map(({ id, pos, size, start }) => {
        const moved: [number, number] = [...pos];
        moved[axis] += target - start - (isCenter ? size / 2 : 0);
        return { id, property: "pos", value: moved };
      })
    );
  }

  function addElement() {
    if (!schema || !newElementType) return;
    const elementDef = schema.elements[newElementType];
    if (!elementDef) return;

    // Elementos "single" (primários, ex. carousel/grid/textlist) só podem
    // existir uma vez por view — reforça a regra do schema na UI.
    if (elementDef.instancesPerView === "single") {
      const alreadyExists = items.some(({ element }) => element.type === newElementType);
      if (alreadyExists) {
        alert(`Só pode haver um elemento "${newElementType}" por view.`);
        return;
      }
    }

    // Também não repete um nome que está em outro arquivo do tema.
    const name = unusedName(newElementType, [...elements, ...items.map(({ element }) => element)]);
    applyModelChange((prev) => {
      const next = cloneModel(prev);
      // Sem propriedades: o que não está no arquivo tem o valor padrão do ES-DE.
      next.views[view].push({ type: newElementType, name, properties: {} });
      return next;
    });
    setSelected([isFull ? `${newElementType} ${name}` : String(elements.length)]);
  }

  const removable = selectedItems.filter((item) => item.removable);

  function deleteSelectedElements() {
    if (!removable.length) return;
    const gone = new Set(removable.flatMap(({ indices }) => indices));
    applyModelChange((prev) => {
      const next = cloneModel(prev);
      next.views[view] = next.views[view].filter((_, index) => !gone.has(index));
      return next;
    });
    setSelected([]);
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
      const others = editedFiles(model);
      if (others.length) {
        alert(`O theme.xml foi exportado, mas também há mudanças em ${others.join(", ")}. Use Salvar para gravar todos.`);
      }
    });
  }

  function handleOpenFolder(path: string) {
    setChoosingFolder(false);
    return attempt("O tema não foi aberto.", async () => {
      const res = await postJson("/folder/open", { path });
      const opened: { model: ThemeModel; revision: string; colorSchemes: ColorSchemeInfo[] } =
        await res.json();
      applyModelChange(() => opened.model);
      setAnswers({});
      setSavedModel(opened.model);
      const folder = opened.model.folder!;
      setRevisions((prev) => ({
        // Os includes também são lidos de novo.
        ...Object.fromEntries(Object.entries(prev).filter(([key]) => !key.startsWith(`${folder}/`))),
        [folder]: opened.revision,
      }));
      setSelected([]);
      setColorSchemes(opened.colorSchemes);
      setSelectedScheme(opened.colorSchemes[0]?.name ?? "");
      setVariablesByScheme({});
    });
  }

  async function handleSave() {
    const folder = model.folder!;
    const sent = outgoing(model, revisions);
    const save = (force: boolean) =>
      postJson("/folder/save", {
        model: sent,
        revisions: Object.fromEntries(
          [THEME_FILE, ...Object.keys(sent.files ?? {})].flatMap((name) => {
            const revision = revisions[revisionKey(folder, name)];
            return revision ? [[name, revision]] : [];
          })
        ),
        force,
      });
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
      const saved: { revisions: Record<string, string> } = await res.json();
      setRevisions((prev) => ({
        ...prev,
        ...Object.fromEntries(
          Object.entries(saved.revisions).map(([name, revision]) => [revisionKey(folder, name), revision])
        ),
      }));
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
      setSelected([]);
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
                setSelected([]);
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
              disabled={removable.length === 0}
              title={
                selectedItems.length > removable.length
                  ? "Só dá para remover o que está apenas em uma <view> direta do theme.xml"
                  : undefined
              }
            >
              🗑 Remover selecionado{selected.length > 1 ? "s" : ""}
            </button>
          </div>

          <span className="toolbar-divider" />

          <div className="toolbar-group">
            <button
              className="btn"
              onClick={() => alignSelected("left")}
              disabled={selectedItems.length < 2}
              title="Alinha a borda esquerda de todos pela mais à esquerda"
            >
              ⇤ Esq.
            </button>
            <button
              className="btn"
              onClick={() => alignSelected("top")}
              disabled={selectedItems.length < 2}
              title="Alinha a borda superior de todos pela mais acima"
            >
              ⤒ Topo
            </button>
            <button
              className="btn"
              onClick={() => alignSelected("centerH")}
              disabled={selectedItems.length < 2}
              title="Centraliza todos no mesmo eixo horizontal"
            >
              ↔ Centro H
            </button>
            <button
              className="btn"
              onClick={() => alignSelected("centerV")}
              disabled={selectedItems.length < 2}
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
                  ? `Grava em ${[THEME_FILE, ...editedFiles(model)].join(", ")} e guarda a versão anterior em .esth-backup`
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

        {model.folder && (
          <PreviewOptionsBar
            full={fullTheme}
            onFullChange={(full) => {
              setFullTheme(full);
              setSelected([]);
            }}
            preview={composed?.preview}
            onChange={(name, value) => setOptions((prev) => ({ ...prev, [name]: value }))}
          />
        )}

        {isFull && previewError && (
          <p className="preview-error" role="alert">
            O preview não foi atualizado: {previewError}
          </p>
        )}

        <div className="viewport">
          {!schema ? (
            <p className="viewport-loading">Carregando schema do backend...</p>
          ) : isFull && !composed ? (
            <p className="viewport-loading">{previewError ? "" : "Montando o tema..."}</p>
          ) : (
            <Canvas
              items={items}
              schema={schema}
              scene={scene}
              selected={selected}
              onSelect={handleSelect}
              onPlace={placeElements}
            />
          )}
        </div>

        <WarningsPanel warnings={isFull ? composed?.preview.warnings ?? [] : model.warnings ?? []} />
        {question && (() => {
          const item = items.find(({ id }) => id === question.change.id);
          const chain = item ? linkedTo(item, question.change.property) : [];
          return chain.length ? (
            <VariableDialog
              key={`${question.change.id} ${question.change.property}`}
              property={question.change.property}
              element={item!.element.name}
              chain={chain.map((variable) => ({ variable, uses: uses[definitions.indexOf(variable)] }))}
              onChoose={answerQuestion}
              onCancel={() => setQuestion(null)}
            />
          ) : null;
        })()}
        {choosingFolder && (
          <FolderDialog
            start={model.folder}
            onOpen={handleOpenFolder}
            onClose={() => setChoosingFolder(false)}
          />
        )}
      </div>

      <div className="sidebar">
        {isFull && composed && (
          <div className="sidebar-tabs" role="tablist">
            <button role="tab" aria-selected={tab === "element"} onClick={() => setTab("element")}>
              Elemento
            </button>
            <button role="tab" aria-selected={tab === "variables"} onClick={() => setTab("variables")}>
              Variáveis
            </button>
          </div>
        )}
        {isFull && composed && tab === "variables" ? (
          <VariablesPanel
            variables={(composed.preview.currentVariables ?? []).map((index) => ({
              index,
              variable: definitions[index],
              uses: uses[index],
            }))}
            onChange={changeVariable}
          />
        ) : (
          <Inspector
            element={selectedItem?.edited ?? null}
            elementDef={selectedElementDef}
            multiSelectedCount={selectedItems.length}
            lockReason={selectedItem && isFull ? (property) => lockReason(selectedItem, property) : undefined}
            origin={selectedItem && isFull ? (property) => originOf(selectedItem, property) : undefined}
            resolved={selectedItem?.element.properties}
            variable={(property) => {
              const [first] = selectedItem ? linkedTo(selectedItem, property) : [];
              return first && { name: first.name, changes: answers[first.name] ?? undefined };
            }}
            onForgetVariable={(name) => setAnswers(({ [name]: _forgotten, ...rest }) => rest)}
            onChange={updateProperty}
          />
        )}
      </div>
    </div>
  );
}
