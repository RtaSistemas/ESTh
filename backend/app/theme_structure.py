"""
New parts of a theme: variants, color schemes, font sizes, aspect ratios and
files.

As in change_element.py, nothing is written here: the result is another model.
The pending edits go into the text first, because a copy must have what is on the
screen and must not change later with the original. The file gets a new `source`,
and `revision` tells which version is on the disk.
"""

import posixpath
import re
from copy import deepcopy
from xml.sax.saxutils import escape, quoteattr

from .change_element import ChangeError
from .compose import ASPECT_RATIOS, CAPABILITIES_FILE, FONT_SIZES, THEME_FILE, refusals
from .parser import parse_theme_xml
from .serializer import open_patcher, serialize_file, serialize_theme
from .theme_folder import (
    NEW_FILE,
    compose_model,
    preview_theme,
    read_text,
    revision_of,
    theme_sources,
    written_files,
)
from .xml_input import decode_source, encode_source, parse_root, split_names, variable_containers, view_containers

# Tag -> the name of the list in `options` of the preview.
KINDS = {"variant": "variants", "colorScheme": "colorSchemes", "fontSize": "fontSizes", "aspectRatio": "aspectRatios"}
_FIXED = {"fontSize": tuple(FONT_SIZES), "aspectRatio": tuple(ASPECT_RATIOS)}     # names that ES-DE knows
_NAME = re.compile(r"""[^\s,<>&"'/\\${}]+""")
_FILE = re.compile(r"(?:[\w-][\w .-]*/)*[\w-][\w .-]*\.xml")
_EMPTY_FILE = """<theme>
    <view name="system">
    </view>
    <view name="gamelist">
    </view>
</theme>
"""


# ── Options ──────────────────────────────────────────────────────────────


def create_option(model: dict, options: dict[str, str], kind: str, name: str, label: str, source: str) -> dict:
    """
    Creates the option *name*: a copy of *source*, or empty without it.

    The copy repeats each block of the option *source*, in all files of the theme.
    A file that the block includes is not repeated: both options use it.
    """
    model = deepcopy(model)
    before = preview_theme(model, options)
    offered = before["options"][KINDS[kind]]
    existing = [each if isinstance(each, str) else each["name"] for each in offered]
    if kind in _FIXED and name not in _FIXED[kind]:
        raise ChangeError(f"ES-DE accepts only {', '.join(_FIXED[kind])}")
    if not _NAME.fullmatch(name) or name == "all":
        raise ChangeError("the name cannot be empty, be \"all\" or contain a space, a comma, quotes or the signs < > & / $")
    if name in existing:
        raise ChangeError(f'the theme already has "{name}"')
    if source and source not in existing:
        raise ChangeError(f'the theme does not have "{source}"')

    texts = _current_texts(model)
    changed = {CAPABILITIES_FILE: _declare(texts.get(CAPABILITIES_FILE), kind, name, label.strip() or name, source)}
    copies = 0
    for file, text in texts.items():
        if source and file != CAPABILITIES_FILE and (copied := _copy_blocks(text, kind, source, name)):
            changed[file] = copied
            copies += 1
    if not copies:
        _, patcher = open_patcher(texts[THEME_FILE])
        patcher.append(0, [f"<{kind} name={quoteattr(name)}>", f"</{kind}>"], (kind,))
        changed[THEME_FILE] = _text(texts[THEME_FILE], patcher)
    result = _with_texts(model, changed)

    after = {**options, kind: name}
    if source:
        if _shown(result["model"], after) != _shown(model, {**options, kind: source}):
            raise ChangeError(f'the copy is not the same as "{source}"; the theme did not change')
    else:
        known = refusals(*_written(model, options), kind)
        new = [cause for cause in refusals(*_written(result["model"], after), kind) if cause not in known]
        if new:
            raise ChangeError(f"empty, it would make ES-DE reject the theme. Start with a copy. Cause: {new[0]}")
    return result


def _declare(text: str | None, kind: str, name: str, label: str, source: str) -> str:
    """The capabilities.xml with the new option. ES-DE rejects a block with a name that is not in it."""
    text = text or "<themeCapabilities>\n</themeCapabilities>\n"
    _, patcher = open_patcher(text)
    if kind in _FIXED:
        patcher.append(0, [f"<{kind}>{name}</{kind}>"], (kind,))
        return _text(text, patcher)
    block = [f"<{kind} name={quoteattr(name)}>", f"\t<label>{escape(label)}</label>"]
    if kind == "variant":
        block.append("\t<selectable>true</selectable>")
        # `<override>` tells which variant to use when a game has no video or image.
        for ref, node in enumerate(parse_root(encode_source(text)).iter("*")):
            if source and node.tag == kind and node.get("name") == source:
                block += [f"\t{override}" for override in patcher.child_texts(ref, "override")]
    patcher.append(0, [*block, f"</{kind}>"], (kind,))
    return _text(text, patcher)


def _copy_blocks(text: str, kind: str, source: str, name: str) -> str | None:
    root = parse_root(encode_source(text))
    refs = {node: ref for ref, node in enumerate(root.iter("*"))}
    # `<fontSize>` is also a property: only the blocks matter.
    found = [refs[node] for node in variable_containers(root)
             if node.tag == kind and source in split_names(node.get("name", ""))]
    if not found:
        return None
    _, patcher = open_patcher(text)
    for ref in found:
        patcher.copy(ref, name)
    return _text(text, patcher)


# ── Files ────────────────────────────────────────────────────────────────


def create_file(model: dict, options: dict[str, str], path: str, file: str, container: int) -> dict:
    """Creates the file *path*, without elements, included in the block *container* of *file*."""
    path = path.strip().removeprefix("./")
    if not _FILE.fullmatch(path):
        raise ChangeError("write the path from the theme folder, with letters, numbers, - or _, and .xml at the end")
    if posixpath.basename(path).lower() in (THEME_FILE, CAPABILITIES_FILE):
        raise ChangeError(f"{posixpath.basename(path)} has its own use in ES-DE; choose another name")
    model = deepcopy(model)
    if path in (model.get("files") or {}) or read_text(model, path) is not None:
        raise ChangeError(f"the theme already has the file {path}")
    before = preview_theme(model, options)
    if not any((each["file"], each["container"]) == (file, container) for each in before["destinations"]):
        raise ChangeError("the chosen place is not on the screen")

    text = _current_texts(model)[file]
    root = parse_root(encode_source(text))
    refs = {node: ref for ref, node in enumerate(root.iter("*"))}
    _, patcher = open_patcher(text)
    relative = posixpath.relpath(path, posixpath.dirname(file) or ".")
    relative = relative if relative.startswith("../") else f"./{relative}"
    # With the parts that ES-DE reads before the <view> blocks, as authors do.
    patcher.append(refs[view_containers(root)[container]], [f"<include>{escape(relative)}</include>"],
                   ("variables", "colorScheme", "fontSize", "language", "include"))
    return _with_texts(model, {path: _EMPTY_FILE, file: _text(text, patcher)}, created={path})


# ── Text of the files ────────────────────────────────────────────────────


def _text(source: str, patcher) -> str:
    result = ("\ufeff" if source.startswith("\ufeff") else "") + patcher.text()
    parse_root(encode_source(result))
    return result


def _current_texts(model: dict) -> dict[str, str]:
    """The XML files of the theme with the pending edits, and capabilities.xml if it exists."""
    files = model.get("files") or {}
    texts = theme_sources(model)
    for file in texts:
        if file == THEME_FILE:
            texts[file] = decode_source(serialize_theme(model))
        elif file in files and file != CAPABILITIES_FILE:
            texts[file] = decode_source(serialize_file(files[file]["source"], files[file]))
    if CAPABILITIES_FILE not in texts and (capabilities := read_text(model, CAPABILITIES_FILE)) is not None:
        texts[CAPABILITIES_FILE] = capabilities
    return texts


def _with_texts(model: dict, texts: dict[str, str], created: set[str] = frozenset()) -> dict:
    """
    The model with these texts. `originals` are those of the files that the model did
    not have yet: the page puts them in the earlier history steps, for Undo.
    """
    files = dict(model.get("files") or {})
    originals = {}
    for file, text in texts.items():
        if file == THEME_FILE:
            model = {**model, **parse_theme_xml(encode_source(text))}
            files[file] = {"edits": {}}
            originals[file] = ""
            continue
        known = files.get(file)
        on_disk = None if known or file in created else read_text(model, file)
        if known:
            revision = known.get("revision", revision_of(encode_source(known["source"])))
        elif on_disk is None:
            revision = NEW_FILE
        else:
            revision = revision_of(encode_source(on_disk))
            originals[file] = on_disk
        files[file] = {"source": text, "edits": {}, "revision": revision}
    return {"model": {**model, "files": files}, "originals": originals}


def _written(model: dict, options: dict[str, str]) -> tuple:
    folder, theme_xml, files = written_files(model)
    return folder, theme_xml, options, files


def _shown(model: dict, options: dict[str, str]) -> dict:
    """What these options show, without telling which place of the theme it came from."""
    views = compose_model(model, options)["views"]
    return {(view, element["type"], element["name"]): (element["properties"], element.get("icons"))
            for view, elements in views.items() for element in elements}
