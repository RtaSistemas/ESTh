"""Change the name and the place of an element, without losing anything that the theme says about it."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.change_element import ChangeError, move_element, rename_element
from app.main import app
from app.serializer import serialize_file, serialize_theme
from app.theme_folder import open_theme, preview_theme

client = TestClient(app, base_url="http://localhost:8000")
CAPABILITIES = """<themeCapabilities>
  <variant name="list"><label>List</label></variant><variant name="grid"><label>Grid</label></variant>
</themeCapabilities>"""


def view(content, names="gamelist"):
    return f'<view name="{names}">{content}</view>'


THEME = f"""<theme>
<variables><big>0.1</big></variables>
<include>./parts/more.xml</include>
{view('<text name="a, b"><pos>0 0</pos></text><textlist name="games"/>')}
<variant name="list">{view('<text name="a"><fontSize>${big}</fontSize></text>', "system, gamelist")}</variant>
<variant name="grid">{view('<text name="a"><color>FF0000</color></text>')}</variant>
</theme>"""
MORE = f"""<theme><!-- author -->
{view('<badges name="k"><pos>0 0</pos><slots>favorite</slots><customBadgeIcon badge="favorite">./../i/f.svg</customBadgeIcon>'
      '<unknown>./u.png</unknown></badges><image name="i"><path>./${big}/x.png</path><pos>0.5 0.5</pos></image>')}
</theme>"""

OTHER = "<theme>" + view('<text name="a"/>') + "</theme>"


@pytest.fixture
def model(tmp_path):
    files = {"theme.xml": THEME, "parts/more.xml": MORE, "capabilities.xml": CAPABILITIES,
             "parts/other.xml": OTHER, "bad.xml": "<theme>",
             ".esth-backup/theme-1.xml": THEME, "i/f.svg": "<svg/>"}
    for name, content in files.items():
        (tmp_path / name).parent.mkdir(exist_ok=True)
        (tmp_path / name).write_bytes(content.encode())      # on Windows, write_text changes the line ends
    return open_theme(str(tmp_path))["model"]


def written(model, file="theme.xml"):
    if file == "theme.xml":
        return serialize_theme(model).decode()
    return serialize_file(model["files"][file]["source"], model["files"][file]).decode()


def move(model, element, file, container, view="gamelist", copy=False, **options):
    return move_element(model, options, view, *element, (file, container), copy)


class TestRename:
    def test_every_definition_in_the_theme_changes_and_nothing_else(self, model):
        result = rename_element(model, "gamelist", "text", "a", "title")
        assert result["files"] == {"theme.xml": 3, "parts/other.xml": 1}
        expected = THEME.replace('"a, b"', '"title, b"').replace('name="a"', 'name="title"')
        assert written(result["model"]) == expected
        assert written(result["model"], "parts/other.xml") == OTHER.replace('"a"', '"title"')
        # An undo by the name also gives the file back.
        back = rename_element(result["model"], "gamelist", "text", "title", "a")["model"]
        assert (written(back), back["files"]["parts/other.xml"]["names"]) == (THEME, {})

    def test_only_the_same_type_changes(self, model):
        result = rename_element(model, "gamelist", "image", "i", "a")          # there is a <text name="a">
        assert written(result["model"]) == THEME
        assert '<image name="a">' in written(result["model"], "parts/more.xml")

    @pytest.mark.parametrize("name", ["", " ", "x y", "x,y", 'x"', "x<", "b", "a"])
    def test_a_name_that_is_not_correct_is_refused(self, model, name):
        with pytest.raises(ChangeError):
            rename_element(model, "gamelist", "text", "a", name)

    def test_the_other_view_is_not_the_same_element(self, tmp_path):
        """ES-DE keeps the elements of each view apart: the same name there is another element."""
        both = view('<text name="x"/>', "system") + view('<text name="x"/><text name="y"/>')
        theme = f'<theme><include>./more.xml</include>{both}<variant name="list">{both}</variant></theme>'
        more = f"<theme>{both}</theme>"
        for name, content in {"theme.xml": theme, "more.xml": more, "capabilities.xml": CAPABILITIES}.items():
            (tmp_path / name).write_bytes(content.encode())
        model = open_theme(str(tmp_path))["model"]
        system = view('<text name="x"/>', "system")
        result = rename_element(model, "system", "text", "x", "y")          # "y" is in the other view
        assert result["files"] == {"theme.xml": 2, "more.xml": 1}
        assert written(result["model"]) == theme.replace(system, system.replace('"x"', '"y"'))
        assert written(result["model"], "more.xml") == more.replace(system, system.replace('"x"', '"y"'))
        with pytest.raises(ChangeError):
            rename_element(model, "gamelist", "text", "x", "y")

    def test_a_block_of_both_views_joins_them(self, tmp_path):
        joint = view('<text name="x"/>', "system, gamelist")
        views = view('<text name="x"/>', "system") + view('<text name="x"/><text name="y"/>')
        theme = f"<theme><include>./more.xml</include>{views}</theme>"
        for name, content in {"theme.xml": theme, "more.xml": f"<theme>{joint}</theme>",
                              "capabilities.xml": CAPABILITIES}.items():
            (tmp_path / name).write_bytes(content.encode())
        model = open_theme(str(tmp_path))["model"]
        with pytest.raises(ChangeError, match="gamelist"):
            rename_element(model, "system", "text", "x", "y")
        result = rename_element(model, "system", "text", "x", "z")
        assert written(result["model"]) == theme.replace('"x"', '"z"')
        assert written(result["model"], "more.xml") == f"<theme>{joint}</theme>".replace('"x"', '"z"')

    def test_a_direct_block_of_both_views_stays_one_block(self, tmp_path):
        theme = "<theme>" + view('<text name="x"/>', "system, gamelist") + "</theme>"
        for name, content in {"theme.xml": theme, "capabilities.xml": CAPABILITIES}.items():
            (tmp_path / name).write_bytes(content.encode())
        model = open_theme(str(tmp_path))["model"]
        result = rename_element(model, "gamelist", "text", "x", "z")
        assert written(result["model"]) == theme.replace('"x"', '"z"')

    def test_a_new_element_and_a_theme_without_a_file(self):
        element = {"type": "text", "name": "n", "properties": {}}
        model = {"views": {"system": [], "gamelist": [element]}, "variables": {}, "warnings": []}
        assert 'name="m"' in written(rename_element(model, "gamelist", "text", "n", "m")["model"])
        assert element["name"] == "n"


class TestMove:
    def test_the_definitions_become_one_and_the_other_name_stays(self, model):
        result = move(model, ("text", "a"), "theme.xml", 0)
        text = written(result["model"])
        assert result["changed"] == []
        assert '<text name="b"><pos>0 0</pos></text>' in text
        assert "<pos>0 0</pos>\n" in text and "<fontSize>${big}</fontSize>" in text       # the variable stays
        assert view('<text name="a"><color>FF0000</color></text>') in text                # the other variant
        # The block belonged to both views: the element stays in both.
        shown = preview_theme(result["model"], {})["views"]
        assert [e["properties"]["fontSize"] for v in shown.values() for e in v if e["name"] == "a"] == [0.1, 0.1]

    def test_what_the_editor_does_not_know_goes_too_and_paths_still_work(self, model):
        result = move(model, ("badges", "k"), "theme.xml", 1)
        text = written(result["model"])
        assert '<customBadgeIcon badge="favorite">./i/f.svg</customBadgeIcon>' in text
        assert "<unknown>./parts/u.png</unknown>" in text
        assert "badges" not in written(result["model"], "parts/more.xml")
        assert result["changed"] == []
        text = written(move(model, ("image", "i"), "theme.xml", 0)["model"])
        assert "<path>./parts/${big}/x.png</path>" in text

    def test_a_path_to_a_folder_above_operates_in_es_de(self, model, tmp_path):
        """ES-DE does not find `../a.svg`: it accepts only `./../a.svg`."""
        image = '<image name="up"><path>./i/f.svg</path></image>'
        (tmp_path / "theme.xml").write_text(THEME.replace("</theme>", view(image) + "</theme>"))
        result = move(open_theme(str(tmp_path))["model"], ("image", "up"), "parts/more.xml", 0)
        assert "<path>./../i/f.svg</path>" in written(result["model"], "parts/more.xml")
        assert result["changed"] == []

    def test_a_later_edit_changes_only_its_property(self, model):
        moved = move(model, ("text", "a"), "parts/more.xml", 0)["model"]
        [_, element] = moved["files"]["parts/more.xml"]["added"].values()
        element["properties"] |= {"pos": [0.5, 0.5], "text": "x", "fontSize": 0.2}
        text = written(moved, "parts/more.xml")
        assert "<pos>0.50000 0.50000</pos>" in text and "<text>x</text>" in text and "<fontSize>0.2</fontSize>" in text
        element["properties"] |= {"pos": None, "fontSize": None}
        assert written(moved, "parts/more.xml").count("<fontSize>") == 1      # only the one of the system view

    def test_a_value_that_changes_is_reported(self, model):
        # `more.xml` is read after <variables>; the variable below applies only in the variant.
        model["source"] = model["source"].replace(
            '<variant name="list">', '<variant name="list"><variables><big>0.3</big></variables>')
        assert move(model, ("text", "a"), "theme.xml", 0)["changed"] == ["fontSize"]

    def test_a_copy_has_its_own_name_and_the_original_stays(self, model):
        result = move(model, ("text", "a"), "theme.xml", 2, copy=True)
        assert (result["name"], result["active"]) == ("a2", False)
        text = written(result["model"])
        assert text.replace("\n", "").count('name="a2"') == 1 and '"a, b"' in text
        shown = preview_theme(result["model"], {"variant": "grid"})["views"]["gamelist"]
        assert "a2" in [element["name"] for element in shown]

    @pytest.mark.parametrize("element, file, container, copy, cause", [
        (("text", "a"), "theme.xml", 2, False, "already has"),           # the grid variant already defines it
        (("textlist", "games"), "theme.xml", 1, True, "already has"),    # only one in each view
        (("text", "zz"), "theme.xml", 0, False, "is not on the screen"),
        (("text", "a"), "theme.xml", 9, False, "does not exist"),
        (("text", "a"), "../x.xml", 0, False, "does not exist"),
    ])
    def test_what_cannot_be_done_is_explained(self, model, element, file, container, copy, cause):
        with pytest.raises(ChangeError, match=cause):
            move(model, element, file, container, copy=copy)

    # ES-DE rejects a theme in which a property has no value; the options that are not chosen count too.
    @pytest.mark.parametrize("blocks, file, container", [
        ("<colorScheme name='dark'><variables><late>1</late></variables></colorScheme>"
         "<variant name='list'><variables><late>1</late></variables>PLACE</variant>", "theme.xml", 0),
        ("<variant name='list'><variables><late>1</late></variables>PLACE</variant>", "parts/more.xml", 0),
        ("<variant name='list'><variables><late>1</late></variables>PLACE</variant>", "theme.xml", 2),
        ("<variant name='list'><variables><late>1</late></variables>PLACE</variant>"
         "<variant name='grid'><aspectRatio name='4:3'>OTHER</aspectRatio></variant>", "theme.xml", 5),
    ])
    def test_a_place_where_a_variable_has_no_value_is_refused(self, model, blocks, file, container):
        text = '<text name="t"><pos>0 0</pos><lineSpacing>${late}</lineSpacing></text>'
        blocks = blocks.replace("PLACE", view(text)).replace("OTHER", view('<image name="z"/>'))
        capabilities = CAPABILITIES.replace("</theme", "<aspectRatio>16:9</aspectRatio><aspectRatio>4:3</aspectRatio>"
                                            "<colorScheme name='dark'/><colorScheme name='light'/></theme")
        folder = Path(model["folder"])
        (folder / "capabilities.xml").write_text(capabilities)
        (folder / "theme.xml").write_text(THEME.replace("</theme>", blocks + "</theme>"))
        model = open_theme(str(folder))["model"]
        with pytest.raises(ChangeError, match="lineSpacing.*has no value"):
            move(model, ("text", "t"), file, container, copy=True)

    def test_a_theme_that_already_has_the_problem_can_still_be_changed(self, model):
        model["source"] = model["source"].replace("${big}", "${nothing}")
        assert written(move(model, ("text", "a"), "theme.xml", 0)["model"]).count("${nothing}") == 2

    def test_a_block_for_all_variants_is_examined_with_the_chosen_one(self, model):
        text, clock = view('<text name="t"><lineSpacing>${late}</lineSpacing></text>'), view('<clock name="c"/>')
        blocks = (f"<variant name='grid'><variables><late>1</late></variables>{text}</variant>"
                  f"<variant name='all'>{clock}</variant>")
        model["source"] = model["source"].replace("</theme>", f"{blocks}</theme>")
        # Read with the variant list, ${late} has no value: the cause names the property once.
        with pytest.raises(ChangeError) as refusal:
            move(model, ("text", "t"), "theme.xml", 4, copy=True, variant="grid")
        assert str(refusal.value).count("rejects") == 0 and "lineSpacing" in str(refusal.value)

    def test_twice_and_back(self, model):
        moved = move(model, ("image", "i"), "theme.xml", 1)["model"]
        moved = move(moved, ("image", "i"), "theme.xml", 0)["model"]
        assert moved["files"]["theme.xml"]["added"] == {}
        assert written(moved).count('<image name="i">') == 1


class TestCopyToTheOtherView:
    def test_the_original_stays_and_the_copy_goes_to_the_main_part(self, model):
        result = move_element(model, {"variant": "list"}, "gamelist", "text", "a", ("theme.xml", 0), True, "system")
        copy = result["model"]["views"]["system"][-1]
        assert (copy["name"], list(copy["properties"]["pos"])) == (result["name"], [0, 0])
        assert result["model"]["views"]["gamelist"] == model["views"]["gamelist"]
        assert result["active"] and result["changed"] == []

    def test_the_copy_can_go_into_a_block(self, model):
        result = move_element(model, {}, "gamelist", "image", "i", ("parts/more.xml", 0), True, "system")
        [added] = result["model"]["files"]["parts/more.xml"]["added"].values()
        assert added["view"] == "system"

    def test_a_type_that_the_view_does_not_have_is_refused(self, model):
        with pytest.raises(ChangeError, match="the system view cannot have a <badges>"):
            move_element(model, {}, "gamelist", "badges", "k", ("theme.xml", 0), True, "system")

    def test_the_api_takes_the_view(self, model):
        body = {"model": model, "view": "gamelist", "type": "text", "name": "a", "file": "theme.xml", "container": 0,
                "copyIt": True, "toView": "system"}
        assert client.post("/element/move", json=body).json()["model"]["views"]["system"]


def test_the_api_explains_a_refusal(model):
    body = {"model": model, "view": "gamelist", "type": "text", "name": "a"}
    assert client.post("/element/rename", json=body | {"newName": "b"}).status_code == 422
    assert client.post("/element/rename", json=body | {"newName": "c"}).json()["files"]["theme.xml"] == 3
    body |= {"file": "theme.xml", "container": 9}
    assert "does not exist" in client.post("/element/move", json=body).json()["detail"]


def test_a_value_for_some_systems_keeps_the_one_before_it(model):
    model["source"] = model["source"].replace(
        "<fontSize>${big}</fontSize>",
        "<text>first</text><text>second</text><text>${system.name.autoCollections}</text>")
    text = written(move(model, ("text", "a"), "theme.xml", 0)["model"])
    assert "first" not in text
    assert text.count("second") == text.count("autoCollections") == 2       # in both views
    assert text.index("second") < text.index("autoCollections")


def test_a_path_with_a_variable_is_not_made_shorter(model):
    result = move(model, ("image", "i"), "parts/more.xml", 0, copy=True)["model"]     # an include without another edit
    assert written(result, "parts/more.xml").count("<path>./${big}/x.png</path>") == 2
    [element] = result["files"]["parts/more.xml"]["added"].values()
    element["base"][0][1] = "./${big}/../x.png"         # `${big}` can have more than one folder
    element["properties"]["path"] = "./${big}/../x.png"
    text = written(move(result, ("image", "i2"), "theme.xml", 0)["model"])
    assert "<path>./parts/${big}/../x.png</path>" in text


def test_a_name_that_was_removed_is_free(model):
    source = preview_theme(model, {})["files"]["parts/more.xml"]
    model["files"] = {"parts/more.xml": {"source": source, "edits": {}, "removed": [0]}}
    model["views"]["gamelist"].append({"type": "badges", "name": "new", "properties": {}})
    assert '<badges name="k">' in written(rename_element(model, "gamelist", "badges", "new", "k")["model"])
