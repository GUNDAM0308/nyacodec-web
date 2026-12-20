#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v4 → v5 的可见字符数 / UTF-8 字节数实测。运行：python tests/benchmark_v5.py"""
import statistics
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent))
# Windows 终端默认可能是 GBK；显式输出 UTF-8，保证 ♡ / ～ 等示例不会触发编码错误。
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
import reference_nyacodec as v4  # noqa: E402
import nyacodec_v5 as v5  # noqa: E402

samples = [
    "Hi",
    "Hello, world!",
    "你好，喵！",
    "晚安～",
    "才不是呢♡",
    "今天也要元气满满喵！",
    "😺🐾",
    "The quick brown fox jumps over the lazy dog.",
]

print("原文 | 字符数 | 猫娘v4 | 猫娘v5 | 缩短 | 雌小鬼v4 | 雌小鬼v5 | 缩短")
cat_gains, mesu_gains, byte_gains = [], [], []
for text in samples:
    row = [repr(text), str(len(text))]
    for mode, bucket in (("cat", cat_gains), ("mesu", mesu_gains)):
        old, new = len(v4.encode(text, mode)), len(v5.encode(text, mode))
        bucket.append(old / new)
        row += [str(old), str(new), f"{old / new:.2f}×"]
    c_old, c_new = len(v4.encode(text, "cat").encode("utf-8")), len(v5.encode(text, "cat").encode("utf-8"))
    byte_gains.append(c_old / c_new)
    print(" | ".join(row))

print(f"\n猫娘：平均长度 {statistics.mean(cat_gains):.2f}× 更短（范围 {min(cat_gains):.2f}–{max(cat_gains):.2f}×）")
print(f"雌小鬼：平均长度 {statistics.mean(mesu_gains):.2f}× 更短（范围 {min(mesu_gains):.2f}–{max(mesu_gains):.2f}×）")
print(f"猫娘输出 UTF-8 字节：平均 {statistics.mean(byte_gains):.2f}× 更少")
print("v5 信息密度：16 个音节 × 4 bit/音节 = 4 bit/可见字符；空串仅 1 个「～」。")
