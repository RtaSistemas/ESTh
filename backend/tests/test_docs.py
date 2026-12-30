"""O README.md e o CLAUDE.md descrevem o programa que existe.

O tutorial do README é executado em frontend/e2e/files.spec.ts.
"""

import json
import re
from pathlib import Path

import pytest

from app.main import app
from app.schema.es_de_elements import ELEMENTS
from app.serializer import serialize_theme

ROOT = Path(__file__).resolve().parents[2]
README = (ROOT / "README.md").read_text(encoding="utf-8")
CLAUDE = (ROOT / "CLAUDE.md").read_text(encoding="utf-8")
# Dentro de um bloco de código, `# texto` é um comentário e não um título.
PROSE = re.sub(r"```.*?```", "", README, flags=re.S)


def _section(title: str) -> str:
    return re.split(r"\n#{1,3} ", README.split(f"# {title}\n", 1)[1], maxsplit=1)[0]


def _tree(text: str) -> set[str]:
    """Caminhos dos arquivos de uma árvore desenhada com ├── e │."""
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
    # Sem conteúdo próprio: pontos de entrada e marcadores de pacote.
    ignored = {"__init__.py", "main.tsx", "vite-env.d.ts"}
    return {f.relative_to(ROOT).as_posix() for f in files if f.name not in ignored}


def test_the_table_of_elements_is_the_schema():
    rows = {
        name: (views, limit)
        for name, views, limit in re.findall(
            r"^\| `(\w+)` \| (\S+) \| (1|no limit) \|", _section("Supported elements"), re.M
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
    documented = set(re.findall(r"^\| `(GET|POST) (/[\w/]+)", _section("API"), re.M))
    routes = {
        (method.upper(), path)
        for path, methods in app.openapi()["paths"].items()
        for method in methods
    }
    assert documented == routes


def test_each_internal_link_has_a_destination():
    titles = {
        re.sub(r"[^\w\- ]", "", title.lower()).replace(" ", "-")
        for title in re.findall(r"^#+ (.+)$", PROSE, re.M)
    }
    links = set(re.findall(r"\]\(#([^)]+)\)", README))
    assert links and links <= titles


def test_each_local_file_that_is_linked_exists():
    links = re.findall(r"\]\((?!https?:|#)([^)]+)\)", README)
    assert links
    assert [link for link in links if not (ROOT / link).exists()] == []


def test_the_list_of_files_in_the_readme_is_complete():
    listed = {p for p in _tree(_section("Files")) if p.startswith(("backend/app/", "frontend/src/"))}
    assert listed == _source_files()


def test_the_files_in_claude_md_exist():
    blocks = re.findall(r"^((?:backend|frontend)/\w+)/\n((?:[├│└].*\n)+)", CLAUDE, re.M)
    assert len(blocks) == 2
    for folder, tree in blocks:
        for path in re.findall(r"── (\S+\.\w+)", tree):
            assert (ROOT / folder / path).exists(), path


def test_the_example_of_the_internal_model_is_valid():
    model = json.loads(re.search(r"```json\n(.*?)```", _section("Internal model"), re.S)[1])
    # O exemplo mostra os campos de um tema importado, mas não o arquivo inteiro.
    del model["source"], model["views"]["gamelist"][0]["ref"]
    assert b'<image name="frame1">' in serialize_theme(model)


@pytest.mark.parametrize("button", [
    "Abrir pasta do tema", "Salvar", "Desfazer", "Refazer", "Novo tema", "Adicionar elemento", "Remover selecionado", "Esquerda", "Topo",
    "Centro H", "Centro V", "Importar theme.xml", "Exportar theme.xml", "Importar capabilities.xml",
    "Importar variáveis", "Importar pasta de assets", "Arquivo", "Criar variante ou arquivo", "Grade", "Ajustar",
])
def test_the_buttons_have_the_names_of_the_readme(button):
    screen = README.split("\n## The screen\n")[1].split("\n## ")[0]
    assert re.search(rf"\*\*(\+ )?{re.escape(button)}\*\*", screen)
    pages = ("App.tsx", "components/ElementList.tsx", "components/Viewport.tsx")
    assert any(button in (ROOT / "frontend/src" / page).read_text(encoding="utf-8") for page in pages)


@pytest.mark.parametrize("name", ["Mostrar", "Tema completo", "Só o theme.xml", "Variante", "Cores", "Fonte", "Tela", "Sistema"])
def test_the_preview_options_have_the_names_of_the_readme(name):
    assert f"**{name}**" in _section("Preview options")
    assert name in (ROOT / "frontend/src/components/PreviewOptionsBar.tsx").read_text(encoding="utf-8")


def test_the_versions_in_the_readme_are_the_versions_of_the_ci():
    ci = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
    python = re.search(r"Python (\d+\.\d+) or later", README)[1]
    node = re.search(r"Node\.js (\d+\.\d+\.\d+) or", README)[1]
    assert f'"{python}"' in ci
    assert f'"{node}"' in ci
