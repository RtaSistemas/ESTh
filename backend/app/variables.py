"""
Parser of an ES-DE variables file, associated with a colorScheme.

Supports the two real formats found in ES-DE themes:

1. One file for each scheme: a flat `<theme><variables>...</variables></theme>`,
   without `<colorScheme>`.
2. All schemes in one file: many `<colorScheme name="a,b,c,...">` (names
   separated by commas, each one a `name` of capabilities.xml), each with its own
   `<variables>` inside. In this format there is no `<variables>` directly under
   `<theme>`.
"""

from .xml_input import XML_SPACE, XmlInputError, child_elements, parse_root, split_names


class VariablesParseError(Exception):
    pass


def _variables_from_node(variables_node) -> dict[str, str]:
    return {child.tag: (child.text or "").strip(XML_SPACE) for child in child_elements(variables_node)}


def parse_variables_xml(xml_bytes: bytes, scheme_name: str | None = None) -> dict[str, str]:
    """
    Returns: {"gameNameColor": "000000FF", "systemCarouselColor": "445566FF", ...}

    `scheme_name` is necessary (and used) only in format 2 above, to know which
    `<colorScheme>` block to read; in format 1 (only one `<variables>`) it is
    ignored.
    """
    try:
        root = parse_root(xml_bytes)
    except XmlInputError as exc:
        raise VariablesParseError(str(exc)) from exc

    color_scheme_nodes = root.findall("colorScheme")
    if color_scheme_nodes:
        if not scheme_name:
            raise VariablesParseError(
                "File with more than one <colorScheme>: give scheme_name"
            )
        for node in color_scheme_nodes:
            if scheme_name in split_names(node.get("name", "")):
                variables_node = node.find("variables")
                if variables_node is None:
                    raise VariablesParseError(
                        f"colorScheme '{scheme_name}' has no <variables> block"
                    )
                return _variables_from_node(variables_node)
        raise VariablesParseError(f"colorScheme '{scheme_name}' not found in the file")

    variables_node = root.find("variables")
    if variables_node is None:
        raise VariablesParseError("<variables> block not found")

    return _variables_from_node(variables_node)
