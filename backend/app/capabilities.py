"""
Parser of capabilities.xml (ES-DE): what the user can choose in the theme.

`<language>` and the variant triggers do not change what the preview shows and are
left out.
"""

import re

from .xml_input import XmlInputError, parse_root


# The changes of screen that a `<transitions>` profile describes, in the order of the ES-DE documentation.
TRANSITIONS = ("systemToSystem", "systemToGamelist", "gamelistToGamelist", "gamelistToSystem",
               "startupToSystem", "startupToGamelist")
ANIMATIONS = ("instant", "slide", "fade")
BUILTIN_PROFILES = tuple(f"builtin-{animation}" for animation in ANIMATIONS)


EMPTY = "<themeCapabilities>\n</themeCapabilities>\n"
_NOT_ELEMENTS = re.compile(r"<!--.*?-->|<\?.*?\?>|\s|\ufeff", re.DOTALL)


class CapabilitiesParseError(Exception):
    pass


def with_root(text: str | None) -> str:
    """ES-DE accepts a file that is empty or that has only comments; the other functions need the root."""
    if text and _NOT_ELEMENTS.sub("", text):
        return text
    return f"{text.rstrip()}\n{EMPTY}" if text and text.strip("\ufeff \t\r\n") else EMPTY


def parse_capabilities(xml_bytes: bytes) -> dict:
    """
    Returns, in the order of the file:

    {
      "variants":     [{"name": "textlist", "displayName": "Textlist"}, ...],
      "colorSchemes": [{"name": "dark", "displayName": "Dark"}, ...],
      "fontSizes":    ["medium", ...],
      "aspectRatios": ["16:9", ...],
      "transitions":  [{"name", "label", "selectable", "values": {"systemToSystem": "slide", ...}}, ...],
      "hiddenTransitions": ["builtin-slide", ...]
    }
    """
    if not _NOT_ELEMENTS.sub("", xml_bytes.decode("utf-8", "replace")):
        xml_bytes = EMPTY.encode()
    try:
        root = parse_root(xml_bytes)
    except XmlInputError as exc:
        raise CapabilitiesParseError(str(exc)) from exc
    return {
        "variants": _named(root, "variant"),
        "colorSchemes": _named(root, "colorScheme"),
        "fontSizes": _texts(root, "fontSize"),
        "aspectRatios": _texts(root, "aspectRatio"),
        "transitions": [_profile(node) for node in transition_nodes(root)],
        "hiddenTransitions": [name for name in BUILTIN_PROFILES if any(
            entry.text == name for entry in root.findall("suppressTransitionProfiles/entry"))],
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


def transition_nodes(root) -> list:
    """The `<transitions>` that ES-DE loads; it ignores one without a value, or with a name already used."""
    nodes = {}
    for node in root.findall("transitions"):
        name = node.get("name", "")
        if name and name not in BUILTIN_PROFILES and name not in nodes and any(_profile(node)["values"].values()):
            nodes[name] = node
    return list(nodes.values())


def label_node(profile):
    """The `<label>` in English, which is the first for ES-DE, or else the first one."""
    labels = [label for label in profile.findall("label") if label.text]
    return next((label for label in labels if label.get("language", "") in ("", "en_US")), next(iter(labels), None))


def _profile(node) -> dict:
    label, selectable = label_node(node), node.findtext("selectable") or ""
    # Any other text is instant for ES-DE. Empty is a change that the profile does not give.
    raw = {change: node.findtext(change) or "" for change in TRANSITIONS}
    return {"name": node.get("name", ""),
            "label": "" if label is None else label.text,
            "selectable": selectable[:1] not in tuple("0fFnN"),
            "values": {change: text and (text if text in ANIMATIONS else "instant") for change, text in raw.items()}}
