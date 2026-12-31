"""
XML input: the only place that opens bytes from the outside.

Refuses DOCTYPE: ES-DE themes do not use it, and external entities and the
exponential expansion of entities come in through it.
"""

import re

from lxml import etree

_BOM = "\ufeff"
_DECLARED_ENCODING = re.compile(r"""^\s*<\?xml[^>]*?\sencoding\s*=\s*["']([\w.:-]+)["']""")


class XmlInputError(Exception):
    pass


def parse_root(xml_bytes: bytes):
    parser = etree.XMLParser(resolve_entities=False, no_network=True)
    try:
        root = etree.fromstring(xml_bytes, parser)
    except etree.XMLSyntaxError as exc:
        raise XmlInputError(f"malformed XML: {exc}") from exc
    if root.getroottree().docinfo.internalDTD is not None:
        raise XmlInputError("XML with DOCTYPE is not accepted")
    return root


# What ES-DE does not count as text. A no-break space (&#160;) is a text: themes can use it
# to show only the background of an element.
XML_SPACE = " \t\r\n"


def child_elements(node) -> list:
    """Children that are elements; comments and instructions do not count."""
    return [child for child in node if isinstance(child.tag, str)]


def split_names(raw: str) -> list[str]:
    """ES-DE separates names with a comma or with white space."""
    return [name for name in re.split(r"[,\s]+", raw) if name]


def placed_elements(root, is_theme: bool) -> list:
    """
    Theme elements (children of a `<view>`) that are not in the model: those of
    blocks such as `<variant>` and, outside theme.xml, all of them.

    The position in this list identifies the element in the edits (`files` of the
    model). It is always that of the original text: who removes or creates elements
    translates the positions of the result back (`place_ids`, in serializer.py).
    """
    return [node for node in root.iter("*")
            if (view := node.getparent()) is not None and view.tag == "view"
            and not (is_theme and view.getparent() is root)]


def view_containers(root) -> list:
    """
    The blocks that can have a `<view>`: the theme itself, `<variant>` and
    `<aspectRatio>`. The position identifies the destination of a new element.
    """
    return [root, *root.iter("variant", "aspectRatio")]


def variable_containers(root) -> list:
    """The blocks that can have `<variables>`. The position identifies the destination of a new variable."""
    blocks = {"theme", "variant", "aspectRatio", "colorScheme", "fontSize"}
    # `<fontSize>` is also a property, inside an element.
    return [root, *(node for node in root.iter(*blocks - {"theme"}) if node.getparent().tag in blocks)]


def variable_nodes(root) -> list:
    """The variables of the file, in all blocks. The position identifies each one in the edits."""
    return [node for block in root.iter("variables") for node in child_elements(block)]


def _encoding_of(head: str) -> str:
    declared = _DECLARED_ENCODING.match(head.removeprefix(_BOM))
    return declared[1] if declared else "utf-8"


def decode_source(xml_bytes: bytes) -> str:
    """Text of the file without any loss: `encode_source` returns the same bytes."""
    head = xml_bytes[:200].decode("utf-8", errors="replace")
    encoding = _encoding_of(head)
    try:
        text = xml_bytes.decode(encoding)
        if encode_source(text) == xml_bytes:
            return text
    except (LookupError, UnicodeError):
        pass
    raise XmlInputError(f"the encoding of the file is not supported ({encoding}); save the file in UTF-8")


def encode_source(text: str) -> bytes:
    return text.encode(_encoding_of(text[:200]), errors="xmlcharrefreplace")
