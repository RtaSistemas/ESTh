"""
Parser de capabilities.xml (ES-DE): o que o usuário pode escolher no tema.

`<language>`, `<transitions>` e os gatilhos de variante não mudam o que o
preview mostra e ficam de fora.
"""

from .xml_input import XmlInputError, parse_root


class CapabilitiesParseError(Exception):
    pass


def parse_capabilities(xml_bytes: bytes) -> dict:
    """
    Retorna, na ordem do arquivo:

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
        # O ES-DE usa <label>; <displayName> é aceito como alternativa.
        labels = (node.findtext(child, "").strip() for child in ("label", "displayName"))
        options.append({"name": name, "displayName": next(filter(None, labels), name)})
    return options


def _texts(root, tag: str) -> list[str]:
    return [text for node in root.findall(tag) if (text := (node.text or "").strip())]
