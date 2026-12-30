"""
Pasta do tema no disco: escolher, abrir, ler imagens e gravar o theme.xml.

É o único módulo que escreve nos arquivos do usuário, e só escreve o
theme.xml. A versão anterior vai antes para `.esth-backup/`, e a troca é
atômica: se algo falhar no meio, o arquivo que estava lá continua inteiro.
"""

import hashlib
import os
import shutil
import string
import tempfile
from datetime import datetime
from pathlib import Path

from .capabilities import CapabilitiesParseError, parse_capabilities
from .compose import compose
from .parser import parse_theme_xml
from .serializer import serialize_theme

THEME_FILE = "theme.xml"
BACKUP_FOLDER = ".esth-backup"
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}
FONT_SUFFIXES = {".ttf", ".otf", ".ttc"}


class FolderError(Exception):
    pass


class FileChangedError(FolderError):
    """O theme.xml no disco não é mais o que foi aberto."""


# ── Escolher ─────────────────────────────────────────────────────────────


def list_folders(path: str | None) -> dict:
    """Subpastas de *path* (ou da pasta pessoal), para a tela de escolha."""
    folder = _folder(path) if path else Path.home()
    try:
        names = sorted((entry.name for entry in os.scandir(folder)
                        if not entry.name.startswith(".") and _is_dir(entry)), key=str.casefold)
    except OSError as exc:
        raise FolderError(f"não é possível ler a pasta {folder}: {exc.strerror}") from exc
    return {
        "path": str(folder),
        "parent": None if folder.parent == folder else str(folder.parent),
        "isTheme": _has_theme(folder),
        "folders": [{"name": name, "path": str(folder / name), "isTheme": _has_theme(folder / name)}
                    for name in names],
        "places": [str(place) for place in _places() if place.is_dir()],
    }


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


def _folder(path: str) -> Path:
    try:
        folder = Path(path).expanduser()
        if not folder.is_absolute():
            raise FolderError(f"escreva o caminho completo da pasta: {path}")
        folder = folder.resolve()
        if folder.is_dir():
            return folder
    except (OSError, RuntimeError, ValueError) as exc:
        raise FolderError(f"caminho inválido: {path}") from exc
    raise FolderError(f"a pasta não existe: {path}")


def _inside(folder: Path, relative: str) -> Path:
    """Caminho dentro da pasta do tema; `..` e links para fora são recusados."""
    try:
        target = (folder / relative).resolve()
    except (OSError, RuntimeError, ValueError) as exc:
        raise FolderError(f"caminho inválido: {relative}") from exc
    if not target.is_relative_to(folder):
        raise FolderError(f"{relative} está fora da pasta do tema")
    return target


# ── Abrir ────────────────────────────────────────────────────────────────


def open_theme(path: str) -> dict:
    folder = _folder(path)
    content = _read(_theme_file(folder))
    model = parse_theme_xml(content)
    model["folder"] = str(folder)
    return {"model": model, "revision": _revision(content), "colorSchemes": _color_schemes(folder, model)}


def find_image(path: str, relative: str) -> Path:
    return _asset(path, relative, IMAGE_SUFFIXES, "a imagem")


def find_font(path: str, relative: str) -> Path:
    return _asset(path, relative, FONT_SUFFIXES, "a fonte")


def _asset(path: str, relative: str, suffixes: set[str], what: str) -> Path:
    file = _inside(_folder(path), relative)
    if file.suffix.lower() not in suffixes or not file.is_file():
        raise FolderError(f"{what} não existe: {relative}")
    return file


def preview_theme(model: dict, chosen: dict[str, str]) -> dict:
    """
    O tema montado como no ES-DE, com as alterações que ainda não foram salvas.

    Cada elemento diz em que posições de `model["views"]` ele está
    (`indices`), e cada propriedade, de que arquivo veio e, se for editável,
    de que posição (`index`).
    """
    folder = _folder(model.get("folder") or "")
    theme_xml = serialize_theme(model)
    result = compose(folder, theme_xml, chosen)
    written = parse_theme_xml(theme_xml)
    for view, elements in result["views"].items():
        index_of = _match(written["views"][view], model["views"].get(view, []))
        for element in elements:
            element["indices"] = [index_of[ref] for ref in element.pop("refs")]
            for source in element["sources"].values():
                source["index"] = index_of.get(source.pop("ref"))
    return result


def _match(written: list[dict], elements: list[dict]) -> dict[int, int]:
    """`ref` no arquivo gravado -> posição no modelo, pelo tipo e nome, em ordem."""
    positions: dict[tuple[str, str], list[int]] = {}
    for index, element in enumerate(elements):
        positions.setdefault((element["type"], element["name"]), []).append(index)
    return {element["ref"]: positions[element["type"], element["name"]].pop(0) for element in written}


def _theme_file(folder: Path) -> Path:
    target = _inside(folder, THEME_FILE)
    if not target.is_file():
        raise FolderError(f"a pasta não tem um arquivo {THEME_FILE}: {folder}")
    return target


def _color_schemes(folder: Path, model: dict) -> list[dict]:
    file = folder / "capabilities.xml"
    if not file.is_file():
        return []
    try:
        return parse_capabilities(_read(file))["colorSchemes"]
    except (CapabilitiesParseError, FolderError) as exc:
        model["warnings"].append(f"capabilities.xml não foi lido: {exc}")
        return []


def _read(file: Path) -> bytes:
    try:
        return file.read_bytes()
    except OSError as exc:
        raise FolderError(f"não é possível ler {file}: {exc.strerror}") from exc


def _revision(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


# ── Gravar ───────────────────────────────────────────────────────────────


def save_theme(model: dict, revision: str, force: bool = False) -> dict:
    """
    Grava o tema na pasta de onde ele veio.

    *revision* identifica o arquivo que o editor abriu ou gravou por último.
    Se o disco tem outra versão, recusa, a não ser com *force*.
    """
    folder = _folder(model.get("folder") or "")
    target = _theme_file(folder)
    result = serialize_theme(model)
    current = _read(target)

    if current != result:
        if _revision(current) != revision and not force:
            raise FileChangedError(f"outro programa mudou o arquivo {target} depois que você o abriu")
        # A troca atômica passaria por cima de um arquivo só de leitura.
        if not os.access(target, os.W_OK):
            raise FolderError(f"o arquivo é só de leitura: {target}")
        try:
            backup = _back_up(folder, current)
            _replace(target, result)
        except OSError as exc:
            raise FolderError(
                f"não foi possível gravar em {folder}: {exc.strerror or exc}. O {THEME_FILE} não mudou"
            ) from exc
    else:
        backup = None
    return {"revision": _revision(result), "backup": str(backup) if backup else None}


def _back_up(folder: Path, content: bytes) -> Path:
    """Guarda *content*; a mesma versão não é guardada duas vezes."""
    backups = _inside(folder, BACKUP_FOLDER)
    backups.mkdir(exist_ok=True)
    for existing in sorted(backups.glob("theme-*.xml")):
        if existing.read_bytes() == content:
            return existing
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    number, target = 1, backups / f"theme-{stamp}.xml"
    while target.exists():
        number += 1
        target = backups / f"theme-{stamp}-{number}.xml"
    _replace(target, content)
    return target


def _replace(target: Path, content: bytes) -> None:
    """Escreve ao lado e troca de uma vez: ninguém vê um arquivo pela metade."""
    handle, name = tempfile.mkstemp(dir=target.parent, prefix=f".{target.name}.", suffix=".tmp")
    temporary = Path(name)
    try:
        with os.fdopen(handle, "wb") as file:
            file.write(content)
            file.flush()
            os.fsync(file.fileno())
        if temporary.read_bytes() != content:
            raise OSError("o disco não devolveu o que foi gravado")
        if target.exists():
            shutil.copymode(target, temporary)
        else:
            temporary.chmod(0o644)
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)
