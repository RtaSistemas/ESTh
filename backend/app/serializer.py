"""
Serializer: modelo interno -> theme.xml (ES-DE).

- Tema importado (o modelo tem `source`): altera só o que foi editado no
  texto original (source_patch.py) e confere o resultado antes de devolver.
- Tema criado no editor: gera o XML inteiro, indentado.
- Outro arquivo do tema (`serialize_file`): também só as mudanças, pela posição
  de cada elemento, variável ou bloco no original.

Um valor inválido impede a gravação e a mensagem diz qual é.
"""

import re
from collections import Counter
from copy import deepcopy
from dataclasses import dataclass

from lxml import etree

from .parser import ThemeParseError, parse_theme_xml
from .schema.es_de_elements import ELEMENTS
from .source_patch import NAME, Child, SourcePatcher
from .values import InvalidValueError, format_value, is_empty, limit_to_range, parse_value, value_problem
from .xml_input import (
    XmlInputError,
    child_elements,
    encode_source,
    parse_root,
    placed_elements,
    split_names,
    variable_containers,
    variable_nodes,
    view_containers,
)

_BOM = "\ufeff"
_VARIABLE_NAME = re.compile(r"(?!xml)[A-Za-z_][\w.-]*", re.ASCII | re.IGNORECASE)
Ids = tuple[list[int | str], list[int | str]]       # dos elementos e das variáveis


class ThemeSerializeError(Exception):
    pass


@dataclass
class _FileChanges:
    """As mudanças de um arquivo fora do modelo, pelo `ref` de cada nó no original."""

    texts: dict[int, dict[str, str | None]]     # elemento -> propriedade -> texto; None = remover
    variables: dict[int, str]
    removed: set[int]
    # (chave, `ref` do bloco, view, tipo, nome, filhos)
    added: list[tuple[str, int, str, str, str, list[Child]]]
    # (chave, `ref` do bloco, nome, texto)
    new_variables: list[tuple[str, int, str, str]]

    def __bool__(self) -> bool:
        return bool(self.texts or self.variables or self.removed or self.added or self.new_variables)


def serialize_theme(model: dict) -> bytes:
    _check_structure(model)
    if model.get("source"):
        return _patch_source(model)
    return _build_new(model)


def _check_structure(model: dict) -> None:
    views = model.get("views")
    if not isinstance(views, dict) or not all(isinstance(elements, list) for elements in views.values()):
        raise ThemeSerializeError("o modelo não tem uma lista de elementos por view")
    for elements in views.values():
        for element in elements:
            if not (isinstance(element, dict) and isinstance(element.get("name"), str)
                    and isinstance(element.get("properties"), dict)):
                raise ThemeSerializeError("o modelo tem um elemento sem nome ou sem propriedades")
            if element.get("type") not in ELEMENTS:
                raise ThemeSerializeError(f"tipo de elemento desconhecido: {element.get('type')!r}")


def serialize_file(source: str, file: dict) -> bytes:
    """
    O conteúdo de um include com as mudanças de *file*:

    - `names`: posição em `placed_elements` -> texto do atributo `name`;
    - `edits`: posição em `placed_elements` -> propriedade -> valor;
    - `variables`: posição em `variable_nodes` -> texto;
    - `removed`: posições em `placed_elements`;
    - `added`: chave -> elemento novo, com a posição do bloco em `view_containers`;
    - `newVariables`: chave -> variável nova, com a posição do bloco em `variable_containers`.
    """
    source_bytes, root = _read_source(source)
    changes = _file_changes(root, file, is_theme=False)
    if not changes:
        return source_bytes
    bom, patcher = open_patcher(source)
    _patch_file(patcher, changes)
    result = encode_source(bom + patcher.text())
    _verify_file(root, changes, result, is_theme=False)
    return result


def place_ids(source: str, file: dict, is_theme: bool) -> Ids:
    """
    Quem é cada um dos `placed_elements` e dos `variable_nodes` do arquivo já com
    as mudanças: a posição no original, ou a chave de um novo.
    """
    _, root = _read_source(source)
    return _changed_tree(root, _file_changes(root, file, is_theme), is_theme)[1]


def _read_source(source: str):
    try:
        source_bytes = encode_source(source)
        root = parse_root(source_bytes)
    except (AttributeError, TypeError, LookupError, UnicodeError, XmlInputError) as exc:
        raise ThemeSerializeError(f"o texto original não pode ser lido: {exc}") from exc
    if root.tag != "theme":
        raise ThemeSerializeError(f"a raiz é <{root.tag}>, e não <theme>")
    return source_bytes, root


def open_patcher(source: str) -> tuple[str, SourcePatcher]:
    bom = _BOM if source.startswith(_BOM) else ""
    return bom, SourcePatcher(source.removeprefix(_BOM))


def _patch_file(patcher: SourcePatcher, changes: _FileChanges) -> None:
    for ref, texts in changes.texts.items():
        patcher.set(ref, texts)
    for ref, text in changes.variables.items():
        patcher.set_text(ref, text)
    for ref in changes.removed:
        patcher.remove(ref)
    variables: dict[int, list] = {}
    for _, container, name, text in changes.new_variables:
        variables.setdefault(container, []).append((name, text))
    for container, added in variables.items():
        patcher.add_variables(added, container)
    blocks: dict[int, dict[str, list]] = {}
    for _, container, view, tag, name, children in changes.added:
        blocks.setdefault(container, {}).setdefault(view, []).append((tag, name, children))
    for container, views in blocks.items():
        patcher.add(views, container)


def _file_changes(root, file: dict, is_theme: bool) -> _FileChanges:
    refs = {node: ref for ref, node in enumerate(root.iter("*"))}
    # Vem de JSON: a posição que é chave de um objeto é texto.
    placed = {str(position): node for position, node in enumerate(placed_elements(root, is_theme))}
    try:
        removed = {placed[str(position)] for position in file.get("removed") or []}
    except (KeyError, TypeError) as exc:
        raise ThemeSerializeError("um elemento removido não corresponde ao arquivo") from exc
    texts = _placed_changes(refs, placed, file.get("edits") or {}, removed)
    for position, name in (file.get("names") or {}).items():
        node = placed.get(position)
        if node is None or not isinstance(name, str) or not split_names(name):
            raise ThemeSerializeError(f"o nome do elemento {position} não corresponde ao arquivo")
        if node not in removed and name != node.get("name", ""):
            texts.setdefault(refs[node], {})[NAME] = name
    return _FileChanges(
        texts=texts,
        variables=_variable_changes(root, refs, file.get("variables") or {}),
        removed={refs[node] for node in removed},
        added=_added_elements(root, refs, file.get("added") or {}, is_theme),
        new_variables=_new_variables(root, refs, file.get("newVariables") or {}),
    )


def is_variable_name(name) -> bool:
    """Um nome que serve de tag; `system.` é do ES-DE."""
    return isinstance(name, str) and bool(_VARIABLE_NAME.fullmatch(name)) and not name.startswith("system.")


def _new_variables(root, refs: dict, added: dict[str, dict]) -> list:
    containers = dict(enumerate(variable_containers(root)))
    found = []
    for key, variable in added.items():
        try:
            container, name, text = refs[containers[variable["container"]]], variable["name"], variable["text"]
        except (KeyError, TypeError) as exc:
            raise ThemeSerializeError(f"a variável nova {key} não tem um destino no arquivo") from exc
        if not is_variable_name(name):
            raise ThemeSerializeError(f"{name!r} não serve de nome para uma variável")
        if not isinstance(text, str) or is_empty(text):
            raise ThemeSerializeError(f"a variável {name} não pode ficar sem valor")
        found.append((key, container, name, text.strip()))
    return found


def _variable_changes(root, refs: dict, edits: dict[str, str]) -> dict[int, str]:
    """`ref` da variável -> texto novo, só das que mudam."""
    nodes = {str(position): node for position, node in enumerate(variable_nodes(root))}
    changes = {}
    for position, text in edits.items():
        if (node := nodes.get(position)) is None or not isinstance(text, str):
            raise ThemeSerializeError(f"a edição da variável {position} não corresponde ao arquivo")
        if is_empty(text):
            raise ThemeSerializeError(f"a variável {node.tag} não pode ficar sem valor")
        if text.strip() != (node.text or "").strip():
            changes[refs[node]] = text.strip()
    return changes


def _placed_changes(refs: dict, placed: dict[str, object], edits: dict[str, dict[str, object]],
                    removed: set) -> dict[int, dict[str, str | None]]:
    """Só o que muda, e só nos elementos que ficam."""
    changes = {}
    for position, properties in edits.items():
        try:
            node = placed[position]
            definitions = {p.name: p for p in ELEMENTS[node.tag].properties}
            element = {"type": node.tag, "name": node.get("name", ""), "properties": dict(properties)}
        except (KeyError, TypeError, ValueError) as exc:
            raise ThemeSerializeError(f"a edição do elemento {position} não corresponde ao arquivo") from exc
        if node in removed:
            continue
        _check_properties(element)
        texts = _property_texts(element)
        current = {child.tag: child.text or "" for child in child_elements(node)}
        found = {name: texts.get(name) for name, value in properties.items()
                 if not _is_written(value, current.get(name), definitions[name])}
        if found:
            changes[refs[node]] = found
    return changes


def _added_elements(root, refs: dict, added: dict[str, dict], is_theme: bool) -> list:
    containers = dict(enumerate(view_containers(root)))
    if is_theme:
        del containers[0]       # a parte principal do theme.xml está em `views`
    found = []
    for key, element in added.items():
        try:
            container = refs[containers[element["container"]]]
            tag, name, view, properties = (element[field] for field in ("type", "name", "view", "properties"))
            fits = view in ELEMENTS[tag].views and split_names(name) and isinstance(properties, dict)
        except (KeyError, TypeError) as exc:
            raise ThemeSerializeError(f"o elemento novo {key} não tem um destino no arquivo") from exc
        if not fits:
            raise ThemeSerializeError(f"<{tag}> não pode ser criado na view {view}")
        _check_properties(element)
        found.append((key, container, view, tag, name, _new_children(element)))
    return found


def read_base(element_type: str, base: list[Child]) -> dict[str, object]:
    """Os valores que o editor entende em *base*; repetida, vale a última."""
    definitions = {definition.name: definition for definition in ELEMENTS[element_type].properties}
    values = {}
    for tag, text, _ in base:
        if tag in definitions:
            values.pop(tag, None)
            try:
                values[tag] = limit_to_range(parse_value(text, definitions[tag]), definitions[tag])
            except InvalidValueError:
                pass        # como `${tamanho}` em um número: só o texto vale
    return values


def _new_children(element: dict) -> list[Child]:
    """
    Os filhos de um elemento novo. Um elemento movido ou copiado tem `base`, o
    texto que veio do tema: ele só muda onde a propriedade mudou depois.
    """
    texts = _property_texts(element)
    try:
        base = [(str(tag), str(text), {str(k): str(v) for k, v in attributes.items()})
                for tag, text, attributes in element.get("base") or []]
    except (AttributeError, TypeError, ValueError) as exc:
        raise ThemeSerializeError(f"<{element['type']}>: texto original inválido") from exc
    values, last = read_base(element["type"], base), {tag: index for index, (tag, _, _) in enumerate(base)}
    children = []
    for index, (tag, text, attributes) in enumerate(base):
        value = element["properties"].get(tag)
        if tag in values and is_empty(value) or tag in element["properties"] and is_empty(value):
            continue                                    # apagada depois
        if index == last[tag] and tag in texts and not (tag in values and _same(values[tag], value)):
            text = texts[tag]
        children.append((tag, text, attributes))
    return children + [(name, text, {}) for name, text in texts.items() if name not in last]


def _check_properties(element: dict) -> None:
    known = {definition.name for definition in ELEMENTS[element["type"]].properties}
    if unknown := element["properties"].keys() - known:
        raise ThemeSerializeError(f"<{element['type']}> não tem a propriedade {', '.join(sorted(unknown))}")


def _is_written(value, text: str | None, definition) -> bool:
    """O arquivo já diz isso, talvez escrito de outro jeito: fica como o autor escreveu."""
    if text is None or is_empty(value):
        return text is None and is_empty(value)
    try:
        return _same(parse_value(text, definition), value)
    except InvalidValueError:
        return False


def _changed_tree(root, changes: _FileChanges, is_theme: bool) -> tuple[object, Ids]:
    """A árvore que o arquivo tem que ter depois das mudanças, e a chave de cada parte dela."""
    tree = deepcopy(root)
    nodes = list(tree.iter("*"))
    keys: dict[object, int | str] = {node: place for place, node in enumerate(placed_elements(tree, is_theme))}
    keys |= {node: place for place, node in enumerate(variable_nodes(tree))}
    for ref, texts in changes.texts.items():
        for tag, text in texts.items():
            if tag == NAME:
                nodes[ref].set("name", text)
                continue
            existing = nodes[ref].findall(tag)
            if text is None:
                for child in existing:
                    nodes[ref].remove(child)
            else:
                child = existing[-1] if existing else etree.SubElement(nodes[ref], tag)
                child.text = text
    for ref, text in changes.variables.items():
        nodes[ref].text = text
    for key, container, name, text in changes.new_variables:
        blocks = nodes[container].findall("variables")
        if not blocks:
            blocks = [etree.Element("variables")]
            nodes[container].insert(0, blocks[0])
        variable = etree.SubElement(blocks[-1], name)
        try:
            variable.text = text
        except ValueError as exc:   # caractere que o XML não permite
            raise ThemeSerializeError(f"texto que não pode ser gravado em XML: {exc}") from exc
        keys[variable] = key
    for key, container, view_name, tag, name, children in changes.added:
        views = [view for view in nodes[container].findall("view")
                 if split_names(view.get("name", "")) == [view_name]]
        try:
            view = views[-1] if views else etree.SubElement(nodes[container], "view", name=view_name)
            element = etree.SubElement(view, tag, name=name)
            for prop, text, attributes in children:
                etree.SubElement(element, prop, attributes).text = text
        except ValueError as exc:   # caractere que o XML não permite
            raise ThemeSerializeError(f"texto que não pode ser gravado em XML: {exc}") from exc
        keys[element] = key
    for ref in changes.removed:
        nodes[ref].getparent().remove(nodes[ref])
    return tree, ([keys[node] for node in placed_elements(tree, is_theme)],
                  [keys[node] for node in variable_nodes(tree)])


def _verify_file(root, changes: _FileChanges, result: bytes, is_theme: bool) -> None:
    """Relê o resultado: as mudanças estão lá e nada mais mudou."""
    def shape(node, is_root: bool = False):
        # As <view> diretas do theme.xml são do modelo: quem confere é `_verify`.
        children = [child for child in child_elements(node) if not (is_root and is_theme and child.tag == "view")]
        return node.tag, dict(node.attrib), (node.text or "").strip(), [shape(child) for child in children]

    try:
        found = parse_root(result)
    except XmlInputError as exc:
        raise ThemeSerializeError(f"a gravação foi cancelada: {exc}") from exc
    expected, _ = _changed_tree(root, changes, is_theme)
    if shape(expected, True) != shape(found, True):
        raise ThemeSerializeError("a gravação foi cancelada: o resultado não corresponde ao que está na tela")


def _property_texts(element: dict, only: set[str] | None = None) -> dict[str, str]:
    """
    Propriedade -> texto do XML, sem as que não têm valor.

    Com *only*, confere e devolve só essas. Propriedades fora do schema
    ficam de fora: o ES-DE não as aceitaria.
    """
    texts, problems = {}, []
    for prop_def in ELEMENTS[element["type"]].properties:
        value = element["properties"].get(prop_def.name)
        if is_empty(value) or (only is not None and prop_def.name not in only):
            continue
        if problem := value_problem(value, prop_def):
            problems.append(f"<{prop_def.name}> de <{element['type']} name=\"{element['name']}\">: {problem}")
        else:
            texts[prop_def.name] = format_value(value, prop_def)
    if problems:
        raise ThemeSerializeError("; ".join(problems))
    return texts


def _build_new(model: dict) -> bytes:
    root = etree.Element("theme")
    try:
        if variables := model.get("variables") or {}:
            variables_node = etree.SubElement(root, "variables")
            for name, value in variables.items():
                etree.SubElement(variables_node, name).text = str(value)

        for view_name, elements in model["views"].items():
            if not elements:
                continue
            view_node = etree.SubElement(root, "view", name=view_name)
            for element in elements:
                element_node = etree.SubElement(view_node, element["type"], name=element["name"])
                for name, text, attributes in _new_children(element):
                    etree.SubElement(element_node, name, attributes).text = text
    except ValueError as exc:   # caractere que o XML não permite
        raise ThemeSerializeError(f"texto que não pode ser gravado em XML: {exc}") from exc

    return etree.tostring(root, pretty_print=True, xml_declaration=False, encoding="UTF-8")


def _patch_source(model: dict) -> bytes:
    try:
        source_bytes = encode_source(model["source"])
        baseline = parse_theme_xml(source_bytes)
    except (AttributeError, TypeError, LookupError, UnicodeError, ThemeParseError) as exc:
        raise ThemeSerializeError(f"o texto original do tema não pode ser lido: {exc}") from exc

    if (model.get("variables") or {}) != baseline["variables"]:
        raise ThemeSerializeError("alterar as variáveis de um tema importado ainda não é suportado")

    states, added = {}, {}
    for view_name, elements in model["views"].items():
        originals = {element["ref"]: element for element in baseline["views"].get(view_name, [])}
        states.update({(view_name, ref): None for ref in originals})   # até prova em contrário, removido
        for element in elements:
            ref = element.get("ref")
            if ref is None:
                added.setdefault(view_name, []).append(
                    (element["type"], element["name"], _new_children(element))
                )
                continue
            original = originals.get(ref)
            if (original is None or states[view_name, ref] is not None
                    or original["type"] != element["type"] or not split_names(element["name"])):
                raise ThemeSerializeError(
                    f"<{element['type']} name=\"{element['name']}\"> não corresponde ao arquivo importado"
                )
            states[view_name, ref] = _changes(original, element)
            if original["name"] != element["name"]:
                states[view_name, ref][NAME] = element["name"]

    root = parse_root(source_bytes)
    theme_file = (model.get("files") or {}).get("theme.xml") or {}
    changes = _file_changes(root, theme_file, is_theme=True)

    if not added and not changes and not any(state is None or state for state in states.values()):
        return source_bytes

    bom, patcher = open_patcher(model["source"])
    patcher.update(states)
    patcher.add(added)
    _patch_file(patcher, changes)
    result = encode_source(bom + patcher.text())
    _verify(model, result)
    _verify_file(root, changes, result, is_theme=True)
    return result


def _changes(original: dict, element: dict) -> dict[str, str | None]:
    before, after = original["properties"], element["properties"]
    edited = {name for name in {*before, *after} if not _same(before.get(name), after.get(name))}
    if not edited:
        return {}
    old, new = _property_texts(original), _property_texts(element, only=edited)
    names = [p.name for p in ELEMENTS[element["type"]].properties if p.name in edited]
    return {name: new.get(name) for name in names if new.get(name) != old.get(name)}


def _same(a, b) -> bool:
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        return list(a) == list(b)
    return a == b or (is_empty(a) and is_empty(b))


def _content(model: dict) -> Counter:
    """O que o tema mostra, sem depender da ordem nem do que é default."""
    found = Counter()
    for view_name, elements in model["views"].items():
        for element in elements:
            defaults = {p.name: format_value(p.default, p) for p in ELEMENTS[element["type"]].properties
                        if not is_empty(p.default)}
            texts = {name: text.strip() for name, text in _property_texts(element).items()}
            found[view_name, element["type"], element["name"],
                  tuple(sorted({**defaults, **texts}.items()))] += 1
    return found


def _verify(model: dict, result: bytes) -> None:
    """Lê o resultado de novo: melhor recusar do que entregar um tema errado."""
    try:
        if _content(parse_theme_xml(result)) == _content(model):
            return
        cause = "o resultado não corresponde ao que está na tela"
    except ThemeParseError as exc:
        cause = str(exc)
    raise ThemeSerializeError(f"a gravação foi cancelada: {cause}")
