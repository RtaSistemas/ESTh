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

All the properties of these elements in ThemeData.cpp are here, with four exceptions that do not
fit in the model: `gameselector` and `gameselectorEntry` (they need the element `gameselector`)
and the icons with an attribute (see `icon_property`; `customControllerIcon` is one more).
`NOT_IN_PREVIEW` has the ones that the preview does not draw. The texts for the panel are in
property_help.py.
"""

import re
from dataclasses import dataclass, replace
from enum import Enum

from .property_help import HELP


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
    only_when: str | None = None  # it has an effect only in this condition; from property_help.py
    # The same condition for the panel: each property and its values (none: any value). None when
    # it needs more than the values of the element, such as the view.
    needs: tuple[tuple[str, tuple[object, ...]], ...] | None = None
    suggestions: tuple[Suggestion, ...] = ()    # known values of a STRING that also takes a list of them
    max_suggestions: int | None = None          # ES-DE ignores the values after these
    asset: str = "image"        # for a PATH, what it takes: "image", "font", "video", "animation" or "folder"
    # What the number is a part of: "screen" (a pair: width and height), "width", "height" or
    # "shorter" (the shorter side of the screen). None when it is not a part of the screen.
    unit: str | None = None
    help: str = ""              # what it does, from property_help.py
    in_preview: bool = True     # the preview draws it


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
    # What people change most in this element. The panel shows them first, with those that have a value.
    common: tuple[str, ...] = ()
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
_SYSTEM_DATA = tuple(Suggestion(value, text) for value, text in (
    ("name", "short name of the system"),
    ("fullname", "full name of the system"),
    ("gamecount", "number of games, and of favorites"),
    ("gamecountGames", "number of games"),
    ("gamecountGamesNoText", "number of games, without a word"),
    ("gamecountFavorites", "number of favorites"),
    ("gamecountFavoritesNoText", "number of favorites, without a word"),
))
_GAME_DATA = tuple(Suggestion(value, text) for value, text in (
    ("name", "name of the game"),
    ("description", "a long text, in a box that moves"),
    ("rating", "a number, such as 4.5"),
    ("developer", "who made the game"),
    ("publisher", "who sold the game"),
    ("genre", "type of game"),
    ("players", "number of players"),
    ("favorite", "yes or no"),
    ("completed", "yes or no"),
    ("kidgame", "yes or no"),
    ("broken", "yes or no"),
    ("manual", "yes or no: there is a manual"),
    ("playcount", "how many times the user played it"),
    ("playtime", "how long the user played it"),
    ("controller", "the controller of the game"),
    ("altemulator", "the emulator, if it is not the usual one"),
    ("emulator", "the emulator"),
    ("physicalName", "name of the file, without its extension"),
    ("physicalNameExtension", "name of the file"),
    ("systemName", "short name of the system"),
    ("systemFullname", "full name of the system"),
    ("sourceSystemName", "in a collection, the system of the game"),
    ("sourceSystemFullname", "in a collection, the full name of the system"),
    ("customCollectionNameGrouped", "the selected collection"),
    ("customCollectionNameGames", "the open collection"),
))
_DATES = (
    Suggestion("releasedate", "when the game was released"),
    Suggestion("lastplayed", "when the user last played it"),
)
_BADGES = (*(Suggestion(value, text) for value, text in (
    ("collection", "the game is in the collection that the user edits"),
    ("folder", "it is a folder"),
    ("favorite", "the game is a favorite"),
    ("completed", "the user completed the game"),
    ("kidgame", "a game for children"),
    ("broken", "the game does not work"),
    ("controller", "the controller of the game"),
    ("altemulator", "it uses a different emulator"),
    ("manual", "there is a manual"),
)), Suggestion("all", "all of them", alone=True))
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
STATIONARY = _choice("stationary", "never", "never", "withinView", "betweenViews", "always")
METADATA_ELEMENT = PropertyDef("metadataElement", PropType.BOOLEAN, default=False)
SCROLL_FADE_IN = PropertyDef("scrollFadeIn", PropType.BOOLEAN, default=False)
BACKGROUND_PROPS = (
    PropertyDef("backgroundColor", PropType.COLOR, default="00000000"),
    PropertyDef("backgroundMargins", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                min_value=0.0, max_value=0.5),
    _fraction("backgroundCornerRadius", 0.0, 0.0, 0.5),
)
def _gradient(prefix: str) -> tuple[PropertyDef, ...]:
    """The second color of `<prefix>Color`. Without it, the color is the same in all the area."""
    return (
        PropertyDef(f"{prefix}ColorEnd", PropType.COLOR, default=None),
        _choice(f"{prefix}GradientType", "horizontal", "horizontal", "vertical"),
    )


# The background of the elements that ES-DE puts on top: it can be larger than the element.
PADDED_BACKGROUND_PROPS = (
    PropertyDef("backgroundColor", PropType.COLOR, default="00000000"),
    *_gradient("background"),
    PropertyDef("backgroundHorizontalPadding", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                min_value=0.0, max_value=1.0),
    PropertyDef("backgroundVerticalPadding", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                min_value=0.0, max_value=1.0),
    _fraction("backgroundCornerRadius", 0.0, 0.0, 0.5),
)
UNFOCUSED_PROPS = (
    _fraction("unfocusedItemSaturation", None),     # without it, the same as `imageSaturation`
    _fraction("unfocusedItemDimming", 1.0),
)
# Item without an image (carousel and grid): ES-DE writes the name in its place.
ITEM_TEXT_PROPS = (
    PropertyDef("text", PropType.STRING, default=None),         # without it, the name of the system
    _fraction("textRelativeScale", 1.0, 0.2, 1.0),
    PropertyDef("textColor", PropType.COLOR, default="000000FF"),
    PropertyDef("textSelectedColor", PropType.COLOR, default=None),
    PropertyDef("textBackgroundColor", PropType.COLOR, default="FFFFFF00"),
    PropertyDef("textSelectedBackgroundColor", PropType.COLOR, default=None),
    _fraction("textBackgroundCornerRadius", 0.0, 0.0, 0.5),
    FONT_PATH,
    LETTER_CASE,
    LINE_SPACING,
)
ITEM_IMAGE_PROPS = (
    PropertyDef("defaultFolderImage", PropType.PATH, default=None),
    PropertyDef("imageCropPos", PropType.NORMALIZED_PAIR, default=(0.5, 0.5), min_value=0.0, max_value=1.0),
    PropertyDef("imageColor", PropType.COLOR, default="FFFFFFFF"),
    *_gradient("image"),
    PropertyDef("imageSelectedColor", PropType.COLOR, default=None),
    *_gradient("imageSelected"),
    _fraction("imageBrightness", 0.0, -2.0, 2.0),
    _fraction("imageSaturation", 1.0),
)
SUFFIX_PROPS = (
    PropertyDef("systemNameSuffix", PropType.BOOLEAN, default=True),
    _choice("letterCaseSystemNameSuffix", "uppercase", "uppercase", "lowercase", "capitalize"),
)
# The names in a carousel, a grid or a list.
LIST_NAME_PROPS = (
    PropertyDef("textHorizontalScrolling", PropType.BOOLEAN, default=False),
    _fraction("textHorizontalScrollSpeed", 1.0, 0.1, 10.0),
    _fraction("textHorizontalScrollDelay", 3.0, 0.0, 10.0),
    _fraction("textHorizontalScrollGap", 1.5, 0.1, 5.0),
    _choice("letterCaseAutoCollections", None, "none", "uppercase", "lowercase", "capitalize"),
    _choice("letterCaseCustomCollections", None, "none", "uppercase", "lowercase", "capitalize"),
    *SUFFIX_PROPS,
    PropertyDef("fadeAbovePrimary", PropType.BOOLEAN, default=False),
)
ITEM_TRANSITIONS = _choice("itemTransitions", "animate", "animate", "instant")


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
    common=(
        "pos", "size", "zIndex", "type", "itemSize", "itemScale", "maxItemCount", "staticImage",
        "imageType", "color", "text", "textColor", "fontPath", "fontSize",
    ),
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
        PropertyDef("maxItemCount", PropType.FLOAT, default=3.0, min_value=0.5, max_value=30.0),
        PropertyDef("horizontalOffset", PropType.FLOAT, default=0.0, min_value=-1.0, max_value=1.0),
        PropertyDef("verticalOffset", PropType.FLOAT, default=0.0, min_value=-1.0, max_value=1.0),
        PropertyDef("staticImage", PropType.PATH, default=None),
        ITEM_IMAGE_TYPE,
        PropertyDef("defaultImage", PropType.PATH, default=None),
        PropertyDef("itemsBeforeCenter", PropType.UNSIGNED_INTEGER, default=8, min_value=0, max_value=20),
        PropertyDef("itemsAfterCenter", PropType.UNSIGNED_INTEGER, default=8, min_value=0, max_value=20),
        PropertyDef("itemRotation", PropType.FLOAT, default=7.5),
        PropertyDef("itemRotationOrigin", PropType.NORMALIZED_PAIR, default=(-3.0, 0.5)),
        PropertyDef("itemAxisHorizontal", PropType.BOOLEAN, default=False),
        PropertyDef("itemAxisRotation", PropType.FLOAT, default=0.0),
        _choice("itemStacking", "centered", "centered", "ascending", "ascendingRaised", "descending", "descendingRaised"),
        PropertyDef("itemLinearScale", PropType.NORMALIZED_PAIR, default=(0.0, 0.0), min_value=-0.5, max_value=1.0),
        PropertyDef("itemLinearSpacing", PropType.NORMALIZED_PAIR, default=(0.0, 0.0), min_value=-0.5, max_value=1.0),
        _fraction("itemDiagonalOffset", 0.0, -0.5, 0.5),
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
        *ITEM_IMAGE_PROPS,
        _fraction("unfocusedItemOpacity", 0.5, 0.1, 1.0),
        *UNFOCUSED_PROPS,
        PropertyDef("color", PropType.COLOR, default="FFFFFFD8"),
        *GRADIENT_PROPS,
        PropertyDef("fontSize", PropType.FLOAT, default=0.085, min_value=0.001, max_value=1.5),
        *ITEM_TEXT_PROPS,
        *LIST_NAME_PROPS,
        ITEM_TRANSITIONS,
        PropertyDef("fastScrolling", PropType.BOOLEAN, default=False),
        PropertyDef("reflections", PropType.BOOLEAN, default=False),
        _fraction("reflectionsOpacity", 0.5, 0.1, 1.0),
        _fraction("reflectionsFalloff", 1.0, 0.0, 10.0),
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
    common=(
        "pos", "size", "maxSize", "origin", "zIndex", "path", "imageType", "color", "opacity",
    ),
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
        PropertyDef("gameOverridePath", PropType.PATH, default=None, asset="folder"),
        _fraction("scaleFactor", 1.0, 0.1, 1.0),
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
        PropertyDef("renderDuringTransitions", PropType.BOOLEAN, default=True),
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
    common=(
        "pos", "size", "origin", "zIndex", "text", "systemdata", "metadata", "fontPath",
        "fontSize", "color", "horizontalAlignment",
    ),
    properties=COMMON_TRANSFORM_PROPS + (
        PropertyDef("text", PropType.STRING, default=""),
        PropertyDef("systemdata", PropType.STRING, default=None, suggestions=_SYSTEM_DATA, max_suggestions=1),
        PropertyDef("metadata", PropType.STRING, default=None, suggestions=_GAME_DATA, max_suggestions=1),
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
        PropertyDef("containerVerticalSnap", PropType.BOOLEAN, default=True),
        _fraction("containerScrollSpeed", 1.0, 0.1, 10.0),
        # The default is 4.5 for a vertical container, and 1.5 for a horizontal one.
        _fraction("containerStartDelay", None, 0.0, 10.0),
        _fraction("containerResetDelay", 7.0, 0.0, 20.0),
        _fraction("containerScrollGap", 1.5, 0.1, 5.0),
        *SUFFIX_PROPS,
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
    common=(
        "pos", "size", "zIndex", "itemSize", "itemScale", "itemSpacing", "staticImage",
        "imageType", "selectorColor", "backgroundColor", "textColor", "fontPath", "fontSize",
    ),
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
        *_gradient("background"),
        _fraction("backgroundRelativeScale", 1.0, 0.2, 1.0),
        _fraction("backgroundCornerRadius", 0.0, 0.0, 0.5),
        PropertyDef("selectorImage", PropType.PATH, default=None),
        PropertyDef("selectorColor", PropType.COLOR, default=None),
        *_gradient("selector"),
        _fraction("selectorRelativeScale", 1.0, 0.2, 1.0),
        _fraction("selectorCornerRadius", 0.0, 0.0, 0.5),
        _choice("selectorLayer", "top", "bottom", "middle", "top"),
        _fraction("unfocusedItemOpacity", 1.0, 0.1, 1.0),
        *ITEM_IMAGE_PROPS,
        *UNFOCUSED_PROPS,
        PropertyDef("fontSize", PropType.FLOAT, default=0.045, min_value=0.001, max_value=1.5),
        *ITEM_TEXT_PROPS,
        *LIST_NAME_PROPS,
        ITEM_TRANSITIONS,
        _choice("rowTransitions", "animate", "animate", "instant"),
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
    common=(
        "pos", "size", "zIndex", "fontPath", "fontSize", "lineSpacing", "horizontalAlignment",
        "primaryColor", "selectedColor", "selectorColor",
    ),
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
        *_gradient("selector"),
        _fraction("selectorWidth", None),                       # without it, the width of the element
        _fraction("selectorHorizontalOffset", 0.0, -1.0, 1.0),
        _fraction("selectorVerticalOffset", 0.0, -1.0, 1.0),
        PropertyDef("selectorImagePath", PropType.PATH, default=None),
        PropertyDef("selectorImageTile", PropType.BOOLEAN, default=False),
        PropertyDef("secondaryColor", PropType.COLOR, default="00FF00FF"),
        PropertyDef("selectedColor", PropType.COLOR, default=None),
        PropertyDef("selectedSecondaryColor", PropType.COLOR, default=None),
        PropertyDef("selectedBackgroundColor", PropType.COLOR, default="00000000"),
        PropertyDef("selectedSecondaryBackgroundColor", PropType.COLOR, default=None),
        PropertyDef("selectedBackgroundMargins", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=0.0, max_value=0.5),
        _fraction("selectedBackgroundCornerRadius", 0.0, 0.0, 0.5),
        FONT_PATH,
        PropertyDef("horizontalMargin", PropType.FLOAT, default=0.0),
        LETTER_CASE,
        LINE_SPACING,
        _choice("indicators", "symbols", "none", "ascii", "symbols"),
        _choice("collectionIndicators", "symbols", "ascii", "symbols"),
        *LIST_NAME_PROPS,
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
    common=(
        "pos", "size", "maxSize", "origin", "zIndex", "imageType", "delay", "audio",
    ),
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
    common=("pos", "size", "origin", "zIndex", "path", "speed"),
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=(0.3, 0.3)),
        *(p for p in _transform_props(size_min=0.0, size_max=1.0) if p.name != "pos"),
        PropertyDef("path", PropType.PATH, default=None, asset="animation"),
        _fraction("speed", 1.0, 0.2, 3.0),
        _choice("direction", "normal", "normal", "reverse", "alternate", "alternateReverse"),
        PropertyDef("iterationCount", PropType.UNSIGNED_INTEGER, default=0,     # 0 = without end
                    min_value=0, max_value=10),
        INTERPOLATION,
        PropertyDef("scaleFactor", PropType.FLOAT, default=1.0, min_value=0.1, max_value=1.0),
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
    common=(
        "pos", "size", "origin", "zIndex", "slots", "lines", "itemsPerLine", "itemMargin",
        "horizontalAlignment",
    ),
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
        PropertyDef("slots", PropType.STRING, default=None, suggestions=_BADGES),
        INTERPOLATION,
        PropertyDef("badgeIconColor", PropType.COLOR, default="FFFFFFFF"),
        *_gradient("badgeIcon"),
        PropertyDef("controllerPos", PropType.NORMALIZED_PAIR, default=(0.5, 0.5), min_value=-1.0, max_value=2.0),
        _fraction("controllerSize", 0.5, 0.1, 2.0),
        PropertyDef("controllerIconColor", PropType.COLOR, default="FFFFFFFF"),
        *_gradient("controllerIcon"),
        PropertyDef("folderLinkPos", PropType.NORMALIZED_PAIR, default=(0.5, 0.5), min_value=-1.0, max_value=2.0),
        _fraction("folderLinkSize", 0.5, 0.1, 1.0),
        PropertyDef("folderLinkIconColor", PropType.COLOR, default="FFFFFFFF"),
        *_gradient("folderLinkIcon"),
        PropertyDef("customFolderLinkIcon", PropType.PATH, default=None),
        *ROTATION_PROPS,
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
    common=(
        "pos", "size", "origin", "zIndex", "filledPath", "unfilledPath", "color",
    ),
    properties=(
        PropertyDef("pos", PropType.NORMALIZED_PAIR, default=None),
        PropertyDef("size", PropType.NORMALIZED_PAIR, default=(0.0, 0.06)),
        PropertyDef("origin", PropType.NORMALIZED_PAIR, default=(0.0, 0.0),
                    min_value=0.0, max_value=1.0),
        PropertyDef("zIndex", PropType.FLOAT, default=None),
        PropertyDef("filledPath", PropType.PATH, default=None),
        PropertyDef("unfilledPath", PropType.PATH, default=None),
        PropertyDef("overlay", PropType.BOOLEAN, default=True),
        PropertyDef("hideIfZero", PropType.BOOLEAN, default=False),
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
    common=(
        "pos", "size", "origin", "zIndex", "metadata", "format", "fontPath", "fontSize",
        "color", "horizontalAlignment",
    ),
    properties=COMMON_TRANSFORM_PROPS + (
        PropertyDef("fontSize", PropType.FLOAT, default=0.045, min_value=0.001, max_value=1.5),
        PropertyDef("color", PropType.COLOR, default="000000FF"),
        PropertyDef("metadata", PropType.STRING, default=None, suggestions=_DATES, max_suggestions=1),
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
    common=(
        "pos", "size", "origin", "zIndex", "fontPath", "fontSize", "color",
        "horizontalAlignment",
    ),
    properties=COMMON_TRANSFORM_PROPS + (
        PropertyDef("fontSize", PropType.FLOAT, default=0.045, min_value=0.001, max_value=1.5),
        PropertyDef("color", PropType.COLOR, default="000000FF"),
        PropertyDef("horizontalAlignment", PropType.STRING, default="left",
                    valid_values=("left", "center", "right")),
        _choice("verticalAlignment", "center", "top", "center", "bottom"),
        FONT_PATH,
        PropertyDef("backgroundColor", PropType.COLOR, default="00000000"),
        *ROTATION_PROPS,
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
    common=(
        "pos", "origin", "scope", "fontPath", "fontSize", "textColor", "iconColor",
        "entrySpacing", "backgroundColor",
    ),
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
        *PADDED_BACKGROUND_PROPS,
        PropertyDef("fontSizeDimmed", PropType.FLOAT, default=None, min_value=0.001, max_value=1.5),
        _fraction("entryRelativeScale", 1.0, 0.2, 3.0),
        _fraction("entrySpacingDimmed", None, 0.0, 0.04),
        _fraction("iconTextSpacingDimmed", None, 0.0, 0.04),
        *ROTATION_PROPS,
        _fraction("opacity", 1.0, 0.2, 1.0),
        _fraction("opacityDimmed", None, 0.2, 1.0),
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
    common=(
        "pos", "origin", "scope", "fontPath", "fontSize", "color", "format", "backgroundColor",
    ),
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
        *PADDED_BACKGROUND_PROPS,
        *ROTATION_PROPS,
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
    common=("pos", "origin", "scope", "height", "color", "entrySpacing", "backgroundColor"),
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
        *PADDED_BACKGROUND_PROPS,
        *ROTATION_PROPS,
        OPACITY,
    ),
)

# What a number is a part of, checked in the code of ES-DE 3.5.0. A name that is not here is a
# factor, an angle, a time, or a part of something else (of the item, or of the element itself).
_UNITS = {
    "screen": ("pos", "posDimmed", "size", "maxSize", "cropSize", "tileSize", "itemSize", "itemSpacing",
               "imageSize", "imageMaxSize", "imageCropSize"),
    "width": ("cornerRadius", "imageCornerRadius", "videoCornerRadius", "backgroundCornerRadius",
              "selectorCornerRadius", "selectedBackgroundCornerRadius", "textBackgroundCornerRadius",
              "backgroundMargins", "selectedBackgroundMargins", "backgroundHorizontalPadding",
              "selectorWidth", "entrySpacing", "entrySpacingDimmed", "iconTextSpacing", "iconTextSpacingDimmed"),
    "height": ("backgroundVerticalPadding", "selectorHeight"),
    "shorter": ("fontSize", "fontSizeDimmed", "height"),
}
_UNIT_OF = {name: unit for unit, names in _UNITS.items() for name in names}

# What the preview does not draw. A test compares this list with the code of the preview.
_NOT_DRAWN = frozenset("""
    audio containerResetDelay containerScrollGap containerScrollSpeed containerStartDelay
    containerVerticalSnap controllerIconColor controllerIconColorEnd controllerIconGradientType
    controllerPos controllerSize customFolderLinkIcon defaultFolderImage delay entryRelativeScale
    entrySpacingDimmed fadeAbovePrimary fadeInTime fadeInType fastScrolling folderLinkIconColor
    folderLinkIconColorEnd folderLinkIconGradientType folderLinkPos folderLinkSize fontSizeDimmed
    gameOverridePath hideIfZero iconColorDimmed iconTextSpacingDimmed imageCropSize imageMaxSize
    imageSize itemTransitions letterCaseAutoCollections letterCaseCustomCollections letterCaseSystemNameSuffix metadataElement mipmap onIterationsDone
    opacityDimmed originDimmed overlay pillarboxThreshold pillarboxes posDimmed
    renderDuringTransitions rowTransitions scanlines scrollFadeIn secondaryColor selectedSecondaryBackgroundColor selectedSecondaryColor stationary
    systemNameSuffix textColorDimmed textHorizontalScrollDelay textHorizontalScrollGap
    textHorizontalScrollSpeed textHorizontalScrolling videoCornerRadius
    indicators collectionIndicators
""".split())
NOT_IN_PREVIEW = _NOT_DRAWN | {"video.imageCropPos", "image.scaleFactor", "video.iterationCount"}


def _needs(only_when: str | None) -> tuple[tuple[str, tuple[object, ...]], ...] | None:
    """`type is horizontal or vertical` -> (("type", ("horizontal", "vertical")),)."""
    needs = []
    for part in only_when.split(" and ") if only_when else ():
        if match := re.fullmatch(r"(\w+) is (\w+(?: or \w+)*)", part):
            values = match[2].split(" or ")
            needs.append((match[1], (True,) if values == ["on"] else tuple(values)))
        elif match := re.fullmatch(r"(\w+) has a value", part):
            needs.append((match[1], ()))
        else:
            return None
    return tuple(needs) or None


def _complete(element: ElementDef) -> ElementDef:
    """The definitions with what other tables say: the text, the condition, the unit, the preview."""
    def complete(prop: PropertyDef) -> PropertyDef:
        own = f"{element.tag}.{prop.name}"
        text = HELP.get(own) or HELP[prop.name]
        text, only_when = (text, None) if isinstance(text, str) else text
        return replace(prop, help=text, only_when=only_when, needs=_needs(only_when), unit=_UNIT_OF.get(prop.name),
                       in_preview=own not in NOT_IN_PREVIEW and prop.name not in NOT_IN_PREVIEW)
    return replace(element, properties=tuple(complete(prop) for prop in element.properties))


ELEMENTS: dict[str, ElementDef] = {
    e.tag: _complete(e) for e in (
        CAROUSEL, IMAGE, TEXT,
        GRID, TEXTLIST, VIDEO, ANIMATION, BADGES, RATING, DATETIME, GAMELISTINFO,
        HELPSYSTEM, CLOCK, SYSTEMSTATUS,
    )
}

# Reference resolution to convert normalized <-> pixel in the preview: Full HD,
# because 16:9 is the aspect ratio of most themes.
REFERENCE_RESOLUTION = (1920, 1080)
