"""A new theme: correct for ES-DE with each option, simple to edit, and never over a file of the user."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import theme_folder
from app.compose import refusals
from app.main import app
from app.new_theme import LAYOUTS
from app.systems import SYSTEMS
from app.theme_folder import FolderError, create_theme, list_folders, open_theme, preview_theme, save_theme

client = TestClient(app, base_url="http://localhost:8000")


@pytest.mark.parametrize("layout", LAYOUTS)
def test_es_de_accepts_the_theme_and_the_preview_is_complete(tmp_path, layout):
    model = create_theme(str(tmp_path), "My theme & more", layout)["model"]
    folder = tmp_path / "My theme & more"
    assert model["folder"] == str(folder.resolve())
    assert model["warnings"] == ["the editor does not support the <include> block yet"]
    assert refusals(folder, (folder / "theme.xml").read_bytes(), {}, {}) == []
    for system in ("snes", "arcade", SYSTEMS[-1][0]):
        preview = preview_theme(model, {"system": system})
        assert preview["warnings"] == []
        types = [element["type"] for element in preview["views"]["gamelist"]]
        assert [each for each in types if each in ("textlist", "carousel", "grid")] == [LAYOUTS[layout]]
        assert "carousel" in [element["type"] for element in preview["views"]["system"]]


@pytest.mark.parametrize("layout", LAYOUTS)
def test_each_element_and_color_has_one_place(tmp_path, layout):
    preview = preview_theme(create_theme(str(tmp_path), "one", layout)["model"], {})
    for elements in preview["views"].values():
        for element in elements:
            assert len(element["indices"]) == 1 and element["places"] == []
    assert len(preview["destinations"]) == 1
    used = {index for elements in preview["views"].values() for element in elements
            for source in element["sources"].values() for index in source.get("uses", [])}
    assert used == set(preview["currentVariables"])     # no variable without a use
    assert {preview["variables"][index]["file"] for index in used} == {"colors.xml"}


def test_a_logo_with_the_name_of_the_system_replaces_its_text(tmp_path):
    model = create_theme(str(tmp_path), "logos", "list")["model"]
    def entry():
        return next(each for each in preview_theme(model, {"system": "snes"})["systemEntries"] if "SNES" in each["name"])
    assert entry()["image"] is None and entry()["text"]
    logos = tmp_path / "logos" / "images" / "logos"
    (logos / "snes.png").write_bytes((tmp_path / "logos" / "images" / "white.png").read_bytes())
    assert entry()["image"] == "images/logos/snes.png"


def test_the_new_theme_opens_and_saves_without_a_change(tmp_path):
    created = create_theme(str(tmp_path), "same", "grid")
    folder = tmp_path / "same"
    before = {file: file.read_bytes() for file in folder.rglob("*") if file.is_file()}
    assert open_theme(str(folder)) == created
    save_theme(created["model"], {"theme.xml": created["revision"]})
    assert {file: file.read_bytes() for file in folder.rglob("*") if file.is_file()} == before


@pytest.mark.parametrize("name", ["", "  ", ".", "..", ".hidden", "a/b", "a\\b", "../out", "a:b", "a?", "end.",
                                  "nul", "CON.txt", "x" * 101, "a\nb"])
def test_a_name_that_is_not_a_folder_name_is_refused(tmp_path, name):
    with pytest.raises(FolderError, match="name"):
        create_theme(str(tmp_path), name, "list")
    assert list(tmp_path.iterdir()) == []


def test_a_folder_that_exists_does_not_change(tmp_path):
    (tmp_path / "mine").mkdir()
    (tmp_path / "mine" / "theme.xml").write_text("<theme/>")
    with pytest.raises(FolderError, match="already exists"):
        create_theme(str(tmp_path), "mine", "list")
    assert [file.name for file in (tmp_path / "mine").iterdir()] == ["theme.xml"]


def test_a_theme_does_not_go_inside_another_theme(tmp_path):
    (tmp_path / "theme.xml").write_text("<theme/>")
    with pytest.raises(FolderError, match="is a theme"):
        create_theme(str(tmp_path), "inside", "list")
    assert not (tmp_path / "inside").exists()


def test_a_failure_leaves_nothing_behind(tmp_path, monkeypatch):
    write = theme_folder._replace
    def full(target: Path, content: bytes):
        if target.name == "theme.xml":
            raise OSError(28, "No space left on device")
        write(target, content)
    monkeypatch.setattr(theme_folder, "_replace", full)
    with pytest.raises(FolderError, match="No space left"):
        create_theme(str(tmp_path), "half", "list")
    assert list(tmp_path.iterdir()) == []


def test_the_chooser_starts_at_the_themes_of_es_de(tmp_path, monkeypatch):
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    assert list_folders(None)["path"] == str(tmp_path)
    (tmp_path / "ES-DE" / "themes").mkdir(parents=True)
    assert list_folders(None)["path"] == str(tmp_path / "ES-DE" / "themes")


def test_api(tmp_path):
    body = {"parent": str(tmp_path), "name": "api", "layout": "carousel"}
    response = client.post("/folder/new", json=body)
    assert response.status_code == 200 and response.json()["colorSchemes"] == [{"name": "dark", "displayName": "Dark"}]
    assert client.post("/folder/new", json=body).status_code == 422
    assert client.post("/folder/new", json={**body, "name": "other", "layout": "wheel"}).status_code == 422
