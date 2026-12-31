"""
Parser: theme.xml (ES-DE) -> internal model.

Scope: <view><element name="...">...</element></view> and <variables> directly
under <theme>. What is out of scope (`<variant>`, `<include>`,
`<aspectRatio>`...) gives a warning and stays in `source`, the original text of
the file, which the serializer uses as the base to write.
"""

from .schema.es_de_elements import ELEMENTS
from .values import InvalidValueError, format_value, limit_to_range, parse_value, range_text
from .xml_input import XML_SPACE, XmlInputError, child_elements, decode_source, parse_root, split_names


class ThemeParseError(Exception):
    pass


def parse_theme_xml(xml_bytes: bytes) -> dict:
    """
    Returns an internal model in the format:

    {
      "views": {
        "system": [ {"type": "carousel", "name": "systemCarousel", "ref": 7,
                     "properties": {...}}, ... ],
        "gamelist": [ ... ]
      },
      "warnings": ["unknown element/property ignored: ..."],
      "variables": {...},
      "source": "<theme>..."
    }

    `ref` is the position of the element in the original document (reading order,
    elements only). It connects the element to the piece of the file that the
    serializer changes.
    """
    try:
        root = parse_root(xml_bytes)
        source = decode_source(xml_bytes)
    except XmlInputError as exc:
        raise ThemeParseError(str(exc)) from exc

    if root.tag != "theme":
        raise ThemeParseError(f"the root must be <theme>, but it is <{root.tag}>")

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
            # Global variables of the theme (fonts, spacerImage...). Those of a
            # colorScheme come from /variables/parse and are merged in the frontend.
            model["variables"].update(
                {child.tag: (child.text or "").strip(XML_SPACE) for child in child_elements(node)}
            )
        elif node.tag == "view":
            for view_name in split_names(node.get("name", "")):
                if view_name not in model["views"]:
                    warnings.append(f"the editor does not support the view '{view_name}' yet")
                    continue
                for element_node in child_elements(node):
                    element = _parse_element(element_node, warnings)
                    if element is not None:
                        element["ref"] = refs[element_node]
                        model["views"][view_name].append(element)
        else:
            warnings.append(f"the editor does not support the <{node.tag}> block yet")

    return model


def _parse_element(element_node, warnings: list[str]) -> dict | None:
    tag = element_node.tag
    element_def = ELEMENTS.get(tag)
    if element_def is None:
        warnings.append(f"the editor does not support the element <{tag}> yet")
        return None

    name = element_node.get("name", "")
    properties: dict = {}
    prop_defs_by_name = {p.name: p for p in element_def.properties}

    for prop_node in child_elements(element_node):
        prop_def = prop_defs_by_name.get(prop_node.tag)
        where = f'<{prop_node.tag}> of <{tag} name="{name}">'
        if prop_def is None:
            warnings.append(f"the editor does not support the property {where} yet")
            continue
        # A value that the editor cannot interpret never stops the import of the theme.
        try:
            value = parse_value(prop_node.text or "", prop_def)
        except InvalidValueError as exc:
            warnings.append(f"cannot interpret the value of the property {where}: {exc}")
            continue
        limited = limit_to_range(value, prop_def)
        if limited != value:
            warnings.append(
                f"the property {where} is outside the range ({range_text(prop_def)}): "
                f"the editor shows {format_value(limited, prop_def)}"
            )
        properties[prop_node.tag] = limited

    # Absent property: use the real default of ES-DE when the schema has one.
    # Without a default in the schema it stays out of the dict on purpose:
    # ES-DE itself needs an explicit value there (typically from an
    # <include>/<aspectRatio> that this parser does not process).
    for prop_def in element_def.properties:
        if prop_def.name not in properties and prop_def.default is not None:
            properties[prop_def.name] = prop_def.default

    return {"type": tag, "name": name, "properties": properties}
