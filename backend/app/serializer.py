"""
Serializer: modelo interno -> theme.xml (ES-DE).

- Tema importado (o modelo tem `source`): altera só o que foi editado no
  texto original (source_patch.py) e confere o resultado antes de devolver.
- Tema criado no editor: gera o XML inteiro, indentado.
- Outro arquivo do tema (`serialize_file`): só recebe valores de propriedades e de
  variáveis.

Um valor inválido impede a gravação e a mensagem diz qual é.
"""

from collections import Counter

from lxml import etree

from .parser import ThemeParseError, parse_theme_xml
from .schema.es_de_elements import ELEMENTS
from .source_patch import SourcePatcher
from .values import InvalidValueError, format_value, is_empty, parse_value, value_problem
from .xml_input import XmlInputError, child_elements, encode_source, parse_root, placed_elements, variable_nodes

_BOM = "\ufeff"


class ThemeSerializeError(Exception):
    pass


# Posição em `placed_elements` -> propriedade -> valor. Vem de JSON: a posição é texto.
PlacedEdits = dict[str, dict[str, object]]
# Posição em `variable_nodes` -> texto.
VariableEdits = dict[str, str]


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


def serialize_file(source: str, edits: PlacedEdits, variables: VariableEdits | None = None) -> bytes:
    """O conteúdo de um include com as propriedades de *edits* e as *variables* alteradas."""
    try:
        source_bytes = encode_source(source)
        root = parse_root(source_bytes)
    except (AttributeError, TypeError, LookupError, UnicodeError, XmlInputError) as exc:
        raise ThemeSerializeError(f"o texto original não pode ser lido: {exc}") from exc
    if root.tag != "theme":
        raise ThemeSerializeError(f"a raiz é <{root.tag}>, e não <theme>")
    changes = _placed_changes(root, edits, is_theme=False)
    new_variables = _variable_changes(root, variables)
    if not changes and not new_variables:
        return source_bytes
    bom, patcher = _patcher(source)
    _patch_places(patcher, changes, new_variables)
    result = encode_source(bom + patcher.text())
    _verify_placed(root, changes, new_variables, result, is_theme=False)
    return result


def _patch_places(patcher: SourcePatcher, changes: dict[int, dict[str, str | None]],
                  variables: dict[int, str]) -> None:
    for ref, texts in changes.items():
        patcher.set(ref, texts)
    for ref, text in variables.items():
        patcher.set_text(ref, text)


def _variable_changes(root, edits: VariableEdits | None) -> dict[int, str]:
    """`ref` da variável -> texto novo, só das que mudam."""
    if not edits:
        return {}
    nodes = {str(position): node for position, node in enumerate(variable_nodes(root))}
    refs = {node: ref for ref, node in enumerate(root.iter("*"))}
    changes = {}
    for position, text in edits.items():
        if (node := nodes.get(position)) is None or not isinstance(text, str):
            raise ThemeSerializeError(f"a edição da variável {position} não corresponde ao arquivo")
        if is_empty(text):
            raise ThemeSerializeError(f"a variável {node.tag} não pode ficar sem valor")
        if text.strip() != (node.text or "").strip():
            changes[refs[node]] = text.strip()
    return changes


def _patcher(source: str) -> tuple[str, SourcePatcher]:
    bom = _BOM if source.startswith(_BOM) else ""
    return bom, SourcePatcher(source.removeprefix(_BOM))


def _placed_changes(root, edits: PlacedEdits, is_theme: bool) -> dict[int, dict[str, str | None]]:
    """`ref` do elemento -> propriedade -> texto novo (None = remover), só do que muda."""
    if not edits:
        return {}
    placed = {str(position): node for position, node in enumerate(placed_elements(root, is_theme))}
    refs = {node: ref for ref, node in enumerate(root.iter("*"))}
    changes = {}
    for position, properties in edits.items():
        try:
            node = placed[position]
            definitions = {p.name: p for p in ELEMENTS[node.tag].properties}
            element = {"type": node.tag, "name": node.get("name", ""), "properties": dict(properties)}
        except (KeyError, TypeError, ValueError) as exc:
            raise ThemeSerializeError(f"a edição do elemento {position} não corresponde ao arquivo") from exc
        if unknown := properties.keys() - definitions.keys():
            raise ThemeSerializeError(f"<{node.tag}> não tem a propriedade {', '.join(sorted(unknown))}")
        texts = _property_texts(element)
        current = {child.tag: child.text or "" for child in child_elements(node)}
        found = {name: texts.get(name) for name, value in properties.items()
                 if not _is_written(value, current.get(name), definitions[name])}
        if found:
            changes[refs[node]] = found
    return changes


def _is_written(value, text: str | None, definition) -> bool:
    """O arquivo já diz isso, talvez escrito de outro jeito: fica como o autor escreveu."""
    if text is None or is_empty(value):
        return text is None and is_empty(value)
    try:
        return _same(parse_value(text, definition), value)
    except InvalidValueError:
        return False


def _verify_placed(root, changes: dict[int, dict[str, str | None]], variables: dict[int, str],
                   result: bytes, is_theme: bool) -> None:
    """Relê o resultado: os valores novos estão lá e nenhum outro mudou."""
    refs = {node: ref for ref, node in enumerate(root.iter("*"))}

    def content(node, edited: dict[str, str | None]):
        children = [(child.tag, dict(child.attrib), (child.text or "").strip()) for child in child_elements(node)]
        last = {tag: text for tag, _, text in children if tag in edited}
        return node.tag, node.get("name"), [child for child in children if child[0] not in edited], last

    try:
        new_root = parse_root(result)
    except XmlInputError as exc:
        raise ThemeSerializeError(f"a gravação foi cancelada: {exc}") from exc
    expected_variables = [(node.tag, variables.get(refs[node], (node.text or "").strip()))
                          for node in variable_nodes(root)]
    found_variables = [(node.tag, (node.text or "").strip()) for node in variable_nodes(new_root)]
    before, after = placed_elements(root, is_theme), placed_elements(new_root, is_theme)
    same = len(before) == len(after) and expected_variables == found_variables
    for old, new in zip(before, after):
        edited = changes.get(refs[old], {})
        expected = content(old, edited)[:3]
        texts = {name: text.strip() for name, text in edited.items() if text is not None}
        same = same and content(new, edited) == (*expected, texts)
    if not same:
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

    root = parse_root(source_bytes)
    theme_file = (model.get("files") or {}).get("theme.xml") or {}
    placed = _placed_changes(root, theme_file.get("edits") or {}, is_theme=True)
    variables = _variable_changes(root, theme_file.get("variables"))

    if not added and not placed and not variables and not any(state is None or state for state in states.values()):
        return source_bytes

    bom, patcher = _patcher(model["source"])
    patcher.update(states)
    patcher.add(added)
    _patch_places(patcher, placed, variables)
    result = encode_source(bom + patcher.text())
    _verify(model, result)
    _verify_placed(root, placed, variables, result, is_theme=True)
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
