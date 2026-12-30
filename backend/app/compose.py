"""
Monta o tema como o ES-DE o monta: `<include>`, `<variant>`, `<colorScheme>`,
`<fontSize>`, `<aspectRatio>` e variáveis, para as opções escolhidas.

Só lê. A ordem e as regras são as de ThemeData.cpp do ES-DE (loadFile,
parseIncludes, parseVariants, parseElement):

- em cada arquivo: variáveis, esquemas de cor, tamanhos de fonte, includes,
  views, variantes, proporções. Um include passa por tudo antes de continuar;
- uma variável é trocada pelo valor que tem no momento em que a propriedade é
  lida; mudar a variável depois não muda o que já foi lido;
- elementos de mesmo tipo e nome na mesma view são um só; vale o último valor.

Cada propriedade leva a origem (`sources`): o arquivo e a posição do elemento
nele, para o editor saber onde gravar uma alteração. Cada definição de variável
que foi usada também (`variables`), e a propriedade diz quais usou (`uses`).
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
Ids = tuple[list[int | str], list[int | str]]       # dos elementos e das variáveis (serializer.place_ids)
_INTERNAL = {"fixed", "bySystem", "incomplete"}     # de uma definição de variável, só para `variable_gaps`
_PRIMARIES = {name for name, definition in ELEMENTS.items() if definition.group == "primary"}
DEFAULT_SYSTEM = "snes"
_CAROUSEL_REACH = 5             # sistemas para cada lado do escolhido
_CAROUSEL_SEARCH = 12           # até onde procurar um sistema que o tema desenha
_MAX_DEPTH = 30
_REFUSED = "; o ES-DE recusa o tema"
_REFERENCE = re.compile(r"\$\{([^}]*)\}")
_NUMBER = re.compile(r"\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)")

# A ordem em que o ES-DE oferece os tamanhos; o primeiro é o usado sem escolha.
FONT_SIZES = ("medium", "large", "small", "x-large", "x-small")

# Largura dividida pela altura (sAspectRatioMap do ES-DE).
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
    """Tela do preview: 1080 pixels no lado menor."""
    ratio = ASPECT_RATIOS.get(aspect_ratio, 16 / 9)
    return (round(1080 * ratio), 1080) if ratio >= 1 else (1080, round(1080 / ratio))


class _Document:
    """Um arquivo do tema, com a posição de cada elemento que o editor pode alterar."""

    def __init__(self, content: bytes, is_theme: bool = False, ids: Ids | None = None):
        """*ids*: a chave de cada elemento e variável, quando o conteúdo já tem uns a mais ou a menos."""
        self.root = parse_root(content)
        if self.root.tag != "theme":
            raise XmlInputError(f"a raiz é <{self.root.tag}>, e não <theme>")
        try:
            self.source = decode_source(content)
            placed, variables = placed_elements(self.root, is_theme), variable_nodes(self.root)
        except XmlInputError:       # aparece no preview, mas não pode ser gravado
            self.source, placed, variables = None, [], []
        place_keys, variable_keys = ids or (range(len(placed)), range(len(variables)))
        self.places = {node: (key, _path(node.getparent().getparent()))
                       for nodes in (zip(place_keys, placed), zip(variable_keys, variables)) for key, node in nodes}
        # Onde um elemento novo pode ficar.
        self.containers = {} if self.source is None else {
            node: position for position, node in enumerate(view_containers(self.root))}


def _path(container) -> str:
    """Os blocos em volta de uma `<view>` ou de `<variables>`: `variant "list, grid"`."""
    around = [f'{node.tag} "{", ".join(split_names(node.get("name", "")))}"'
              for node in (container, *container.iterancestors()) if node.tag != "theme"]
    return " › ".join(reversed(around))


def compose(folder: Path, theme_xml: bytes, chosen: dict[str, str],
            files: dict[str, tuple[bytes, Ids]] | None = None, theme_ids: Ids | None = None) -> dict:
    """
    *theme_xml* e *files* (caminho no tema -> conteúdo) entram no lugar dos
    arquivos do disco, para o preview mostrar também o que ainda não foi salvo.
    Os `ids` de cada um são os de `place_ids`, em serializer.py.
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
            """Os vizinhos com imagem no tema; se faltarem, os primeiros sem imagem."""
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
    As opções do tema com que a variável *name* não tem valor, ou usa outra que
    não tem. Com *user* (tipo, nome, propriedade), só importa se ela tem valor no
    momento em que essa propriedade a lê.

    Muda uma opção de cada vez a partir das escolhidas, e não todas as combinações.
    A ordem de leitura só muda com a variante e a proporção: nas outras opções
    basta ler as variáveis, sem os elementos.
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
        return ["as opções escolhidas agora"]
    now = read(selected, False)
    if name not in now.defined:     # `system.name` e as outras do ES-DE sempre têm valor
        return []
    if any(definition["name"] == name and definition["fixed"] for definition in now.definitions):
        return []
    others = [
        ("variant", "a variante", [option["name"] for option in options["variants"]]),
        ("colorScheme", "o esquema de cores", [option["name"] for option in options["colorSchemes"]]),
        ("fontSize", "o tamanho de fonte", options["fontSizes"]),
        ("aspectRatio", "a proporção", options["aspectRatios"]),
        ("system", "o sistema", list(systems)),
    ]
    if not any(definition["name"] == name and definition["bySystem"] for definition in now.definitions):
        others.pop()
    return [f"{label} {value}" for kind, label, values in others for value in values if value != selected[kind]
            and has_gap({**selected, kind: value}, bool(user) and kind in ("variant", "aspectRatio"))]


def _entry(system: tuple[str, str, str], composer: "_Composer") -> dict:
    """O item de um sistema na lista da view `system`: cada um vem do tema dele."""
    primary = next((element for element in composer.elements("system")
                    if element["type"] in _PRIMARIES), None)
    properties = primary["properties"] if primary else {}
    return {
        "name": system[1],
        "image": properties.get("staticImage") or properties.get("defaultImage"),
        "text": properties.get("text") or system[1],
    }


def refusals(folder: Path, theme_xml: bytes, chosen: dict[str, str], files: dict[str, tuple[bytes, Ids]],
             kind: str) -> list[str]:
    """
    Por que o ES-DE recusaria o tema com a opção *kind* escolhida, com cada valor
    das outras opções, uma de cada vez.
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
        found |= {warning: None for warning in warnings if warning.endswith(_REFUSED)}
    return list(found)


def _options(folder: Path, notes: list[str], files: dict[str, tuple[bytes, Ids]] | None = None) -> dict:
    file = folder / CAPABILITIES_FILE
    edited = (files or {}).get(CAPABILITIES_FILE)
    empty = {"variants": [], "colorSchemes": [], "fontSizes": [], "aspectRatios": []}
    if not edited and not file.is_file():
        return empty
    try:
        options = parse_capabilities(edited[0] if edited else file.read_bytes())
    except (CapabilitiesParseError, OSError) as exc:
        notes.append(f"capabilities.xml não foi lido: {exc}")
        return empty
    return options | {
        "fontSizes": [size for size in FONT_SIZES if size in options["fontSizes"]],
        "aspectRatios": [ratio for ratio in ASPECT_RATIOS if ratio in options["aspectRatios"]],
    }


def _select(options: dict, chosen: dict[str, str]) -> dict[str, str]:
    """O que foi pedido, se o tema oferece; senão o primeiro, como o ES-DE."""
    def pick(kind: str, available: list[str]) -> str:
        wanted = chosen.get(kind, "")
        return wanted if wanted in available else (available[0] if available else "")

    # "automatic" no ES-DE: a proporção mais próxima da tela, que aqui é 16:9.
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
    """Um arquivo do disco; *modified* e *size* renovam o cache quando ele muda."""
    return _Document(Path(path).read_bytes())


def _from_disk(path: Path) -> _Document:
    info = path.stat()
    return _read_xml(str(path), info.st_mtime_ns, info.st_size)


class _Composer:
    def __init__(self, folder: Path, theme: _Document, edited: dict[Path, _Document],
                 options: dict, selected: dict[str, str], system: tuple[str, str, str], elements: bool = True):
        """Sem *elements*, só lê as variáveis."""
        self.folder = folder
        self.selected = selected
        self.reads_elements = elements
        self.by_system: list[bool] = [False]    # se cada arquivo aberto foi escolhido por uma variável
        self.known = {
            "variant": {option["name"] for option in options["variants"]} | {"all"},
            "colorScheme": {option["name"] for option in options["colorSchemes"]},
            "fontSize": set(options["fontSizes"]),
            "aspectRatio": set(options["aspectRatios"]),
        }
        name, full_name, system_theme = system
        self.variables = {
            "system.name": name, "system.name.noCollections": name,
            "system.fullName": full_name, "system.fullName.noCollections": full_name,
            "system.theme": system_theme, "system.theme.noCollections": system_theme,
        }
        # As definições lidas, e qual delas vale agora para cada variável.
        self.definitions: list[dict] = []
        self.defined: dict[str, int] = {}
        # Não valem para um sistema comum: a propriedade que as usa é ignorada.
        self.absent = {f"system.{field}.{kind}" for field in ("name", "fullName", "theme")
                       for kind in ("autoCollections", "customCollections")}
        self.warnings: dict[str, None] = {}     # sem repetição, em ordem
        # (tipo, nome, propriedade, variável) do que usa uma variável que não tem valor.
        self.missing: set[tuple[str, str, str, str]] = set()
        self.found: dict[str, dict[tuple[str, str], dict]] = {view: {} for view in VIEWS}
        self.files: list[Path] = [folder / "theme.xml"]
        # (view, tipo, nome) -> onde está cada definição, na ordem de leitura.
        self.nodes: dict[tuple[str, str, str], list[tuple[dict, object]]] = {}
        # Os blocos que valem para estas opções, sem repetição, na ordem de leitura.
        self.destinations: dict[tuple[str, str], dict] = {}
        self.edited = edited
        self.documents: list[_Document] = [theme]       # os abertos agora, junto com `files`
        self.read: dict[Path, _Document] = {}
        self.root = theme.root
        # A posição no arquivo é o `ref` que o parser dá a cada elemento.
        self.refs = {node: ref for ref, node in enumerate(self.root.iter("*"))}

    def run(self) -> "_Composer":
        self._file(self.root)
        return self

    def elements(self, view: str) -> list[dict]:
        """Na ordem do ES-DE: por tipo e nome. O zIndex desempata depois."""
        return [self.found[view][key] for key in sorted(self.found[view], key=lambda key: "_".join(key))]

    def sources(self) -> dict[str, str]:
        """O texto dos arquivos que podem ser gravados: é a base de uma edição neles."""
        return {path.relative_to(self.folder).as_posix(): document.source
                for path, document in self.read.items() if document.source is not None}

    def other_destinations(self) -> list[dict]:
        """Os blocos dos arquivos lidos que não valem para estas opções, como os de outra variante."""
        found = {}
        for (name, position), node in self.containers().items():
            key = (name, _path(node))
            if node.tag != "theme" and key not in self.destinations:
                found[key] = {"file": name, "container": position, "block": key[1]}
        return list(found.values())

    def containers(self) -> dict[tuple[str, int], object]:
        documents = [(self.folder / THEME_FILE, self.documents[0]), *self.read.items()]
        return {(file.relative_to(self.folder).as_posix(), position): node
                for file, document in documents for node, position in document.containers.items()}

    def _warn(self, text: str) -> None:
        file = self.files[-1]
        self.warnings[f"{file.relative_to(self.folder).as_posix()}: {text}"] = None

    # ── Blocos ──────────────────────────────────────────────────────────

    def _file(self, root) -> None:
        self._variables(root)
        self._choice(root, "colorScheme", self._variables, self._includes)
        self._choice(root, "fontSize", self._variables, self._includes)
        self._includes(root)
        self._views(root)
        self._choice(root, "variant", *self._variant_steps())
        self._choice(root, "aspectRatio", *self._aspect_ratio_steps())

    def _variant_steps(self):
        return (*self._common_steps(), self._includes, self._views,
                lambda node: self._choice(node, "aspectRatio", *self._aspect_ratio_steps()))

    def _aspect_ratio_steps(self):
        return (*self._common_steps(), self._includes, self._views)

    def _common_steps(self):
        return (
            self._variables,
            lambda node: self._choice(node, "colorScheme", self._variables, self._includes),
            lambda node: self._choice(node, "fontSize", self._variables, self._includes),
        )

    def _choice(self, parent, tag: str, *steps) -> None:
        """Um bloco que só vale quando o nome dele é o escolhido."""
        if not self.selected[tag]:
            return
        for node in parent.findall(tag):
            for name in split_names(node.get("name", "")):
                if name not in self.known[tag]:
                    self._warn(f'<{tag}> "{name}" não está no capabilities.xml; o ES-DE recusa o tema')
                elif name == self.selected[tag] or (tag == "variant" and name == "all"):
                    for step in steps:
                        step(node)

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
                        # No começo do theme.xml, sem depender de nada: vale sempre.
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
                if raw == relative:     # com variável, é normal faltar
                    self._warn(f"o include {raw} não existe; o ES-DE recusa o tema")
                continue
            if path in self.files or len(self.files) > _MAX_DEPTH:
                self._warn(f"o include {raw} volta a um arquivo que já está aberto")
                continue
            try:
                document = self.edited.get(path) or _from_disk(path)
            except (XmlInputError, OSError) as exc:
                self._warn(f"o include {raw} não foi lido: {exc}")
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
        # Um arquivo só de variáveis ou de sons não é lugar de elemento.
        has_view = any(name in VIEWS for view in parent.findall("view")
                       for name in split_names(view.get("name", "")))
        if position is not None and (has_view or parent.tag != "theme"):
            block = _path(parent)
            # Dois blocos iguais no mesmo arquivo valem para as mesmas opções: um basta.
            if has_view or (file, block) not in self.destinations:
                self.destinations[file, block] = {"file": file, "container": position, "block": block}
        if not self.reads_elements:
            return
        for node in parent.findall("view"):
            for view in split_names(node.get("name", "")):
                if view in self.found:          # "all" só tem sons
                    for element in child_elements(node):
                        self._element(view, element)

    # ── Elementos ───────────────────────────────────────────────────────

    def _element(self, view: str, node) -> None:
        element_def = ELEMENTS.get(node.tag)
        if element_def is None or view not in element_def.views:
            return
        # Uma <view> direta do theme.xml está no modelo (`ref`); o resto é
        # alterado pelo arquivo e pela posição nele (`place`).
        in_model = node in self.refs and node.getparent().getparent() is self.root
        ref = self.refs[node] if in_model else None
        place, block = self.documents[-1].places.get(node, (None, ""))
        where = {"file": self._file_name(), "ref": ref, "place": place, "block": block}
        for name in split_names(node.get("name", "")):
            element = self.found[view].setdefault((node.tag, name), {
                "type": node.tag, "name": name, "properties": {}, "sources": {}, "refs": [], "places": [],
            })
            if ref is None:
                if place is not None and where not in element["places"]:
                    element["places"].append(where)
            elif ref not in element["refs"]:
                element["refs"].append(ref)
            self.nodes.setdefault((view, node.tag, name), []).append((where, node))
            self._properties(element, element_def, node, where)

    def _properties(self, element: dict, element_def, node, place: dict) -> None:
        definitions = {definition.name: definition for definition in element_def.properties}
        for child in child_elements(node):
            raw = _text(child)
            if any(f"${{{name}}}" in raw for name in self.absent):
                continue
            text = self._resolve(raw)
            self.missing.update((element["type"], element["name"], child.tag, name)
                                for name in _REFERENCE.findall(raw) if name not in self.variables)
            where = f'<{child.tag}> de <{element["type"]} name="{element["name"]}">'
            if not text:
                self._warn(f"{where} está sem valor; o ES-DE recusa o tema")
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
            element["properties"][child.tag] = value
            # Com variável, ou com um caminho a partir de outro arquivo, o valor
            # final não é o que está escrito, e é o escrito que se edita.
            written = {"raw": raw} if raw != text or definition.type == PropType.PATH else {}
            if uses := self._uses(raw):
                written["uses"] = uses
            element["sources"][child.tag] = {**place, **written}

    def _value(self, text: str, definition):
        if definition.type == PropType.PATH:
            return self._asset(text) or ""      # o arquivo não existe: o ES-DE não desenha
        if definition.type == PropType.NORMALIZED_PAIR:
            first, _, second = text.strip().partition(" ")
            if not second.strip():
                raise InvalidValueError(f"'{text}' não é um par de números")
            value = (_leading_number(first), _leading_number(second))
        elif definition.type == PropType.FLOAT:
            value = _leading_number(text)
        elif definition.type == PropType.UNSIGNED_INTEGER:
            value = max(0, int(_leading_number(text)))
        else:
            value = parse_value(text, definition)
        return limit_to_range(value, definition)

    # ── Texto e caminhos ────────────────────────────────────────────────

    def _resolve(self, text: str) -> str:
        return _REFERENCE.sub(lambda match: self.variables.get(match[1], ""), text)

    def _uses(self, raw: str) -> list[int]:
        """As definições das variáveis do tema que *raw* usa, na ordem em que aparecem."""
        return [self.defined[name] for name in _REFERENCE.findall(raw) if name in self.defined]

    def _file_name(self) -> str:
        return self.files[-1].relative_to(self.folder).as_posix()

    def _locate(self, relative: str) -> Path | None:
        """`./` vale a partir do arquivo que está sendo lido; nada fora do tema é lido."""
        if not relative or relative[0] in "~:":
            return None
        try:
            path = (self.files[-1].parent / relative).resolve()
        except (OSError, RuntimeError, ValueError):
            return None
        return path if path.is_relative_to(self.folder) else None

    def _asset(self, text: str) -> str | None:
        path = self._locate(text)
        return path.relative_to(self.folder).as_posix() if path and path.is_file() else None


def _text(node) -> str:
    return (node.text or "").strip()


def _leading_number(text: str) -> float:
    """Como atof(): lê o número do começo e ignora o resto; sem número, é zero."""
    match = _NUMBER.match(text)
    value = float(match[1]) if match else 0.0
    return value if math.isfinite(value) else 0.0
