"""
The images, fonts, videos and animations in the folder of a theme, to choose a path without typing it.

A theme usually has one file for each system (`logos/snes.png`, `logos/gb.png`) and
one path for all of them: `logos/${system.theme}.png`. This module finds those paths in
the names of the files. It only reads names.
"""

import os
from pathlib import Path

from .systems import SYSTEMS
from .theme_folder import ASSET_SUFFIXES, SYSTEM_NAME as REFERENCE, theme_path

SYSTEM_THEMES = {theme for _, _, theme in SYSTEMS}


def list_assets(path: str, kind: str) -> dict:
    """The paths start at the folder of the theme and do not have `./`: this depends on the file that uses them."""
    folder = theme_path(path)
    files = sorted(_files(folder, ASSET_SUFFIXES[kind]), key=str.casefold)
    found: dict[str, set[str]] = {}
    for file in files:
        for pattern, system in _patterns(file):
            found.setdefault(pattern, set()).add(system)
    return {
        "files": files,
        # A folder with the name of one system, alone, is not a set of systems.
        "bySystem": [{"path": pattern, "systems": sorted(systems)} for pattern, systems in sorted(found.items())
                     if len(systems) > 1 or REFERENCE in pattern.rpartition("/")[2]],
        "systems": sorted(SYSTEM_THEMES),
    }


def _files(folder: Path, suffixes: set[str]):
    for parent, folders, names in os.walk(folder):      # does not follow links to folders
        folders[:] = [name for name in folders if not name.startswith(".")]
        for name in names:
            file = Path(parent, name)
            if name.startswith(".") or file.suffix.lower() not in suffixes:
                continue
            if file.is_symlink() and not file.resolve().is_relative_to(folder):
                continue
            yield file.relative_to(folder).as_posix()


def _patterns(file: str):
    """The path with `${system.theme}` in each place where the name of a system is."""
    *folders, name = file.split("/")
    stem, dot, suffix = name.rpartition(".")
    if stem in SYSTEM_THEMES:
        yield "/".join([*folders, REFERENCE + dot + suffix]), stem
    for index, folder in enumerate(folders):
        if folder in SYSTEM_THEMES:
            yield "/".join([*folders[:index], REFERENCE, *folders[index + 1:], name]), folder
