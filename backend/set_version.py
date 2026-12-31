"""Gives the version of a tag to the program: python set_version.py v0.2.3

The release workflow does this before it makes the executables. Thus a new release needs only a tag.
"""

import re
import sys
from pathlib import Path

# File -> the text around the version, and how many times it is there.
FILES = {
    "backend/app/main.py": (r'(FastAPI\([^)]*version=")[^"]+(")', 1),
    "frontend/package.json": (r'(\A\{\s*"name": "[^"]+",\s*"private": true,\s*"version": ")[^"]+(")', 1),
    "frontend/package-lock.json": (r'("name": "es-theme-editor-frontend",\s*"version": ")[^"]+(")', 2),
}


def set_version(tag: str, root: Path = Path(__file__).resolve().parents[1]) -> None:
    match = re.fullmatch(r"v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)", tag)
    if not match:
        raise SystemExit(f"the tag must be a version such as v0.2.3 or v0.3.0-beta, not {tag!r}")
    texts = {}
    for name, (pattern, times) in FILES.items():
        text = (root / name).read_bytes().decode()
        texts[name], found = re.subn(pattern, rf"\g<1>{match[1]}\g<2>", text)
        if found != times:
            raise SystemExit(f"the version is not in its place in {name}")
    for name, text in texts.items():
        (root / name).write_bytes(text.encode())


if __name__ == "__main__":
    set_version(sys.argv[1])
