#!/usr/bin/env python3
"""Builds the game's city data from raw NYC Open Data (see fetch_nyc_data.sh).

  python3 tools/build_city.py <raw_dir> assets/data [raw_street_dir]

World frame: metres, origin at the Empire State Building, rotated 29 deg so the
Manhattan street grid is axis aligned.  +x = crosstown east, -z = uptown, +y = up.

Outputs
  city.bin      building prisms bucketed into 256 m tiles (see writer below)
  world.json    land / park polygons, named buildings, projection metadata
  streets.json  street centrelines with names, widths and traffic direction
"""
import json, math, struct, sys, os, zlib

RAW = sys.argv[1] if len(sys.argv) > 1 else 'raw'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'assets/data'

LAT0, LON0 = 40.748441, -73.985664          # Empire State Building
ROT = math.radians(29.0)
M_LAT = 110574.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))
CR, SR = math.cos(ROT), math.sin(ROT)
TILE = 256.0
Q = 0.25                                      # vertex quantisation (m)
FT = 0.3048


def proj(lon, lat):
    e = (lon - LON0) * M_LON
    n = (lat - LAT0) * M_LAT
    u = e * CR - n * SR                       # crosstown (east +)
    v = e * SR + n * CR                       # uptown +
    return (u, -v)


# ---------------------------------------------------------------- geometry
def area2(p):
    s = 0.0
    for i in range(len(p)):
        x0, y0 = p[i]; x1, y1 = p[(i + 1) % len(p)]
        s += x0 * y1 - x1 * y0
    return s


def centroid(p):
    a = area2(p)
    if abs(a) < 1e-9:
        return (sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p))
    cx = cy = 0.0
    for i in range(len(p)):
        x0, y0 = p[i]; x1, y1 = p[(i + 1) % len(p)]
        c = x0 * y1 - x1 * y0
        cx += (x0 + x1) * c; cy += (y0 + y1) * c
    return (cx / (3 * a), cy / (3 * a))


def _dp(pts, tol):
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]; bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy)
        md, mi = -1.0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            if L < 1e-9:
                d = math.hypot(px - ax, py - ay)
            else:
                d = abs((px - ax) * dy - (py - ay) * dx) / L
            if d > md:
                md, mi = d, i
        if md > tol:
            keep[mi] = True
            stack.append((a, mi)); stack.append((mi, b))
    return [p for p, k in zip(pts, keep) if k]


def simplify_ring(ring, tol):
    """ring: closed list (first == last allowed). returns open ring."""
    if len(ring) > 1 and ring[0] == ring[-1]:
        ring = ring[:-1]
    if len(ring) < 4:
        return ring
    # split at the two mutually farthest-ish points so DP works on a closed ring
    i0 = 0
    far = max(range(len(ring)), key=lambda i: (ring[i][0] - ring[i0][0]) ** 2 + (ring[i][1] - ring[i0][1]) ** 2)
    a = _dp(ring[i0:far + 1], tol)
    b = _dp(ring[far:] + [ring[i0]], tol)
    out = a[:-1] + b[:-1]
    return out


def simplify_line(pts, tol):
    return _dp(pts, tol)


def point_in_poly(x, y, p):
    c = False
    j = len(p) - 1
    for i in range(len(p)):
        xi, yi = p[i]; xj, yj = p[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


def scaled(p, c, sx, sz):
    return [(c[0] + (x - c[0]) * sx, c[1] + (z - c[1]) * sz) for x, z in p]


def ngon(c, r, n=8):
    return [(c[0] + r * math.cos(2 * math.pi * i / n + math.pi / n),
             c[1] + r * math.sin(2 * math.pi * i / n + math.pi / n)) for i in range(n)]


# ---------------------------------------------------------------- landmarks
# The buildings that make the skyline New York's, built by hand.  A footprint carries one roof height per lot, so
# their setbacks, slopes and tapers are described here, and what no extruded outline can be (the Chrysler crown, the
# Empire State mast, the Radio City marquee, the Grand Central front, the statue in the harbour) is modelled in
# tools/blender/landmark_kit.py and placed from here (world.json 'marks', drawn by src/world/archparts.js).
# Each landmark is found by its building id (BIN); its parts are in metres from its footprint's centroid, x east,
# z south (the game's frame), turned by `rot` degrees (x towards z) when the building stands off the grid:
#   L(y0, y1)                  the lot's own outline
#   R(y0, y1, x0, x1, z0, z1)  a rectangle
#   O(y0, y1, r, x, z, n)      a regular polygon (an octagon unless n says otherwise)
#   P(y0, y1, pts)             any outline
#   T(y0, y1, bottom, top)     walls ruled from one outline up to another with as many corners, each top corner at
#                              its own height (x, z, y): drawn only, its shape felt through solid parts
#   M(piece, x, y, z, yaw)     a modelled piece (yaw in degrees, the way three.js turns about y)
# solid=True: felt (collisions, roofs, rope anchors) but not drawn, standing in for a modelled piece or a taper;
# st= the facade style of that part (style_for when the landmark gives none).
SOLID, LOFT = 64, 128             # flag bits over the style byte in city.bin


def L(y0, y1, **o): return dict(o, f='lot', y0=y0, y1=y1)
def R(y0, y1, x0, x1, z0, z1, **o): return dict(o, f='poly', y0=y0, y1=y1, pts=[(x0, z0), (x1, z0), (x1, z1), (x0, z1)])
def O(y0, y1, r, x=0.0, z=0.0, n=8, **o): return dict(o, f='poly', y0=y0, y1=y1, pts=ngon((x, z), r, n))
def P(y0, y1, pts, **o): return dict(o, f='poly', y0=y0, y1=y1, pts=pts)
def T(y0, y1, bottom, top, **o): return dict(o, f='loft', y0=y0, y1=y1, pts=bottom, top=top)
def M(piece, x, y, z, yaw=0.0): return dict(f='mark', piece=piece, x=x, y=y, z=z, yaw=yaw)


def box_steps(x, z, steps, y=0.0, **o):
    """Stacked squares (width, height) centred on (x, z): the solid stand-in for a stepped crown."""
    out = []
    for w, h in steps:
        out.append(R(y, y + h, x - w / 2, x + w / 2, z - w / 2, z + w / 2, solid=True, **o))
        y += h
    return out


def wtc_taper():
    # One World Trade: a 200 ft square that turns as it rises into a 145 ft square at 45 degrees, eight tall triangles
    # of glass.  The bottom keeps each square corner twice and the top each diamond corner twice, so the faces pair up:
    # one rising from each side of the square to a diamond corner, one hanging from each diamond side to a square corner.
    a, d, y0, y1 = 30.5, 31.25, 57.0, 417.0
    C = [(a, a), (-a, a), (-a, -a), (a, -a)]
    D = [(0, d), (-d, 0), (0, -d), (d, 0)]
    bottom = [C[0], C[1], C[1], C[2], C[2], C[3], C[3], C[0]]
    top = [(x, z, y1) for x, z in (D[0], D[0], D[1], D[1], D[2], D[2], D[3], D[3])]
    parts = [T(y0, y1, bottom, top)]
    n = 18
    for k in range(n):                      # felt as octagonal slabs, each its mid-height section
        t = (k + .5) / n
        sec = [(bx + (tx - bx) * t, bz + (tz - bz) * t) for (bx, bz), (tx, tz, _) in zip(bottom, top)]
        parts.append(P(y0 + (y1 - y0) * k / n, y0 + (y1 - y0) * (k + 1) / n, sec, solid=True))
    return parts


def citi_tower(cx, cz, h=23.95, y0=35.0, yn=279.0, ys=231.0):
    # Citigroup Center: a 157 ft square tower held 114 ft up on four columns at the middle of its sides and a core,
    # its crown sliced off at 45 degrees towards the south
    x0, x1, z0, z1 = cx - h, cx + h, cz - h, cz + h
    parts = [T(y0, yn, [(x0, z0), (x1, z0), (x1, z1), (x0, z1)], [(x0, z0, yn), (x1, z0, yn), (x1, z1, ys), (x0, z1, ys)], st=2),
             R(y0, ys, x0, x1, z0, z1, solid=True)]
    c = 3.65
    for sx, sz in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        px, pz = cx + sx * (h - c), cz + sz * (h - c)
        parts.append(R(0, y0, px - c, px + c, pz - c, pz + c, st=3))
    parts.append(R(0, y0, cx - 6, cx + 6, cz - 6, cz + 6, st=3))
    n = 6
    for k in range(n):                      # the slope, felt as steps
        ya, yb = ys + (yn - ys) * k / n, ys + (yn - ys) * (k + 1) / n
        zf = z0 + (z1 - z0) * (yn - (ya + yb) / 2) / (yn - ys)
        parts.append(R(ya, yb, x0, x1, z0, zf, solid=True))
    return parts


ESB = (4.3, -0.85)                    # the tower's centre on its lot
CHR = (2.6, 1.15)
WOOL = 14.2
W40 = (3.5, 2.5)                     # its tower on the main block, square to Wall and Pine Streets
STP = -52.0                           # St Patrick's west front
LANDMARKS = [
    dict(bin=1015862, name='Empire State Building', st=5, roof=381, parts=[
        L(0, 24),
        R(24, 90, ESB[0] - 46.4, ESB[0] + 46.4, ESB[1] - 25.45, ESB[1] + 25.45),
        R(90, 265, ESB[0] - 31, ESB[0] + 31, ESB[1] - 21, ESB[1] + 21),
        R(265, 300, ESB[0] - 27, ESB[0] + 27, ESB[1] - 18, ESB[1] + 18),
        R(300, 315, ESB[0] - 23, ESB[0] + 23, ESB[1] - 15, ESB[1] + 15),
        R(315, 320, ESB[0] - 19, ESB[0] + 19, ESB[1] - 12, ESB[1] + 12),
        M('esb_mast', ESB[0], 320, ESB[1]),
        R(320, 326, ESB[0] - 10, ESB[0] + 10, ESB[1] - 10, ESB[1] + 10, solid=True),
        O(326, 368, 6.8, *ESB, solid=True), O(368, 381, 3.6, *ESB, solid=True), O(381, 443, 0.8, *ESB, solid=True)]),
    dict(bin=1036156, name='Chrysler Building', st=5, roof=282, parts=[
        L(0, 60),
        R(60, 120, CHR[0] - 24, CHR[0] + 24, CHR[1] - 24, CHR[1] + 24),
        R(120, 200, CHR[0] - 18, CHR[0] + 18, CHR[1] - 18, CHR[1] + 18),
        R(200, 238, CHR[0] - 16, CHR[0] + 16, CHR[1] - 16, CHR[1] + 16),
        M('chrysler_crown', CHR[0], 238, CHR[1]),
        *box_steps(*CHR, [(30, 10.5), (26.4, 4.7), (22.8, 4.8), (19.2, 4.7), (15.6, 4.8), (12, 4.7), (8.4, 4.7)], y=238),
        O(276.9, 319, 1.2, *CHR, solid=True)]),
    dict(bin=1088469, name='One World Trade Center', st=2, roof=417, parts=[
        L(0, 57), *wtc_taper(), M('wtc_spire', 0, 417, 0),
        O(417, 425, 4.5, solid=True), O(425, 541, 1.0, solid=True)]),
    # the slab with its sheer east face over the plaza, stepping back on its long sides; the annex to Sixth Avenue
    dict(bin=1076262, name='Rockefeller Center', roof=259, parts=[
        L(0, 22), R(22, 70, -60, -20, -28, 28),
        R(22, 100, -20, 79, -25, 25), R(100, 165, -12, 79, -22, 22), R(165, 215, -4, 79, -19, 19), R(215, 259, 6, 79, -15.5, 15.5)]),
    dict(bin=1083861, name=None, parts=[L(0, 123.7)], marks=[
        M('radiocity_marquee', -18.9, 0, 30.35), M('radiocity_sign', -18.9, 0, 30.35)]),
    dict(bin=1083862, name='Radio City Music Hall', parts=None),
    dict(bin=1036474, name='Citigroup Center', st=3, roof=279, parts=[
        P(0, 25, [(-14.8, -26.5), (60.8, -26.9), (60.9, 3.9), (32.4, 4.0), (32.5, 33.8), (1.2, 33.9), (1.2, 31.7), (-14.8, 31.8)]),
        P(0, 20, [(-45.1, -10.1), (-57.0, -10.0), (-62.7, -14.6), (-62.7, -25.0), (-60.3, -27.1), (-45.1, -27.2)]),
        *citi_tower(-38.75, -3.05)]),
    dict(bin=1036465, name='Seagram Building', st=2, roof=157, parts=[
        R(0, 157, -32.8, -6.1, -21.5, 21.5), R(0, 150, -6.1, 2.1, -13.2, 13.2), R(0, 40, 2.1, 27.6, -30.0, 30.0)]),
    dict(bin=1083875, name='United Nations Secretariat', st=2, roof=154, parts=[L(0, 154)]),
    dict(bin=1016278, name='Flatiron Building', st=0, roof=87, parts=[L(0, 87)]),
    dict(bin=1085630, name='MetLife Building', st=1, roof=246, parts=[
        L(0, 40), P(40, 246, [(44, -8), (44, 8), (30, 21), (-30, 21), (-44, 8), (-44, -8), (-30, -21), (30, -21)])]),
    dict(bin=1035381, name='Grand Central Terminal', st=5, parts=[
        L(0, 33), R(33, 40, -26, 26, -35, 18), M('gct_facade', 0.05, 0, 43.8)]),
    dict(bin=1081150, name='St. Patrick\'s Cathedral', st=5, parts=[
        L(0, 22),
        P(22, 33, [(-41.6, -8), (-1.7, -8), (-1.7, -23), (14.3, -23), (14.3, -8), (42.6, -8), (42.6, 8), (14.3, 8),
                   (14.3, 23), (-1.7, 23), (-1.7, 8), (-41.6, 8)]),
        M('stpat_front', STP, 0, 0.3), M('stpat_roof', STP, 0, 0.3),
        *[q for s in (-1, 1) for q in (
            R(22, 48, STP - 0.6, STP + 10.5, min(8.8 * s, 19.3 * s) + .3, max(8.8 * s, 19.3 * s) + .3, solid=True),
            O(48, 60, 4.75, STP + 5.0, 14.05 * s + .3, solid=True), O(60, 80, 3.0, STP + 5.0, 14.05 * s + .3, solid=True),
            O(80, 100, 1.2, STP + 5.0, 14.05 * s + .3, solid=True))],
        R(33, 38, -41.6, 42.6, -5.5, 6.1, solid=True), R(38, 43, -41.6, 42.6, -2.2, 2.8, solid=True),
        R(33, 38, -0.2, 12.8, -20.7, 21.3, solid=True), R(38, 43, 3.4, 9.2, -20.7, 21.3, solid=True),
        O(43, 60, 0.7, STP + 58.4, 0.3, solid=True)]),
    dict(bin=1016741, name='MetLife Tower', st=0, roof=213, parts=[
        L(0, 160), M('metlife_top', 0.2, 160, 0),
        *[M('clock_face', x, 104, z, yaw) for x, z, yaw in ((0.2, 11.15, 0), (0.2, -11.15, 180), (13.4, 0, 90), (-13.2, 0, -90))],
        R(160, 168, -12.75, 13.15, -10.85, 10.85, solid=True),
        *box_steps(0.2, 0, [(20, 8), (14, 8), (8, 8)], y=168), O(192, 206, 2.6, 0.2, 0, solid=True),
        O(206, 213, 0.6, 0.2, 0, solid=True)]),
    dict(bin=1016880, name='New York Life Building', st=0, roof=143, parts=[
        L(0, 95), R(95, 112, -50, 50, -24, 24), R(112, 128, -32, 32, -20, 20), R(128, 143, -15, 15, -15, 15),
        M('nylife_pyramid', 0, 143, 0), *box_steps(0, 0, [(30, 3), (24, 9), (16, 9), (9, 9), (4, 6)], y=143),
        O(179, 187, 0.4, solid=True)]),
    dict(bin=1001018, name='40 Wall Street', st=0, rot='edge', roof=246, parts=[
        L(0, 110), R(110, 175, W40[0] - 19, W40[0] + 19, W40[1] - 23, W40[1] + 23),
        R(175, 215, W40[0] - 16, W40[0] + 16, W40[1] - 17, W40[1] + 17), R(215, 246, W40[0] - 14, W40[0] + 14, W40[1] - 14, W40[1] + 14),
        M('wall40_top', W40[0], 246, W40[1]), *box_steps(*W40, [(27, 7), (19, 7), (11, 7), (5, 5)], y=246),
        O(272, 283, 0.4, *W40, solid=True)]),
    dict(bin=1087167, name='Woolworth Building', st=0, rot='edge', roof=200, parts=[
        L(0, 112), R(112, 182, 1.4, 27.0, -12.8, 12.8), R(182, 200, 3.4, 25.0, -10.8, 10.8),
        M('woolworth_crown', WOOL, 200, 0), *box_steps(WOOL, 0, [(21.6, 10), (16.4, 7), (13, 8), (8, 8), (5, 5)], y=200),
        O(238, 241, 0.4, WOOL, 0, solid=True)]),
    dict(bin=1088400, name='Washington Square Arch', rot='edge', parts=[
        R(0, 14.35, -9.7, -4.55, -3.55, 3.55, solid=True), R(0, 14.35, 4.55, 9.7, -3.55, 3.55, solid=True),
        R(14.35, 23.5, -9.7, 9.7, -3.55, 3.55, solid=True), M('wsq_arch', 0, 0, 0)]),
    # the spine arches from 12 m at the ends to 29 m mid-length; the wings are only drawn
    dict(bin=1089309, name='Oculus', rot='pca', parts=[
        L(0, 12, solid=True), R(12, 20, -46, 46, -10, 10, solid=True), R(20, 26, -36, 36, -6, 6, solid=True),
        R(26, 29, -22, 22, -3, 3, solid=True), M('oculus', 0, 0, 0)]),
    # the statue faces south-east (compass 135, 106 on the grid), down the harbour to the Narrows
    dict(bin=1000002, name='Statue of Liberty', st=5, parts=[
        L(0, 8), M('liberty', 0, 8, 0, 74),
        R(8, 20, -14, 14, -14, 14, solid=True), R(20, 47, -9.5, 9.5, -9.5, 9.5, solid=True),
        O(47, 85, 4.0, solid=True), O(85, 93, 1.2, solid=True)]),
]


def lot_angle(poly, how):
    """The angle (degrees, x towards z) a lot stands off the grid: its longest side's, or its principal axis's."""
    if how == 'pca':
        c = centroid(poly)
        sxx = sum((x - c[0]) ** 2 for x, z in poly)
        szz = sum((z - c[1]) ** 2 for x, z in poly)
        sxz = sum((x - c[0]) * (z - c[1]) for x, z in poly)
        return math.degrees(.5 * math.atan2(2 * sxz, sxx - szz))
    best = max(range(len(poly)), key=lambda i: math.dist(poly[i], poly[(i + 1) % len(poly)]))
    (ax, az), (bx, bz) = poly[best], poly[(best + 1) % len(poly)]
    a = math.degrees(math.atan2(bz - az, bx - ax))
    return (a + 45) % 90 - 45


# (name, lat, lon, spire top (m) or 0, tower scale or 0) – light touch fixes
LANDMARK_SPIRES = [
    ('One Vanderbilt', 40.75300, -73.97870, 427, 0),
    ('Bank of America Tower', 40.75560, -73.98450, 366, 0),
    ('New York Times Building', 40.75615, -73.99010, 319, 0),
    ('Conde Nast Building', 40.75590, -73.98600, 341, 0),
    ('30 Hudson Yards', 40.75385, -74.00090, 387, 0),
]

# Real landmark names missing from the footprint 'name' column, attached to the
# tallest prism near the coordinate so the HUD / postcards can label them.
EXTRA_NAMES = [
    ('Central Park Tower', 40.76620, -73.98090), ('111 West 57th Street', 40.76470, -73.97760),
    ('432 Park Avenue', 40.76170, -73.97190), ('One Vanderbilt', 40.75300, -73.97870),
    ('30 Hudson Yards', 40.75385, -74.00090), ('Flatiron Building', 40.74106, -73.98970),
    ('Rockefeller Center', 40.75890, -73.97940), ('MetLife Building', 40.75340, -73.97680),
    ('Woolworth Building', 40.71230, -74.00810), ('New York Times Building', 40.75615, -73.99010),
    ('One57', 40.76540, -73.97900), ('8 Spruce Street', 40.71090, -74.00560),
    ('56 Leonard Street', 40.71770, -74.00640), ('40 Wall Street', 40.70700, -74.00970),
    ('70 Pine Street', 40.70660, -74.00770), ('Hearst Tower', 40.76670, -73.98370),
    ('United Nations Secretariat', 40.74890, -73.96800), ('The Dakota', 40.77650, -73.97620),
    ('Guggenheim Museum', 40.78300, -73.95900), ('Metropolitan Museum of Art', 40.77940, -73.96320),
    ('Madison Square Garden', 40.75050, -73.99340), ('Grand Central Terminal', 40.75270, -73.97720),
    ('New York Public Library', 40.75320, -73.98220), ('The Plaza Hotel', 40.76450, -73.97450),
    ('American Museum of Natural History', 40.78130, -73.97400), ('The Vessel', 40.75380, -74.00220),
    ('Riverside Church', 40.81180, -73.96310), ('The Cloisters', 40.86490, -73.93170),
    ('Apollo Theater', 40.81000, -73.95000), ('Cathedral of St. John the Divine', 40.80380, -73.96190),
    ('St. Patrick\'s Cathedral', 40.75850, -73.97600), ('Trump Tower', 40.76240, -73.97380),
    ('Citigroup Center', 40.75850, -73.97030), ('Seagram Building', 40.75840, -73.97220),
    ('Waldorf Astoria', 40.75650, -73.97350), ('3 World Trade Center', 40.71090, -74.01160),
    ('Brookfield Place', 40.71300, -74.01560), ('New York Stock Exchange', 40.70690, -74.01120),
    ('Federal Hall', 40.70730, -74.01020), ('Trinity Church', 40.70810, -74.01210),
    ('City Hall', 40.71280, -74.00600), ('Manhattan Municipal Building', 40.71300, -74.00380),
    ('Whitney Museum', 40.73960, -74.00890), ('Chelsea Market', 40.74240, -74.00620),
    ('Javits Center', 40.75780, -74.00260), ('Lincoln Center', 40.77250, -73.98350),
    ('Columbia University Low Library', 40.80830, -73.96190), ('Grant\'s Tomb', 40.81340, -73.96310),
    ('Yankee Stadium View / Polo Grounds Towers', 40.83050, -73.93700),
    ('New Museum', 40.72230, -73.99290), ('Cooper Union', 40.72930, -73.99060),
    ('Con Edison Building', 40.73400, -73.98830), ('MetLife Tower', 40.74130, -73.98740),
    ('New York Life Building', 40.74290, -73.98570), ('One Times Square', 40.75640, -73.98650),
    ('Carnegie Hall', 40.76510, -73.97990), ('Museum of Modern Art', 40.76140, -73.97760),
    ('Radio City Music Hall', 40.75990, -73.97990), ('Port Authority Bus Terminal', 40.75690, -73.99090),
    ('Stuyvesant Town', 40.73170, -73.97780), ('Bellevue Hospital', 40.73900, -73.97530),
    ('Roosevelt Island Tramway', 40.76130, -73.96430), ('Gracie Mansion', 40.77610, -73.94310),
    ('Mount Sinai Hospital', 40.79000, -73.95300), ('City College Shepard Hall', 40.81950, -73.95000),
    ('George Washington Bridge Bus Station', 40.84890, -73.93880), ('Little Red Lighthouse', 40.85020, -73.94690),
    ('Dyckman Farmhouse', 40.86740, -73.92280), ('Castle Clinton', 40.70350, -74.01680),
    ('Staten Island Ferry Terminal', 40.70130, -74.01310), ('South Street Seaport', 40.70610, -74.00300),
    ('Oculus', 40.71140, -74.01130), ('Washington Square Arch', 40.73110, -73.99710),
    ('Jefferson Market Library', 40.73470, -73.99910), ('Hotel Chelsea', 40.74430, -73.99690),
    ('Macy\'s Herald Square', 40.75080, -73.98890), ('Bloomingdale\'s', 40.76220, -73.96720),
    ('Bryant Park Hotel (American Radiator Building)', 40.75270, -73.98420),
    ('General Electric Building', 40.75720, -73.97230), ('Lever House', 40.75960, -73.97270),
    ('Lipstick Building', 40.75790, -73.96890), ('Tudor City', 40.74880, -73.97130),
    ('Essex Crossing', 40.71800, -73.98800), ('One Manhattan Square', 40.71080, -73.99140),
]


def style_for(year, h):
    if year and year < 1945:
        return 0            # prewar masonry
    if year and year < 1980:
        return 1            # mid-century concrete / brick
    if h > 38:
        return 2            # modern glass
    return 3                # modern low-rise


def generic_tiers(poly, h, year, area):
    """Returns list of (poly, y0, y1) approximating NYC zoning massing."""
    c = centroid(poly)
    if year and year < 1962 and h >= 70 and area >= 520:
        # 1916 zoning "wedding cake"
        t = [(0, .52, 1.0), (.52, .72, .80), (.72, .88, .60), (.88, 1.0, .40)]
        return [(poly if s == 1.0 else scaled(poly, c, s, s), a * h, b * h) for a, b, s in t]
    if h >= 150 and area >= 3000:
        # tower on a podium
        pod = min(34.0, .16 * h)
        target = max(1500.0, min(3400.0, area * .5))
        s = min(.86, math.sqrt(target / area))
        return [(poly, 0, pod), (scaled(poly, c, s, s), pod, h)]
    return [(poly, 0, h)]


# ---------------------------------------------------------------- load raw
def load_buildings():
    out = []
    for off in (0, 12000, 24000, 36000, 48000):
        fn = os.path.join(RAW, 'bld_%d.json' % off)
        if os.path.exists(fn):
            out += json.load(open(fn))
    return out


print('loading…')
raw = load_buildings()
print('  buildings', len(raw))

blds = []
for r in raw:
    try:
        h = float(r.get('height_roof') or 0) * FT
    except ValueError:
        h = 0
    fc = int(float(r.get('feature_code') or 2100))
    if fc == 2110:
        continue                            # skybridges
    if h < 2.6:
        continue
    g = r['the_geom']
    polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    year = int(float(r.get('construction_year') or 0))
    for pg in polys:
        ring = [proj(lon, lat) for lon, lat in pg[0]]
        tol = 0.7 if h < 60 else 0.5
        ring = simplify_ring(ring, tol)
        while len(ring) > 60:
            tol *= 1.6
            ring = simplify_ring(ring, tol)
        if len(ring) < 3:
            continue
        a = area2(ring) / 2
        if abs(a) < 14:
            continue
        if a < 0:
            ring.reverse()                   # consistent winding (CCW in x,z)
        try:
            bbl = int(float(r.get('mappluto_bbl') or r.get('base_bbl') or 0))
        except ValueError:
            bbl = 0
        blds.append({'poly': ring, 'h': h, 'year': year, 'area': abs(a), 'name': r.get('name'),
                     'bin': int(float(r.get('bin') or 0)), 'bbl': bbl, 'c': centroid(ring)})
print('  kept', len(blds))


def find_near(lat, lon, rad=90.0, tallest=True):
    x, z = proj(lon, lat)
    best = None
    for b in blds:
        d = math.hypot(b['c'][0] - x, b['c'][1] - z)
        inside = point_in_poly(x, z, b['poly'])
        if d < rad or inside:
            key = (b['h'] if tallest else -d) + (1000 if inside and not tallest else 0)
            if best is None or key > best[0]:
                best = (key, b)
    return best[1] if best else None


by_bin = {}
for b in blds:
    by_bin.setdefault(b['bin'], []).append(b)
for lm in LANDMARKS:
    cand = by_bin.get(lm['bin'])
    if not cand:
        print('  !! landmark not found', lm['name'], lm['bin']); continue
    b = max(cand, key=lambda q: q['area'])
    b['lm'] = lm
    if lm['name']:
        b['name'] = lm['name']
    print('  landmark', lm['name'] or lm['bin'], 'h %.0f area %.0f' % (b['h'], b['area']))
for name, lat, lon, top, _ in LANDMARK_SPIRES:
    b = find_near(lat, lon)
    if not b or b.get('lm'):
        print('  !! spire target not found', name); continue
    b['name'] = name
    if top > b['h'] + 4:
        b['spire'] = top
    print('  spire', name, 'bin', b['bin'], 'h %.0f -> %.0f' % (b['h'], top))
lm_names = {lm['name'] for lm in LANDMARKS}
for name, lat, lon in EXTRA_NAMES:
    low = name in ('Grand Central Terminal', 'New York Public Library', 'The Vessel', 'Federal Hall', 'Trinity Church',
                   'City Hall', 'Castle Clinton', 'Washington Square Arch', 'Gracie Mansion', 'Dyckman Farmhouse',
                   'Little Red Lighthouse', 'Grant\'s Tomb', 'Oculus', 'Guggenheim Museum', 'Apollo Theater',
                   'Jefferson Market Library', 'Carnegie Hall', 'Radio City Music Hall', 'Madison Square Garden',
                   'Metropolitan Museum of Art', 'American Museum of Natural History', 'St. Patrick\'s Cathedral',
                   'New York Stock Exchange', 'The Cloisters', 'Whitney Museum', 'Chelsea Market', 'Javits Center',
                   'Lincoln Center', 'Columbia University Low Library', 'Museum of Modern Art', 'Macy\'s Herald Square',
                   'South Street Seaport', 'Staten Island Ferry Terminal', 'Cooper Union', 'New Museum', 'Hotel Chelsea',
                   'Lever House', 'The Dakota', 'The Plaza Hotel', 'Bloomingdale\'s', 'Port Authority Bus Terminal')
    b = find_near(lat, lon, 60.0 if low else 90.0, tallest=not low)
    if b and not b.get('lm') and name not in lm_names:
        b['name'] = name

# ---------------------------------------------------------------- prisms
prisms = []      # (poly, y0, y1, style, seed, building index, flags (SOLID, LOFT), a loft's top corners (x, z, y))
named = []
marks = []       # the modelled landmark pieces: [piece, x, y, z, yaw (radians, as three.js turns about y)]


def landmark(b, bi, seed, st, parts=True):
    """A hand-built landmark's prisms and pieces; returns its highest point."""
    lm, c = b['lm'], b['c']
    rot = lm.get('rot', 0)
    th = math.radians(lot_angle(b['poly'], rot) if isinstance(rot, str) else rot)
    cs, sn = math.cos(th), math.sin(th)

    def W(x, z):
        return (c[0] + x * cs - z * sn, c[1] + x * sn + z * cs)
    top, roof = 0.0, 0.0
    for q in ((lm['parts'] or []) if parts else []) + lm.get('marks', []):
        if q['f'] == 'mark':
            wx, wz = W(q['x'], q['z'])
            marks.append([q['piece'], round(wx, 2), round(q['y'], 2), round(wz, 2), round(math.radians(q['yaw']) - th, 4)])
            continue
        flags = SOLID if q.get('solid') else 0
        if q['f'] == 'lot':
            poly, tp = b['poly'], None
        else:
            poly = [W(x, z) for x, z in q['pts']]
            tp = [W(x, z) + (y,) for x, z, y in q['top']] if q['f'] == 'loft' else None
        y1 = max(t[2] for t in tp) if tp else q['y1']
        if tp:
            flags |= LOFT
        if area2(poly) < 0:
            poly, tp = poly[::-1], tp[::-1] if tp else None
        prisms.append((poly, q['y0'], y1, q.get('st', lm.get('st', st)), seed, bi, flags, tp))
        top = max(top, y1)
        if not flags & SOLID:
            roof = max(roof, y1)
    b['top'] = lm.get('roof', roof or b['h'])
    return top


for bi, b in enumerate(blds):
    seed = (b['bin'] * 2654435761) & 0xFFFF
    st = style_for(b['year'], b['h'])
    c = b['c']
    top = b['h']
    if b.get('lm') and b['lm']['parts'] is not None:
        top = landmark(b, bi, seed, st)
    else:
        for p, y0, y1 in generic_tiers(b['poly'], b['h'], b['year'], b['area']):
            prisms.append((p, y0, y1, st, seed, bi, 0, None))
        if b.get('spire'):
            r = max(1.0, min(2.2, math.sqrt(b['area']) * .03))
            prisms.append((ngon(c, r * 2.2), b['h'], b['h'] + (b['spire'] - b['h']) * .3, 4, seed, bi, 0, None))
            prisms.append((ngon(c, r), b['h'] + (b['spire'] - b['h']) * .3, b['spire'], 4, seed, bi, 0, None))
            top = b['spire']
        if b.get('lm'):
            landmark(b, bi, seed, st, parts=False)
            b.pop('top', None)
    if b.get('name'):
        named.append({'n': b['name'].strip(), 'x': round(c[0], 1), 'z': round(c[1], 1), 'h': round(top, 1)})
print('  prisms', len(prisms), 'named', len(named), 'landmark pieces', len(marks))

# ---------------------------------------------------------------- land + parks
boro = json.load(open(os.path.join(RAW, 'boro.geojson')))
land = []        # {'m':1 if manhattan, 'p':[x,z,...]}
man_polys = []
XMIN, XMAX, ZMIN, ZMAX = -6500, 7500, -18500, 9500
for f in boro['features']:
    name = f['properties']['boroname']
    isman = name == 'Manhattan'
    for pg in f['geometry']['coordinates']:
        ring = [proj(lon, lat) for lon, lat in pg[0]]
        xs = [p[0] for p in ring]; zs = [p[1] for p in ring]
        if max(xs) < XMIN or min(xs) > XMAX or max(zs) < ZMIN or min(zs) > ZMAX:
            continue
        ring = simplify_ring(ring, 2.5 if isman else 14.0)
        if len(ring) < 3 or abs(area2(ring)) / 2 < (300 if isman else 20000):
            continue
        if area2(ring) < 0:
            ring.reverse()
        if isman:
            man_polys.append(ring)
        land.append({'m': 1 if isman else 0, 'b': name, 'p': [round(v, 1) for pt in ring for v in pt]})
# approximate New Jersey shoreline of the Hudson (hand traced, not in NYC data)
NJ = [(40.640, -74.085), (40.655, -74.075), (40.672, -74.066), (40.690, -74.052), (40.708, -74.040), (40.716, -74.0325),
      (40.727, -74.030), (40.737, -74.0270), (40.748, -74.0235), (40.760, -74.0190), (40.770, -74.0120),
      (40.785, -74.0030), (40.800, -73.9930), (40.820, -73.9780), (40.840, -73.9670), (40.852, -73.9605),
      (40.880, -73.9420), (40.910, -73.9250), (40.960, -73.9100), (40.960, -74.080), (40.800, -74.140), (40.640, -74.180)]
ring = [proj(lon, lat) for lat, lon in NJ]
if area2(ring) < 0:
    ring.reverse()
land.append({'m': 0, 'b': 'New Jersey', 'p': [round(v, 1) for pt in ring for v in pt]})
print('land polys', len(land), 'manhattan rings', len(man_polys))


def in_manhattan(x, z):
    return any(point_in_poly(x, z, p) for p in man_polys)


parks = []
pk = json.load(open(os.path.join(RAW, 'parks.geojson')))
for f in pk['features']:
    pr = f['properties']
    acres = float(pr.get('acres') or 0)
    if acres < 0.35 or not f.get('geometry'):
        continue
    if pr.get('typecategory') in ('Buildings/Institutions', 'Managed Sites', 'Parkway', 'Mall', 'Strip'):
        continue
    for pg in f['geometry']['coordinates']:
        ring = [proj(lon, lat) for lon, lat in pg[0]]
        ring = simplify_ring(ring, 2.0 if acres < 30 else 3.5)
        if len(ring) < 3 or abs(area2(ring)) / 2 < 900:
            continue
        if area2(ring) < 0:
            ring.reverse()
        parks.append({'n': pr.get('signname') or 'Park', 'a': round(abs(area2(ring)) / 2),
                      'p': [round(v, 1) for pt in ring for v in pt]})
print('parks', len(parks))

world = {'origin': {'lat': LAT0, 'lon': LON0, 'rotDeg': 29.0, 'mLat': M_LAT, 'mLon': M_LON},
         'land': land, 'parks': parks, 'named': named, 'marks': marks}
s = json.dumps(world, separators=(',', ':'))
open(os.path.join(OUT, 'world.json'), 'w').write(s)
print('world.json %.2f MB' % (len(s) / 1e6))

# ---------------------------------------------------------------- streets
ORD = {'1': 'st', '2': 'nd', '3': 'rd'}


def nice_name(n):
    if not n:
        return ''
    words = n.strip().split()
    out = []
    for w in words:
        if w.isdigit():
            suf = 'th' if (len(w) > 1 and w[-2] == '1') else ORD.get(w[-1], 'th')
            out.append(w + suf)
        elif w in ('ST', 'AVE', 'PL', 'RD', 'DR', 'BLVD', 'PKWY', 'SQ', 'CT', 'LN', 'TER', 'PLZ', 'EXPY', 'HWY', 'CIR',
                   'BRG', 'TUNL'):
            out.append({'ST': 'St', 'AVE': 'Ave', 'PL': 'Pl', 'RD': 'Rd', 'DR': 'Dr', 'BLVD': 'Blvd', 'PKWY': 'Pkwy',
                        'SQ': 'Sq', 'CT': 'Ct', 'LN': 'Ln', 'TER': 'Ter', 'PLZ': 'Plaza', 'EXPY': 'Expy', 'HWY': 'Hwy',
                        'CIR': 'Circle', 'BRG': 'Bridge', 'TUNL': 'Tunnel'}[w])
        elif w in ('E', 'W', 'N', 'S', 'FDR'):
            out.append(w)
        elif w in ('OF', 'THE', 'AND'):
            out.append(w.lower())
        else:
            out.append(w.capitalize())
    return ' '.join(out)


st = json.load(open(os.path.join(RAW, 'streets.json')))
names = []
name_ix = {}
segs = []
for r in st:
    rw = r.get('rw_type')
    if rw not in ('1', '2', '3', '9'):
        continue
    g = r.get('the_geom')
    if not g:
        continue
    lines = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
    for ln in lines:
        pts = [proj(lon, lat) for lon, lat in ln]
        if len(pts) < 2:
            continue
        mid = pts[len(pts) // 2]
        if rw == '3' and not (in_manhattan(*pts[0]) and in_manhattan(*pts[-1])):
            continue                          # river crossings are not built yet
        if not in_manhattan(*mid):
            continue
        pts = simplify_line(pts, 0.6)
        nm = nice_name(r.get('stname_label'))
        if nm not in name_ix:
            name_ix[nm] = len(names); names.append(nm)
        try:
            w = float(r.get('streetwidth') or 30) * FT
        except ValueError:
            w = 9.0
        w = max(5.0, min(40.0, w))
        d = {'FT': 1, 'TF': 2, 'TW': 3, 'NV': 0}.get(r.get('trafdir'), 0)
        segs.append([name_ix[nm], round(w, 1), d, int(rw)] + [round(v * 2) for p in pts for v in p])
s = json.dumps({'names': names, 'unit': 0.5, 'segs': segs}, separators=(',', ':'))
open(os.path.join(OUT, 'streets.json'), 'w').write(s)
print('streets.json %.2f MB segs %d names %d' % (len(s) / 1e6, len(segs), len(names)))


# ---------------------------------------------------------------- what each building is, and its ground floor
RAW_STREET = sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(os.path.abspath(RAW)), 'raw_street')
info = [(0, 0, 0, 0)] * len(blds)
spans = {}
if os.path.isdir(RAW_STREET):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from lots import Lots, WORDS, CATS
    print('lots…')
    road = [([(seg[k] / 2, seg[k + 1] / 2) for k in range(4, len(seg), 2)], seg[1], seg[3]) for seg in segs if seg[3] == 1]
    lots = Lots(RAW_STREET, proj, blds, road)
    info = [lots.info(b) for b in blds]
    grounds = {}
    for pi, p in enumerate(prisms):
        if p[1] < 0.5 and not p[6]:
            grounds.setdefault(p[5], []).append((pi, p[0]))
    for bi, b in enumerate(blds):
        lots.layout(b, grounds.get(bi, []))
    lotF = {}
    for b in blds:
        if b.get('bbl'):
            lotF[b['bbl']] = lotF.get(b['bbl'], 0.0) + b['F']
    for b in blds:
        b['lotF'] = lotF.get(b.get('bbl'), 0.0)
    lots.assign_pois()
    for b in blds:
        spans.update(lots.spans(b))
    # the real number of floors, as the height of one: a tall shop floor at the street, the rest shared evenly
    STORE = set(range(1, 28)) | {32, 33}
    for bi, b in enumerate(blds):
        cls_, floors, yr, ft = info[bi]
        top = b.get('top', b['h'])
        fh = 0.0
        if floors >= 2:
            shop = any(sp[1] in STORE for pi, _ in grounds.get(bi, []) for sp in spans.get(pi, []))
            fh = (top - 4.4) / (floors - 1) if shop else top / floors
        info[bi] = (cls_, int(round(fh / 0.025)) if 2.5 <= fh <= 6.3 else 0, yr, ft)
    st_ = lots.stats
    print('  pluto matched %d of %d buildings; shops placed %d, registry storefronts %d, estimated %d; spans %d; '
          'street frontage %.0f km' % (st_['pluto'], len(blds), st_['poi'], st_['reg'], st_['est'], st_['spans'],
                                        st_['frontage_m'] / 1000))
    s_ = json.dumps({'cats': CATS, 'words': WORDS}, separators=(',', ':'))
    open(os.path.join(OUT, 'shops.json'), 'w').write(s_)
    print('shops.json %d words' % len(WORDS))
else:
    print('  (no %s: buildings carry no lot data)' % RAW_STREET)

# ---------------------------------------------------------------- city.bin
# header  : 'NYC2' f32 tile f32 q u32 tileCount
# index   : tileCount x (i16 tx, i16 tz, u32 byteOffset, u32 prismCount)
# prism   : u8 nverts, u8 style (+ 64 felt only, not drawn; + 128 lofted, drawn only), u16 y0 (dm), u16 y1 (dm), u16 seed,
#           u8 class letter (1 = A .. 26 = Z, 0 unknown), u8 floor height (2.5 cm, 0 unknown), u8 year - 1800 (0 unknown),
#           u8 feature bits (lots.py),
#           nverts x (i16 x, i16 z) in q units from tile origin,
#           lofted only: nverts x (i16 x, i16 z, u16 y (dm)), the top corner over each bottom one,
#           u8 span count, spans x (u8 edge, u8 category, u8 sign word, u8 variant, u16 u0 (dm), u16 u1 (dm))
tiles = {}
for pi, p in enumerate(prisms):
    c = centroid(p[0])
    key = (int(math.floor(c[0] / TILE)), int(math.floor(c[1] / TILE)))
    tiles.setdefault(key, []).append(pi)
body = bytearray()
index = []
nverts = 0
nspans = 0
for key in sorted(tiles):
    off = len(body)
    ox, oz = key[0] * TILE, key[1] * TILE
    lst = sorted(tiles[key], key=lambda i: -prisms[i][2])        # tallest first (lets the LOD mesh stop early)
    for pi in lst:
        poly, y0, y1, st, seed, bi, flags, tp = prisms[pi]
        n = len(poly)
        body += struct.pack('<BBHHH', n, st | flags, int(round(y0 * 10)), min(65535, int(round(y1 * 10))), seed)
        body += struct.pack('<BBBB', *info[bi])
        for x, z in poly:
            body += struct.pack('<hh', int(round((x - ox) / Q)), int(round((z - oz) / Q)))
        for x, z, y in tp or []:
            body += struct.pack('<hhH', int(round((x - ox) / Q)), int(round((z - oz) / Q)), int(round(y * 10)))
        sp = spans.get(pi, [])[:255] if not flags else []
        body += struct.pack('<B', len(sp))
        for e, cat, word, var, u0, u1 in sp:
            body += struct.pack('<BBBBHH', e, cat, word, var, int(round(u0 * 10)), int(round(u1 * 10)))
        nverts += n
        nspans += len(sp)
    index.append((key[0], key[1], off, len(lst)))
head = b'NYC2' + struct.pack('<ffI', TILE, Q, len(index))
idx = b''.join(struct.pack('<hhII', *i) for i in index)
os.makedirs(OUT, exist_ok=True)
blob = head + idx + bytes(body)
open(os.path.join(OUT, 'city.bin'), 'wb').write(blob)
print('city.bin %.2f MB (gzip %.2f MB) tiles %d verts %d spans %d' % (len(blob) / 1e6, len(zlib.compress(blob, 9)) / 1e6,
                                                                        len(index), nverts, nspans))
