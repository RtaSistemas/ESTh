import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Canvas, type CanvasHandle, type Placement } from "./components/Canvas";
import { Inspector } from "./components/Inspector";
import { WarningsPanel } from "./components/WarningsPanel";
import { FolderDialog } from "./components/FolderDialog";
import { ApiError, folderAnimationUrl, folderFontUrl, folderImageUrl, postJson, request, upload } from "./api";
import { clearAssetFiles, loadAllAssetFiles, saveAssetFile } from "./assetStorage";
import { align, around, covers, distribute, outline, type Move, type Side } from "./arrange";
import { boxTopLeftToPos, resolveElementBox, type PixelBox, type Unit } from "./geometry";
import { countTypes, groupOf } from "./group";
import { alsoRemoved, composedItems, copyDestinations, editTarget, fileItems, fileOf, isLater, lockReason, isMain, layerOf, markKey, originOf, ratioOf, stepOf, type Destination, type EditorMarks, type Item, type PreviewOptions, type Target } from "./items";
import { THEME_FILE, cloneModel, editedFiles, isEdited, namesIn, newKey, outgoing, revisionKey, unusedName, withFile } from "./model";
import { isNewVisit, loadPersistedProject, savePersistedProject, type Panel, type PersistedProject } from "./persistence";
import { forgetPictures, forgetTheme, keepPicture, loadRecent, nameOf, rememberTheme, whenOf } from "./recent";
import { useAssets } from "./render/assets";
import { elementSize, hasHardEdges, hasNoSize, isHidden, type Scene } from "./render/elements";
import { usePreview } from "./usePreview";
import { PreviewOptionsBar } from "./components/PreviewOptionsBar";
import { ContextMenu } from "./components/ContextMenu";
import { CreateDialog, type Creation } from "./components/CreateDialog";
import { ArrangePanel } from "./components/ArrangePanel";
import { AddDialog } from "./components/AddDialog";
import { Icon, TypeIcon } from "./components/Icon";
import { NewThemeDialog, type NewTheme } from "./components/NewThemeDialog";
import { MoveDialog } from "./components/MoveDialog";
import { RenameDialog } from "./components/RenameDialog";
import { RemoveDialog } from "./components/RemoveDialog";
import { ElementList } from "./components/ElementList";
import { ImagesDialog } from "./components/ImagesDialog";
import { Menu } from "./components/Menu";
import { ShortcutsDialog } from "./components/ShortcutsDialog";
import { StartScreen } from "./components/StartScreen";
import { Viewport } from "./components/Viewport";
import { MAIN_KEY, isAsking, isTyping, shortcutOf } from "./keys";
import { PathDialog } from "./components/PathDialog";
import { UseVariableDialog } from "./components/UseVariableDialog";
import type { NewVariable, Scope } from "./components/NewVariableForm";
import { VariableDialog } from "./components/VariableDialog";
import { TransitionsDialog, type TransitionsChange } from "./components/TransitionsDialog";
import { VariablesPanel } from "./components/VariablesPanel";
import { countUses, fits, isColor, linkedVariables, locationOf, opacityOf, textForVariable, toText, variablesOf, type Variable } from "./variables";
import type { ColorSchemeInfo, Schema, ThemeElement, ThemeModel, ViewName } from "./schema/types";

// The model while no theme is open: the page shows the start screen.
const NO_THEME: ThemeModel = { views: { system: [], gamelist: [] }, warnings: [], variables: {} };

/** The work of the last visit. A theme that is all in its folder does not open again by itself: the start screen has it. */
function lastProject(): PersistedProject | null {
  const project = loadPersistedProject();
  if (!project?.saved || !project.model.folder || !isNewVisit()) return project;
  return { ...project, model: NO_THEME, saved: false, colorSchemes: [], selectedScheme: "", variablesByScheme: {} };
}

interface Change {
  id: string;
  property: string;
  value: unknown;
  /** Writes the value in the place of this other property. */
  at?: string;
}

/** Changes in the same field with a pause shorter than this are one Undo step. */
const BURST_MS = 1500;

/** The distance of a copy from the original, in ES-DE pixels: over it, the copy would not show. */
const COPY_STEP = 20;

/** The elements that Ctrl+C keeps: only where they are. Ctrl+V reads them again from the theme. */
interface Copied {
  view: ViewName;
  elements: Array<{ type: string; name: string; destinations: Destination[]; ratio?: string }>;
  /** How many times they were pasted. */
  times: number;
}

const ARROWS: Record<string, [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
};

/** Variable name -> the variable that the edits change, or null to change only the value. */
type Answers = Record<string, string | null>;

export default function App() {
  const [schema, setSchema] = useState<Schema | null>(null);
  // The backend did not answer the first request.
  const [isWaiting, setIsWaiting] = useState(false);

  // Read only once (lazy initializer); the useState calls below start from it.
  const [persisted] = useState(lastProject);

  // Undo/redo history: a stack of model snapshots and a pointer. Each real
  // change (move, edit a property, add, remove, import) pushes a new snapshot
  // and discards the "future" if the user edits after an undo.
  // The undo history is not stored, only the current snapshot.
  const [{ steps: history, index: historyIndex }, setHistory] = useState({
    steps: [persisted?.model ?? NO_THEME],
    index: 0,
  });
  const model = history[historyIndex];
  const isStart = model === NO_THEME;

  /** Another theme, as a new step after the one that is on the screen when it arrives. Undo does not go to the start screen. */
  function replaceModel(next: ThemeModel) {
    setHistory(({ steps, index }) => {
      const past = steps.slice(0, index + 1).filter((step) => step !== NO_THEME);
      return { steps: [...past, next], index: past.length };
    });
  }

  function undo() {
    setHistory(({ steps, index }) => ({ steps, index: Math.max(0, index - 1) }));
  }

  function redo() {
    setHistory(({ steps, index }) => ({ steps, index: Math.min(steps.length - 1, index + 1) }));
  }

  const [view, setView] = useState<ViewName>(persisted?.view ?? "gamelist");
  // Selected elements (shift-click adds/removes), by the `id` of the item.
  const [selected, setSelected] = useState<string[]>([]);
  const [fullTheme, setFullTheme] = useState(persisted?.fullTheme ?? true);
  const [options, setOptions] = useState<Partial<PreviewOptions>>(persisted?.options ?? {});
  const [grid, setGrid] = useState<number | null>(null);
  const [guides, setGuides] = useState(true);
  const [marks, setMarks] = useState<EditorMarks>(persisted?.marks ?? {});
  const [closed, setClosed] = useState<Panel[]>(persisted?.closed ?? []);
  const [unit, setUnit] = useState<Unit>(persisted?.unit ?? "px");
  // The menu of a right-click: what is under the mouse, from front to back; empty for the menu of the list.
  const [menu, setMenu] = useState<{ ids: string[]; at: { x: number; y: number } } | null>(null);
  // Goes to the canvas without a new drawing of the page.
  const hover = useRef<(id: string | null) => void>(() => {});

  const [colorSchemes, setColorSchemes] = useState<ColorSchemeInfo[]>(persisted?.colorSchemes ?? []);
  const [selectedScheme, setSelectedScheme] = useState<string>(persisted?.selectedScheme ?? "");
  // scheme name -> (variable name -> resolved value)
  const [variablesByScheme, setVariablesByScheme] = useState<Record<string, Record<string, string>>>(
    persisted?.variablesByScheme ?? {}
  );
  // asset path as referenced in the XML -> local objectURL. The objectURL does
  // not survive a reload, but the file behind it is stored
  // in IndexedDB (assetStorage.ts) and loaded again in the useEffect below.
  const [assetMap, setAssetMap] = useState<Record<string, string>>({});

  const [revisions, setRevisions] = useState<Record<string, string>>(persisted?.revisions ?? {});
  // So that the next edits do not ask again. Keeps only "in all places".
  const [answers, setAnswers] = useState<Answers>({});
  const [question, setQuestion] = useState<{ changes: Change[]; change: Change; answers: Answers } | null>(null);
  // What a tool did not change, or where it wrote; the next edit clears it.
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState<Copied | null>(null);
  const isCopying = useRef(false);
  const shownModel = useRef(model);
  shownModel.current = model;
  const [tab, setTab] = useState<"element" | "variables">("element");
  const [dialog, setDialog] = useState<"add" | "remove" | "rename" | "move" | "create" | "images" | "transitions" | "shortcuts" | null>(null);
  // Counts the times that the editor added images to the folder.
  const [imagesVersion, setImagesVersion] = useState(0);
  // The property that will use a variable; empty to only create one.
  const [linking, setLinking] = useState<string | null>(null);
  // The property for which the user chooses a file.
  const [choosingPath, setChoosingPath] = useState<string | null>(null);
  const [lastDestination, setLastDestination] = useState<Destination | null>(null);
  const [choosingFolder, setChoosingFolder] = useState(false);
  const [namingTheme, setNamingTheme] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recent, setRecent] = useState(loadRecent);
  useEffect(() => {
    if (model.folder) setRecent(rememberTheme(model.folder));
  }, [model.folder]);
  // The model that is the same as the disk: any edit creates another object.
  const [savedModel, setSavedModel] = useState<ThemeModel | null>(persisted?.saved ? persisted.model : null);
  const isSaved = savedModel === model;
  // The last change, if the next one can still be part of it.
  const latest = useRef(model);
  const burst = useRef<{ key: string; model: ThemeModel; time: number } | null>(null);

  // A theme opened from a folder reads its images there; the others use the imported ones.
  function resolveAsset(path: string): string | undefined {
    if (!model.folder) return assetMap[path];
    return path && !path.includes("${") ? folderImageUrl(model.folder, path, imagesVersion) : undefined;
  }

  function resolveFont(path: string): string | undefined {
    return model.folder && path && !path.includes("${") ? folderFontUrl(model.folder, path) : undefined;
  }

  function resolveAnimation(path: string): string | undefined {
    if (!model.folder) return assetMap[path];
    return path && !path.includes("${") ? folderAnimationUrl(model.folder, path) : undefined;
  }

  const { isBroken, ...assets } = useAssets(model.folder ?? "", resolveAsset, resolveFont, resolveAnimation);
  // The time at which the animations started.
  const [playingSince, setPlayingSince] = useState<number | null>(null);
  const isFull = fullTheme && !!model.folder;
  const { current: composed, error: previewError } = usePreview(model, options, revisions, isFull, imagesVersion);

  // False when the browser has no space for the project.
  const [isKept, setIsKept] = useState(true);

  // Restores the assets stored in an earlier session, once, on mount.
  useEffect(() => {
    // Nothing uses the files of an import that is not open any more.
    if (isStart) {
      void clearAssetFiles();
      return;
    }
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

  // Autosave: any change in the project goes to localStorage (short debounce, so
  // that it does not write on each key when you type a number in the Inspector).
  useEffect(() => {
    // The start screen must not replace the work that another tab of the browser keeps.
    if (isStart) return;
    const save = () => {
      const project = { model, view, selectedScheme, colorSchemes, variablesByScheme, revisions, fullTheme, options, marks, closed, unit, saved: isSaved };
      let isDone = savePersistedProject(project);
      if (!isDone) {
        setRecent(forgetPictures());
        isDone = savePersistedProject(project);
      }
      setIsKept(isDone);
    };
    const timeout = setTimeout(save, 400);
    // A reload or a closed page before the pause does not lose the last edit.
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("pagehide", save);
    };
  }, [model, view, selectedScheme, colorSchemes, variablesByScheme, revisions, fullTheme, options, marks, closed, unit, isSaved]);

  const canvas = useRef<CanvasHandle>(null);
  // The picture for the list of recent themes: after a pause.
  useEffect(() => {
    const folder = model.folder;
    if (!folder || !isFull || composed?.base.folder !== folder) return;
    const timeout = setTimeout(() => canvas.current?.withoutMarks((drawn) => keepPicture(folder, drawn)), 1000);
    return () => clearTimeout(timeout);
  });

  useEffect(() => {
    let retry: ReturnType<typeof setTimeout>;
    // The backend can start after the page.
    const load = () =>
      request("/schema")
        .then((r) => r.json())
        .then(setSchema)
        .catch(() => {
          setIsWaiting(true);
          retry = setTimeout(load, 1000);
        });
    void load();
    return () => clearTimeout(retry);
  }, []);

  const elements = model.views[view];
  // Global variables of the theme merged with those of the chosen color scheme,
  // which have precedence. Only for the file mode: with the full theme, the
  // backend has already resolved everything.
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
    time: () => (playingSince === null ? null : performance.now() - playingSince),
    ...assets,
  };

  const hasAnimations = items.some(
    ({ element }) => element.type === "animation" && !isHidden(element) && scene.animation(toText(element.properties.path))
  );

  // ES-DE 3.5.0 keeps the first Lottie file that it loads, and shows it for all the others.
  const lottieFiles = new Set(
    (isFull && composed ? Object.values(composed.preview.views).flat() : items.map(({ element }) => element))
      .filter(({ type }) => type === "animation")
      .map(({ properties }) => toText(properties.path))
      .filter((path) => path.endsWith(".json"))
  );

  // An element can have left the theme after it was selected.
  const selectedItems = items.filter(({ id }) => selected.includes(id));
  const selectedItem = selectedItems.length === 1 ? selectedItems[0] : null;
  const selectedElementDef = selectedItem && schema ? schema.elements[selectedItem.element.type] : null;

  const group = selectedItems.length > 1 && schema ? groupOf(selectedItems, schema) : null;
  const panelDef = selectedElementDef ?? group?.elementDef ?? null;

  const layer = selectedItem && schema ? layerOf(selectedItem, items, schema) : undefined;

  function moveLayer(to: "front" | "up" | "down" | "back") {
    if (!selectedItem || !schema || !layer) return;
    const value = to === "front" || to === "back" ? layer[to] : stepOf(selectedItem, items, schema, to === "up");
    if (value !== null) edit([{ id: selectedItem.id, property: "zIndex", value }]);
  }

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

  /** The changes, each one in the place where the value is; asks first, if it is a variable. */
  function edit(changes: Change[], key?: string, answered: Answers = {}) {
    const found: Array<{ target: Target; property: string; value: unknown }> = [];
    const locked = new Map<string, string>();
    /** The target and the property -> the elements and the value. */
    const written = new Map<string, { names: string[]; value: string }>();
    const shared = new Set<string>();
    for (const change of changes) {
      const { id, property, value } = change;
      const item = items.find((candidate) => candidate.id === id);
      const target = item && editTarget(item, change.at ?? property);
      if (!item) continue;
      if (!target) {
        locked.set(item.element.name, lockReason(item, property) ?? "");
        continue;
      }
      const add = (to: Target, value: unknown) => {
        found.push({ target: to, property, value });
        const place = JSON.stringify([to, "variable" in to ? "" : property]);
        const before = written.get(place);
        const names = [...new Set([...(before?.names ?? []), item.element.name])];
        if (before && before.value !== toText(value)) shared.add(names.join(" and "));
        written.set(place, { names, value: toText(value) });
      };
      // No value: the property leaves the element, and its variable does not change.
      const chain = value === null ? [] : linkedTo(item, property);
      if (!chain.length) {
        add(target, value);
        continue;
      }
      // A resize also sends the position, which may be the same; and the color
      // chooser repeats the old color when the question appears.
      if (toText(value).toLowerCase() === toText(item.element.properties[property]).toLowerCase()) continue;
      const answer = { ...answers, ...answered }[chain[0].name];
      const variable = chain.find(({ name, place }) => name === answer && place !== null);
      // An old choice can be of a variable that no longer decides the value.
      if (answer === undefined || (answer !== null && !variable)) {
        setQuestion({ changes, change, answers: answered });
        return;
      }
      if (variable) add({ file: variable.file, variable: variable.place! }, toText(value));
      else add(target, value);
    }
    apply(found, key);
    setNotice(
      [
        ...[...locked].map(([name, reason]) => `${name} did not change. ${reason}`),
        ...[...shared].map((names) => `One text in the theme gives the value of ${names}: only the last value stays.`),
      ].join(" ")
    );
  }

  function answerQuestion(name: string | null) {
    const { changes, change, answers: before } = question!;
    const [{ name: asked }] = linkedTo(items.find(({ id }) => id === change.id)!, change.property);
    setQuestion(null);
    if (name !== null) setAnswers((prev) => ({ ...prev, [asked]: name }));
    edit(changes, undefined, { ...before, [asked]: name });
  }

  /** The variables that the changes of the question use, and that have no answer yet. */
  function askedVariables(): Variable[][] {
    const known = { ...answers, ...question!.answers };
    const chains = question!.changes.flatMap(({ id, property, value }) => {
      const item = items.find((candidate) => candidate.id === id);
      const isSame = toText(value).toLowerCase() === toText(item?.element.properties[property]).toLowerCase();
      return item && value !== null && !isSame && editTarget(item, property) ? [linkedTo(item, property)] : [];
    });
    return [...new Map(chains.filter(([first]) => first && !(first.name in known)).map((chain) => [chain[0].name, chain])).values()];
  }

  /** One answer for all of them: each nearest variable, or only the values. */
  function answerAll(changesVariables: boolean) {
    const { changes, answers: before } = question!;
    const given: Answers = Object.fromEntries(
      askedVariables().map((chain) => [chain[0].name, changesVariables ? chain.find(({ place }) => place !== null)?.name ?? null : null])
    );
    setQuestion(null);
    if (changesVariables) setAnswers((prev) => ({ ...prev, ...given }));
    edit(changes, undefined, { ...before, ...given });
  }

  function changeVariable(index: number, text: string) {
    const { file, place } = definitions[index];
    if (place !== null) apply([{ target: { file, variable: place }, property: "", value: text }], `variable ${index}`);
  }

  /**
   * One Undo step with all the changes. Consecutive changes with the same *key*,
   * such as the keys of a number, are one step.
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

  /** Another Undo step, with changes in *changed*; with *joins*, it replaces the last one. */
  function commit(
    changed: string[],
    change: (next: ThemeModel) => void,
    joins = false,
    sources: Record<string, string> = composed?.preview.files ?? {}
  ) {
    // The original text of each file goes into all history steps. If the current
    // one already has edits in the file, the earlier ones have it, perhaps with another text.
    const files = new Set(changed.filter((name) => !(model.files?.[name] && isEdited(model.files[name]))));
    const prepare = (step: ThemeModel) =>
      [...files].reduce((prepared, name) => {
        const saved = revisionKey(model.folder!, name) in revisions;
        return withFile(prepared, model.folder!, name, sources[name] ?? "", saved);
      }, step);
    const past = history.slice(0, historyIndex + 1).map(prepare);
    setNotice("");
    const next = cloneModel(past[historyIndex]);
    change(next);
    if (joins) past.pop();
    setHistory({ steps: [...past, next], index: past.length });
    latest.current = next;
    // `prepare` replaces the history objects, and "saved" is one of them.
    setSavedModel((saved) => past[history.indexOf(saved!)] ?? saved);
  }

  /**
   * Another point of the element at `pos`, and the element stays in its place. The value goes
   * where `pos` is, if that place is read later: thus the other screen formats do not change.
   * More elements can have the same definition: `pos` changes in all of them.
   */
  function originChanges(item: Item, value: [number, number]): Change[] {
    const at = isLater(item, "pos", "origin") ? "pos" : undefined;
    const placeOf = (each: Item) => JSON.stringify(editTarget(each, at ?? "origin"));
    const change: Change = { id: item.id, property: "origin", value, at };
    if (!editTarget(item, at ?? "origin")) return [change];
    return items
      .filter((each) => placeOf(each) === placeOf(item))
      .reduce<Change[]>((changes, { id, element }) => {
        const { pos, origin } = element.properties as Record<string, [number, number] | undefined>;
        // In the full theme, an element without `pos` is at 0 0.
        if (!pos && scene.placeholders) return changes;
        const [width, height] = elementSize(element, scene);
        const size: [number, number] = [width / scene.reference[0], height / scene.reference[1]];
        const box = resolveElementBox(pos ?? [0, 0], size, origin ?? [0, 0], scene.reference);
        return [...changes, { id, property: "pos", value: boxTopLeftToPos(box, size, value, scene.reference) }];
      }, [change]);
  }

  /** A change in the panel, in each selected element that it is new for. */
  function updateProperty(property: string, value: unknown) {
    const definition = panelDef?.properties.find(({ name }) => name === property);
    // An option of a list is a complete choice; a text or number is typed little by little.
    const isChoice = definition?.type === "BOOLEAN" || !!definition?.validValues;
    const changes = selectedItems.flatMap((item) => {
      if (value === null) return item.edited.properties[property] == null ? [] : [{ id: item.id, property, value }];
      // An axis without a value is one that the user did not change.
      const own = item.element.properties[property] as [number, number] | undefined;
      const full = Array.isArray(value) ? value.map((part, axis) => part ?? own?.[axis] ?? 0) : value;
      if (group && item.edited.properties[property] != null && toText(full) === toText(item.edited.properties[property])) return [];
      // Without the value, another definition of the theme can give the origin: nothing is known here.
      return property === "origin" ? originChanges(item, full as [number, number]) : [{ id: item.id, property, value: full }];
    });
    // Elements with one definition each bring the other: one change for each value.
    const single = [...new Map(changes.map((change) => [`${change.id} ${change.property}`, change])).values()];
    edit(single, isChoice ? undefined : `${selected.join()} ${property}`);
  }

  function placeElements(placements: Placement[]) {
    edit(
      placements.flatMap(({ id, pos, size }) => [
        ...(size ? [{ id, property: size.property, value: size.value }] : []),
        { id, property: "pos", value: pos },
      ])
    );
  }

  /** Moves the selection, in ES-DE pixels. */
  function nudge(x: number, y: number) {
    edit(
      selectedItems.map(({ id, element }) => {
        const [left, top] = (element.properties.pos as [number, number]) ?? [0, 0];
        return { id, property: "pos", value: [left + x / scene.reference[0], top + y / scene.reference[1]] };
      }),
      `nudge ${selected.join()}`
    );
  }

  const boxOf = ({ element }: Item): PixelBox => {
    const { pos, origin, rotation, rotationOrigin } = element.properties as Record<string, [number, number] | undefined>;
    const [width, height] = elementSize(element, scene);
    const size: [number, number] = [width / scene.reference[0], height / scene.reference[1]];
    const box = resolveElementBox(pos ?? [0, 0], size, origin ?? [0, 0], scene.reference);
    return outline(box, Number(rotation ?? 0), rotationOrigin);
  };

  // Only in the editor. What fills the screen is locked until the user unlocks it, but not a list
  // of the systems or of the games: it is what the theme shows.
  const locked = new Set<string>();
  const concealed = new Set<string>();
  for (const item of items) {
    const mark = marks[markKey(model.folder, view, item.element)];
    const isPlaced = !!item.element.properties.pos || !scene.placeholders;
    const isList = schema?.elements[item.element.type]?.instancesPerView === "single";
    if (mark?.locked ?? (isPlaced && !isList && covers(boxOf(item), scene.reference))) locked.add(item.id);
    if (mark?.hidden) concealed.add(item.id);
  }
  // The canvas and its marks depend on what is in the sets, not on the objects.
  const lockedIds = useMemo(() => locked, [[...locked].join("\n")]); // eslint-disable-line react-hooks/exhaustive-deps
  const concealedIds = useMemo(() => concealed, [[...concealed].join("\n")]); // eslint-disable-line react-hooks/exhaustive-deps

  function mark(ids: string[], change: EditorMarks[string]) {
    const chosen = items.filter(({ id }) => ids.includes(id));
    setMarks((prev) => ({
      ...prev,
      ...Object.fromEntries(
        chosen.map(({ element }) => {
          const key = markKey(model.folder, view, element);
          return [key, { ...prev[key], ...change }];
        })
      ),
    }));
  }

  const areLocked = selectedItems.length > 0 && selectedItems.every(({ id }) => locked.has(id));
  const areConcealed = selectedItems.length > 0 && selectedItems.every(({ id }) => concealed.has(id));

  function selectArea(ids: string[], additive: boolean) {
    if (ids.length) setTab("element");
    setSelected((prev) => (additive ? [...new Set([...prev, ...ids])] : ids));
  }

  /** The menu acts on the selection: if it is not under the mouse, the element in front is selected. */
  function openMenu(ids: string[], at: { x: number; y: number }, isList = false) {
    if (!ids.some((id) => selected.includes(id))) {
      const front = isList ? ids[0] : ids.find((id) => !locked.has(id));
      selectArea(front ? [front] : [], false);
    }
    setMenu({ ids: isList ? [] : ids, at });
  }

  function togglePanels(panels: Panel[]) {
    setClosed((prev) => {
      const others = prev.filter((panel) => !panels.includes(panel));
      return panels.every((panel) => prev.includes(panel)) ? others : [...others, ...panels];
    });
  }

  /** Moves the selected elements, each one by its own distance in ES-DE pixels. */
  function arrange(movesOf: (boxes: PixelBox[]) => Move[]) {
    const moves = movesOf(selectedItems.map(boxOf));
    edit(
      selectedItems.flatMap(({ id, element }, index) => {
        const move = moves[index];
        // A value that is already correct stays as the author wrote it.
        if (move.every((distance) => Math.abs(distance) < 0.01)) return [];
        const pos = (element.properties.pos as [number, number]) ?? [0, 0];
        return [{ id, property: "pos", value: pos.map((part, axis) => part + move[axis] / scene.reference[axis]) }];
      })
    );
  }

  const alignSelected = (side: Side, toScreen: boolean) =>
    arrange((boxes) =>
      align(boxes, side, toScreen ? { x: 0, y: 0, width: scene.reference[0], height: scene.reference[1] } : around(boxes))
    );

  const ratios =
    (composed?.preview.options.aspectRatios.length ?? 0) > 1
      ? [...new Set(selectedItems.flatMap((item) => (isFull ? ratioOf(item, "pos") ?? [] : [])))].join(", ")
      : "";

  const copyOf = (chosen: Item[], times: number): Copied => ({
    view,
    elements: chosen.map((item) => ({
      type: item.element.type,
      name: isFull ? item.element.name : item.id,
      destinations: copyDestinations(item, destinations),
      ratio: isFull ? ratioOf(item, "pos") : undefined,
    })),
    times,
  });

  const duplicate = () => void paste(copyOf(selectedItems, 1));
  const copy = () => setCopied(copyOf(selectedItems, 1));
  function pasteCopied() {
    if (!copied) return;
    setCopied({ ...copied, times: copied.times + 1 });
    void paste(copied);
  }

  /** Puts a copy of each element in the current view, in one Undo step. */
  async function paste(copied: Copied) {
    if (isCopying.current) return;
    isCopying.current = true;
    const start = model;
    const failed: string[] = [];
    const added: string[] = [];
    const places = new Set<string>();
    const shapes = new Set<string>();
    const distance = copied.view === view ? COPY_STEP * copied.times : 0;
    const shifted = (properties: Record<string, unknown>) => {
      const pos = properties.pos ?? [0, 0];
      // A variable stays a variable: the copy is then over the original.
      if (distance && Array.isArray(pos)) {
        properties.pos = pos.map((part: number, axis) => part + distance / scene.reference[axis]);
      }
    };
    let next = cloneModel(isFull ? outgoing(model, revisions) : model);
    try {
      for (const { type, name, destinations: possible, ratio } of copied.elements) {
        if (!isFull) {
          const original = model.views[copied.view][Number(name)];
          if (!original || schema?.elements[type]?.instancesPerView === "single" || !schema?.elements[type]?.views.includes(view)) {
            failed.push(`The ${view} view cannot have another ${type}.`);
            continue;
          }
          const copy = {
            type,
            name: unusedName(type, [...next.views.system, ...next.views.gamelist], namesIn([model.source ?? ""])),
            properties: structuredClone(original.properties),
          };
          shifted(copy.properties);
          added.push(String(next.views[view].push(copy) - 1));
          continue;
        }
        const copyTo = async ({ file, container }: Destination): Promise<{ model: ThemeModel; name: string }> => {
          const body = { model: next, options, view: copied.view, type, name, file, container, copyIt: true, toView: view };
          return (await postJson("/element/move", body)).json();
        };
        try {
          let destination = possible[0];
          const result = await copyTo(destination).catch(async (cause) => {
            for (const other of possible.slice(1)) {
              const copied = await copyTo(other).catch(() => null);
              if (copied) return (destination = other), copied;
            }
            throw cause;
          });
          const { file } = destination;
          next = result.model;
          const isIt = (each: ThemeElement) => each.type === type && each.name === result.name;
          const copy = [...next.views[view], ...Object.values(next.files?.[file]?.added ?? {})].find(isIt);
          if (copy) shifted(copy.properties);
          added.push(`${type} ${result.name}`);
          if (destination.block || file !== THEME_FILE) places.add(locationOf(destination));
          if (ratio && destination === possible[0]) shapes.add(ratio);
        } catch (cause) {
          failed.push(`${name} was not copied: ${cause instanceof Error ? cause.message : cause}.`);
        }
      }
    } finally {
      isCopying.current = false;
    }
    if (shownModel.current !== start) return setNotice("The theme changed during the copy. Try again.");
    if (added.length) {
      commitModel(next);
      setTab("element");
      setSelected(added);
    }
    // A block can have the names of ten variants.
    const names = [...places].map((name) => (name.length > 70 ? `${name.slice(0, 70)}…` : name)).join(", ");
    const where = names ? [`${added.length > 1 ? "The copies are" : "The copy is"} in ${names}.`] : [];
    if (shapes.size) where.push(`Only the ${[...shapes].join(", ")} screen shows ${added.length > 1 ? "them" : "it"}.`);
    setNotice([...failed, ...where].join(" "));
  }

  const destinations = (isFull && composed?.preview.destinations) || [];
  // The primary types (carousel, grid, textlist) can exist only once in each view.
  const takenTypes = items.flatMap(({ element: { type } }) =>
    schema?.elements[type]?.instancesPerView === "single" ? [type] : []
  );

  /**
   * ES-DE writes in black on its black screen. A new element gets the color of another one on
   * the screen; its variable too, if it is in the same block and thus has a value there.
   */
  function colorForNew(type: string, standard: unknown, destination: Destination | null): string | null {
    if (standard !== "000000FF") return null;
    const { file, block } = destination ?? { file: THEME_FILE, block: "" };
    const colorIn = ({ element }: Item) => String(element.properties.color ?? "");
    const others = items.filter(
      (item) =>
        !isHidden(item.element) &&
        item.edited.properties.color &&
        // In the file mode, the default is also in the model.
        (isFull || colorIn(item) !== standard) &&
        schema!.elements[item.element.type]?.properties.some((each) => each.name === "color" && each.default === standard) &&
        isColor(colorIn(item)) && opacityOf(colorIn(item)) > 0
    );
    const other = others.find(({ element }) => element.type === type) ?? others[0];
    if (!other) return "FFFFFFFF";
    const source = other.sources.color;
    const isNear = !isFull || (source?.file === file && (source.block ?? "") === block);
    return isNear ? String(other.edited.properties.color) : colorIn(other);
  }

  function addElement(type: string, destination: Destination | null) {
    setDialog(null);
    setLastDestination(destination);
    // Also does not repeat a name of another file or variant: ES-DE would join the two.
    const added = Object.values(model.files ?? {}).flatMap((file) => Object.values(file.added ?? {}));
    const taken = namesIn([model.source ?? "", ...Object.values(composed?.preview.files ?? {})]);
    const name = unusedName(type, [...elements, ...added, ...items.map(({ element }) => element)], taken);
    // Only what has no default in ES-DE: without a position, the element would not appear.
    const properties: Record<string, unknown> = {};
    const defaults = Object.fromEntries(schema!.elements[type].properties.map((each) => [each.name, each.default]));
    if (defaults.pos === null) {
      properties.pos = [0.35, 0.4];
      if (defaults.size === null) properties.size = [0.3, 0.2];
    }
    Object.assign(properties, schema!.elements[type].newValues);
    const color = colorForNew(type, defaults.color, destination);
    if (color) properties.color = color;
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

  /** A change that the backend made in the model, perhaps in files that are not on the screen. */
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
      const response = await postJson("/element/rename", { model: outgoing(model, revisions), view, type, name, newName });
      commitModel((await response.json()).model);
      const known = marks[markKey(model.folder, view, { type, name })];
      if (known) setMarks((prev) => ({ ...prev, [markKey(model.folder, view, { type, name: newName })]: known }));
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
      // Shows what was just created.
      if (creation.kind !== "file") setOptions((prev) => ({ ...prev, [creation.kind]: creation.name }));
      return null;
    } catch (cause) {
      return cause instanceof Error ? cause.message : String(cause);
    }
  }

  async function changeTransitions(change: TransitionsChange): Promise<string | null> {
    try {
      const response = await postJson("/theme/transitions", { model: outgoing(model, revisions), options, ...change });
      const result: { model: ThemeModel; originals: Record<string, string> } = await response.json();
      commitModel(result.model, result.originals);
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

  /** Asks the backend for the model with the variable and puts it in the history; returns the cause if it fails. */
  async function changeWithVariable(path: string, body: object): Promise<string | null> {
    const target = linking && selectedItem ? editTarget(selectedItem, linking) : null;
    if (linking && !target) return "The preview is being updated. Try again.";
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

  // In the file mode, `name="a, b"` is one item with two names.
  const canRename = !!selectedItem && !/[,\s]/.test(selectedItem.edited.name);
  const removable = selectedItems.filter(({ homes }) => homes.length > 0);

  function askToRemove() {
    if (!removable.length) return;
    // An element that is only in the main part leaves without a question.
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

  // Shows the cause to the user; nothing changes in the project when something fails.
  async function attempt(action: string, work: () => Promise<void>) {
    try {
      await work();
    } catch (err) {
      alert(`${action}\n\n${err instanceof Error ? err.message : err}`);
    }
  }

  function handleExport() {
    return attempt("The theme was not exported.", async () => {
      const res = await postJson("/theme/serialize", model);
      // The exact bytes: reading as text would lose the BOM and the encoding.
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "theme.xml";
      a.click();
      URL.revokeObjectURL(url);
      const others = editedFiles(model);
      if (others.length) {
        alert(`theme.xml was exported, but there are also changes in ${others.join(", ")}. Use Save to write all of them.`);
      }
    });
  }

  function handleOpenFolder(path: string) {
    setChoosingFolder(false);
    return attempt("The theme was not opened.", async () => {
      showOpened(await (await postJson("/folder/open", { path })).json());
    });
  }

  async function createTheme(theme: NewTheme): Promise<string | null> {
    try {
      showOpened(await (await postJson("/folder/new", theme)).json());
      setFullTheme(true);
      setNamingTheme(false);
      return null;
    } catch (cause) {
      return cause instanceof Error ? cause.message : String(cause);
    }
  }

  function showOpened(opened: { model: ThemeModel; revision: string; colorSchemes: ColorSchemeInfo[] }) {
    // One click opens a recent theme: the changes in the other one are still one step back.
    setNotice(model.folder && !isSaved ? `${nameOf(model.folder)} has changes that are not saved. Undo goes back to it.` : "");
    replaceModel(opened.model);
    setAnswers({});
    setSavedModel(opened.model);
    const folder = opened.model.folder!;
    setRevisions((prev) => ({
      // The includes are read again too.
      ...Object.fromEntries(Object.entries(prev).filter(([key]) => !key.startsWith(`${folder}/`))),
      [folder]: opened.revision,
    }));
    setSelected([]);
    setColorSchemes(opened.colorSchemes);
    setSelectedScheme(opened.colorSchemes[0]?.name ?? "");
    setVariablesByScheme({});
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
    // The next edit starts another step: what is on the disk stays in the history.
    burst.current = null;
    await attempt("The theme was not saved.", async () => {
      const res = await save(false).catch((err) => {
        if (!(err instanceof ApiError) || err.status !== 409) throw err;
        const replace = window.confirm(
          `${err.message}.\n\nSave anyway? The version on the disk goes to the backup.`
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
    return attempt("capabilities.xml was not imported.", async () => {
      const res = await upload("/capabilities/parse", file);
      const data: { colorSchemes: ColorSchemeInfo[] } = await res.json();
      setColorSchemes(data.colorSchemes);
      if (data.colorSchemes.length > 0 && !selectedScheme) {
        setSelectedScheme(data.colorSchemes[0].name);
      }
    });
  }

  function handleImportVariables(file: File, schemeName: string) {
    return attempt("The variables were not imported.", async () => {
      const res = await upload(`/variables/parse?scheme_name=${encodeURIComponent(schemeName)}`, file);
      const data: { schemeName: string; variables: Record<string, string> } = await res.json();
      setVariablesByScheme((prev) => ({ ...prev, [data.schemeName]: data.variables }));
    });
  }

  function handleImportAssets(files: FileList) {
    const nextMap: Record<string, string> = { ...assetMap };
    for (const file of Array.from(files)) {
      // webkitRelativePath keeps the structure of the chosen folder, example:
      // "mytheme/core/frame.png"; it is normalized to match the paths of the
      // type "./core/frame.png" used in the XML.
      const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const withoutRoot = relative.split("/").slice(1).join("/");
      const key = `./${withoutRoot}`;
      nextMap[key] = URL.createObjectURL(file);
      // Fire-and-forget: stores the file in IndexedDB so that it survives a
      // reload; it does not block the UI, and an error does not stop the import.
      saveAssetFile(key, file);
    }
    setAssetMap(nextMap);
  }

  function handleImport(file: File) {
    return attempt("The theme was not imported.", async () => {
      const parsed: ThemeModel = await (await upload("/theme/parse", file)).json();
      replaceModel(parsed);
      setSelected([]);
    });
  }

  // Clears the field after the read: without this, choosing the same file again
  // (after a correction, for example) does not fire onChange.
  function pickFile(e: ChangeEvent<HTMLInputElement>, use: (file: File) => void) {
    const file = e.target.files?.[0];
    if (file) use(file);
    e.target.value = "";
  }

  const shortcuts = useRef((_: KeyboardEvent) => {});
  shortcuts.current = (event) => {
    if (isAsking()) return;
    const shortcut = shortcutOf(event);
    if (shortcut === "?" && !isTyping(event)) {
      event.preventDefault();
      return setDialog("shortcuts");
    }
    if (isStart) return;
    const step = shortcut.startsWith("shift+") ? 10 : 1;
    const run = (action: () => void) => {
      event.preventDefault();
      action();
    };
    if (shortcut === "ctrl+s") {
      run(() => {
        // Leaving the field ends its edit; only then is the model complete.
        (document.activeElement as HTMLElement | null)?.blur();
        setTimeout(() => !isAsking() && saveNow.current());
      });
      return;
    }
    // In a field that does not edit the theme, Ctrl+Z belongs to the field.
    if (event.target instanceof HTMLInputElement && event.target.type === "search") return;
    if (shortcut === "ctrl+z") return run(undo);
    if (shortcut === "ctrl+shift+z" || shortcut === "ctrl+y") return run(redo);
    if (isTyping(event)) return;
    if (shortcut === "escape") return setSelected([]);
    if (shortcut === "ctrl+\\") return run(() => togglePanels(["left", "right"]));
    if (shortcut === "ctrl+a") {
      return run(() =>
        selectArea(
          items.flatMap(({ id, element }) => (locked.has(id) || concealed.has(id) || (isFull && isHidden(element)) ? [] : [id])),
          false
        )
      );
    }
    if (shortcut === "ctrl+v" && copied) return run(pasteCopied);
    if (!selectedItems.length) return;
    if (shortcut === "ctrl+d") return run(duplicate);
    // A text that is selected on the page goes to the clipboard of the computer.
    if (shortcut === "ctrl+c" && !window.getSelection()?.toString()) return run(copy);
    if (shortcut === "ctrl+]" || shortcut === "ctrl+[") return run(() => moveLayer(shortcut === "ctrl+]" ? "up" : "down"));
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

  const others = recent.filter(({ folder }) => folder !== model.folder);
  const waitingMessage = !schema && isWaiting && (
    <p className="preview-error" role="alert">
      The backend does not respond. Start it; the page then continues without a reload.
    </p>
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <img src="/icon.svg" alt="" />
          <span>
            ES<span>Th</span>
          </span>
        </div>
        <Menu label="Theme">
          <h3>Theme</h3>
          <button className="btn" onClick={() => setNamingTheme(true)} title="Make the folder of a new theme">
            <Icon name="plus" size={15} />
            New theme
          </button>
          <button className="btn" onClick={() => setChoosingFolder(true)}>
            <Icon name="folder" size={15} />
            Open theme folder
          </button>
          {others.length > 0 && (
            <details className="submenu">
              <summary>
                <Icon name="clock" size={15} />
                Recent themes
                <Icon name="right" size={12} />
              </summary>
              <div className="submenu-items">
                {others.map(({ folder, opened }) => (
                  <button key={folder} title={folder} onClick={() => handleOpenFolder(folder)}>
                    <span>{nameOf(folder)}</span>
                    <small>{whenOf(opened)}</small>
                  </button>
                ))}
              </div>
            </details>
          )}
          {!isStart && (
            <button className="btn" onClick={handleSave} disabled={!model.folder || saving}>
              <Icon name="save" size={15} />
              Save
              <kbd aria-hidden="true">{MAIN_KEY}+S</kbd>
            </button>
          )}
          {model.folder && (
            <>
              <h3>Change this theme</h3>
              <button className="btn" onClick={() => setDialog("images")} title="Systems without an image, and small images">
                <Icon name="image" size={15} />
                Images of the theme
              </button>
              {isFull && composed && (
                <button className="btn" onClick={() => setDialog("transitions")} title="How ES-DE goes from one screen to another">
                  <Icon name="play" size={15} />
                  Transitions
                </button>
              )}
              {isFull && composed && (
                <button className="btn" onClick={() => setDialog("create")}>
                  <Icon name="copy" size={15} />
                  Create variant or file
                </button>
              )}
            </>
          )}
          <h3>One file, without its folder</h3>
          <label className="file-btn">
            <Icon name="file" size={15} />
            Import theme.xml
            <input type="file" accept=".xml" onChange={(e) => pickFile(e, handleImport)} />
          </label>
          {!isStart && (
            <button className="btn" onClick={handleExport}>
              <Icon name="file" size={15} />
              Export theme.xml
            </button>
          )}
          {/* The full theme already reads these files from the folder. */}
          {!isStart && !isFull && (
            <label className="file-btn">
              <Icon name="file" size={15} />
              Import capabilities.xml
              <input type="file" accept=".xml" onChange={(e) => pickFile(e, handleImportCapabilities)} />
            </label>
          )}
          {!isFull && colorSchemes.length > 0 && (
            <label className="file-btn">
              <Icon name="file" size={15} />
              Import variables of {selectedScheme}
              <input
                type="file"
                accept=".xml"
                onChange={(e) => pickFile(e, (file) => handleImportVariables(file, selectedScheme))}
              />
            </label>
          )}
          {!isStart && !model.folder && (
            <label className="file-btn">
              <Icon name="folder" size={15} />
              Import assets folder
              <input
                type="file"
                // @ts-expect-error webkitdirectory is not in lib.dom.d.ts
                webkitdirectory=""
                onChange={(e) => e.target.files && handleImportAssets(e.target.files)}
              />
            </label>
          )}
        </Menu>
        {!isStart && (
          <>
            {model.folder ? (
              <div className="folder-status" role="status" title={model.folder}>
                <strong>{nameOf(model.folder)}</strong>
                <span className={`save-state${isSaved ? "" : " unsaved"}`}>
                  <Icon name={isSaved ? "check" : "warning"} size={14} />
                  {isSaved ? "Saved" : "Not saved"}
                </span>
              </div>
            ) : (
              <div className="theme-name">Theme without a folder</div>
            )}
            <div className="toolbar-group">
              <button className="btn btn-icon" aria-label="Undo" title="Undo (Ctrl+Z)" onClick={undo} disabled={historyIndex === 0}>
                <Icon name="undo" />
              </button>
              <button
                className="btn btn-icon"
                aria-label="Redo"
                title="Redo (Ctrl+Shift+Z)"
                onClick={redo}
                disabled={historyIndex === history.length - 1}
              >
                <Icon name="redo" />
              </button>
            </div>
          </>
        )}

        <span className="toolbar-spacer" />

        <div className="toolbar-group">
          {!isStart &&
            (["left", "right"] as const).map((panel) => {
              const isClosed = closed.includes(panel);
              const name = panel === "left" ? "list of elements" : "properties";
              return (
                <button
                  key={panel}
                  className={`btn btn-icon${isClosed ? " btn-accent" : ""}`}
                  aria-label={`Panel of the ${name}`}
                  aria-pressed={!isClosed}
                  title={`${isClosed ? "Show" : "Hide"} the ${name} (Ctrl+\\: the two panels)`}
                  onClick={() => togglePanels([panel])}
                >
                  <Icon name={panel === "left" ? "panelLeft" : "panelRight"} />
                </button>
              );
            })}
          {!isStart && <span className="toolbar-divider" />}
          <button className="btn btn-icon" aria-label="Keyboard and mouse" title="Keyboard and mouse (?)" onClick={() => setDialog("shortcuts")}>
            <Icon name="keyboard" />
          </button>
          {!isStart && (
            <button
              className="btn btn-primary"
              onClick={handleSave}
              disabled={!model.folder || saving}
              title={
                model.folder
                  ? `Writes ${[THEME_FILE, ...editedFiles(model)].join(", ")} and keeps the previous version in .esth-backup (Ctrl+S)`
                  : "Open the theme from its folder to save in it"
              }
            >
              Save
            </button>
          )}
        </div>
      </header>

      {namingTheme && <NewThemeDialog onCreate={createTheme} onClose={() => setNamingTheme(false)} />}
      {choosingFolder && (
        <FolderDialog start={model.folder} onOpen={handleOpenFolder} onClose={() => setChoosingFolder(false)} />
      )}
      {dialog === "shortcuts" && <ShortcutsDialog onClose={() => setDialog(null)} />}

      {isStart ? (
        <StartScreen
          recent={recent}
          onNew={() => setNamingTheme(true)}
          onChooseFolder={() => setChoosingFolder(true)}
          onOpen={handleOpenFolder}
          onForget={(folder) => setRecent(forgetTheme(folder))}
          onImport={
            <label className="start-import">
              Import theme.xml
              <input type="file" accept=".xml" onChange={(e) => pickFile(e, handleImport)} />
            </label>
          }
        >
          {waitingMessage}
        </StartScreen>
      ) : (
      <div className={["app-body", ...closed.map((panel) => `no-${panel}`)].join(" ")}>
        <ElementList
          items={items}
          schema={schema}
          selected={selected}
          onSelect={handleSelect}
          locked={locked}
          concealed={concealed}
          onLock={(id) => mark([id], { locked: !locked.has(id) })}
          onConceal={(id) => mark([id], { hidden: !concealed.has(id) })}
          onHover={(id) => hover.current(id)}
          onMenu={(id, at) => openMenu([id], at, true)}
          onAdd={() => setDialog("add")}
          onDuplicate={duplicate}
          onRemove={askToRemove}
          canRemove={removable.length > 0}
          isOnePlace={destinations.length <= 1 && !composed?.preview.otherDestinations?.length}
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

          {waitingMessage}
          {!isKept && (
            <p className="preview-error" role="alert">
              The browser cannot keep this work: a reload of the page loses it. Use{" "}
              {model.folder ? "Save" : "Theme › Export theme.xml"}.
            </p>
          )}
          {isFull && previewError && (
            <p className="preview-error" role="alert">
              The preview was not updated: {previewError}
            </p>
          )}

          {notice && (
            <p className="notice" role="status">
              {notice}
              <button className="btn btn-icon" aria-label="Close the message" onClick={() => setNotice("")}>
                <Icon name="close" size={14} />
              </button>
            </p>
          )}

          <Viewport
            reference={scene.reference}
            grid={grid}
            onGridChange={setGrid}
            guides={guides}
            onGuidesChange={setGuides}
            onPlay={hasAnimations ? () => setPlayingSince(playingSince === null ? performance.now() : null) : undefined}
            isPlaying={playingSince !== null}
          >
            {(scale) =>
              !schema ? (
                <p className="viewport-loading">Loading the schema from the backend...</p>
              ) : isFull && !composed ? (
                <p className="viewport-loading">{previewError ? "" : "Building the theme..."}</p>
              ) : (
                <Canvas
                  handle={canvas}
                  items={items}
                  schema={schema}
                  scene={scene}
                  selected={selected}
                  onSelect={handleSelect}
                  onSelectArea={selectArea}
                  locked={lockedIds}
                  concealed={concealedIds}
                  onMenu={openMenu}
                  hover={hover}
                  onPlace={placeElements}
                  scale={scale}
                  grid={grid}
                  guides={guides}
                  isPlaying={hasAnimations && playingSince !== null}
                />
              )
            }
          </Viewport>

          <WarningsPanel warnings={isFull ? composed?.preview.warnings ?? [] : model.warnings ?? []} />
          {menu && (
            <ContextMenu at={menu.at} onClose={() => setMenu(null)}>
              {menu.ids.length > 0 && <p>Under the mouse</p>}
              {menu.ids.flatMap((id) => items.find((item) => item.id === id) ?? []).map(({ id, element }) => (
                <button key={id} role="menuitemradio" aria-checked={selected.includes(id)} onClick={() => handleSelect(id, false)}>
                  <TypeIcon type={element.type} size={15} />
                  <span>{element.name}</span>
                  {locked.has(id) && <Icon name="lock" size={13} />}
                </button>
              ))}
              {menu.ids.length > 0 && <hr />}
              {([
                ["Duplicate", "Ctrl+D", removable.length > 0, duplicate],
                ["Copy", "Ctrl+C", selectedItems.length > 0, copy],
                ["Paste", "Ctrl+V", !!copied, pasteCopied],
                null,
                ["To front", "", !!layer && layer.front !== null, () => moveLayer("front")],
                ["One up", "Ctrl+]", !!layer && layer.front !== null, () => moveLayer("up")],
                ["One down", "Ctrl+[", !!layer && layer.back !== null, () => moveLayer("down")],
                ["To back", "", !!layer && layer.back !== null, () => moveLayer("back")],
                null,
                [areLocked ? "Unlock in the editor" : "Lock in the editor", "", selectedItems.length > 0, () => mark(selected, { locked: !areLocked })],
                [areConcealed ? "Show in the editor" : "Hide in the editor", "", selectedItems.length > 0, () => mark(selected, { hidden: !areConcealed })],
                null,
                ["Rename", "F2", canRename, () => setDialog("rename")],
                ["Remove", "Delete", removable.length > 0, askToRemove],
              ] satisfies Array<[string, string, boolean, () => void] | null>).map((action, index) => {
                if (!action) return <hr key={index} />;
                const [name, keys, isPossible, run] = action;
                return (
                  <button key={index} role="menuitem" disabled={!isPossible} onClick={run}>
                    <span>{name}</span>
                    {keys && <kbd>{keys}</kbd>}
                  </button>
                );
              })}
            </ContextMenu>
          )}
          {question && (() => {
            const item = items.find(({ id }) => id === question.change.id);
            const chain = item ? linkedTo(item, question.change.property) : [];
            return chain.length ? (
              <VariableDialog
                key={`${question.change.id} ${question.change.property}`}
                property={question.change.property}
                element={item!.element.name}
                others={askedVariables().flatMap(([{ name }]) => (name === chain[0].name ? [] : [name]))}
                onChooseAll={answerAll}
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
          {/* A preview of an earlier model would show profiles that already changed. */}
          {dialog === "transitions" && isFull && composed?.base === model && (
            <TransitionsDialog
              preview={composed.preview}
              onApply={changeTransitions}
              onClose={() => setDialog(null)}
            />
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
          {choosingPath !== null && model.folder && selectedItem && (() => {
            const definition = selectedElementDef?.properties.find(({ name }) => name === choosingPath);
            return definition?.asset ? (
              <PathDialog
                folder={model.folder}
                property={choosingPath}
                kind={definition.asset}
                file={fileOf(selectedItem, choosingPath)}
                current={toText(selectedItem.edited.properties[choosingPath])}
                system={isFull ? composed?.preview.selected.system : undefined}
                onChoose={(path) => {
                  setChoosingPath(null);
                  edit([{ id: selectedItem.id, property: choosingPath, value: path }]);
                }}
                onClose={() => setChoosingPath(null)}
              />
            ) : null;
          })()}
          {dialog === "images" && model.folder && (
            <ImagesDialog
              folder={model.folder}
              onAdded={() => setImagesVersion((version) => version + 1)}
              onClose={() => setDialog(null)}
            />
          )}
          {dialog === "remove" && composed && (
            <RemoveDialog
              items={removable}
              preview={composed.preview}
              view={view}
              onRemove={removeTargets}
              onClose={() => setDialog(null)}
            />
          )}
        </div>

        <div className="sidebar">
          {isFull && composed && (
            <div className="sidebar-tabs" role="tablist">
              <button role="tab" aria-selected={tab === "element"} onClick={() => setTab("element")}>
                Element
              </button>
              <button role="tab" aria-selected={tab === "variables"} onClick={() => setTab("variables")}>
                Variables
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
              key={selectedItems.map(({ id }) => id).join()}
              element={selectedItem?.edited ?? group?.element ?? null}
              elementDef={panelDef}
              group={group ? { count: selectedItems.length, types: countTypes(selectedItems), mixed: group.mixed } : undefined}
              onRename={canRename ? () => setDialog("rename") : undefined}
              onMove={isFull ? () => setDialog("move") : undefined}
              tools={
                <>
                  {areLocked && (
                    <p className="inspector-lock">
                      <Icon name="lock" size={14} />
                      <span>Locked in the editor: the mouse does not move {selectedItem ? "it" : "them"}.</span>
                      <button className="btn" onClick={() => mark(selected, { locked: false })}>
                        Unlock
                      </button>
                    </p>
                  )}
                  <ArrangePanel
                    count={selectedItems.length}
                    ratios={ratios}
                    onAlign={alignSelected}
                    onDistribute={(axis) => arrange((boxes) => distribute(boxes, axis))}
                  />
                </>
              }
              notice={
                selectedItem && hasNoSize(selectedItem.element) ? (
                  <p className="inspector-notice">
                    ES-DE does not show an image without a size. Set <code>size</code>, <code>maxSize</code> or{" "}
                    <code>cropSize</code>.
                  </p>
                ) : selectedItem && hasHardEdges(selectedItem.element, scene) ? (
                  <p className="inspector-notice">
                    The image is larger than its file, and ES-DE shows it with hard edges.
                    {!(isFull && lockReason(selectedItem, "interpolation")) && (
                      <button className="btn" onClick={() => updateProperty("interpolation", "linear")}>
                        Make it smooth
                      </button>
                    )}
                  </p>
                ) : selectedItem?.element.type === "animation" && isBroken(toText(selectedItem.element.properties.path)) ? (
                  <p className="inspector-notice">
                    ESTh cannot read this file. ES-DE needs a <code>.gif</code> file, or a Lottie file with <code>.json</code>.
                  </p>
                ) : selectedItem?.element.type === "animation" && lottieFiles.size > 1 &&
                  lottieFiles.has(toText(selectedItem.element.properties.path)) ? (
                  <p className="inspector-notice">
                    This theme shows {lottieFiles.size} different <code>.json</code> animations. ES-DE 3.5.0 shows the first
                    one in the place of all of them. Use <code>.gif</code> files for the others.
                  </p>
                ) : undefined
              }
              lockReason={
                isFull
                  ? (property) => {
                      const reasons = selectedItems.map((item) => lockReason(item, property));
                      return reasons.every(Boolean) ? reasons[0] : undefined;
                    }
                  : undefined
              }
              origin={selectedItem && isFull ? (property) => originOf(selectedItem, property) : undefined}
              resolved={selectedItems[0]?.element.properties}
              variable={(property) => {
                // In a group, the name of the variable shows only when it is the same in all of them.
                const found = selectedItems.map((item) => linkedTo(item, property)[0]);
                const first = found[0];
                return first && found.every((each) => each?.name === first.name) && { name: first.name, changes: answers[first.name] ?? undefined } || undefined;
              }}
              onForgetVariable={(name) => setAnswers(({ [name]: _forgotten, ...rest }) => rest)}
              onUseVariable={isFull && selectedItem ? setLinking : undefined}
              layer={
                layer && {
                  canRaise: layer.front !== null,
                  canLower: layer.back !== null,
                  onMove: moveLayer,
                }
              }
              onChoosePath={model.folder && selectedItem ? setChoosingPath : undefined}
              written={(property) => {
                const raw = selectedItem?.sources[property]?.raw;
                return raw?.includes("${") ? raw : undefined;
              }}
              units={{ unit, reference: scene.reference, onChoose: setUnit }}
              onChange={updateProperty}
            />
          )}
        </div>
      </div>
      )}
    </div>
  );
}
