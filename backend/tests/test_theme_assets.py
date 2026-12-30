"""The files of the theme that a path can use: single ones, and one for each system."""

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.schema.es_de_elements import ELEMENTS, PropType
from app.theme_assets import list_assets
from app.theme_folder import FolderError

client = TestClient(app, base_url="http://localhost:8000")


@pytest.fixture
def folder(tmp_path):
    (tmp_path / "theme.xml").write_text("<theme/>")

    def add(*names):
        for name in names:
            (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
            (tmp_path / name).write_bytes(b"x")
        return tmp_path
    return add


def _patterns(theme, kind="image"):
    return {item["path"]: item["systems"] for item in list_assets(str(theme), kind)["bySystem"]}


def test_lists_the_files_of_the_kind_in_order_and_not_the_hidden_ones(folder):
    theme = folder("b.PNG", "images/a.svg", "fonts/x.ttf", "clip.mp4", ".git/c.png", ".esth-backup/d.png", ".e.png")
    assert list_assets(str(theme), "image")["files"] == ["b.PNG", "images/a.svg"]
    assert list_assets(str(theme), "font")["files"] == ["fonts/x.ttf"]
    assert list_assets(str(theme), "video")["files"] == ["clip.mp4"]


def test_names_of_systems_become_one_path_for_all(folder):
    theme = folder("images/art/snes.jpg", "images/art/gb.jpg", "images/art/other.jpg", "images/art/nes.png")
    assert _patterns(theme) == {"images/art/${system.theme}.jpg": ["gb", "snes"],
                                "images/art/${system.theme}.png": ["nes"]}


def test_the_system_can_be_the_name_of_the_folder(folder):
    theme = folder("systems/snes/logo.svg", "systems/gb/logo.svg", "systems/gb/only.svg")
    assert _patterns(theme) == {"systems/${system.theme}/logo.svg": ["gb", "snes"]}


def test_uses_the_name_that_the_theme_gets_and_tells_all_of_them(folder):
    result = list_assets(str(folder("logos/astrocade.png", "logos/astrocde.png")), "image")
    assert result["bySystem"] == [{"path": "logos/${system.theme}.png", "systems": ["astrocade"]}]
    assert "astrocade" in result["systems"] and "astrocde" not in result["systems"]
    assert len(set(result["systems"])) == len(result["systems"])


def test_a_link_to_the_outside_is_not_listed(folder, tmp_path_factory):
    theme = folder("a.png")
    outside = tmp_path_factory.mktemp("outside") / "secret.png"
    outside.write_bytes(b"x")
    try:
        (theme / "link.png").symlink_to(outside)
    except OSError:
        pytest.skip("this computer does not permit links")
    assert list_assets(str(theme), "image")["files"] == ["a.png"]


def test_the_route_and_its_errors(folder):
    theme = str(folder("a.png"))
    assert client.get("/folder/assets", params={"folder": theme, "kind": "image"}).json()["files"] == ["a.png"]
    assert client.get("/folder/assets", params={"folder": theme, "kind": "exe"}).status_code == 422
    assert client.get("/folder/assets", params={"folder": theme + "/no", "kind": "image"}).status_code == 422
    with pytest.raises(FolderError):
        list_assets("relative", "image")


def test_the_schema_tells_which_files_a_path_takes():
    elements = client.get("/schema").json()["elements"]
    kinds = {(tag, prop["name"]): prop["asset"] for tag, element in elements.items() for prop in element["properties"]}
    assert kinds["image", "path"] == kinds["video", "defaultImage"] == "image"
    assert kinds["video", "path"] == kinds["video", "default"] == "video"
    for tag, element in ELEMENTS.items():
        for prop in element.properties:
            assert (kinds[tag, prop.name] is not None) == (prop.type == PropType.PATH)
            assert (kinds[tag, prop.name] == "font") == (prop.name == "fontPath")


def test_only_the_animations_are_found_and_served(folder):
    theme = str(folder("fx/a.gif", "fx/b.json", "c.png"))
    assert list_assets(theme, "animation")["files"] == ["fx/a.gif", "fx/b.json"]
    got = [client.get("/folder/animation", params={"folder": theme, "path": path}).status_code
           for path in ("fx/a.gif", "fx/b.json", "c.png", "gone.gif", "../a.gif")]
    assert got == [200, 200, 404, 404, 404]
