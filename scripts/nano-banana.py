"""Generate or edit an image with Nano Banana 3 (Gemini API).

Usage:
  python scripts/nano-banana.py "prompt" out.png
  python scripts/nano-banana.py "prompt" out.png --ref public/assets/portrait.jpg

Reads GEMINI_API_KEY from the environment or from .env.local.
"""
import argparse
import base64
import json
import mimetypes
import os
import pathlib
import sys
import urllib.request

MODEL = "gemini-nano-banana-3"
URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
ROOT = pathlib.Path(__file__).resolve().parent.parent


def api_key():
    if os.environ.get("GEMINI_API_KEY"):
        return os.environ["GEMINI_API_KEY"]
    env = ROOT / ".env.local"
    if env.exists():
        for line in env.read_text().splitlines():
            if line.startswith("GEMINI_API_KEY="):
                return line.split("=", 1)[1].strip().strip('"')
    sys.exit("No GEMINI_API_KEY. Add it to .env.local.")


def find_image(node):
    # The response nests the image's base64 under a "data" key; search for it.
    if isinstance(node, dict):
        if isinstance(node.get("data"), str) and len(node["data"]) > 1000:
            return node["data"]
        node = list(node.values())
    if isinstance(node, list):
        for item in node:
            found = find_image(item)
            if found:
                return found
    return None


def main():
    p = argparse.ArgumentParser()
    p.add_argument("prompt")
    p.add_argument("out")
    p.add_argument("--ref", action="append", default=[], help="reference image to edit or match")
    args = p.parse_args()

    parts = [{"type": "text", "text": args.prompt}]
    for ref in args.ref:
        mime = mimetypes.guess_type(ref)[0] or "image/png"
        data = base64.b64encode(pathlib.Path(ref).read_bytes()).decode()
        parts.append({"type": "image", "mime_type": mime, "data": data})

    req = urllib.request.Request(
        URL,
        data=json.dumps({"model": MODEL, "input": parts}).encode(),
        headers={"x-goog-api-key": api_key(), "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            body = json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"API error {e.code}: {e.read().decode()[:500]}")

    image = find_image(body)
    if not image:
        sys.exit("No image in response:\n" + json.dumps(body)[:1000])
    pathlib.Path(args.out).write_bytes(base64.b64decode(image))
    print(f"Saved {args.out}")


if __name__ == "__main__":
    main()
