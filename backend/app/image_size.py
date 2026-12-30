"""
The size of an image, from the first bytes of its file: a theme can have more than
1000 images, and to decode all of them is slow.
"""

from pathlib import Path


def image_size(file: Path) -> tuple[int, int] | None:
    """Width and height in pixels; None for an SVG, which has no pixels, and for a file that is not an image."""
    try:
        with file.open("rb") as stream:
            head = stream.read(32)
            if head.startswith(b"\xff\xd8"):
                return _jpeg(stream)
    except OSError:
        return None
    if len(head) < 30:
        return None
    if head.startswith(b"\x89PNG\r\n\x1a\n") and head[12:16] == b"IHDR":
        return _positive(int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big"))
    if head[:6] in (b"GIF87a", b"GIF89a"):
        return _positive(int.from_bytes(head[6:8], "little"), int.from_bytes(head[8:10], "little"))
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return _webp(head)
    return None


def image_format(content: bytes) -> str | None:
    """What the file really is, as the suffix that it must have; its own name can be wrong."""
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if content.startswith(b"\xff\xd8"):
        return ".jpg"
    if content[:6] in (b"GIF87a", b"GIF89a"):
        return ".gif"
    if content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return ".webp"
    return ".svg" if b"<svg" in content and content.lstrip(b"\xef\xbb\xbf \t\r\n").startswith(b"<") else None


def _positive(width: int, height: int) -> tuple[int, int] | None:
    return (width, height) if width and height else None


def _webp(head: bytes) -> tuple[int, int] | None:
    kind = head[12:16]
    if kind == b"VP8X":
        return int.from_bytes(head[24:27], "little") + 1, int.from_bytes(head[27:30], "little") + 1
    if kind == b"VP8L" and head[20] == 0x2F:
        bits = int.from_bytes(head[21:25], "little")
        return (bits & 0x3FFF) + 1, (bits >> 14 & 0x3FFF) + 1
    if kind == b"VP8 " and head[23:26] == b"\x9d\x01\x2a":
        return _positive(int.from_bytes(head[26:28], "little") & 0x3FFF, int.from_bytes(head[28:30], "little") & 0x3FFF)
    return None


def _jpeg(stream) -> tuple[int, int] | None:
    """Goes from one segment to the next, to the one that has the size (SOF)."""
    stream.seek(2)
    while (marker := stream.read(2)) and marker[0] == 0xFF and len(marker) == 2:
        if marker[1] == 0xFF:               # a fill byte
            stream.seek(-1, 1)
            continue
        length = int.from_bytes(stream.read(2), "big")
        if 0xC0 <= marker[1] <= 0xCF and marker[1] not in (0xC4, 0xC8, 0xCC):
            frame = stream.read(5)
            return _positive(int.from_bytes(frame[3:5], "big"), int.from_bytes(frame[1:3], "big")) if len(frame) == 5 else None
        if length < 2 or marker[1] == 0xDA:
            return None
        stream.seek(length - 2, 1)
    return None
