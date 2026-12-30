"""
Pasta do tema no disco: escolher, abrir, ler imagens e gravar.

É o único módulo que escreve nos arquivos do usuário, e só escreve os XML do
tema que foram editados ou criados no editor. A versão anterior vai antes para `.esth-backup/`, e a
troca é atômica: se algo falhar no meio, os arquivos que estavam lá continuam
inteiros.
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
from .parser import parse_theme_xml
from .serializer import ThemeSerializeError, place_ids, serialize_file, serialize_theme
from .xml_input import XmlInputError, decode_source, encode_source, parse_root

BACKUP_FOLDER = ".esth-backup"
NEW_FILE = ""       # `revision` de um arquivo que ainda não está no disco
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}
FONT_SUFFIXES = {".ttf", ".otf", ".ttc"}


class FolderError(Exception):
    pass


class FileChangedError(FolderError):
    """Um arquivo do tema no disco não é mais o que foi aberto."""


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
    return {"model": model, "revision": revision_of(content), "colorSchemes": _color_schemes(folder, model)}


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
    (`indices`), e cada propriedade, de onde veio: a posição no modelo
    (`index`) ou, nos outros lugares do tema, o arquivo e a posição nele
    (`place`, a chave das edições em `model["files"]`).
    """
    result = compose_model(model, chosen)
    for key in ("definitions", "containers", "indexOf"):
        del result[key]
    return result


def compose_model(model: dict, chosen: dict[str, str]) -> dict:
    """`preview_theme`, mais o que só change_element.py e new_variable.py usam (os nós do XML e `indexOf`, por view)."""
    folder, theme_xml, others = written_files(model)
    files = model.get("files") or {}
    theme_ids = place_ids(model["source"], files.get(THEME_FILE) or {}, is_theme=True) if model.get("source") else None
    result = compose(folder, theme_xml, chosen, others, theme_ids)
    # As posições são as do texto original: é ele que uma próxima edição usa.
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
    """A pasta, o theme.xml e os includes editados como vão ser gravados, para o `compose`."""
    folder = _folder(model.get("folder") or "")
    files = model.get("files") or {}
    others = {_relative(folder, name): (content, None if name == CAPABILITIES_FILE else
                                        place_ids(files[name]["source"], files[name], is_theme=False))
              for name, (_, content) in _edited_files(folder, model).items()}
    return folder, serialize_theme(model), others


def _edited_files(folder: Path, model: dict) -> dict[str, tuple[bytes, bytes]]:
    """Os includes que o modelo edita: caminho -> (conteúdo original, conteúdo novo)."""
    files = {}
    for name, file in (model.get("files") or {}).items():
        if name == THEME_FILE:
            continue
        if not isinstance(file, dict) or not isinstance(file.get("source"), str):
            raise ThemeSerializeError(f"{name}: falta o texto original do arquivo")
        try:
            if name == CAPABILITIES_FILE:       # quem o muda é theme_structure.py, no texto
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
    raise ThemeSerializeError(f"a raiz é <{tag}>, e não <themeCapabilities>")


def _relative(folder: Path, name: str) -> str:
    return _inside(folder, name).relative_to(folder).as_posix()


def _match(written: list[dict], elements: list[dict]) -> dict[int, int]:
    """`ref` no arquivo gravado -> posição no modelo, pelo tipo e nome, em ordem."""
    positions: dict[tuple[str, str], list[int]] = {}
    for index, element in enumerate(elements):
        positions.setdefault((element["type"], element["name"]), []).append(index)
    return {element["ref"]: positions[element["type"], element["name"]].pop(0) for element in written}


def _theme_file(folder: Path, name: str = THEME_FILE) -> Path:
    target = _inside(folder, name)
    if not target.is_file():
        raise FolderError(f"a pasta não tem um arquivo {name}: {folder}")
    return target


def read_text(model: dict, name: str) -> str | None:
    """O texto de um XML da pasta no disco; None se ele não existe."""
    target = _inside(_folder(model.get("folder") or ""), name)
    if not target.exists():
        return None
    try:
        return decode_source(_read(target))
    except XmlInputError as exc:
        raise FolderError(f"{name}: {exc}") from exc


def theme_sources(model: dict) -> dict[str, str]:
    """
    O texto original de cada XML da pasta que é parte de um tema, também dos
    que não valem para as opções escolhidas. O que já está no modelo vem dele.
    """
    folder = _folder(model.get("folder") or "")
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
            continue                        # o preview já avisa
    known = {name: file["source"] for name, file in (model.get("files") or {}).items() if "source" in file}
    return {**found, **known, THEME_FILE: model.get("source") or found.get(THEME_FILE, "<theme/>")}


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


def revision_of(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


# ── Gravar ───────────────────────────────────────────────────────────────


def save_theme(model: dict, revisions: dict[str, str], force: bool = False) -> dict:
    """
    Grava o tema na pasta de onde ele veio: o theme.xml e os includes editados.

    *revisions* (caminho -> versão) identifica os arquivos que o editor abriu
    ou gravou por último; um include que ele nunca gravou é conferido com o
    texto original que está no modelo. Se o disco tem outra versão, nada é
    gravado, a não ser com *force*.
    """
    folder = _folder(model.get("folder") or "")
    results = {THEME_FILE: serialize_theme(model)}
    expected = {THEME_FILE: revisions.get(THEME_FILE, "")}
    for name, (original, content) in _edited_files(folder, model).items():
        results[name] = content
        expected[name] = revisions.get(name) or model["files"][name].get("revision", revision_of(original))
    # Um arquivo que falta, ou um nome que não está no capabilities.xml, derruba
    # o tema: o que é usado pelos outros vai primeiro.
    results = dict(sorted(results.items(), key=lambda item: (expected[item[0]] != NEW_FILE,
                                                             item[0] != CAPABILITIES_FILE)))

    # Primeiro confere tudo: ou todos os arquivos são gravados, ou nenhum.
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
        # A troca atômica passaria por cima de um arquivo só de leitura.
        if not os.access(target, os.W_OK):
            raise FolderError(f"o arquivo é só de leitura: {target}")
        pending.append((name, target, current))
    if changed and not force:
        raise FileChangedError(f"outro programa mudou o arquivo {', '.join(changed)} depois que você o abriu")

    replaced: list[tuple[Path, bytes | None]] = []
    try:
        backups = [str(_back_up(folder, name, current)) for name, _, current in pending if current is not None]
        for name, target, current in pending:
            target.parent.mkdir(parents=True, exist_ok=True)
            _replace(target, results[name])
            replaced.append((target, current))
    except OSError as exc:
        cause = f"não foi possível gravar em {folder}: {exc.strerror or exc}"
        if lost := [str(target) for target, content in replaced if not _restore(target, content)]:
            raise FolderError(
                f"{cause}. Estes arquivos ficaram com a versão nova: {', '.join(lost)}. "
                f"A versão anterior está em {BACKUP_FOLDER}"
            ) from exc
        raise FolderError(f"{cause}. O tema não mudou") from exc
    return {"revisions": {name: revision_of(result) for name, result in results.items()}, "backups": backups}


def _restore(target: Path, content: bytes | None) -> bool:
    """Volta ao que estava lá; None é um arquivo que esta gravação criou."""
    try:
        if content is None:
            target.unlink()
        else:
            _replace(target, content)
        return True
    except OSError:
        return False


def _back_up(folder: Path, name: str, content: bytes) -> Path:
    """Guarda *content* no mesmo caminho dentro de `.esth-backup`; a mesma versão, uma vez só."""
    file = Path(_relative(folder, name)) if name != THEME_FILE else Path(name)
    backups = _inside(folder, f"{BACKUP_FOLDER}/{file.parent.as_posix()}")
    backups.mkdir(parents=True, exist_ok=True)
    # "theme" não pode achar as cópias de "theme-simple".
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
