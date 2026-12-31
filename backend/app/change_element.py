"""
Changes to a whole element: its name, and its place in the theme.

Nothing is written here: the result is another model, which the page puts in the
history like any edit.
"""

import posixpath
import re
from collections.abc import Callable
from copy import deepcopy
from typing import NamedTuple

from .compose import OPTION_BLOCKS, THEME_FILE, VIEWS, refusals
from .schema.es_de_elements import ELEMENTS, PropType
from .serializer import read_base
from .theme_folder import compose_model, theme_sources, to_compose
from .xml_input import child_elements, encode_source, parse_root, placed_elements, split_names

_NAME = re.compile(r"""[^\s,<>&"'\x00-\x1f]+""")


class ChangeError(Exception):
    pass


# ── Name ─────────────────────────────────────────────────────────────────


def rename_element(model: dict, view: str, element_type: str, old: str, new: str) -> dict:
    """
    Changes the name in all definitions of the element, also in variants and files
    that are not on the screen: ES-DE joins them by view, type and name. The same
    name in the other view is another element, unless one block defines both.
    """
    if not _NAME.fullmatch(new):
        raise ChangeError("the name cannot be empty or contain a space, a comma, quotes, <, > or &")
    model = deepcopy(model)
    definitions = _named(model, element_type)
    views = {view}
    for _ in VIEWS:                     # a shared block can bring another view, and that view another block
        views.update(*(each.views for each in definitions if old in split_names(each.name) and each.views & views))
    for each in definitions:
        if new in split_names(each.name) and (taken := each.views & views):
            raise ChangeError(f'the {min(taken)} view already has a <{element_type}> with the name "{new}"')
    counts: dict[str, int] = {}
    for each in definitions:
        if old in split_names(each.name) and each.views & views:
            # Only the name changes: `a, b` keeps its punctuation.
            each.set_name(re.sub(rf"(?<![^\s,]){re.escape(old)}(?![^\s,])", lambda _: new, each.name))
            counts[each.file] = counts.get(each.file, 0) + 1
    if not counts:
        raise ChangeError(f'the {view} view has no <{element_type}> with the name "{old}"')
    return {"model": model, "files": counts}


class _Definition(NamedTuple):
    file: str
    name: str
    views: set[str]
    set_name: Callable[[str], None]


def _named(model: dict, element_type: str) -> list[_Definition]:
    """Each definition of the type in the theme, with its current name."""
    # `<view name="system, gamelist">` gives an element to both views, with the same `ref`.
    shared: dict[int, set[str]] = {}
    for view, elements in model["views"].items():
        for element in elements:
            if element.get("ref") is not None:
                shared.setdefault(element["ref"], set()).add(view)
    found = [_Definition(THEME_FILE, element["name"], shared.get(element.get("ref"), {view}), _setter(element, "name"))
             for view, elements in model["views"].items() for element in elements if element["type"] == element_type]
    files = model.setdefault("files", {})
    if model.get("folder"):
        sources = theme_sources(model)
    else:
        sources = {THEME_FILE: model.get("source") or "<theme/>"}
    for file, source in sources.items():
        entry = files.get(file) or {}
        for element in (entry.get("added") or {}).values():
            if element["type"] == element_type:
                found.append(_Definition(file, element["name"], {element["view"]}, _setter(element, "name")))
        removed = {str(place) for place in entry.get("removed") or []}
        for place, node in enumerate(placed_elements(parse_root(encode_source(source)), file == THEME_FILE)):
            if node.tag == element_type and str(place) not in removed:
                name = (entry.get("names") or {}).get(str(place), node.get("name", ""))
                found.append(_Definition(file, name, set(split_names(node.getparent().get("name", ""))),
                                         _place_setter(files, file, source, str(place), node.get("name", ""))))
    return found


def _setter(target: dict, key: str):
    return lambda value: target.__setitem__(key, value)


def _place_setter(files: dict, file: str, source: str, place: str, original: str):
    def set_name(name: str) -> None:
        names = file_entry(files, file, source).setdefault("names", {})
        names[place] = name
        if name == original:            # back to the name in the file
            del names[place]
    return set_name


def file_entry(files: dict, file: str, source: str) -> dict:
    return files.setdefault(file, {"edits": {}} if file == THEME_FILE else {"source": source, "edits": {}})


# ── Place ────────────────────────────────────────────────────────────────


def move_element(model: dict, options: dict[str, str], view: str, element_type: str, name: str,
                 destination: tuple[str, int], copy: bool, to_view: str = "") -> dict:
    """
    Joins in *destination* (file, block) the definitions that the element has with
    these options. Without *copy*, they leave the place where they were; with it, the
    new element gets another name, and goes to *to_view* if it is given.

    `changed` tells which properties got another value, for example because a
    variable has another value in the new place.
    """
    original = model
    model = deepcopy(model)
    before = compose_model(model, options)
    definitions = before["definitions"]
    if (view, element_type, name) not in definitions:
        raise ChangeError(f'the element "{name}" is not on the screen')
    if copy and to_view and to_view not in ELEMENTS[element_type].views:
        raise ChangeError(f"the {to_view} view cannot have a <{element_type}>")
    is_active = _is_in(before["destinations"], destination)
    if not is_active and not _is_in(before["otherDestinations"], destination):
        raise ChangeError("the chosen place does not exist in the theme")

    # A block `<view name="system, gamelist">` defines the element in both.
    here = {id(node) for where, node in definitions[view, element_type, name] if where["ref"] is None}
    views = [view] + [other for other in VIEWS if other != view and not copy
                      and any(id(node) in here for _, node in definitions.get((other, element_type, name), []))]
    moved = {each: definitions[each, element_type, name] for each in views}
    if any(where["ref"] is None and where["place"] is None for found in moved.values() for where, _ in found):
        raise ChangeError("the element is in a file that the editor cannot write")

    new_name = _free_name(model, element_type, name) if copy else name
    files = model.setdefault("files", {})
    if not copy:
        _take_out(model, before, moved, name)
    file, container = destination
    source = before["files"].get(file, "")
    leaving = {id(node) for found in moved.values() for _, node in found} if not copy else set()
    for each in views:
        there = to_view if copy and to_view else each
        _check_free(before, there, element_type, new_name, destination, is_active, leaving)
        base = _merged(moved[each], element_type, file)
        element = {"type": element_type, "name": new_name, "properties": read_base(element_type, base), "base": base}
        if (file, container) == (THEME_FILE, 0):
            model["views"][there].append(element)
        else:
            added = file_entry(files, file, source).setdefault("added", {})
            number = 1
            while f"new{number}" in added:
                number += 1
            added[f"new{number}"] = {"container": container, "view": there, **element}

    after = compose_model(model, options)       # also checks that it can be written
    # The new place is read earlier, or with other options: a variable may have no value there.
    choice = options | _options_of(before["containers"][destination])
    if causes := refusals(*to_compose(model, choice)):
        known = {_without_file(cause) for cause in refusals(*to_compose(original, choice))}
        if new := [cause for cause in causes if _without_file(cause) not in known]:
            raise ChangeError(f"ES-DE would reject the theme with the element in this place. Cause: {new[0]}")
    changed = [prop for each in views for prop in _differences(
        before, after, (each, name), (to_view if copy and to_view else each, new_name), element_type)]
    return {"model": model, "name": new_name, "active": is_active,
            "changed": sorted(set(changed)) if is_active else []}


def _options_of(container) -> dict[str, str]:
    """The options with which ES-DE reads the block."""
    around = [container, *container.iterancestors()]
    names = {node.tag: split_names(node.get("name", "")) for node in around if node.tag in OPTION_BLOCKS}
    return {tag: found[0] for tag, found in names.items() if found and found[0] != "all"}


def _without_file(cause: str) -> str:
    return cause.partition(": ")[2]


def _is_in(destinations: list[dict], destination: tuple[str, int]) -> bool:
    return any((each["file"], each["container"]) == destination for each in destinations)


def _free_name(model: dict, element_type: str, name: str) -> str:
    taken = {each for definition in _named(deepcopy(model), element_type)
             for each in split_names(definition.name)}
    stem, number = name.rstrip("0123456789") or name, 2
    while f"{stem}{number}" in taken:
        number += 1
    return f"{stem}{number}"


def _take_out(model: dict, before: dict, moved: dict, name: str) -> None:
    for view, found in moved.items():
        gone = set()
        for where, node in found:
            # `name="a, b"` is one piece of text for two elements: only one of them leaves.
            rest = ", ".join(each for each in split_names(node.get("name", "")) if each != name)
            if where["ref"] is not None:
                index = before["indexOf"][view][where["ref"]]
                if rest:
                    model["views"][view][index]["name"] = rest
                else:
                    gone.add(index)
                continue
            file, place = where["file"], where["place"]
            entry = file_entry(model["files"], file, before["files"].get(file, ""))
            if place in (entry.get("added") or {}):
                if rest:
                    entry["added"][place]["name"] = rest
                else:
                    del entry["added"][place]
            elif rest:
                entry.setdefault("names", {})[str(place)] = rest
            elif isinstance(place, int) and place not in entry.setdefault("removed", []):
                entry["removed"].append(place)
        model["views"][view] = [each for index, each in enumerate(model["views"][view]) if index not in gone]


def _check_free(before: dict, view: str, element_type: str, name: str, destination: tuple[str, int],
                is_active: bool, leaving: set[int]) -> None:
    """The destination must not have the element yet, nor a second one of a type that allows only one."""
    is_single = ELEMENTS[element_type].instances_per_view == "single"
    if is_active:
        used = [node for (other, tag, _), found in before["definitions"].items()
                if (other, tag) == (view, element_type) for _, node in found]
    else:
        used = [node for parent in before["containers"][destination].findall("view")
                if view in split_names(parent.get("name", "")) for node in parent.findall(element_type)]
    for node in used:
        if id(node) not in leaving and (is_single or name in split_names(node.get("name", ""))):
            raise ChangeError(f"the chosen place already has a <{element_type}>" + ("" if is_single else f' "{name}"'))


def _merged(found: list[tuple[dict, object]], element_type: str, target: str) -> list:
    """The properties of all definitions, as they are written, in the order in which ES-DE reads them."""
    children = [[child.tag, _rebase(child, element_type, where["file"], target), dict(child.attrib)]
                for where, node in found for child in child_elements(node) if (child.text or "").strip()]
    result = []
    for index, child in enumerate(children):
        # A property with ${system....} may not apply to all systems: the previous one stays.
        replaced = any(later[0] == child[0] and later[2] == child[2] and "${system." not in later[1]
                       for later in children[index + 1:])
        if not replaced:
            result.append(child)
    return result


def _rebase(child, element_type: str, file: str, target: str) -> str:
    """A `./` path starts at the file in which it is written."""
    text = child.text.strip()
    definition = next((each for each in ELEMENTS[element_type].properties if each.name == child.tag), None)
    is_path = definition is None or definition.type == PropType.PATH
    start = posixpath.relpath(posixpath.dirname(file) or ".", posixpath.dirname(target) or ".")
    if start == "." or not is_path or not text.startswith("./"):
        return text
    path = f"{start}/{text.removeprefix('./')}"
    if "${" not in path:                # with a variable, `${x}/..` cannot be simplified
        path = posixpath.normpath(path)
    return f"./{path}"          # also `./../a.png`: ES-DE does not find `../a.png`


def _differences(before: dict, after: dict, old: tuple[str, str], new: tuple[str, str], element_type: str) -> list[str]:
    """*old* and *new* are the view and the name."""
    def shown(result: dict, view: str, name: str) -> dict:
        element = next((each for each in result["views"][view]
                        if (each["type"], each["name"]) == (element_type, name)), {})
        icons = {f"icon {key}": value for key, value in (element.get("icons") or {}).items()}
        return {**element.get("properties", {}), **icons}

    was, now = shown(before, *old), shown(after, *new)
    return [prop for prop in {**was, **now} if was.get(prop) != now.get(prop)]
