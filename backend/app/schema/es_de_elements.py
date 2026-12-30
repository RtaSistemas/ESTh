"""
Schema declarativo dos elementos de tema ES-DE.

Fonte: THEMES.md real (baixado de
gitlab.com/es-de/emulationstation-de/-/raw/master/THEMES.md) + tema Iconic
(github.com/Siddy212/iconic-es-de) como referência de uso real.

Este é o ÚNICO lugar onde "o que é um elemento ES-DE e quais propriedades
ele aceita" é definido no backend. O parser, o serializer e a validação
leem daqui. Não deve haver conhecimento duplicado do schema em outro
arquivo Python.

Escopo: elementos necessários para posicionar objetos visualmente, dos
primários (`carousel`, `grid`, `textlist`) aos secundários mais comuns
(`image`, `text`, `video`, `badges`, `rating`, `datetime`, `gamelistinfo`)
e especiais (`helpsystem`, `clock`, `systemstatus`).

NOTA DE PRECISÃO (validado contra o THEMES.md real, não por memória): os
valores `default=` de `pos`/`size`/`origin`/`zIndex` abaixo foram
conferidos um a um contra a documentação oficial. Achados relevantes:
- Nem todo elemento tem default de `pos`/`size` — `image`, `video`,
  `animation`, `text`, `datetime`, `gamelistinfo` **não têm nenhum**
  (o THEMES.md não lista "Default is" para essas props nesses
  elementos); `badges`/`rating` têm default de `size` mas não de `pos`.
  Nesses casos o `default` fica `None` de propósito — não é uma lacuna,
  é o próprio ES-DE que exige valor explícito no tema (normalmente vindo
  de um arquivo de `<include>`/`<aspectRatio>`; ver compose.py).
- `carousel`/`grid`/`textlist` (primários) têm `pos`+`size`+`origin`
  default reais e distintos entre si — não é uma caixa genérica.
- `helpsystem` é `instances_per_view="multiple"` (o THEMES.md diz
  literalmente "Instances per view: unlimited" e descreve como dividir
  entradas entre várias instâncias) — a suposição anterior de que seria
  `single` estava errada, não confirmada contra a doc real na época.
  Mesma correção vale por natureza para `clock`/`systemstatus`.

`sound` fica de fora de propósito: só existe sob `<view name="all">`
(navegação/sons globais), que o modelo interno não representa (só
"system"/"gamelist") — antes de dar suporte, precisaria expandir o
modelo pra ter uma terceira chave de view, e `sound` não tem posição
visual nenhuma (só `path`), então nem se encaixa no "escopo" acima desta
docstring.

As propriedades de aparência (cores, fontes, recorte, opacidade...) estão
aqui quando o preview as usa. As que só valem com o ES-DE em movimento
(rolagem, transições, vídeo) ficam de fora.
"""

from dataclasses import dataclass, replace
from enum import Enum


class PropType(str, Enum):
    NORMALIZED_PAIR = "NORMALIZED_PAIR"  # "x y", 0..1 (pode passar de 1)
    PATH = "PATH"
    BOOLEAN = "BOOLEAN"
    COLOR = "COLOR"                       # hex RGB ou RGBA
    UNSIGNED_INTEGER = "UNSIGNED_INTEGER"
    FLOAT = "FLOAT"
    STRING = "STRING"


@dataclass(frozen=True)
class PropertyDef:
    name: str
    type: PropType
    default: object
    min_value: float | None = None
    max_value: float | None = None
    valid_values: tuple[str, ...] | None = None  # para STRING com enum fechado
    only_when: str | None = None  # nota textual de restrição condicional (ex: "type == horizontalWheel")


@dataclass(frozen=True)
class ElementDef:
    tag: str                    # nome da tag XML, ex: "carousel"
    group: str                  # "primary" | "secondary"
    views: tuple[str, ...]      # views onde pode aparecer: "system", "gamelist"
    instances_per_view: str     # "single" (primário) ou "multiple" (secundário)
    default_z_index: int
    properties: tuple[PropertyDef, ...]
    # Propriedade repetida que muda um ícone por vez, e o atributo que diz qual:
    # <customBadgeIcon badge="favorite">. O modelo não a representa; o preview, sim.
    icon_property: tuple[str, str] | None = None


# ---------------------------------------------------------------------------
# Propriedades comuns a praticamente todo elemento visual (pos/size/origin).
#
# `pos` e `size` NÃO têm default genérico real no ES-DE — cada elemento
# documenta o seu (ou nenhum). Por isso ficam `None` aqui; cada ElementDef
# sobrescreve com o `PropertyDef` real quando o THEMES.md documenta um
# default para aquele elemento específico. `origin` é a única das quatro
# que É consistentemente `0 0` em todo elemento com essa prop — por isso
# fica fixa aqui.
# ---------------------------------------------------------------------------
COMMON_TRANSFORM_PROPS = (
    PropertyDef("pos", PropType.NORMALIZED_PAIR, default=None),
    PropertyDef("size", PropType.NORMALIZED_PAIR, default=None),
    PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                min_value=0.0, max_value=1.0),
    PropertyDef("zIndex", PropType.FLOAT, default=None),  # default varia por elemento
)


def _transform_props(size_min: float, size_max: float) -> tuple[PropertyDef, ...]:
    """As comuns, com a faixa de `size` do elemento (0 em um eixo = automático)."""
    return tuple(
        replace(p, min_value=size_min, max_value=size_max) if p.name == "size" else p
        for p in COMMON_TRANSFORM_PROPS
    )


def _choice(name: str, default: str | None, *values: str) -> PropertyDef:
    return PropertyDef(name, PropType.STRING, default=default, valid_values=values)


def _fraction(name: str, default: float | None, low: float = 0.0, high: float = 1.0) -> PropertyDef:
    return PropertyDef(name, PropType.FLOAT, default=default, min_value=low, max_value=high)


# Quando o elemento aparece: `menu` só com o menu aberto, `none` nunca.
SCOPE = _choice("scope", "shared", "shared", "view", "menu", "none")

# Grupos que se repetem com os mesmos nomes, faixas e defaults no THEMES.md.
OPACITY = _fraction("opacity", 1.0)
VISIBLE = PropertyDef("visible", PropType.BOOLEAN, default=True)
FONT_PATH = PropertyDef("fontPath", PropType.PATH, default=None)
LETTER_CASE = _choice("letterCase", "none", "none", "uppercase", "lowercase", "capitalize")
LINE_SPACING = _fraction("lineSpacing", 1.5, 0.5, 3.0)
SATURATION = _fraction("saturation", 1.0)
ROTATION_PROPS = (
    PropertyDef("rotation", PropType.FLOAT, default=0.0),
    PropertyDef("rotationOrigin", PropType.NORMALIZED_PAIR, default=(0.5, 0.5),
                min_value=0.0, max_value=1.0),
)
GRADIENT_PROPS = (
    PropertyDef("colorEnd", PropType.COLOR, default=None),      # sem ela, igual a `color`
    _choice("gradientType", "horizontal", "horizontal", "vertical"),
)
BACKGROUND_PROPS = (
    PropertyDef("backgroundColor", PropType.COLOR, default="00000000"),
    PropertyDef("backgroundMargins", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                min_value=0.0, max_value=0.5),
    _fraction("backgroundCornerRadius", 0.0, 0.0, 0.5),
)
UNFOCUSED_PROPS = (
    _fraction("unfocusedItemSaturation", 1.0),
    _fraction("unfocusedItemDimming", 1.0),
)
# Item sem imagem (carousel e grid): o ES-DE escreve o nome no lugar.
ITEM_TEXT_PROPS = (
    PropertyDef("text", PropType.STRING, default=None),         # sem ela, o nome do sistema
    _fraction("textRelativeScale", 1.0, 0.2, 1.0),
    PropertyDef("textColor", PropType.COLOR, default="000000FF"),
    PropertyDef("textBackgroundColor", PropType.COLOR, default="FFFFFF00"),
    FONT_PATH,
    LETTER_CASE,
    LINE_SPACING,
)


def _image_box_props(low: float, high: float) -> tuple[PropertyDef, ...]:
    """As outras formas de dar o tamanho de uma imagem."""
    return (
        PropertyDef("maxSize", PropType.NORMALIZED_PAIR, default=None, min_value=low, max_value=high),
        PropertyDef("cropSize", PropType.NORMALIZED_PAIR, default=None, min_value=low, max_value=high),
        PropertyDef("cropPos", PropType.NORMALIZED_PAIR, default=(0.5, 0.5), min_value=0.0, max_value=1.0),
    )



# ---------------------------------------------------------------------------
# carousel (primário) — subset das propriedades mais usadas para posicionamento
# (o schema completo do THEMES-DEV.md tem ~40 propriedades; aqui priorizamos
# geometria/posição, que é o escopo do item 1)
# ---------------------------------------------------------------------------
CAROUSEL = ElementDef(
    tag="carousel",
    group="primary",
    views=("system", "gamelist"),
    instances_per_view="single",
    default_z_index=50,
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=(0.0, 0.38378)),
        PropertyDef("size", PropType.NORMALIZED_PAIR, default=(1.0, 0.2324),
                    min_value=0.05, max_value=2.0),
        PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=0.0, max_value=1.0),
        PropertyDef("zIndex", PropType.FLOAT, default=None),
        PropertyDef("type", PropType.STRING, default="horizontal",
                    valid_values=("horizontal", "vertical", "horizontalWheel", "verticalWheel")),
        PropertyDef("itemSize", PropType.NORMALIZED_PAIR, default=(0.25, 0.155),
                    min_value=0.05, max_value=1.0),
        PropertyDef("itemScale", PropType.FLOAT, default=1.2, min_value=0.2, max_value=3.0),
        PropertyDef("maxItemCount", PropType.FLOAT, default=3.0, min_value=0.5, max_value=30.0,
                    only_when="type in (horizontal, vertical)"),
        PropertyDef("horizontalOffset", PropType.FLOAT, default=0.0, min_value=-1.0, max_value=1.0),
        PropertyDef("verticalOffset", PropType.FLOAT, default=0.0, min_value=-1.0, max_value=1.0),
        PropertyDef("staticImage", PropType.PATH, default=None),
        PropertyDef("imageType", PropType.STRING, default="marquee"),
        PropertyDef("defaultImage", PropType.PATH, default=None),
        PropertyDef("itemsBeforeCenter", PropType.UNSIGNED_INTEGER, default=8, min_value=0, max_value=20,
                    only_when="type in (horizontalWheel, verticalWheel)"),
        PropertyDef("itemsAfterCenter", PropType.UNSIGNED_INTEGER, default=8, min_value=0, max_value=20,
                    only_when="type in (horizontalWheel, verticalWheel)"),
        PropertyDef("itemRotation", PropType.FLOAT, default=7.5,
                    only_when="type in (horizontalWheel, verticalWheel)"),
        PropertyDef("itemRotationOrigin", PropType.NORMALIZED_PAIR, default=(-3.0, 0.5),
                    only_when="type in (horizontalWheel, verticalWheel)"),
        _choice("itemHorizontalAlignment", "center", "left", "center", "right"),
        _choice("itemVerticalAlignment", "center", "top", "center", "bottom"),
        _choice("wheelHorizontalAlignment", "center", "left", "center", "right"),
        _choice("wheelVerticalAlignment", "center", "top", "center", "bottom"),
        PropertyDef("selectedItemMargins", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=-1.0, max_value=1.0),
        PropertyDef("selectedItemOffset", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=-1.0, max_value=1.0),
        _choice("imageFit", "contain", "contain", "fill", "cover"),
        _fraction("imageCornerRadius", 0.0, 0.0, 0.5),
        PropertyDef("imageColor", PropType.COLOR, default="FFFFFFFF"),
        PropertyDef("imageSelectedColor", PropType.COLOR, default=None),
        _fraction("unfocusedItemOpacity", 0.5, 0.1, 1.0),
        *UNFOCUSED_PROPS,
        PropertyDef("color", PropType.COLOR, default="FFFFFFD8"),
        *GRADIENT_PROPS,
        PropertyDef("textSelectedColor", PropType.COLOR, default=None),
        PropertyDef("fontSize", PropType.FLOAT, default=0.085, min_value=0.001, max_value=1.5),
        *ITEM_TEXT_PROPS,
    ),
)

# ---------------------------------------------------------------------------
# image (secundário)
# ---------------------------------------------------------------------------
IMAGE = ElementDef(
    tag="image",
    group="secondary",
    views=("system", "gamelist"),
    instances_per_view="multiple",
    default_z_index=30,
    properties=_transform_props(size_min=0.0, size_max=3.0) + (
        PropertyDef("path", PropType.PATH, default=None),
        PropertyDef("tile", PropType.BOOLEAN, default=False),
        PropertyDef("color", PropType.COLOR, default="FFFFFFFF"),
        PropertyDef("cornerRadius", PropType.FLOAT, default=0.0, min_value=0.0, max_value=0.5),
        *_image_box_props(0.0, 3.0),
        PropertyDef("default", PropType.PATH, default=None),
        PropertyDef("imageType", PropType.STRING, default=None),
        PropertyDef("tileSize", PropType.NORMALIZED_PAIR, default=None, min_value=0.0, max_value=1.0),
        _choice("tileHorizontalAlignment", "left", "left", "right"),
        _choice("tileVerticalAlignment", "bottom", "top", "bottom"),
        *GRADIENT_PROPS,
        _fraction("brightness", 0.0, -2.0, 2.0),
        SATURATION,
        PropertyDef("flipHorizontal", PropType.BOOLEAN, default=False),
        PropertyDef("flipVertical", PropType.BOOLEAN, default=False),
        *ROTATION_PROPS,
        OPACITY,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# text (secundário)
# ---------------------------------------------------------------------------
TEXT = ElementDef(
    tag="text",
    group="secondary",
    views=("system", "gamelist"),
    instances_per_view="multiple",
    default_z_index=40,
    properties=COMMON_TRANSFORM_PROPS + (
        PropertyDef("text", PropType.STRING, default=""),
        PropertyDef("systemdata", PropType.STRING, default=None),
        PropertyDef("metadata", PropType.STRING, default=None),
        PropertyDef("defaultValue", PropType.STRING, default=None),
        FONT_PATH,
        PropertyDef("fontSize", PropType.FLOAT, default=0.045, min_value=0.001, max_value=1.5),
        LINE_SPACING,
        PropertyDef("color", PropType.COLOR, default="000000FF"),
        PropertyDef("horizontalAlignment", PropType.STRING, default="left",
                    valid_values=("left", "center", "right")),
        PropertyDef("verticalAlignment", PropType.STRING, default="center",
                    valid_values=("top", "center", "bottom")),
        LETTER_CASE,
        *BACKGROUND_PROPS,
        # O default é true quando `metadata` é "description".
        PropertyDef("container", PropType.BOOLEAN, default=None),
        _choice("containerType", "vertical", "vertical", "horizontal"),
        *ROTATION_PROPS,
        OPACITY,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# grid (primário) — geometria + parâmetros de layout de grade
# ---------------------------------------------------------------------------
GRID = ElementDef(
    tag="grid",
    group="primary",
    views=("system", "gamelist"),
    instances_per_view="single",
    default_z_index=50,
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=(0.0, 0.1)),
        PropertyDef("size", PropType.NORMALIZED_PAIR, default=(1.0, 0.8),
                    min_value=0.05, max_value=1.0),
        PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=0.0, max_value=1.0),
        PropertyDef("zIndex", PropType.FLOAT, default=None),
        # O ES-DE não tem `rows`/`columns`: calcula pelo tamanho dos itens.
        PropertyDef("itemSize", PropType.NORMALIZED_PAIR, default=(0.15, 0.25),
                    min_value=0.05, max_value=1.0),
        PropertyDef("itemScale", PropType.FLOAT, default=1.05, min_value=0.5, max_value=2.0),
        # O default depende de itemSize e itemScale, então não há um valor fixo.
        # -1 em um eixo repete o espaço do outro.
        PropertyDef("itemSpacing", PropType.NORMALIZED_PAIR, default=None,
                    min_value=-1.0, max_value=0.1),
        PropertyDef("staticImage", PropType.PATH, default=None),
        PropertyDef("imageType", PropType.STRING, default="marquee"),
        PropertyDef("defaultImage", PropType.PATH, default=None),
        PropertyDef("fractionalRows", PropType.BOOLEAN, default=False),
        PropertyDef("scaleInwards", PropType.BOOLEAN, default=False),
        _choice("imageFit", "contain", "contain", "fill", "cover"),
        _fraction("imageRelativeScale", 1.0, 0.2, 1.0),
        _fraction("imageCornerRadius", 0.0, 0.0, 0.5),
        PropertyDef("backgroundImage", PropType.PATH, default=None),
        PropertyDef("backgroundColor", PropType.COLOR, default=None),
        _fraction("backgroundRelativeScale", 1.0, 0.2, 1.0),
        _fraction("backgroundCornerRadius", 0.0, 0.0, 0.5),
        PropertyDef("selectorImage", PropType.PATH, default=None),
        PropertyDef("selectorColor", PropType.COLOR, default=None),
        _fraction("selectorRelativeScale", 1.0, 0.2, 1.0),
        _fraction("selectorCornerRadius", 0.0, 0.0, 0.5),
        _choice("selectorLayer", "top", "bottom", "middle", "top"),
        _fraction("unfocusedItemOpacity", 1.0, 0.1, 1.0),
        *UNFOCUSED_PROPS,
        PropertyDef("fontSize", PropType.FLOAT, default=0.045, min_value=0.001, max_value=1.5),
        *ITEM_TEXT_PROPS,
    ),
)

# ---------------------------------------------------------------------------
# textlist (primário) — geometria + tipografia/seleção
# ---------------------------------------------------------------------------
TEXTLIST = ElementDef(
    tag="textlist",
    group="primary",
    views=("system", "gamelist"),
    instances_per_view="single",
    default_z_index=50,
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=(0.0, 0.1)),
        PropertyDef("size", PropType.NORMALIZED_PAIR, default=(1.0, 0.8),
                    min_value=0.05, max_value=1.0),
        PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=0.0, max_value=1.0),
        PropertyDef("zIndex", PropType.FLOAT, default=None),
        PropertyDef("selectorHeight", PropType.FLOAT, default=None, min_value=0.0, max_value=1.0),
        PropertyDef("fontSize", PropType.FLOAT, default=0.045, min_value=0.001, max_value=1.5),
        PropertyDef("horizontalAlignment", PropType.STRING, default="left",
                    valid_values=("left", "center", "right")),
        PropertyDef("primaryColor", PropType.COLOR, default="0000FFFF"),
        PropertyDef("selectorColor", PropType.COLOR, default="333333FF"),
        _fraction("selectorWidth", None),                       # sem ela, a largura do elemento
        _fraction("selectorHorizontalOffset", 0.0, -1.0, 1.0),
        _fraction("selectorVerticalOffset", 0.0, -1.0, 1.0),
        PropertyDef("selectorImagePath", PropType.PATH, default=None),
        PropertyDef("selectorImageTile", PropType.BOOLEAN, default=False),
        PropertyDef("secondaryColor", PropType.COLOR, default="00FF00FF"),
        PropertyDef("selectedColor", PropType.COLOR, default=None),
        PropertyDef("selectedBackgroundColor", PropType.COLOR, default="00000000"),
        PropertyDef("selectedBackgroundMargins", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=0.0, max_value=0.5),
        _fraction("selectedBackgroundCornerRadius", 0.0, 0.0, 0.5),
        FONT_PATH,
        PropertyDef("horizontalMargin", PropType.FLOAT, default=0.0),
        LETTER_CASE,
        LINE_SPACING,
    ),
)

# ---------------------------------------------------------------------------
# video (secundário)
# ---------------------------------------------------------------------------
VIDEO = ElementDef(
    tag="video",
    group="secondary",
    views=("gamelist",),
    instances_per_view="multiple",
    default_z_index=30,
    properties=_transform_props(size_min=0.0, size_max=2.0) + (
        PropertyDef("path", PropType.PATH, default=None),
        PropertyDef("defaultImage", PropType.PATH, default=None),
        PropertyDef("audio", PropType.BOOLEAN, default=True),
        PropertyDef("imageCornerRadius", PropType.FLOAT, default=0.0, min_value=0.0, max_value=0.5),
        *_image_box_props(0.0, 2.0),
        PropertyDef("default", PropType.PATH, default=None),
        PropertyDef("imageType", PropType.STRING, default=None),
        SATURATION,
        *ROTATION_PROPS,
        OPACITY,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# badges (secundário)
# ---------------------------------------------------------------------------
BADGES = ElementDef(
    tag="badges",
    group="secondary",
    views=("gamelist",),
    instances_per_view="multiple",
    default_z_index=35,
    icon_property=("customBadgeIcon", "badge"),
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=None),
        PropertyDef("size", PropType.NORMALIZED_PAIR, default=(0.15, 0.20),
                    min_value=0.03, max_value=1.0),
        PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=0.0, max_value=1.0),
        PropertyDef("zIndex", PropType.FLOAT, default=None),
        PropertyDef("direction", PropType.STRING, default="row", valid_values=("row", "column")),
        PropertyDef("itemsPerLine", PropType.UNSIGNED_INTEGER, default=4),
        # -1 em um eixo repete a margem do outro
        PropertyDef("itemMargin", PropType.NORMALIZED_PAIR, default=(0.01, 0.01),
                    min_value=-1.0, max_value=0.2),
        _choice("horizontalAlignment", "left", "left", "center", "right"),
        PropertyDef("lines", PropType.UNSIGNED_INTEGER, default=3),
        PropertyDef("slots", PropType.STRING, default=None),
        PropertyDef("badgeIconColor", PropType.COLOR, default="FFFFFFFF"),
        OPACITY,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# rating (secundário)
# ---------------------------------------------------------------------------
RATING = ElementDef(
    tag="rating",
    group="secondary",
    views=("gamelist",),
    instances_per_view="multiple",
    default_z_index=45,
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=None),
        PropertyDef("size", PropType.NORMALIZED_PAIR, default=(0.0, 0.06)),
        PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=0.0, max_value=1.0),
        PropertyDef("zIndex", PropType.FLOAT, default=None),
        PropertyDef("filledPath", PropType.PATH, default=None),
        PropertyDef("unfilledPath", PropType.PATH, default=None),
        PropertyDef("color", PropType.COLOR, default="FFFFFFFF"),
        *ROTATION_PROPS,
        OPACITY,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# datetime (secundário)
# ---------------------------------------------------------------------------
DATETIME = ElementDef(
    tag="datetime",
    group="secondary",
    views=("gamelist",),
    instances_per_view="multiple",
    default_z_index=40,
    properties=COMMON_TRANSFORM_PROPS + (
        PropertyDef("fontSize", PropType.FLOAT, default=0.045, min_value=0.001, max_value=1.5),
        PropertyDef("color", PropType.COLOR, default="000000FF"),
        PropertyDef("metadata", PropType.STRING, default=None),
        PropertyDef("defaultValue", PropType.STRING, default=None),
        PropertyDef("format", PropType.STRING, default="%Y-%m-%d"),
        # O default é true quando `metadata` é "lastplayed".
        PropertyDef("displayRelative", PropType.BOOLEAN, default=None),
        PropertyDef("horizontalAlignment", PropType.STRING, default="left",
                    valid_values=("left", "center", "right")),
        _choice("verticalAlignment", "center", "top", "center", "bottom"),
        FONT_PATH,
        LETTER_CASE,
        LINE_SPACING,
        *BACKGROUND_PROPS,
        *ROTATION_PROPS,
        OPACITY,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# gamelistinfo (secundário) — contador "X/Y jogos ocultos etc."
# ---------------------------------------------------------------------------
GAMELISTINFO = ElementDef(
    tag="gamelistinfo",
    group="secondary",
    views=("gamelist",),
    instances_per_view="multiple",
    default_z_index=45,
    properties=COMMON_TRANSFORM_PROPS + (
        PropertyDef("fontSize", PropType.FLOAT, default=0.045, min_value=0.001, max_value=1.5),
        PropertyDef("color", PropType.COLOR, default="000000FF"),
        PropertyDef("horizontalAlignment", PropType.STRING, default="left",
                    valid_values=("left", "center", "right")),
        _choice("verticalAlignment", "center", "top", "center", "bottom"),
        FONT_PATH,
        PropertyDef("backgroundColor", PropType.COLOR, default="00000000"),
        OPACITY,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# helpsystem (especial) — a barra de dicas de botão no rodapé.
#
# Valores conferidos contra o THEMES.md real (não por memória). Correções
# em relação à versão anterior deste schema:
# - `instances_per_view` era "single" — a doc real diz "unlimited" e
#   descreve explicitamente como dividir entradas entre várias instâncias
#   de helpsystem. Corrigido para "multiple".
# - `pos`/`origin`/`posDimmed`/`originDimmed`/`fontSize`/`entrySpacing`/
#   `iconTextSpacing` tinham valores estimados; substituídos pelos
#   defaults documentados (a doc lista dois defaults, para telas na
#   horizontal e na vertical — usamos o valor "horizontal", já que
#   REFERENCE_RESOLUTION é 1920x1080).
# Continua sem `size`/`zIndex` — o ES-DE real não tem essas props pra
# este elemento (sempre desenha por cima de tudo, exceto o menu).
# `customButtonIcon` (ícone por botão, um elemento repetido com atributo
# `button`) existe no tema real mas não cabe no modelo de propriedade
# plana usado aqui — fica de fora, cai como propriedade não suportada.
# ---------------------------------------------------------------------------
HELPSYSTEM = ElementDef(
    tag="helpsystem",
    group="secondary",
    views=("system", "gamelist"),
    instances_per_view="multiple",
    default_z_index=900,  # sem prop zIndex própria; alto só de referência (desenha por cima)
    icon_property=("customButtonIcon", "button"),
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=(0.012, 0.9515)),
        PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=0.0, max_value=1.0),
        # As `*Dimmed` valem com um menu aberto; sem elas, o ES-DE usa a normal.
        PropertyDef("posDimmed", PropType.NORMALIZED_PAIR, default=None),
        PropertyDef("originDimmed", PropType.NORMALIZED_PAIR, default=None,
                    min_value=0.0, max_value=1.0),
        PropertyDef("fontPath", PropType.PATH, default=None),
        PropertyDef("fontSize", PropType.FLOAT, default=0.035, min_value=0.001, max_value=1.5),
        PropertyDef("entrySpacing", PropType.FLOAT, default=0.00833, min_value=0.0, max_value=0.04),
        PropertyDef("iconTextSpacing", PropType.FLOAT, default=0.00416, min_value=0.0, max_value=0.04),
        PropertyDef("textColor", PropType.COLOR, default="777777FF"),
        PropertyDef("textColorDimmed", PropType.COLOR, default=None),
        PropertyDef("iconColor", PropType.COLOR, default="777777FF"),
        PropertyDef("iconColorDimmed", PropType.COLOR, default=None),
        SCOPE,
        PropertyDef("entries", PropType.STRING, default="all"),
        _choice("entryLayout", "iconFirst", "iconFirst", "textFirst"),
        _choice("letterCase", "uppercase", "uppercase", "lowercase", "capitalize"),
        PropertyDef("backgroundColor", PropType.COLOR, default="00000000"),
        _fraction("opacity", 1.0, 0.2, 1.0),
    ),
)

# ---------------------------------------------------------------------------
# clock (especial) — relógio/data. Sem `zIndex` própria (sempre desenha por
# cima, igual helpsystem/systemstatus). `size` não tem default fixo no
# ES-DE real: "0 0" tem semântica própria de auto-ajuste ao texto (não é
# "sem valor", é um comportamento especial que este editor não simula) —
# por isso fica `None` aqui, igual aos elementos sem default nenhum.
# ---------------------------------------------------------------------------
CLOCK = ElementDef(
    tag="clock",
    group="secondary",
    views=("system", "gamelist"),
    instances_per_view="multiple",
    default_z_index=900,
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=(0.018, 0.016)),
        PropertyDef("size", PropType.NORMALIZED_PAIR, default=None),
        PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=0.0, max_value=1.0),
        PropertyDef("fontPath", PropType.PATH, default=None),
        PropertyDef("fontSize", PropType.FLOAT, default=0.035, min_value=0.001, max_value=1.5),
        PropertyDef("horizontalAlignment", PropType.STRING, default="left",
                    valid_values=("left", "center", "right")),
        PropertyDef("verticalAlignment", PropType.STRING, default="center",
                    valid_values=("top", "center", "bottom")),
        PropertyDef("color", PropType.COLOR, default="FFFFFFFF"),
        SCOPE,
        PropertyDef("format", PropType.STRING, default="%H:%M"),
        PropertyDef("backgroundColor", PropType.COLOR, default="00000000"),
        OPACITY,
    ),
)

# ---------------------------------------------------------------------------
# systemstatus (especial) — indicadores de bluetooth/wi-fi/bateria. Sem
# `size` própria (largura é calculada automaticamente pelos ícones; altura
# vem de `height`, análogo a `fontSize`) e sem `zIndex` (mesma razão do
# helpsystem/clock).
# ---------------------------------------------------------------------------
SYSTEMSTATUS = ElementDef(
    tag="systemstatus",
    group="secondary",
    views=("system", "gamelist"),
    instances_per_view="multiple",
    default_z_index=900,
    icon_property=("customIcon", "icon"),
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=(0.982, 0.016)),
        PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(1.0, 0.0),
                    min_value=0.0, max_value=1.0),
        PropertyDef("height", PropType.FLOAT, default=0.035, min_value=0.01, max_value=0.5),
        FONT_PATH,
        PropertyDef("color", PropType.COLOR, default="FFFFFFFF"),
        SCOPE,
        PropertyDef("entries", PropType.STRING, default="all"),
        _fraction("entrySpacing", 0.005, 0.0, 0.04),
        _fraction("textRelativeScale", 0.9, 0.5, 1.0),
        OPACITY,
    ),
)

ELEMENTS: dict[str, ElementDef] = {
    e.tag: e for e in (
        CAROUSEL, IMAGE, TEXT,
        GRID, TEXTLIST, VIDEO, BADGES, RATING, DATETIME, GAMELISTINFO,
        HELPSYSTEM, CLOCK, SYSTEMSTATUS,
    )
}

# Resolução de referência para converter normalizado <-> pixel no preview.
# Full HD, conforme decidido para o editor (16:9 é o aspectRatio-alvo inicial,
# espelhando o arquivo aspect-ratio-16-9-detailed.xml do tema Iconic).
REFERENCE_RESOLUTION = (1920, 1080)
