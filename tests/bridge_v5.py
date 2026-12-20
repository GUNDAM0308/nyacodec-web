#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JSON-lines bridge used by differential_v5.mjs to query the v5 Python codec."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from nyacodec_v5 import NyaError, auto_detect_mode, decode, encode  # noqa: E402


def main() -> None:
    for line in sys.stdin:
        request = json.loads(line)
        op = request["op"]
        try:
            if op == "encode":
                value = encode(request["text"], request.get("mode", "cat"))
            elif op == "decode":
                value = decode(request["text"], request.get("mode", "auto"))
            elif op == "detect":
                value = auto_detect_mode(request["text"])
            else:
                raise RuntimeError("unknown op: " + op)
            response = {"ok": True, "value": value}
        except Exception as error:
            response = {
                "ok": False,
                "errorType": type(error).__name__,
                "message": str(error),
                "reason": getattr(error, "reason", ""),
            }
        sys.stdout.write(json.dumps(response, ensure_ascii=True) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
