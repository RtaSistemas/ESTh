"""The built theme: the same order and the same rules as ThemeData.cpp of ES-DE."""

import pytest
from fastapi.testclient import TestClient

from app.compose import compose, reference_size
from app.main import app

client = TestClient(app, base_url="http://localhost:8000")

CAPABILITIES = """<themeCapabilities>
  <variant name="list"><label>List</label></variant>
  <variant name="grid"><label>Grid</label></variant>
  <colorScheme name="light"/><colorScheme name="dark"/>
  <fontSize>small</fontSize><fontSize>medium</fontSize>
  <aspectRatio>4:3</aspectRatio><aspectRatio>16:9</aspectRatio>
</themeCapabilities>"""


@pytest.fixture
def theme(tmp_path):
    """Writes the files of a theme and builds it with the given options."""
    folder = (tmp_path / "theme").resolve()
    folder.mkdir()
    (folder / "capabilities.xml").write_text(CAPABILITIES)

    def build(files: dict[str, str], **options):
        for name, content in files.items():
            target = folder / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(f"<theme>{content}</theme>" if name.endswith(".xml") else content)
        return compose(folder, (folder / "theme.xml").read_bytes(), options)

    build.folder = folder
    return build


def find(result, name, view="gamelist"):
    return next((element for element in result["views"][view] if element["name"] == name), None)


def text(name, **properties):
    body = "".join(f"<{key}>{value}</{key}>" for key, value in properties.items())
    return f'<text name="{name}">{body}</text>'


def gamelist(content):
    return f'<view name="gamelist">{content}</view>'


# ── Ordem ────────────────────────────────────────────────────────────────


def test_same_type_and_name_is_one_element_and_the_last_value_wins(theme):
    result = theme({"theme.xml": gamelist(text("a", pos="0 0", fontSize="0.1"))
                    + gamelist(text("a", pos="0.5 0.5") + '<image name="a"><pos>1 1</pos></image>')})

    elements = result["views"]["gamelist"]
    assert [(e["type"], e["name"]) for e in elements] == [("image", "a"), ("text", "a")]
    assert elements[1]["properties"] == {"pos": (0.5, 0.5), "fontSize": 0.1}


def test_blocks_apply_in_the_order_of_es_de_not_of_the_file(theme):
    """Aspect ratio after variant, after the general view, after the include."""
    result = theme({
        "theme.xml": '<aspectRatio name="16:9">' + gamelist(text("a", text="ratio")) + "</aspectRatio>"
                     + '<variant name="list">' + gamelist(text("a", text="variant") + text("b", text="variant"))
                     + "</variant>"
                     + gamelist(text("a", text="view") + text("b", text="view") + text("c", text="view"))
                     + "<include>./more.xml</include>",
        "more.xml": gamelist("".join(text(name, text="include") for name in "abcd")),
    })

    assert {name: find(result, name)["properties"]["text"] for name in "abcd"} == {
        "a": "ratio", "b": "variant", "c": "view", "d": "include"}


def test_a_variable_has_the_value_of_the_moment_it_is_read(theme):
    """A change of the variable in the variant does not change what the general part already read."""
    variables = "<variables><size>{}</size></variables>"
    result = theme({"theme.xml": variables.format("0.1") + gamelist(text("general", fontSize="${size}"))
                    + '<variant name="list">' + variables.format("0.2")
                    + gamelist(text("variant", fontSize="${size}")) + "</variant>"})

    assert find(result, "general")["properties"]["fontSize"] == 0.1
    assert find(result, "variant")["properties"]["fontSize"] == 0.2


def test_only_the_chosen_blocks_apply(theme):
    files = {"theme.xml": "".join(
        f'<colorScheme name="{name}"><variables><ink>{color}</ink></variables></colorScheme>'
        for name, color in (("light", "FFFFFF"), ("dark", "000000")))
        + '<fontSize name="small"><variables><big>0.1</big></variables></fontSize>'
        + '<fontSize name="medium"><variables><big>0.2</big></variables></fontSize>'
        + gamelist(text("a", color="${ink}", fontSize="${big}"))
        + '<variant name="grid, list">' + gamelist(text("both")) + "</variant>"
        + '<variant name="all">' + gamelist(text("all")) + "</variant>"
        + '<variant name="grid">' + gamelist(text("only-grid")) + "</variant>"}

    default = theme(files)
    assert default["selected"] == {"variant": "list", "colorScheme": "light", "fontSize": "medium",
                                   "aspectRatio": "16:9", "system": "snes"}
    assert find(default, "a")["properties"] == {"color": "FFFFFF", "fontSize": 0.2}
    assert find(default, "both") and find(default, "all") and not find(default, "only-grid")

    other = theme(files, variant="grid", colorScheme="dark", fontSize="small", aspectRatio="4:3")
    assert find(other, "a")["properties"] == {"color": "000000", "fontSize": 0.1}
    assert find(other, "only-grid")
    assert other["reference"] == (1440, 1080)


def test_an_option_the_theme_does_not_offer_becomes_the_first(theme):
    assert theme({"theme.xml": ""}, variant="gone", system="gone")["selected"]["variant"] == "list"


@pytest.mark.parametrize("ratio, size", [
    ("16:9", (1920, 1080)), ("4:3", (1440, 1080)), ("21:9", (2560, 1080)),
    ("16:9_vertical", (1080, 1920)), ("1:1", (1080, 1080)), ("", (1920, 1080)),
])
def test_reference_size(ratio, size):
    assert reference_size(ratio) == size


# ── Includes ─────────────────────────────────────────────────────────────


def test_paths_start_at_the_file_that_contains_them(theme):
    result = theme({
        "theme.xml": "<include>./parts/first.xml</include>",
        "parts/first.xml": "<include>./second.xml</include>"
                           + gamelist('<image name="i"><path>./art.png</path></image>'
                                      '<image name="up"><path>./../top.png</path></image>'),
        "parts/second.xml": gamelist(text("deep")),
        "parts/art.png": "x", "top.png": "x",
    })

    assert find(result, "deep")
    assert find(result, "i")["properties"]["path"] == "parts/art.png"
    assert find(result, "up")["properties"]["path"] == "top.png"


def test_each_system_has_its_own_include_and_a_missing_one_is_normal(theme):
    files = {"theme.xml": "<include>./${system.theme}.xml</include>" + gamelist(text("a", text="${title}")),
             "megadrive.xml": "<variables><title>Mega</title></variables>"}

    assert find(theme(files, system="megadrive"), "a")["properties"]["text"] == "Mega"
    snes = theme(files, system="snes")
    assert "text" not in find(snes, "a")["properties"]
    assert not any("include" in warning for warning in snes["warnings"])


def test_a_missing_literal_include_is_reported(theme):
    assert any("./gone.xml" in warning for warning in theme({"theme.xml": "<include>./gone.xml</include>"})["warnings"])


def test_an_include_that_loops_ends(theme):
    result = theme({"theme.xml": "<include>./a.xml</include>", "a.xml": "<include>./b.xml</include>",
                    "b.xml": "<include>./a.xml</include>" + gamelist(text("end"))})

    assert find(result, "end")
    assert any("goes back to a file" in warning for warning in result["warnings"])


@pytest.mark.parametrize("path", ["../secret.xml", "~/secret.xml", "{absolute}", "./link.xml"])
def test_nothing_outside_the_theme_is_read(theme, path):
    secret = theme.folder.parent / "secret.xml"
    secret.write_text("<theme>" + gamelist(text("secret")) + "</theme>")
    if path == "./link.xml":
        try:
            (theme.folder / "link.xml").symlink_to(secret)
        except OSError:
            pytest.skip("no permission to create links")

    result = theme({"theme.xml": f"<include>{path.format(absolute=secret)}</include>"
                    + gamelist(f'<image name="i"><path>{path.format(absolute=secret)}</path></image>')})

    assert not find(result, "secret")
    assert find(result, "i")["properties"]["path"] == ""


def test_a_broken_include_does_not_stop_the_preview(theme):
    result = theme({"theme.xml": "<include>./bad.xml</include>" + gamelist(text("a")), "bad.xml": "<oops>"})

    assert find(result, "a")
    assert any("bad.xml was not read" in warning for warning in result["warnings"])


def test_a_changed_include_is_read_again(theme):
    files = {"theme.xml": "<include>./a.xml</include>", "a.xml": gamelist(text("old"))}
    assert find(theme(files), "old")
    assert find(theme(files | {"a.xml": gamelist(text("brand-new"))}), "brand-new")


# ── Valores ──────────────────────────────────────────────────────────────


def test_one_element_can_have_several_names_and_views(theme):
    result = theme({"theme.xml": '<view name="system, gamelist">' + text("a, b", fontSize="0.1") + "</view>"})

    for view in ("system", "gamelist"):
        assert [e["name"] for e in result["views"][view]] == ["a", "b"]


def test_numbers_are_read_like_es_de_reads_them(theme):
    """Numbers with text after them (Iconic has one) and outside the range."""
    result = theme({"theme.xml": gamelist(text("a", pos="0.25 0.478${gone}", origin="5 -1", fontSize="0.1px"))})

    assert find(result, "a")["properties"] == {"pos": (0.25, 0.478), "origin": (1.0, 0.0), "fontSize": 0.1}


def test_a_property_for_collections_does_not_apply_to_a_system(theme):
    result = theme({"theme.xml": gamelist(text("a", text="${system.name}")
                                          + text("a", text="${system.name.autoCollections}"))})

    assert find(result, "a")["properties"]["text"] == "snes"
    assert result["warnings"] == []


def test_icons_changed_one_by_one(theme):
    result = theme({"theme.xml": gamelist(
        '<badges name="b"><customBadgeIcon badge="favorite">./star.svg</customBadgeIcon>'
        '<customBadgeIcon badge="broken">./gone.svg</customBadgeIcon></badges>'), "star.svg": "x"})

    assert find(result, "b")["icons"] == {"favorite": "star.svg"}


def test_what_makes_es_de_refuse_the_theme_is_reported(theme):
    warnings = theme({"theme.xml": '<variant name="gone"/>' + gamelist(text("a", text=""))})["warnings"]

    assert any('<variant> "gone"' in warning for warning in warnings)
    assert any("<text>" in warning and "has no value" in warning for warning in warnings)


def test_the_system_carousel_shows_each_neighbor_with_its_own_theme(theme):
    files = {"theme.xml": '<view name="system"><carousel name="c"><staticImage>./${system.theme}.svg'
                          "</staticImage></carousel></view>", "snes.svg": "x"}
    entries = theme(files)["systemEntries"]

    assert len(entries) == 11
    assert entries[5] == {"name": "Nintendo SNES (Super Nintendo)", "image": "snes.svg",
                          "text": "Nintendo SNES (Super Nintendo)"}
    assert all(entry["image"] is None for entry in entries if entry is not entries[5])


def test_neighbors_with_an_image_in_the_theme_come_first(theme):
    entries = theme({"theme.xml": '<view name="system"><grid name="g"><staticImage>./${system.theme}.svg'
                                  "</staticImage></grid></view>", "scummvm.svg": "x"}, system="pico8")["systemEntries"]

    assert entries[6]["image"] == "scummvm.svg"
    # Before the chosen one, in alphabetical order up to it.
    names = [entry["name"].lower() for entry in entries[:6]]
    assert names == sorted(names)


# ── API: what is not saved yet, and where each value came from ───────────


@pytest.fixture
def opened(theme):
    theme({
        "theme.xml": gamelist(text("mine", pos="0.1 0.1", fontSize="0.1") + text("a, b", pos="0 0"))
                     + "<include>./more.xml</include>"
                     + '<variant name="list">' + gamelist(text("mine", fontSize="0.2")) + "</variant>",
        "more.xml": gamelist(text("theirs", pos="0.3 0.3")),
        "font.ttf": "font", "notes.txt": "x",
    })
    return client.post("/folder/open", json={"path": str(theme.folder)}).json()["model"]


def preview(model, **options):
    return client.post("/folder/preview", json={"model": model, "options": options})


def test_each_property_says_where_it_came_from(opened):
    result = preview(opened).json()

    mine = find(result, "mine")
    assert mine["indices"] == [0]
    assert [place["block"] for place in mine["places"]] == ['variant "list"']     # the variant also defines it
    for source in (*mine["sources"].values(), *find(result, "theirs")["sources"].values()):
        assert source.pop("order")      # test_the_sources_tell_which_place_es_de_reads_later
    assert mine["sources"] == {
        "pos": {"file": "theme.xml", "index": 0, "place": None, "block": ""},
        "fontSize": {"file": "theme.xml", "index": None, "place": 0, "block": 'variant "list"'},
    }
    assert find(result, "b")["indices"] == [1]
    assert find(result, "theirs")["indices"] == []
    assert find(result, "theirs")["sources"]["pos"] == {
        "file": "more.xml", "index": None, "place": 0, "block": "",
    }
    assert [place["file"] for place in find(result, "theirs")["places"]] == ["more.xml"]
    assert result["files"] == {"more.xml": f"<theme>{gamelist(text('theirs', pos='0.3 0.3'))}</theme>"}


def test_a_name_that_is_repeated_points_to_the_place_of_each_value(theme):
    theme({"theme.xml": gamelist(text("a", pos="0 0", fontSize="0.1") + text("a", pos="1 1"))})
    model = client.post("/folder/open", json={"path": str(theme.folder)}).json()["model"]

    [element] = preview(model).json()["views"]["gamelist"]

    assert element["indices"] == [0, 1]
    assert (element["sources"]["fontSize"]["index"], element["sources"]["pos"]["index"]) == (0, 1)


def test_the_preview_shows_what_was_not_saved_and_writes_nothing(theme, opened):
    before = {file: file.read_bytes() for file in theme.folder.rglob("*") if file.is_file()}
    opened["views"]["gamelist"][0]["properties"]["pos"] = [0.7, 0.7]
    opened["views"]["gamelist"].insert(0, {"type": "text", "name": "new", "properties": {"pos": [0, 1]}})

    result = preview(opened).json()

    assert find(result, "mine")["properties"]["pos"] == [0.7, 0.7]
    assert find(result, "mine")["indices"] == [1]
    assert find(result, "new")["indices"] == [0]
    assert {file: file.read_bytes() for file in theme.folder.rglob("*") if file.is_file()} == before


def test_a_value_that_is_written_in_another_way_keeps_its_text(theme):
    result = theme({
        "theme.xml": "<variables><size>0.2</size><art>pic</art></variables><include>./sub/a.xml</include>",
        "sub/a.xml": gamelist(text("t", fontSize="${size}", pos="0 0") + '<image name="i"><path>./../${art}.png</path></image><image name="j"><path>./../pic.png</path></image>'),
        "pic.png": "x",
    })

    assert find(result, "t")["properties"]["fontSize"] == 0.2
    assert find(result, "t")["sources"]["fontSize"]["raw"] == "${size}"
    assert "raw" not in find(result, "t")["sources"]["pos"]
    assert find(result, "i")["properties"]["path"] == "pic.png"
    assert find(result, "i")["sources"]["path"]["raw"] == "./../${art}.png"
    assert find(result, "j")["sources"]["path"]["raw"] == "./../pic.png"


def test_each_value_says_which_definition_of_a_variable_it_used(theme):
    result = theme({"theme.xml": "<variables><a>1</a><b>${a}</b></variables><include>./more.xml</include>"
                    '<colorScheme name="light"><variables><a>2</a></variables></colorScheme>'
                    + gamelist(text("t", text="${a}${b}${system.name}")),
                    "more.xml": gamelist(text("m", text="${b}"))})

    found = [(v["name"], v["value"], v["raw"], v["uses"], v["place"], v["block"]) for v in result["variables"]]
    assert found == [("a", "1", "1", [], 0, ""), ("b", "1", "${a}", [0], 1, ""),
                     ("a", "2", "2", [], 2, 'colorScheme "light"')]
    assert result["currentVariables"] == [1, 2]
    assert find(result, "t")["sources"]["text"]["uses"] == [2, 1]
    assert find(result, "m")["sources"]["text"]["uses"] == [1]


def test_the_preview_shows_edits_in_other_files(opened):
    source = preview(opened).json()["files"]["more.xml"]
    opened["files"] = {"more.xml": {"source": source, "edits": {"0": {"pos": [0.9, 0.9]}}},
                       "theme.xml": {"edits": {"0": {"fontSize": 0.4}}}}

    result = preview(opened).json()

    assert find(result, "theirs")["properties"]["pos"] == [0.9, 0.9]
    assert find(result, "mine")["properties"]["fontSize"] == 0.4


def test_an_edited_file_keeps_its_original_text(opened):
    # It is the base of the positions: with another text, the screen would not let the file be edited.
    source = preview(opened).json()["files"]["more.xml"]
    opened["files"] = {"more.xml": {"source": source, "edits": {"0": {"pos": [0.5, 0.5]}}}}
    assert preview(opened).json()["files"] == {"more.xml": source}


def test_an_invalid_value_is_explained(opened):
    opened["views"]["gamelist"][0]["properties"]["fontSize"] = 9

    response = preview(opened)

    assert response.status_code == 422
    assert "fontSize" in response.json()["detail"]


def test_only_fonts_of_the_theme_are_served(theme, opened):
    def get(path):
        return client.get("/folder/font", params={"folder": str(theme.folder), "path": path})

    assert get("font.ttf").content == b"font"
    assert [get(path).status_code for path in ("notes.txt", "gone.ttf", "../font.ttf")] == [404] * 3


# ── Create and remove in any part of the theme ───────────────────────────


def test_the_places_for_a_new_element(theme):
    build = theme({
        "theme.xml": "<include>./colors.xml</include><include>./sounds.xml</include><include>./more.xml</include>"
                     '<variant name="list"><include>./colors.xml</include></variant>'
                     '<variant name="list">' + gamelist(text("a")) + "</variant>"
                     '<variant name="other">' + gamelist(text("b")) + "</variant>",
        "colors.xml": "<variables><x>1</x></variables>",
        "sounds.xml": '<view name="all"><sound name="s"/></view>',
        "more.xml": gamelist(text("c")) + '<aspectRatio name="4:3">' + gamelist(text("d")) + "</aspectRatio>",
    }, variant="list")
    # Only what applies to the options; of the two "list" blocks, the one that already has a <view>.
    assert build["destinations"] == [
        {"file": "theme.xml", "container": 0, "block": ""},
        {"file": "more.xml", "container": 0, "block": ""},
        {"file": "theme.xml", "container": 2, "block": 'variant "list"'},
    ]


def test_new_and_removed_elements_keep_the_places_of_the_others(opened):
    new = {"view": "gamelist", "type": "text", "properties": {"text": "x"}}
    opened["files"] = {
        "more.xml": {
            "source": preview(opened).json()["files"]["more.xml"], "edits": {}, "removed": [0],
            "added": {"new1": {**new, "name": "first", "container": 0}},
        },
        "theme.xml": {"edits": {}, "added": {"new1": {**new, "name": "second", "container": 1}}},
    }
    result = preview(opened, variant="list").json()

    names = [element["name"] for element in result["views"]["gamelist"]]
    assert "theirs" not in names
    assert [place["place"] for name in ("first", "second", "mine")
            for place in find(result, name)["places"]] == ["new1", "new1", 0]
    assert find(result, "mine")["properties"]["fontSize"] == 0.2


@pytest.mark.parametrize("path, found", [("./a.png", True), ("./x/../a.png", True), ("a.png", False), ("x/../a.png", False)])
def test_a_path_in_the_theme_starts_with_a_point_and_a_slash(theme, path, found):
    (theme.folder / "x").mkdir()
    result = theme({"a.png": "", "theme.xml": gamelist(f'<image name="i"><path>{path}</path></image>')})
    assert find(result, "i")["properties"]["path"] == ("a.png" if found else "")
    assert any("starts with ./" in warning for warning in result["warnings"]) != found


def test_the_sources_tell_which_place_es_de_reads_later(theme):
    result = theme({
        "theme.xml": gamelist(text("a", pos="0 0", color="FF0000")) + "<include>./more.xml</include>"
                     + '<variant name="list">' + gamelist(text("a", size="1 1")) + "</variant>",
        "more.xml": gamelist(text("a", origin="1 1")),
    }, variant="list")

    element = find(result, "a")
    order = {name: source["order"] for name, source in element["sources"].items()}
    assert order["origin"] < order["pos"] == order["color"] < order["size"]
    assert [each["order"] for each in element["places"]] == [order["origin"], order["size"]]


def test_a_value_of_one_aspect_ratio_tells_which(theme):
    result = theme({
        "theme.xml": gamelist(text("a", fontSize="0.1", color="FF0000"))
                     + '<variant name="list"><aspectRatio name="16:9, 16:10">' + gamelist(text("a", fontSize="0.2"))
                     + '</aspectRatio></variant><aspectRatio name="16:9"><include>./wide.xml</include></aspectRatio>',
        "wide.xml": gamelist(text("a", pos="0 0")),
    }, aspectRatio="16:9")

    sources = find(result, "a")["sources"]
    assert "aspectRatio" not in sources["color"]
    assert sources["fontSize"]["aspectRatio"] == "16:9, 16:10"
    assert sources["pos"]["aspectRatio"] == "16:9"


def test_a_no_break_space_is_a_text_and_a_space_is_not(theme):
    # Seen in ES-DE 3.5.0: with &#160; the background shows, and with a space it rejects the theme.
    result = theme({"theme.xml": gamelist(text("a", text="&#160;"))})
    assert find(result, "a")["properties"]["text"] == "\u00a0"
    assert not any("has no value" in warning for warning in result["warnings"])

    assert any("has no value" in warning for warning in theme({"theme.xml": gamelist(text("a", text=" "))})["warnings"])
