"""
New variables, and the use of a variable in a property.

As in change_element.py, nothing is written here: the result is another model.

A variable without a value leaves the property empty, and ES-DE rejects the theme.
So each change is checked with each option of the theme before it is accepted.
"""

from copy import deepcopy

from .change_element import ChangeError, file_entry
from .compose import THEME_FILE, variable_gaps
from .schema.es_de_elements import ELEMENTS
from .serializer import is_variable_name
from .theme_folder import compose_model, theme_sources, written_files
from .values import InvalidValueError, parse_value, value_problem
from .xml_input import XML_SPACE, encode_source, parse_root, split_names, variable_containers, variable_nodes

_SHOWN_GAPS = 4


def create_variable(model: dict, options: dict[str, str], name: str, value: str, scope: str,
                    link: dict | None = None) -> dict:
    """
    Creates the variable *name*. With *scope* `colorScheme` or `fontSize`, it goes into
    each block of that type, with the same value, to be changed in each one.

    *link* tells the property that starts to use it: `view`, `type`, `name`,
    `property` and `target` (the same as in an edit on the screen).
    """
    if not is_variable_name(name):
        raise ChangeError("the name of a variable starts with a letter and has only letters without accents, numbers, _, - and dots")
    if not value.strip(XML_SPACE):
        raise ChangeError("the variable needs a value")
    model = deepcopy(model)
    if name in _defined_names(model):
        raise ChangeError(f'the theme already has a variable with the name "{name}"')
    before = compose_model(model, options)
    variable = {"name": name, "text": value.strip(XML_SPACE)}
    if scope == "theme":
        _add(model, THEME_FILE, "", 0, variable)
    else:
        file, source, containers = _scheme_blocks(model, before, scope)
        for container in containers:
            _add(model, file, source, container, variable)
        # An option without a block, or a file that is not always read: theme.xml has the value.
        if _gaps(model, options, name, None):
            _add(model, THEME_FILE, "", 0, variable)
    if gaps := _gaps(model, options, name, None):
        raise ChangeError(f"the variable, or another one that its value uses, would have no value with {_listed(gaps)}")
    if link:
        _link(model, before, link, name)
        _check(model, options, link, name)
    return {"model": model}


def use_variable(model: dict, options: dict[str, str], name: str, link: dict) -> dict:
    """The property of *link* gets the value of the variable *name*."""
    model = deepcopy(model)
    _link(model, compose_model(model, options), link, name)
    _check(model, options, link, name)
    return {"model": model}


def _defined_names(model: dict) -> set[str]:
    """The variables of the whole theme, also of files that are not on the screen."""
    names = {node.tag for source in theme_sources(model).values()
             for node in variable_nodes(parse_root(encode_source(source)))}
    return names | {variable["name"] for file in (model.get("files") or {}).values()
                    for variable in (file.get("newVariables") or {}).values()}


def _add(model: dict, file: str, source: str, container: int, variable: dict) -> None:
    added = file_entry(model.setdefault("files", {}), file, source).setdefault("newVariables", {})
    number = 1
    while f"new{number}" in added:
        number += 1
    added[f"new{number}"] = {"container": container, **variable}


def _scheme_blocks(model: dict, before: dict, tag: str) -> tuple[str, str, list[int]]:
    """The file with the *tag* blocks of the theme, and the position of those that cover all options in it."""
    chosen = before["selected"][tag]
    for file, source in {THEME_FILE: model.get("source") or "<theme/>", **before["files"]}.items():
        root = parse_root(encode_source(source))
        blocks = [(split_names(node.get("name", "")), position)
                  for position, node in enumerate(variable_containers(root))
                  if node.tag == tag and node.getparent() is root]
        if not any(chosen in names for names, _ in blocks):
            continue
        covered: set[str] = set()
        needed = []
        # First the blocks with fewer options: so each option can have its own value.
        for names, position in sorted(blocks, key=lambda block: len(block[0])):
            if not covered.issuperset(names):
                covered.update(names)
                needed.append(position)
        return file, source, sorted(needed)
    raise ChangeError(f"the theme has no <{tag}> blocks for the chosen options")


def _link(model: dict, before: dict, link: dict, name: str) -> None:
    try:
        target, prop = link["target"], link["property"]
        if prop not in {definition.name for definition in ELEMENTS[link["type"]].properties}:
            raise KeyError(prop)
        if "index" in target:
            properties = model["views"][link["view"]][target["index"]]["properties"]
        else:
            file, place = target["file"], str(target["place"])
            entry = file_entry(model.setdefault("files", {}), file, before["files"].get(file, ""))
            added = (entry.get("added") or {}).get(place)
            properties = added["properties"] if added else entry["edits"].setdefault(place, {})
    except (KeyError, IndexError, TypeError) as exc:
        raise ChangeError("the property is not in the theme") from exc
    properties[prop] = f"${{{name}}}"


def _check(model: dict, options: dict[str, str], link: dict, name: str) -> None:
    if gaps := _gaps(model, options, name, (link["type"], link["name"], link["property"])):
        raise ChangeError(f"the variable {name} has no value with {_listed(gaps)}, and ES-DE would reject the theme")
    after = compose_model(model, options)
    values = [each["value"] for each in after["variables"] if each["name"] == name]
    if not values:
        raise ChangeError(f"{name} is not a variable of the theme")
    definition = next(each for each in ELEMENTS[link["type"]].properties if each.name == link["property"])
    try:
        problem = value_problem(parse_value(values[-1], definition), definition)
    except InvalidValueError as exc:
        problem = str(exc)
    if problem:
        raise ChangeError(f"the value of the variable {name} is not correct for {definition.name}: {problem}")
    source = next((element["sources"].get(link["property"]) for element in after["views"][link["view"]]
                   if (element["type"], element["name"]) == (link["type"], link["name"])), None)
    if not source or source.get("raw") != f"${{{name}}}":
        raise ChangeError("another place of the theme defines this property later")


def _gaps(model: dict, options: dict[str, str], name: str, user: tuple[str, str, str] | None) -> list[str]:
    folder, theme_xml, files = written_files(model)
    return variable_gaps(folder, theme_xml, options, files, name, user)


def _listed(gaps: list[str]) -> str:
    rest = len(gaps) - _SHOWN_GAPS
    return ", ".join(gaps[:_SHOWN_GAPS]) + (f" and {rest} more" if rest > 0 else "")
