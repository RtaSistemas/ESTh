"""
Puts the executable in the file that people download, with the licenses.

    python package.py dist/esth.exe ESTh-windows-x64.zip

Run it after PyInstaller, in the same Python environment, with `npm ci` done.
"""

import io
import json
import re
import sys
import tarfile
import zipfile
from importlib import metadata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LICENSE_FILE = re.compile(r"(licen[sc]e|copying|notice)", re.I)
README = """ESTh: visual editor for ES-DE themes

1. Start the program (Windows: esth.exe, Linux: ./esth).
2. The editor opens in your browser. Keep the other window open.
3. To stop ESTh, close that window or push Ctrl+C in it.

User guide and video: https://github.com/RtaSistemas/ESTh/blob/HEAD/docs/USERGUIDE.md
"""


def python_packages() -> dict[str, str]:
    """The licenses of the packages in requirements.txt, and of the ones that they need."""
    pending = [line for line in (ROOT / "backend/requirements.txt").read_text().splitlines()
               if line.strip() and not line.startswith("#")]
    found: dict[str, str] = {}
    while pending:
        requirement = pending.pop()
        name = re.match(r"[\w.-]+", requirement)[0].lower().replace("_", "-")
        if name in found:
            continue
        try:
            package = metadata.distribution(name)
        except metadata.PackageNotFoundError:       # for another system or an extra that is not used
            continue
        texts = [package.locate_file(file).read_text(encoding="utf-8", errors="replace")
                 for file in package.files or [] if ".dist-info" in str(file) and LICENSE_FILE.search(file.name)]
        info = package.metadata
        license_name = info.get("License-Expression") or info.get("License") or "see the project page"
        found[name] = f"{info['Name']} {package.version}\n\n" + ("\n\n".join(texts) or license_name)
        pending += package.requires or []
    return found


def page_packages() -> dict[str, str]:
    """The licenses of the packages that are in the page."""
    modules = ROOT / "frontend/node_modules"
    pending = list(json.loads((ROOT / "frontend/package.json").read_text())["dependencies"])
    found: dict[str, str] = {}
    while pending:
        name = pending.pop()
        folder = modules / name
        if name in found or name.startswith("@types/") or not folder.is_dir():
            continue
        package = json.loads((folder / "package.json").read_text(encoding="utf-8"))
        texts = [file.read_text(encoding="utf-8", errors="replace")
                 for file in sorted(folder.iterdir()) if file.is_file() and LICENSE_FILE.search(file.name)]
        found[name] = f"{name} {package['version']}\n\n" + ("\n\n".join(texts) or package.get("license", ""))
        pending += package.get("dependencies", {})
    return found


def python_license() -> str:
    folders = [Path(sys.base_prefix), Path(json.__file__).parents[1]]
    for file in (folder / name for folder in folders for name in ("LICENSE.txt", "LICENSE")):
        if file.is_file():
            return file.read_text(encoding="utf-8", errors="replace")
    return "Python Software Foundation License: https://docs.python.org/3/license.html"


def main(executable: str, output: str) -> None:
    python, page = python_packages(), page_packages()
    # A wrong folder would give an empty list without an error.
    if "lxml" not in python or "react" not in page:
        sys.exit("the packages are not installed: run pip install and npm ci first")
    parts = [f"Python {sys.version.split()[0]}\n\n{python_license()}", *(text for _, text in sorted((python | page).items()))]
    program = Path(executable)
    files = {
        program.name: program.read_bytes(),
        "README.txt": README.encode(),
        "LICENSE.txt": (ROOT / "LICENSE").read_bytes(),
        "THIRD-PARTY-LICENSES.txt": ("ESTh contains these programs.\n\n" + f"\n\n{'=' * 78}\n\n".join(parts)).encode(),
    }
    if output.endswith(".zip"):
        with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
            for name, content in files.items():
                archive.writestr(f"ESTh/{name}", content)
    else:                                           # a tar keeps the permission to execute
        with tarfile.open(output, "w:gz") as archive:
            for name, content in files.items():
                entry = tarfile.TarInfo(f"ESTh/{name}")
                entry.size, entry.mode = len(content), 0o755 if name == program.name else 0o644
                archive.addfile(entry, io.BytesIO(content))
    print(f"{output}: {', '.join(files)}")


if __name__ == "__main__":
    main(*sys.argv[1:])
