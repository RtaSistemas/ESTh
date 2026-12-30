import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Canvas, type Placement } from "./components/Canvas";
import { Inspector } from "./components/Inspector";
import { WarningsPanel } from "./components/WarningsPanel";
import { FolderDialog } from "./components/FolderDialog";
import { ApiError, folderFontUrl, folderImageUrl, postJson, request, upload } from "./api";
import { clearAssetFiles, loadAllAssetFiles, saveAssetFile } from "./assetStorage";
import { alsoRemoved, composedItems, editTarget, fileItems, lockReason, isMain, originOf, type Destination, type Item, type PreviewOptions, type Target } from "./items";
import { THEME_FILE, cloneModel, editedFiles, isEdited, namesIn, newKey, outgoing, revisionKey, unusedName, withFile } from "./model";
import { clearPersistedProject, loadPersistedProject, savePersistedProject } from "./persistence";
import { useAssets } from "./render/assets";
import { elementSize, type Scene } from "./render/elements";
import { usePreview } from "./usePreview";
import { PreviewOptionsBar } from "./components/PreviewOptionsBar";
import { CreateDialog, type Creation } from "./components/CreateDialog";
import { AddDialog } from "./components/AddDialog";
import { Icon } from "./components/Icon";
import { MoveDialog } from "./components/MoveDialog";
import { RenameDialog } from "./components/RenameDialog";
import { RemoveDialog } from "./components/RemoveDialog";
import { ElementList } from "./components/ElementList";
import { Menu } from "./components/Menu";
import { Viewport } from "./components/Viewport";
import { isAsking, isTyping, shortcutOf } from "./keys";
import { UseVariableDialog } from "./components/UseVariableDialog";
import type { NewVariable, Scope } from "./components/NewVariableForm";
import { VariableDialog } from "./components/VariableDialog";
import { VariablesPanel } from "./components/VariablesPanel";
import { countUses, fits, linkedVariables, textForVariable, toText, variablesOf, type Variable } from "./variables";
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

/** Mudanças no mesmo campo com uma pausa menor que esta são um passo do Desfazer. */
const BURST_MS = 1500;

const ALIGNMENTS = [
  { mode: "left", label: "Esquerda", icon: "alignLeft", title: "Alinha a borda esquerda de todos pela mais à esquerda" },
  { mode: "top", label: "Topo", icon: "alignTop", title: "Alinha a borda superior de todos pela mais acima" },
  { mode: "centerH", label: "Centro H", icon: "centerH", title: "Centraliza todos no mesmo eixo horizontal" },
  { mode: "centerV", label: "Centro V", icon: "centerV", title: "Centraliza todos no mesmo eixo vertical" },
] as const;

const ARROWS: Record<string, [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
};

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
  const [grid, setGrid] = useState<number | null>(null);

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
  const [dialog, setDialog] = useState<"add" | "remove" | "rename" | "move" | "create" | null>(null);
  // A propriedade que vai usar uma variável; vazia para só criar uma.
  const [linking, setLinking] = useState<string | null>(null);
  const [lastDestination, setLastDestination] = useState<Destination | null>(null);
  const [choosingFolder, setChoosingFolder] = useState(false);
  const [saving, setSaving] = useState(false);
  // O modelo que está igual ao disco: qualquer edição cria outro objeto.
  const [savedModel, setSavedModel] = useState<ThemeModel | null>(persisted?.saved ? persisted.model : null);
  const isSaved = savedModel === model;
  // A última mudança, se a próxima ainda pode fazer parte dela.
  const latest = useRef(model);
  const burst = useRef<{ key: string; model: ThemeModel; time: number } | null>(null);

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
      savePersistedProject({ model, view, selectedScheme, colorSchemes, variablesByScheme, revisions, fullTheme, options, saved: isSaved });
    const timeout = setTimeout(save, 400);
    // Recarregar ou fechar a página antes da pausa não perde a última edição.
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("pagehide", save);
    };
  }, [model, view, selectedScheme, colorSchemes, variablesByScheme, revisions, fullTheme, options, isSaved]);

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
      .then(setSchema)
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
  for (const { container, name, text } of Object.values(model.files?.[THEME_FILE]?.newVariables ?? {})) {
    if (container === 0) editedVariables[name] = text;
  }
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
  function edit(changes: Change[], key?: string, answered: Answers = {}) {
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
    apply(found, key);
  }

  function answerQuestion(name: string | null) {
    const { changes, change, answers: before } = question!;
    const [{ name: asked }] = linkedTo(items.find(({ id }) => id === change.id)!, change.property);
    setQuestion(null);
    if (name !== null) setAnswers((prev) => ({ ...prev, [asked]: name }));
    edit(changes, undefined, { ...before, [asked]: name });
  }

  function changeVariable(index: number, text: string) {
    const { file, place } = definitions[index];
    if (place !== null) apply([{ target: { file, variable: place }, property: "", value: text }], `variable ${index}`);
  }

  /**
   * Um passo do Desfazer com todas as mudanças. Mudanças seguidas com a mesma
   * *key*, como as teclas de um número, são um passo só.
   */
  function apply(found: Array<{ target: Target; property: string; value: unknown }>, key?: string) {
    if (!found.length) return;
    const last = burst.current;
    const joins = !!key && last?.key === key && last.model === model && Date.now() - last.time < BURST_MS;

    commit(
      found.flatMap(({ target }) => ("file" in target ? [target.file] : [])),
      (next) => {
        for (const { target, property, value } of found) {
          if ("index" in target) {
            next.views[view][target.index].properties[property] = value;
            continue;
          }
          const file = next.files![target.file];
          if ("variable" in target) {
            const created = file.newVariables?.[target.variable];
            if (created) created.text = value as string;
            else (file.variables ??= {})[target.variable] = value as string;
          } else (file.added?.[target.place]?.properties ?? (file.edits[target.place] ??= {}))[property] = value;
        }
      },
      joins
    );
    burst.current = key ? { key, model: latest.current, time: Date.now() } : null;
  }

  /** Outro passo do Desfazer, com mudanças em *changed*; com *joins*, no lugar do último. */
  function commit(
    changed: string[],
    change: (next: ThemeModel) => void,
    joins = false,
    sources: Record<string, string> = composed?.preview.files ?? {}
  ) {
    // O texto original de cada arquivo entra em todos os passos do histórico.
    // Se o atual já tem edições nele, os anteriores já o têm, talvez com outro texto.
    const files = new Set(changed.filter((name) => !(model.files?.[name] && isEdited(model.files[name]))));
    const prepare = (step: ThemeModel) =>
      [...files].reduce((prepared, name) => {
        const saved = revisionKey(model.folder!, name) in revisions;
        return withFile(prepared, model.folder!, name, sources[name] ?? "", saved);
      }, step);
    const past = history.slice(0, historyIndex + 1).map(prepare);
    const next = cloneModel(past[historyIndex]);
    change(next);
    if (joins) past.pop();
    setHistory([...past, next]);
    setHistoryIndex(past.length);
    latest.current = next;
    // `prepare` troca os objetos do histórico, e "salvo" é um deles.
    setSavedModel((saved) => past[history.indexOf(saved!)] ?? saved);
  }

  function updateProperty(property: string, value: unknown) {
    if (!selectedItem) return;
    const definition = selectedElementDef?.properties.find(({ name }) => name === property);
    // Uma opção de uma lista é uma escolha inteira; um texto ou número se digita aos poucos.
    const isChoice = definition?.type === "BOOLEAN" || !!definition?.validValues;
    edit([{ id: selectedItem.id, property, value }], isChoice ? undefined : `${selectedItem.id} ${property}`);
  }

  function placeElements(placements: Placement[]) {
    edit(
      placements.flatMap(({ id, pos, size }) => [
        ...(size ? [{ id, property: size.property, value: size.value }] : []),
        { id, property: "pos", value: pos },
      ])
    );
  }

  /** Move o que está selecionado, em pixels do ES-DE. */
  function nudge(x: number, y: number) {
    edit(
      selectedItems.map(({ id, element }) => {
        const [left, top] = (element.properties.pos as [number, number]) ?? [0, 0];
        return { id, property: "pos", value: [left + x / scene.reference[0], top + y / scene.reference[1]] };
      }),
      `nudge ${selected.join()}`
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

  const destinations = (isFull && composed?.preview.destinations) || [];
  // Os tipos primários (carousel, grid, textlist) só podem existir uma vez por view.
  const takenTypes = items.flatMap(({ element: { type } }) =>
    schema?.elements[type]?.instancesPerView === "single" ? [type] : []
  );

  function addElement(type: string, destination: Destination | null) {
    setDialog(null);
    setLastDestination(destination);
    // Também não repete um nome de outro arquivo ou variante: o ES-DE juntaria os dois.
    const added = Object.values(model.files ?? {}).flatMap((file) => Object.values(file.added ?? {}));
    const taken = namesIn([model.source ?? "", ...Object.values(composed?.preview.files ?? {})]);
    const name = unusedName(type, [...elements, ...added, ...items.map(({ element }) => element)], taken);
    // Só o que o ES-DE não tem como padrão: sem posição, o elemento não apareceria.
    const properties: Record<string, unknown> = {};
    const defaults = Object.fromEntries(schema!.elements[type].properties.map((each) => [each.name, each.default]));
    if (defaults.pos === null) {
      properties.pos = [0.35, 0.4];
      if (defaults.size === null) properties.size = [0.3, 0.2];
    }
    if (!destination || isMain(destination)) {
      commit([], (next) => next.views[view].push({ type, name, properties }));
    } else {
      const { file, container } = destination;
      commit([file], (next) => {
        const entry = next.files![file];
        (entry.added ??= {})[newKey(entry)] = { container, view, type, name, properties };
      });
    }
    setTab("element");
    setSelected([isFull ? `${type} ${name}` : String(elements.length)]);
  }

  /** Uma mudança que o backend fez no modelo, talvez em arquivos que não estão na tela. */
  function commitModel(changed: ThemeModel, originals?: Record<string, string>) {
    const files = changed.files ?? {};
    const sources =
      originals ?? Object.fromEntries(Object.entries(files).map(([name, { source }]) => [name, source ?? ""]));
    commit(
      Object.keys(sources),
      (next) => {
        next.views = changed.views;
        next.source = changed.source;
        next.variables = changed.variables;
        next.files = { ...next.files, ...files };
      },
      false,
      sources
    );
    setDialog(null);
  }

  async function renameSelected(newName: string): Promise<string | null> {
    const { type, name } = selectedItem!.edited;
    try {
      const response = await postJson("/element/rename", { model: outgoing(model, revisions), type, name, newName });
      commitModel((await response.json()).model);
      if (isFull) setSelected([`${type} ${newName}`]);
      return null;
    } catch (cause) {
      return cause instanceof Error ? cause.message : String(cause);
    }
  }

  async function create(creation: Creation): Promise<string | null> {
    const body = { model: outgoing(model, revisions), options };
    try {
      const response =
        creation.kind === "file"
          ? await postJson("/theme/file", { ...body, path: creation.path, ...creation.destination })
          : await postJson("/theme/option", { ...body, ...creation });
      const result: { model: ThemeModel; originals: Record<string, string> } = await response.json();
      commitModel(result.model, result.originals);
      // Mostra o que acabou de ser criado.
      if (creation.kind !== "file") setOptions((prev) => ({ ...prev, [creation.kind]: creation.name }));
      return null;
    } catch (cause) {
      return cause instanceof Error ? cause.message : String(cause);
    }
  }

  async function prepareMove(destination: Destination, copyIt: boolean) {
    const { type, name } = selectedItem!.edited;
    const { file, container } = destination;
    const response = await postJson("/element/move", {
      model: outgoing(model, revisions),
      options,
      view,
      type,
      name,
      file,
      container,
      copyIt,
    });
    const result: { model: ThemeModel; name: string; active: boolean; changed: string[] } = await response.json();
    return {
      changed: result.changed,
      apply: () => {
        commitModel(result.model);
        setSelected(result.active || copyIt ? [`${type} ${result.active ? result.name : name}`] : []);
      },
    };
  }

  /** Pede ao backend o modelo com a variável, e o põe no histórico; devolve a causa quando não deu. */
  async function changeWithVariable(path: string, body: object): Promise<string | null> {
    const target = linking && selectedItem ? editTarget(selectedItem, linking) : null;
    if (linking && !target) return "O preview está sendo atualizado. Tente de novo.";
    const link = target && { view, type: selectedItem!.element.type, name: selectedItem!.element.name, property: linking, target };
    try {
      const response = await postJson(path, { model: outgoing(model, revisions), options, link, ...body });
      commitModel((await response.json()).model);
      setLinking(null);
      return null;
    } catch (cause) {
      return cause instanceof Error ? cause.message : String(cause);
    }
  }

  const currentVariables = (composed?.preview.currentVariables ?? []).map((index) => definitions[index]);
  const scopes: Scope[] = [
    "theme",
    ...(composed?.preview.options.colorSchemes.length ? (["colorScheme"] as const) : []),
    ...(composed?.preview.options.fontSizes.length ? (["fontSize"] as const) : []),
  ];

  // No modo do arquivo, `name="a, b"` é um item só, com dois nomes.
  const canRename = !!selectedItem && !/[,\s]/.test(selectedItem.edited.name);
  const removable = selectedItems.filter(({ homes }) => homes.length > 0);

  function askToRemove() {
    if (!removable.length) return;
    // Um elemento que só está na parte principal sai sem pergunta.
    const homes = removable.flatMap((item) => item.homes);
    const isSimple =
      homes.length === removable.length &&
      homes.every(({ target }) => "index" in target) &&
      new Set(homes.map(({ target }) => JSON.stringify(target))).size === homes.length &&
      !(composed && isFull && alsoRemoved(composed.preview, view, removable, homes.map(({ target }) => target)).length);
    if (isSimple) removeTargets(homes.map(({ target }) => target));
    else setDialog("remove");
  }

  function removeTargets(targets: Target[]) {
    setDialog(null);
    commit(
      targets.flatMap((target) => ("file" in target ? [target.file] : [])),
      (next) => {
        const gone = new Set(targets.flatMap((target) => ("index" in target ? [target.index] : [])));
        next.views[view] = next.views[view].filter((_, index) => !gone.has(index));
        for (const target of targets) {
          if (!("place" in target)) continue;
          const file = next.files![target.file];
          if (file.added?.[target.place]) delete file.added[target.place];
          else if (!file.removed?.includes(target.place as number)) (file.removed ??= []).push(target.place as number);
        }
      }
    );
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
    // A próxima edição começa outro passo: o que está no disco fica no histórico.
    burst.current = null;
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

  const shortcuts = useRef((_: KeyboardEvent) => {});
  shortcuts.current = (event) => {
    if (isAsking()) return;
    const shortcut = shortcutOf(event);
    const step = shortcut.startsWith("shift+") ? 10 : 1;
    const run = (action: () => void) => {
      event.preventDefault();
      action();
    };
    if (shortcut === "ctrl+s") {
      run(() => {
        // Sair do campo termina a edição dele; só então o modelo está completo.
        (document.activeElement as HTMLElement | null)?.blur();
        setTimeout(() => !isAsking() && saveNow.current());
      });
      return;
    }
    // Em um campo que não edita o tema, Ctrl+Z é do campo.
    if (event.target instanceof HTMLInputElement && event.target.type === "search") return;
    if (shortcut === "ctrl+z") return run(undo);
    if (shortcut === "ctrl+shift+z" || shortcut === "ctrl+y") return run(redo);
    if (isTyping(event)) return;
    if (shortcut === "escape") return setSelected([]);
    if (!selectedItems.length) return;
    if (shortcut === "f2" && canRename) return run(() => setDialog("rename"));
    if (shortcut === "delete" || shortcut === "backspace") return run(askToRemove);
    const direction = ARROWS[shortcut.replace("shift+", "")];
    if (direction) run(() => nudge(direction[0] * step, direction[1] * step));
  };
  const saveNow = useRef(() => {});
  saveNow.current = () => {
    if (model.folder && !saving) void handleSave();
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent) => shortcuts.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <div className="app-shell">
      <header className="topbar">
        <svg className="brand-mark" viewBox="0 0 24 24" role="img" aria-label="ESTh">
          <rect width="24" height="24" rx="7" />
          <path d="M6.5 7.5h11v7h-11zM9.5 17.5h5" />
        </svg>
        {model.folder ? (
          <div className="folder-status" role="status" title={model.folder}>
            <strong>{model.folder.split(/[\\/]/).pop()}</strong>
            <span className={`save-state${isSaved ? "" : " unsaved"}`}>{isSaved ? "Salvo" : "Não salvo"}</span>
          </div>
        ) : (
          <div className="theme-name">Tema sem pasta</div>
        )}

        <div className="toolbar-group">
          <button className="btn btn-icon" aria-label="Desfazer" title="Desfazer (Ctrl+Z)" onClick={undo} disabled={historyIndex === 0}>
            <Icon name="undo" />
          </button>
          <button
            className="btn btn-icon"
            aria-label="Refazer"
            title="Refazer (Ctrl+Shift+Z)"
            onClick={redo}
            disabled={historyIndex === history.length - 1}
          >
            <Icon name="redo" />
          </button>
        </div>

        <span className="toolbar-spacer" />

        <div className="toolbar-group">
          <Menu label="Arquivo">
            <button className="btn" onClick={handleNewTheme} title="Descarta o tema atual e recomeça do zero">
              Novo tema
            </button>
            <label className="file-btn">
              Importar theme.xml
              <input type="file" accept=".xml" onChange={(e) => pickFile(e, handleImport)} />
            </label>
            <button className="btn" onClick={handleExport}>
              Exportar theme.xml
            </button>
            {isFull && composed && (
              <button className="btn" onClick={() => setDialog("create")}>
                Criar variante ou arquivo
              </button>
            )}
            {/* O tema completo já lê estes arquivos da pasta. */}
            {!isFull && (
              <label className="file-btn">
                Importar capabilities.xml
                <input type="file" accept=".xml" onChange={(e) => pickFile(e, handleImportCapabilities)} />
              </label>
            )}
            {!isFull && colorSchemes.length > 0 && (
              <label className="file-btn">
                Importar variáveis de {selectedScheme}
                <input
                  type="file"
                  accept=".xml"
                  onChange={(e) => pickFile(e, (file) => handleImportVariables(file, selectedScheme))}
                />
              </label>
            )}
            {!model.folder && (
              <label className="file-btn">
                Importar pasta de assets
                <input
                  type="file"
                  // @ts-expect-error webkitdirectory não está no lib.dom.d.ts
                  webkitdirectory=""
                  onChange={(e) => e.target.files && handleImportAssets(e.target.files)}
                />
              </label>
            )}
          </Menu>
          <button className="btn" onClick={() => setChoosingFolder(true)}>
            <Icon name="folder" />
            Abrir pasta do tema
          </button>
          <button
            className="btn btn-primary"
            onClick={handleSave}
            disabled={!model.folder || saving}
            title={
              model.folder
                ? `Grava em ${[THEME_FILE, ...editedFiles(model)].join(", ")} e guarda a versão anterior em .esth-backup (Ctrl+S)`
                : "Abra o tema pela pasta para poder salvar nela"
            }
          >
            Salvar
          </button>
        </div>
      </header>

      <div className="app-body">
        <ElementList
          items={items}
          schema={schema}
          selected={selected}
          onSelect={handleSelect}
          onAdd={() => setDialog("add")}
          onRemove={askToRemove}
          canRemove={removable.length > 0}
        />
        <div className="app-main">
          <PreviewOptionsBar
            view={view}
            onViewChange={(next) => {
              setView(next);
              setSelected([]);
            }}
            hasFolder={!!model.folder}
            schemes={colorSchemes}
            scheme={selectedScheme}
            onSchemeChange={setSelectedScheme}
            full={isFull}
            onFullChange={(full) => {
              setFullTheme(full);
              setSelected([]);
            }}
            preview={composed?.preview}
            onChange={(name, value) => setOptions((prev) => ({ ...prev, [name]: value }))}
          />

          {isFull && previewError && (
            <p className="preview-error" role="alert">
              O preview não foi atualizado: {previewError}
            </p>
          )}

          <Viewport reference={scene.reference} grid={grid} onGridChange={setGrid}>
            {(scale) =>
              !schema ? (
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
                  onDeselect={() => setSelected([])}
                  onPlace={placeElements}
                  scale={scale}
                  grid={grid}
                />
              )
            }
          </Viewport>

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
          {dialog === "add" && schema && (
            <AddDialog
              schema={schema}
              view={view}
              taken={takenTypes}
              destinations={destinations}
              start={lastDestination}
              onAdd={addElement}
              onClose={() => setDialog(null)}
            />
          )}
          {dialog === "create" && isFull && composed && (
            <CreateDialog preview={composed.preview} onCreate={create} onClose={() => setDialog(null)} />
          )}
          {dialog === "rename" && selectedItem && (
            <RenameDialog name={selectedItem.edited.name} onRename={renameSelected} onClose={() => setDialog(null)} />
          )}
          {dialog === "move" && selectedItem && composed && (
            <MoveDialog
              name={selectedItem.edited.name}
              destinations={destinations}
              others={composed.preview.otherDestinations ?? []}
              onPrepare={prepareMove}
              onClose={() => setDialog(null)}
            />
          )}
          {linking !== null && isFull && (() => {
            const definition = selectedElementDef?.properties.find(({ name }) => name === linking);
            if (linking && (!selectedItem || !definition)) return null;
            return (
              <UseVariableDialog
                property={linking || undefined}
                element={selectedItem?.element.name}
                value={definition && textForVariable(selectedItem!, definition)}
                variables={definition ? currentVariables.filter(({ value }) => fits(value, definition)) : []}
                scopes={scopes}
                onUse={(name) => changeWithVariable("/variable/use", { name })}
                onCreate={(variable: NewVariable) => changeWithVariable("/variable/create", variable)}
                onClose={() => setLinking(null)}
              />
            );
          })()}
          {dialog === "remove" && composed && (
            <RemoveDialog
              items={removable}
              preview={composed.preview}
              view={view}
              onRemove={removeTargets}
              onClose={() => setDialog(null)}
            />
          )}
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
              onAdd={() => setLinking("")}
            />
          ) : (
            <Inspector
              key={selectedItem?.id}
              element={selectedItem?.edited ?? null}
              elementDef={selectedElementDef}
              multiSelectedCount={selectedItems.length}
              onRename={canRename ? () => setDialog("rename") : undefined}
              onMove={isFull ? () => setDialog("move") : undefined}
              groupActions={
                <div className="align-grid">
                  {ALIGNMENTS.map(({ mode, label, icon, title }) => (
                    <button key={mode} className="btn" title={title} onClick={() => alignSelected(mode)}>
                      <Icon name={icon} />
                      {label}
                    </button>
                  ))}
                </div>
              }
              lockReason={selectedItem && isFull ? (property) => lockReason(selectedItem, property) : undefined}
              origin={selectedItem && isFull ? (property) => originOf(selectedItem, property) : undefined}
              resolved={selectedItem?.element.properties}
              variable={(property) => {
                const [first] = selectedItem ? linkedTo(selectedItem, property) : [];
                return first && { name: first.name, changes: answers[first.name] ?? undefined };
              }}
              onForgetVariable={(name) => setAnswers(({ [name]: _forgotten, ...rest }) => rest)}
              onUseVariable={isFull ? setLinking : undefined}
              onChange={updateProperty}
            />
          )}
        </div>
      </div>
    </div>
  );
}
