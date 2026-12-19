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
# Hand authored massing for the most recognisable towers.  The footprint data
# only carries one roof height per lot, so setbacks / crowns / spires are
# described here as tiers: ('s', y0, y1, sx, sz) scales the lot polygon about
# its centroid, ('o', y0, y1, radius) is an octagonal shaft at the centroid.
LANDMARK_TIERS = [
    ('Empire State Building', 40.74844, -73.98566, 5, [
        ('s', 0, 24, 1, 1), ('s', 24, 90, .74, .86), ('s', 90, 300, .47, .70), ('s', 300, 320, .40, .60),
        ('o', 320, 345, 11), ('o', 345, 373, 8), ('o', 373, 381, 5), ('o', 381, 443, 1.4)]),
    ('Chrysler Building', 40.75160, -73.97535, 5, [
        ('s', 0, 60, 1, 1), ('s', 60, 120, .8, .8), ('s', 120, 238, .52, .52),
        ('s', 238, 252, .44, .44), ('s', 252, 264, .35, .35), ('s', 264, 274, .26, .26), ('s', 274, 282, .16, .16),
        ('o', 282, 319, 1.1)]),
    ('One World Trade Center', 40.71300, -74.01320, 2, [
        ('s', 0, 57, 1, 1), ('s', 57, 150, .96, .96), ('s', 150, 240, .90, .90), ('s', 240, 330, .83, .83),
        ('s', 330, 417, .75, .75), ('o', 417, 441, 3.2), ('o', 441, 541, 1.2)]),
]

# (name, lat, lon, spire top (m) or 0, tower scale or 0) – light touch fixes
LANDMARK_SPIRES = [
    ('One Vanderbilt', 40.75300, -73.97870, 427, 0),
    ('Bank of America Tower', 40.75560, -73.98450, 366, 0),
    ('New York Times Building', 40.75615, -73.99010, 319, 0),
    ('Conde Nast Building', 40.75590, -73.98600, 341, 0),
    ('Woolworth Building', 40.71230, -74.00810, 241, 0),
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


for name, lat, lon, style, tiers in LANDMARK_TIERS:
    b = find_near(lat, lon)
    if not b:
        print('  !! landmark not found', name); continue
    b['name'] = name; b['tiers'] = tiers; b['lstyle'] = style
    b['top'] = max(t[2] for t in tiers)
    print('  landmark', name, 'bin', b['bin'], 'h %.0f area %.0f' % (b['h'], b['area']))
for name, lat, lon, top, _ in LANDMARK_SPIRES:
    b = find_near(lat, lon)
    if not b:
        print('  !! spire target not found', name); continue
    b['name'] = name
    if top > b['h'] + 4:
        b['spire'] = top
    print('  spire', name, 'bin', b['bin'], 'h %.0f -> %.0f' % (b['h'], top))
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
    if b and not b.get('tiers'):
        b['name'] = name

# ---------------------------------------------------------------- prisms
prisms = []      # (poly, y0, y1, style, seed, building index)
named = []
for bi, b in enumerate(blds):
    seed = (b['bin'] * 2654435761) & 0xFFFF
    st = style_for(b['year'], b['h'])
    c = b['c']
    top = b['h']
    if b.get('tiers'):
        for t in b['tiers']:
            if t[0] == 's':
                p = b['poly'] if t[3] == 1 and t[4] == 1 else scaled(b['poly'], c, t[3], t[4])
                prisms.append((p, t[1], t[2], b['lstyle'], seed, bi))
            else:
                prisms.append((ngon(c, t[3]), t[1], t[2], 4, seed, bi))
        top = b['top']
    else:
        for p, y0, y1 in generic_tiers(b['poly'], b['h'], b['year'], b['area']):
            prisms.append((p, y0, y1, st, seed, bi))
        if b.get('spire'):
            r = max(1.0, min(2.2, math.sqrt(b['area']) * .03))
            prisms.append((ngon(c, r * 2.2), b['h'], b['h'] + (b['spire'] - b['h']) * .3, 4, seed, bi))
            prisms.append((ngon(c, r), b['h'] + (b['spire'] - b['h']) * .3, b['spire'], 4, seed, bi))
            top = b['spire']
    if b.get('name'):
        named.append({'n': b['name'].strip(), 'x': round(c[0], 1), 'z': round(c[1], 1), 'h': round(top, 1)})
print('  prisms', len(prisms), 'named', len(named))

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
         'land': land, 'parks': parks, 'named': named}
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
        if p[1] < 0.5:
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
# prism   : u8 nverts, u8 style, u16 y0 (dm), u16 y1 (dm), u16 seed,
#           u8 class letter (1 = A .. 26 = Z, 0 unknown), u8 floor height (2.5 cm, 0 unknown), u8 year - 1800 (0 unknown),
#           u8 feature bits (lots.py),
#           nverts x (i16 x, i16 z) in q units from tile origin,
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
        poly, y0, y1, st, seed, bi = prisms[pi]
        n = len(poly)
        body += struct.pack('<BBHHH', n, st, int(round(y0 * 10)), min(65535, int(round(y1 * 10))), seed)
        body += struct.pack('<BBBB', *info[bi])
        for x, z in poly:
            body += struct.pack('<hh', int(round((x - ox) / Q)), int(round((z - oz) / Q)))
        sp = spans.get(pi, [])[:255]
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
