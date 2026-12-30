"""
Parser of capabilities.xml (ES-DE): what the user can choose in the theme.

`<language>`, `<transitions>` and the variant triggers do not change what the
preview shows and are left out.
"""

from .xml_input import XmlInputError, parse_root


class CapabilitiesParseError(Exception):
    pass


def parse_capabilities(xml_bytes: bytes) -> dict:
    """
    Returns, in the order of the file:

    {
      "variants":     [{"name": "textlist", "displayName": "Textlist"}, ...],
      "colorSchemes": [{"name": "dark", "displayName": "Dark"}, ...],
      "fontSizes":    ["medium", ...],
      "aspectRatios": ["16:9", ...]
    }
    """
    try:
        root = parse_root(xml_bytes)
    except XmlInputError as exc:
        raise CapabilitiesParseError(str(exc)) from exc
    return {
        "variants": _named(root, "variant"),
        "colorSchemes": _named(root, "colorScheme"),
        "fontSizes": _texts(root, "fontSize"),
        "aspectRatios": _texts(root, "aspectRatio"),
    }


def _named(root, tag: str) -> list[dict]:
    options = []
    for node in root.findall(tag):
        name = node.get("name", "")
        # ES-DE uses <label>; <displayName> is accepted as an alternative.
        labels = (node.findtext(child, "").strip() for child in ("label", "displayName"))
        options.append({"name": name, "displayName": next(filter(None, labels), name)})
    return options


def _texts(root, tag: str) -> list[str]:
    return [text for node in root.findall(tag) if (text := (node.text or "").strip())]
