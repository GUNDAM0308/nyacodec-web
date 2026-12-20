#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JSON-lines bridge used by differential.mjs to query the reference codec."""

import json
import sys

from reference_nyacodec import NyaError, auto_detect_mode, decode, encode


def main() -> None:
    source = open(sys.argv[1], "rb") if len(sys.argv) > 1 else sys.stdin.buffer
    target = open(sys.argv[2], "wb") if len(sys.argv) > 2 else sys.stdout.buffer
    for line in source:
        request = json.loads(line)
        op = request["op"]
        try:
            if op == "encode":
                value = encode(request["text"], request.get("mode", "cat"), request.get("decorate", True))
            elif op == "decode":
                value = decode(request["text"], request.get("mode", "auto"))
            elif op == "detect":
                value = auto_detect_mode(request["text"])
            else:
                raise RuntimeError("unknown op: " + op)
            response = {"ok": True, "value": value}
        except Exception as error:  # Compare both NyaError and native ValueError messages.
            response = {"ok": False, "errorType": type(error).__name__, "message": str(error)}
        target.write((json.dumps(response, ensure_ascii=True) + "\n").encode("ascii"))
        target.flush()
    if source is not sys.stdin.buffer:
        source.close()
    if target is not sys.stdout.buffer:
        target.close()


if __name__ == "__main__":
    main()
