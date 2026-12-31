"""
Declarative schema of the ES-DE theme elements.

Source: the real THEMES.md (from
gitlab.com/es-de/emulationstation-de/-/raw/master/THEMES.md) and the Iconic theme
(github.com/Siddy212/iconic-es-de) as a reference of real use.

This is the ONLY place that defines "what an ES-DE element is and which properties
it accepts". The parser, the serializer and the validation read from here. No other
Python file may have a copy of this knowledge.

Scope: the elements that put objects on the screen, from the primary ones
(`carousel`, `grid`, `textlist`) to the most common secondary ones
(`image`, `text`, `video`, `badges`, `rating`, `datetime`, `gamelistinfo`)
and the special ones (`helpsystem`, `clock`, `systemstatus`).

ACCURACY (checked against the real THEMES.md, not from memory): the `default=`
values of `pos`/`size`/`origin`/`zIndex` below were compared one by one with the
official documentation. What matters:
- Not every element has a default for `pos`/`size`. `image`, `video`,
  `text`, `datetime` and `gamelistinfo` have **none** (THEMES.md has
  no "Default is" for these properties in these elements); `badges`/`rating` have a
  default for `size` but not for `pos`. There the `default` is `None` on purpose:
  ES-DE itself needs an explicit value in the theme (usually from an
  `<include>`/`<aspectRatio>` file; see compose.py).
- `animation` has no "Default is" in THEMES.md, but the code of ES-DE gives it a place
  and a size (GIFAnimComponent.cpp).
- `carousel`/`grid`/`textlist` (primary) have real defaults for `pos`+`size`+
  `origin`, different from each other: there is no generic box.
- `helpsystem`, `clock` and `systemstatus` are `instances_per_view="multiple"`:
  THEMES.md says "Instances per view: unlimited" and tells how to divide the
  entries between more than one instance.

`sound` is left out on purpose: it exists only under `<view name="all">` (navigation
and global sounds), which the internal model does not represent (only
"system"/"gamelist"), and it has no position on the screen (only `path`).

The appearance properties (colors, fonts, crop, opacity...) are here when the
preview uses them. Those that count only when text or lists move are left out. Those of
`video`, `animation` and the transitions are here, but the preview plays only `animation`.
"""

from dataclasses import dataclass, replace
from enum import Enum


class PropType(str, Enum):
    NORMALIZED_PAIR = "NORMALIZED_PAIR"  # "x y", 0..1 (can be more than 1)
    PATH = "PATH"
    BOOLEAN = "BOOLEAN"
    COLOR = "COLOR"                       # hex RGB or RGBA
    UNSIGNED_INTEGER = "UNSIGNED_INTEGER"
    FLOAT = "FLOAT"
    STRING = "STRING"


@dataclass(frozen=True)
class Suggestion:
    value: str
    help: str
    alone: bool = False         # does not go in a list with other values


@dataclass(frozen=True)
class PropertyDef:
    name: str
    type: PropType
    default: object
    min_value: float | None = None
    max_value: float | None = None
    valid_values: tuple[str, ...] | None = None  # for a STRING with a closed set of values
    only_when: str | None = None  # note about a condition (example: "type == horizontalWheel")
    suggestions: tuple[Suggestion, ...] = ()    # known values of a STRING that also takes a list of them
    max_suggestions: int | None = None          # ES-DE ignores the values after these
    asset: str = "image"        # for a PATH, the files that it takes: "image", "font", "video" or "animation"


@dataclass(frozen=True)
class ElementDef:
    tag: str                    # name of the XML tag, example: "carousel"
    group: str                  # "primary" | "secondary"
    views: tuple[str, ...]      # views where it can appear: "system", "gamelist"
    instances_per_view: str     # "single" (primary) or "multiple" (secondary)
    default_z_index: int
    properties: tuple[PropertyDef, ...]
    # A repeated property that changes one icon at a time, and the attribute that tells which:
    # <customBadgeIcon badge="favorite">. The model does not represent it; the preview does.
    icon_property: tuple[str, str] | None = None
    # What the editor writes in a new element, because without it the element shows nothing.
    new_values: tuple[tuple[str, object], ...] = ()


# ---------------------------------------------------------------------------
# Properties common to almost every visual element (pos/size/origin).
#
# `pos` and `size` have NO generic default in ES-DE: each element documents its own
# (or none). So they are `None` here, and each ElementDef replaces them with the
# real `PropertyDef` when THEMES.md documents a default for that element. `origin`
# is the only one that is `0 0` in every element that has it, so it is fixed here.
# ---------------------------------------------------------------------------
COMMON_TRANSFORM_PROPS = (
    PropertyDef("pos", PropType.NORMALIZED_PAIR, default=None),
    PropertyDef("size", PropType.NORMALIZED_PAIR, default=None),
    PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                min_value=0.0, max_value=1.0),
    PropertyDef("zIndex", PropType.FLOAT, default=None),  # the default depends on the element
)


def _transform_props(size_min: float, size_max: float) -> tuple[PropertyDef, ...]:
    """The common ones, with the `size` range of the element (0 on one axis = automatic)."""
    return tuple(
        replace(p, min_value=size_min, max_value=size_max) if p.name == "size" else p
        for p in COMMON_TRANSFORM_PROPS
    )


def _choice(name: str, default: str | None, *values: str) -> PropertyDef:
    return PropertyDef(name, PropType.STRING, default=default, valid_values=values)


def _fraction(name: str, default: float | None, low: float = 0.0, high: float = 1.0) -> PropertyDef:
    return PropertyDef(name, PropType.FLOAT, default=default, min_value=low, max_value=high)


# When the element appears: `menu` only with the menu open, `none` never.
SCOPE = _choice("scope", "shared", "shared", "view", "menu", "none")

# How an image becomes larger than its file: `nearest` repeats pixels, `linear` mixes them.
# No default value: it is `nearest`, or `linear` with a rotation that is not a multiple of 90.
INTERPOLATION = _choice("interpolation", None, "nearest", "linear")
IMAGE_INTERPOLATION = _choice("imageInterpolation", "linear", "nearest", "linear")

_MEDIA = tuple(Suggestion(value, text) for value, text in (
    ("cover", "front of the box"),
    ("backcover", "back of the box"),
    ("3dbox", "box in 3D"),
    ("marquee", "logo of the game"),
    ("screenshot", "the game"),
    ("titlescreen", "title of the game"),
    ("miximage", "a mix of images"),
    ("fanart", "art"),
    ("physicalmedia", "disc or cartridge"),
))
_ANY_IMAGE = Suggestion("image", "the first that exists", alone=True)
_NO_MEDIA = Suggestion("none", "no image", alone=True)
# The items of a carousel or grid: ES-DE reads two values at most.
ITEM_IMAGE_TYPE = PropertyDef("imageType", PropType.STRING, default="marquee",
                              suggestions=(*_MEDIA, _NO_MEDIA), max_suggestions=2)

# Groups that repeat with the same names, ranges and defaults in THEMES.md.
OPACITY = _fraction("opacity", 1.0)
VISIBLE = PropertyDef("visible", PropType.BOOLEAN, default=True)
FONT_PATH = PropertyDef("fontPath", PropType.PATH, default=None, asset="font")
LETTER_CASE = _choice("letterCase", "none", "none", "uppercase", "lowercase", "capitalize")
LINE_SPACING = _fraction("lineSpacing", 1.5, 0.5, 3.0)
SATURATION = _fraction("saturation", 1.0)
ROTATION_PROPS = (
    PropertyDef("rotation", PropType.FLOAT, default=0.0),
    PropertyDef("rotationOrigin", PropType.NORMALIZED_PAIR, default=(0.5, 0.5),
                min_value=0.0, max_value=1.0),
)
GRADIENT_PROPS = (
    PropertyDef("colorEnd", PropType.COLOR, default=None),      # without it, the same as `color`
    _choice("gradientType", "horizontal", "horizontal", "vertical"),
)
# What counts when the screen changes, or the user goes through the games.
STATIONARY = replace(_choice("stationary", "never", "never", "withinView", "betweenViews", "always"),
                     only_when="the transition is slide")
METADATA_ELEMENT = PropertyDef("metadataElement", PropType.BOOLEAN, default=False)
SCROLL_FADE_IN = PropertyDef("scrollFadeIn", PropType.BOOLEAN, default=False)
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
# Item without an image (carousel and grid): ES-DE writes the name in its place.
ITEM_TEXT_PROPS = (
    PropertyDef("text", PropType.STRING, default=None),         # without it, the name of the system
    _fraction("textRelativeScale", 1.0, 0.2, 1.0),
    PropertyDef("textColor", PropType.COLOR, default="000000FF"),
    PropertyDef("textBackgroundColor", PropType.COLOR, default="FFFFFF00"),
    FONT_PATH,
    LETTER_CASE,
    LINE_SPACING,
)


def _image_box_props(low: float, high: float) -> tuple[PropertyDef, ...]:
    """The other ways to give the size of an image."""
    return (
        PropertyDef("maxSize", PropType.NORMALIZED_PAIR, default=None, min_value=low, max_value=high),
        PropertyDef("cropSize", PropType.NORMALIZED_PAIR, default=None, min_value=low, max_value=high),
        PropertyDef("cropPos", PropType.NORMALIZED_PAIR, default=(0.5, 0.5), min_value=0.0, max_value=1.0),
    )



# ---------------------------------------------------------------------------
# carousel (primary): a subset with the properties most used for position (the
# complete schema of THEMES.md has about 40).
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
        ITEM_IMAGE_TYPE,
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
        IMAGE_INTERPOLATION,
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
# image (secondary)
# ---------------------------------------------------------------------------
IMAGE = ElementDef(
    tag="image",
    group="secondary",
    views=("system", "gamelist"),
    instances_per_view="multiple",
    default_z_index=30,
    properties=_transform_props(size_min=0.0, size_max=3.0) + (
        PropertyDef("path", PropType.PATH, default=None),
        INTERPOLATION,
        PropertyDef("mipmap", PropType.BOOLEAN, default=False),
        PropertyDef("tile", PropType.BOOLEAN, default=False),
        PropertyDef("color", PropType.COLOR, default="FFFFFFFF"),
        PropertyDef("cornerRadius", PropType.FLOAT, default=0.0, min_value=0.0, max_value=0.5),
        *_image_box_props(0.0, 3.0),
        PropertyDef("default", PropType.PATH, default=None),
        PropertyDef("imageType", PropType.STRING, default=None, suggestions=(*_MEDIA, _ANY_IMAGE)),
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
        SCROLL_FADE_IN,
        STATIONARY,
        PropertyDef("renderDuringTransitions", PropType.BOOLEAN, default=True, only_when="the transition is slide"),
        METADATA_ELEMENT,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# text (secondary)
# ---------------------------------------------------------------------------
TEXT = ElementDef(
    tag="text",
    group="secondary",
    views=("system", "gamelist"),
    instances_per_view="multiple",
    default_z_index=40,
    new_values=(("text", "New text"),),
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
        # The default is true when `metadata` is "description".
        PropertyDef("container", PropType.BOOLEAN, default=None),
        _choice("containerType", "vertical", "vertical", "horizontal"),
        *ROTATION_PROPS,
        OPACITY,
        STATIONARY,
        METADATA_ELEMENT,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# grid (primary): geometry and layout parameters of the grid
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
        # ES-DE has no `rows`/`columns`: it calculates them from the size of the items.
        PropertyDef("itemSize", PropType.NORMALIZED_PAIR, default=(0.15, 0.25),
                    min_value=0.05, max_value=1.0),
        PropertyDef("itemScale", PropType.FLOAT, default=1.05, min_value=0.5, max_value=2.0),
        # The default depends on itemSize and itemScale, so there is no fixed value.
        # -1 on one axis repeats the spacing of the other.
        PropertyDef("itemSpacing", PropType.NORMALIZED_PAIR, default=None,
                    min_value=-1.0, max_value=0.1),
        PropertyDef("staticImage", PropType.PATH, default=None),
        ITEM_IMAGE_TYPE,
        PropertyDef("defaultImage", PropType.PATH, default=None),
        PropertyDef("fractionalRows", PropType.BOOLEAN, default=False),
        PropertyDef("scaleInwards", PropType.BOOLEAN, default=False),
        _choice("imageFit", "contain", "contain", "fill", "cover"),
        IMAGE_INTERPOLATION,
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
# textlist (primary): geometry, typography and selection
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
        _fraction("selectorWidth", None),                       # without it, the width of the element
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
# video (secondary)
# ---------------------------------------------------------------------------
VIDEO = ElementDef(
    tag="video",
    group="secondary",
    views=("system", "gamelist"),
    instances_per_view="multiple",
    default_z_index=30,
    properties=_transform_props(size_min=0.0, size_max=2.0) + (
        PropertyDef("path", PropType.PATH, default=None, asset="video"),
        PropertyDef("defaultImage", PropType.PATH, default=None),
        INTERPOLATION,
        PropertyDef("audio", PropType.BOOLEAN, default=True),
        PropertyDef("imageCornerRadius", PropType.FLOAT, default=0.0, min_value=0.0, max_value=0.5),
        *_image_box_props(0.0, 2.0),
        PropertyDef("default", PropType.PATH, default=None, asset="video"),
        PropertyDef("imageType", PropType.STRING, default=None, suggestions=(*_MEDIA, _ANY_IMAGE, _NO_MEDIA)),
        SATURATION,
        *ROTATION_PROPS,
        OPACITY,
        _fraction("delay", 1.5, 0.0, 15.0),
        _choice("fadeInType", "black", "black", "transparent"),
        _fraction("fadeInTime", 1.0, 0.0, 8.0),
        PropertyDef("iterationCount", PropType.UNSIGNED_INTEGER, default=0,     # 0 = without end
                    min_value=0, max_value=10),
        _choice("onIterationsDone", "nothing", "nothing", "image"),
        PropertyDef("pillarboxes", PropType.BOOLEAN, default=True),
        PropertyDef("pillarboxThreshold", PropType.NORMALIZED_PAIR, default=(0.85, 0.9), min_value=0.2, max_value=1.0),
        PropertyDef("scanlines", PropType.BOOLEAN, default=False),
        _fraction("videoCornerRadius", 0.0, 0.0, 0.5),
        # The image that shows before the video. Without them, it has the size of the video.
        PropertyDef("imageSize", PropType.NORMALIZED_PAIR, default=None, min_value=0.0, max_value=2.0),
        PropertyDef("imageMaxSize", PropType.NORMALIZED_PAIR, default=None, min_value=0.01, max_value=2.0),
        PropertyDef("imageCropSize", PropType.NORMALIZED_PAIR, default=None, min_value=0.01, max_value=2.0),
        PropertyDef("imageCropPos", PropType.NORMALIZED_PAIR, default=(0.5, 0.5), min_value=0.0, max_value=1.0),
        PropertyDef("color", PropType.COLOR, default="FFFFFFFF"),
        *GRADIENT_PROPS,
        _fraction("brightness", 0.0, -2.0, 2.0),
        SCROLL_FADE_IN,
        STATIONARY,
        METADATA_ELEMENT,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# animation (secondary): a GIF or Lottie file. The code of ES-DE has a default `pos` and a
# default size of 0.2 0.2. The size is not in the schema, because a `size` would win over
# `maxSize` (render/elements.ts has it).
# ---------------------------------------------------------------------------
ANIMATION = ElementDef(
    tag="animation",
    group="secondary",
    views=("system", "gamelist"),
    instances_per_view="multiple",
    default_z_index=35,
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=(0.3, 0.3)),
        *(p for p in _transform_props(size_min=0.0, size_max=1.0) if p.name != "pos"),
        PropertyDef("path", PropType.PATH, default=None, asset="animation"),
        _fraction("speed", 1.0, 0.2, 3.0),
        _choice("direction", "normal", "normal", "reverse", "alternate", "alternateReverse"),
        PropertyDef("iterationCount", PropType.UNSIGNED_INTEGER, default=0,     # 0 = without end
                    min_value=0, max_value=10),
        INTERPOLATION,
        PropertyDef("scaleFactor", PropType.FLOAT, default=1.0, min_value=0.1, max_value=1.0,
                    only_when="the file is .json"),
        PropertyDef("maxSize", PropType.NORMALIZED_PAIR, default=None, min_value=0.01, max_value=1.0),
        PropertyDef("color", PropType.COLOR, default="FFFFFFFF"),
        PropertyDef("cornerRadius", PropType.FLOAT, default=0.0, min_value=0.0, max_value=0.5),
        *GRADIENT_PROPS,
        _fraction("brightness", 0.0, -2.0, 2.0),
        SATURATION,
        *ROTATION_PROPS,
        OPACITY,
        STATIONARY,
        METADATA_ELEMENT,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# badges (secondary)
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
        # -1 on one axis repeats the margin of the other
        PropertyDef("itemMargin", PropType.NORMALIZED_PAIR, default=(0.01, 0.01),
                    min_value=-1.0, max_value=0.2),
        _choice("horizontalAlignment", "left", "left", "center", "right"),
        PropertyDef("lines", PropType.UNSIGNED_INTEGER, default=3),
        PropertyDef("slots", PropType.STRING, default=None),
        INTERPOLATION,
        PropertyDef("badgeIconColor", PropType.COLOR, default="FFFFFFFF"),
        OPACITY,
        STATIONARY,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# rating (secondary)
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
        INTERPOLATION,
        PropertyDef("color", PropType.COLOR, default="FFFFFFFF"),
        *ROTATION_PROPS,
        OPACITY,
        STATIONARY,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# datetime (secondary)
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
        # The default is true when `metadata` is "lastplayed".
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
        STATIONARY,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# gamelistinfo (secondary): the counter "X/Y games, hidden, etc."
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
        STATIONARY,
        VISIBLE,
    ),
)

# ---------------------------------------------------------------------------
# helpsystem (special): the bar with the button help at the bottom.
#
# Values checked against the real THEMES.md. It has two defaults for some
# properties, for horizontal and vertical screens; the horizontal one is used,
# because REFERENCE_RESOLUTION is 1920x1080.
# It has no `size`/`zIndex`: ES-DE always draws it on top of all but the menu.
# `customButtonIcon` (one icon for each button, a repeated element with the
# attribute `button`) does not fit in the flat property model used here.
# ---------------------------------------------------------------------------
HELPSYSTEM = ElementDef(
    tag="helpsystem",
    group="secondary",
    views=("system", "gamelist"),
    instances_per_view="multiple",
    default_z_index=900,  # no zIndex property of its own; high only as a reference (drawn on top)
    icon_property=("customButtonIcon", "button"),
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=(0.012, 0.9515)),
        PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=0.0, max_value=1.0),
        # The `*Dimmed` ones count when a menu is open; without them, ES-DE uses the normal one.
        PropertyDef("posDimmed", PropType.NORMALIZED_PAIR, default=None),
        PropertyDef("originDimmed", PropType.NORMALIZED_PAIR, default=None,
                    min_value=0.0, max_value=1.0),
        PropertyDef("fontPath", PropType.PATH, default=None, asset="font"),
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
# clock (special): clock/date. No `zIndex` of its own (always drawn on top, like
# helpsystem/systemstatus). `size` has no fixed default in ES-DE: "0 0" means
# "adjust to the text" (it is not "no value", and this editor does not simulate it),
# so it is `None` here, like the elements without a default.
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
        PropertyDef("fontPath", PropType.PATH, default=None, asset="font"),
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
# systemstatus (special): bluetooth/wi-fi/battery indicators. No `size` of its own
# (the icons give the width, and `height`, similar to `fontSize`, gives the height)
# and no `zIndex` (for the same reason as helpsystem/clock).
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
        GRID, TEXTLIST, VIDEO, ANIMATION, BADGES, RATING, DATETIME, GAMELISTINFO,
        HELPSYSTEM, CLOCK, SYSTEMSTATUS,
    )
}

# Reference resolution to convert normalized <-> pixel in the preview: Full HD,
# because 16:9 is the aspect ratio of most themes.
REFERENCE_RESOLUTION = (1920, 1080)
