"""The check of the images: systems, sizes and names."""

import struct
import zlib
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import theme_folder
from app.image_size import image_size
from app.main import app
from app.theme_folder import FolderError, add_images
from app.theme_images import check_images, simple, system_names


def png(width, height):
    header = b"IHDR" + struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + header + struct.pack(">I", zlib.crc32(header))


def webp(kind, data):
    return b"RIFF" + bytes(4) + b"WEBP" + kind + bytes(4) + data + bytes(20)


JPEG = b"\xff\xd8\xff\xe0\x00\x04ab\xff\xff\xc4\x00\x03x\xff\xc2\x00\x11\x08\x01\x2c\x01\x90" + bytes(12)


@pytest.mark.parametrize("content, size", [
    (png(640, 300), (640, 300)),
    (b"GIF89a" + struct.pack("<HH", 640, 300) + bytes(30), (640, 300)),
    (JPEG, (400, 300)),
    (webp(b"VP8X", bytes(4) + (639).to_bytes(3, "little") + (299).to_bytes(3, "little")), (640, 300)),
    (webp(b"VP8L", b"\x2f" + (639 | 299 << 14).to_bytes(4, "little")), (640, 300)),
    (webp(b"VP8 ", b"\0\0\0\x9d\x01\x2a" + struct.pack("<HH", 640, 300)), (640, 300)),
    (b"<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>", None),
    (b"\xff\xd8\xff\xe0", None), (b"\xff\xd8\xff\xe0\x00\x00" + bytes(40), None), (png(0, 5), None), (b"", None), (b"text" * 20, None),
])
def test_the_size_comes_from_the_first_bytes(tmp_path, content, size):
    (tmp_path / "a").write_bytes(content)
    assert image_size(tmp_path / "a") == size


@pytest.fixture
def theme(tmp_path):
    (tmp_path / "theme.xml").write_text("<theme/>")

    def add(files):
        for name, content in files.items():
            (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
            (tmp_path / name).write_bytes(content)
        return {item["path"].split("/")[0]: item for item in check_images(str(tmp_path))["sets"]}
    return add


def test_finds_the_images_that_are_smaller_than_the_others(theme):
    big = png(450, 1080)
    found = theme({"art/snes.png": big, "art/gb.png": big, "art/nes.png": big, "art/psx.png": png(134, 320),
                   "art/n64.png": png(440, 1060), "art/gba.png": png(200, 1080)})["art"]
    assert found["usualSize"] == (450, 1080)
    # Almost equal, or narrow with the same height, is not a loss.
    assert found["smaller"] == [{"system": "psx", "size": (134, 320), "times": 3.4}]


def test_a_set_where_each_image_has_its_own_size_has_no_usual_one(theme):
    sizes = {f"logos/{name}.png": png(100 + 50 * index, 80) for index, name in enumerate(["snes", "gb", "nes", "psx", "n64"])}
    found = theme(sizes | {"svg/snes.svg": b"<svg/>", "svg/gb.svg": b"<svg/>"})
    assert (found["logos"]["usualSize"], found["logos"]["smaller"]) == (None, [])
    assert found["svg"]["usualSize"] is None


def test_finds_a_name_that_is_almost_that_of_a_system(theme):
    x = png(9, 9)
    found = theme({"art/snes.png": x, "art/gb.png": x, "art/mega-drive.png": x, "art/Super Nintendo.png": x,
                   "art/_default.png": x, "art/auto-favorites.png": x, "art/PlayStation 2.jpg": x, "other/psx1.png": x})["art"]
    # snes already has its image, the .jpg is not in this set, and the others are names of ES-DE.
    assert found["misnamed"] == [{"file": "mega-drive.png", "system": "megadrive"}]


@pytest.mark.parametrize("name, system", [
    ("snes", "snes"), ("Super Nintendo", "snes"), ("Nintendo SNES", "snes"), ("Sega Mark III", "mark3"),
    ("PlayStation 2", "ps2"), ("xbox-one", "xboxone"), ("Game Boy", "gb"), ("iii", None), ("logo", None), ("", None),
])
def test_the_names_of_people_for_a_system(name, system):
    assert system_names().get(simple(name)) == system


# ── Add ──────────────────────────────────────────────────────────────────

PATTERN = "art/${system.theme}.png"


def _add(folder, images, replace=(), pattern=PATTERN):
    return add_images(str(folder), pattern, images, set(replace))


def _files(folder):
    return {f.relative_to(folder).as_posix() for f in folder.rglob("*") if f.is_file()}


def test_copies_each_image_with_the_name_of_its_system(theme, tmp_path):
    theme({"art/snes.png": png(5, 5)})
    result = _add(tmp_path, {"gb": png(6, 6), "nes": png(7, 7)})
    assert result == {"files": ["art/gb.png", "art/nes.png"], "backups": []}
    assert (tmp_path / "art/gb.png").read_bytes() == png(6, 6)
    assert _add(tmp_path, {"gb": png(6, 6)}, pattern="new/${system.theme}/logo.png")["files"] == ["new/gb/logo.png"]


def test_replaces_only_with_permission_and_keeps_the_previous_image(theme, tmp_path):
    theme({"art/snes.png": png(5, 5)})
    with pytest.raises(FolderError, match="art/snes.png already exists"):
        _add(tmp_path, {"gb": png(6, 6), "snes": png(8, 8)})
    assert _files(tmp_path) == {"theme.xml", "art/snes.png"}, "all or nothing"
    [backup] = _add(tmp_path, {"snes": png(8, 8)}, replace=["snes"])["backups"]
    assert Path(backup).read_bytes() == png(5, 5) and ".esth-backup/art/" in Path(backup).as_posix()
    assert (tmp_path / "art/snes.png").read_bytes() == png(8, 8)
    assert _add(tmp_path, {"snes": png(8, 8)}) == {"files": [], "backups": []}, "the same image is no change"


@pytest.mark.parametrize("images, pattern, message", [
    ({"snes": b"\xff\xd8\xff"}, PATTERN, "is a .jpg file"),
    ({"snes": b"MZ program"}, PATTERN, "not an image"),
    ({"../x": png(1, 1)}, PATTERN, "no system with the name"),
    ({"snes": png(1, 1)}, "../${system.theme}.png", "is not a path"),
    ({"snes": png(1, 1)}, "a/../../${system.theme}.png", "is not a path"),
    ({"snes": png(1, 1)}, "/tmp/${system.theme}.png", "outside"),
    ({"snes": png(1, 1)}, ".git/${system.theme}.png", "is not a path"),
    ({"snes": png(1, 1)}, "art/snes.png", "is not a path"),
    ({"snes": png(1, 1)}, "${system.theme}.xml", "is not a path"),
    ({"snes": png(1, 1)}, "${a}/${system.theme}.png", "is not a path"),
])
def test_refuses_what_es_de_would_not_read_and_what_is_outside(theme, tmp_path, images, pattern, message):
    theme({})
    with pytest.raises(FolderError, match=message):
        _add(tmp_path, images, pattern=pattern)
    assert _files(tmp_path) == {"theme.xml"}


def test_a_link_to_another_folder_is_refused(theme, tmp_path, tmp_path_factory):
    theme({})
    outside = tmp_path_factory.mktemp("outside")
    try:
        (tmp_path / "art").symlink_to(outside, target_is_directory=True)
    except OSError:
        pytest.skip("this computer does not allow links")
    with pytest.raises(FolderError, match="outside"):
        _add(tmp_path, {"snes": png(1, 1)})
    assert not list(outside.iterdir())


def test_a_failure_in_the_middle_puts_everything_back(theme, tmp_path, monkeypatch):
    theme({"art/snes.png": png(5, 5)})
    real = theme_folder._replace

    def fails(target, content):
        if target.name == "nes.png":
            raise OSError(28, "No space left on device")
        real(target, content)
    monkeypatch.setattr(theme_folder, "_replace", fails)
    with pytest.raises(FolderError, match="No space left.*did not change"):
        _add(tmp_path, {"snes": png(8, 8), "gb": png(1, 1), "nes": png(2, 2)}, replace=["snes"])
    assert (tmp_path / "art/snes.png").read_bytes() == png(5, 5) and not (tmp_path / "art/gb.png").exists()


def test_the_api_takes_the_files_and_checks_the_folder(theme, tmp_path):
    theme({"art/snes.png": png(5, 5)})
    client = TestClient(app, base_url="http://localhost:8000")
    form = {"folder": str(tmp_path), "pattern": PATTERN, "systems": ["gb", "nes"]}
    files = [("files", ("a b.png", png(6, 6))), ("files", ("c.png", png(7, 7)))]
    assert client.post("/folder/images", data=form, files=files).json()["files"] == ["art/gb.png", "art/nes.png"]
    [found] = client.get("/folder/images", params={"folder": str(tmp_path)}).json()["sets"]
    assert found["systems"] == ["gb", "nes", "snes"]
    twice = client.post("/folder/images", data=form | {"systems": ["gb", "gb"]}, files=files)
    assert (twice.status_code, twice.json()["detail"]) == (422, "each image must have its own system")
    other_site = client.post("/folder/images", data=form, files=files, headers={"Origin": "https://example.com"})
    assert other_site.status_code == 403
    assert client.get("/folder/images", params={"folder": str(tmp_path / "no")}).status_code == 422
