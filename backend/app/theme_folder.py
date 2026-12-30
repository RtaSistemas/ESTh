"""
The theme folder on the disk: choose, open, read images and write.

This is the only module that writes to the user's files, and it writes only the
theme XML files that were edited or created in the editor, the images that the
user adds, and a new theme in a folder that did not exist. The previous version goes to `.esth-backup/` first, and the replacement is atomic: if something fails
halfway, the files that were there stay complete.
"""

import hashlib
import os
import re
import shutil
import string
import tempfile
from datetime import datetime
from pathlib import Path

from .capabilities import CapabilitiesParseError, parse_capabilities
from .compose import CAPABILITIES_FILE, THEME_FILE, compose
from .image_size import image_format
from .new_theme import theme_files
from .parser import parse_theme_xml
from .serializer import ThemeSerializeError, place_ids, serialize_file, serialize_theme
from .systems import SYSTEMS
from .xml_input import XmlInputError, decode_source, encode_source, parse_root

BACKUP_FOLDER = ".esth-backup"
SYSTEM_NAME = "${system.theme}"
NEW_FILE = ""       # `revision` of a file that is not on the disk yet
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}
FONT_SUFFIXES = {".ttf", ".otf", ".ttc"}
VIDEO_SUFFIXES = {".mp4", ".m4v", ".mkv", ".webm", ".avi", ".mov"}
ANIMATION_SUFFIXES = {".gif", ".json"}
# The files that a property can use, by `asset` of the schema.
ASSET_SUFFIXES = {"image": IMAGE_SUFFIXES, "font": FONT_SUFFIXES, "video": VIDEO_SUFFIXES,
                  "animation": ANIMATION_SUFFIXES}
# A name that is a folder in Linux, macOS and Windows.
_FOLDER_NAME = re.compile(r"""(?!\.|(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))[^<>:"/\\|?*\x00-\x1f]{0,99}[^<>:"/\\|?*\x00-\x1f. ]""",
                          re.IGNORECASE)


class FolderError(Exception):
    pass


class FileChangedError(FolderError):
    """A theme file on the disk is not what was opened any more."""


# ── Choose ───────────────────────────────────────────────────────────────


def list_folders(path: str | None) -> dict:
    """Subfolders of *path* (or of the themes of ES-DE, or of the home folder), for the folder chooser."""
    folder = theme_path(path) if path else _start()
    try:
        names = sorted((entry.name for entry in os.scandir(folder)
                        if not entry.name.startswith(".") and _is_dir(entry)), key=str.casefold)
    except OSError as exc:
        raise FolderError(f"cannot read the folder {folder}: {exc.strerror}") from exc
    return {
        "path": str(folder),
        "parent": None if folder.parent == folder else str(folder.parent),
        "isTheme": _has_theme(folder),
        "folders": [{"name": name, "path": str(folder / name), "isTheme": _has_theme(folder / name)}
                    for name in names],
        "places": [str(place) for place in _places() if place.is_dir()],
    }


def _start() -> Path:
    home, *themes = _places()[:3]
    return next((place for place in themes if place.is_dir()), home)


def _places() -> list[Path]:
    home = Path.home()
    places = [home, home / "ES-DE" / "themes", home / ".emulationstation" / "themes"]
    if os.name == "nt":
        places += [Path(f"{letter}:\\") for letter in string.ascii_uppercase]
    return places


def _is_dir(entry: os.DirEntry) -> bool:
    try:
        return entry.is_dir()
    except OSError:
        return False


def _has_theme(folder: Path) -> bool:
    try:
        return (folder / THEME_FILE).is_file()
    except OSError:
        return False


def theme_path(path: str) -> Path:
    try:
        folder = Path(path).expanduser()
        if not folder.is_absolute():
            raise FolderError(f"write the full path of the folder: {path}")
        folder = folder.resolve()
        if folder.is_dir():
            return folder
    except (OSError, RuntimeError, ValueError) as exc:
        raise FolderError(f"invalid path: {path}") from exc
    raise FolderError(f"the folder does not exist: {path}")


def _inside(folder: Path, relative: str) -> Path:
    """Path inside the theme folder; `..` and links to the outside are refused."""
    try:
        target = (folder / relative).resolve()
    except (OSError, RuntimeError, ValueError) as exc:
        raise FolderError(f"invalid path: {relative}") from exc
    if not target.is_relative_to(folder):
        raise FolderError(f"{relative} is outside the theme folder")
    return target


# ── Open ─────────────────────────────────────────────────────────────────


def open_theme(path: str) -> dict:
    folder = theme_path(path)
    content = _read(_theme_file(folder))
    model = parse_theme_xml(content)
    model["folder"] = str(folder)
    return {"model": model, "revision": revision_of(content), "colorSchemes": _color_schemes(folder, model)}


def find_image(path: str, relative: str) -> Path:
    return _asset(path, relative, IMAGE_SUFFIXES, "the image")


def find_font(path: str, relative: str) -> Path:
    return _asset(path, relative, FONT_SUFFIXES, "the font")


def find_animation(path: str, relative: str) -> Path:
    return _asset(path, relative, ANIMATION_SUFFIXES, "the animation")


def _asset(path: str, relative: str, suffixes: set[str], what: str) -> Path:
    file = _inside(theme_path(path), relative)
    if file.suffix.lower() not in suffixes or not file.is_file():
        raise FolderError(f"{what} does not exist: {relative}")
    return file


def preview_theme(model: dict, chosen: dict[str, str]) -> dict:
    """
    The theme built as in ES-DE, with the changes that are not saved yet.

    Each element tells at which positions of `model["views"]` it is
    (`indices`), and each property tells where it came from: the position in the
    model (`index`) or, elsewhere in the theme, the file and the position in it
    (`place`, the key of the edits in `model["files"]`).
    """
    result = compose_model(model, chosen)
    for key in ("definitions", "containers", "indexOf"):
        del result[key]
    return result


def compose_model(model: dict, chosen: dict[str, str]) -> dict:
    """`preview_theme`, plus what only change_element.py and new_variable.py use (the XML nodes and `indexOf`, by view)."""
    folder, theme_xml, others = written_files(model)
    files = model.get("files") or {}
    theme_ids = place_ids(model["source"], files.get(THEME_FILE) or {}, is_theme=True) if model.get("source") else None
    result = compose(folder, theme_xml, chosen, others, theme_ids)
    # The positions are those of the original text: the next edit uses them.
    result["files"] |= {_relative(folder, name): file["source"] for name, file in files.items()
                        if _relative(folder, name) in result["files"]}
    result["indexOf"] = {}
    written = parse_theme_xml(theme_xml)
    for view, elements in result["views"].items():
        index_of = result["indexOf"][view] = _match(written["views"][view], model["views"].get(view, []))
        for element in elements:
            element["indices"] = [index_of[ref] for ref in element.pop("refs")]
            for source in element["sources"].values():
                source["index"] = index_of.get(source.pop("ref"))
    return result


def written_files(model: dict) -> tuple[Path, bytes, dict]:
    """The folder, the theme.xml and the edited includes as they will be written, for `compose`."""
    folder = theme_path(model.get("folder") or "")
    files = model.get("files") or {}
    others = {_relative(folder, name): (content, None if name == CAPABILITIES_FILE else
                                        place_ids(files[name]["source"], files[name], is_theme=False))
              for name, (_, content) in _edited_files(folder, model).items()}
    return folder, serialize_theme(model), others


def to_compose(model: dict, options: dict[str, str]) -> tuple:
    """What `refusals` of compose.py needs."""
    folder, theme_xml, files = written_files(model)
    return folder, theme_xml, options, files


def _edited_files(folder: Path, model: dict) -> dict[str, tuple[bytes, bytes]]:
    """The includes that the model edits: path -> (original content, new content)."""
    files = {}
    for name, file in (model.get("files") or {}).items():
        if name == THEME_FILE:
            continue
        if not isinstance(file, dict) or not isinstance(file.get("source"), str):
            raise ThemeSerializeError(f"{name}: the original text of the file is missing")
        try:
            if name == CAPABILITIES_FILE:       # theme_structure.py changes it, in the text
                files[name] = (_capabilities(file["source"]),) * 2
                continue
            files[name] = encode_source(file["source"]), serialize_file(file["source"], file)
        except (ThemeSerializeError, UnicodeError, LookupError) as exc:
            raise ThemeSerializeError(f"{name}: {exc}") from exc
    return files


def _capabilities(source: str) -> bytes:
    content = encode_source(source)
    try:
        if (tag := parse_root(content).tag) == "themeCapabilities":
            return content
    except XmlInputError as exc:
        raise ThemeSerializeError(str(exc)) from exc
    raise ThemeSerializeError(f"the root is <{tag}>, not <themeCapabilities>")


def _relative(folder: Path, name: str) -> str:
    return _inside(folder, name).relative_to(folder).as_posix()


def _match(written: list[dict], elements: list[dict]) -> dict[int, int]:
    """`ref` in the written file -> position in the model, by type and name, in order."""
    positions: dict[tuple[str, str], list[int]] = {}
    for index, element in enumerate(elements):
        positions.setdefault((element["type"], element["name"]), []).append(index)
    return {element["ref"]: positions[element["type"], element["name"]].pop(0) for element in written}


def _theme_file(folder: Path, name: str = THEME_FILE) -> Path:
    target = _inside(folder, name)
    if not target.is_file():
        raise FolderError(f"the folder has no {name} file: {folder}")
    return target


def read_text(model: dict, name: str) -> str | None:
    """The text of an XML file of the folder on the disk; None if it does not exist."""
    target = _inside(theme_path(model.get("folder") or ""), name)
    if not target.exists():
        return None
    try:
        return decode_source(_read(target))
    except XmlInputError as exc:
        raise FolderError(f"{name}: {exc}") from exc


def theme_sources(model: dict) -> dict[str, str]:
    """
    The original text of each XML file of the folder that is part of a theme, also
    of those not used by the chosen options. What is already in the model comes from it.
    """
    folder = theme_path(model.get("folder") or "")
    found = {}
    for path in sorted(folder.rglob("*.xml")):
        name = path.relative_to(folder)
        if any(part.startswith(".") for part in name.parts) or not path.resolve().is_relative_to(folder):
            continue
        try:
            content = _read(path)
            if parse_root(content).tag == "theme":
                found[path.resolve().relative_to(folder).as_posix()] = decode_source(content)
        except XmlInputError:
            continue                        # the preview already warns
    known = {name: file["source"] for name, file in (model.get("files") or {}).items() if "source" in file}
    return {**found, **known, THEME_FILE: model.get("source") or found.get(THEME_FILE, "<theme/>")}


def _color_schemes(folder: Path, model: dict) -> list[dict]:
    file = folder / "capabilities.xml"
    if not file.is_file():
        return []
    try:
        return parse_capabilities(_read(file))["colorSchemes"]
    except (CapabilitiesParseError, FolderError) as exc:
        model["warnings"].append(f"capabilities.xml was not read: {exc}")
        return []


def _read(file: Path) -> bytes:
    try:
        return file.read_bytes()
    except OSError as exc:
        raise FolderError(f"cannot read {file}: {exc.strerror}") from exc


def revision_of(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


# ── Write ────────────────────────────────────────────────────────────────


def save_theme(model: dict, revisions: dict[str, str], force: bool = False) -> dict:
    """
    Writes the theme to the folder it came from: theme.xml and the edited includes.

    *revisions* (path -> version) identifies the files that the editor opened or
    wrote last; an include that it never wrote is compared with the original text
    in the model. If the disk has another version, nothing is written, unless
    *force* is set.
    """
    folder = theme_path(model.get("folder") or "")
    results = {THEME_FILE: serialize_theme(model)}
    expected = {THEME_FILE: revisions.get(THEME_FILE, "")}
    for name, (original, content) in _edited_files(folder, model).items():
        results[name] = content
        expected[name] = revisions.get(name) or model["files"][name].get("revision", revision_of(original))
    # A missing file, or a name that is not in capabilities.xml, breaks the
    # theme: what the others use goes first.
    results = dict(sorted(results.items(), key=lambda item: (expected[item[0]] != NEW_FILE,
                                                             item[0] != CAPABILITIES_FILE)))

    # Check everything first: either all files are written, or none.
    pending: list[tuple[str, Path, bytes | None]] = []
    changed = []
    for name, result in results.items():
        if expected[name] == NEW_FILE and not _inside(folder, name).exists():
            pending.append((name, _inside(folder, name), None))
            continue
        target = _theme_file(folder, name)
        current = _read(target)
        if current == result:
            continue
        if revision_of(current) != expected[name]:
            changed.append(str(target))
        # The atomic replacement would override a read-only file.
        if not os.access(target, os.W_OK):
            raise FolderError(f"the file is read-only: {target}")
        pending.append((name, target, current))
    if changed and not force:
        raise FileChangedError(f"another program changed {', '.join(changed)} after you opened it")

    backups = _write_all(folder, pending, results)
    return {"revisions": {name: revision_of(result) for name, result in results.items()}, "backups": backups}


def _write_all(folder: Path, pending: list[tuple[str, Path, bytes | None]], results: dict[str, bytes]) -> list[str]:
    """Writes each (path in the theme, file, content on the disk), with a backup; if one fails, the others go back."""
    replaced: list[tuple[Path, bytes | None]] = []
    try:
        backups = [str(_back_up(folder, name, current)) for name, _, current in pending if current is not None]
        for name, target, current in pending:
            target.parent.mkdir(parents=True, exist_ok=True)
            _replace(target, results[name])
            replaced.append((target, current))
    except OSError as exc:
        cause = f"cannot write to {folder}: {exc.strerror or exc}"
        if lost := [str(target) for target, content in replaced if not _restore(target, content)]:
            raise FolderError(
                f"{cause}. These files have the new version: {', '.join(lost)}. "
                f"The previous version is in {BACKUP_FOLDER}"
            ) from exc
        raise FolderError(f"{cause}. The theme did not change") from exc
    return backups


def add_images(path: str, pattern: str, images: dict[str, bytes], replace: set[str]) -> dict:
    """
    Copies images into the theme: *images* is system -> content, and *pattern* is the path
    with `${system.theme}` where the name of the system goes. An image that exists is
    replaced only if its system is in *replace*.
    """
    folder = theme_path(path)
    _theme_file(folder)
    suffix = Path(pattern).suffix.lower()
    if pattern.count("${") != 1 or SYSTEM_NAME not in pattern or suffix not in IMAGE_SUFFIXES \
            or any(part.startswith(".") for part in pattern.split("/")):
        raise FolderError(f"{pattern} is not a path for one image of each system")
    if unknown := set(images) - {theme for _, _, theme in SYSTEMS}:
        raise FolderError(f"ES-DE has no system with the name {', '.join(sorted(unknown))}")

    pending: list[tuple[str, Path, bytes | None]] = []
    results = {}
    for system, content in images.items():
        name = pattern.replace(SYSTEM_NAME, system)
        found = image_format(content)
        if found is None:
            raise FolderError(f"the image for {system} is not an image file, or it has a format that ES-DE does not read")
        if found != (".jpg" if suffix == ".jpeg" else suffix):
            raise FolderError(f"the image for {system} is a {found} file, and ES-DE looks for {name}. Convert it first")
        target = _inside(folder, name)
        current = _read(target) if target.exists() else None
        if current == content:
            continue
        if current is not None:
            if system not in replace:
                raise FolderError(f"{name} already exists")
            if not os.access(target, os.W_OK):
                raise FolderError(f"the file is read-only: {target}")
        results[name] = content
        pending.append((name, target, current))
    return {"files": list(results), "backups": _write_all(folder, pending, results)}


def create_theme(parent: str, name: str, layout: str) -> dict:
    """Makes the folder of a new theme in *parent*, and opens it. Never writes in a folder that exists."""
    place, name = theme_path(parent), name.strip()
    if not _FOLDER_NAME.fullmatch(name):
        raise FolderError("write a name that can be the name of a folder, without / \\ : * ? \" < > |")
    if _has_theme(place):
        raise FolderError(f"{place} is a theme. Select the folder that contains the themes")
    folder = place / name
    try:
        folder.mkdir()
    except FileExistsError as exc:
        raise FolderError(f"{folder} already exists") from exc
    except OSError as exc:
        raise FolderError(f"cannot write to {place}: {exc.strerror or exc}") from exc
    try:
        for path, content in theme_files(name, layout).items():
            (folder / path).parent.mkdir(parents=True, exist_ok=True)
            _replace(folder / path, content)
    except OSError as exc:
        shutil.rmtree(folder, ignore_errors=True)       # all that is in it was written here
        raise FolderError(f"cannot write to {folder}: {exc.strerror or exc}") from exc
    return open_theme(str(folder))


def _restore(target: Path, content: bytes | None) -> bool:
    """Puts back what was there; None is a file that this save created."""
    try:
        if content is None:
            target.unlink()
        else:
            _replace(target, content)
        return True
    except OSError:
        return False


def _back_up(folder: Path, name: str, content: bytes) -> Path:
    """Keeps *content* at the same path inside `.esth-backup`; the same version only once."""
    file = Path(_relative(folder, name)) if name != THEME_FILE else Path(name)
    backups = _inside(folder, f"{BACKUP_FOLDER}/{file.parent.as_posix()}")
    backups.mkdir(parents=True, exist_ok=True)
    # "theme" must not match the copies of "theme-simple".
    of_this_file = re.compile(re.escape(file.stem) + r"-\d{8}-\d{6}(-\d+)?" + re.escape(file.suffix))
    for existing in sorted(backups.iterdir()):
        if of_this_file.fullmatch(existing.name) and existing.read_bytes() == content:
            return existing
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    number, target = 1, backups / f"{file.stem}-{stamp}{file.suffix}"
    while target.exists():
        number += 1
        target = backups / f"{file.stem}-{stamp}-{number}{file.suffix}"
    _replace(target, content)
    return target


def _replace(target: Path, content: bytes) -> None:
    """Writes beside the file and swaps at once: nobody sees half a file."""
    handle, name = tempfile.mkstemp(dir=target.parent, prefix=f".{target.name}.", suffix=".tmp")
    temporary = Path(name)
    try:
        with os.fdopen(handle, "wb") as file:
            file.write(content)
            file.flush()
            os.fsync(file.fileno())
        if temporary.read_bytes() != content:
            raise OSError("the disk did not return what was written")
        if target.exists():
            shutil.copymode(target, temporary)
        else:
            temporary.chmod(0o644)
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)
