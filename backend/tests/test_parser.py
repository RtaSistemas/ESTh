"""Testes de parser.py — theme.xml -> modelo interno."""

import pytest

from app.parser import ThemeParseError, parse_theme_xml

MINIMAL_THEME = b"""
<theme>
  <view name="gamelist">
    <image name="frame1">
      <pos>0.5 0.5</pos>
      <size>0.8 0.8</size>
      <origin>0.5 0.5</origin>
      <zIndex>10</zIndex>
      <path>./core/frame.png</path>
      <tile>true</tile>
      <color>FFFFFFFF</color>
    </image>
  </view>
</theme>
"""


def test_parse_minimal_theme():
    model = parse_theme_xml(MINIMAL_THEME)

    assert model["warnings"] == []
    assert model["views"]["system"] == []
    [element] = model["views"]["gamelist"]
    assert element["type"] == "image"
    assert element["name"] == "frame1"
    assert element["properties"]["pos"] == (0.5, 0.5)
    assert element["properties"]["size"] == (0.8, 0.8)
    assert element["properties"]["zIndex"] == 10
    assert element["properties"]["tile"] is True
    assert element["properties"]["path"] == "./core/frame.png"


def test_view_name_with_multiple_targets():
    xml = b"""
    <theme>
      <view name="system,gamelist">
        <text name="shared"><pos>0 0</pos><size>0.1 0.1</size></text>
      </view>
    </theme>
    """
    model = parse_theme_xml(xml)

    assert len(model["views"]["system"]) == 1
    assert len(model["views"]["gamelist"]) == 1
    assert model["views"]["system"][0]["name"] == "shared"
    assert model["views"]["gamelist"][0]["name"] == "shared"


def test_unsupported_view_generates_warning_and_is_skipped():
    xml = b"""
    <theme>
      <view name="all">
        <sound name="whatever"></sound>
      </view>
    </theme>
    """
    model = parse_theme_xml(xml)

    assert model["views"] == {"system": [], "gamelist": []}
    assert any("all" in w for w in model["warnings"])


def test_unsupported_element_generates_warning_and_is_skipped():
    xml = b"""
    <theme>
      <view name="gamelist">
        <sound name="click"><path>./click.wav</path></sound>
      </view>
    </theme>
    """
    model = parse_theme_xml(xml)

    assert model["views"]["gamelist"] == []
    assert any("sound" in w for w in model["warnings"])


def test_unsupported_property_generates_warning_and_is_skipped():
    xml = b"""
    <theme>
      <view name="gamelist">
        <image name="frame1">
          <pos>0 0</pos>
          <flipHorizontal>true</flipHorizontal>
        </image>
      </view>
    </theme>
    """
    model = parse_theme_xml(xml)

    [element] = model["views"]["gamelist"]
    assert "flipHorizontal" not in element["properties"]
    assert "pos" in element["properties"]
    assert any("flipHorizontal" in w for w in model["warnings"])


def test_malformed_xml_raises():
    with pytest.raises(ThemeParseError):
        parse_theme_xml(b"<theme><view>")


def test_wrong_root_tag_raises():
    with pytest.raises(ThemeParseError):
        parse_theme_xml(b"<notatheme></notatheme>")


def test_invalid_normalized_pair_generates_warning_and_is_skipped():
    # Achado testando com o theme.xml real do Iconic: um único valor não
    # interpretável (aqui, e mais tarde uma variável embutida num FLOAT de
    # <clock>) não pode derrubar a importação do arquivo inteiro — vira
    # aviso e a propriedade fica de fora do dict, igual a uma propriedade
    # desconhecida. Só XML estruturalmente malformado (test_malformed_xml_raises)
    # continua abortando o parse inteiro.
    xml = b"""
    <theme>
      <view name="gamelist">
        <image name="frame1"><pos>0.5</pos><zIndex>5</zIndex></image>
      </view>
    </theme>
    """
    model = parse_theme_xml(xml)
    [element] = model["views"]["gamelist"]
    assert "pos" not in element["properties"]
    assert element["properties"]["zIndex"] == 5
    assert any("pos" in w and "frame1" in w for w in model["warnings"])


def test_normalized_pair_with_embedded_variable_reference_generates_warning():
    # Achado testando com um clone real do tema Iconic (CC0,
    # github.com/Siddy212/iconic-es-de): aspect-ratio-16-9-detailed.xml
    # tem <pos>0.25 0.478${systemNamePos}</pos> — variável embutida no meio
    # do token, resolvida só pela dimensão de fontSize do ES-DE (fora do
    # nosso escopo). O resto do elemento (e do arquivo) continua sendo
    # parseado normalmente.
    xml = b"""
    <theme>
      <view name="gamelist">
        <text name="system-name">
          <pos>0.25 0.478${systemNamePos}</pos>
          <text>System</text>
        </text>
      </view>
    </theme>
    """
    model = parse_theme_xml(xml)
    [element] = model["views"]["gamelist"]
    assert "pos" not in element["properties"]
    assert element["properties"]["text"] == "System"
    assert any("pos" in w for w in model["warnings"])


def test_float_with_embedded_variable_reference_generates_warning():
    xml = b"""
    <theme>
      <view name="gamelist">
        <text name="games-count"><fontSize>${systemInfoFontSize}</fontSize></text>
      </view>
    </theme>
    """
    model = parse_theme_xml(xml)
    [element] = model["views"]["gamelist"]
    # fontSize não interpretável vira aviso, mas como `text.fontSize` TEM
    # default real no schema (0.045), o preenchimento de default (mais
    # abaixo no parser) aplica normalmente — mesmo comportamento de uma
    # propriedade ausente do XML.
    assert element["properties"]["fontSize"] == 0.045
    assert any("fontSize" in w for w in model["warnings"])


def test_parses_real_iconic_theme_excerpt():
    # Excerto real (CC0) do tema Iconic
    # (github.com/Siddy212/iconic-es-de), início de
    # aspect-ratio-16-9-detailed.xml — view compartilhada entre
    # system/gamelist com helpsystem + duas images reais.
    xml = b"""
    <theme>
       <view name="system,gamelist">
          <helpsystem name="help">
             <posDimmed>0.5 0.965</posDimmed>
             <originDimmed>0.5 1</originDimmed>
             <fontSize>0.018</fontSize>
             <entrySpacing>0.0042</entrySpacing>
          </helpsystem>
           <image name="background-art-gradient">
             <pos>0 0.82</pos>
             <size>1 0.20</size>
          </image>
          <image name="background-art">
             <pos>0.5 0.5</pos>
             <size>1 1</size>
          </image>
       </view>
    </theme>
    """
    model = parse_theme_xml(xml)

    assert model["warnings"] == []
    for view_name in ("system", "gamelist"):
        types = [el["type"] for el in model["views"][view_name]]
        assert types == ["helpsystem", "image", "image"]

        [help_el, gradient_el, art_el] = model["views"][view_name]
        assert help_el["properties"]["posDimmed"] == (0.5, 0.965)
        assert help_el["properties"]["originDimmed"] == (0.5, 1.0)
        assert help_el["properties"]["fontSize"] == 0.018
        assert help_el["properties"]["entrySpacing"] == 0.0042
        assert "size" not in help_el["properties"]

        assert gradient_el["properties"]["pos"] == (0.0, 0.82)
        assert gradient_el["properties"]["size"] == (1.0, 0.20)
        assert art_el["properties"]["pos"] == (0.5, 0.5)
        assert art_el["properties"]["size"] == (1.0, 1.0)


def test_missing_pos_size_filled_from_real_schema_default_when_one_exists():
    # carousel sem pos/size no XML deve ganhar o default REAL do ES-DE
    # ("0 0.38378" / "1 0.2324"), não uma caixa genérica — é exatamente o
    # que faltava pra composição do tema Iconic real não ficar um retângulo
    # de fallback só (achado testando com o theme.xml real: quase todo
    # elemento vem sem pos/size explícitos, contando com esses defaults).
    xml = b"""
    <theme>
      <view name="system">
        <carousel name="system-carousel"><itemScale>1.2</itemScale></carousel>
      </view>
    </theme>
    """
    model = parse_theme_xml(xml)
    [carousel] = model["views"]["system"]
    assert carousel["properties"]["pos"] == (0.0, 0.38378)
    assert carousel["properties"]["size"] == (1.0, 0.2324)
    assert carousel["properties"]["origin"] == (0.0, 0.0)


def test_missing_pos_size_stay_absent_when_element_has_no_real_default():
    # image não tem NENHUM default real de pos/size no ES-DE — preencher
    # um valor aqui seria inventar dado, não usar um default documentado.
    # Fica de fora do dict de propósito.
    xml = b"""
    <theme>
      <view name="gamelist">
        <image name="background-art"><path>${backgroundArtPath}</path></image>
      </view>
    </theme>
    """
    model = parse_theme_xml(xml)
    [image] = model["views"]["gamelist"]
    assert "pos" not in image["properties"]
    assert "size" not in image["properties"]
    assert image["properties"]["origin"] == (0.0, 0.0)  # origin é sempre 0 0


def test_theme_level_variables_block_is_parsed():
    # Achado testando com o theme.xml real do Iconic: ele tem um <variables>
    # direto sob <theme> (fontes, spacerImage) independente de colorScheme.
    xml = b"""
    <theme>
      <variables>
        <spacerImage>./_inc/images/space.png</spacerImage>
        <fontBold>./_inc/fonts/Gilroy-Bold.ttf</fontBold>
      </variables>
      <view name="gamelist">
        <image name="bg"><pos>0 0</pos><size>1 1</size></image>
      </view>
    </theme>
    """
    model = parse_theme_xml(xml)
    assert model["variables"] == {
        "spacerImage": "./_inc/images/space.png",
        "fontBold": "./_inc/fonts/Gilroy-Bold.ttf",
    }


def test_theme_without_variables_block_has_empty_variables_dict():
    model = parse_theme_xml(b"<theme><view name=\"gamelist\"></view></theme>")
    assert model["variables"] == {}


def _one(body: bytes, element: str = "image"):
    xml = f'<theme><view name="system"><{element} name="a">'.encode() + body + f"</{element}></view></theme>".encode()
    model = parse_theme_xml(xml)
    return model["views"]["system"][0]["properties"], model["warnings"]


def test_blocks_out_of_scope_generate_a_warning():
    model = parse_theme_xml(b"<theme><include>./a.xml</include><variant name='x'/></theme>")
    assert any("<include>" in w for w in model["warnings"])
    assert any("<variant>" in w for w in model["warnings"])


def test_comments_do_not_generate_warnings():
    model = parse_theme_xml(
        b"<theme><!-- a --><variables><!-- b --><x>1</x></variables>"
        b"<view name='system'><!-- c --><image name='a'><!-- d --></image></view></theme>"
    )
    assert model["warnings"] == []
    assert model["variables"] == {"x": "1"}


def test_all_variables_blocks_are_read():
    model = parse_theme_xml(
        b"<theme><variables><x>1</x></variables><variables><y>2</y></variables></theme>"
    )
    assert model["variables"] == {"x": "1", "y": "2"}


def test_view_names_can_be_separated_by_spaces():
    model = parse_theme_xml(b"<theme><view name='system gamelist'><image name='a'/></view></theme>")
    assert len(model["views"]["system"]) == len(model["views"]["gamelist"]) == 1


@pytest.mark.parametrize("value", [b"nan 0", b"0 inf", b"1", b"a b"])
def test_pair_that_is_not_two_finite_numbers_is_a_warning(value):
    properties, warnings = _one(b"<pos>" + value + b"</pos>")
    assert "pos" not in properties
    assert len(warnings) == 1


def test_number_out_of_range_is_limited_as_in_es_de():
    properties, warnings = _one(b"<itemScale>99</itemScale>", "carousel")
    assert properties["itemScale"] == 3
    assert "0.2 a 3" in warnings[0]


@pytest.mark.parametrize("body, name, default", [
    (b"<type>nonsense</type>", "type", "horizontal"),
])
def test_invalid_choice_returns_to_the_default(body, name, default):
    properties, warnings = _one(body, "carousel")
    assert properties[name] == default
    assert "nonsense" in warnings[0]


def test_invalid_color_returns_to_the_default_but_a_variable_stays():
    assert _one(b"<color>red</color>")[0]["color"] == "FFFFFFFF"
    assert _one(b"<color>${main}</color>") [0]["color"] == "${main}"


def test_zindex_can_have_a_fraction():
    assert _one(b"<zIndex>49.5</zIndex>")[0]["zIndex"] == 49.5


def test_doctype_is_refused():
    with pytest.raises(ThemeParseError, match="DOCTYPE"):
        parse_theme_xml(b'<!DOCTYPE t [<!ENTITY a "x">]><theme/>')
