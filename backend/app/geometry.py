"""
Geometry of the normalized (0..1) positions of ES-DE.

One reference anchors all scale calculations: the REFERENCE_RESOLUTION of the
schema. Each pos/size/origin of the theme is converted to that base before it
goes to the canvas, and converted back to normalized before it returns to the
XML.

Thus the editor never accumulates a visible rounding error when you alternate
between "edit on the canvas" and "edit the number".
"""

from dataclasses import dataclass

from .schema.es_de_elements import REFERENCE_RESOLUTION


@dataclass(frozen=True)
class PixelPoint:
    x: float
    y: float


@dataclass(frozen=True)
class PixelBox:
    """Rectangle in pixels with `origin` already applied, ready to draw on the canvas."""
    x: float
    y: float
    width: float
    height: float


def normalized_to_pixels(
    value: tuple[float, float],
    reference: tuple[int, int] = REFERENCE_RESOLUTION,
) -> PixelPoint:
    """Converts a NORMALIZED_PAIR (pos or size) to pixels at the reference resolution."""
    ref_w, ref_h = reference
    x, y = value
    return PixelPoint(x=x * ref_w, y=y * ref_h)


def pixels_to_normalized(
    point: PixelPoint,
    reference: tuple[int, int] = REFERENCE_RESOLUTION,
) -> tuple[float, float]:
    """Inverse of normalized_to_pixels, used when an element is dragged on the canvas."""
    ref_w, ref_h = reference
    return (point.x / ref_w, point.y / ref_h)


def resolve_element_box(
    pos: tuple[float, float],
    size: tuple[float, float],
    origin: tuple[float, float] = (0.0, 0.0),
    reference: tuple[int, int] = REFERENCE_RESOLUTION,
) -> PixelBox:
    """
    Resolves pos + size + origin to a rectangle in pixels, ready to draw.

    `origin` tells which point of the element goes on `pos`. Example: origin
    (0.5, 0.5) with pos (0.5, 0.5) centers the element on the screen, the same
    behavior that THEMES.md documents.
    """
    pos_px = normalized_to_pixels(pos, reference)
    size_px = normalized_to_pixels(size, reference)

    top_left_x = pos_px.x - (origin[0] * size_px.x)
    top_left_y = pos_px.y - (origin[1] * size_px.y)

    return PixelBox(x=top_left_x, y=top_left_y, width=size_px.x, height=size_px.y)


def box_top_left_to_pos(
    box_top_left: PixelPoint,
    size: tuple[float, float],
    origin: tuple[float, float] = (0.0, 0.0),
    reference: tuple[int, int] = REFERENCE_RESOLUTION,
) -> tuple[float, float]:
    """
    Inverse of resolve_element_box, used when the user drags an element on the
    canvas and the normalized `pos` goes back to the model/XML.
    """
    size_px = normalized_to_pixels(size, reference)
    pos_px_x = box_top_left.x + (origin[0] * size_px.x)
    pos_px_y = box_top_left.y + (origin[1] * size_px.y)
    return pixels_to_normalized(PixelPoint(pos_px_x, pos_px_y), reference)
