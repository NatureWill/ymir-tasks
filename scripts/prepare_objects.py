"""Seed locally tracked open-source meshes into the Ymir object cache, then build the `ymir-tasks` library."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
LOCAL_DIR = ROOT / "assets/local"
LOCAL_MANIFEST = LOCAL_DIR / "manifest.json"
DEFAULT_CACHE = ROOT / "ymir/artifacts/object-cache"
PREPARE_ASSETS = ROOT / "ymir/scripts/prepare_assets.py"
DEFAULT_MIRROR = "https://nw-sim-public-assets.oss-cn-beijing.aliyuncs.com/ymir/cache"


def seed_local_cache(cache: Path) -> None:
    if not LOCAL_MANIFEST.is_file():
        return
    doc = json.loads(LOCAL_MANIFEST.read_text())
    cache.mkdir(parents=True, exist_ok=True)
    for entry in doc.get("files", []):
        src = LOCAL_DIR / entry["file"]
        expected = entry["sha256"]
        if not src.is_file():
            raise FileNotFoundError(f"Missing tracked local asset: {src}")
        data = src.read_bytes()
        actual = hashlib.sha256(data).hexdigest()
        if actual != expected:
            raise ValueError(f"Checksum mismatch for {src.name}: expected {expected}, got {actual}")
        target = cache / expected
        if not target.is_file():
            staged = target.with_name(f"{expected}.{os.getpid()}.tmp")
            staged.write_bytes(data)
            os.replace(staged, target)


def parse_cache_arg(argv: list[str]) -> Path:
    for i, arg in enumerate(argv):
        if arg == "--object-cache" and i + 1 < len(argv):
            return Path(argv[i + 1]).resolve()
        if arg.startswith("--object-cache="):
            return Path(arg.split("=", 1)[1]).resolve()
    return DEFAULT_CACHE


def main() -> None:
    extra = sys.argv[1:]
    os.environ.setdefault("YMIR_ASSET_MIRROR", DEFAULT_MIRROR)
    cache = parse_cache_arg(extra)
    seed_local_cache(cache)
    cmd = [
        sys.executable,
        str(PREPARE_ASSETS),
        "--assets",
        str(ROOT / "objects"),
        "--id",
        "ymir-tasks",
        *extra,
    ]
    raise SystemExit(subprocess.call(cmd))


if __name__ == "__main__":
    main()
