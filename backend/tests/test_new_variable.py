"""Create a variable and use it, without leaving the theme without a value in any option."""

import pytest
from fastapi.testclient import TestClient

from app.change_element import ChangeError
from app.main import app
from app.new_variable import create_variable, use_variable
from app.serializer import serialize_file, serialize_theme
from app.theme_folder import open_theme, preview_theme

client = TestClient(app, base_url="http://localhost:8000")
CAPABILITIES = """<themeCapabilities>
  <variant name="list"><label>L</label></variant><variant name="grid"><label>G</label></variant>
  <colorScheme name="dark"/><colorScheme name="light"/><colorScheme name="blue"/>
  <fontSize>medium</fontSize><fontSize>large</fontSize>
</themeCapabilities>"""
THEME = """<theme>
  <!-- author -->
  <include>./colors.xml</include>
  <view name="gamelist">
    <text name="t"><color>FF0000</color><fontSize>0.1</fontSize></text>
  </view>
  <variant name="grid"><view name="gamelist"><text name="t"><size>${late}</size></text></view></variant>
</theme>
"""
COLORS = """<theme>
  <colorScheme name="dark, light"><variables><main>111111</main></variables></colorScheme>
  <colorScheme name="dark"><variables>
    <only>222222</only>
    <word>abc</word>
  </variables></colorScheme>
  <colorScheme name="blue"/>
</theme>
"""


@pytest.fixture
def model(tmp_path):
    for name, content in {"theme.xml": THEME, "colors.xml": COLORS, "capabilities.xml": CAPABILITIES}.items():
        (tmp_path / name).write_bytes(content.encode())
    return open_theme(str(tmp_path))["model"]


def link(prop="color", **target):
    return {"view": "gamelist", "type": "text", "name": "t", "property": prop, "target": target or {"index": 0}}


def written(model, file="theme.xml"):
    if file == "theme.xml":
        return serialize_theme(model).decode()
    return serialize_file(model["files"][file]["source"], model["files"][file]).decode()


def shown(model, prop="color", **options):
    preview = preview_theme(model, options)
    [text] = preview["views"]["gamelist"]
    return text["properties"][prop]


def test_a_variable_for_the_whole_theme_goes_to_the_start_and_nothing_else_changes(model):
    result = create_variable(model, {}, "accent", " 00FF00 ", "theme", link())["model"]
    assert written(result) == THEME.replace(
        "<theme>", "<theme>\n  <variables>\n    <accent>00FF00</accent>\n  </variables>", 1
    ).replace("<color>FF0000</color>", "<color>${accent}</color>")
    assert [shown(result, colorScheme=scheme) for scheme in ("dark", "blue")] == ["00FF00", "00FF00"]
    # The second one goes into the same block.
    again = create_variable(result, {}, "other", "x", "theme")["model"]
    assert written(again).count("<variables>") == 1


@pytest.mark.parametrize("source", ["<theme/>", "<theme></theme>", "<theme>\n</theme>"])
def test_a_theme_without_blocks(model, source, tmp_path):
    (tmp_path / "theme.xml").write_bytes(source.encode())
    model = open_theme(str(tmp_path))["model"]
    model["views"]["gamelist"].append({"type": "text", "name": "t", "properties": {"pos": [0, 0]}})
    result = create_variable(model, {}, "a", "0.5", "theme", link("fontSize"))["model"]
    text = written(result)
    assert text.index("<a>0.5</a>") < text.index("<fontSize>${a}</fontSize>")
    assert shown(result, "fontSize") == 0.5


def test_each_color_scheme_can_have_its_value(model):
    result = create_variable(model, {}, "accent", "00FF00", "colorScheme", link())["model"]
    # One block for each scheme, those with fewer names first; all have a value, so theme.xml does not need one.
    assert "<variables>" not in written(result)
    assert written(result, "colors.xml") == COLORS.replace(
        "<main>111111</main>", "<main>111111</main><accent>00FF00</accent>"
    ).replace("<word>abc</word>", "<word>abc</word>\n    <accent>00FF00</accent>").replace(
        '<colorScheme name="blue"/>',
        '<colorScheme name="blue">\n    <variables>\n      <accent>00FF00</accent>\n    </variables>\n  </colorScheme>')

    # A new variable is edited by its key, before it is saved.
    preview = preview_theme(result, {"colorScheme": "blue"})
    [variable] = [each for each in preview["variables"] if each["name"] == "accent"]
    assert set(variable) == {"name", "value", "raw", "uses", "file", "place", "block"}
    result["files"]["colors.xml"]["newVariables"][variable["place"]]["text"] = "0000FF"
    assert [shown(result, colorScheme=scheme) for scheme in ("dark", "light", "blue")] == ["00FF00", "00FF00", "0000FF"]


def test_the_position_of_the_old_variables_does_not_change(model):
    result = create_variable(model, {}, "accent", "00FF00", "colorScheme")["model"]
    places = {each["name"]: each["place"] for each in preview_theme(result, {})["variables"]}
    assert {name: places[name] for name in ("main", "only", "word")} == {"main": 0, "only": 1, "word": 2}
    result["files"]["colors.xml"]["variables"] = {"2": "xyz"}
    assert "<word>xyz</word>" in written(result, "colors.xml")


def test_an_option_without_a_block_gets_the_value_from_the_theme(model, tmp_path):
    (tmp_path / "colors.xml").write_bytes(COLORS.replace('  <colorScheme name="blue"/>\n', "").encode())
    model = open_theme(str(tmp_path))["model"]
    result = create_variable(model, {}, "accent", "00FF00", "colorScheme", link())["model"]
    assert "<accent>00FF00</accent>" in written(result)
    assert shown(result, colorScheme="blue") == "00FF00"


def test_a_variable_that_already_exists_can_be_used(model):
    result = create_variable(model, {}, "size", "0.2", "theme")["model"]
    result = use_variable(result, {}, "size", link("fontSize"))["model"]
    assert "<fontSize>${size}</fontSize>" in written(result)
    assert shown(result, "fontSize") == 0.2


@pytest.mark.parametrize("name, cause", [
    ("only", "the color scheme light, the color scheme blue"),      # ES-DE would reject the theme in both
    ("none", "the options chosen now"),
    ("word", "has no value"),
])
def test_a_variable_without_a_value_in_some_option_is_refused(model, name, cause):
    with pytest.raises(ChangeError, match=cause):
        use_variable(model, {}, name, link())


def test_a_value_of_the_wrong_type_is_refused(model):
    with pytest.raises(ChangeError, match="is not a color"):
        create_variable(model, {}, "accent", "abc", "theme", link())
    with pytest.raises(ChangeError, match="outside the range"):
        create_variable(model, {}, "accent", "9", "theme", link("fontSize"))


def test_a_value_that_uses_a_variable_that_does_not_exist_yet_is_refused(model):
    with pytest.raises(ChangeError, match="another one that its value uses"):
        create_variable(model, {}, "path", "./${main}/x.png", "theme")
    # In the block of the scheme, `main` was already read; `system.theme` always exists.
    model["files"] = {}
    assert create_variable(model, {}, "path", "./${system.theme}/x.png", "theme")


@pytest.mark.parametrize("name", ["", "1a", "a b", "a<", "system.x", "xmlx", "ação", "main", "only"])
def test_a_name_that_is_not_correct_is_refused(model, name):
    with pytest.raises(ChangeError):
        create_variable(model, {}, name, "x", "theme")


def test_a_variable_only_for_some_systems_is_refused(model, tmp_path):
    (tmp_path / "megadrive.xml").write_bytes("<theme><variables><mine>00FF00</mine></variables></theme>".encode())
    (tmp_path / "theme.xml").write_bytes(THEME.replace("./colors.xml", "./${system.theme}.xml").encode())
    model = open_theme(str(tmp_path))["model"]
    with pytest.raises(ChangeError, match="the system 3do"):
        use_variable(model, {}, "mine", link())


def test_undo_after_a_save_gives_the_file_back(model):
    result = create_variable(model, {}, "accent", "00FF00", "colorScheme", link())["model"]
    del result["files"]["colors.xml"]["newVariables"]
    assert written(result, "colors.xml") == COLORS


def test_the_api(model):
    body = {"model": model, "name": "accent", "value": "00FF00", "scope": "theme", "link": link()}
    assert "newVariables" in client.post("/variable/create", json=body).json()["model"]["files"]["theme.xml"]
    assert client.post("/variable/create", json=body | {"name": "main"}).status_code == 422
    assert client.post("/variable/create", json=body | {"scope": "other"}).status_code == 422
    assert client.post("/variable/use", json=body | {"name": "main", "link": {}}).status_code == 422


def test_only_the_blocks_at_the_start_of_a_file_get_the_variable(model, tmp_path):
    """A block inside a variant is read later; `<fontSize>` in an element is a property."""
    theme = THEME.replace("</theme>", '<fontSize name="medium, large"><variables><x>1</x></variables></fontSize></theme>')
    theme = theme.replace('<variant name="grid">', '<variant name="grid"><fontSize name="large"/>')
    (tmp_path / "theme.xml").write_bytes(theme.encode())
    model = open_theme(str(tmp_path))["model"]
    result = create_variable(model, {}, "gap", "0.1", "fontSize")["model"]
    assert written(result) == theme.replace("<x>1</x>", "<x>1</x><gap>0.1</gap>")


def test_the_place_of_a_new_variable_does_not_count_the_font_size_property(model):
    # Positions: 0 is the theme; 1, the variant. The <fontSize> of the element does not count.
    model["files"] = {"theme.xml": {"edits": {}, "newVariables": {"new1": {"container": 1, "name": "a", "text": "1"}}}}
    assert '<variant name="grid"><variables>' in "".join(line.strip() for line in written(model).splitlines())


def test_a_variant_that_reads_the_property_before_the_variable_is_refused(model, tmp_path):
    first = '<view name="gamelist"><text name="t"><color>${mine}</color></text></view>'
    (tmp_path / "early.xml").write_bytes(f"<theme>{first}</theme>".encode())
    (tmp_path / "mine.xml").write_bytes("<theme><variables><mine>00FF00</mine></variables></theme>".encode())
    theme = ('<theme><variant name="list"><include>./mine.xml</include></variant>'
             '<variant name="grid"><include>./early.xml</include><include>./mine.xml</include></variant>'
             f'<variant name="list">{first.replace("${mine}", "FF0000")}</variant></theme>')
    (tmp_path / "theme.xml").write_bytes(theme.encode())
    model = open_theme(str(tmp_path))["model"]
    with pytest.raises(ChangeError, match="the variant grid"):
        use_variable(model, {"variant": "list"}, "mine", link(file="theme.xml", place=0))
