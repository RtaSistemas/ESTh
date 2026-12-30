"""
The files of a new theme: small, with one place for each element and each color,
and without art of other people.

Only the text is here; theme_folder.py writes it. The system names are text
until the user puts a logo in `images/logos/`: ES-DE does the same when an image
that depends on a variable does not exist.
"""

import base64
from xml.sax.saxutils import escape

# Layout -> the element that lists the games.
LAYOUTS = {"list": "textlist", "carousel": "carousel", "grid": "grid"}

# One white pixel: an `image` with a color is a rectangle of that color.
_WHITE = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC"
)

_COLORS = """<!-- The colors of the theme. theme.xml uses them by name: ${accentColor}. -->
<theme>
    <colorScheme name="dark">
        <variables>
            <backgroundColor>14161C</backgroundColor>
            <panelColor>20242E</panelColor>
            <textColor>F2F4F8</textColor>
            <mutedColor>9AA3B2</mutedColor>
            <accentColor>3D7DFF</accentColor>
        </variables>
    </colorScheme>
</theme>
"""

_LOGOS = """Put the logos of the systems here, one PNG image for each system.
The name of the file is the name of the system in ES-DE, for example:

    snes.png
    megadrive.png
    psx.png

A system without a logo shows its name as text.
"""

Element = tuple[str, str, dict[str, str]]


def theme_files(name: str, layout: str) -> dict[str, bytes]:
    """Path in the theme -> content; theme.xml is the last one, because it uses the others."""
    texts = {
        "capabilities.xml": f"""<!-- The name of the theme, and the options in the menu of ES-DE. -->
<themeCapabilities>
    <themeName>{escape(name)}</themeName>
    <colorScheme name="dark">
        <label>Dark</label>
    </colorScheme>
</themeCapabilities>
""",
        "colors.xml": _COLORS,
        "images/logos/put-logos-here.txt": _LOGOS,
        "theme.xml": f"""<theme>
    <include>./colors.xml</include>

    <!-- The screen of the systems. -->
    <view name="system">
{_xml(_SYSTEM)}
    </view>

    <!-- The screen of the games of a system. -->
    <view name="gamelist">
{_xml(_GAMELIST[layout])}
    </view>
</theme>
""",
    }
    return {"images/white.png": _WHITE, **{path: text.encode() for path, text in texts.items()}}


def _xml(elements: list[Element]) -> str:
    return "\n".join(
        "\n".join([f'        <{kind} name="{name}">',
                   *(f"            <{key}>{value}</{key}>" for key, value in properties.items()),
                   f"        </{kind}>"])
        for kind, name, properties in elements
    )


def _text(name: str, pos: str, size: str, font: str, color: str, **more: str) -> Element:
    return "text", name, {"pos": pos, "size": size, "fontSize": font, "color": f"${{{color}}}", **more}


_BACKGROUND: Element = ("image", "background", {
    "pos": "0 0", "size": "1 1", "path": "./images/white.png", "color": "${backgroundColor}", "zIndex": "0",
})
_HELP: Element = ("helpsystem", "help", {
    "pos": "0.04 0.94", "fontSize": "0.028", "textColor": "${mutedColor}", "iconColor": "${mutedColor}",
})
_CLOCK: Element = ("clock", "clock", {
    "pos": "0.96 0.039", "origin": "1 0", "fontSize": "0.035", "color": "${mutedColor}",
})

_SYSTEM: list[Element] = [
    _BACKGROUND,
    ("carousel", "system-list", {
        "pos": "0 0.33", "size": "1 0.28", "itemSize": "0.25 0.16", "maxItemCount": "3",
        "staticImage": "./images/logos/${system.theme}.png", "color": "${panelColor}",
        "textColor": "${textColor}", "fontSize": "0.05",
    }),
    _text("game-count", "0 0.66", "1 0.05", "0.035", "mutedColor", systemdata="gamecount",
          horizontalAlignment="center"),
    _CLOCK,
    _HELP,
]


def _details(x: float, y: float, width: float, lines: float) -> list[Element]:
    """Name, rating, data and description of the game, in one column."""
    half = width / 2
    def pair(first: float, second: float) -> str:
        return f"{first:.4g} {second:.4g}"
    return [
        _text("game-name", pair(x, y), pair(width, 0.05), "0.042", "textColor", metadata="name"),
        ("rating", "game-rating", {"pos": pair(x, y + 0.065), "size": "0 0.032", "color": "${accentColor}"}),
        ("datetime", "game-date", {
            "pos": pair(x + half, y + 0.065), "size": pair(half, 0.032), "fontSize": "0.026",
            "color": "${mutedColor}", "metadata": "releasedate",
        }),
        _text("game-developer", pair(x, y + 0.11), pair(half, 0.032), "0.026", "mutedColor", metadata="developer"),
        _text("game-genre", pair(x + half, y + 0.11), pair(half, 0.032), "0.026", "mutedColor", metadata="genre"),
        _text("game-description", pair(x, y + 0.165), pair(width, lines), "0.026", "textColor",
              metadata="description", container="true", verticalAlignment="top"),
    ]


_TITLE = _text("system-name", "0.04 0.035", "0.7 0.06", "0.045", "textColor", text="${system.fullName}")

_GAMELIST: dict[str, list[Element]] = {
    "list": [
        _BACKGROUND, _TITLE, _CLOCK,
        ("textlist", "game-list", {
            "pos": "0.04 0.13", "size": "0.44 0.77", "fontSize": "0.035", "horizontalMargin": "0.012",
            "primaryColor": "${textColor}", "secondaryColor": "${accentColor}", "selectorColor": "${accentColor}",
            "selectedColor": "${textColor}",
        }),
        ("image", "game-image", {
            "pos": "0.74 0.31", "origin": "0.5 0.5", "maxSize": "0.44 0.36", "imageType": "miximage, screenshot, cover",
        }),
        *_details(0.52, 0.53, 0.44, 0.2),
        _HELP,
    ],
    "carousel": [
        _BACKGROUND, _TITLE, _CLOCK,
        ("carousel", "game-list", {
            "pos": "0 0.13", "size": "1 0.45", "itemSize": "0.16 0.33", "maxItemCount": "5", "imageType": "cover",
            "color": "${panelColor}", "textColor": "${textColor}", "fontSize": "0.035",
        }),
        *_details(0.2, 0.62, 0.6, 0.12),
        _HELP,
    ],
    "grid": [
        _BACKGROUND, _TITLE, _CLOCK,
        ("grid", "game-list", {
            "pos": "0.04 0.13", "size": "0.56 0.77", "itemSize": "0.125 0.32", "itemSpacing": "0.015 0.03",
            "imageType": "cover", "imageRelativeScale": "0.94", "backgroundColor": "${panelColor}",
            "selectorColor": "${accentColor}", "selectorLayer": "middle",
            "textColor": "${textColor}", "fontSize": "0.03",
        }),
        *_details(0.64, 0.13, 0.32, 0.56),
        _HELP,
    ],
}
