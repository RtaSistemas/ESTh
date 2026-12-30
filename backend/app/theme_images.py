"""
A check of the images of a theme: the systems without an image, the images that are
smaller than the others of their set, and the names that ES-DE does not read. It only reads.

A set is one path with `${system.theme}` (theme_assets.py). Nothing here is an error for
certain: many themes leave systems out, and have another image for them.
"""

import re
from collections import Counter

from .image_size import image_size
from .systems import SYSTEMS
from .theme_assets import REFERENCE, SYSTEM_THEMES, list_assets
from .theme_folder import theme_path

# Less than this is not a visible loss.
SMALLER = 1.1


def check_images(path: str) -> dict:
    folder = theme_path(path)
    assets = list_assets(path, "image")
    names = system_names()
    sets = []
    for found in assets["bySystem"]:
        pattern, systems = found["path"], found["systems"]
        usual, smaller = _sizes({name: image_size(folder / pattern.replace(REFERENCE, name)) for name in systems})
        sets.append({
            "path": pattern,
            "systems": systems,
            "usualSize": usual,
            "smaller": smaller,
            "misnamed": _misnamed(pattern, systems, assets["files"], names),
        })
    known: dict[str, str] = {}
    for _, full_name, theme in SYSTEMS:
        known.setdefault(theme, full_name)
    return {
        "sets": sets,
        "systems": [{"name": theme, "fullName": known[theme]} for theme in sorted(known)],
        "names": names,
    }


def _sizes(sizes: dict[str, tuple[int, int] | None]) -> tuple[tuple[int, int] | None, list[dict]]:
    """The size of at least half of the images, and those that ES-DE must make larger to be equal to it."""
    known = {system: size for system, size in sizes.items() if size}
    if not known:
        return None, []
    usual, count = Counter(known.values()).most_common(1)[0]
    if count < 3 or count * 2 < len(known):
        return None, []         # such as logos: each one has its own size
    smaller = []
    for system, size in known.items():
        times = min(usual[0] / size[0], usual[1] / size[1])
        if times >= SMALLER:
            smaller.append({"system": system, "size": size, "times": round(times, 1)})
    return usual, smaller


def simple(text: str) -> str:
    """`Super-Nintendo` and `super nintendo` are the same name."""
    return re.sub(r"[^a-z0-9]", "", text.lower())


def system_names() -> dict[str, str]:
    """
    The names that a person gives to a system, as `simple` writes them -> its name in a
    theme. A name of two systems is not here: a wrong image is worse than a question.
    """
    found: dict[str, set[str]] = {}
    seen: set[str] = set()
    # `snes` and `snesna` have the same full name: it means the main one, with the short name.
    for name, full_name, theme in sorted(SYSTEMS, key=lambda system: len(system[2])):
        found.setdefault(simple(name), set()).add(theme)
        if full_name in seen:
            continue
        seen.add(full_name)
        outside, _, inside = full_name.partition("(")
        for text in (outside, inside, full_name):
            words = text.split()
            # With and without the company: `Sega Mark III`, `Mark III`.
            for title in (" ".join(words), " ".join(words[1:])):
                if len(simple(title)) > 3:
                    found.setdefault(simple(title), set()).add(theme)
    names = {name: themes.pop() for name, themes in found.items() if len(themes) == 1}
    return names | {simple(theme): theme for theme in SYSTEM_THEMES}


def _misnamed(pattern: str, systems: list[str], files: list[str], names: dict[str, str]) -> list[dict]:
    """Files beside the set whose name is almost that of a system without an image."""
    folder, _, name = pattern.rpartition("/")
    if not name.startswith(REFERENCE):
        return []
    suffix = name[len(REFERENCE):]
    found = []
    for file in files:
        parent, _, own = file.rpartition("/")
        stem = own.removesuffix(suffix)
        if parent != folder or stem == own or stem in SYSTEM_THEMES:
            continue
        system = names.get(simple(stem))
        if system and system not in systems:
            found.append({"file": own, "system": system})
    return found
