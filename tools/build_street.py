#!/usr/bin/env python3
"""Street furniture where the city's own inventories put it -> assets/data/street.bin

    python3 tools/build_street.py raw_street assets/data

Reads the raw inventories that tools/fetch_street_data.sh downloads (NYC Open Data, MTA, the bike-share feed and
OpenStreetMap) and the street network, land, parks and buildings already built into assets/data (streets.json,
world.json, city.bin).  Every fixture is snapped to the kerb of the street it stands on and turned to face the road:

  lamp        every 32 m along each street, alternating sides (the same rule the road shader prints its light
              pools by; lamp posts are the one thing no open dataset lists)
  signal      at the junctions OpenStreetMap marks as signalised, on two diagonal corners, mast arms over both streets
  hydrant     DEP hydrants                        subway   MTA subway entrances (stairs)
  bussign     MTA bus stops (one per stop)        shelter  DOT bus shelters
  newsstand   DCWP newsstands                     kiosk    sidewalk Wi-Fi kiosks
  basket      DSNY litter baskets                 meter    DOT parking pay stations
  bench       DOT CityBench seating               rack     DOT bike racks (corrals: a row in the parking lane)
  dock        bike-share stations, a module per five docks, in the parking lane
  cafe        sidewalk café licences, tables and chairs along the restaurant's front
  diningshed  roadway dining licences, a shed in the parking lane
  shed        DOB sidewalk-shed permits in effect, the scaffold covering the building's whole frontage
  postbox     OpenStreetMap post boxes

Each kerb keeps a list of what is already standing on it, band by band (the kerb edge, the walk, the building
line, the parking lane): a fixture that would collide slides along a little or is left out, and nothing stands
in a crossing.  Points that land in a park, a plaza, a building or the river are dropped.

The file also carries an activity grid (32 m cells: storefronts, subway stairs, bus stops, docks, cafés) that
the crowds are seeded from, and the streets the buses really run along.

street.bin: 'STR1', u32 n, n bytes of JSON {kinds, tile, cell, bus: [seg ids], tiles, act}
            fixtures, tile by tile: i16 tx, i16 tz, u32 count, count x (u16 x cm, u16 z cm from the tile corner,
                                    u8 kind, u8 yaw (1/256 turn), u8 a, u8 b)
            activity, tile by tile: i16 tx, i16 tz, 8 x 8 u8 (rows of z, 32 m cells)
"""
import json
import math
import os
import re
import struct
import sys
import zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lots import Grid, seg_dist, inside  # noqa: E402

RAW = sys.argv[1] if len(sys.argv) > 1 else 'raw_street'
DATA = sys.argv[2] if len(sys.argv) > 2 else 'assets/data'
OUT = sys.argv[3] if len(sys.argv) > 3 else DATA

LAT0, LON0 = 40.748441, -73.985664
M_LAT = 110574.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))
ROT = math.radians(29.0)
CR, SR = math.cos(ROT), math.sin(ROT)


def proj(lon, lat):
    e = (lon - LON0) * M_LON
    n = (lat - LAT0) * M_LAT
    return (e * CR - n * SR, -(e * SR + n * CR))


def load(name):
    p = os.path.join(RAW, name)
    if not os.path.exists(p):
        print('  (missing %s)' % name)
        return []
    return json.load(open(p))


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def ll(r, la='latitude', lo='longitude'):
    a, b = num(r.get(la)), num(r.get(lo))
    if a is None or b is None or not (40.68 < a < 40.89 and -74.03 < b < -73.9):
        return None
    return proj(b, a)


KINDS = ['lamp', 'signal', 'hydrant', 'subway', 'bussign', 'shelter', 'newsstand', 'kiosk', 'basket', 'meter',
         'bench', 'rack', 'dock', 'cafe', 'diningshed', 'shed', 'postbox']
K = {k: i for i, k in enumerate(KINDS)}

# bands across a pavement: the kerb edge, the walk, the building line, and the parking lane out in the road
KERB, WALK, FACADE, LANE = 1, 2, 4, 8
# kind: (half length along the kerb, offset of its centre from the kerb (negative: out in the road; for FACADE
# kinds, back from the building line), bands, least pavement it needs)
DIMS = {
    'lamp': (0.35, 0.5, KERB, 1.2),
    'signal': (0.45, 0.6, KERB, 1.2),
    'hydrant': (0.35, 0.45, KERB, 1.2),
    'subway': (2.9, 2.2, KERB | WALK, 3.9),
    'bussign': (0.3, 0.5, KERB, 1.2),
    'shelter': (2.4, 1.4, KERB | WALK, 3.0),
    'newsstand': (1.75, 1.75, KERB | WALK, 3.6),
    'kiosk': (0.4, 0.6, KERB, 1.6),
    'basket': (0.35, 0.55, KERB, 1.2),
    'meter': (0.3, 0.55, KERB, 1.4),
    'bench': (0.95, 1.15, KERB, 2.6),
    'rack': (0.5, 0.7, KERB, 2.2),
    'dock': (2.375, -1.25, LANE, 0.0),
    'cafe': (1.1, 1.15, FACADE, 3.6),
    'diningshed': (3.05, -1.35, LANE, 0.0),
    'shed': (1.53, 1.4, FACADE, 2.9),
    'postbox': (0.35, 0.6, KERB, 1.2),
}

# ---------------------------------------------------------------- the city as built
streets = json.load(open(os.path.join(DATA, 'streets.json')))
world = json.load(open(os.path.join(DATA, 'world.json')))
U = streets['unit']


def bbox(p):
    xs, zs = p[0::2], p[1::2]
    return min(xs), min(zs), max(xs), max(zs)


land = []
for l in world['land']:
    p = l['p']
    land.append((bbox(p), [(p[i], p[i + 1]) for i in range(0, len(p), 2)]))
parks = Grid(64)
for k in world['parks']:
    p = k['p']
    b = bbox(p)
    parks.add(b[0], b[1], b[2], b[3], (b, [(p[i], p[i + 1]) for i in range(0, len(p), 2)]))


def on_land(x, z):
    for b, p in land:
        if b[0] <= x <= b[2] and b[1] <= z <= b[3] and inside(x, z, p):
            return True
    return False


def in_park(x, z):
    for b, p in parks.near(x, z):
        if b[0] <= x <= b[2] and b[1] <= z <= b[3] and inside(x, z, p):
            return True
    return False


# buildings (every prism's footprint) and their walls, for "is this inside" and "how far to the building line"
blob = open(os.path.join(DATA, 'city.bin'), 'rb').read()
assert blob[:4] in (b'NYC1', b'NYC2')
V2 = blob[:4] == b'NYC2'
TILE, Q, NT = struct.unpack_from('<ffI', blob, 4)
blds = Grid(32)
walls = Grid(16)
shopspans = []          # (x, z, length, category) of every storefront, for the activity grid
floorpeople = []        # (x, z, weight) of every building, by its floor area and use
base = 16 + NT * 12
for t in range(NT):
    tx, tz, off, cnt = struct.unpack_from('<hhII', blob, 16 + t * 12)
    p = base + off
    ox, oz = tx * TILE, tz * TILE
    for _ in range(cnt):
        n, st, y0, y1, seed = struct.unpack_from('<BBHHH', blob, p)
        p += 8
        cls = 0
        if V2:
            cls = blob[p]
            p += 4
        poly = []
        for i in range(n):
            x, z = struct.unpack_from('<hh', blob, p + i * 4)
            poly.append((ox + x * Q, oz + z * Q))
        p += n * 4
        spans = []
        if V2:
            ns = blob[p]
            p += 1
            for i in range(ns):
                spans.append(struct.unpack_from('<BBBBHH', blob, p + i * 8))
            p += ns * 8
        xs = [q[0] for q in poly]
        zs = [q[1] for q in poly]
        b = (min(xs), min(zs), max(xs), max(zs))
        blds.add(b[0], b[1], b[2], b[3], (b, poly))
        if y0 / 10 < 0.5:
            for i in range(n):
                a, c = poly[i], poly[(i + 1) % n]
                walls.add(min(a[0], c[0]), min(a[1], c[1]), max(a[0], c[0]), max(a[1], c[1]), (a, c))
        # the people a building holds, by its floor area and what it is: offices fill the pavements at either end
        # of the day, hotels and stores all day, flats a little (PLUTO building class letters)
        if cls:
            ar = 0.0
            for i in range(n):
                ar += poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1]
            fl = abs(ar) / 2 * max(0.0, (y1 - y0) / 10) / 3.6
            per = {'O': 900, 'H': 1100, 'K': 700, 'L': 1800, 'J': 900, 'P': 900, 'D': 2600, 'R': 2600, 'C': 3200, 'S': 3200}.get(chr(64 + cls), 0)
            if per:
                floorpeople.append((sum(q[0] for q in poly) / n, sum(q[1] for q in poly) / n, fl / per))
        for e, cat, word, var, u0, u1 in spans:
            a, c = poly[e % n], poly[(e + 1) % n]
            L = math.hypot(c[0] - a[0], c[1] - a[1]) or 1
            t = (u0 + u1) / 20 / L
            shopspans.append((a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, (u1 - u0) / 10, cat))


def in_building(x, z):
    for b, p in blds.near(x, z):
        if b[0] <= x <= b[2] and b[1] <= z <= b[3] and inside(x, z, p):
            return True
    return False


# ---------------------------------------------------------------- the streets, as streets.js reads them
BRIDGE = re.compile(r'Bridge|\bBr\b|Opas|Overpass|Viaduct|Tunnel|\bEn\b|\bEt\b|\bRp\b|Exit|Entrance|Ramp', re.I)
segs = []
for i, r in enumerate(streets['segs']):
    pts = [(r[4 + 2 * j] * U, r[5 + 2 * j] * U) for j in range((len(r) - 4) // 2)]
    name = streets['names'][r[0]] if r[0] < len(streets['names']) else ''
    s = {'id': i, 'name': name or '', 'w': r[1], 'type': r[3], 'pts': pts}
    if s['type'] == 1:
        s['grade'] = not BRIDGE.search(s['name']) or all(on_land(x, z) for x, z in pts)
    elif s['type'] == 2:
        s['grade'] = all(on_land(x, z) for x, z in pts)
    else:
        s['grade'] = False
    acc = [0.0]
    for j in range(len(pts) - 1):
        acc.append(acc[-1] + math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]))
    s['acc'] = acc
    s['len'] = acc[-1]
    segs.append(s)

pieces = Grid(48)        # every stretch of at-grade asphalt
kerbs = Grid(48)         # ... of ordinary streets, the ones furniture stands beside
for s in segs:
    if not s['grade']:
        continue
    pts = s['pts']
    for j in range(len(pts) - 1):
        (ax, az), (bx, bz) = pts[j], pts[j + 1]
        if math.hypot(bx - ax, bz - az) < 0.01:
            continue
        hw = s['w'] / 2
        it = (s, j, ax, az, bx, bz)
        pieces.add(min(ax, bx) - hw, min(az, bz) - hw, max(ax, bx) + hw, max(az, bz) + hw, it)
        if s['type'] == 1:
            kerbs.add(min(ax, bx), min(az, bz), max(ax, bx), max(az, bz), it)


def on_road(x, z, skip=None):
    for s, j, ax, az, bx, bz in pieces.near(x, z):
        if s is skip:
            continue
        d, _ = seg_dist(x, z, ax, az, bx, bz)
        if d < s['w'] / 2:
            return True
    return False


# junctions: the segment ends that meet others, and how far back the crossing street's asphalt reaches
nodes = {}
for s in segs:
    if s['grade'] and s['type'] in (1, 2):
        for end in (0, 1):
            x, z = s['pts'][0] if end == 0 else s['pts'][-1]
            nodes.setdefault((round(x * 2), round(z * 2)), []).append((s, end))
setback = {}
for ends in nodes.values():
    for s, end in ends:
        others = [o for o, _ in ends if o is not s]
        setback[(s['id'], end)] = (max(o['w'] for o in others) / 2 + 1.2) if others else 0.0


def snap(x, z, r=30.0):
    """The nearest ordinary street: (seg, along, centre point, direction, side normal, distance from the kerb)."""
    best = None
    for s, j, ax, az, bx, bz in kerbs.near(x, z, r):
        d, t = seg_dist(x, z, ax, az, bx, bz)
        if d < r and (best is None or d < best[0]):
            best = (d, s, j, t, ax, az, bx, bz)
    if not best:
        return None
    d, s, j, t, ax, az, bx, bz = best
    L = math.hypot(bx - ax, bz - az)
    dx, dz = (bx - ax) / L, (bz - az) / L
    cx, cz = ax + (bx - ax) * t, az + (bz - az) * t
    nx, nz = -dz, dx
    side = 1 if (x - cx) * nx + (z - cz) * nz >= 0 else -1
    return {'s': s, 'along': s['acc'][j] + L * t, 'c': (cx, cz), 'd': (dx, dz), 'n': (nx * side, nz * side),
            'side': side, 'k': d - s['w'] / 2}


def at(s, along):
    """Point and direction on a segment's centreline at a distance along it."""
    acc, pts = s['acc'], s['pts']
    along = max(0.0, min(s['len'], along))
    j = 0
    while j < len(pts) - 2 and acc[j + 1] < along:
        j += 1
    L = acc[j + 1] - acc[j]
    if L < 1e-6:
        return pts[j], (1.0, 0.0)
    t = (along - acc[j]) / L
    (ax, az), (bx, bz) = pts[j], pts[j + 1]
    return (ax + (bx - ax) * t, az + (bz - az) * t), ((bx - ax) / L, (bz - az) / L)


def pavement(px, pz, nx, nz, s, upto=16.0):
    """How deep the pavement is from a kerb point: the distance out to the building line, a park or another road."""
    best = upto
    ex, ez = px + nx * upto, pz + nz * upto
    for (a, c) in walls.near((px + ex) / 2, (pz + ez) / 2, upto / 2 + 1):
        # ray-segment intersection
        rx, rz = c[0] - a[0], c[1] - a[1]
        den = nx * rz - nz * rx
        if abs(den) < 1e-9:
            continue
        qx, qz = a[0] - px, a[1] - pz
        t = (qx * rz - qz * rx) / den
        u = (qx * nz - qz * nx) / den
        if 0 <= t < best and 0 <= u <= 1:
            best = t
    k = 1.0
    while k < best:
        x, z = px + nx * k, pz + nz * k
        if on_road(x, z, s) or in_park(x, z):
            return max(0.0, k - 0.5)
        k += 1.0
    return best


# ---------------------------------------------------------------- what is standing on each kerb
taken = {}


def free_span(key, a0, a1, bands):
    for b0, b1, bb in taken.get(key, ()):
        if bb & bands and a0 < b1 and b0 < a1:
            return False
    return True


out = []
dropped = {}
placed = {}


def drop(kind, why):
    dropped.setdefault(kind, {}).setdefault(why, 0)
    dropped[kind][why] += 1


def emit(kind, x, z, fx, fz, a=0, b=0):
    out.append((x, z, K[kind], math.atan2(fx, fz), a, b))
    placed[kind] = placed.get(kind, 0) + 1


def place(kind, sn, along=None, a=0, b=0, slide=3.2, face_in=False, need=None, extra=0.0):
    """Stand a fixture on the kerb a snap found, at its band's offset, sliding along to clear what is there."""
    hl, off, bands, need0 = DIMS[kind]
    need = need0 if need is None else need
    s = sn['s']
    along = sn['along'] if along is None else along
    lo = setback.get((s['id'], 0), 0.0) + hl
    hi = s['len'] - setback.get((s['id'], 1), 0.0) - hl
    if hi < lo:
        return drop(kind, 'short block')
    key = (s['id'], sn['side'])
    for dv in (0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, 3.2, -3.2):
        if abs(dv) > slide:
            continue
        al = min(hi, max(lo, along + dv))
        if not free_span(key, al - hl, al + hl, bands):
            continue
        (cx, cz), (dx, dz) = at(s, al)
        nx, nz = -dz * sn['side'], dx * sn['side']
        hw = s['w'] / 2
        kx, kz = cx + nx * hw, cz + nz * hw
        if bands & LANE:
            if s['w'] < 9.0:
                return drop(kind, 'narrow road')
            px, pz = kx + nx * off, kz + nz * off
        else:
            pd = pavement(kx, kz, nx, nz, s)
            if pd < need:
                return drop(kind, 'narrow pavement')
            o = (pd - off - extra) if bands & FACADE else off
            px, pz = kx + nx * o, kz + nz * o
            if in_building(px, pz) or in_park(px, pz):
                return drop(kind, 'blocked')
        taken.setdefault(key, []).append((al - hl, al + hl, bands))
        if face_in:
            emit(kind, px, pz, nx, nz, a, b)
        else:
            emit(kind, px, pz, -nx, -nz, a, b)
        return True
    return drop(kind, 'crowded')


def kerbside(kind, pts, r=22.0, maxk=None, corner=0.0, **kw):
    for q in pts:
        if q is None:
            drop(kind, 'no position')
            continue
        if not on_land(*q) or in_park(*q):
            drop(kind, 'park or water')
            continue
        sn = snap(q[0], q[1], r)
        if not sn:
            drop(kind, 'no street')
            continue
        if maxk is not None and sn['k'] > maxk:
            drop(kind, 'far from kerb')
            continue
        if corner and sn['along'] < corner:
            kw['along'] = 0.0
        elif corner and sn['along'] > sn['s']['len'] - corner:
            kw['along'] = sn['s']['len']
        else:
            kw.pop('along', None)
        place(kind, sn, **kw)


# ---------------------------------------------------------------- lamps (the road shader's rule, src/world/ground.js)
for s in segs:
    if s['type'] != 1 or not s['grade'] or s['len'] < 24:
        continue
    hw = s['w'] / 2
    e = min(hw, 9)
    along = -e
    k = 0
    pts = s['pts']
    for j in range(len(pts) - 1):
        (ax, az), (bx, bz) = pts[j], pts[j + 1]
        dx, dz = bx - ax, bz - az
        L = math.hypot(dx, dz)
        if L < 0.01:
            continue
        nx, nz = -dz / L, dx / L
        d = 16 + math.ceil((along - 16) / 32) * 32
        while d < along + L:
            t = d - along
            sd = 1 if (k + (s['id'] & 1)) % 2 else -1
            d += 32
            k += 1
            if t < 6 or t > L - 6:
                continue
            x, z = ax + dx / L * t + nx * sd * (hw + 0.5), az + dz / L * t + nz * sd * (hw + 0.5)
            if in_building(x, z) or not on_land(x, z) or in_park(x, z):
                continue
            al = s['acc'][j] + t
            taken.setdefault((s['id'], sd), []).append((al - 0.35, al + 0.35, KERB))
            emit('lamp', x, z, -nx * sd, -nz * sd)
        along += L
print('lamps %d' % placed.get('lamp', 0))

# ---------------------------------------------------------------- signals at the junctions OSM marks as signalised
osm = load('osm_street.json')
osm = osm.get('elements', []) if isinstance(osm, dict) else []
sig_pts = [proj(e['lon'], e['lat']) for e in osm if e.get('type') == 'node' and e.get('tags', {}).get('highway') == 'traffic_signals']
junctions = []
for key, ends in nodes.items():
    real = [(s, end) for s, end in ends if s['type'] == 1]
    if len(real) >= 3 or (len(real) == 2 and len(ends) >= 3):
        junctions.append((key[0] / 2, key[1] / 2, real))
jgrid = Grid(48)
for j in junctions:
    jgrid.add(j[0], j[1], j[0], j[1], j)
signalised = set()
for x, z in sig_pts:
    best = None
    for j in jgrid.near(x, z, 30):
        d = math.hypot(j[0] - x, j[1] - z)
        if d < 30 and (best is None or d < best[0]):
            best = (d, j)
    if best:
        signalised.add(id(best[1]))
for j in junctions:
    if id(j) not in signalised:
        continue
    ox, oz, real = j
    arms = []
    for s, end in real:
        (cx, cz), (dx, dz) = at(s, 3.0 if end == 0 else s['len'] - 3.0)
        if end == 1:
            dx, dz = -dx, -dz
        arms.append((math.atan2(dz, dx), s, end, dx, dz))
    arms.sort(key=lambda a: a[0])
    n = len(arms)
    corners = [0, 2] if n >= 4 else [0, 1] if n == 3 else [0]
    for ci, c in enumerate(corners):
        a, b = arms[c % n], arms[(c + 1) % n]
        # the pole stands beside one street of the corner, its arm out over that street: the first corner over
        # one street, the diagonal one over the other
        u, v = (a, b) if ci == 0 else (b, a)
        _, s, end, dx, dz = u
        nx, nz = -dz, dx
        if nx * v[3] + nz * v[4] < 0:
            nx, nz = -nx, -nz
        along_u = v[1]['w'] / 2 + 1.4
        x, z = ox + dx * along_u + nx * (s['w'] / 2 + 0.6), oz + dz * along_u + nz * (s['w'] / 2 + 0.6)
        if in_building(x, z) or in_park(x, z) or not on_land(x, z):
            drop('signal', 'blocked')
            continue
        al = along_u if end == 0 else s['len'] - along_u
        sd = 1 if (x - ox) * -dz + (z - oz) * dx >= 0 else -1
        if end == 1:
            sd = -sd
        taken.setdefault((s['id'], sd), []).append((al - 0.6, al + 0.6, KERB))
        emit('signal', x, z, -nx, -nz)
print('signals %d at %d of %d junctions (%d OSM signal nodes)' % (placed.get('signal', 0), len(signalised), len(junctions), len(sig_pts)))

# ---------------------------------------------------------------- the inventories
ent = [r for r in load('entrances.json') if r.get('entrance_type') in ('Stair', 'Stair/Escalator', 'Escalator')]
for r in ent:
    q = ll(r, 'entrance_latitude', 'entrance_longitude')
    if q is None or not on_land(*q):
        drop('subway', 'no position')
        continue
    sn = snap(q[0], q[1], 30)
    if not sn:
        drop('subway', 'no street')
        continue
    # the stair runs along the kerb, its mouth toward the nearer end of the block
    s = sn['s']
    flip = 1 if sn['along'] > s['len'] / 2 else 0
    before = len(out)
    place('subway', sn, slide=4.0)
    if len(out) > before:
        x, z, kd, yaw, a, b = out[-1]
        dx, dz = sn['d']
        sgn = 1 if flip else -1
        out[-1] = (x, z, kd, math.atan2(dx * sgn, dz * sgn), a, b)

shelters = load('shelters.json')
kerbside('shelter', [ll(r) for r in shelters], maxk=6)

stops = {}
for r in load('busstops.json'):
    sid = r.get('stop_id')
    q = ll(r)
    if not sid or q is None:
        continue
    st = stops.setdefault(sid, {'q': q, 'routes': set(), 'name': r.get('stop_name', '')})
    st['routes'].add(r.get('route_id'))
bus_names = {}
stop_pts = []
for st in stops.values():
    sn = snap(st['q'][0], st['q'][1], 25)
    if sn:
        bus_names[sn['s']['name']] = bus_names.get(sn['s']['name'], 0) + 1
    stop_pts.append(st['q'])
for st in stops.values():
    kerbside('bussign', [st['q']], r=25, maxk=6, a=min(255, len(st['routes'])))

kerbside('newsstand', [ll(r) for r in load('newsstands.json')], maxk=8)
kerbside('kiosk', [ll(r) for r in load('kiosks.json')], maxk=6)

# bike share: a row of five-dock modules in the parking lane, as long as the station's capacity
gb = load('bikeshare.json')
gb = gb.get('data', {}).get('stations', []) if isinstance(gb, dict) else []
docks = 0
for r in gb:
    try:
        q = proj(float(r['lon']), float(r['lat']))
    except (KeyError, TypeError, ValueError):
        continue
    if not on_land(*q) or in_park(*q):
        drop('dock', 'park or water')
        continue
    sn = snap(q[0], q[1], 25)
    if not sn or sn['k'] > 4:
        drop('dock', 'off street')
        continue
    mods = max(2, min(10, int(round((r.get('capacity') or 15) / 5.0))))
    span = mods * 4.75
    s = sn['s']
    key = (s['id'], sn['side'])
    lo = setback.get((s['id'], 0), 0.0) + 3
    hi = s['len'] - setback.get((s['id'], 1), 0.0) - 3
    if hi - lo < span or s['w'] < 9:
        drop('dock', 'no room')
        continue
    a0 = min(hi - span, max(lo, sn['along'] - span / 2))
    if not free_span(key, a0, a0 + span, LANE):
        drop('dock', 'crowded')
        continue
    taken.setdefault(key, []).append((a0, a0 + span, LANE))
    docks += 1
    for m in range(mods):
        al = a0 + 4.75 * (m + 0.5)
        (cx, cz), (dx, dz) = at(s, al)
        nx, nz = -dz * sn['side'], dx * sn['side']
        o = s['w'] / 2 + DIMS['dock'][1]
        emit('dock', cx + nx * o, cz + nz * o, -nx, -nz, m, mods)

# dining: tables along a restaurant's front, or a shed out in the parking lane
for r in load('dining.json'):
    q = ll(r)
    if q is None or not on_land(*q):
        continue
    sn = snap(q[0], q[1], 30)
    if not sn:
        continue
    road = r.get('license_type') == 'Roadway'
    if road:
        place('diningshed', sn, slide=4.0)
    else:
        n = 2 + zlib.crc32((r.get('bbl') or '').encode()) % 3
        for m in range(n):
            place('cafe', sn, along=sn['along'] + (m - (n - 1) / 2) * 2.3, b=m, slide=1.6)

kerbside('hydrant', [ll(r) for r in load('hydrants.json')], maxk=8)
kerbside('postbox', [proj(e['lon'], e['lat']) for e in osm if e.get('type') == 'node' and e.get('tags', {}).get('amenity') == 'post_box'], maxk=6)
# (the basket inventory is geocoded some way into the blocks: each goes to its nearest kerb, and to the corner
# when it is near one, which is where the city puts them)
kerbside('basket', [ll(r) for r in load('baskets.json')], maxk=16, corner=24.0)
kerbside('meter', [ll(r, 'lat', 'long') for r in load('meters.json')], maxk=5)
kerbside('bench', [ll(r) for r in load('seating.json')], maxk=6, face_in=True)
racks = load('bikeparking.json')
corral = [ll(r) for r in racks if 'Corral' in (r.get('racktype') or '')]
kerbside('rack', [ll(r) for r in racks if 'Corral' not in (r.get('racktype') or '') and 'Non-DOT' not in (r.get('racktype') or '')], maxk=5)
kerbside('rack', corral, maxk=5, a=1)

# sidewalk sheds: the scaffold along the whole front of the building the permit is for, a module every 3 m
sheds = 0
for r in load('sheds.json'):
    q = ll(r)
    if q is None or not on_land(*q):
        continue
    sn = snap(q[0], q[1], 30)
    if not sn:
        continue
    s = sn['s']
    hw = s['w'] / 2
    kx, kz = sn['c'][0] + sn['n'][0] * hw, sn['c'][1] + sn['n'][1] * hw
    pd = pavement(kx, kz, sn['n'][0], sn['n'][1], s)
    if pd < DIMS['shed'][3] or pd > 12:
        drop('shed', 'no building line')
        continue
    # find the building behind and how far its front runs along the street
    bx, bz = kx + sn['n'][0] * (pd + 0.6), kz + sn['n'][1] * (pd + 0.6)
    hit = None
    for b, p in blds.near(bx, bz):
        if b[0] <= bx <= b[2] and b[1] <= bz <= b[3] and inside(bx, bz, p):
            hit = p
            break
    if not hit:
        drop('shed', 'no building')
        continue
    dx, dz = sn['d']
    proj_a = [(x - sn['c'][0]) * dx + (z - sn['c'][1]) * dz for x, z in hit]
    a0, a1 = sn['along'] + max(min(proj_a), -30), sn['along'] + min(max(proj_a), 30)
    lo = setback.get((s['id'], 0), 0.0) + 0.5
    hi = s['len'] - setback.get((s['id'], 1), 0.0) - 0.5
    a0, a1 = max(a0, lo), min(a1, hi)
    mods = int((a1 - a0) / 3.0)
    if mods < 1:
        drop('shed', 'short front')
        continue
    key = (s['id'], sn['side'])
    a0 = (a0 + a1) / 2 - mods * 1.5
    if not free_span(key, a0, a0 + mods * 3, FACADE):
        drop('shed', 'crowded')
        continue
    taken.setdefault(key, []).append((a0, a0 + mods * 3, FACADE))
    sheds += 1
    for m in range(mods):
        al = a0 + 3 * (m + 0.5)
        (cx, cz), (ddx, ddz) = at(s, al)
        nx, nz = -ddz * sn['side'], ddx * sn['side']
        kx, kz = cx + nx * hw, cz + nz * hw
        pdm = pavement(kx, kz, nx, nz, s)
        o = max(1.0, pdm - DIMS['shed'][1])
        emit('shed', kx + nx * o, kz + nz * o, -nx, -nz, m, mods)

print('placed', ', '.join('%s %d' % (k, placed.get(k, 0)) for k in KINDS))
print('docks %d stations, sheds %d buildings' % (docks, sheds))
for k in KINDS:
    if k in dropped:
        print('  dropped %-10s %s' % (k, ', '.join('%s %d' % kv for kv in sorted(dropped[k].items()))))

# ---------------------------------------------------------------- the streets the buses run along
bus = sorted(s['id'] for s in segs if s['grade'] and s['type'] == 1 and bus_names.get(s['name'], 0) >= 3)
print('bus streets %d names, %d segments' % (sum(1 for v in bus_names.values() if v >= 3), len(bus)))

# ---------------------------------------------------------------- activity, for the crowds
CELL = 32
act = {}


def add(x, z, w):
    k = (int(math.floor(x / CELL)), int(math.floor(z / CELL)))
    act[k] = act.get(k, 0.0) + w


FOOD = {4, 5, 6, 7, 8}
for x, z, L, cat in shopspans:
    if 1 <= cat <= 26:
        add(x, z, L * (1.6 if cat in FOOD else 1.0))
    elif cat == 29:
        add(x, z, 8)
    elif cat in (23, 24):
        add(x, z, 12)
    elif cat in (28, 30, 31):
        add(x, z, 3)
for x, z, w in floorpeople:
    add(x, z, w)
for x, z, kd, yaw, a, b in out:
    w = {'subway': 70, 'bussign': 5 + 4 * min(a, 6), 'shelter': 6, 'dock': 3, 'cafe': 6, 'diningshed': 8, 'newsstand': 10,
         'bench': 2, 'kiosk': 2}.get(KINDS[kd], 0)
    if w:
        add(x, z, w)
# spread a little, so a busy corner warms the blocks around it
sm = {}
for (i, j), w in act.items():
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            f = 1.0 if di == 0 and dj == 0 else 0.12
            sm[(i + di, j + dj)] = sm.get((i + di, j + dj), 0.0) + w * f
vals = sorted(sm.values())
ref = vals[int(len(vals) * 0.998)] if vals else 1
amap = {k: min(255, int(round(255 * math.sqrt(v / ref)))) for k, v in sm.items()}
print('activity cells %d, weights at 25/50/75/90/99/99.8%%: %s' % (
    len(amap), ' '.join('%.0f' % vals[int(len(vals) * f)] for f in (0.25, 0.5, 0.75, 0.9, 0.99, 0.998))))

# ---------------------------------------------------------------- write
T = 256
ftiles = {}
for x, z, kd, yaw, a, b in out:
    ftiles.setdefault((int(math.floor(x / T)), int(math.floor(z / T))), []).append((x, z, kd, yaw, a, b))
body = bytearray()
for (tx, tz) in sorted(ftiles):
    lst = sorted(ftiles[(tx, tz)], key=lambda f: f[2])
    body += struct.pack('<hhI', tx, tz, len(lst))
    for x, z, kd, yaw, a, b in lst:
        ux = int(round((x - tx * T) * 100))
        uz = int(round((z - tz * T) * 100))
        body += struct.pack('<HHBBBB', min(25599, max(0, ux)), min(25599, max(0, uz)), kd, int(round(yaw / (2 * math.pi) * 256)) & 255,
                            min(255, a), min(255, b))
atiles = {}
for (i, j), v in amap.items():
    if v < 4:
        continue
    t = (i // 8, j // 8)
    atiles.setdefault(t, bytearray(64))[(j % 8) * 8 + (i % 8)] = v
for (tx, tz) in sorted(atiles):
    body += struct.pack('<hh', tx, tz) + bytes(atiles[(tx, tz)])
head = json.dumps({'kinds': KINDS, 'tile': T, 'cell': CELL, 'tiles': len(ftiles), 'act': len(atiles), 'bus': bus},
                  separators=(',', ':')).encode()
blob = b'STR1' + struct.pack('<I', len(head)) + head + bytes(body)
os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'street.bin'), 'wb').write(blob)
print('street.bin %.2f MB (gzip %.2f MB) fixtures %d tiles %d activity tiles %d' % (
    len(blob) / 1e6, len(zlib.compress(blob, 9)) / 1e6, len(out), len(ftiles), len(atiles)))
