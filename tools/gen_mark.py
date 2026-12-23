#!/usr/bin/env python3
"""The game's name, drawn: heavy Archivo leaning like a ballpark jersey, the tail of the y thrown out under the rest of
the word as the courier's line and ending in the hook.  Writes assets/icons/skyhook.svg.

    python3 tools/gen_mark.py            (needs fonttools and brotli)
"""
import math, os, sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'assets/icons/skyhook.svg')
FONT = os.environ.get('FONT', os.path.join(ROOT, 'assets/fonts/Archivo-Variable.woff2'))
INK, PAPER, LINE = '#15171c', '#ffffff', '#ffc72c'
f = instantiateVariableFont(TTFont(FONT), {'wght': 900, 'wdth': 108})
gs, cmap, S = f.getGlyphSet(), f.getBestCmap(), 1000 / f['head'].unitsPerEm
LEAN, RISE, TRACK = math.tan(math.radians(9)), math.radians(-5), -34

letters, x, at = [], 0, {}
for i, ch in enumerate('Skyhook'):
    g = gs[cmap[ord(ch)]]
    p = SVGPathPen(gs, ntos=lambda v: f'{v:.0f}')
    g.draw(TransformPen(p, (S, 0, S * LEAN, -S, x, 0)))
    letters.append(p.getCommands())
    at[i] = x
    x += g.width * S + TRACK
W = x


def tail():
    """The line: out of the foot of the y, a swing under the word, up into a hook.  Two edges of a tapering stroke."""
    x0, y0 = at[2] + 40, 196
    pts = []

    def bez(a, b, c, d, n=40):
        for k in range(n):
            t, u = k / n, 1 - k / n
            pts.append(tuple(u**3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t**3 * d[i] for i in (0, 1)))

    e = W + 120
    bez((x0, y0), (x0 + 420, 420), (e - 900, 330), (e - 90, 176))
    bez((e - 90, 176), (e + 150, 128), (e + 216, -70), (e + 96, -168), 24)
    bez((e + 96, -168), (e + 60, -196), (e + 10, -200), (e - 34, -176), 10)
    L, R, n = [], [], len(pts)
    for i, (px, py) in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(n - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        m = math.hypot(dx, dy)
        t = i / (n - 1)
        w = 40 + 16 * math.sin(math.pi * min(1, t * 1.15)) - 10 * t
        L.append((px - dy / m * w, py + dx / m * w)); R.append((px + dy / m * w, py - dx / m * w))
    # the barb: the point, and the flick back inside it
    q = L + [(e - 58, -96), (e - 122, -206)] + R[::-1]
    return 'M' + 'L'.join(f'{a:.0f} {b:.0f}' for a, b in q) + 'Z'


c, s = math.cos(RISE), math.sin(RISE)
box = [(-60, -760), (W + 330, -760), (W + 330, 360), (-60, 360)]
r = [(a * c - b * s, a * s + b * c) for a, b in box]
x0, x1, y0, y1 = min(p[0] for p in r), max(p[0] for p in r), min(p[1] for p in r), max(p[1] for p in r)
word, line = ''.join(letters), tail()
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.0f} {y0:.0f} {x1-x0:.0f} {y1-y0:.0f}"><title>Skyhook</title><g transform="rotate({math.degrees(RISE):.1f})" stroke="{INK}" stroke-width="64" stroke-linejoin="round" paint-order="stroke"><path d="{line}" fill="{LINE}"/><path d="{word}" fill="{PAPER}"/></g></svg>
'''
open(OUT, 'w').write(svg)
print(OUT, len(svg), 'bytes', f'{x1-x0:.0f}x{y1-y0:.0f}')
