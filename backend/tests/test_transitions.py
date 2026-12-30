"""The `<transitions>` profiles: read as ES-DE does, and changed without touching the rest of the file."""

import pytest
from fastapi.testclient import TestClient

from app.capabilities import parse_capabilities
from app.change_element import ChangeError
from app.main import app
from app.theme_folder import open_theme, preview_theme, save_theme
from app.transitions import change_transitions

client = TestClient(app, base_url="http://localhost:8000")
CAPABILITIES = """<themeCapabilities>
  <variant name="list"><label>List</label></variant>
  <variant name="grid"/>
  <!-- the author wrote this -->
  <transitions name="calm">
    <label language="pt_BR">Calmo &amp; bom</label>
    <label>Calm</label>
    <selectable>false</selectable>
    <systemToSystem>fade</systemToSystem> <!-- slow -->
    <systemToGamelist>slide</systemToGamelist>
  </transitions>
  <transitions name="fast">
    <label>Fast</label>
    <systemToSystem>instant</systemToSystem>
  </transitions>
  <suppressTransitionProfiles>
    <entry>builtin-instant</entry>
    <entry>builtin-slide</entry>
  </suppressTransitionProfiles>
</themeCapabilities>
"""
THEME = """<theme>
  <view name="gamelist"><text name="t"><pos>0 0</pos></text></view>
  <variant name="grid"><transitions>fast</transitions></variant>
</theme>
"""


@pytest.fixture
def folder(tmp_path):
    (tmp_path / "theme.xml").write_bytes(THEME.encode())
    (tmp_path / "capabilities.xml").write_bytes(CAPABILITIES.encode())
    return tmp_path


@pytest.fixture
def model(folder):
    return open_theme(str(folder))["model"]


def profiles_of(model):
    return preview_theme(model, {})["options"]["transitions"]


def change(model, profiles, removed=(), hidden=("builtin-instant", "builtin-slide")):
    return change_transitions(model, {}, profiles, list(removed), list(hidden))


def text_of(result):
    return result["model"]["files"]["capabilities.xml"]["source"]


def values(**given):
    return {"systemToSystem": "", "systemToGamelist": "", "gamelistToGamelist": "", "gamelistToSystem": "",
            "startupToSystem": "", "startupToGamelist": "", **given}


def new(label="Mine", name="", selectable=True, **given):
    return {"name": name, "label": label, "selectable": selectable, "values": values(**given)}


def test_reads_the_profiles_and_what_the_menu_hides(model):
    options = preview_theme(model, {})["options"]
    assert options["transitions"] == [
        new("Calm", "calm", False, systemToSystem="fade", systemToGamelist="slide"),
        new("Fast", "fast", systemToSystem="instant")]
    assert options["hiddenTransitions"] == ["builtin-instant", "builtin-slide"]


def test_reads_only_what_es_de_loads():
    # A name already used, a reserved name, no name, and a profile without a value are ignored.
    # Any text that is not one of the three is instant.
    found = parse_capabilities(b"""<themeCapabilities>
      <transitions name="a"><systemToSystem>zoom</systemToSystem><selectable>No</selectable></transitions>
      <transitions name="a"><systemToSystem>fade</systemToSystem></transitions>
      <transitions name="builtin-fade"><systemToSystem>fade</systemToSystem></transitions>
      <transitions><systemToSystem>fade</systemToSystem></transitions>
      <transitions name="b"><systemToSystem/><label>B</label></transitions>
    </themeCapabilities>""")["transitions"]
    assert found == [new("", "a", False, systemToSystem="instant")]


def test_an_edit_changes_only_its_own_text(folder, model):
    calm, fast = profiles_of(model)
    calm = {**calm, "label": "Calm <2>", "selectable": True,
            "values": {**calm["values"], "systemToSystem": "slide", "startupToSystem": "fade"}}
    result = change(model, [calm, fast])
    expected = (CAPABILITIES.replace("<label>Calm<", "<label>Calm &lt;2&gt;<").replace(">false<", ">true<")
                .replace(">fade</systemToSystem>", ">slide</systemToSystem>")
                .replace("slide</systemToGamelist>\n",
                         "slide</systemToGamelist>\n    <startupToSystem>fade</startupToSystem>\n"))
    assert text_of(result) == expected
    assert result["originals"] == {"capabilities.xml": CAPABILITIES}
    save_theme(result["model"], {"theme.xml": open_theme(str(folder))["revision"]})
    assert (folder / "capabilities.xml").read_text() == expected
    assert (folder / "theme.xml").read_text() == THEME


def test_the_same_profiles_do_not_change_the_text(model):
    assert text_of(change(model, profiles_of(model))) == CAPABILITIES


def test_a_change_that_is_not_given_leaves_the_file(model):
    calm, fast = profiles_of(model)
    calm["values"]["systemToSystem"] = ""
    assert "<systemToSystem>fade" not in text_of(change(model, [calm, fast]))


def test_the_first_profile_is_the_one_that_es_de_uses(model):
    calm, fast = profiles_of(model)
    result = change(model, [new("Slide, always!", systemToSystem="slide"), calm, fast])
    assert [each["name"] for each in profiles_of(result["model"])] == ["slide-always", "calm", "fast"]
    assert text_of(result) == CAPABILITIES.replace("""  <transitions name="calm">""", """  <transitions name="slide-always">
    <label>Slide, always!</label>
    <selectable>true</selectable>
    <systemToSystem>slide</systemToSystem>
  </transitions>
  <transitions name="calm">""")


def test_a_new_name_never_repeats_one_of_the_file(model):
    result = change(model, [*profiles_of(model), new("Calm", systemToSystem="slide"), new("Calm", systemToSystem="slide"),
                            new("Builtin Fade", systemToSystem="fade"), new("平", systemToSystem="fade")])
    assert [each["name"] for each in profiles_of(result["model"])][2:] == ["calm-2", "calm-3", "builtin-fade-2",
                                                                         "transitions"]


def test_a_profile_that_a_variant_uses_cannot_be_removed(model):
    calm, fast = profiles_of(model)
    with pytest.raises(ChangeError, match='uses a profile.*"fast"'):
        change(model, [calm], ["fast"])
    result = change(model, [fast], ["calm"])
    assert [each["name"] for each in profiles_of(result["model"])] == ["fast"]
    assert "the author wrote this" in text_of(result)


def test_the_variant_chooses_the_profile(folder, model):
    assert preview_theme(model, {})["chosenTransitions"] == ""
    assert preview_theme(model, {"variant": "grid"})["chosenTransitions"] == "fast"
    # ES-DE reads it in a file that is included, but not in the theme.xml itself.
    (folder / "more.xml").write_text("<theme><transitions>calm</transitions></theme>")
    (folder / "theme.xml").write_text(THEME.replace("<theme>", "<theme><transitions>none</transitions>"
                                                    "<include>./more.xml</include>"))
    model = open_theme(str(folder))["model"]
    preview = preview_theme(model, {})
    assert (preview["chosenTransitions"], preview["warnings"]) == ("calm", [])


def test_a_name_that_is_not_in_the_file_makes_es_de_reject_the_theme(folder):
    (folder / "theme.xml").write_text(THEME.replace(">fast<", ">none<"))
    warnings = preview_theme(open_theme(str(folder))["model"], {"variant": "grid"})["warnings"]
    assert any('<transitions> "none" is not in capabilities.xml' in warning for warning in warnings)


@pytest.mark.parametrize("hidden, expected", [
    (["builtin-instant", "builtin-slide", "builtin-fade"],
     CAPABILITIES.replace("slide</entry>\n", "slide</entry>\n    <entry>builtin-fade</entry>\n")),
    (["builtin-slide"], CAPABILITIES.replace("    <entry>builtin-instant</entry>\n", "")),
    (["builtin-fade"], CAPABILITIES.replace("    <entry>builtin-instant</entry>\n    <entry>builtin-slide</entry>\n",
                                            "    <entry>builtin-fade</entry>\n")),
    ([], CAPABILITIES[:CAPABILITIES.index("  <suppress")] + "</themeCapabilities>\n"),
])
def test_built_in_profiles_in_the_menu(model, hidden, expected):
    assert text_of(change(model, profiles_of(model), hidden=hidden)) == expected


@pytest.mark.parametrize("content", [None, "", "<!-- no options -->\n", "<themeCapabilities/>"])
def test_a_theme_without_options(folder, content):
    file = folder / "capabilities.xml"
    file.unlink()
    if content is not None:
        file.write_text(content)
    (folder / "theme.xml").write_text("<theme><view name=\"system\"/></theme>")
    model = open_theme(str(folder))["model"]
    assert not any("was not read" in warning for warning in preview_theme(model, {})["warnings"])
    result = change(model, [new(systemToSystem="fade")],
                    hidden=["builtin-slide", "builtin-fade"])
    text = text_of(result)
    assert parse_capabilities(text.encode())["transitions"] == [new(name="mine", systemToSystem="fade")]
    assert parse_capabilities(text.encode())["hiddenTransitions"] == ["builtin-slide", "builtin-fade"]
    assert content is None or "no options" not in content or "no options" in text


@pytest.mark.parametrize("profile, cause", [
    (new(), "at least one"),
    (new(systemToSystem="zoom"), "instant, slide, fade"),
    ({**new(), "values": {"scale": "fade"}}, "at least one"),
    (new(" ", systemToSystem="fade"), "write a label"),
])
def test_what_es_de_would_not_accept_is_refused(model, profile, cause):
    with pytest.raises(ChangeError, match=cause):
        change(model, [*profiles_of(model), profile])


def test_a_file_that_changed_on_the_disk_is_not_lost(folder, model):
    known = profiles_of(model)
    (folder / "capabilities.xml").write_text(CAPABILITIES.replace('name="fast"', 'name="other"'))
    with pytest.raises(ChangeError, match="open it again"):
        change(model, known)


def test_route(model):
    body = {"model": model, "profiles": [new(systemToSystem="slide")], "removed": ["calm"]}
    refused = client.post("/theme/transitions", json={**body, "profiles": [new()]})
    assert (refused.status_code, "at least one" in refused.json()["detail"]) == (422, True)
    accepted = client.post("/theme/transitions", json={**body, "profiles": [*profiles_of(model)[1:], *body["profiles"]]})
    assert set(accepted.json()) == {"model", "originals"}
