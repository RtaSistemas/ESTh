"""The documents describe the program that exists.

The test tutorial of CONTRIBUTING.md runs in frontend/e2e/new-theme.spec.ts.
"""

import json
import re
from pathlib import Path

import pytest

from app.main import app
from app.schema.es_de_elements import ELEMENTS
from app.serializer import serialize_theme

ROOT = Path(__file__).resolve().parents[2]
DOCS = {
    path: (ROOT / path).read_text(encoding="utf-8")
    for path in ("README.md", "CONTRIBUTING.md", "docs/USERGUIDE.md", "docs/REFERENCE.md", "docs/ARCHITECTURE.md",
                 "docs/release-notes.md")
}
GUIDE = DOCS["docs/USERGUIDE.md"]
REFERENCE = DOCS["docs/REFERENCE.md"]
ARCHITECTURE = DOCS["docs/ARCHITECTURE.md"]
CONTRIBUTING = DOCS["CONTRIBUTING.md"]
CLAUDE = (ROOT / "CLAUDE.md").read_text(encoding="utf-8")


def _section(text: str, title: str) -> str:
    return re.split(r"\n#{1,3} ", text.split(f"# {title}\n", 1)[1], maxsplit=1)[0]


def _tree(text: str) -> set[str]:
    """Paths of the files of a tree drawn with ├── and │."""
    paths, folders = set(), []
    for line in text.splitlines():
        match = re.match(r"^((?:[│ ]   )*)(?:[├└]── )?([\w./-]+)", line)
        if not match:
            continue
        depth = len(match[1]) // 4 + (1 if "── " in line else 0)
        folders[depth:] = [match[2].rstrip("/")]
        if not match[2].endswith("/"):
            paths.add("/".join(folders))
    return paths


def _source_files() -> set[str]:
    files = [*(ROOT / "backend/app").rglob("*.py"), *(ROOT / "frontend/src").rglob("*.*")]
    # No content of their own: entry points and package markers.
    ignored = {"__init__.py", "main.tsx", "vite-env.d.ts"}
    return {f.relative_to(ROOT).as_posix() for f in files if f.name not in ignored}


def test_the_table_of_elements_is_the_schema():
    rows = {
        name: (views, limit)
        for name, views, limit in re.findall(
            r"^\| `(\w+)` \| (\S+) \| (1|no limit) \|", _section(REFERENCE, "Supported elements"), re.M
        )
    }
    assert rows == {
        tag: (
            "both" if len(definition.views) == 2 else f"`{definition.views[0]}`",
            "1" if definition.instances_per_view == "single" else "no limit",
        )
        for tag, definition in ELEMENTS.items()
    }


def test_the_table_of_the_api_is_the_api():
    documented = set(re.findall(r"^\| `(GET|POST) (/[\w/]+)", _section(ARCHITECTURE, "API"), re.M))
    routes = {
        (method.upper(), path)
        for path, methods in app.openapi()["paths"].items()
        for method in methods
    }
    assert documented == routes


def _anchors(text: str) -> set[str]:
    # Inside a code block, `# text` is a comment and not a title.
    titles = re.findall(r"^#+ (.+)$", re.sub(r"```.*?```", "", text, flags=re.S), re.M)
    return {re.sub(r"[^\w\- ]", "", title.lower()).replace(" ", "-") for title in titles}


@pytest.mark.parametrize("document", [path for path in DOCS if path != "docs/release-notes.md"])
def test_each_link_and_picture_exists(document):
    links = re.findall(r"\]\((?!https?:)([^)#]*)#?([^)]*)\)", DOCS[document])
    assert len(links) > 5
    for path, anchor in links:
        file = (ROOT / document).parent / path if path else ROOT / document
        assert file.exists(), path
        assert not anchor or anchor in _anchors(file.read_text(encoding="utf-8")), f"{path}#{anchor}"


def test_each_picture_is_used_and_is_in_the_repository():
    used = {Path(path).name for text in DOCS.values() for path in re.findall(r"!\[[^\]]+\]\(([^)]+)\)", text)}
    assert used == {file.name for file in (ROOT / "docs/images").iterdir()}


def test_the_links_of_the_release_notes_exist():
    """These are full addresses, because the page of a release is not in the repository."""
    links = re.findall(r"RtaSistemas/ESTh/blob/HEAD/([^)#]+)#?([^)]*)\)", DOCS["docs/release-notes.md"])
    assert links
    for path, anchor in links:
        assert not anchor or anchor in _anchors(DOCS[path]), f"{path}#{anchor}"
        assert (ROOT / path).exists(), path


@pytest.mark.parametrize("name", [
    "New theme", "Create theme", "List", "Carousel", "Grid", "Variables", "Open theme folder", "Save", "Remove the value",
    "System", "Change only here",
])
def test_the_user_guide_uses_the_names_of_the_screen(name):
    assert f"**{name}**" in GUIDE
    assert any(name in file.read_text(encoding="utf-8") for file in (ROOT / "frontend/src").rglob("*.tsx"))


def test_the_version_is_the_same_in_all_places():
    page = json.loads((ROOT / "frontend/package.json").read_text(encoding="utf-8"))["version"]
    assert page == app.version


def test_the_list_of_files_is_complete():
    listed = {p for p in _tree(_section(ARCHITECTURE, "Files")) if p.startswith(("backend/app/", "frontend/src/"))}
    assert listed == _source_files()


def test_the_files_in_claude_md_exist():
    blocks = re.findall(r"^((?:backend|frontend)/\w+)/\n((?:[├│└].*\n)+)", CLAUDE, re.M)
    assert len(blocks) == 2
    for folder, tree in blocks:
        for path in re.findall(r"── (\S+\.\w+)", tree):
            assert (ROOT / folder / path).exists(), path


def test_the_example_of_the_internal_model_is_valid():
    model = json.loads(re.search(r"```json\n(.*?)```", _section(ARCHITECTURE, "Internal model"), re.S)[1])
    # The example shows the fields of an imported theme, but not the whole file.
    del model["source"], model["views"]["gamelist"][0]["ref"]
    assert b'<image name="frame1">' in serialize_theme(model)


@pytest.mark.parametrize("button", [
    "Open theme folder", "Save", "Undo", "Redo", "New theme", "Recent themes", "Add element", "Duplicate selected", "Remove selected",
    "Left", "Center", "Right", "Top", "Middle", "Bottom", "Across", "Down", "Selection", "Screen", "Import theme.xml", "Export theme.xml", "Import capabilities.xml",
    "Import variables", "Import assets folder", "Theme", "Create variant or file", "Transitions",
    "Images of the theme", "Grid", "Guides", "Fit",
])
def test_the_buttons_have_the_names_of_the_reference(button):
    screen = REFERENCE.split("\n## The screen\n")[1].split("\n## ")[0]
    assert re.search(rf"\*\*(\+ )?{re.escape(button)}\*\*", screen)
    pages = ("App.tsx", "components/ArrangePanel.tsx", "components/ElementList.tsx", "components/Viewport.tsx")
    assert any(button in (ROOT / "frontend/src" / page).read_text(encoding="utf-8") for page in pages)


@pytest.mark.parametrize("name", ["Show", "Full theme", "Only theme.xml", "Variant", "Colors", "Font", "Screen", "System"])
def test_the_preview_options_have_the_names_of_the_reference(name):
    assert f"**{name}**" in _section(REFERENCE, "Preview options")
    assert name in (ROOT / "frontend/src/components/PreviewOptionsBar.tsx").read_text(encoding="utf-8")


def test_the_versions_in_the_documents_are_the_versions_of_the_ci():
    ci = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
    python = re.search(r"Python (\d+\.\d+) or later", CONTRIBUTING)[1]
    node = re.search(r"Node\.js (\d+\.\d+\.\d+) or", CONTRIBUTING)[1]
    assert f'"{python}"' in ci
    assert f'"{node}"' in ci


def test_the_program_is_in_english():
    files = [*(ROOT / "backend/app").rglob("*.py"), ROOT / "backend/esth.py", ROOT / "frontend/index.html",
             *(f for f in (ROOT / "frontend/src").rglob("*.*") if f.suffix in (".ts", ".tsx", ".css"))]
    # Without accents, these words are not English and not names used in the code.
    word = re.compile(r"[áàâãéêíóôõúç]|\b(?:abrir|arquivo|cores|criar|elemento|mudar|pasta|para|salvar|tema|valor|variante)s?\b", re.I)
    found = [f"{file.name}:{number}: {line.strip()}" for file in files if file.name != "systems.py"     # Coupé, Pokémon
             for number, line in enumerate(file.read_text(encoding="utf-8").splitlines(), 1) if word.search(line)]
    assert not found
