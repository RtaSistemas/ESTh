"""The theme folder: the user's file is never lost and never half written."""

import os
import sys

import pytest
from fastapi.testclient import TestClient

from app import theme_folder
from app.main import app
from app.serializer import ThemeSerializeError
from app.source_patch import SourcePatcher
from app.theme_folder import revision_of as revision_of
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
        saved = save_theme(opened["model"], {"theme.xml": opened["revision"]})

        assert (folder / "theme.xml").read_bytes() == expected
        assert _backups(folder) == [ORIGINAL]
        assert [name.endswith(".xml") for name in saved["backups"]] == [True]
        assert len(_files(folder)) == 2                      # no temporary file

    def test_without_edits_nothing_is_written(self, folder):
        opened = open_theme(str(folder))
        assert save_theme(opened["model"], {"theme.xml": opened["revision"]})["backups"] == []
        assert _files(folder) == ["theme.xml"]

    def test_each_different_version_is_kept_once(self, folder):
        opened = open_theme(str(folder))
        model, revisions = opened["model"], {"theme.xml": opened["revision"]}
        versions = []
        for x in (0.1, 0.2, 0.0, 0.1):
            versions.append(_move(model, x))
            revisions = save_theme(model, revisions)["revisions"]
        # 0.0 goes back to the original value, which the file has as the author wrote it.
        assert (folder / "theme.xml").read_bytes() == versions[0]
        assert sorted(_backups(folder)) == sorted([ORIGINAL, versions[0], versions[1]])

    def test_a_file_changed_by_another_program_is_not_replaced(self, folder):
        opened = open_theme(str(folder))
        _move(opened["model"], 0.5)
        other = ORIGINAL.replace(b"c -->", b"other -->")
        (folder / "theme.xml").write_bytes(other)

        with pytest.raises(FileChangedError):
            save_theme(opened["model"], {"theme.xml": opened["revision"]})
        assert (folder / "theme.xml").read_bytes() == other

        save_theme(opened["model"], {"theme.xml": opened["revision"]}, force=True)
        assert _backups(folder) == [other]

    @pytest.mark.parametrize("step", ["fsync", "replace"])
    def test_a_failure_in_the_middle_keeps_the_file(self, folder, monkeypatch, step):
        opened = open_theme(str(folder))
        _move(opened["model"], 0.5)

        def fail(*_args):
            raise OSError(28, "No space left on device")

        monkeypatch.setattr(theme_folder.os, step, fail)
        with pytest.raises(FolderError, match="did not change"):
            save_theme(opened["model"], {"theme.xml": opened["revision"]})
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
            save_theme(opened["model"], {"theme.xml": opened["revision"]})
        assert (folder / "theme.xml").read_bytes() == ORIGINAL
        assert len(_files(folder)) == 2

    def test_a_read_only_file_is_respected(self, folder, monkeypatch):
        opened = open_theme(str(folder))
        _move(opened["model"], 0.5)
        monkeypatch.setattr(theme_folder.os, "access", lambda *_: False)   # root ignores chmod
        with pytest.raises(FolderError, match="read-only"):
            save_theme(opened["model"], {"theme.xml": opened["revision"]})
        assert _files(folder) == ["theme.xml"]

    def test_an_invalid_value_writes_nothing(self, folder):
        opened = open_theme(str(folder))
        opened["model"]["views"]["system"][0]["properties"]["size"] = [99, 99]
        assert client.post("/folder/save", json={"model": opened["model"]}).status_code == 422
        assert _files(folder) == ["theme.xml"]

    @pytest.mark.skipif(sys.platform == "win32", reason="POSIX permissions")
    def test_the_permissions_of_the_file_stay(self, folder):
        (folder / "theme.xml").chmod(0o640)
        opened = open_theme(str(folder))
        _move(opened["model"], 0.5)
        save_theme(opened["model"], {"theme.xml": opened["revision"]})
        assert (folder / "theme.xml").stat().st_mode & 0o777 == 0o640

    @pytest.mark.skipif(sys.platform == "win32", reason="links need a permission on Windows")
    def test_links_inside_stay_and_links_to_outside_are_refused(self, folder, tmp_path):
        (folder / "theme.xml").rename(folder / "real.xml")
        (folder / "theme.xml").symlink_to("real.xml")
        opened = open_theme(str(folder))
        expected = _move(opened["model"], 0.5)
        save_theme(opened["model"], {"theme.xml": opened["revision"]})
        assert (folder / "theme.xml").is_symlink()
        assert (folder / "real.xml").read_bytes() == expected

        (tmp_path / "outside.xml").write_bytes(ORIGINAL)
        (folder / "theme.xml").unlink()
        (folder / "theme.xml").symlink_to(tmp_path / "outside.xml")
        with pytest.raises(FolderError, match="outside"):
            open_theme(str(folder))


MORE = b"""<?xml version="1.0"?>
<theme>\r
\t<!-- the author -->\r
\t<variant name="list">\r
\t\t<view name="system, gamelist">\r
\t\t\t<image name="b"><pos>0 0</pos><path>${x}.png</path></image>\r
\t\t\t<text name="t" />\r
\t\t</view>\r
\t</variant>\r
</theme>\r
"""


class TestOtherFiles:
    @pytest.fixture
    def model(self, folder):
        (folder / "parts").mkdir()
        (folder / "parts" / "more.xml").write_bytes(MORE)
        model = open_theme(str(folder))["model"]
        model["files"] = {"parts/more.xml": {"source": MORE.decode(), "edits": {}}}
        return model

    @staticmethod
    def _save(model, revisions=None, force=False):
        theme = revision_of(ORIGINAL)
        return save_theme(model, {"theme.xml": theme, **(revisions or {})}, force)

    @staticmethod
    def _edit(model, edits):
        model["files"]["parts/more.xml"]["edits"] = edits

    def test_only_the_edited_text_changes(self, folder, model):
        self._edit(model, {"0": {"pos": [0.5, 0.25], "path": "${x}.png"}, "1": {"text": "a & b"}})
        saved = self._save(model)

        assert (folder / "parts/more.xml").read_bytes() == MORE.replace(
            b"<pos>0 0</pos>", b"<pos>0.50000 0.25000</pos>"
        ).replace(b'<text name="t" />', b'<text name="t">\r\n\t\t\t\t<text>a &amp; b</text>\r\n\t\t\t</text>')
        assert (folder / "theme.xml").read_bytes() == ORIGINAL
        assert set(saved["revisions"]) == {"theme.xml", "parts/more.xml"}
        [backup] = (folder / ".esth-backup/parts").iterdir()
        assert backup.name.startswith("more-") and backup.read_bytes() == MORE

        # An undo of all gives the author's file back.
        self._edit(model, {})
        self._save(model, saved["revisions"])
        assert (folder / "parts/more.xml").read_bytes() == MORE

    @pytest.mark.parametrize("edits", [
        {}, {"0": {}}, {"0": {"pos": [0, 0]}}, {"0": {"path": "${x}.png"}}, {"1": {"text": ""}},
    ])
    def test_the_same_values_write_nothing(self, folder, model, edits):
        self._edit(model, edits)
        assert self._save(model)["backups"] == []
        assert (folder / "parts/more.xml").read_bytes() == MORE

    def test_a_cleared_property_is_removed(self, folder, model):
        self._edit(model, {"0": {"pos": None}})
        self._save(model)
        assert (folder / "parts/more.xml").read_bytes() == MORE.replace(b"<pos>0 0</pos>", b"")

    @pytest.mark.parametrize("edits", [
        {"0": {"size": [99, 0]}}, {"7": {"pos": [0, 0]}}, {"-1": {"pos": [0, 0]}}, {"x": {"pos": [0, 0]}},
        {"0": {"invented": "1"}}, {"0": 5},
    ])
    def test_an_edit_that_is_not_correct_writes_nothing(self, folder, model, edits):
        self._edit(model, edits)
        _move(model, 0.5)
        res = client.post("/folder/save", json={"model": model, "revisions": {"theme.xml": revision_of(ORIGINAL)}})
        assert res.status_code == 422
        assert "parts/more.xml" in res.json()["detail"]
        assert (folder / "theme.xml").read_bytes() == ORIGINAL

    def test_a_block_of_the_theme_and_the_model_together(self, folder, model):
        block = b'<variant name="v"><view name="gamelist"><text name="t"><pos>1 1</pos></text></view></variant>'
        source = ORIGINAL.replace(b"</theme>", block + b"</theme>")
        (folder / "theme.xml").write_bytes(source)
        model = open_theme(str(folder))["model"]
        model["files"] = {"theme.xml": {"edits": {"0": {"pos": [0.5, 0.5]}}}}
        del model["views"]["system"][0]
        model["views"]["gamelist"].append({"type": "text", "name": "new", "properties": {"pos": [0, 0]}})
        save_theme(model, {"theme.xml": revision_of(source)})

        result = (folder / "theme.xml").read_bytes()
        assert block.replace(b"1 1", b"0.50000 0.50000") in result
        assert b'name="new"' in result and b'name="a"' not in result

    def test_a_changed_file_stops_all_the_files(self, folder, model):
        self._edit(model, {"0": {"pos": [0.5, 0.5]}})
        expected = _move(model, 0.5)
        other = MORE.replace(b"the author", b"another")
        (folder / "parts/more.xml").write_bytes(other)

        with pytest.raises(FileChangedError, match="more.xml"):
            self._save(model)
        assert (folder / "theme.xml").read_bytes() == ORIGINAL
        assert (folder / "parts/more.xml").read_bytes() == other

        self._save(model, force=True)
        assert (folder / "theme.xml").read_bytes() == expected
        assert [p.read_bytes() for p in (folder / ".esth-backup/parts").iterdir()] == [other]

    @pytest.mark.parametrize("disk_works_again", [True, False])
    def test_a_failure_in_the_second_file_restores_the_first(self, folder, model, monkeypatch, disk_works_again):
        self._edit(model, {"0": {"pos": [0.5, 0.5]}})
        edited = _move(model, 0.5)
        real, failed = os.replace, []

        def fail(source, target):
            if target.name == "more.xml" or (failed and not disk_works_again):
                failed.append(target)
                raise OSError(5, "Input/output error")
            real(source, target)

        monkeypatch.setattr(theme_folder.os, "replace", fail)
        with pytest.raises(FolderError, match="did not change" if disk_works_again else r"new version: .*theme\.xml"):
            self._save(model)
        assert (folder / "theme.xml").read_bytes() == (ORIGINAL if disk_works_again else edited)
        assert (folder / "parts/more.xml").read_bytes() == MORE
        assert not [name for name in _files(folder) if name.endswith(".tmp")]

    def test_a_file_outside_the_theme_is_refused(self, folder, model, tmp_path):
        (tmp_path / "out.xml").write_bytes(MORE)
        for name in ("../out.xml", str(tmp_path / "out.xml")):
            model["files"] = {name: {"source": MORE.decode(), "edits": {"0": {"pos": [1, 1]}}}}
            with pytest.raises(FolderError, match="outside"):
                self._save(model)
        assert (tmp_path / "out.xml").read_bytes() == MORE

    @pytest.mark.parametrize("source", [None, "<themeCapabilities/>", "<oops"])
    def test_a_source_that_is_not_a_theme_is_refused(self, model, source):
        model["files"]["parts/more.xml"]["source"] = source
        with pytest.raises(ThemeSerializeError, match="more.xml"):
            self._save(model)

    def test_a_variable_changes_in_its_own_block(self, folder, model):
        source = MORE.replace(b"\t<!-- the author -->", b"\t<!-- the author -->\r\n\t<variables><x>a</x><y/></variables>"
                              b'<colorScheme name="d"><variables> <x> a </x></variables></colorScheme>')
        (folder / "parts/more.xml").write_bytes(source)
        file = model["files"]["parts/more.xml"]
        file["source"] = source.decode()
        file["variables"] = {"0": "a", "1": "b & c", "2": "a"}
        file["edits"] = {"0": {"pos": [0.5, 0.5]}}
        self._save(model)
        assert (folder / "parts/more.xml").read_bytes() == source.replace(
            b"<y/>", b"<y>b &amp; c</y>"
        ).replace(b"<pos>0 0<", b"<pos>0.50000 0.50000<")

    def test_a_damaged_variable_is_refused(self, folder, model, monkeypatch):
        file = model["files"]["parts/more.xml"]
        file["source"] = "<theme><variables><x>a</x><y>b</y></variables></theme>"
        file["variables"] = {"0": "new"}
        real = SourcePatcher.text
        for damage in (("new", "other"), ("<y>b</y>", ""), ("<y>b", "<y>c")):
            monkeypatch.setattr(SourcePatcher, "text", lambda self, damage=damage: real(self).replace(*damage))
            with pytest.raises(ThemeSerializeError, match="canceled"):
                self._save(model)

    def test_a_variable_of_the_theme_file(self, folder, model):
        source = ORIGINAL.replace(b"<!-- c -->", b"<variables><x>FF0000</x></variables>")
        (folder / "theme.xml").write_bytes(source)
        model = open_theme(str(folder))["model"] | {"files": {"theme.xml": {"edits": {}, "variables": {"0": "0000FF"}}}}
        save_theme(model, {"theme.xml": revision_of(source)})
        assert (folder / "theme.xml").read_bytes() == source.replace(b"FF0000", b"0000FF")

    @pytest.mark.parametrize("variables", [{"0": ""}, {"0": " "}, {"5": "a"}, {"-1": "a"}, {"0": 3}, {"0": "a\x00"}])
    def test_a_variable_that_is_not_correct_writes_nothing(self, folder, model, variables):
        file = model["files"]["parts/more.xml"]
        file["source"] = "<theme><variables><x>a</x></variables></theme>"
        file["variables"] = variables
        with pytest.raises(ThemeSerializeError, match="more.xml"):
            self._save(model)
        assert (folder / "parts/more.xml").read_bytes() == MORE

    def test_elements_enter_and_leave_and_the_rest_stays(self, folder, model):
        file = model["files"]["parts/more.xml"]
        new = {"container": 1, "type": "text", "properties": {"text": "a & b"}}
        file["removed"] = [1]
        file["edits"] = {"1": {"text": "it is removed"}, "0": {"pos": [1, 1]}}
        file["added"] = {
            "new1": {**new, "view": "gamelist", "name": "n1"},
            "new2": {**new, "view": "gamelist", "name": "n2", "properties": {}},
            "new3": {**new, "view": "system", "name": "n3", "container": 0},
        }
        saved = self._save(model)

        # The <view name="system, gamelist"> does not get an element only of the gamelist.
        result = (folder / "parts/more.xml").read_bytes()
        assert result == (
            MORE.replace(b"0 0", b"1.00000 1.00000").replace(b'\t\t\t<text name="t" />\r\n', b"").replace(
                b"\t\t</view>\r\n",
                b'\t\t</view>\r\n\t\t<view name="gamelist">\r\n\t\t\t<text name="n1">\r\n'
                b"\t\t\t\t<text>a &amp; b</text>\r\n\t\t\t</text>\r\n"
                b'\t\t\t<text name="n2">\r\n\t\t\t</text>\r\n\t\t</view>\r\n',
            ).replace(
                b"</theme>",
                b'\t<view name="system">\r\n\t\t<text name="n3">\r\n\t\t\t<text>a &amp; b</text>\r\n'
                b"\t\t</text>\r\n\t</view>\r\n</theme>",
            )
        )
        assert (folder / "theme.xml").read_bytes() == ORIGINAL

        for change in ("removed", "added", "edits"):
            file[change] = {}
        self._save(model, saved["revisions"])
        assert (folder / "parts/more.xml").read_bytes() == MORE

    @pytest.mark.parametrize("change", [
        {"removed": [9]}, {"removed": [-1]}, {"removed": ["x"]}, {"removed": 5},
        *({"added": {"new1": {"container": 0, "view": "gamelist", "type": "text", "name": "n", "properties": {}} | wrong}}
          for wrong in ({"container": 9}, {"container": None}, {"view": "all"}, {"type": "sound"}, {"name": " "},
                        {"properties": {"invented": 1}}, {"properties": {"pos": [99]}}, {"properties": {"text": "\x01"}},
                        {"properties": None})),
        {"added": {"new1": {}}},
    ])
    def test_a_new_or_removed_element_that_is_not_correct_writes_nothing(self, folder, model, change):
        model["files"]["parts/more.xml"].update(change)
        res = client.post("/folder/save", json={"model": model, "revisions": {"theme.xml": revision_of(ORIGINAL)}})
        assert res.status_code == 422
        assert _files(folder) == ["parts/more.xml", "theme.xml"]
        assert (folder / "parts/more.xml").read_bytes() == MORE

    def test_the_main_part_of_the_theme_belongs_to_the_model(self, folder, model):
        new = {"container": 0, "view": "gamelist", "type": "text", "name": "n", "properties": {}}
        model["files"]["theme.xml"] = {"edits": {}, "added": {"new1": new}}
        with pytest.raises(ThemeSerializeError, match="destination"):
            self._save(model)

    @pytest.mark.parametrize("step", ["remove", "add"])
    def test_a_result_without_the_change_is_refused(self, folder, model, monkeypatch, step):
        model["files"]["parts/more.xml"] |= {"removed": [0], "added": {"new1": {
            "container": 0, "view": "gamelist", "type": "text", "name": "n", "properties": {}}}}
        monkeypatch.setattr(SourcePatcher, step, lambda *args: None)
        with pytest.raises(ThemeSerializeError):
            self._save(model)
        assert _files(folder) == ["parts/more.xml", "theme.xml"]

    def test_an_unknown_property_is_explained(self, model):
        model["files"] = {"parts/more.xml": {"source": MORE.decode(), "edits": {"0": {"invented": "1"}}}}
        with pytest.raises(ThemeSerializeError, match="does not have the property invented"):
            self._save(model)

    def test_a_result_that_is_not_the_edit_is_refused(self, folder, model, monkeypatch):
        """A defect in the editor itself must not reach the file."""
        self._edit(model, {"0": {"pos": [0.5, 0.5]}})
        real = SourcePatcher.text
        for damage in (("0.50000 0.50000", "0.9 0.9"), ("${x}.png", "y.png"), ('name="t"', 'name="u"'), ("</theme>", "")):
            monkeypatch.setattr(SourcePatcher, "text", lambda self, damage=damage: real(self).replace(*damage))
            with pytest.raises(ThemeSerializeError, match="canceled"):
                self._save(model)
        assert (folder / "parts/more.xml").read_bytes() == MORE

    def test_files_with_similar_names_have_their_own_backups(self, folder, model):
        (folder / "theme-parts.xml").write_bytes(ORIGINAL)
        model["files"] = {"theme-parts.xml": {"source": ORIGINAL.decode(), "edits": {"0": {"pos": [1, 1]}}}}
        self._save(model)
        _move(model, 0.5)
        self._save(model, {"theme-parts.xml": revision_of((folder / "theme-parts.xml").read_bytes())})
        assert _backups(folder) == [ORIGINAL, ORIGINAL]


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
