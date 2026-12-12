#!/usr/bin/env python3
"""Builds the phone app icons from the logo masters in design/slink/. Needs Pillow (pip install pillow).
Run:  npm run icons -w @slink/phone

  icon.svg             copy of the master SVG
  icon-192/512.png     'any' icons: the rounded app tile
  icon-maskable-512    full-bleed indigo with the arch inside the safe zone (the OS applies its own mask)
  apple-touch-icon     180 px full-bleed indigo with the arch (iOS rounds it itself)
"""
import shutil
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
DESIGN = HERE.parents[2] / "design" / "slink"
OUT = HERE.parent / "public"
INDIGO = (0x12, 0x0B, 0x2E)


def full_bleed(size, arch_width_fraction):
    """Indigo square with the arch centred. Composited at 1024 px, then scaled down for crisp edges."""
    big = 1024
    canvas = Image.new("RGB", (big, big), INDIGO)
    arch = Image.open(DESIGN / "slink-arch.png").convert("RGBA")
    arch = arch.crop(arch.getchannel("A").getbbox())            # trim the margins so centring is exact
    w = round(big * arch_width_fraction)
    arch = arch.resize((w, round(arch.height * w / arch.width)), Image.LANCZOS)
    canvas.paste(arch, ((big - arch.width) // 2, (big - arch.height) // 2), arch)
    return canvas.resize((size, size), Image.LANCZOS)


shutil.copyfile(DESIGN / "slink-icon.svg", OUT / "icon.svg")
tile = Image.open(DESIGN / "slink-icon.png").convert("RGBA")
for size in (192, 512):
    tile.resize((size, size), Image.LANCZOS).save(OUT / f"icon-{size}.png", optimize=True)
# Maskable safe zone is the central circle of radius 40%. At 66% width the arch's corners sit at about 37%.
full_bleed(512, 0.66).save(OUT / "icon-maskable-512.png", optimize=True)
full_bleed(180, 0.62).save(OUT / "apple-touch-icon.png", optimize=True)
print("icons written to", OUT)
