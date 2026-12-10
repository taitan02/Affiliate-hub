"""Transcribes many short clips in one process, so the Whisper model loads once.

stdin: {"model": str, "files": [str, ...]}
stdout: one JSON line per file: {"file": str, "text": str}
"""
import json
import sys

import mlx_whisper


def main(req):
    for f in req["files"]:
        try:
            text = mlx_whisper.transcribe(f, path_or_hf_repo=req["model"], language="vi", verbose=None)["text"].strip()
        except Exception as err:  # A broken take should not lose the rest.
            text = f"(lỗi: {err})"
        print(json.dumps({"file": f, "text": text}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main(json.load(sys.stdin))
