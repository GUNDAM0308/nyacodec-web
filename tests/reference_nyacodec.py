#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Original NyaCodec v4 reference implementation, kept unchanged in behaviour.
Used only by the differential test suite; the web app does not depend on Python.
"""

START = "！"
SEP = "？"
END = "～"

CAT_BIT_TO_WORD = {0: "喵呜", 1: "喵喵", 2: "呜呜"}
CAT_WORD_TO_BIT = {v: k for k, v in CAT_BIT_TO_WORD.items()}

MESU_BIT_TO_WORD = {0: "杂鱼", 1: "杂口", 2: "雑魚"}
MESU_WORD_TO_BIT = {v: k for k, v in MESU_BIT_TO_WORD.items()}

DECORATIONS = {"♡", "♥"}


class NyaError(ValueError):
    """猫娘语/雌小鬼语 语法错误。"""
    pass


def to_ternary(n: int) -> str:
    if n < 0:
        raise NyaError("负数码点？喵呜！")
    if n == 0:
        return "0"
    digits = []
    while n:
        digits.append(str(n % 3))
        n //= 3
    return "".join(reversed(digits))


def from_ternary(s: str) -> int:
    if not s:
        raise NyaError("空的片段……喵？")
    value = 0
    for ch in s:
        if ch not in "012":
            raise NyaError(f"非法三进制位: {ch!r}")
        value = value * 3 + int(ch)
    return value


def cat_encode(text: str) -> str:
    if text == "":
        return END
    parts = []
    for ch in text:
        words = "".join(CAT_BIT_TO_WORD[int(d)] for d in to_ternary(ord(ch)))
        parts.append(START + words)
    return SEP.join(parts) + END


def cat_decode(nya: str) -> str:
    nya = nya.strip()
    if not nya.endswith(END):
        raise NyaError("尾巴没拖长音（缺少结束标记 ～）喵！")
    body = nya[: -len(END)]
    if body == "":
        return ""
    chars = []
    for piece in body.split(SEP):
        if not piece.startswith(START):
            raise NyaError(f"片段缺少开头标记！: {piece!r}")
        core = piece[len(START):]
        if len(core) % 2 != 0:
            raise NyaError(f"猫叫词长度不对（应为偶数）: {core!r}")
        ternary = []
        for i in range(0, len(core), 2):
            word = core[i:i + 2]
            if word not in CAT_WORD_TO_BIT:
                raise NyaError(f"无法识别的猫叫词: {word!r}")
            ternary.append(str(CAT_WORD_TO_BIT[word]))
        if not ternary:
            raise NyaError("片段里没有猫叫……又饿了喵？")
        chars.append(chr(from_ternary("".join(ternary))))
    return "".join(chars)


def mesu_encode(text: str, decorate: bool = True) -> str:
    if text == "":
        return END
    parts = []
    for i, ch in enumerate(text):
        words = [MESU_BIT_TO_WORD[int(d)] for d in to_ternary(ord(ch))]
        piece = START + "".join(words)
        if decorate:
            piece += "♡" if (ord(ch) + i) % 2 else "♥"
        parts.append(piece)
    return SEP.join(parts) + END


def mesu_decode(nya: str) -> str:
    nya = nya.strip()
    cleaned = "".join(c for c in nya if c not in DECORATIONS)
    if not cleaned.endswith(END):
        raise NyaError("雌小鬼语要“～”拖长音才够味喵！")
    body = cleaned[: -len(END)]
    if body == "":
        return ""
    chars = []
    for piece in body.split(SEP):
        if not piece.startswith(START):
            raise NyaError(f"片段缺少开头标记！: {piece!r}")
        core = piece[len(START):]
        if len(core) % 2 != 0:
            raise NyaError(f"词长度不对: {core!r}")
        ternary = []
        for i in range(0, len(core), 2):
            word = core[i:i + 2]
            if word not in MESU_WORD_TO_BIT:
                raise NyaError(f"无法识别的词: {word!r}")
            ternary.append(str(MESU_WORD_TO_BIT[word]))
        if not ternary:
            raise NyaError("空片段……才不是害羞喵！")
        chars.append(chr(from_ternary("".join(ternary))))
    return "".join(chars)


def auto_detect_mode(s: str) -> str:
    if any(c in s for c in "喵呜"):
        return "cat"
    if any(c in s for c in "杂雑♡♥"):
        return "mesu"
    return "cat"


def encode(text: str, mode: str = "cat", decorate: bool = True) -> str:
    if mode == "cat":
        return cat_encode(text)
    if mode == "mesu":
        return mesu_encode(text, decorate)
    raise NyaError(f"未知模式: {mode}")


def decode(nya: str, mode: str = "auto") -> str:
    if mode == "auto":
        mode = auto_detect_mode(nya)
    if mode == "cat":
        return cat_decode(nya)
    if mode == "mesu":
        return mesu_decode(nya)
    raise NyaError(f"未知模式: {mode}")
