"""
Entrada de XML: o único lugar que abre bytes vindos de fora.

Recusa DOCTYPE: tema ES-DE não usa, e é por ele que entram entidades
externas e a expansão exponencial de entidades.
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
        raise XmlInputError(f"XML malformado: {exc}") from exc
    if root.getroottree().docinfo.internalDTD is not None:
        raise XmlInputError("XML com DOCTYPE não é aceito")
    return root


def child_elements(node) -> list:
    """Filhos que são elementos — comentários e instruções não contam."""
    return [child for child in node if isinstance(child.tag, str)]


def split_names(raw: str) -> list[str]:
    """O ES-DE separa nomes por vírgula ou por espaço em branco."""
    return [name for name in re.split(r"[,\s]+", raw) if name]


def placed_elements(root, is_theme: bool) -> list:
    """
    Elementos de tema (filhos de uma `<view>`) que não estão no modelo: os de
    blocos como `<variant>` e, fora do theme.xml, todos.

    A posição nesta lista identifica o elemento nas edições (`files` do
    modelo). É sempre a do texto original: quem remove ou cria elementos traduz
    as posições do resultado de volta (`place_ids`, em serializer.py).
    """
    return [node for node in root.iter("*")
            if (view := node.getparent()) is not None and view.tag == "view"
            and not (is_theme and view.getparent() is root)]


def view_containers(root) -> list:
    """
    Os blocos que podem ter uma `<view>`: o próprio tema, `<variant>` e
    `<aspectRatio>`. A posição identifica o destino de um elemento novo.
    """
    return [root, *root.iter("variant", "aspectRatio")]


def variable_containers(root) -> list:
    """Os blocos que podem ter `<variables>`. A posição identifica o destino de uma variável nova."""
    blocks = {"theme", "variant", "aspectRatio", "colorScheme", "fontSize"}
    # `<fontSize>` também é uma propriedade, dentro de um elemento.
    return [root, *(node for node in root.iter(*blocks - {"theme"}) if node.getparent().tag in blocks)]


def variable_nodes(root) -> list:
    """As variáveis do arquivo, de todos os blocos. A posição identifica cada uma nas edições."""
    return [node for block in root.iter("variables") for node in child_elements(block)]


def _encoding_of(head: str) -> str:
    declared = _DECLARED_ENCODING.match(head.removeprefix(_BOM))
    return declared[1] if declared else "utf-8"


def decode_source(xml_bytes: bytes) -> str:
    """Texto do arquivo sem nenhuma perda: `encode_source` devolve os mesmos bytes."""
    head = xml_bytes[:200].decode("utf-8", errors="replace")
    encoding = _encoding_of(head)
    try:
        text = xml_bytes.decode(encoding)
        if encode_source(text) == xml_bytes:
            return text
    except (LookupError, UnicodeError):
        pass
    raise XmlInputError(f"codificação do arquivo não suportada ({encoding}); salve o arquivo em UTF-8")


def encode_source(text: str) -> bytes:
    return text.encode(_encoding_of(text[:200]), errors="xmlcharrefreplace")
