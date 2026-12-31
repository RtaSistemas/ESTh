"""
Serializer: internal model -> theme.xml (ES-DE).

- Imported theme (the model has `source`): changes only what was edited in the
  original text (source_patch.py) and checks the result before it returns it.
- Theme created in the editor: makes the complete XML, indented.
- Another theme file (`serialize_file`): also only the changes, by the position of
  each element, variable or block in the original.

An invalid value prevents the write, and the message tells which one it is.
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
    XML_SPACE,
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
Ids = tuple[list[int | str], list[int | str]]       # of the elements and of the variables


class ThemeSerializeError(Exception):
    pass


@dataclass
class _FileChanges:
    """The changes of a file outside the model, by the `ref` of each node in the original."""

    texts: dict[int, dict[str, str | None]]     # element -> property -> text; None = remove
    variables: dict[int, str]
    removed: set[int]
    # (key, `ref` of the block, view, type, name, children)
    added: list[tuple[str, int, str, str, str, list[Child]]]
    # (key, `ref` of the block, name, text)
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
        raise ThemeSerializeError("the model has no list of elements for each view")
    for elements in views.values():
        for element in elements:
            if not (isinstance(element, dict) and isinstance(element.get("name"), str)
                    and isinstance(element.get("properties"), dict)):
                raise ThemeSerializeError("the model has an element without a name or without properties")
            if element.get("type") not in ELEMENTS:
                raise ThemeSerializeError(f"unknown element type: {element.get('type')!r}")


def serialize_file(source: str, file: dict) -> bytes:
    """
    The content of an include with the changes of *file*:

    - `names`: position in `placed_elements` -> text of the `name` attribute;
    - `edits`: position in `placed_elements` -> property -> value;
    - `variables`: position in `variable_nodes` -> text;
    - `removed`: positions in `placed_elements`;
    - `added`: key -> new element, with the position of the block in `view_containers`;
    - `newVariables`: key -> new variable, with the position of the block in `variable_containers`.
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
    What each of the `placed_elements` and `variable_nodes` is in the file that already
    has the changes: the position in the original, or the key of a new one.
    """
    _, root = _read_source(source)
    return _changed_tree(root, _file_changes(root, file, is_theme), is_theme)[1]


def _read_source(source: str):
    try:
        source_bytes = encode_source(source)
        root = parse_root(source_bytes)
    except (AttributeError, TypeError, LookupError, UnicodeError, XmlInputError) as exc:
        raise ThemeSerializeError(f"cannot read the original text: {exc}") from exc
    if root.tag != "theme":
        raise ThemeSerializeError(f"the root is <{root.tag}>, not <theme>")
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
    # It comes from JSON: a position used as an object key is a text.
    placed = {str(position): node for position, node in enumerate(placed_elements(root, is_theme))}
    try:
        removed = {placed[str(position)] for position in file.get("removed") or []}
    except (KeyError, TypeError) as exc:
        raise ThemeSerializeError("a removed element does not match the file") from exc
    texts = _placed_changes(refs, placed, file.get("edits") or {}, removed)
    for position, name in (file.get("names") or {}).items():
        node = placed.get(position)
        if node is None or not isinstance(name, str) or not split_names(name):
            raise ThemeSerializeError(f"the name of the element {position} does not match the file")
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
    """A name that is valid as a tag; `system.` belongs to ES-DE."""
    return isinstance(name, str) and bool(_VARIABLE_NAME.fullmatch(name)) and not name.startswith("system.")


def _new_variables(root, refs: dict, added: dict[str, dict]) -> list:
    containers = dict(enumerate(variable_containers(root)))
    found = []
    for key, variable in added.items():
        try:
            container, name, text = refs[containers[variable["container"]]], variable["name"], variable["text"]
        except (KeyError, TypeError) as exc:
            raise ThemeSerializeError(f"the new variable {key} has no destination in the file") from exc
        if not is_variable_name(name):
            raise ThemeSerializeError(f"{name!r} is not a valid name for a variable")
        if not isinstance(text, str) or is_empty(text):
            raise ThemeSerializeError(f"the variable {name} cannot be without a value")
        found.append((key, container, name, text.strip(XML_SPACE)))
    return found


def _variable_changes(root, refs: dict, edits: dict[str, str]) -> dict[int, str]:
    """`ref` of the variable -> new text, only of those that change."""
    nodes = {str(position): node for position, node in enumerate(variable_nodes(root))}
    changes = {}
    for position, text in edits.items():
        if (node := nodes.get(position)) is None or not isinstance(text, str):
            raise ThemeSerializeError(f"the edit of the variable {position} does not match the file")
        if is_empty(text):
            raise ThemeSerializeError(f"the variable {node.tag} cannot be without a value")
        if text.strip(XML_SPACE) != (node.text or "").strip(XML_SPACE):
            changes[refs[node]] = text.strip(XML_SPACE)
    return changes


def _placed_changes(refs: dict, placed: dict[str, object], edits: dict[str, dict[str, object]],
                    removed: set) -> dict[int, dict[str, str | None]]:
    """Only what changes, and only in the elements that stay."""
    changes = {}
    for position, properties in edits.items():
        try:
            node = placed[position]
            definitions = {p.name: p for p in ELEMENTS[node.tag].properties}
            element = {"type": node.tag, "name": node.get("name", ""), "properties": dict(properties)}
        except (KeyError, TypeError, ValueError) as exc:
            raise ThemeSerializeError(f"the edit of the element {position} does not match the file") from exc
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
        del containers[0]       # the main part of theme.xml is in `views`
    found = []
    for key, element in added.items():
        try:
            container = refs[containers[element["container"]]]
            tag, name, view, properties = (element[field] for field in ("type", "name", "view", "properties"))
            fits = view in ELEMENTS[tag].views and split_names(name) and isinstance(properties, dict)
        except (KeyError, TypeError) as exc:
            raise ThemeSerializeError(f"the new element {key} has no destination in the file") from exc
        if not fits:
            raise ThemeSerializeError(f"<{tag}> cannot be created in the view {view}")
        _check_properties(element)
        found.append((key, container, view, tag, name, _new_children(element)))
    return found


def read_base(element_type: str, base: list[Child]) -> dict[str, object]:
    """The values that the editor understands in *base*; if repeated, the last one counts."""
    definitions = {definition.name: definition for definition in ELEMENTS[element_type].properties}
    values = {}
    for tag, text, _ in base:
        if tag in definitions:
            values.pop(tag, None)
            try:
                values[tag] = limit_to_range(parse_value(text, definitions[tag]), definitions[tag])
            except InvalidValueError:
                pass        # such as `${size}` in a number: only the text counts
    return values


def _new_children(element: dict) -> list[Child]:
    """
    The children of a new element. A moved or copied element has `base`, the text that
    came from the theme: it changes only where the property changed later.
    """
    texts = _property_texts(element)
    try:
        base = [(str(tag), str(text), {str(k): str(v) for k, v in attributes.items()})
                for tag, text, attributes in element.get("base") or []]
    except (AttributeError, TypeError, ValueError) as exc:
        raise ThemeSerializeError(f"<{element['type']}>: invalid original text") from exc
    values, last = read_base(element["type"], base), {tag: index for index, (tag, _, _) in enumerate(base)}
    children = []
    for index, (tag, text, attributes) in enumerate(base):
        value = element["properties"].get(tag)
        if tag in values and is_empty(value) or tag in element["properties"] and is_empty(value):
            continue                                    # deleted later
        if index == last[tag] and tag in texts and not (tag in values and _same(values[tag], value)):
            text = texts[tag]
        children.append((tag, text, attributes))
    return children + [(name, text, {}) for name, text in texts.items() if name not in last]


def _check_properties(element: dict) -> None:
    known = {definition.name for definition in ELEMENTS[element["type"]].properties}
    if unknown := element["properties"].keys() - known:
        raise ThemeSerializeError(f"<{element['type']}> does not have the property {', '.join(sorted(unknown))}")


def _is_written(value, text: str | None, definition) -> bool:
    """The file already says this, perhaps written in another way: it stays as the author wrote it."""
    if text is None or is_empty(value):
        return text is None and is_empty(value)
    try:
        return _same(parse_value(text, definition), value)
    except InvalidValueError:
        return False


def _changed_tree(root, changes: _FileChanges, is_theme: bool) -> tuple[object, Ids]:
    """The tree that the file must have after the changes, and the key of each part of it."""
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
        except ValueError as exc:   # a character that XML does not allow
            raise ThemeSerializeError(f"text that cannot be written in XML: {exc}") from exc
        keys[variable] = key
    for key, container, view_name, tag, name, children in changes.added:
        views = [view for view in nodes[container].findall("view")
                 if split_names(view.get("name", "")) == [view_name]]
        try:
            view = views[-1] if views else etree.SubElement(nodes[container], "view", name=view_name)
            element = etree.SubElement(view, tag, name=name)
            for prop, text, attributes in children:
                etree.SubElement(element, prop, attributes).text = text
        except ValueError as exc:   # a character that XML does not allow
            raise ThemeSerializeError(f"text that cannot be written in XML: {exc}") from exc
        keys[element] = key
    for ref in changes.removed:
        nodes[ref].getparent().remove(nodes[ref])
    return tree, ([keys[node] for node in placed_elements(tree, is_theme)],
                  [keys[node] for node in variable_nodes(tree)])


def _verify_file(root, changes: _FileChanges, result: bytes, is_theme: bool) -> None:
    """Reads the result again: the changes are there and nothing else changed."""
    def shape(node, is_root: bool = False):
        # The direct <view> blocks of theme.xml belong to the model: `_verify` checks them.
        children = [child for child in child_elements(node) if not (is_root and is_theme and child.tag == "view")]
        return node.tag, dict(node.attrib), (node.text or "").strip(XML_SPACE), [shape(child) for child in children]

    try:
        found = parse_root(result)
    except XmlInputError as exc:
        raise ThemeSerializeError(f"the save was canceled: {exc}") from exc
    expected, _ = _changed_tree(root, changes, is_theme)
    if shape(expected, True) != shape(found, True):
        raise ThemeSerializeError("the save was canceled: the result does not match what is on the screen")


def _property_texts(element: dict, only: set[str] | None = None) -> dict[str, str]:
    """
    Property -> XML text, without those that have no value.

    With *only*, checks and returns only these. Properties outside the schema are left
    out: ES-DE would not accept them.
    """
    texts, problems = {}, []
    for prop_def in ELEMENTS[element["type"]].properties:
        value = element["properties"].get(prop_def.name)
        if is_empty(value) or (only is not None and prop_def.name not in only):
            continue
        if problem := value_problem(value, prop_def):
            problems.append(f"<{prop_def.name}> of <{element['type']} name=\"{element['name']}\">: {problem}")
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
    except ValueError as exc:   # a character that XML does not allow
        raise ThemeSerializeError(f"text that cannot be written in XML: {exc}") from exc

    return etree.tostring(root, pretty_print=True, xml_declaration=False, encoding="UTF-8")


def _patch_source(model: dict) -> bytes:
    try:
        source_bytes = encode_source(model["source"])
        baseline = parse_theme_xml(source_bytes)
    except (AttributeError, TypeError, LookupError, UnicodeError, ThemeParseError) as exc:
        raise ThemeSerializeError(f"cannot read the original text of the theme: {exc}") from exc

    if (model.get("variables") or {}) != baseline["variables"]:
        raise ThemeSerializeError("changing the variables of an imported theme is not supported here")

    states, added = {}, {}
    for view_name, elements in model["views"].items():
        originals = {element["ref"]: element for element in baseline["views"].get(view_name, [])}
        states.update({(view_name, ref): None for ref in originals})   # removed, until shown otherwise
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
                    f"<{element['type']} name=\"{element['name']}\"> does not match the imported file"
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
    """What the theme shows, whatever the order or the defaults."""
    found = Counter()
    for view_name, elements in model["views"].items():
        for element in elements:
            defaults = {p.name: format_value(p.default, p) for p in ELEMENTS[element["type"]].properties
                        if not is_empty(p.default)}
            texts = {name: text.strip(XML_SPACE) for name, text in _property_texts(element).items()}
            found[view_name, element["type"], element["name"],
                  tuple(sorted({**defaults, **texts}.items()))] += 1
    return found


def _verify(model: dict, result: bytes) -> None:
    """Reads the result again: it is better to refuse than to deliver a wrong theme."""
    try:
        if _content(parse_theme_xml(result)) == _content(model):
            return
        cause = "the result does not match what is on the screen"
    except ThemeParseError as exc:
        cause = str(exc)
    raise ThemeSerializeError(f"the save was canceled: {cause}")
