"""New variants, schemes, aspect ratios and files, without breaking the theme or losing what was there."""

import pytest
from fastapi.testclient import TestClient

import app.theme_folder as theme_folder
from app.change_element import ChangeError
from app.main import app
from app.theme_folder import FileChangedError, FolderError, open_theme, preview_theme, save_theme
from app.theme_structure import create_file, create_option

client = TestClient(app, base_url="http://localhost:8000")
CAPABILITIES = """<themeCapabilities>
  <!-- author -->
  <aspectRatio>16:9</aspectRatio>
  <fontSize>medium</fontSize>
  <colorScheme name="dark"><label>Dark</label></colorScheme>
  <variant name="list">
    <label language="pt_BR">Lista</label>
    <override><trigger>noMedia</trigger><useVariant>grid</useVariant></override>
  </variant>
  <variant name="grid"/>
  <transitions name="t"/>
</themeCapabilities>
"""
THEME = """<theme>
  <variables><gap>0.1</gap></variables>
  <include>./colors.xml</include>
  <view name="gamelist"><text name="t"><pos>0 0</pos><color>${main}</color></text></view>
  <variant name="list, grid">
    <view name="gamelist"><text name="t"><fontSize>0.1</fontSize></text></view>
  </variant>
  <variant name="list"><include>./parts/more.xml</include></variant>
  <variant name="all"><view name="gamelist"><clock name="c"/></view></variant>
</theme>
"""
COLORS = '<theme><colorScheme name="dark"><variables><main>FF0000</main></variables></colorScheme></theme>'
MORE = """<theme>
  <view name="gamelist"><text name="t"><fontSize>0.2</fontSize></text></view>
</theme>
"""
FILES = {"theme.xml": THEME, "capabilities.xml": CAPABILITIES, "colors.xml": COLORS, "parts/more.xml": MORE}


@pytest.fixture
def folder(tmp_path):
    (tmp_path / "parts").mkdir()
    for name, content in FILES.items():
        (tmp_path / name).write_bytes(content.encode())
    return tmp_path


@pytest.fixture
def opened(folder):
    return open_theme(str(folder))


def on_disk(folder):
    return {file.relative_to(folder).as_posix(): file.read_bytes().decode()
            for file in folder.rglob("*") if file.is_file() and ".esth-backup" not in file.parts}


def save(opened, model, revisions=None, **rest):
    return save_theme(model, revisions or {"theme.xml": opened["revision"]}, **rest)


def text(model, **options):
    elements = preview_theme(model, options)["views"]["gamelist"]
    return next(each["properties"] for each in elements if each["name"] == "t")


def test_a_copy_repeats_the_blocks_of_the_variant_and_nothing_else_changes(folder, opened):
    result = create_option(opened["model"], {}, "variant", "mine", "My & list", "list")
    save(opened, result["model"])
    files = on_disk(folder)
    assert files["theme.xml"] == THEME.replace("""  <variant name="list"><include>""", """  <variant name="mine">
    <view name="gamelist"><text name="t"><fontSize>0.1</fontSize></text></view>
  </variant>
  <variant name="list"><include>""").replace("""  <variant name="all">""",
                                             """  <variant name="mine"><include>./parts/more.xml</include></variant>
  <variant name="all">""")
    assert files["capabilities.xml"] == CAPABILITIES.replace('  <variant name="grid"/>\n', """  <variant name="grid"/>
  <variant name="mine">
    <label>My &amp; list</label>
    <selectable>true</selectable>
    <override><trigger>noMedia</trigger><useVariant>grid</useVariant></override>
  </variant>
""")
    assert (files["parts/more.xml"], files["colors.xml"]) == (MORE, COLORS)
    assert result["originals"] == {"capabilities.xml": CAPABILITIES, "theme.xml": ""}


def test_a_copy_has_the_edits_that_are_not_saved_and_is_independent(opened):
    model = opened["model"]
    model["files"] = {"theme.xml": {"edits": {"0": {"fontSize": 0.3}}}}
    model = create_option(model, {"variant": "grid"}, "variant", "mine", "", "grid")["model"]
    assert (text(model, variant="mine")["fontSize"], text(model, variant="grid")["fontSize"]) == (0.3, 0.3)
    # Position 1 is the text of the copy.
    model["files"]["theme.xml"]["edits"] = {"1": {"fontSize": 0.4}}
    assert (text(model, variant="mine")["fontSize"], text(model, variant="grid")["fontSize"]) == (0.4, 0.3)


def test_an_edit_in_an_included_file_goes_into_the_new_text(folder, opened):
    model = opened["model"]
    more = '<theme><variant name="list">' + MORE[7:-9] + "</variant></theme>"
    (folder / "parts/more.xml").write_bytes(more.encode())
    model["files"] = {"parts/more.xml": {"source": more, "edits": {"0": {"fontSize": 0.4}}}}
    result = create_option(model, {}, "variant", "mine", "", "list")
    assert result["model"]["files"]["parts/more.xml"]["source"].count("<fontSize>0.4<") == 2
    assert "parts/more.xml" not in result["originals"]              # the earlier steps already have the text
    save(opened, result["model"])                                   # and the version on the disk is the earlier one


@pytest.mark.parametrize("kind, name, source", [
    ("colorScheme", "light", "dark"), ("fontSize", "large", "medium"), ("aspectRatio", "4:3", "16:9"),
    ("aspectRatio", "4:3", ""), ("variant", "mine", ""), ("fontSize", "large", ""),
])
def test_each_kind_of_option(opened, kind, name, source):
    model = create_option(opened["model"], {}, kind, name, "", source)["model"]
    preview = preview_theme(model, {kind: name})
    assert preview["selected"][kind] == name
    assert not [warning for warning in preview["warnings"] if "rejects" in warning]
    # There is always a block of the new option, to put elements or variables in it.
    sources = [model["source"], *(file.get("source", "") for file in model["files"].values())]
    assert any(f'<{kind} name="{name}">' in source for source in sources)


def test_an_empty_option_that_would_break_the_theme_is_refused(opened):
    with pytest.raises(ChangeError, match="Start with a copy.*<color>"):
        create_option(opened["model"], {}, "colorScheme", "light", "", "")


def test_a_copy_that_would_not_be_equal_is_refused(folder):
    # ES-DE includes a file with any extension; the editor changes only the .xml ones.
    (folder / "more.inc").write_bytes(b'<theme><variant name="list">' + MORE[7:-9].encode() + b"</variant></theme>")
    (folder / "theme.xml").write_bytes(THEME.replace("./colors.xml</include>",
                                                     "./colors.xml</include><include>./more.inc</include>")
                                       .replace('<variant name="list"><include>./parts/more.xml</include></variant>', "")
                                       .replace('<fontSize>0.1</fontSize>', "").encode())
    model = open_theme(str(folder))["model"]
    assert text(model, variant="list")["fontSize"] == 0.2
    with pytest.raises(ChangeError, match='is not the same as "list"'):
        create_option(model, {}, "variant", "mine", "", "list")


@pytest.mark.parametrize("kind, name, source", [
    ("variant", "all", ""), ("variant", "", ""), ("variant", "a b", ""), ("variant", 'a"', ""), ("variant", "grid", ""),
    ("variant", "x", "none"), ("aspectRatio", "7:5", ""), ("fontSize", "huge", "medium"),
])
def test_a_name_that_is_not_correct_is_refused(opened, kind, name, source):
    with pytest.raises(ChangeError):
        create_option(opened["model"], {}, kind, name, "", source)


def test_a_theme_without_capabilities_gets_the_file(tmp_path):
    (tmp_path / "theme.xml").write_bytes(b"<theme/>")
    opened = open_theme(str(tmp_path))
    save(opened, create_option(opened["model"], {}, "variant", "one", "", "")["model"])
    assert '<variant name="one">' in on_disk(tmp_path)["capabilities.xml"]
    assert open_theme(str(tmp_path))["model"]


def test_a_new_file_is_included_and_can_have_elements(folder, opened):
    model = create_file(opened["model"], {}, "new/a b.xml", "theme.xml", 0)["model"]
    model["files"]["new/a b.xml"]["added"] = {
        "new1": {"container": 0, "view": "gamelist", "type": "clock", "name": "k", "properties": {}}}
    saved = save(opened, model)
    files = on_disk(folder)
    assert files["theme.xml"] == THEME.replace(
        "./colors.xml</include>\n", "./colors.xml</include>\n  <include>./new/a b.xml</include>\n")
    assert files["new/a b.xml"].index('<view name="gamelist">') < files["new/a b.xml"].index('<clock name="k">')
    assert len(saved["backups"]) == 1
    # Another save, with another edit, does not confuse the created file with one that already existed.
    model["files"]["new/a b.xml"]["added"]["new1"]["name"] = "z"
    save(opened, model, saved["revisions"])
    assert '<clock name="z">' in on_disk(folder)["new/a b.xml"]


def test_a_new_file_in_a_block_of_another_folder(opened):
    result = create_file(opened["model"], {"variant": "list"}, "x.xml", "parts/more.xml", 0)
    assert "<include>./../x.xml</include>" in result["model"]["files"]["parts/more.xml"]["source"]
    destinations = preview_theme(result["model"], {"variant": "list"})["destinations"]
    assert "x.xml" in [each["file"] for each in destinations]


@pytest.mark.parametrize("path", [
    "", "a", "a.txt", "../a.xml", "/a.xml", "a/../b.xml", ".a/b.xml", "a\\b.xml", "C:/a.xml", "colors.xml",
    "snes/theme.xml", "Capabilities.xml", "a<.xml", "${x}.xml",
])
def test_a_path_that_is_not_correct_is_refused(opened, path):
    with pytest.raises(ChangeError):
        create_file(opened["model"], {}, path, "theme.xml", 0)


def test_the_same_path_twice_is_refused_before_the_save(opened):
    model = create_file(opened["model"], {}, "x.xml", "theme.xml", 0)["model"]
    with pytest.raises(ChangeError, match="already has the file x.xml"):
        create_file(model, {}, "x.xml", "theme.xml", 0)


def test_two_changes_and_undo_give_the_files_back(folder, opened):
    first = create_option(opened["model"], {}, "variant", "a", "", "list")
    second = create_option(first["model"], {}, "variant", "b", "", "a")
    assert second["originals"] == {"theme.xml": ""}
    saved = save(opened, second["model"])
    undone = opened["model"] | {"files": {"capabilities.xml": {"source": CAPABILITIES, "edits": {}}}}
    save(opened, undone, saved["revisions"])
    assert on_disk(folder) == FILES


def test_a_file_that_changed_or_appeared_on_the_disk_is_not_replaced(folder, opened):
    model = create_file(create_option(opened["model"], {}, "variant", "a", "", "list")["model"],
                        {}, "new.xml", "theme.xml", 0)["model"]
    (folder / "capabilities.xml").write_bytes(CAPABILITIES.replace("author", "other").encode())
    (folder / "new.xml").write_bytes(b"<theme/>")
    before = on_disk(folder)
    with pytest.raises(FileChangedError, match="new.xml.*capabilities.xml"):
        save(opened, model)
    assert on_disk(folder) == before
    assert len(save(opened, model, force=True)["backups"]) == 3


@pytest.mark.parametrize("failing", [1, 2, 3])
def test_a_save_that_fails_leaves_the_theme_as_it_was(folder, opened, monkeypatch, failing):
    model = create_file(create_option(opened["model"], {}, "variant", "a", "", "list")["model"],
                        {}, "new.xml", "theme.xml", 0)["model"]
    order = []
    replace = theme_folder._replace

    def broken(target, content):
        if ".esth-backup" not in target.parts:
            order.append(target.name)
            if len(order) == failing:
                raise OSError("disk full")
        replace(target, content)

    monkeypatch.setattr(theme_folder, "_replace", broken)
    with pytest.raises(FolderError, match="The theme did not change"):
        save(opened, model)
    # What the others use goes first.
    assert order[:failing] == ["new.xml", "capabilities.xml", "theme.xml"][:failing]
    assert on_disk(folder) == FILES


def test_the_api(opened):
    body = {"model": opened["model"], "kind": "variant", "name": "a", "source": "list"}
    assert client.post("/theme/option", json=body).json()["originals"]["capabilities.xml"] == CAPABILITIES
    assert client.post("/theme/option", json=body | {"name": "grid"}).status_code == 422
    assert client.post("/theme/option", json=body | {"kind": "view"}).status_code == 422
    body = {"model": opened["model"], "path": "a.xml", "file": "theme.xml", "container": 9}
    assert client.post("/theme/file", json=body).status_code == 422
