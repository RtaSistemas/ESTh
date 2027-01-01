"""
Builds the theme as ES-DE does: `<include>`, `<variant>`, `<colorScheme>`,
`<fontSize>`, `<aspectRatio>` and variables, for the chosen options.

Only reads. The order and the rules are those of ThemeData.cpp of ES-DE (loadFile,
parseIncludes, parseVariants, parseElement):

- in each file: variables, color schemes, font sizes, includes, views, variants,
  aspect ratios. An include does all of it before the file continues;
- a variable is replaced by the value that it has when the property is read; a
  later change of the variable does not change what was already read;
- elements with the same type and name in the same view are one; the last value counts.

Each property has its origin (`sources`): the file and the position of the element
in it, so that the editor knows where to write a change. Each definition of a
variable that was used has it too (`variables`), and the property tells which ones it used (`uses`).
"""

import math
import re
from functools import lru_cache
from pathlib import Path

from .capabilities import CapabilitiesParseError, parse_capabilities
from .schema.es_de_elements import ELEMENTS, PropType
from .systems import SYSTEMS
from .values import InvalidValueError, limit_to_range, parse_value
from .xml_input import (
    XML_SPACE,
    XmlInputError,
    child_elements,
    decode_source,
    parse_root,
    placed_elements,
    split_names,
    variable_nodes,
    view_containers,
)

VIEWS = ("system", "gamelist")
THEME_FILE = "theme.xml"
CAPABILITIES_FILE = "capabilities.xml"
Ids = tuple[list[int | str], list[int | str]]       # of the elements and of the variables (serializer.place_ids)
_INTERNAL = {"fixed", "bySystem", "incomplete"}     # of a variable definition, only for `variable_gaps`
_DEFINITIONS = {name: {each.name: each for each in definition.properties} for name, definition in ELEMENTS.items()}
_PRIMARIES = {name for name, definition in ELEMENTS.items() if definition.group == "primary"}
DEFAULT_SYSTEM = "megadrive"  # the sample games of the editor are for it
_CAROUSEL_REACH = 5             # systems on each side of the chosen one
_CAROUSEL_SEARCH = 12           # how far to look for a system that the theme draws
_MAX_DEPTH = 30
OPTION_BLOCKS = ("variant", "colorScheme", "fontSize", "aspectRatio")
_REFUSED = "; ES-DE rejects the theme"
_REFERENCE = re.compile(r"\$\{([^}]*)\}")
_NUMBER = re.compile(r"\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)")

# The order in which ES-DE offers the sizes; the first one is used without a choice.
FONT_SIZES = ("medium", "large", "small", "x-large", "x-small")

# Width divided by height (sAspectRatioMap of ES-DE).
ASPECT_RATIOS = {
    name: (width / height) for name, width, height in (
        ("16:9", 16, 9), ("16:10", 16, 10), ("3:2", 3, 2), ("4:3", 4, 3), ("5:3", 5, 3), ("5:4", 5, 4),
        ("8:7", 8, 7), ("19.5:9", 19.5, 9), ("20:9", 20, 9), ("21:9", 64, 27), ("32:9", 32, 9), ("1:1", 1, 1),
    )
}
ASPECT_RATIOS |= {f"{name}_vertical": 1 / ratio for name, ratio in ASPECT_RATIOS.items() if ratio != 1}


class ComposeError(Exception):
    pass


def reference_size(aspect_ratio: str) -> tuple[int, int]:
    """Preview screen: 1080 pixels on the shorter side."""
    ratio = ASPECT_RATIOS.get(aspect_ratio, 16 / 9)
    return (round(1080 * ratio), 1080) if ratio >= 1 else (1080, round(1080 / ratio))


class _Document:
    """A theme file, with the position of each element that the editor can change."""

    def __init__(self, content: bytes, is_theme: bool = False, ids: Ids | None = None):
        """*ids*: the key of each element and variable, when the content already has some more or some less."""
        self.root = parse_root(content)
        if self.root.tag != "theme":
            raise XmlInputError(f"the root is <{self.root.tag}>, not <theme>")
        try:
            self.source = decode_source(content)
            placed, variables = placed_elements(self.root, is_theme), variable_nodes(self.root)
        except XmlInputError:       # shown in the preview, but cannot be written
            self.source, placed, variables = None, [], []
        place_keys, variable_keys = ids or (range(len(placed)), range(len(variables)))
        self.places = {node: (key, _path(node.getparent().getparent()))
                       for nodes in (zip(place_keys, placed), zip(variable_keys, variables)) for key, node in nodes}
        # The files already found on the disk. theme.xml is read again at each request, so
        # this never keeps an old answer.
        self.found_files: dict[tuple[Path, str], tuple[Path | None, str | None]] = {}
        # Where a new element can go.
        self.containers = {} if self.source is None else {
            node: position for position, node in enumerate(view_containers(self.root))}


@lru_cache(maxsize=4096)
def _name_in(folder: Path, file: Path) -> str:
    return file.relative_to(folder).as_posix()


def _path(container) -> str:
    """The blocks around a `<view>` or a `<variables>`: `variant "list, grid"`."""
    around = [f'{node.tag} "{", ".join(split_names(node.get("name", "")))}"'
              for node in (container, *container.iterancestors()) if node.tag != "theme"]
    return " › ".join(reversed(around))


def compose(folder: Path, theme_xml: bytes, chosen: dict[str, str],
            files: dict[str, tuple[bytes, Ids]] | None = None, theme_ids: Ids | None = None) -> dict:
    """
    *theme_xml* and *files* (path in the theme -> content) replace the files on the
    disk, so that the preview also shows what is not saved yet.
    The `ids` of each one are those of `place_ids`, in serializer.py.
    """
    theme, edited = _documents(folder, theme_xml, files, theme_ids)
    notes: list[str] = []
    options = _options(folder, notes, files)
    selected = _select(options, chosen)
    names = [name for name, _, _ in SYSTEMS]
    position = names.index(selected["system"])

    current = _Composer(folder, theme, edited, options, selected, SYSTEMS[position]).run()
    entries = []
    if any(element["type"] in _PRIMARIES for element in current.elements("system")):
        def entry(offset: int) -> dict:
            system = SYSTEMS[(position + offset) % len(SYSTEMS)]
            return _entry(system, _Composer(folder, theme, edited, options, selected, system).run())

        def side(step: int) -> list[dict]:
            """The neighbors with an image in the theme; if there are too few, the first ones without an image."""
            with_image, without = [], []
            for distance in range(1, _CAROUSEL_SEARCH + 1):
                neighbor = entry(step * distance)
                (with_image if neighbor["image"] else without).append(neighbor)
                if len(with_image) == _CAROUSEL_REACH:
                    break
            return (with_image + without)[:_CAROUSEL_REACH]

        entries = [*reversed(side(-1)), _entry(SYSTEMS[position], current), *side(1)]

    return {
        "options": {
            **options,
            "unusedFontSizes": [size for size in FONT_SIZES if size not in options["fontSizes"]],
            "unusedAspectRatios": [ratio for ratio in ASPECT_RATIOS if ratio not in options["aspectRatios"]],
            "systems": [{"name": name, "displayName": full_name} for name, full_name, _ in SYSTEMS],
        },
        "selected": selected,
        # The profile that a file or a variant of the theme chooses. Without it, ES-DE uses the first one.
        "chosenTransitions": current.transitions,
        "reference": reference_size(selected["aspectRatio"]),
        "views": {view: current.elements(view) for view in VIEWS},
        "systemEntries": entries,
        "files": current.sources(),
        "destinations": [{"file": THEME_FILE, "container": 0, "block": ""},
                         *(each for key, each in current.destinations.items() if key != (THEME_FILE, ""))],
        "otherDestinations": current.other_destinations(),
        "definitions": current.nodes,
        "containers": current.containers(),
        "variables": [{key: value for key, value in definition.items() if key not in _INTERNAL}
                      for definition in current.definitions],
        "currentVariables": sorted(current.defined.values()),
        "warnings": notes + list(current.warnings),
    }


def _documents(folder: Path, theme_xml: bytes, files: dict[str, tuple[bytes, Ids]] | None,
               theme_ids: Ids | None = None) -> tuple[_Document, dict[Path, _Document]]:
    try:
        theme = _Document(theme_xml, is_theme=True, ids=theme_ids)
        return theme, {folder / name: _Document(content, ids=ids) for name, (content, ids) in (files or {}).items()
                       if name != CAPABILITIES_FILE}
    except XmlInputError as exc:
        raise ComposeError(str(exc)) from exc


def variable_gaps(folder: Path, theme_xml: bytes, chosen: dict[str, str], files: dict[str, tuple[bytes, Ids]],
                  name: str, user: tuple[str, str, str] | None) -> list[str]:
    """
    The theme options with which the variable *name* has no value, or uses another
    one that has none. With *user* (type, name, property), it only matters whether it
    has a value when that property reads it.

    Changes one option at a time from the chosen ones, not all combinations.
    The reading order changes only with the variant and the aspect ratio: for the
    other options it is enough to read the variables, without the elements.
    """
    theme, edited = _documents(folder, theme_xml, files)
    options = _options(folder, [], files)
    selected = _select(options, chosen)
    systems = {system[0]: system for system in SYSTEMS}

    def read(choice: dict[str, str], elements: bool) -> _Composer:
        return _Composer(folder, theme, edited, options, choice, systems[choice["system"]], elements).run()

    def has_gap(choice: dict[str, str], elements: bool) -> bool:
        composer = read(choice, elements)
        if elements:
            return (*user, name) in composer.missing
        index = composer.defined.get(name)
        return index is None or not user and composer.definitions[index]["incomplete"]

    if has_gap(selected, bool(user)):
        return ["the options chosen now"]
    now = read(selected, False)
    if name not in now.defined:     # `system.name` and the others of ES-DE always have a value
        return []
    if any(definition["name"] == name and definition["fixed"] for definition in now.definitions):
        return []
    others = [
        ("variant", "the variant", [option["name"] for option in options["variants"]]),
        ("colorScheme", "the color scheme", [option["name"] for option in options["colorSchemes"]]),
        ("fontSize", "the font size", options["fontSizes"]),
        ("aspectRatio", "the aspect ratio", options["aspectRatios"]),
        ("system", "the system", list(systems)),
    ]
    if not any(definition["name"] == name and definition["bySystem"] for definition in now.definitions):
        others.pop()
    return [f"{label} {value}" for kind, label, values in others for value in values if value != selected[kind]
            and has_gap({**selected, kind: value}, bool(user) and kind in ("variant", "aspectRatio"))]


def _entry(system: tuple[str, str, str], composer: "_Composer") -> dict:
    """The item of a system in the list of the `system` view: each one comes from its own theme."""
    primary = next((element for element in composer.elements("system")
                    if element["type"] in _PRIMARIES), None)
    properties = primary["properties"] if primary else {}
    return {
        "name": system[1],
        "image": properties.get("staticImage") or properties.get("defaultImage"),
        "text": properties.get("text") or system[1],
    }


def refusals(folder: Path, theme_xml: bytes, chosen: dict[str, str], files: dict[str, tuple[bytes, Ids]],
             kind: str = "") -> list[str]:
    """
    Why ES-DE would reject the theme with the chosen options, and with each value of
    the options other than *kind*, one at a time.
    """
    theme, edited = _documents(folder, theme_xml, files)
    options = _options(folder, [], files)
    selected = _select(options, chosen)
    system = next(system for system in SYSTEMS if system[0] == selected["system"])
    others = {"variant": [option["name"] for option in options["variants"]],
              "colorScheme": [option["name"] for option in options["colorSchemes"]],
              "fontSize": options["fontSizes"], "aspectRatio": options["aspectRatios"]}
    choices = [selected, *({**selected, other: value} for other, values in others.items() if other != kind
                           for value in values if value != selected[other])]
    found = {}
    for choice in choices:
        warnings = _Composer(folder, theme, edited, options, choice, system).run().warnings
        found |= {warning.removesuffix(_REFUSED): None for warning in warnings if warning.endswith(_REFUSED)}
    return list(found)


def _options(folder: Path, notes: list[str], files: dict[str, tuple[bytes, Ids]] | None = None) -> dict:
    file = folder / CAPABILITIES_FILE
    edited = (files or {}).get(CAPABILITIES_FILE)
    empty = {"variants": [], "colorSchemes": [], "fontSizes": [], "aspectRatios": [],
             "transitions": [], "hiddenTransitions": []}
    if not edited and not file.is_file():
        return empty
    try:
        options = parse_capabilities(edited[0] if edited else file.read_bytes())
    except (CapabilitiesParseError, OSError) as exc:
        notes.append(f"capabilities.xml was not read: {exc}")
        return empty
    return options | {
        "fontSizes": [size for size in FONT_SIZES if size in options["fontSizes"]],
        "aspectRatios": [ratio for ratio in ASPECT_RATIOS if ratio in options["aspectRatios"]],
    }


def _select(options: dict, chosen: dict[str, str]) -> dict[str, str]:
    """What was requested, if the theme offers it; if not, the first one, as in ES-DE."""
    def pick(kind: str, available: list[str]) -> str:
        wanted = chosen.get(kind, "")
        return wanted if wanted in available else (available[0] if available else "")

    # "automatic" in ES-DE: the ratio nearest to the screen, which is 16:9 here.
    ratios = sorted(options["aspectRatios"], key=lambda name: abs(ASPECT_RATIOS[name] - 16 / 9))
    return {
        "variant": pick("variant", [option["name"] for option in options["variants"]]),
        "colorScheme": pick("colorScheme", [option["name"] for option in options["colorSchemes"]]),
        "fontSize": pick("fontSize", options["fontSizes"]),
        "aspectRatio": pick("aspectRatio", ratios),
        "system": pick("system", [DEFAULT_SYSTEM, *(name for name, _, _ in SYSTEMS)]),
    }


@lru_cache(maxsize=512)
def _read_xml(path: str, modified: int, size: int) -> _Document:
    """A file on the disk; *modified* and *size* renew the cache when it changes."""
    return _Document(Path(path).read_bytes())


def _from_disk(path: Path) -> _Document:
    info = path.stat()
    return _read_xml(str(path), info.st_mtime_ns, info.st_size)


class _Composer:
    def __init__(self, folder: Path, theme: _Document, edited: dict[Path, _Document],
                 options: dict, selected: dict[str, str], system: tuple[str, str, str], elements: bool = True):
        """Without *elements*, reads only the variables."""
        self.folder = folder
        self.selected = selected
        self.reads_elements = elements
        self.by_system: list[bool] = [False]    # whether each open file was chosen by a variable
        self.known = {
            "variant": {option["name"] for option in options["variants"]} | {"all"},
            "colorScheme": {option["name"] for option in options["colorSchemes"]},
            "fontSize": set(options["fontSizes"]),
            "aspectRatio": set(options["aspectRatios"]),
            "transitions": {profile["name"] for profile in options["transitions"]},
        }
        name, full_name, system_theme = system
        self.variables = {
            "system.name": name, "system.name.noCollections": name,
            "system.fullName": full_name, "system.fullName.noCollections": full_name,
            "system.theme": system_theme, "system.theme.noCollections": system_theme,
        }
        # The definitions read, and which one counts now for each variable.
        self.definitions: list[dict] = []
        self.defined: dict[str, int] = {}
        # They do not apply to a normal system: the property that uses them is ignored.
        self.absent = {f"system.{field}.{kind}" for field in ("name", "fullName", "theme")
                       for kind in ("autoCollections", "customCollections")}
        self.transitions = ""
        self.warnings: dict[str, None] = {}     # no repetition, in order
        self.order = 0
        self.ratios: list[str] = []             # the <aspectRatio> blocks that are open, as they are written
        # (type, name, property, variable) of what uses a variable without a value.
        self.missing: set[tuple[str, str, str, str]] = set()
        self.found: dict[str, dict[tuple[str, str], dict]] = {view: {} for view in VIEWS}
        self.files: list[Path] = [folder / "theme.xml"]
        # (view, type, name) -> where each definition is, in reading order.
        self.nodes: dict[tuple[str, str, str], list[tuple[dict, object]]] = {}
        # The blocks that apply to these options, no repetition, in reading order.
        self.destinations: dict[tuple[str, str], dict] = {}
        self.edited = edited
        self.documents: list[_Document] = [theme]       # the open ones, together with `files`
        self.read: dict[Path, _Document] = {}
        self.root = theme.root
        # The position in the file is the `ref` that the parser gives to each element.
        self.refs = {node: ref for ref, node in enumerate(self.root.iter("*"))}

    def run(self) -> "_Composer":
        self._file(self.root)
        return self

    def elements(self, view: str) -> list[dict]:
        """In the order of ES-DE: by type and name. The zIndex sorts them later."""
        return [self.found[view][key] for key in sorted(self.found[view], key=lambda key: "_".join(key))]

    def sources(self) -> dict[str, str]:
        """The text of the files that can be written: the base of an edit in them."""
        return {_name_in(self.folder, path): document.source
                for path, document in self.read.items() if document.source is not None}

    def other_destinations(self) -> list[dict]:
        """The blocks of the files read that do not apply to these options, such as those of another variant."""
        found = {}
        for (name, position), node in self.containers().items():
            key = (name, _path(node))
            if node.tag != "theme" and key not in self.destinations:
                found[key] = {"file": name, "container": position, "block": key[1]}
        return list(found.values())

    def containers(self) -> dict[tuple[str, int], object]:
        documents = [(self.folder / THEME_FILE, self.documents[0]), *self.read.items()]
        return {(_name_in(self.folder, file), position): node
                for file, document in documents for node, position in document.containers.items()}

    def _warn(self, text: str) -> None:
        file = self.files[-1]
        self.warnings[f"{_name_in(self.folder, file)}: {text}"] = None

    # ── Blocks ──────────────────────────────────────────────────────────

    def _file(self, root) -> None:
        if len(self.files) > 1:     # ES-DE does not read it in the theme.xml itself
            self._transitions(root)
        self._variables(root)
        self._choice(root, "colorScheme", self._variables, self._includes)
        self._choice(root, "fontSize", self._variables, self._includes)
        self._includes(root)
        self._views(root)
        self._choice(root, "variant", *self._variant_steps())
        self._choice(root, "aspectRatio", *self._aspect_ratio_steps())

    def _variant_steps(self):
        return (self._transitions, *self._common_steps(), self._includes, self._views,
                lambda node: self._choice(node, "aspectRatio", *self._aspect_ratio_steps()))

    def _aspect_ratio_steps(self):
        return (*self._common_steps(), self._includes, self._views)

    def _common_steps(self):
        return (
            self._variables,
            lambda node: self._choice(node, "colorScheme", self._variables, self._includes),
            lambda node: self._choice(node, "fontSize", self._variables, self._includes),
        )

    def _transitions(self, parent) -> None:
        if (node := parent.find("transitions")) is not None:
            name = node.text or ""
            if name in self.known["transitions"]:
                self.transitions = name
            else:
                self._warn(f'<transitions> "{name}" is not in capabilities.xml{_REFUSED}')

    def _choice(self, parent, tag: str, *steps) -> None:
        """A block that applies only when its name is the chosen one."""
        if not self.selected[tag]:
            return
        for node in parent.findall(tag):
            for name in split_names(node.get("name", "")):
                if name not in self.known[tag]:
                    self._warn(f'<{tag}> "{name}" is not in capabilities.xml{_REFUSED}')
                elif name == self.selected[tag] or (tag == "variant" and name == "all"):
                    if tag == "aspectRatio":
                        self.ratios.append(", ".join(split_names(node.get("name", ""))))
                    for step in steps:
                        step(node)
                    if tag == "aspectRatio":
                        self.ratios.pop()

    def _variables(self, parent) -> None:
        for node in parent.findall("variables"):
            for child in child_elements(node):
                raw = _text(child)
                if value := self._resolve(raw):
                    uses = self._uses(raw)
                    self.variables[child.tag] = value
                    self.defined[child.tag] = len(self.definitions)
                    place, block = self.documents[-1].places.get(child, (None, ""))
                    self.definitions.append({
                        "name": child.tag, "value": value, "raw": raw, "uses": uses,
                        "file": self._file_name(), "place": place, "block": block,
                        # At the start of theme.xml, without depending on anything: always applies.
                        "fixed": parent is self.root and "${" not in raw,
                        "incomplete": any(name not in self.variables and name not in self.absent
                                          for name in _REFERENCE.findall(raw)),
                        "bySystem": self.by_system[-1] or "${" in raw,
                    })

    def _includes(self, parent) -> None:
        for node in parent.findall("include"):
            raw = _text(node)
            relative = self._resolve(raw)
            path = self._locate(relative)
            if path is None or path not in self.edited and not path.is_file():
                if raw == relative:     # with a variable, a missing file is normal
                    self._warn(f"the include {raw} does not exist{_REFUSED}")
                continue
            if path in self.files or len(self.files) > _MAX_DEPTH:
                self._warn(f"the include {raw} goes back to a file that is already open")
                continue
            try:
                document = self.edited.get(path) or _from_disk(path)
            except (XmlInputError, OSError) as exc:
                self._warn(f"the include {raw} was not read: {exc}")
                continue
            self.files.append(path)
            self.by_system.append(self.by_system[-1] or "${" in raw)
            self.documents.append(document)
            self.read[path] = document
            self._file(document.root)
            self.documents.pop()
            self.files.pop()
            self.by_system.pop()

    def _views(self, parent) -> None:
        file, position = self._file_name(), self.documents[-1].containers.get(parent)
        # A file with only variables or sounds is not a place for elements.
        has_view = any(name in VIEWS for view in parent.findall("view")
                       for name in split_names(view.get("name", "")))
        if position is not None and (has_view or parent.tag != "theme"):
            block = _path(parent)
            # Two equal blocks in the same file apply to the same options: one is enough.
            if has_view or (file, block) not in self.destinations:
                self.destinations[file, block] = {"file": file, "container": position, "block": block}
        if not self.reads_elements:
            return
        for node in parent.findall("view"):
            for view in split_names(node.get("name", "")):
                if view in self.found:          # "all" has only sounds
                    for element in child_elements(node):
                        self._element(view, element)

    # ── Elements ────────────────────────────────────────────────────────

    def _element(self, view: str, node) -> None:
        element_def = ELEMENTS.get(node.tag)
        if element_def is None or view not in element_def.views:
            return
        # A direct <view> of theme.xml is in the model (`ref`); the rest is changed
        # by the file and the position in it (`place`).
        in_model = node in self.refs and node.getparent().getparent() is self.root
        ref = self.refs[node] if in_model else None
        place, block = self.documents[-1].places.get(node, (None, ""))
        where = {"file": self._file_name(), "ref": ref, "place": place, "block": block}
        # A place with a higher number is read later: its value stays.
        self.order += 1
        where["order"] = self.order
        if self.ratios:         # also in a file that such a block includes
            where["aspectRatio"] = self.ratios[-1]
        for name in split_names(node.get("name", "")):
            element = self.found[view].setdefault((node.tag, name), {
                "type": node.tag, "name": name, "properties": {}, "sources": {}, "refs": [], "places": [],
            })
            if ref is None:
                if place is not None:
                    element["places"] = [each for each in element["places"]
                                         if (each["file"], each["place"]) != (where["file"], place)] + [where]
            elif ref not in element["refs"]:
                element["refs"].append(ref)
            self.nodes.setdefault((view, node.tag, name), []).append((where, node))
            self._properties(element, element_def, node, where)

    def _properties(self, element: dict, element_def, node, place: dict) -> None:
        definitions = _DEFINITIONS[element["type"]]
        for child in child_elements(node):
            raw = _text(child)
            text = raw
            if "${" in raw:
                names = _REFERENCE.findall(raw)
                if not self.absent.isdisjoint(names):
                    continue
                text = self._resolve(raw)
                self.missing.update((element["type"], element["name"], child.tag, name)
                                    for name in names if name not in self.variables)
            where = f'<{child.tag}> of <{element["type"]} name="{element["name"]}">'
            if not text:
                self._warn(f"{where} has no value{_REFUSED}")
                continue
            if element_def.icon_property and child.tag == element_def.icon_property[0]:
                if (path := self._asset(text)) is not None:
                    element.setdefault("icons", {})[child.get(element_def.icon_property[1], "")] = path
                continue
            if (definition := definitions.get(child.tag)) is None:
                continue
            try:
                value = self._value(text, definition)
            except InvalidValueError as exc:
                self._warn(f"{where}: {exc}")
                continue
            if definition.type == PropType.PATH and text[0] not in "~:" and not _has_start(text):
                self._warn(f"{where}: ES-DE does not find {text}. A path in the theme starts with ./")
            element["properties"][child.tag] = value
            # With a variable, or a path that starts at another file, the final value is
            # not what is written, and what is written is what the user edits.
            written = {"raw": raw} if raw != text or definition.type == PropType.PATH else {}
            if uses := self._uses(raw):
                written["uses"] = uses
            element["sources"][child.tag] = {**place, **written}

    def _value(self, text: str, definition):
        if definition.type == PropType.PATH:
            return self._asset(text) or ""      # the file does not exist: ES-DE does not draw it
        if definition.type == PropType.NORMALIZED_PAIR:
            first, _, second = text.strip().partition(" ")
            if not second.strip():
                raise InvalidValueError(f"'{text}' is not a pair of numbers")
            value = (_leading_number(first), _leading_number(second))
        elif definition.type == PropType.FLOAT:
            value = _leading_number(text)
        elif definition.type == PropType.UNSIGNED_INTEGER:
            value = max(0, int(_leading_number(text)))
        else:
            value = parse_value(text, definition)
        return limit_to_range(value, definition)

    # ── Text and paths ──────────────────────────────────────────────────

    def _resolve(self, text: str) -> str:
        return _REFERENCE.sub(lambda match: self.variables.get(match[1], ""), text)

    def _uses(self, raw: str) -> list[int]:
        """The definitions of the theme variables that *raw* uses, in the order in which they appear."""
        return [self.defined[name] for name in _REFERENCE.findall(raw) if name in self.defined]

    def _file_name(self) -> str:
        return _name_in(self.folder, self.files[-1])

    def _locate(self, relative: str) -> Path | None:
        """`./` starts at the file that is being read; nothing outside the theme is read."""
        return self._find(relative)[0]

    def _asset(self, text: str) -> str | None:
        return self._find(text)[1]

    def _find(self, relative: str) -> tuple[Path | None, str | None]:
        """The path in the theme and, if that file is on the disk, its name."""
        if not relative or relative[0] in "~:":
            return None, None
        if not _has_start(relative):
            return None, None
        start = self.files[-1].parent
        known = self.documents[0].found_files
        if (start, relative) not in known:
            known[start, relative] = self._search(start, relative)
        return known[start, relative]

    def _search(self, start: Path, relative: str) -> tuple[Path | None, str | None]:
        try:
            path = (start / relative).resolve()
            if not path.is_relative_to(self.folder):
                return None, None
            return path, _name_in(self.folder, path) if path.is_file() else None
        except (OSError, RuntimeError, ValueError):
            return None, None


def _has_start(path: str) -> bool:
    """ES-DE looks for `images/a.png` and `../a.png` in the folder where it was started, not in the theme."""
    return path.replace("\\", "/").startswith("./") or Path(path).is_absolute()


def _text(node) -> str:
    return (node.text or "").strip(XML_SPACE)


def _leading_number(text: str) -> float:
    """Like atof(): reads the number at the start and ignores the rest; without a number, it is zero."""
    match = _NUMBER.match(text)
    value = float(match[1]) if match else 0.0
    return value if math.isfinite(value) else 0.0
