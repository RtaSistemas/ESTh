"""
Valores de propriedade: ler do XML, conferir e escrever no XML.

As regras (faixa, valores válidos) vêm do schema. O comportamento com um
valor inválido segue o THEMES.md: número fora da faixa é limitado à faixa,
valor inválido volta ao default.
"""

import math
import re

from .schema.es_de_elements import PropertyDef, PropType

_COLOR = re.compile(r"[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?")


class InvalidValueError(Exception):
    pass


def _number(text: str) -> float:
    try:
        value = float(text)
    except ValueError as exc:
        raise InvalidValueError(f"'{text}' não é um número") from exc
    if not math.isfinite(value):
        raise InvalidValueError(f"'{text}' não é um número")
    return value


def parse_value(raw_text: str, prop_def: PropertyDef):
    """
    Valor da propriedade, ou InvalidValueError com a causa. A faixa não é
    conferida aqui: ver `limit_to_range`.
    """
    text = raw_text.strip()
    if "${" in text:        # só é resolvida na exibição
        return text
    if prop_def.type == PropType.NORMALIZED_PAIR:
        parts = text.split()
        if len(parts) != 2:
            raise InvalidValueError(f"'{text}' não é um par de números")
        return (_number(parts[0]), _number(parts[1]))
    if prop_def.type == PropType.FLOAT:
        return _number(text)
    if prop_def.type == PropType.UNSIGNED_INTEGER:
        if not re.fullmatch(r"\d+", text):
            raise InvalidValueError(f"'{text}' não é um número inteiro")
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
        return f"'{text}' não é uma cor (use RRGGBB ou RRGGBBAA)"
    if prop_def.valid_values and text not in prop_def.valid_values:
        return f"'{text}' não é um valor válido (use {', '.join(prop_def.valid_values)})"
    return None


def limit_to_range(value, prop_def: PropertyDef):
    """O valor dentro da faixa do schema, como o ES-DE faz com números."""
    low = -math.inf if prop_def.min_value is None else prop_def.min_value
    high = math.inf if prop_def.max_value is None else prop_def.max_value
    if isinstance(value, tuple):
        return tuple(min(max(v, low), high) for v in value)
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return min(max(value, low), high)
    return value


def range_text(prop_def: PropertyDef) -> str:
    if prop_def.min_value is None:
        return f"no máximo {prop_def.max_value:g}"
    if prop_def.max_value is None:
        return f"no mínimo {prop_def.min_value:g}"
    return f"de {prop_def.min_value:g} a {prop_def.max_value:g}"


def is_empty(value) -> bool:
    """Sem valor. O ES-DE recusa o tema se a propriedade existe e está vazia."""
    return value is None or (isinstance(value, str) and not value.strip())


def is_reference(value) -> bool:
    """Um texto com `${variavel}`, que serve para qualquer tipo de propriedade."""
    return isinstance(value, str) and "${" in value


def _is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def value_problem(value, prop_def: PropertyDef) -> str | None:
    """Por que o valor não pode ser gravado, ou None."""
    if is_reference(value):
        return None
    if prop_def.type == PropType.BOOLEAN:
        return None if isinstance(value, bool) else f"{value!r} não é true nem false"
    if prop_def.type in (PropType.NORMALIZED_PAIR, PropType.FLOAT, PropType.UNSIGNED_INTEGER):
        if prop_def.type == PropType.NORMALIZED_PAIR:
            if not isinstance(value, (list, tuple)) or len(value) != 2:
                return f"{value!r} não é um par de números"
            numbers = tuple(value)
        else:
            numbers = (value,)
        if not all(_is_number(n) for n in numbers):
            return f"{value!r} não é um número válido"
        if prop_def.type == PropType.UNSIGNED_INTEGER and (value < 0 or value != int(value)):
            return f"{value} não é um número inteiro"
        # Arrastar no canvas gera ruído além das casas que são gravadas.
        rounded = tuple(round(n, 5) for n in numbers)
        if limit_to_range(rounded, prop_def) != rounded:
            return f"{format_value(value, prop_def)} está fora da faixa ({range_text(prop_def)})"
        return None
    if not isinstance(value, str):
        return f"{value!r} não é um texto"
    return _text_problem(value.strip(), prop_def)


def format_value(value, prop_def: PropertyDef) -> str:
    if is_reference(value):
        return value.strip()
    if prop_def.type == PropType.NORMALIZED_PAIR:
        # "+ 0.0" evita "-0.00000"
        return " ".join(f"{round(v, 5) + 0.0:.5f}" for v in value)
    if prop_def.type == PropType.BOOLEAN:
        return "true" if value else "false"
    if prop_def.type == PropType.FLOAT:
        return f"{round(value, 5) + 0.0:.5f}".rstrip("0").rstrip(".")
    if prop_def.type == PropType.UNSIGNED_INTEGER:
        return str(int(value))
    return str(value)
