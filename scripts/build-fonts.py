#!/usr/bin/env python3
"""Build small, self-hosted WOFF2 font subsets for the gala site.

The site only uses a fixed set of Chinese and Latin characters. Subsetting the
full Noto CJK fonts to the characters that actually appear keeps the page fast
on venue Wi-Fi, while still shipping real typefaces instead of relying on what
happens to be installed on a guest's phone.

Usage:
    python scripts/build-fonts.py

Requires: fonttools, brotli (python -m pip install fonttools brotli).
Re-run this after changing programme titles or substantial UI copy.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
CLIENT = ROOT / "client"
SERVER = ROOT / "server"
CACHE = ROOT / "scripts" / ".font-cache"
OUT = CLIENT / "src" / "assets" / "fonts"

FONT_SOURCES = {
    "NotoSerifSC-VF.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifsc/NotoSerifSC%5Bwght%5D.ttf",
    "NotoSansSC-VF.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf",
    "BodoniModa-VF.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/bodonimoda/BodoniModa%5Bopsz,wght%5D.ttf",
    "BodoniModa-Italic-VF.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/bodonimoda/BodoniModa-Italic%5Bopsz,wght%5D.ttf",
}

# weight -> output file. The Latin display face is only used for numerals,
# the Latin programme title and a little metadata, so it gets a narrower set.
TARGETS = [
    ("NotoSerifSC-VF.ttf", "noto-serif-sc-600.woff2", {"wght": 600}),
    ("NotoSerifSC-VF.ttf", "noto-serif-sc-900.woff2", {"wght": 900}),
    ("NotoSansSC-VF.ttf", "noto-sans-sc-400.woff2", {"wght": 400}),
    ("NotoSansSC-VF.ttf", "noto-sans-sc-600.woff2", {"wght": 600}),
    ("BodoniModa-VF.ttf", "bodoni-moda-600.woff2", {"opsz": 72, "wght": 600}),
    ("BodoniModa-Italic-VF.ttf", "bodoni-moda-italic-600.woff2", {"opsz": 72, "wght": 600}),
]

# Always available, so tiny changes to punctuation or English labels do not
# leave a hole in the glyph set.
BASE_CHARS = (
    "".join(chr(c) for c in range(0x20, 0x7F))
    + "，。、：；！？（）《》“”‘’…·「」『』【】—–"
    + "0123456789"
)

LATIN_CHARS = (
    "".join(chr(c) for c in range(0x20, 0x7F))
    + "，。、：；！？（）《》“”‘’…·"
)


def collect_chars() -> str:
    chars = set(BASE_CHARS)
    files: list[Path] = []
    for base in (CLIENT / "src", SERVER / "src"):
        if base.exists():
            files.extend(p for p in base.rglob("*") if p.suffix in {".vue", ".ts", ".js", ".css", ".html"})
    index = CLIENT / "index.html"
    if index.exists():
        files.append(index)
    for file in files:
        try:
            chars.update(file.read_text(encoding="utf-8"))
        except UnicodeDecodeError:
            continue
    # Strip control characters and whitespace; whitespace does not need glyphs.
    return "".join(sorted(ch for ch in chars if ch.isprintable() and not ch.isspace()))


def ensure_fonts() -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    for name, url in FONT_SOURCES.items():
        target = CACHE / name
        if target.exists() and target.stat().st_size > 10_000:
            continue
        print(f"Downloading {name} ...")
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "gala-score-font-builder"})
            with urllib.request.urlopen(request, timeout=300) as response:
                target.write_bytes(response.read())
        except Exception as exc:
            # Large CJK font files sometimes time out through urllib; curl
            # retries and streams more reliably on slow connections.
            curl = shutil.which("curl")
            if not curl:
                raise
            print(f"  urllib failed ({exc}); retrying with curl ...")
            subprocess.run(
                [curl, "-L", "--fail", "--retry", "3", "--max-time", "300", "-sS", "-o", str(target), url],
                check=True,
            )
        print(f"  {target.stat().st_size / 1024 / 1024:.1f} MB")


def build_target(source_name: str, out_name: str, axes: dict[str, float], text: str, latin: bool) -> None:
    font = TTFont(CACHE / source_name)
    if "fvar" in font:
        font = instantiateVariableFont(font, axes, inplace=True)

    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.recalc_bounds = True
    options.recalc_timestamp = False
    options.drop_tables += ["FFTM", "DSIG"]
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(text=(LATIN_CHARS if latin else text))
    subsetter.subset(font)

    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / out_name
    font.flavor = "woff2"
    font.save(target)
    print(f"  {out_name}: {target.stat().st_size / 1024:.1f} KB")


def main() -> None:
    ensure_fonts()
    text = collect_chars()
    print(f"Subsetting to {len(text)} characters ...")
    for source_name, out_name, axes in TARGETS:
        latin = source_name.startswith("Bodoni")
        build_target(source_name, out_name, axes, text, latin)
    print("Done.")


if __name__ == "__main__":
    try:
        main()
    except ModuleNotFoundError as exc:
        print(f"Missing Python dependency: {exc.name}. Run: python -m pip install fonttools brotli", file=sys.stderr)
        sys.exit(1)
