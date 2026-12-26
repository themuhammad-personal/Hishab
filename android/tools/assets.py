#!/usr/bin/env python3
"""Builds the app's fonts and icon table from the web sources. Run from the repo root (needs fonttools, brotli)."""
import io, json, re, os
from fontTools.ttLib import TTFont
from fontTools.merge import Merger
from fontTools.ttLib.scaleUpem import scale_upem

FONT, ASSET = "android/app/src/main/res/font", "android/app/src/main/assets"
os.makedirs(FONT, exist_ok=True); os.makedirs(ASSET, exist_ok=True)
tmp = "/tmp/fontparts"; os.makedirs(tmp, exist_ok=True)

def ttf(name, upem=1000):
    f = TTFont(f"src/type/{name}.woff2"); f.flavor = None
    if f["head"].unitsPerEm != upem: scale_upem(f, upem)
    # hinting tables of different sources cannot be merged
    for t in ("fpgm", "prep", "cvt ", "hdmx", "VDMX", "LTSH", "gasp", "vhea", "vmtx", "STAT", "fvar", "gvar", "HVAR", "MVAR", "avar", "DSIG", "BASE"):
        if t in f: del f[t]
    path = f"{tmp}/{name}.ttf"; f.save(path); return path

def build(out, parts):
    paths = [ttf(p) for p in parts]
    if len(paths) == 1:
        TTFont(paths[0]).save(f"{FONT}/{out}.ttf")
    else:
        Merger().merge(paths).save(f"{FONT}/{out}.ttf")

# Bangla subset first: its shaping tables and metrics lead
build("hind_regular", ["hind-siliguri-5", "hind-siliguri-4"])
build("hind_semibold", ["hind-siliguri-9", "hind-siliguri-8"])
build("kothakoli", ["fn-kothakoli-24"])
build("cormorant_semibold", ["cormorant-garamond-19"])
# money: serif Bangla figures, everything else from Hind Siliguri
for out, fig, latin in (("figures_regular", "tiro-bangla-1", "hind-siliguri-4"), ("figures_semibold", "noto-serif-bengali-17", "hind-siliguri-8")):
    try: build(out, [fig, latin])
    except Exception as e:
        print(out, "merge failed:", e); build(out, [fig])

icons = {}
for file, start in (("src/components/icon-paths.ts", "EXTRA_ICONS"), ("src/components/Icon.tsx", "const P")):
    src = open(file, encoding="utf-8").read()
    body = src[src.index(start):]
    body = body[:body.index("\n};")]
    for m in re.finditer(r'^\s*"?([\w-]+)"?:\s*\n?\s*"([Mm][^"]*)"', body, re.M):
        icons[m[1]] = m[2]
json.dump(icons, open(f"{ASSET}/icons.json", "w"), separators=(",", ":"))
print(len(icons), "icons;", sorted(os.listdir(FONT)))
