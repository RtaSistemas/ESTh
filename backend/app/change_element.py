"""
Mudanças em um elemento inteiro: nome, e lugar no tema.

Nada é gravado aqui: o resultado é outro modelo, que a tela põe no histórico
como qualquer edição.
"""

import posixpath
import re
from copy import deepcopy

from .compose import THEME_FILE, VIEWS
from .schema.es_de_elements import ELEMENTS, PropType
from .serializer import read_base
from .theme_folder import compose_model, theme_sources
from .xml_input import child_elements, encode_source, parse_root, placed_elements, split_names

_NAME = re.compile(r"""[^\s,<>&"'\x00-\x1f]+""")


class ChangeError(Exception):
    pass


# ── Nome ─────────────────────────────────────────────────────────────────


def rename_element(model: dict, element_type: str, old: str, new: str) -> dict:
    """
    Troca o nome em todas as definições do tema, também nas de variantes e
    arquivos que não estão na tela: é pelo tipo e nome que o ES-DE as junta.
    """
    if not _NAME.fullmatch(new):
        raise ChangeError("o nome não pode ficar vazio nem ter espaço, vírgula, aspas, <, > ou &")
    model = deepcopy(model)
    definitions = _named(model, element_type)
    if any(new in split_names(name) for _, name, _ in definitions):
        raise ChangeError(f'o tema já tem um <{element_type}> com o nome "{new}"')
    counts: dict[str, int] = {}
    for file, name, set_name in definitions:
        if old in split_names(name):
            # Só o nome muda: `a, b` continua com a mesma pontuação.
            set_name(re.sub(rf"(?<![^\s,]){re.escape(old)}(?![^\s,])", lambda _: new, name))
            counts[file] = counts.get(file, 0) + 1
    if not counts:
        raise ChangeError(f'o tema não tem um <{element_type}> com o nome "{old}"')
    return {"model": model, "files": counts}


def _named(model: dict, element_type: str) -> list[tuple]:
    """(arquivo, nome atual, função que troca o nome) de cada definição do tipo no tema."""
    found = [(THEME_FILE, element["name"], _setter(element, "name"))
             for elements in model["views"].values() for element in elements if element["type"] == element_type]
    files = model.setdefault("files", {})
    if model.get("folder"):
        sources = theme_sources(model)
    else:
        sources = {THEME_FILE: model.get("source") or "<theme/>"}
    for file, source in sources.items():
        entry = files.get(file) or {}
        for element in (entry.get("added") or {}).values():
            if element["type"] == element_type:
                found.append((file, element["name"], _setter(element, "name")))
        removed = {str(place) for place in entry.get("removed") or []}
        for place, node in enumerate(placed_elements(parse_root(encode_source(source)), file == THEME_FILE)):
            if node.tag == element_type and str(place) not in removed:
                name = (entry.get("names") or {}).get(str(place), node.get("name", ""))
                found.append((file, name, _place_setter(files, file, source, str(place), node.get("name", ""))))
    return found


def _setter(target: dict, key: str):
    return lambda value: target.__setitem__(key, value)


def _place_setter(files: dict, file: str, source: str, place: str, original: str):
    def set_name(name: str) -> None:
        names = file_entry(files, file, source).setdefault("names", {})
        names[place] = name
        if name == original:            # voltou ao nome do arquivo
            del names[place]
    return set_name


def file_entry(files: dict, file: str, source: str) -> dict:
    return files.setdefault(file, {"edits": {}} if file == THEME_FILE else {"source": source, "edits": {}})


# ── Lugar ────────────────────────────────────────────────────────────────


def move_element(model: dict, options: dict[str, str], view: str, element_type: str, name: str,
                 destination: tuple[str, int], copy: bool) -> dict:
    """
    Junta em *destination* (arquivo, bloco) as definições que o elemento tem com
    estas opções. Sem *copy*, elas saem de onde estavam; com ele, o elemento
    novo recebe outro nome.

    `changed` diz que propriedades ficaram com outro valor, por exemplo porque
    uma variável vale outra coisa no lugar novo.
    """
    model = deepcopy(model)
    before = compose_model(model, options)
    definitions = before["definitions"]
    if (view, element_type, name) not in definitions:
        raise ChangeError(f'o elemento "{name}" não está na tela')
    is_active = _is_in(before["destinations"], destination)
    if not is_active and not _is_in(before["otherDestinations"], destination):
        raise ChangeError("o lugar escolhido não existe no tema")

    # Um bloco `<view name="system, gamelist">` define o elemento nas duas.
    here = {id(node) for where, node in definitions[view, element_type, name] if where["ref"] is None}
    views = [view] + [other for other in VIEWS if other != view and not copy
                      and any(id(node) in here for _, node in definitions.get((other, element_type, name), []))]
    moved = {each: definitions[each, element_type, name] for each in views}
    if any(where["ref"] is None and where["place"] is None for found in moved.values() for where, _ in found):
        raise ChangeError("o elemento está em um arquivo que o editor não consegue gravar")

    new_name = _free_name(model, element_type, name) if copy else name
    files = model.setdefault("files", {})
    if not copy:
        _take_out(model, before, moved, name)
    file, container = destination
    source = before["files"].get(file, "")
    leaving = {id(node) for found in moved.values() for _, node in found} if not copy else set()
    for each in views:
        _check_free(before, each, element_type, new_name, destination, is_active, leaving)
        base = _merged(moved[each], element_type, file)
        element = {"type": element_type, "name": new_name, "properties": read_base(element_type, base), "base": base}
        if (file, container) == (THEME_FILE, 0):
            model["views"][each].append(element)
        else:
            added = file_entry(files, file, source).setdefault("added", {})
            number = 1
            while f"new{number}" in added:
                number += 1
            added[f"new{number}"] = {"container": container, "view": each, **element}

    after = compose_model(model, options)       # também confere se dá para gravar
    changed = [prop for each in views for prop in _differences(before, after, each, element_type, name, new_name)]
    return {"model": model, "name": new_name, "active": is_active,
            "changed": sorted(set(changed)) if is_active else []}


def _is_in(destinations: list[dict], destination: tuple[str, int]) -> bool:
    return any((each["file"], each["container"]) == destination for each in destinations)


def _free_name(model: dict, element_type: str, name: str) -> str:
    taken = {each for _, names, _ in _named(deepcopy(model), element_type) for each in split_names(names)}
    stem, number = name.rstrip("0123456789") or name, 2
    while f"{stem}{number}" in taken:
        number += 1
    return f"{stem}{number}"


def _take_out(model: dict, before: dict, moved: dict, name: str) -> None:
    for view, found in moved.items():
        gone = set()
        for where, node in found:
            # `name="a, b"` é um trecho de dois elementos: só um deles sai.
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
    """O destino não pode já ter o elemento, nem um segundo de um tipo que só aceita um."""
    is_single = ELEMENTS[element_type].instances_per_view == "single"
    if is_active:
        used = [node for (other, tag, _), found in before["definitions"].items()
                if (other, tag) == (view, element_type) for _, node in found]
    else:
        used = [node for parent in before["containers"][destination].findall("view")
                if view in split_names(parent.get("name", "")) for node in parent.findall(element_type)]
    for node in used:
        if id(node) not in leaving and (is_single or name in split_names(node.get("name", ""))):
            raise ChangeError(f"o lugar escolhido já tem um <{element_type}>" + ("" if is_single else f' "{name}"'))


def _merged(found: list[tuple[dict, object]], element_type: str, target: str) -> list:
    """As propriedades de todas as definições, como estão escritas, na ordem em que o ES-DE lê."""
    children = [[child.tag, _rebase(child, element_type, where["file"], target), dict(child.attrib)]
                for where, node in found for child in child_elements(node) if (child.text or "").strip()]
    result = []
    for index, child in enumerate(children):
        # Uma propriedade com ${system....} pode não valer para todos os sistemas: a anterior fica.
        replaced = any(later[0] == child[0] and later[2] == child[2] and "${system." not in later[1]
                       for later in children[index + 1:])
        if not replaced:
            result.append(child)
    return result


def _rebase(child, element_type: str, file: str, target: str) -> str:
    """Um caminho `./` vale a partir do arquivo em que está escrito."""
    text = child.text.strip()
    definition = next((each for each in ELEMENTS[element_type].properties if each.name == child.tag), None)
    is_path = definition is None or definition.type == PropType.PATH
    start = posixpath.relpath(posixpath.dirname(file) or ".", posixpath.dirname(target) or ".")
    if start == "." or not is_path or not text.startswith(("./", "../")):
        return text
    path = f"{start}/{text.removeprefix('./')}"
    if "${" not in path:                # com uma variável, `${x}/..` não pode ser simplificado
        path = posixpath.normpath(path)
    return path if path.startswith("../") else f"./{path}"


def _differences(before: dict, after: dict, view: str, element_type: str, old: str, new: str) -> list[str]:
    def shown(result: dict, name: str) -> dict:
        element = next((each for each in result["views"][view]
                        if (each["type"], each["name"]) == (element_type, name)), {})
        icons = {f"ícone {key}": value for key, value in (element.get("icons") or {}).items()}
        return {**element.get("properties", {}), **icons}

    was, now = shown(before, old), shown(after, new)
    return [prop for prop in {**was, **now} if was.get(prop) != now.get(prop)]
