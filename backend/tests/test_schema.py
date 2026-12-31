"""
Tests of es_de_elements.py: they protect facts that were checked against the real
THEMES.md (gitlab.com/es-de/emulationstation-de) and that are documented
no CLAUDE.md.
"""

import re
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.schema.es_de_elements import ELEMENTS
from app.schema.property_help import HELP
from app.values import value_problem

PRIMARY_TAGS = {"carousel", "grid", "textlist"}
SECONDARY_MULTIPLE_TAGS = {
    "image", "text", "video", "animation", "badges", "rating", "datetime", "gamelistinfo",
    "helpsystem", "clock", "systemstatus",
}
# helpsystem/clock/systemstatus are special elements: always drawn on top of all
# (except the menu), without a `zIndex` property in the real ES-DE.
SPECIAL_NO_ZINDEX_TAGS = {"helpsystem", "clock", "systemstatus"}
# helpsystem/systemstatus also have no `size`: systemstatus uses `height`; clock HAS
# `size` (default None, which means "adjust to the text").
SPECIAL_NO_SIZE_TAGS = {"helpsystem", "systemstatus"}


def test_all_expected_elements_present():
    assert set(ELEMENTS.keys()) == PRIMARY_TAGS | SECONDARY_MULTIPLE_TAGS


def test_primary_elements_are_single_instance_per_view():
    for tag in PRIMARY_TAGS:
        assert ELEMENTS[tag].group == "primary"
        assert ELEMENTS[tag].instances_per_view == "single"


def test_secondary_elements_allow_multiple_instances():
    for tag in SECONDARY_MULTIPLE_TAGS:
        assert ELEMENTS[tag].group == "secondary"
        assert ELEMENTS[tag].instances_per_view == "multiple"


def test_helpsystem_has_no_size_or_zindex_but_has_pos_and_origin():
    helpsystem = ELEMENTS["helpsystem"]
    prop_names = {p.name for p in helpsystem.properties}
    assert "size" not in prop_names
    assert "zIndex" not in prop_names
    assert {"pos", "origin"} <= prop_names


def test_systemstatus_has_no_size_or_zindex_but_has_pos_origin_and_height():
    systemstatus = ELEMENTS["systemstatus"]
    prop_names = {p.name for p in systemstatus.properties}
    assert "size" not in prop_names
    assert "zIndex" not in prop_names
    assert {"pos", "origin", "height"} <= prop_names


def test_clock_has_size_prop_but_no_default_and_no_zindex():
    clock = ELEMENTS["clock"]
    prop_by_name = {p.name: p for p in clock.properties}
    assert "size" in prop_by_name
    assert prop_by_name["size"].default is None
    assert "zIndex" not in prop_by_name
    assert prop_by_name["pos"].default == (0.018, 0.016)


def test_every_element_has_pos_and_origin_props():
    # pos/origin exist in each element of the schema (even when pos has no real
    # default); only size/zIndex depend on the special element.
    for tag, element_def in ELEMENTS.items():
        prop_names = {p.name for p in element_def.properties}
        assert {"pos", "origin"} <= prop_names, f"<{tag}> has no pos/origin"


def test_every_element_except_special_no_size_has_size_prop():
    for tag, element_def in ELEMENTS.items():
        if tag in SPECIAL_NO_SIZE_TAGS:
            continue
        prop_names = {p.name for p in element_def.properties}
        assert "size" in prop_names, f"<{tag}> has no size"


def test_every_element_except_special_no_zindex_has_zindex_prop():
    for tag, element_def in ELEMENTS.items():
        if tag in SPECIAL_NO_ZINDEX_TAGS:
            continue
        prop_names = {p.name for p in element_def.properties}
        assert "zIndex" in prop_names, f"<{tag}> has no zIndex"


def test_primary_elements_have_real_documented_pos_size_origin_defaults():
    # carousel/grid/textlist have real defaults that differ from each other, not a
    # shared generic box: COMMON_TRANSFORM_PROPS must not give these three an
    # invented default.
    expected = {
        "carousel": {"pos": (0.0, 0.38378), "size": (1.0, 0.2324)},
        "grid": {"pos": (0.0, 0.1), "size": (1.0, 0.8)},
        "textlist": {"pos": (0.0, 0.1), "size": (1.0, 0.8)},
    }
    for tag, expected_values in expected.items():
        prop_by_name = {p.name: p for p in ELEMENTS[tag].properties}
        assert prop_by_name["pos"].default == expected_values["pos"]
        assert prop_by_name["size"].default == expected_values["size"]
        assert prop_by_name["origin"].default == (0.0, 0.0)


def test_elements_without_any_real_pos_size_default_stay_none():
    # image/video/text/datetime/gamelistinfo: the real ES-DE documents NO default
    # for pos/size of these elements. An invented value would be less honest than
    # `None`: the theme itself must supply it, usually with an
    # <include>/<aspectRatio>.
    for tag in ("image", "video", "text", "datetime", "gamelistinfo"):
        prop_by_name = {p.name: p for p in ELEMENTS[tag].properties}
        assert prop_by_name["pos"].default is None, tag
        assert prop_by_name["size"].default is None, tag


def test_badges_and_rating_have_size_default_but_no_pos_default():
    assert {p.name: p for p in ELEMENTS["badges"].properties}["size"].default == (0.15, 0.20)
    assert {p.name: p for p in ELEMENTS["badges"].properties}["pos"].default is None
    assert {p.name: p for p in ELEMENTS["rating"].properties}["size"].default == (0.0, 0.06)
    assert {p.name: p for p in ELEMENTS["rating"].properties}["pos"].default is None


def test_interpolation_is_in_each_element_that_draws_images():
    # Names and defaults of THEMES.md; the default of `interpolation` depends on the rotation.
    props = {tag: {p.name: p for p in element.properties} for tag, element in ELEMENTS.items()}
    for tag in ("image", "video", "badges", "rating"):
        assert (props[tag]["interpolation"].default, props[tag]["interpolation"].valid_values) == (None, ("nearest", "linear"))
    for tag in ("carousel", "grid"):
        assert props[tag]["imageInterpolation"].default == "linear"
    assert [tag for tag in props if "mipmap" in props[tag]] == ["image"]


def test_image_type_suggests_the_names_of_es_de_and_accepts_a_list():
    props = {tag: {p.name: p for p in element.properties} for tag, element in ELEMENTS.items()}
    names = {tag: {s.value for s in props[tag]["imageType"].suggestions} for tag in ("image", "video", "carousel", "grid")}
    media = {"marquee", "cover", "backcover", "3dbox", "physicalmedia", "screenshot", "titlescreen", "miximage", "fanart"}
    assert names == {"image": media | {"image"}, "video": media | {"image", "none"},
                     "carousel": media | {"none"}, "grid": media | {"none"}}
    assert {tag: props[tag]["imageType"].max_suggestions for tag in names} == {
        "image": None, "video": None, "carousel": 2, "grid": 2}
    # A suggestion is not a limit: a theme can write two names, or a variable.
    for text in ("cover,screenshot", "${mediaType}"):
        assert value_problem(text, props["video"]["imageType"]) is None


def test_no_property_that_es_de_does_not_have():
    # Names that this schema had and that do not exist in THEMES.md. ES-DE is
    # strict: an error in the structure stops the theme from loading.
    wrong = {
        "image": {"imageCornerRadius"}, "video": {"defaultImagePath"}, "badges": {"itemsPerRow"},
        "grid": {"rows", "columns"}, "textlist": {"color"},
    }
    for tag, names in wrong.items():
        assert not names & {p.name for p in ELEMENTS[tag].properties}, tag


def test_every_default_is_a_valid_value():
    for tag, element_def in ELEMENTS.items():
        for prop_def in element_def.properties:
            if prop_def.default is not None and prop_def.default != "":
                assert value_problem(prop_def.default, prop_def) is None, (tag, prop_def.name)


def test_video_and_transition_properties_have_the_limits_of_es_de():
    # Compared with THEMES.md and VideoComponent.cpp of ES-DE 3.5.0.
    video = {p.name: p for p in ELEMENTS["video"].properties}
    assert ELEMENTS["video"].views == ("system", "gamelist")
    limits = {"delay": (1.5, 0, 15), "fadeInTime": (1.0, 0, 8), "iterationCount": (0, 0, 10),
              "pillarboxThreshold": ((0.85, 0.9), 0.2, 1), "videoCornerRadius": (0.0, 0, 0.5)}
    assert {name: (video[name].default, video[name].min_value, video[name].max_value) for name in limits} == limits
    assert (video["pillarboxes"].default, video["scanlines"].default) == (True, False)
    assert {"imageSize", "imageMaxSize", "imageCropSize", "imageCropPos", "color", "brightness"} <= set(video)
    stays = {tag for tag, element in ELEMENTS.items() if any(p.name == "stationary" for p in element.properties)}
    assert stays == {"image", "video", "animation", "badges", "text", "datetime", "gamelistinfo", "rating"}


def test_a_new_text_has_something_to_show():
    schema = TestClient(app, base_url="http://localhost:8000").get("/schema").json()["elements"]
    assert schema["text"]["newValues"] == {"text": "New text"}
    for tag, element in schema.items():
        assert set(element["newValues"]) <= {each["name"] for each in element["properties"]}, tag


PROPERTIES = [(tag, prop) for tag, element in ELEMENTS.items() for prop in element.properties]


def test_the_panel_has_an_explanation_for_each_property():
    used = {f"{tag}.{prop.name}" if f"{tag}.{prop.name}" in HELP else prop.name for tag, prop in PROPERTIES}
    assert used == set(HELP)
    for tag, prop in PROPERTIES:
        assert 10 < len(prop.help) < 190 and prop.help.endswith("."), (tag, prop.name)
        assert prop.only_when is None or not prop.only_when.endswith("."), (tag, prop.name)


def test_the_properties_that_the_preview_does_not_draw_are_marked():
    # A name in the code of the drawing, or what the drawing makes from a part of a name.
    folder = Path(__file__).parents[2] / "frontend/src"
    code = "".join(path.read_text("utf-8") for path in
                   [*(folder / "render").glob("*.ts"), folder / "components/Canvas.tsx", folder / "items.ts"])
    drawn = set(re.findall(r'"(\w+)"', code)) | set(re.findall(r"\b(?:props|properties)\??\.(\w+)", code))
    for prefix, end in (("imageSelected", "ColorEnd GradientType"), ("image", "ColorEnd GradientType"),
                        ("background", "ColorEnd GradientType RelativeScale CornerRadius"),
                        ("selector", "ColorEnd GradientType RelativeScale CornerRadius")):
        drawn |= {prefix + each for each in end.split()}
    # The same name is drawn in another element.
    drawn -= {"scaleFactor"}
    wrong = {f"{tag}.{prop.name}" for tag, prop in PROPERTIES if prop.in_preview != (prop.name in drawn)}
    assert wrong - {"animation.scaleFactor", "video.iterationCount", "video.imageCropPos"} == set()


def test_the_panel_knows_what_to_show_first_and_the_size_in_pixels():
    schema = TestClient(app, base_url="http://localhost:8000").get("/schema").json()["elements"]
    for tag, element in schema.items():
        names = {prop["name"] for prop in element["properties"]}
        assert set(element["common"]) <= names and 5 <= len(element["common"]) <= 15, tag
    units = {prop["name"]: prop["unit"] for element in schema.values() for prop in element["properties"]}
    assert [units[name] for name in ("pos", "cornerRadius", "backgroundVerticalPadding", "fontSize", "origin", "itemScale")] == [
        "screen", "width", "height", "shorter", None, None]
    for element in schema.values():
        for prop in element["properties"]:
            assert prop["unit"] != "screen" or prop["type"] == "NORMALIZED_PAIR", prop["name"]


def test_the_elements_on_top_can_have_a_larger_background():
    for tag in ("helpsystem", "clock", "systemstatus"):
        props = {p.name: p for p in ELEMENTS[tag].properties}
        for name in ("backgroundHorizontalPadding", "backgroundVerticalPadding"):
            assert (props[name].default, props[name].min_value, props[name].max_value) == ((0.0, 0.0), 0.0, 1.0)
        assert props["backgroundCornerRadius"].max_value == 0.5
        assert props["backgroundColor"].default == "00000000"


def test_a_condition_uses_properties_and_values_of_the_same_element():
    for tag, element in ELEMENTS.items():
        known = {prop.name: prop for prop in element.properties}
        for prop in element.properties:
            for name, values in prop.needs or ():
                assert name in known, f"{tag}.{prop.name}: {name}"
                allowed = known[name].valid_values
                assert not allowed or set(values) <= set(allowed), f"{tag}.{prop.name}: {values}"
    carousel = {prop.name: prop for prop in ELEMENTS["carousel"].properties}
    assert carousel["reflectionsOpacity"].needs == (("reflections", (True,)), ("type", ("horizontal",)))
    assert carousel["staticImage"].needs is None        # it depends on the view
