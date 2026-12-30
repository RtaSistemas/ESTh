"""
Grava o modelo no texto original do tema, alterando só o que foi editado.

O arquivo do usuário não é gerado de novo: este módulo acha a posição em
bytes de cada elemento e troca apenas esses trechos. Comentários, espaços,
`<include>`, `<variant>` e tudo o que o editor não conhece ficam como estão.
"""

import re
from dataclasses import dataclass, field
from xml.parsers import expat
from xml.sax.saxutils import escape, quoteattr

from .xml_input import split_names

Edit = tuple[int, int, bytes]          # início, fim, texto novo
Changes = dict[str, str | None]        # propriedade -> texto novo; None = remover
Child = tuple[str, str, dict[str, str]]  # propriedade, texto, atributos
NAME = "@name"                         # a chave de Changes para o atributo `name`

_ATTRIBUTE = re.compile(rb"""([^\s=<"']+)\s*=\s*("[^"]*"|'[^']*')""")


@dataclass
class Node:
    tag: str
    name: str
    start: int
    open_end: int                      # fim da tag de abertura
    self_closing: bool
    close: int = 0                     # início da tag de fechamento
    end: int = 0
    children: list["Node"] = field(default_factory=list)


def _tag_end(data: bytes, start: int) -> int:
    """Fim da tag que começa em *start*; um '>' dentro de aspas não conta."""
    quote = None
    for position in range(start, len(data)):
        char = data[position:position + 1]
        if quote:
            quote = None if char == quote else quote
        elif char in (b'"', b"'"):
            quote = char
        elif char == b">":
            return position + 1
    raise ValueError("tag sem fim")


def _read_nodes(data: bytes) -> list[Node]:
    """Elementos na ordem do documento, a mesma de `ref` no modelo."""
    nodes: list[Node] = []
    stack: list[Node] = []
    parser = expat.ParserCreate("utf-8")

    def start(tag: str, attributes: dict) -> None:
        begin = parser.CurrentByteIndex
        open_end = _tag_end(data, begin)
        node = Node(tag, attributes.get("name", ""), begin, open_end,
                    data[open_end - 2:open_end] == b"/>")
        if stack:
            stack[-1].children.append(node)
        nodes.append(node)
        stack.append(node)

    def finish(_tag: str) -> None:
        node = stack.pop()
        if node.self_closing:
            node.close = node.end = node.open_end
        else:
            node.close = parser.CurrentByteIndex
            node.end = _tag_end(data, node.close)

    parser.StartElementHandler = start
    parser.EndElementHandler = finish
    parser.Parse(data, True)
    return nodes


def _apply(data: bytes, edits: list[Edit], begin: int = 0, end: int | None = None) -> bytes:
    """O trecho [begin, end) de *data* com as edições, que não podem se sobrepor."""
    end = len(data) if end is None else end
    parts, position = [], begin
    for start, stop, text in sorted(edits, key=lambda edit: edit[:2]):
        if start < position or stop > end:
            raise ValueError("edições sobrepostas")
        parts += [data[position:start], text]
        position = stop
    return b"".join([*parts, data[position:end]])


class SourcePatcher:
    def __init__(self, source: str) -> None:
        self._data = source.encode("utf-8")
        self._nodes = _read_nodes(self._data)
        self._root = self._nodes[0]
        self._newline = b"\r\n" if b"\r\n" in self._data else b"\n"
        self._unit = next(
            (indent for child in self._root.children if (indent := self._line_indent(child))), b"  "
        )
        self._edits: list[Edit] = []
        # `ref` do bloco -> <variables> e <view> novos. Entram juntos no fim:
        # duas edições no mesmo ponto se sobrepõem.
        self._new_variables: dict[int, bytes] = {}
        self._new_views: dict[int, list[bytes]] = {}

    def text(self) -> str:
        edits = list(self._edits)
        for ref in {*self._new_variables, *self._new_views}:
            node, blocks = self._nodes[ref], list(self._new_views.get(ref, []))
            if variables := self._new_variables.get(ref):
                if self._data[node.open_end:node.close].strip():     # no começo, como os autores fazem
                    edits.append((node.open_end, node.open_end,
                                  self._newline + self._child_indent(node) + variables))
                else:
                    blocks.insert(0, variables)
            if blocks:
                edits.append(self._insertion(node, blocks))
        return _apply(self._data, edits).decode("utf-8")

    # ── Elementos que já existem ─────────────────────────────────────────

    def update(self, states: dict[tuple[str, int], Changes | None]) -> None:
        """
        *states*: (view, ref) -> alterações, ou None para um elemento removido.

        Um elemento em `<view name="system,gamelist">` pertence às duas views.
        Se elas ficaram diferentes, ele sai do bloco comum e cada view recebe
        a sua cópia, logo depois.
        """
        position = {id(node): ref for ref, node in enumerate(self._nodes)}
        for view in (child for child in self._root.children if child.tag == "view"):
            names = list(dict.fromkeys(split_names(view.name)))
            copies: dict[tuple[str, ...], list[bytes]] = {}
            for node in view.children:
                ref = position[id(node)]
                groups: list[tuple[Changes | None, list[str]]] = []
                for name in names:
                    state = states.get((name, ref), {})
                    same = next((group for known, group in groups if known == state), None)
                    if same is None:
                        groups.append((state, [name]))
                    else:
                        same.append(name)
                if len(groups) == 1:
                    [(state, _)] = groups
                    self._edits += [self._removal(node)] if state is None else self._changes(node, state)
                elif groups:
                    self._edits.append(self._removal(node))
                    for state, group in groups:
                        if state is not None:
                            copies.setdefault(tuple(group), []).append(
                                _apply(self._data, self._changes(node, state), node.start, node.end)
                            )
            if copies:
                indent = self._line_indent(view) or b""
                blocks = [self._view(group, elements, indent) for group, elements in copies.items()]
                self._edits.append(
                    (view.end, view.end, b"".join(self._newline + indent + block for block in blocks))
                )

    def set(self, ref: int, changes: Changes) -> None:
        """Altera um elemento no lugar, com efeito em tudo o que usa aquele trecho."""
        self._edits += self._changes(self._nodes[ref], changes)

    def set_text(self, ref: int, text: str) -> None:
        """Troca o texto de uma variável."""
        self._edits.append(self._text(self._nodes[ref], text))

    def _text(self, node: Node, text: str) -> Edit:
        if node.self_closing:
            return (node.start, node.end, self._property(node.tag, text))
        return (node.open_end, node.close, escape(text).encode())

    def _changes(self, node: Node, changes: Changes) -> list[Edit]:
        edits, added = [], []
        for prop, text in changes.items():
            if prop == NAME:
                edits.append(self._name(node, text or ""))
                continue
            existing = [child for child in node.children if child.tag == prop]
            if text is None:
                edits += [self._removal(child) for child in existing]
            elif not existing:
                added.append(self._property(prop, text))
            else:   # a última definição é a que vale
                edits.append(self._text(existing[-1], text))
        if added:
            edits.append(self._insertion(node, added))
        return edits

    def _name(self, node: Node, name: str) -> Edit:
        for match in _ATTRIBUTE.finditer(self._data, node.start, node.open_end):
            if match[1] == b"name":
                return (*match.span(2), quoteattr(name).encode())
        raise ValueError(f"<{node.tag}> não tem o atributo name")

    # ── Elementos novos ──────────────────────────────────────────────────

    def remove(self, ref: int) -> None:
        self._edits.append(self._removal(self._nodes[ref]))

    def add(self, added: dict[str, list[tuple[str, str, list[Child]]]], ref: int = 0) -> None:
        """
        *added*: view -> (tipo, nome, filhos) dos elementos novos do bloco *ref*.

        Vão para o último bloco que é só dessa view, ou para um bloco novo.
        """
        container = self._nodes[ref]
        for view_name, elements in added.items():
            view = next(
                (child for child in reversed(container.children)
                 if child.tag == "view" and split_names(child.name) == [view_name]), None
            )
            indent = self._child_indent(view) if view else self._child_indent(container) + self._unit
            rendered = [self._element(*element, indent) for element in elements]
            if view:
                self._edits.append(self._insertion(view, rendered))
            else:
                block = self._view((view_name,), rendered, self._child_indent(container))
                self._new_views.setdefault(ref, []).append(block)

    def add_variables(self, added: list[tuple[str, str]], ref: int) -> None:
        """Variáveis novas (nome, texto) no último `<variables>` do bloco *ref*, ou em um novo."""
        container = self._nodes[ref]
        lines = [self._property(name, text) for name, text in added]
        existing = [child for child in container.children if child.tag == "variables"]
        if existing:
            self._edits.append(self._insertion(existing[-1], lines))
            return
        indent = self._child_indent(container)
        self._new_variables[ref] = self._newline.join(
            [b"<variables>", *(indent + self._unit + line for line in lines), indent + b"</variables>"])

    # ── Blocos inteiros ──────────────────────────────────────────────────

    def copy(self, ref: int, name: str) -> None:
        """Uma cópia do bloco com outro nome, logo depois dele."""
        node = self._nodes[ref]
        self._after(node, _apply(self._data, [self._name(node, name)], node.start, node.end))

    def append(self, ref: int, block: list[str], after: tuple[str, ...]) -> None:
        """
        Põe *block* (linhas, com o recuo delas) em *ref*, depois do último filho
        com uma das tags *after*; sem nenhum, no fim.
        """
        node = self._nodes[ref]
        indent = self._newline + self._child_indent(node)
        text = indent.join(line.replace("\t", self._unit.decode()).encode() for line in block)
        found = [child for child in node.children if child.tag in after]
        if found:
            self._after(found[-1], text)
        else:
            self._edits.append(self._insertion(node, [text]))

    def child_texts(self, ref: int, tag: str) -> list[str]:
        """O texto de cada filho *tag*, como está no arquivo."""
        return [self._data[child.start:child.end].decode() for child in self._nodes[ref].children if child.tag == tag]

    def _after(self, node: Node, text: bytes) -> None:
        indent = self._line_indent(node)
        self._edits.append((node.end, node.end, text if indent is None else self._newline + indent + text))

    # ── Texto e espaços ──────────────────────────────────────────────────

    def _property(self, prop: str, text: str, attributes: dict[str, str] | None = None) -> bytes:
        inside = "".join(f" {name}={quoteattr(value)}" for name, value in (attributes or {}).items())
        return f"<{prop}{inside}>{escape(text)}</{prop}>".encode()

    def _element(self, tag: str, name: str, children: list[Child], indent: bytes) -> bytes:
        lines = [indent + self._unit + self._property(*child) for child in children]
        opening = f"<{tag} name={quoteattr(name)}>".encode()
        return self._newline.join([opening, *lines, indent + f"</{tag}>".encode()])

    def _view(self, names: tuple[str, ...], elements: list[bytes], indent: bytes) -> bytes:
        opening = f"<view name={quoteattr(','.join(names))}>".encode()
        lines = [indent + self._unit + element for element in elements]
        return self._newline.join([opening, *lines, indent + b"</view>"])

    def _line_indent(self, node: Node) -> bytes | None:
        """Espaço antes do elemento, ou None se ele não começa a linha."""
        before = self._data[self._data.rfind(b"\n", 0, node.start) + 1:node.start]
        return None if before.strip() else before

    def _child_indent(self, node: Node) -> bytes:
        for child in node.children:
            if (indent := self._line_indent(child)) is not None:
                return indent
        return (self._line_indent(node) or b"") + self._unit

    def _removal(self, node: Node) -> Edit:
        start = node.start
        line_ends = self._data[node.end:].lstrip(b" \t").startswith((b"\r", b"\n"))
        if line_ends and self._line_indent(node) is not None and b"\n" in self._data[:node.start]:
            start = self._data.rfind(b"\n", 0, node.start)
            if self._data[start - 1:start] == b"\r":
                start -= 1
        return (start, node.end, b"")

    def _insertion(self, node: Node, blocks: list[bytes]) -> Edit:
        """Põe os blocos no fim do conteúdo de *node*, no recuo dos vizinhos."""
        own_indent = self._line_indent(node) or b""
        separator = self._newline + self._child_indent(node)
        lines = b"".join(separator + block for block in blocks)
        if node.self_closing:
            start = node.start + len(self._data[node.start:node.end - 2].rstrip())
            closing = self._newline + own_indent + f"</{node.tag}>".encode()
            return (start, node.end, b">" + lines + closing)
        content = self._data[node.open_end:node.close]
        start = node.open_end + len(content.rstrip())
        if b"\n" in content[len(content.rstrip()):]:
            return (start, start, lines)
        if content.strip():                    # tudo em uma linha: continua assim
            return (start, start, b"".join(blocks))
        return (start, node.close, lines + self._newline + own_indent)
