#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NyaCodec v5 · 高密度单音节猫语
=================================

v4 的每个三进制位要写两个汉字，还要给每个字符加「！」和「？」。
v5 换了一条更紧凑、也更适合流式处理的路线：

    原文 → UTF-8 字节 → 每个字节写成两个十六进制位 → 每个十六进制位读成一个音节

猫娘模式的 16 个音节（按 0-F 排列）：
    喵 呜 咪 嗷 嗯 啦 呼 噜 哈 嘻 咿 呀 哟 啾 啵 哇
雌小鬼模式的 16 个音节（按 0-F 排列）：
    杂 鱼 口 雑 魚 哼 笨 蛋 坏 讨 厌 才 不 是 呢 啊

- 每个可见音节固定携带 4 bit。
- UTF-8 自带字符边界，所以不再需要「！」和字符间的「？」。
- 整句只在末尾保留一条「～」；空字符串编码为「～」。
- 雌小鬼语的装饰符 ♡ / ♥ 仍可随意插入，解码时忽略。

例：
    python nyacodec_v5.py --mode cat encode "Hi"     # 嗯哈呼嘻～
    python nyacodec_v5.py decode "嗯哈呼嘻～"          # Hi

v4 的 encode / decode 仍完整保留在 nyacodec-web/assets/codec.js 中。
"""

from __future__ import annotations

import sys

END = "～"
DECORATIONS = {"♡", "♥"}
MODE_NAMES = {"cat": "猫娘", "mesu": "雌小鬼"}
SYLLABLES = {
    "cat": tuple("喵呜咪嗷嗯啦呼噜哈嘻咿呀哟啾啵哇"),
    "mesu": tuple("杂鱼口雑魚哼笨蛋坏讨厌才不是呢啊"),
}
SYLLABLE_TO_DIGIT = {mode: {glyph: i for i, glyph in enumerate(chars)} for mode, chars in SYLLABLES.items()}


class NyaError(ValueError):
    """v5 语法 / 字节流错误。"""

    def __init__(self, message: str, reason: str = "") -> None:
        super().__init__(message)
        self.reason = reason


def auto_detect_mode(nya: str) -> str:
    """自动闻出方言；空句或未知音节默认按猫娘模式处理。"""
    for ch in nya.strip():
        if ch in DECORATIONS or ch == END:
            continue
        if ch in SYLLABLE_TO_DIGIT["cat"]:
            return "cat"
        if ch in SYLLABLE_TO_DIGIT["mesu"]:
            return "mesu"
        return "cat"
    return "cat"


def encode(text: str, mode: str = "cat") -> str:
    """把文字编码成 v5 密文。"""
    if mode not in SYLLABLES:
        raise NyaError(f"未知模式: {mode}", "mode")
    if any(0xD800 <= ord(ch) <= 0xDFFF for ch in text):
        raise NyaError("落单的代理项不是合法的 Unicode 字符喵！", "surrogate")
    if text == "":
        return END
    glyphs = SYLLABLES[mode]
    out: list[str] = []
    for byte in text.encode("utf-8"):
        out.append(glyphs[byte >> 4])
        out.append(glyphs[byte & 15])
    out.append(END)
    return "".join(out)


def decode(nya: str, mode: str = "auto") -> str:
    """把 v5 密文还原为文字；mode='auto' 时根据音节自动识别方言。"""
    if mode == "auto":
        mode = auto_detect_mode(nya)
    if mode not in SYLLABLES:
        raise NyaError(f"未知模式: {mode}", "mode")
    cleaned = nya.strip()
    if mode == "mesu":
        cleaned = "".join(ch for ch in cleaned if ch not in DECORATIONS)
    if not cleaned.endswith(END):
        raise NyaError("尾巴没拖长音（缺少结束标记 ～）喵！", "end")
    body = cleaned[: -len(END)]
    if body == "":
        return ""
    for ch in body:
        if ch not in SYLLABLE_TO_DIGIT[mode]:
            raise NyaError(f"不是 v5 的{MODE_NAMES[mode]}音节: {ch!r}", "token")
    if len(body) % 2 != 0:
        raise NyaError("音节落单了（每 2 个音节代表 1 个字节）喵！", "odd")
    table = SYLLABLE_TO_DIGIT[mode]
    data = bytes((table[body[i]] << 4) | table[body[i + 1]] for i in range(0, len(body), 2))
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError as error:
        raise NyaError("这些字节凑不成合法的 UTF-8 文字喵！", "utf8") from error


def hex_nibbles(nya: str) -> str:
    """展示用：把一句 v5 密文还原成十六进制数字串。"""
    cleaned = "".join(ch for ch in nya.strip() if ch not in DECORATIONS)
    mode = auto_detect_mode(cleaned)
    table = SYLLABLE_TO_DIGIT[mode]
    return "".join(format(table[ch], "X") for ch in cleaned if ch in table)


def interactive() -> None:
    print("喵～这里是 NyaCodec v5 · 高密度单音节猫语！")
    choice = input("模式：1=猫娘  2=雌小鬼 [1] >> ").strip()
    mode = "mesu" if choice == "2" else "cat"
    text = input("要翻译的文字 >> ")
    encoded = encode(text, mode)
    print("密文:", encoded)
    print("还原:", decode(encoded, mode))
    assert decode(encoded, mode) == text


def main(argv: list[str]) -> int:
    if not argv or any(arg in ("-h", "--help") for arg in argv):
        print(__doc__)
        return 0
    mode = "auto"
    args = list(argv)
    if "--mode" in args:
        index = args.index("--mode")
        if index + 1 >= len(args):
            print("--mode 后面要跟 cat 或 mesu 喵！", file=sys.stderr)
            return 2
        mode = args[index + 1]
        del args[index:index + 2]
    if len(args) < 2 or args[0] not in ("encode", "decode"):
        print(__doc__)
        return 2
    action, payload = args[0], " ".join(args[1:])
    try:
        if action == "encode":
            print(encode(payload, "cat" if mode == "auto" else mode))
        else:
            print(decode(payload, mode))
    except NyaError as error:
        print(f"喵！{'编码' if action == 'encode' else '解码'}失败：{error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    if len(sys.argv) == 1:
        interactive()
    else:
        raise SystemExit(main(sys.argv[1:]))
