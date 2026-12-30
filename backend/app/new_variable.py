"""
Variáveis novas, e o uso de uma variável em uma propriedade.

Como em change_element.py, nada é gravado aqui: o resultado é outro modelo.

Uma variável sem valor deixa a propriedade vazia, e o ES-DE recusa o tema. Por
isso toda mudança é conferida com cada opção do tema antes de ser aceita.
"""

from copy import deepcopy

from .change_element import ChangeError, file_entry
from .compose import THEME_FILE, variable_gaps
from .schema.es_de_elements import ELEMENTS
from .serializer import is_variable_name
from .theme_folder import compose_model, theme_sources, written_files
from .values import InvalidValueError, parse_value, value_problem
from .xml_input import encode_source, parse_root, split_names, variable_containers, variable_nodes

_SHOWN_GAPS = 4


def create_variable(model: dict, options: dict[str, str], name: str, value: str, scope: str,
                    link: dict | None = None) -> dict:
    """
    Cria a variável *name*. Com *scope* `colorScheme` ou `fontSize`, ela fica em
    cada bloco desse tipo, com o mesmo valor, para ser mudada em cada um.

    *link* diz a propriedade que passa a usá-la: `view`, `type`, `name`,
    `property` e `target` (o mesmo de uma edição na tela).
    """
    if not is_variable_name(name):
        raise ChangeError("o nome da variável começa com uma letra e só tem letras sem acento, números, _, - e ponto")
    if not value.strip():
        raise ChangeError("a variável precisa de um valor")
    model = deepcopy(model)
    if name in _defined_names(model):
        raise ChangeError(f'o tema já tem uma variável com o nome "{name}"')
    before = compose_model(model, options)
    variable = {"name": name, "text": value.strip()}
    if scope == "theme":
        _add(model, THEME_FILE, "", 0, variable)
    else:
        file, source, containers = _scheme_blocks(model, before, scope)
        for container in containers:
            _add(model, file, source, container, variable)
        # Uma opção sem bloco, ou um arquivo que nem sempre é lido: o theme.xml tem o valor.
        if _gaps(model, options, name, None):
            _add(model, THEME_FILE, "", 0, variable)
    if gaps := _gaps(model, options, name, None):
        raise ChangeError(f"a variável, ou outra que o valor dela usa, ficaria sem valor com {_listed(gaps)}")
    if link:
        _link(model, before, link, name)
        _check(model, options, link, name)
    return {"model": model}


def use_variable(model: dict, options: dict[str, str], name: str, link: dict) -> dict:
    """A propriedade de *link* passa a ter o valor da variável *name*."""
    model = deepcopy(model)
    _link(model, compose_model(model, options), link, name)
    _check(model, options, link, name)
    return {"model": model}


def _defined_names(model: dict) -> set[str]:
    """As variáveis de todo o tema, também as de arquivos que não estão na tela."""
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
    """O arquivo com os blocos *tag* do tema, e a posição dos que bastam para todas as opções dele."""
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
        # Primeiro os blocos de menos opções: assim cada uma pode ter o seu valor.
        for names, position in sorted(blocks, key=lambda block: len(block[0])):
            if not covered.issuperset(names):
                covered.update(names)
                needed.append(position)
        return file, source, sorted(needed)
    raise ChangeError(f"o tema não tem blocos <{tag}> para as opções escolhidas")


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
        raise ChangeError("a propriedade não está no tema") from exc
    properties[prop] = f"${{{name}}}"


def _check(model: dict, options: dict[str, str], link: dict, name: str) -> None:
    if gaps := _gaps(model, options, name, (link["type"], link["name"], link["property"])):
        raise ChangeError(f"a variável {name} não tem valor com {_listed(gaps)}, e o ES-DE recusaria o tema")
    after = compose_model(model, options)
    values = [each["value"] for each in after["variables"] if each["name"] == name]
    if not values:
        raise ChangeError(f"{name} não é uma variável do tema")
    definition = next(each for each in ELEMENTS[link["type"]].properties if each.name == link["property"])
    try:
        problem = value_problem(parse_value(values[-1], definition), definition)
    except InvalidValueError as exc:
        problem = str(exc)
    if problem:
        raise ChangeError(f"o valor da variável {name} não serve para {definition.name}: {problem}")
    source = next((element["sources"].get(link["property"]) for element in after["views"][link["view"]]
                   if (element["type"], element["name"]) == (link["type"], link["name"])), None)
    if not source or source.get("raw") != f"${{{name}}}":
        raise ChangeError("outro lugar do tema define esta propriedade depois")


def _gaps(model: dict, options: dict[str, str], name: str, user: tuple[str, str, str] | None) -> list[str]:
    folder, theme_xml, files = written_files(model)
    return variable_gaps(folder, theme_xml, options, files, name, user)


def _listed(gaps: list[str]) -> str:
    rest = len(gaps) - _SHOWN_GAPS
    return ", ".join(gaps[:_SHOWN_GAPS]) + (f" e mais {rest}" if rest > 0 else "")
