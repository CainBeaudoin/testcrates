#!/usr/bin/env python3
"""Cuts the demo's 20 products out of their white photo backgrounds and writes items.js."""
import json, os, re
from multiprocessing import Pool
from PIL import Image, ImageChops, ImageDraw, ImageFilter
os.chdir(os.path.dirname(os.path.abspath(__file__)))
ROOT = "../../"
PICK = [1, 2, 3, 6, 8, 10, 11, 14, 17, 18, 19, 21, 24, 26, 27, 29, 32, 33, 34, 36]
src = open(ROOT + "js/prizeDataCollectibles.js").read()
pool = re.findall(r'name: "(.*?)",\s*price: ([\d.]+),\s*rarity: "(\w+)".*?image: "(.*?)"', src, re.S)
KEY = (255, 0, 255)
# How far down the frame to look for closed-off background, where the default is too low.
POCKETS = {36: .3}


def cut_out(i):
    name, price, rarity, path = pool[i]
    im = Image.open(ROOT + path).convert("RGBA")
    pad = Image.new("RGB", (im.width + 2, im.height + 2), "white")
    pad.paste(im, (1, 1), im)
    w, h = pad.size
    fill = pad.copy()
    ImageDraw.floodfill(fill, (0, 0), KEY, thresh=26)
    px, fx = pad.load(), fill.load()
    # Floor shadows and the gap between the feet: pale and grey, low in the frame.
    light = Image.new("L", (w, h), 0); lx = light.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            pale = max(r, g, b) - min(r, g, b) < 16
            if fx[x, y] == KEY or (y > h * .74 and pale and min(r, g, b) > 150): lx[x, y] = 255
    ImageDraw.floodfill(light, (0, 0), 100)
    # Pockets of pure background closed off by the item (between legs).
    for y in range(int(h * POCKETS.get(i, .55)), h):
        for x in range(w):
            if lx[x, y] != 100 and min(px[x, y]) > 251: lx[x, y] = 100
    mask = light.point(lambda v: 0 if v == 100 else 255)
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(.7))
    cut = pad.convert("RGBA"); cut.putalpha(mask)
    cut = cut.crop(mask.point(lambda v: 255 if v > 128 else 0).getbbox())
    file = os.path.splitext(os.path.basename(path))[0] + ".webp"
    cut.save("../items/" + file, quality=88, method=6)
    return dict(name=name, price=int(float(price)), rarity=rarity, image=file, aspect=round(cut.width / cut.height, 4))


if __name__ == "__main__":
    os.makedirs("../items", exist_ok=True)
    with Pool(4) as p:
        out = p.map(cut_out, PICK, chunksize=1)
    open("../items.js", "w").write("// Written by source/items.py from js/prizeDataCollectibles.js\nexport const ITEMS = " + json.dumps(out, indent=2) + ";\n")
