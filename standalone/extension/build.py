#!/usr/bin/env python3
"""Build flat Chrome/Chromium ZIP and Firefox XPI from this extension folder."""
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FILES = [
    "README.md", "background.js", "manifest.json", "options.html",
    "options.js", "popup.html", "popup.js", "style.css",
]

def main():
    out_dir = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "dist"
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    ff_manifest = json.loads((ROOT / "manifest.firefox.json").read_text(encoding="utf-8"))
    if ff_manifest.get("version") != version:
        raise SystemExit("manifest.json and manifest.firefox.json versions differ")
    targets = [
        (out_dir / f"gemini-auto-cookie-sync-{version}.zip", None),
        (out_dir / f"gemini-auto-cookie-sync-{version}.xpi", "manifest.firefox.json"),
    ]
    for path, manifest_override in targets:
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
            for name in FILES:
                src = ROOT / (manifest_override if name == "manifest.json" and manifest_override else name)
                z.write(src, name)
        with zipfile.ZipFile(path) as z:
            assert z.testzip() is None
            m = json.loads(z.read("manifest.json"))
            print(f"{path.name}: {path.stat().st_size} bytes, version {m['version']}, entries {len(z.namelist())}")

if __name__ == "__main__":
    main()
