"""
Parser: theme.xml (ES-DE) -> modelo interno.

Escopo: <view><elemento name="...">...</elemento></view> e <variables>
direto sob <theme>. O que fica fora do escopo (`<variant>`, `<include>`,
`<aspectRatio>`...) gera um aviso e continua em `source`, o texto original
do arquivo, que o serializer usa como base para gravar.
"""

from .schema.es_de_elements import ELEMENTS
from .values import InvalidValueError, format_value, limit_to_range, parse_value, range_text
from .xml_input import XmlInputError, child_elements, decode_source, parse_root, split_names


class ThemeParseError(Exception):
    pass


def parse_theme_xml(xml_bytes: bytes) -> dict:
    """
    Retorna um modelo interno no formato:

    {
      "views": {
        "system": [ {"type": "carousel", "name": "systemCarousel", "ref": 7,
                     "properties": {...}}, ... ],
        "gamelist": [ ... ]
      },
      "warnings": ["elemento/propriedade desconhecida ignorada: ..."],
      "variables": {...},
      "source": "<theme>..."
    }

    `ref` é a posição do elemento no documento original (ordem de leitura,
    contando só elementos). É o que liga o elemento ao trecho do arquivo
    que o serializer altera.
    """
    try:
        root = parse_root(xml_bytes)
        source = decode_source(xml_bytes)
    except XmlInputError as exc:
        raise ThemeParseError(str(exc)) from exc

    if root.tag != "theme":
        raise ThemeParseError(f"Raiz esperada <theme>, encontrado <{root.tag}>")

    refs = {node: position for position, node in enumerate(root.iter("*"))}
    warnings: list[str] = []
    model = {
        "views": {"system": [], "gamelist": []},
        "warnings": warnings,
        "variables": {},
        "source": source,
    }

    for node in child_elements(root):
        if node.tag == "variables":
            # Variáveis globais do tema (fontes, spacerImage...). As de
            # colorScheme vêm de /variables/parse e são mescladas no frontend.
            model["variables"].update(
                {child.tag: (child.text or "").strip() for child in child_elements(node)}
            )
        elif node.tag == "view":
            for view_name in split_names(node.get("name", "")):
                if view_name not in model["views"]:
                    warnings.append(f"view '{view_name}' ainda não suportada pelo editor")
                    continue
                for element_node in child_elements(node):
                    element = _parse_element(element_node, warnings)
                    if element is not None:
                        element["ref"] = refs[element_node]
                        model["views"][view_name].append(element)
        else:
            warnings.append(f"bloco <{node.tag}> ainda não suportado pelo editor")

    return model


def _parse_element(element_node, warnings: list[str]) -> dict | None:
    tag = element_node.tag
    element_def = ELEMENTS.get(tag)
    if element_def is None:
        warnings.append(f"elemento <{tag}> ainda não suportado pelo editor")
        return None

    name = element_node.get("name", "")
    properties: dict = {}
    prop_defs_by_name = {p.name: p for p in element_def.properties}

    for prop_node in child_elements(element_node):
        prop_def = prop_defs_by_name.get(prop_node.tag)
        where = f'<{prop_node.tag}> de <{tag} name="{name}">'
        if prop_def is None:
            warnings.append(f"propriedade {where} ainda não suportada")
            continue
        # Um valor que o editor não interpreta (ex.: ${systemClockSize} em
        # um FLOAT, comum no Iconic) nunca derruba a importação do tema.
        try:
            value = parse_value(prop_node.text or "", prop_def)
        except InvalidValueError as exc:
            warnings.append(f"propriedade {where} com valor não interpretável: {exc}")
            continue
        limited = limit_to_range(value, prop_def)
        if limited != value:
            warnings.append(
                f"propriedade {where} fora da faixa ({range_text(prop_def)}): "
                f"o editor mostra {format_value(limited, prop_def)}"
            )
        properties[prop_node.tag] = limited

    # Propriedade ausente: preenche com o default real do ES-DE quando o
    # schema declara um. Sem default no schema, fica de fora do dict de
    # propósito: o próprio ES-DE exige um valor explícito ali (tipicamente
    # vindo de um <include>/<aspectRatio> que este parser não processa).
    for prop_def in element_def.properties:
        if prop_def.name not in properties and prop_def.default is not None:
            properties[prop_def.name] = prop_def.default

    return {"type": tag, "name": name, "properties": properties}
