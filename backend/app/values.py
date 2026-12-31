"""
Property values: read from the XML, check and write to the XML.

The rules (range, valid values) come from the schema. An invalid value is
handled as in THEMES.md: a number outside the range is limited to the range, an
invalid value returns to the default.
"""

import math
import re

from .schema.es_de_elements import PropertyDef, PropType
from .xml_input import XML_SPACE

_COLOR = re.compile(r"[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?")


class InvalidValueError(Exception):
    pass


def _number(text: str) -> float:
    try:
        value = float(text)
    except ValueError as exc:
        raise InvalidValueError(f"'{text}' is not a number") from exc
    if not math.isfinite(value):
        raise InvalidValueError(f"'{text}' is not a number")
    return value


def parse_value(raw_text: str, prop_def: PropertyDef):
    """
    Value of the property, or InvalidValueError with the cause. The range is not
    checked here: see `limit_to_range`.
    """
    text = raw_text.strip(XML_SPACE)
    if "${" in text:        # resolved only for display
        return text
    if prop_def.type == PropType.NORMALIZED_PAIR:
        parts = text.split()
        if len(parts) != 2:
            raise InvalidValueError(f"'{text}' is not a pair of numbers")
        return (_number(parts[0]), _number(parts[1]))
    if prop_def.type == PropType.FLOAT:
        return _number(text)
    if prop_def.type == PropType.UNSIGNED_INTEGER:
        if not re.fullmatch(r"\d+", text):
            raise InvalidValueError(f"'{text}' is not a whole number")
        return int(text)
    if prop_def.type == PropType.BOOLEAN:
        return text[:1] in ("1", "t", "T", "y", "Y")
    if problem := _text_problem(text, prop_def):
        raise InvalidValueError(problem)
    return text


def _text_problem(text: str, prop_def: PropertyDef) -> str | None:
    if not text:
        return None
    if prop_def.type == PropType.COLOR and not _COLOR.fullmatch(text):
        return f"'{text}' is not a color (use RRGGBB or RRGGBBAA)"
    if prop_def.valid_values and text not in prop_def.valid_values:
        return f"'{text}' is not a valid value (use {', '.join(prop_def.valid_values)})"
    return None


def limit_to_range(value, prop_def: PropertyDef):
    """The value inside the range of the schema, as ES-DE does with numbers."""
    low = -math.inf if prop_def.min_value is None else prop_def.min_value
    high = math.inf if prop_def.max_value is None else prop_def.max_value
    if isinstance(value, tuple):
        return tuple(min(max(v, low), high) for v in value)
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return min(max(value, low), high)
    return value


def range_text(prop_def: PropertyDef) -> str:
    if prop_def.min_value is None:
        return f"maximum {prop_def.max_value:g}"
    if prop_def.max_value is None:
        return f"minimum {prop_def.min_value:g}"
    return f"{prop_def.min_value:g} to {prop_def.max_value:g}"


def is_empty(value) -> bool:
    """No value. ES-DE rejects the theme if the property exists and is empty."""
    return value is None or (isinstance(value, str) and not value.strip(XML_SPACE))


def is_reference(value) -> bool:
    """A text with `${variable}`, which is valid for any property type."""
    return isinstance(value, str) and "${" in value


def _is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def value_problem(value, prop_def: PropertyDef) -> str | None:
    """Why the value cannot be written, or None."""
    if is_reference(value):
        return None
    if prop_def.type == PropType.BOOLEAN:
        return None if isinstance(value, bool) else f"{value!r} is not true or false"
    if prop_def.type in (PropType.NORMALIZED_PAIR, PropType.FLOAT, PropType.UNSIGNED_INTEGER):
        if prop_def.type == PropType.NORMALIZED_PAIR:
            if not isinstance(value, (list, tuple)) or len(value) != 2:
                return f"{value!r} is not a pair of numbers"
            numbers = tuple(value)
        else:
            numbers = (value,)
        if not all(_is_number(n) for n in numbers):
            return f"{value!r} is not a valid number"
        if prop_def.type == PropType.UNSIGNED_INTEGER and (value < 0 or value != int(value)):
            return f"{value} is not a whole number"
        # A drag on the canvas makes noise beyond the decimals that are written.
        rounded = tuple(round(n, 5) for n in numbers)
        if limit_to_range(rounded, prop_def) != rounded:
            return f"{format_value(value, prop_def)} is outside the range ({range_text(prop_def)})"
        return None
    if not isinstance(value, str):
        return f"{value!r} is not a text"
    return _text_problem(value.strip(XML_SPACE), prop_def)


def format_value(value, prop_def: PropertyDef) -> str:
    if is_reference(value):
        return value.strip(XML_SPACE)
    if prop_def.type == PropType.NORMALIZED_PAIR:
        # "+ 0.0" prevents "-0.00000"
        return " ".join(f"{round(v, 5) + 0.0:.5f}" for v in value)
    if prop_def.type == PropType.BOOLEAN:
        return "true" if value else "false"
    if prop_def.type == PropType.FLOAT:
        return f"{round(value, 5) + 0.0:.5f}".rstrip("0").rstrip(".")
    if prop_def.type == PropType.UNSIGNED_INTEGER:
        return str(int(value))
    return str(value)
