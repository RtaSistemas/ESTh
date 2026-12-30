"""
Serializer: modelo interno -> theme.xml (ES-DE).

- Tema importado (o modelo tem `source`): altera só o que foi editado no
  texto original (source_patch.py) e confere o resultado antes de devolver.
- Tema criado no editor: gera o XML inteiro, indentado.

Um valor inválido impede a gravação e a mensagem diz qual é.
"""

from collections import Counter

from lxml import etree

from .parser import ThemeParseError, parse_theme_xml
from .schema.es_de_elements import ELEMENTS
from .source_patch import SourcePatcher
from .values import format_value, is_empty, value_problem
from .xml_input import encode_source

_BOM = "\ufeff"


class ThemeSerializeError(Exception):
    pass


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
                for name, text in _property_texts(element).items():
                    etree.SubElement(element_node, name).text = text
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
                    (element["type"], element["name"], _property_texts(element))
                )
                continue
            original = originals.get(ref)
            if (original is None or states[view_name, ref] is not None
                    or (original["type"], original["name"]) != (element["type"], element["name"])):
                raise ThemeSerializeError(
                    f"<{element['type']} name=\"{element['name']}\"> não corresponde ao arquivo importado"
                )
            states[view_name, ref] = _changes(original, element)

    if not added and not any(state is None or state for state in states.values()):
        return source_bytes

    text = model["source"]
    bom = _BOM if text.startswith(_BOM) else ""
    patcher = SourcePatcher(text.removeprefix(_BOM))
    patcher.update(states)
    for view_name, elements in added.items():
        patcher.add(view_name, elements)
    result = encode_source(bom + patcher.text())
    _verify(model, result)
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
