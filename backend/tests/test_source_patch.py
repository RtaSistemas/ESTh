"""The imported theme comes back the same, and an edit changes only its own piece."""

import copy

import pytest

from app.parser import parse_theme_xml
from app.serializer import ThemeSerializeError, serialize_theme

THEME = b"""<?xml version="1.0" encoding="UTF-8"?>
<!-- Test theme: a > b -->
<theme>
   <include>./colors.xml</include>
   <variables>
      <spacer>./space.png</spacer>
   </variables>

   <view name="system,gamelist">
      <!-- common background -->
      <image name="background">
         <pos>0 0</pos>   <!-- corner -->
         <size>1 1</size>
         <interpolation>linear</interpolation>
      </image>
      <helpsystem name="help" />
   </view>

   <view name="gamelist">
      <text   name='title > "main"'>
         <pos>0.1 0.1</pos>
         <text>A &amp; B</text>
         <color/>
      </text>
   </view>

   <variant name="simple">
      <view name="gamelist"><image name="only-here"><pos>0 0</pos></image></view>
   </variant>
</theme>
<!-- fim -->
"""


def _find(model, view, name):
    return next(e for e in model["views"][view] if e["name"] == name)


def _edit(source, change):
    model = parse_theme_xml(source)
    change(model)
    return serialize_theme(model)


@pytest.mark.parametrize("source", [
    THEME,
    THEME.replace(b"\n", b"\r\n"),
    b"\xef\xbb\xbf" + THEME,
    '<?xml version="1.0" encoding="iso-8859-1"?>\n<theme><!-- ação --></theme>'.encode("latin-1"),
    b"<theme/>",
])
def test_without_edits_the_file_is_the_same_byte_for_byte(source):
    assert serialize_theme(parse_theme_xml(source)) == source


def test_an_edit_changes_only_its_own_text():
    result = _edit(THEME, lambda m: _find(m, "gamelist", 'title > "main"')["properties"].update(pos=[0.2, 0.3]))
    assert result == THEME.replace(b"<pos>0.1 0.1</pos>", b"<pos>0.20000 0.30000</pos>")


def test_a_default_that_was_not_edited_is_not_written():
    result = _edit(THEME, lambda m: _find(m, "gamelist", 'title > "main"')["properties"].update(fontSize=0.06))
    expected = THEME.replace(b"         <color/>\n", b"         <color/>\n         <fontSize>0.06</fontSize>\n")
    assert result == expected


def test_a_self_closing_property_receives_a_value():
    result = _edit(THEME, lambda m: _find(m, "gamelist", 'title > "main"')["properties"].update(color="FF0000"))
    assert result == THEME.replace(b"<color/>", b"<color>FF0000</color>")


def test_text_is_escaped():
    result = _edit(THEME, lambda m: _find(m, "gamelist", 'title > "main"')["properties"].update(text="<A> & é"))
    assert result == THEME.replace(b"A &amp; B", "&lt;A&gt; &amp; é".encode())


def test_a_cleared_property_is_removed_with_its_line():
    result = _edit(THEME, lambda m: _find(m, "gamelist", 'title > "main"')["properties"].update(text=""))
    assert result == THEME.replace(b"         <text>A &amp; B</text>\n", b"")


def test_the_same_edit_in_both_views_stays_in_the_common_block():
    def change(model):
        for view in ("system", "gamelist"):
            _find(model, view, "background")["properties"]["size"] = [0.5, 0.5]

    assert _edit(THEME, change) == THEME.replace(b"<size>1 1</size>", b"<size>0.50000 0.50000</size>")


def test_an_edit_in_one_view_does_not_change_the_other():
    result = _edit(THEME, lambda m: _find(m, "system", "background")["properties"].update(size=[0.5, 0.5]))

    model = parse_theme_xml(result)
    assert _find(model, "system", "background")["properties"]["size"] == (0.5, 0.5)
    assert _find(model, "gamelist", "background")["properties"]["size"] == (1, 1)
    # What the editor does not know goes with both copies; the rest of the block stays.
    assert result.count(b"<interpolation>linear</interpolation>") == 2
    assert result.count(b'<helpsystem name="help" />') == 1
    assert b"<!-- common background -->" in result


def test_removing_from_one_view_keeps_the_other():
    result = _edit(THEME, lambda m: m["views"]["system"].remove(_find(m, "system", "background")))

    model = parse_theme_xml(result)
    assert [e["name"] for e in model["views"]["system"]] == ["help"]
    assert {e["name"] for e in model["views"]["gamelist"]} == {"help", "background", 'title > "main"'}


def test_removing_an_element_removes_only_its_lines():
    result = _edit(THEME, lambda m: m["views"]["gamelist"].remove(_find(m, "gamelist", 'title > "main"')))
    start, end = THEME.index(b"\n      <text "), THEME.index(b"</text>\n   </view>") + len(b"</text>")
    assert result == THEME[:start] + THEME[end:]


def test_a_view_that_is_not_in_the_editor_keeps_the_element():
    source = b'<theme>\n  <view name="system, all">\n    <image name="a"/>\n  </view>\n</theme>'
    result = _edit(source, lambda m: m["views"]["system"].clear())
    assert result == (b'<theme>\n  <view name="system, all">\n  </view>\n'
                      b'  <view name="all">\n    <image name="a"/>\n  </view>\n</theme>')


NEW = {"type": "image", "name": 'x "y" & z', "properties": {"pos": [0, 0], "size": None, "path": ""}}


def test_a_new_element_goes_to_the_end_of_its_view():
    result = _edit(THEME, lambda m: m["views"]["gamelist"].append(copy.deepcopy(NEW)))
    block = b"""
      <image name='x "y" &amp; z'>
         <pos>0.00000 0.00000</pos>
      </image>"""
    end = THEME.index(b"</text>\n   </view>") + len(b"</text>")
    assert result == THEME[:end] + block + THEME[end:]


@pytest.mark.parametrize("source", [
    b"<theme/>", b"<theme></theme>", b'<theme><view name="system"/></theme>',
    b'<theme><view name="system"><image name="a"/></view></theme>',
    b'\t<theme>\r\n\t\t<view name="system" />\r\n\t</theme>',
])
def test_a_new_element_in_a_small_theme(source):
    result = _edit(source, lambda m: m["views"]["system"].append(copy.deepcopy(NEW)))
    assert NEW["name"] in [e["name"] for e in parse_theme_xml(result)["views"]["system"]]


@pytest.mark.parametrize("source", [
    b"<theme/>", b"<theme></theme>", b"<theme>\n</theme>", b"<theme><include>./a.xml</include></theme>",
])
def test_new_elements_in_the_two_views_of_a_theme_without_views(source):
    def change(model):
        for elements in model["views"].values():
            elements.append(copy.deepcopy(NEW))

    views = parse_theme_xml(_edit(source, change))["views"]
    assert [len(views["system"]), len(views["gamelist"])] == [1, 1]


def test_edit_remove_and_add_together():
    def change(model):
        gamelist = model["views"]["gamelist"]
        gamelist.remove(_find(model, "gamelist", 'title > "main"'))
        gamelist.append(copy.deepcopy(NEW))
        _find(model, "system", "help")["properties"]["fontSize"] = 0.05

    result = parse_theme_xml(_edit(THEME, change))
    assert {e["name"] for e in result["views"]["gamelist"]} == {"background", "help", NEW["name"]}
    assert _find(result, "system", "help")["properties"]["fontSize"] == 0.05


def test_an_original_value_out_of_range_stays_until_it_is_edited():
    source = b'<theme><view name="system"><carousel name="a"><itemScale>99</itemScale></carousel></view></theme>'
    assert serialize_theme(parse_theme_xml(source)) == source
    result = _edit(source, lambda m: m["views"]["system"][0]["properties"].update(pos=[0.5, 0.5]))
    assert b"<itemScale>99</itemScale>" in result


@pytest.mark.parametrize("change", [
    lambda e: e["properties"].update(pos=[float("nan"), 0]),
    lambda e: e["properties"].update(pos=[None, 0]),
    lambda e: e["properties"].update(size=[9, 9]),
    lambda e: e["properties"].update(color="red"),
    lambda e: e["properties"].update(tile="yes"),
    lambda e: e["properties"].update(path="a\x00b"),
    lambda e: e.update(ref=999),
    lambda e: e.update(type="nothing"),
])
def test_an_invalid_model_is_refused(change):
    with pytest.raises(ThemeSerializeError):
        _edit(THEME, lambda m: change(_find(m, "system", "background")))


def test_changed_variables_are_refused_and_not_lost_in_silence():
    with pytest.raises(ThemeSerializeError, match="variables"):
        _edit(THEME, lambda m: m["variables"].update(spacer="./other.png"))


def test_a_damaged_source_is_refused():
    with pytest.raises(ThemeSerializeError):
        serialize_theme({"views": {"system": []}, "source": "<theme>"})
