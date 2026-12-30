"""A pasta do tema: o arquivo do usuário nunca se perde nem fica pela metade."""

import os
import sys

import pytest
from fastapi.testclient import TestClient

from app import theme_folder
from app.main import app
from app.theme_folder import FileChangedError, FolderError, find_image, list_folders, open_theme, save_theme

ORIGINAL = b'<theme>\r\n  <!-- c -->\r\n  <view name="system"><image name="a"><pos>0 0</pos></image></view>\r\n</theme>'
client = TestClient(app, base_url="http://localhost:8000")


@pytest.fixture
def folder(tmp_path):
    theme = tmp_path / "coleção"
    theme.mkdir()
    (theme / "theme.xml").write_bytes(ORIGINAL)
    return theme


def _files(folder):
    return sorted(p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file())


def _backups(folder):
    return [p.read_bytes() for p in sorted((folder / ".esth-backup").glob("*"))]


def _move(model, x):
    model["views"]["system"][0]["properties"]["pos"] = [x, 0]
    return ORIGINAL.replace(b"<pos>0 0</pos>", f"<pos>{x:.5f} 0.00000</pos>".encode())


class TestSave:
    def test_writes_the_edit_and_keeps_the_original(self, folder):
        opened = open_theme(str(folder))
        expected = _move(opened["model"], 0.5)
        saved = save_theme(opened["model"], opened["revision"])

        assert (folder / "theme.xml").read_bytes() == expected
        assert _backups(folder) == [ORIGINAL]
        assert saved["backup"].endswith(".xml")
        assert len(_files(folder)) == 2                      # nenhum temporário

    def test_without_edits_nothing_is_written(self, folder):
        opened = open_theme(str(folder))
        assert save_theme(opened["model"], opened["revision"])["backup"] is None
        assert _files(folder) == ["theme.xml"]

    def test_each_different_version_is_kept_once(self, folder):
        opened = open_theme(str(folder))
        model, revision = opened["model"], opened["revision"]
        versions = []
        for x in (0.1, 0.2, 0.0, 0.1):
            versions.append(_move(model, x))
            revision = save_theme(model, revision)["revision"]
        # 0.0 volta ao valor original, que o arquivo escreve como o autor escreveu.
        assert (folder / "theme.xml").read_bytes() == versions[0]
        assert sorted(_backups(folder)) == sorted([ORIGINAL, versions[0], versions[1]])

    def test_a_file_changed_by_another_program_is_not_replaced(self, folder):
        opened = open_theme(str(folder))
        _move(opened["model"], 0.5)
        other = ORIGINAL.replace(b"c -->", b"other -->")
        (folder / "theme.xml").write_bytes(other)

        with pytest.raises(FileChangedError):
            save_theme(opened["model"], opened["revision"])
        assert (folder / "theme.xml").read_bytes() == other

        save_theme(opened["model"], opened["revision"], force=True)
        assert _backups(folder) == [other]

    @pytest.mark.parametrize("step", ["fsync", "replace"])
    def test_a_failure_in_the_middle_keeps_the_file(self, folder, monkeypatch, step):
        opened = open_theme(str(folder))
        _move(opened["model"], 0.5)

        def fail(*_args):
            raise OSError(28, "No space left on device")

        monkeypatch.setattr(theme_folder.os, step, fail)
        with pytest.raises(FolderError, match="não mudou"):
            save_theme(opened["model"], opened["revision"])
        assert (folder / "theme.xml").read_bytes() == ORIGINAL
        assert _files(folder) == ["theme.xml"]

    def test_a_failure_after_the_backup_keeps_the_file(self, folder, monkeypatch):
        opened = open_theme(str(folder))
        _move(opened["model"], 0.5)
        real = os.replace

        def fail_on_the_theme(source, target):
            if target.name == "theme.xml":
                raise PermissionError(13, "Permission denied")
            real(source, target)

        monkeypatch.setattr(theme_folder.os, "replace", fail_on_the_theme)
        with pytest.raises(FolderError):
            save_theme(opened["model"], opened["revision"])
        assert (folder / "theme.xml").read_bytes() == ORIGINAL
        assert len(_files(folder)) == 2

    def test_a_read_only_file_is_respected(self, folder, monkeypatch):
        opened = open_theme(str(folder))
        _move(opened["model"], 0.5)
        monkeypatch.setattr(theme_folder.os, "access", lambda *_: False)   # root ignora o chmod
        with pytest.raises(FolderError, match="só de leitura"):
            save_theme(opened["model"], opened["revision"])
        assert _files(folder) == ["theme.xml"]

    def test_an_invalid_value_writes_nothing(self, folder):
        opened = open_theme(str(folder))
        opened["model"]["views"]["system"][0]["properties"]["size"] = [99, 99]
        assert client.post("/folder/save", json=opened).status_code == 422
        assert _files(folder) == ["theme.xml"]

    @pytest.mark.skipif(sys.platform == "win32", reason="permissões do POSIX")
    def test_the_permissions_of_the_file_stay(self, folder):
        (folder / "theme.xml").chmod(0o640)
        opened = open_theme(str(folder))
        _move(opened["model"], 0.5)
        save_theme(opened["model"], opened["revision"])
        assert (folder / "theme.xml").stat().st_mode & 0o777 == 0o640

    @pytest.mark.skipif(sys.platform == "win32", reason="links exigem permissão no Windows")
    def test_links_inside_stay_and_links_to_outside_are_refused(self, folder, tmp_path):
        (folder / "theme.xml").rename(folder / "real.xml")
        (folder / "theme.xml").symlink_to("real.xml")
        opened = open_theme(str(folder))
        expected = _move(opened["model"], 0.5)
        save_theme(opened["model"], opened["revision"])
        assert (folder / "theme.xml").is_symlink()
        assert (folder / "real.xml").read_bytes() == expected

        (tmp_path / "outside.xml").write_bytes(ORIGINAL)
        (folder / "theme.xml").unlink()
        (folder / "theme.xml").symlink_to(tmp_path / "outside.xml")
        with pytest.raises(FolderError, match="fora"):
            open_theme(str(folder))


class TestOpen:
    def test_reads_the_color_schemes(self, folder):
        (folder / "capabilities.xml").write_text(
            '<themeCapabilities><colorScheme name="dark"><label>Dark</label></colorScheme></themeCapabilities>'
        )
        assert [s["name"] for s in open_theme(str(folder))["colorSchemes"]] == ["dark"]

    def test_bad_capabilities_do_not_stop_the_theme(self, folder):
        (folder / "capabilities.xml").write_text("<oops")
        opened = open_theme(str(folder))
        assert opened["colorSchemes"] == []
        assert "capabilities.xml" in opened["model"]["warnings"][-1]

    @pytest.mark.parametrize("path", ["", "relative", "/does/not/exist", "a\x00b"])
    def test_a_bad_path_is_refused(self, path):
        assert client.post("/folder/open", json={"path": path}).status_code == 422

    def test_a_folder_without_a_theme_is_refused(self, tmp_path):
        with pytest.raises(FolderError, match="theme.xml"):
            open_theme(str(tmp_path))


class TestImages:
    def test_only_images_inside_the_folder(self, folder, tmp_path):
        (folder / "core").mkdir()
        (folder / "core" / "ção.PNG").write_bytes(b"image")
        (tmp_path / "secret.png").write_bytes(b"secret")

        assert find_image(str(folder), "./core/ção.PNG").read_bytes() == b"image"
        for path in ("../secret.png", str(tmp_path / "secret.png"), "theme.xml", "./core", "missing.png"):
            res = client.get("/folder/image", params={"folder": str(folder), "path": path})
            assert res.status_code == 404, path

    def test_a_script_in_an_svg_cannot_run(self, folder):
        (folder / "a.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'/>")
        res = client.get("/folder/image", params={"folder": str(folder), "path": "./a.svg"})
        assert res.headers["content-type"].startswith("image/svg")
        assert "sandbox" in res.headers["content-security-policy"]


def test_list_folders_shows_the_themes(folder, tmp_path):
    (tmp_path / "Other").mkdir()
    (tmp_path / ".hidden").mkdir()
    (tmp_path / "file.txt").write_text("x")

    listed = list_folders(str(tmp_path))
    assert [(f["name"], f["isTheme"]) for f in listed["folders"]] == [("coleção", True), ("Other", False)]
    assert listed["parent"] == str(tmp_path.resolve().parent)
    assert not listed["isTheme"]
    assert client.get("/folders").json()["path"] == str(list_folders(None)["path"])
