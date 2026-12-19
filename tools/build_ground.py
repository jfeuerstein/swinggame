#!/usr/bin/env python3
"""Lays out everything between the buildings: the ground's real uses and a planned set of
trees and street furniture on top of them.

  bash tools/fetch_ground_data.sh raw/ground
  python3 tools/build_ground.py raw/ground assets/data          (needs shapely)

Sources (see fetch_ground_data.sh): the NYC Planimetric Database and the 2015 Street Tree
Census (public domain), and OpenStreetMap (ODbL, (c) OpenStreetMap contributors) for park
paths, woods, lawns, gardens, playgrounds, rock outcrops and fountains.

The data says *what* each piece of ground is; the rules here decide how it is furnished, so
every park, plaza, court, pier and lot is laid out the same deliberate way:
  - paths are the real ones, with a lamp every 32 m and a bench every 40 m along them;
  - park trees line the paths, fill the woods, gather in groves at the lawn edges and stand
    alone on the big lawns; the lawns themselves stay open;
  - street trees are the census trees, where they really stand, sized by their trunks;
  - courts get their fences, hoops, nets and handball walls; fields their lines and diamonds;
  - plazas get planters along the kerb, benches along the edges and cafe tables in a grid;
  - playgrounds a climbing frame, swings and a low fence; piers railings, lamps and benches;
  - park shores get an esplanade railing with lamps and benches; vacant lots a hoarding.

Output: ground.bin (gzip), 512 m tiles.  See src/world/landuse.js for the reader.
"""
import gzip, json, math, struct, sys, os, time
from collections import defaultdict
import shapely
from shapely.geometry import shape, Polygon, MultiPolygon, LineString, MultiLineString, Point, box
from shapely.ops import unary_union, polygonize, linemerge
from shapely import prepared, STRtree

RAW = sys.argv[1] if len(sys.argv) > 1 else 'raw/ground'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'assets/data'

LAT0, LON0 = 40.748441, -73.985664
ROT = math.radians(29.0)
M_LAT = 110574.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))
CR, SR = math.cos(ROT), math.sin(ROT)
TILE = 512.0
Q = 4.0           # vertex units per metre (a quarter-metre grid)


def proj(lon, lat):
    e = (lon - LON0) * M_LON
    n = (lat - LAT0) * M_LAT
    return (e * CR - n * SR, -(e * SR + n * CR))


def hsh(*a):
    """Deterministic 0..1 from numbers (no Python hash randomisation)."""
    h = 2166136261
    for v in a:
        for b in struct.pack('<d', float(v)):
            h = ((h ^ b) * 16777619) & 0xffffffff
    return (h & 0xffffff) / 0xffffff


# ---------------------------------------------------------------- kinds (draw order = list order)
KINDS = ['yard', 'courtyard', 'lawn', 'wood', 'garden', 'rock', 'cemetery', 'rec', 'vacant', 'parking', 'plaza', 'dogrun', 'playground',
         'ballfield', 'field', 'track', 'court', 'handball', 'tennis', 'rink', 'pool', 'wetland', 'beach', 'water',
         'pier', 'boardwalk', 'island', 'median', 'paint', 'rail', 'path', 'steps']
K = {k: i for i, k in enumerate(KINDS)}
# furniture kits (src/world/furniture.js builds the meshes)
PROPS = ['bench', 'lamp', 'bin', 'table', 'planter', 'bollard', 'climber', 'swings', 'spray', 'hoop', 'net', 'wall',
         'mooring', 'pierlamp', 'pole', 'booth', 'fountain', 'boulder', 'stone', 'cooling', 'shrub', 'drinker']
P = {k: i for i, k in enumerate(PROPS)}
# runs: fences and railings, built from their two ends
RUNS = ['chainlink', 'lowfence', 'railing', 'hoarding', 'rail', 'hedge']
R = {k: i for i, k in enumerate(RUNS)}
# tree shapes: 0 round (plane, oak, elm, linden, zelkova, maple), 1 oval (pear, ginkgo), 2 airy (honeylocust, pagoda), 3 conifer
ROUND, OVAL, AIRY, PINE = 0, 1, 2, 3


# ---------------------------------------------------------------- the game's own data
W = json.load(open(os.path.join(OUT, 'world.json')))
LANDP = [Polygon(list(zip(l['p'][::2], l['p'][1::2]))).buffer(0) for l in W['land'] if l['m']]
LAND = unary_union(LANDP)
LANDQ = prepared.prep(LAND)
PARKS = [(k['n'], Polygon(list(zip(k['p'][::2], k['p'][1::2]))).buffer(0)) for k in W['parks']]
PARKU = unary_union([p for _, p in PARKS])
PARKQ = prepared.prep(PARKU)


def read_city(path):
    """Ground-floor footprints from city.bin (prisms that start at street level)."""
    b = open(path, 'rb').read()
    assert b[:4] == b'NYC1'
    tile, q, n = struct.unpack_from('<ffI', b, 4)
    base = 16 + n * 12
    out = []
    for i in range(n):
        tx, tz, off, cnt = struct.unpack_from('<hhII', b, 16 + i * 12)
        p = base + off
        for _ in range(cnt):
            nv, style, y0, y1, seed = struct.unpack_from('<BBHHH', b, p)
            p += 8
            pts = []
            for _ in range(nv):
                x, z = struct.unpack_from('<hh', b, p)
                p += 4
                pts.append((tx * tile + x * q, tz * tile + z * q))
            if y0 < 5 and nv >= 3:
                out.append((Polygon(pts).buffer(0), y1 / 10))
    return out


BLD = read_city(os.path.join(OUT, 'city.bin'))
BLDT = STRtree([g for g, _ in BLD])
print('buildings', len(BLD))


def in_building(x, z, pad=0.0):
    pt = Point(x, z)
    for i in BLDT.query(pt.buffer(pad) if pad else pt):
        g = BLD[i][0]
        if (g.distance(pt) <= pad) if pad else g.contains(pt):
            return True
    return False


S = json.load(open(os.path.join(OUT, 'streets.json')))
ROADS, CUTS = [], []
for raw in S['segs']:
    pts = [(raw[4 + i] * S['unit'], raw[5 + i] * S['unit']) for i in range(0, len(raw) - 4, 2)]
    if len(pts) < 2:
        continue
    if raw[3] in (1, 3):
        CUTS.append(LineString(pts).buffer(raw[1] / 2, cap_style='flat'))
    if raw[3] in (1, 2):
        ROADS.append(LineString(pts).buffer(raw[1] / 2 + 1.2, cap_style='flat'))
CUTT = STRtree(CUTS)
ROADU = unary_union(ROADS)
ROADQ = prepared.prep(ROADU)
WALKU = unary_union([r.buffer(3.6) for r in ROADS])          # road plus its pavement
WALKQ = prepared.prep(WALKU)
print('roads', len(ROADS))


# ---------------------------------------------------------------- reading the sources
def polys_of(g):
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    if isinstance(g, MultiPolygon):
        return list(g.geoms)
    if hasattr(g, 'geoms'):
        return [p for x in g.geoms for p in polys_of(x)]
    return []


def proj_geom(gj):
    def ring(r):
        return [proj(c[0], c[1]) for c in r]
    t = gj['type']
    if t == 'Polygon':
        return Polygon(ring(gj['coordinates'][0]), [ring(h) for h in gj['coordinates'][1:]]).buffer(0)
    if t == 'MultiPolygon':
        return unary_union([Polygon(ring(p[0]), [ring(h) for h in p[1:]]).buffer(0) for p in gj['coordinates']])
    if t == 'LineString':
        return LineString(ring(gj['coordinates']))
    if t == 'MultiLineString':
        return MultiLineString([ring(l) for l in gj['coordinates']])
    return None


def geojson(name):
    d = json.load(open(os.path.join(RAW, name)))
    for f in d['features']:
        if f.get('geometry'):
            yield f['properties'], proj_geom(f['geometry'])


SHAPES = []          # (kind, polygon, sub)


def add(kind, g, sub=0, clip=True, min_area=6.0):
    for p in polys_of(g):
        if clip:
            if not LANDQ.intersects(p):
                continue
            p = p.intersection(LAND)
        for q in polys_of(p):
            q = q.simplify(0.25)
            if q.area >= min_area:
                SHAPES.append((K[kind], q, sub))


# NYC hydrography inside the island: lakes, ponds, the reservoir, streams, marsh, beach
for pr, g in geojson('hydro.geojson'):
    fc = pr.get('feat_code')
    k = {'2600': 'water', '2610': 'water', '2630': 'water', '2640': 'wetland', '2650': 'beach'}.get(fc)
    if k and g is not None and LANDQ.intersects(g):
        inside = g.intersection(LAND)
        if inside.area > 0.6 * g.area or k != 'water':
            add(k, inside)

PARKFEAT = {'4900': 'ballfield', '4920': 'field', '4930': 'field', '4950': 'pool', '4960': 'track', '4970': 'rink', '4985': 'garden'}
COURTSUB = {'491010': ('court', 1), '491020': ('court', 2), '491030': ('handball', 0), '491060': ('tennis', 0), '491070': ('court', 3),
            '491040': ('court', 4), '491050': ('court', 5), '491000': ('court', 5)}
for pr, g in geojson('parkfeat.geojson'):
    fc, sc = pr.get('feat_code'), pr.get('sub_code')
    if fc == '4910':
        k, sub = COURTSUB.get(sc, ('court', 5))
        add(k, g, sub)
    elif fc in PARKFEAT:
        add(PARKFEAT[fc], g, 1 if sc == '490010' else 0)

for pr, g in geojson('openother.geojson'):
    k = {'2500': 'cemetery', '2510': 'rec', '2520': 'vacant'}.get(pr.get('feature_co'))
    if k:
        add(k, g)
for pr, g in geojson('plazas.geojson'):
    add('plaza', g)
for pr, g in geojson('parking.geojson'):
    add('parking', g)
for pr, g in geojson('medians.geojson'):
    sc = pr.get('sub_code')
    k = 'median' if sc == '360050' else 'paint' if sc == '360010' else 'island'
    add(k, g, min_area=3.0)
PIERS = []
for pr, g in geojson('hydrostruct.geojson'):
    fc = pr.get('feat_code')
    if fc in ('2800', '2810') and g is not None and g.distance(LAND) < 40:
        for p in polys_of(g):
            if p.area > 20:
                PIERS.append(p)
                add('pier', p, 1 if fc == '2810' else 0, clip=False)
for pr, g in geojson('boardwalk.geojson'):
    if g is not None and g.distance(LAND) < 40:
        add('boardwalk', g, clip=False)

# OpenStreetMap
osm = json.load(open(os.path.join(RAW, 'osm.json')))['elements']


def way_geom(e, closed_area=True):
    g = e.get('geometry')
    if not g or len(g) < 2:
        return None
    pts = [proj(c['lon'], c['lat']) for c in g]
    if closed_area and len(pts) >= 4 and pts[0] == pts[-1]:
        return Polygon(pts).buffer(0)
    return LineString(pts)


def rel_geom(e):
    outer, inner = [], []
    for m in e.get('members', []):
        if m.get('type') != 'way' or not m.get('geometry'):
            continue
        ln = LineString([proj(c['lon'], c['lat']) for c in m['geometry']])
        (inner if m.get('role') == 'inner' else outer).append(ln)
    o = unary_union(list(polygonize(unary_union(outer)))) if outer else None
    if o is None or o.is_empty:
        return None
    if inner:
        i = unary_union(list(polygonize(unary_union(inner))))
        o = o.difference(i)
    return o.buffer(0)


PATHW = {'footway': 2.6, 'path': 2.0, 'cycleway': 3.2, 'bridleway': 3.4, 'track': 3.0, 'pedestrian': 4.0, 'steps': 2.6}
PATHS = []               # (LineString, width, highway)
ROCKS, FOUNTAINS = [], []
OSM_PITCH = []
RAILS = []
for e in osm:
    t = e.get('tags', {})
    if e['type'] == 'node':
        x, z = proj(e['lon'], e['lat'])
        if not LANDQ.contains(Point(x, z)):
            continue
        if t.get('amenity') == 'fountain':
            FOUNTAINS.append((x, z, 3.5))
        elif t.get('natural') in ('rock', 'stone'):
            ROCKS.append((x, z, 2.2))
        continue
    g = rel_geom(e) if e['type'] == 'relation' else way_geom(e)
    if g is None or g.is_empty:
        continue
    hw = t.get('highway')
    if hw in PATHW and isinstance(g, LineString) and t.get('area') != 'yes':
        if t.get('footway') in ('sidewalk', 'crossing', 'traffic_island') or t.get('tunnel') in ('yes', 'building_passage') \
                or t.get('indoor') == 'yes' or t.get('level', '0').startswith('-') or t.get('layer', '0').startswith('-'):
            continue
        w = PATHW[hw]
        try:
            w = max(1.5, min(8.0, float(t.get('width', '').split()[0]))) if t.get('width') else w
        except ValueError:
            pass
        PATHS.append((g, w, hw))
        continue
    if hw == 'pedestrian' and isinstance(g, Polygon):
        add('plaza', g)
        continue
    nat, lu, le, am, mm, rw = t.get('natural'), t.get('landuse'), t.get('leisure'), t.get('amenity'), t.get('man_made'), t.get('railway')
    if rw in ('rail', 'light_rail') and isinstance(g, LineString):
        if t.get('bridge') != 'yes' and t.get('tunnel') != 'yes' and t.get('covered') != 'yes' and t.get('layer', '0') == '0':
            RAILS.append(g)
        continue
    if not isinstance(g, (Polygon, MultiPolygon)):
        if mm == 'pier' and isinstance(g, LineString) and g.distance(LAND) < 40:
            p = g.buffer(2.0, cap_style='flat')
            PIERS.append(p)
            add('pier', p, clip=False)
        continue
    if nat == 'water' or am == 'fountain':
        add('water', g)
        if am == 'fountain':
            c = g.centroid
            FOUNTAINS.append((c.x, c.y, min(9.0, max(2.0, math.sqrt(g.area / math.pi) * 0.55))))
    elif nat in ('wood', 'scrub') or lu == 'forest':
        add('wood', g, 1 if nat == 'scrub' else 0)
    elif nat == 'bare_rock':
        add('rock', g)
    elif nat == 'wetland':
        add('wetland', g)
    elif nat == 'beach':
        add('beach', g)
    elif lu in ('grass', 'meadow'):
        add('lawn', g, 1 if lu == 'meadow' else 0)
    elif lu == 'flowerbed' or le == 'garden':
        add('garden', g, 1 if lu == 'flowerbed' else 0)
    elif le == 'playground':
        add('playground', g)
    elif le == 'dog_park':
        add('dogrun', g)
    elif le == 'track':
        add('track', g)
    elif le == 'pitch':
        OSM_PITCH.append((t.get('sport', ''), g))
    elif mm in ('pier', 'breakwater') and g.distance(LAND) < 40:
        PIERS.append(g)
        add('pier', g, 1 if mm == 'breakwater' else 0, clip=False)

# OSM pitches fill in what the city's survey does not have (school and private courts and fields)
SPORTY = [p for k, p, _ in SHAPES if KINDS[k] in ('court', 'handball', 'tennis', 'ballfield', 'field', 'track', 'pool', 'rink')]
ST = STRtree(SPORTY) if SPORTY else None
for sport, g in OSM_PITCH:
    if ST is not None and any(SPORTY[i].intersection(g).area > 0.3 * g.area for i in ST.query(g)):
        continue
    s = sport.split(';')[0]
    k = {'basketball': ('court', 1), 'tennis': ('tennis', 0), 'handball': ('handball', 0), 'baseball': ('ballfield', 0),
         'softball': ('ballfield', 0), 'soccer': ('field', 0), 'american_football': ('field', 0), 'volleyball': ('court', 3)}.get(s, ('court', 5))
    add(k[0], g, k[1])
print('shapes', len(SHAPES), 'paths', len(PATHS), 'rails', len(RAILS), 'fountains', len(FOUNTAINS), 'rocks', len(ROCKS))


# ---------------------------------------------------------------- paths: the real ones, off the streets
def frac_in(line, prep_geom, step=4.0):
    n = max(2, int(line.length / step))
    hit = sum(1 for i in range(n + 1) if prep_geom.contains(line.interpolate(i / n, normalized=True)))
    return hit / (n + 1)


BLDU = unary_union([g for g, _ in BLD])
BLDQ = prepared.prep(BLDU)
keep = []
for ln, w, hw in PATHS:
    if not LANDQ.intersects(ln) and not any(p.intersects(ln) for p in PIERS):
        continue
    inpark = frac_in(ln, PARKQ) > 0.5
    if not inpark and frac_in(ln, WALKQ) > 0.4:
        continue                                      # a pavement drawn as a footway
    if frac_in(ln, BLDQ) > 0.4:
        continue                                      # through a building or an arcade
    keep.append((ln, w, hw, inpark))
PATHS = keep
pathpoly = unary_union([ln.buffer(w / 2, cap_style='flat', join_style='round', quad_segs=3) for ln, w, hw, _ in PATHS if hw != 'steps'])
pathpoly = pathpoly.intersection(LAND.union(unary_union(PIERS))) if PIERS else pathpoly.intersection(LAND)
add('path', pathpoly.simplify(0.12), clip=False, min_area=2.0)
steps = unary_union([ln.buffer(w / 2, cap_style='flat') for ln, w, hw, _ in PATHS if hw == 'steps'])
add('steps', steps, clip=True, min_area=1.0)
print('paths kept', len(PATHS))

# ---------------------------------------------------------------- streets win: no lawn or court printed across a road
ON_ROAD = {'plaza', 'median', 'island', 'paint', 'pier', 'boardwalk'}
cut = []
for k, p, sub in SHAPES:
    if KINDS[k] not in ON_ROAD:
        hits = [CUTS[i] for i in CUTT.query(p) if CUTS[i].intersects(p)]
        if hits:
            p = p.difference(unary_union(hits))
    for q in polys_of(p):
        if q.area >= (1.0 if KINDS[k] in ('path', 'steps', 'median', 'island', 'paint') else 6.0):
            cut.append((k, q, sub))
print('shapes', len(SHAPES), '->', len(cut), 'after the streets')
SHAPES = cut
pathpoly = unary_union([p for k, p, _ in SHAPES if KINDS[k] == 'path'])

# ---------------------------------------------------------------- yards: whatever is left between the buildings and the pavements
# Behind the low-rise rows that is back gardens, between the towers it is paved courtyards, and open ground
# beside a highway or a ramp is a grass verge.  Worked out tile by tile.
t0 = time.time()
COVER = unary_union([p for _, p, _ in SHAPES] + [PARKU])
COVERT = STRtree(polys_of(COVER))
COVERL = polys_of(COVER)
WALKT = STRtree(polys_of(WALKU))
WALKL = polys_of(WALKU)
BLDL = [g for g, _ in BLD]
n_yard = [0, 0, 0]
YARDS = []
lx0, lz0, lx1, lz1 = LAND.bounds
for tx in range(int(math.floor(lx0 / TILE)), int(math.floor(lx1 / TILE)) + 1):
    for tz in range(int(math.floor(lz0 / TILE)), int(math.floor(lz1 / TILE)) + 1):
        b = box(tx * TILE, tz * TILE, (tx + 1) * TILE, (tz + 1) * TILE)
        if not LANDQ.intersects(b):
            continue
        bx0, bz0, bx1, bz1 = tx * TILE - 1, tz * TILE - 1, (tx + 1) * TILE + 1, (tz + 1) * TILE + 1
        land = shapely.make_valid(shapely.clip_by_rect(LAND, bx0, bz0, bx1, bz1))
        taken = [shapely.clip_by_rect(g, bx0, bz0, bx1, bz1) for g in
                 [BLDL[i] for i in BLDT.query(b)] + [WALKL[i] for i in WALKT.query(b)] + [COVERL[i] for i in COVERT.query(b)]]
        try:
            rest = land.difference(shapely.make_valid(unary_union(taken)).buffer(0.05)) if taken else land
            rest = shapely.make_valid(rest.buffer(-0.4, join_style='mitre').buffer(0.4, join_style='mitre')).intersection(b)
        except shapely.errors.GEOSException:
            continue
        for q in polys_of(rest):
            if q.area < 25:
                continue
            q = q.simplify(0.45)
            near = [BLD[i][1] for i in BLDT.query(q.buffer(2.5)) if BLD[i][0].distance(q) < 2.5]
            if not near:
                YARDS.append((K['yard'], q, 1))
                n_yard[2] += 1
            elif sorted(near)[len(near) // 2] < 26:
                YARDS.append((K['yard'], q, 0))
                n_yard[0] += 1
            else:
                YARDS.append((K['courtyard'], q, 0))
                n_yard[1] += 1
print('yards', n_yard[0], 'courtyards', n_yard[1], 'verges', n_yard[2], '%.0f s' % (time.time() - t0))
SHAPES = YARDS + SHAPES

# ---------------------------------------------------------------- what is where (for the planting and furniture)
by_kind = defaultdict(list)
for k, p, sub in SHAPES:
    by_kind[KINDS[k]].append(p)
U = {k: unary_union(v) for k, v in by_kind.items()}
EMPTY = Polygon()


def u(*kinds):
    return unary_union([U.get(k, EMPTY) for k in kinds])


WATERU = u('water', 'pool', 'wetland')
HARD = u('court', 'handball', 'tennis', 'ballfield', 'field', 'track', 'rink', 'pool', 'playground', 'plaza', 'parking', 'dogrun', 'rec', 'vacant', 'rail')
LAWNU = u('lawn')
WOODU = u('wood')
PATHU = pathpoly
BLOCKED = unary_union([WATERU, HARD, PATHU.buffer(1.6), ROADU, BLDU.buffer(1.0)])
BLOCKQ = prepared.prep(BLOCKED)
LAWNQ = prepared.prep(LAWNU)
WOODQ = prepared.prep(WOODU)
WATERQ = prepared.prep(WATERU.buffer(1.5))

TREES = []           # (x, z, shape, crown radius m, height m)
PROPS_OUT = []       # (kind, x, z, yaw, param)
RUNS_OUT = []        # (kind, x0, z0, x1, z1)


def tree(x, z, shape_, r, h):
    TREES.append((x, z, shape_, r, h))


def prop(kind, x, z, yaw, param=0, param2=0):
    PROPS_OUT.append((P[kind], x, z, yaw, param, param2))


def facing(dx, dz):
    """The yaw that turns a kit's front (+z) to face along (dx, dz)."""
    return math.atan2(dx, dz)


def run(kind, a, b):
    if math.hypot(b[0] - a[0], b[1] - a[1]) > 0.5:
        RUNS_OUT.append((R[kind], a[0], a[1], b[0], b[1]))


def ring_runs(kind, poly, inset=0.0, skip=lambda m: False, gap=None):
    """A fence along a polygon's outline (inset inward), skipping edges where skip(midpoint) holds."""
    p = poly.buffer(-inset, join_style='mitre') if inset else poly
    for q in polys_of(p):
        cs = list(q.exterior.coords)
        for i in range(len(cs) - 1):
            a, b = cs[i], cs[i + 1]
            m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            if skip(m):
                continue
            if gap and i == 0:
                # a gate: leave the middle of the first long edge open
                L = math.hypot(b[0] - a[0], b[1] - a[1])
                if L > gap * 2:
                    t0, t1 = 0.5 - gap / (2 * L), 0.5 + gap / (2 * L)
                    run(kind, a, (a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0))
                    run(kind, (a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1), b)
                    continue
            run(kind, a, b)


# ---------------------------------------------------------------- street trees: the census
SHAPE_OF = {'honeylocust': AIRY, 'Sophora': AIRY, 'Kentucky coffeetree': AIRY, 'Callery pear': OVAL, 'ginkgo': OVAL,
            'pin oak': OVAL, 'Chinese elm': ROUND, 'eastern redcedar': PINE, 'Japanese black pine': PINE, 'white pine': PINE,
            'Norway spruce': PINE, 'blue spruce': PINE, 'Atlantic white cedar': PINE, 'Douglas-fir': PINE, 'Scots pine': PINE}
for t in json.load(open(os.path.join(RAW, 'trees.json'))):
    try:
        x, z = proj(float(t['longitude']), float(t['latitude']))
        dbh = float(t.get('tree_dbh') or 6)
    except (KeyError, ValueError):
        continue
    if not LANDQ.contains(Point(x, z)):
        continue
    dbh = max(2.0, min(36.0, dbh))
    sh = SHAPE_OF.get(t.get('spc_common', ''), ROUND)
    r = 1.1 + dbh * 0.115
    h = 3.2 + dbh * 0.42
    if sh == OVAL:
        r *= 0.8
    tree(x, z, sh, min(r, 5.5), min(h, 17.0))
n_street = len(TREES)
print('street trees', n_street)


# ---------------------------------------------------------------- park trees: planted to a plan
def mix_shape(x, z):
    v = hsh(round(x / 23), round(z / 23))          # neighbouring trees are often the same species
    return ROUND if v < 0.62 else AIRY if v < 0.82 else OVAL if v < 0.95 else PINE


def park_tree(x, z, scale=1.0):
    s = mix_shape(x, z)
    j = hsh(x, z, 7)
    r = (3.2 + j * 2.2) * scale
    tree(x, z, s, r * (0.8 if s == OVAL else 0.7 if s == PINE else 1.0), (8.0 + j * 7.0) * scale)


TAKEN = defaultdict(list)


def free_spot(x, z, d):
    cx, cz = int(x // 12), int(z // 12)
    for a in range(cx - 1, cx + 2):
        for b in range(cz - 1, cz + 2):
            for (ox, oz) in TAKEN[(a, b)]:
                if (ox - x) ** 2 + (oz - z) ** 2 < d * d:
                    return False
    return True


def take(x, z):
    TAKEN[(int(x // 12), int(z // 12))].append((x, z))


def plant(x, z, d, scale=1.0, need_park=True):
    if need_park and not PARKQ.contains(Point(x, z)):
        return False
    if BLOCKQ.contains(Point(x, z)) or not free_spot(x, z, d):
        return False
    take(x, z)
    park_tree(x, z, scale)
    return True


# 1. along the paths: both sides, every 10 m, a step off the edge (an allee where a path crosses open ground)
for ln, w, hw, inpark in PATHS:
    if hw in ('steps',) or ln.length < 20:
        continue
    off = w / 2 + 3.0
    left, right = ln.parallel_offset(off, 'left', join_style='round'), ln.parallel_offset(off, 'right', join_style='round')
    spacing = 13.0 if inpark else 16.0
    for side in (left, right):
        for part in (side.geoms if hasattr(side, 'geoms') else [side]):
            if part.is_empty or part.length < 4:
                continue
            n = int(part.length / spacing)
            for i in range(n + 1):
                p = part.interpolate((i + 0.5) * spacing if n else part.length / 2)
                if LAWNQ.contains(p) and hsh(p.x, p.y, 3) < 0.7:
                    continue                          # where a path runs past a lawn, the lawn side stays mostly open
                plant(p.x, p.y, 8.5, 1.0, need_park=inpark)
print('path trees', len(TREES) - n_street)

# 1b. back gardens: a tree in each garden big enough for one, never against a wall
m0 = len(TREES)
for k, p, sub in SHAPES:
    if KINDS[k] != 'yard' or sub != 0 or p.area < 70:
        continue
    inner = p.buffer(-3.0)
    if inner.is_empty:
        continue
    x0, z0, x1, z1 = inner.bounds
    for i in range(int((x1 - x0) // 11) + 1):
        for j in range(int((z1 - z0) // 11) + 1):
            x, z = x0 + 5.5 + i * 11 + (hsh(i, j, x0) - .5) * 4, z0 + 5.5 + j * 11 + (hsh(j, i, z0) - .5) * 4
            if inner.contains(Point(x, z)) and free_spot(x, z, 9.0):
                take(x, z)
                tree(x, z, ROUND if hsh(x, z) < .7 else AIRY, 2.6 + hsh(z, x) * 1.6, 7.0 + hsh(x, z, 2) * 5)
print('yard trees', len(TREES) - m0)

# 2. the woods: dense, irregular
m0 = len(TREES)
for wd in polys_of(WOODU):
    x0, z0, x1, z1 = wd.bounds
    wq = prepared.prep(wd)
    step = 7.5
    zi = 0
    z = z0
    while z < z1:
        x = x0 + (zi % 2) * step / 2
        while x < x1:
            jx, jz = (hsh(x, z, 1) - .5) * step * .8, (hsh(x, z, 2) - .5) * step * .8
            px, pz = x + jx, z + jz
            if wq.contains(Point(px, pz)):
                plant(px, pz, 5.0, 0.9 + hsh(px, pz) * 0.3, need_park=False)
            x += step
        z += step * 0.87
        zi += 1
print('wood trees', len(TREES) - m0)

# 3. groves at the edges of the open ground, and glades between them (parks only)
m0 = len(TREES)
for name, pk in PARKS:
    if pk.area < 400:
        continue
    x0, z0, x1, z1 = pk.bounds
    kq = prepared.prep(pk)
    small = pk.area < 2500
    if small:
        # a small square: trees round its edge, the middle kept for people
        ring = pk.buffer(-3.5).exterior if not pk.buffer(-3.5).is_empty and isinstance(pk.buffer(-3.5), Polygon) else None
        if ring is not None:
            n = max(1, int(ring.length / 9))
            for i in range(n):
                p = ring.interpolate(i / n, normalized=True)
                plant(p.x, p.y, 7.0, 0.85)
        continue
    step = 10.0
    z = z0
    while z < z1:
        x = x0
        while x < x1:
            px, pz = x + (hsh(x, z, 4) - .5) * 6, z + (hsh(x, z, 5) - .5) * 6
            pt = Point(px, pz)
            if kq.contains(pt) and not WOODQ.contains(pt):
                # groves: a low-frequency field decides where trees gather; lawns get only the odd specimen tree
                field = (hsh(round(px / 60), round(pz / 60), 9) * .6 + hsh(round(px / 25), round(pz / 25), 8) * .4)
                if LAWNQ.contains(pt):
                    if hsh(px, pz, 6) < 0.035:
                        plant(px, pz, 30.0, 1.25)
                elif field > 0.42:
                    plant(px, pz, 8.0)
            x += step
        z += step
print('grove trees', len(TREES) - m0)

# ---------------------------------------------------------------- furniture along the paths
for ln, w, hw, inpark in PATHS:
    if ln.length < 16 or hw in ('steps', 'track'):
        continue
    L = ln.length
    seat = hw in ('footway', 'pedestrian', 'path')
    d = 12.0 + hsh(ln.coords[0][0], ln.coords[0][1]) * 10
    k = 0
    while d < L - 6:
        p = ln.interpolate(d)
        q = ln.interpolate(min(L, d + 1.0))
        tx, tz = q.x - p.x, q.y - p.y
        tl = math.hypot(tx, tz) or 1
        nx, nz = -tz / tl, tx / tl
        side = 1 if k % 2 == 0 else -1
        lx, lz = p.x + nx * side * (w / 2 + 0.55), p.y + nz * side * (w / 2 + 0.55)
        if not WATERQ.contains(Point(lx, lz)) and not ROADQ.contains(Point(lx, lz)) and LANDQ.contains(Point(lx, lz)) and free_spot(lx, lz, 2.0):
            prop('lamp', lx, lz, math.atan2(-nx * side, -nz * side))
            take(lx, lz)
        # a bench half way to the next lamp, on the side away from it, facing the path; every other one with a bin beside it
        if seat and d + 16 < L - 4:
            b = ln.interpolate(d + 16)
            q2 = ln.interpolate(min(L, d + 17))
            tx, tz = q2.x - b.x, q2.y - b.y
            tl = math.hypot(tx, tz) or 1
            nx, nz = -tz / tl, tx / tl
            bx, bz = b.x - nx * side * (w / 2 + 0.75), b.y - nz * side * (w / 2 + 0.75)
            pt = Point(bx, bz)
            if not WATERQ.contains(pt) and not ROADQ.contains(pt) and LANDQ.contains(pt) and free_spot(bx, bz, 2.2):
                prop('bench', bx, bz, math.atan2(nx * side, nz * side))
                take(bx, bz)
                if k % 2 == 0:
                    ex, ez = bx + tx / tl * 1.6, bz + tz / tl * 1.6
                    prop('bin', ex, ez, 0)
                    take(ex, ez)
        d += 32.0
        k += 1

# ---------------------------------------------------------------- shaped places: an oriented box for each piece of ground


def obb(p):
    r = p.minimum_rotated_rectangle
    cs = list(r.exterior.coords) if isinstance(r, Polygon) else [(0, 0)] * 5
    c = p.centroid
    e1 = (cs[1][0] - cs[0][0], cs[1][1] - cs[0][1])
    e2 = (cs[2][0] - cs[1][0], cs[2][1] - cs[1][1])
    l1, l2 = math.hypot(*e1), math.hypot(*e2)
    if l1 >= l2:
        ang, hx, hz = math.atan2(e1[1], e1[0]), l1 / 2, l2 / 2
    else:
        ang, hx, hz = math.atan2(e2[1], e2[0]), l2 / 2, l1 / 2
    rc = r.centroid if isinstance(r, Polygon) else c
    return rc.x, rc.y, ang, hx, hz


def local(o, u, v):
    """Point at (u, v) in the box's frame (u along the long side)."""
    cx, cz, a, hx, hz = o
    ca, sa = math.cos(a), math.sin(a)
    return cx + ca * u - sa * v, cz + sa * u + ca * v


SHAPE_INFO = []      # per shape: (cx, cz, ang, hx, hz, sub2)
COURT = {'court': (28.0, 15.5), 'tennis': (36.6, 18.3), 'handball': (12.0, 7.6)}
for idx, (k, p, sub) in enumerate(SHAPES):
    kind = KINDS[k]
    o = obb(p)
    cx, cz, a, hx, hz = o
    sub2 = 0
    if kind in COURT:
        L, Wd = COURT[kind]
        if kind == 'court' and sub == 2:
            L = 15.0
        # how many courts the polygon holds, side by side along its long side or end to end
        nu1, nv1 = max(1, round(2 * hx / L)), max(1, round(2 * hz / Wd))
        nu2, nv2 = max(1, round(2 * hx / Wd)), max(1, round(2 * hz / L))
        e1 = abs(2 * hx / nu1 - L) / L + abs(2 * hz / nv1 - Wd) / Wd
        e2 = abs(2 * hx / nu2 - Wd) / Wd + abs(2 * hz / nv2 - L) / L
        if e2 < e1:                       # the courts run across the box: turn the box a quarter
            a += math.pi / 2
            hx, hz = hz, hx
            nu, nv = nv2, nu2
        else:
            nu, nv = nu1, nv1
        nu, nv = min(nu, 15), min(nv, 15)
        sub2 = nu * 16 + nv
        o = (cx, cz, a, hx, hz)
        cu, cv = 2 * hx / nu, 2 * hz / nv
        if p.area > 60:
            ring_runs('chainlink', p, 0.3, gap=2.4)
        ux, uz = math.cos(a), math.sin(a)
        for i in range(nu):
            for j in range(nv):
                u0 = -hx + cu * (i + 0.5)
                v0 = -hz + cv * (j + 0.5)
                if kind == 'court' and sub in (1, 3, 4, 5):
                    for sgn in (-1, 1):
                        x, z = local(o, u0 + sgn * (cu / 2 - 1.0), v0)
                        if sub == 1 or sub == 5:
                            prop('hoop', x, z, facing(-sgn * ux, -sgn * uz))
                    if sub == 3:
                        x, z = local(o, u0, v0)
                        prop('net', x, z, facing(ux, uz), 1)
                elif kind == 'court' and sub == 2:
                    x, z = local(o, u0 - (cu / 2 - 1.0), v0)
                    prop('hoop', x, z, facing(ux, uz))
                elif kind == 'tennis':
                    x, z = local(o, u0, v0)
                    prop('net', x, z, facing(ux, uz), 0)
                elif kind == 'handball':
                    x, z = local(o, u0 - cu / 2 + 0.3, v0)
                    prop('wall', x, z, facing(ux, uz), 0)
    elif kind == 'ballfield':
        # home plate at the polygon's sharpest corner, the diamond opening into the field
        cs = list(p.exterior.coords)[:-1]
        best, bi = 9, 0
        n = len(cs)
        for i in range(n):
            ax, az = cs[i - 1][0] - cs[i][0], cs[i - 1][1] - cs[i][1]
            bx, bz = cs[(i + 1) % n][0] - cs[i][0], cs[(i + 1) % n][1] - cs[i][1]
            la, lb = math.hypot(ax, az), math.hypot(bx, bz)
            if la < 4 or lb < 4:
                continue
            ang_ = math.acos(max(-1, min(1, (ax * bx + az * bz) / (la * lb))))
            if ang_ < best:
                best, bi = ang_, i
        hxp, hzp = cs[bi]
        c = p.centroid
        a = math.atan2(c.y - hzp, c.x - hxp)
        depth = min(110.0, max(30.0, math.hypot(c.x - hxp, c.y - hzp) * 1.6))
        hxp += math.cos(a) * 3.0
        hzp += math.sin(a) * 3.0
        o = (hxp, hzp, a, depth, depth)
        # the backstop behind home
        for s in range(-3, 3):
            a0, a1 = a + math.pi + s * 0.28, a + math.pi + (s + 1) * 0.28
            run('chainlink', (hxp + math.cos(a0) * 6, hzp + math.sin(a0) * 6), (hxp + math.cos(a1) * 6, hzp + math.sin(a1) * 6))
    elif kind == 'playground' and p.area > 80:
        # a fenced yard: the climbing frame in the middle, swings at one end, the sprinkler at the other,
        # benches for the grown-ups along both long sides and a drinking fountain by the gate
        ring_runs('lowfence', p, 0.4, gap=2.0)
        ux, uz, vx, vz = math.cos(a), math.sin(a), -math.sin(a), math.cos(a)
        x, z = local(o, 0, 0)
        prop('climber', x, z, facing(ux, uz), min(2, int(p.area // 500)))
        if hx > 9:
            x, z = local(o, hx * 0.55, 0)
            if p.contains(Point(x, z)):
                prop('swings', x, z, facing(vx, vz))
        if p.area > 500 and hx > 9:
            x, z = local(o, -hx * 0.55, 0)
            if p.contains(Point(x, z)):
                prop('spray', x, z, 0)
        if p.area > 250:
            for sgn in (-1, 1):
                x, z = local(o, 0, sgn * (hz - 1.3))
                if p.contains(Point(x, z)):
                    prop('bench', x, z, facing(-sgn * vx, -sgn * vz))
            cs0 = list(p.exterior.coords)
            gx, gz = (cs0[0][0] + cs0[1][0]) / 2, (cs0[0][1] + cs0[1][1]) / 2
            c = p.centroid
            dx, dz = c.x - gx, c.y - gz
            dl = math.hypot(dx, dz) or 1
            x, z = gx + dx / dl * 2.0 + dz / dl * 2.2, gz + dz / dl * 2.0 - dx / dl * 2.2
            if p.contains(Point(x, z)):
                prop('drinker', x, z, facing(-dx, -dz))
    elif kind == 'plaza':
        # planters along the edges that face a road, benches along the others, cafe tables in a grid in big plazas
        cs = list(p.exterior.coords)
        for i in range(len(cs) - 1):
            ax_, az_ = cs[i]
            bx_, bz_ = cs[i + 1]
            L = math.hypot(bx_ - ax_, bz_ - az_)
            if L < 6:
                continue
            tx, tz = (bx_ - ax_) / L, (bz_ - az_) / L
            nx, nz = -tz, tx
            mx, mz = (ax_ + bx_) / 2 + nx * 1.4, (az_ + bz_) / 2 + nz * 1.4
            if not p.contains(Point(mx, mz)):
                nx, nz = -nx, -nz
            facing_road = ROADQ.contains(Point((ax_ + bx_) / 2 - nx * 2.5, (az_ + bz_) / 2 - nz * 2.5))
            stepd = 12.0 if facing_road else 16.0
            nn = int(L / stepd)
            for j in range(nn):
                t = (j + 0.5) * L / nn if nn else L / 2
                x, z = ax_ + tx * t + nx * 1.3, az_ + tz * t + nz * 1.3
                if not p.contains(Point(x, z)) or not free_spot(x, z, 2.5):
                    continue
                take(x, z)
                if facing_road:
                    prop('planter', x, z, facing(nx, nz))
                else:
                    prop('bench', x, z, facing(nx, nz))
        if p.area > 600:
            inner = p.buffer(-4.0)
            for i in range(-int(hx / 7), int(hx / 7) + 1):
                for j in range(-int(hz / 7), int(hz / 7) + 1):
                    if (i + j) % 2:
                        continue
                    x, z = local(o, i * 7.0, j * 7.0)
                    if inner.contains(Point(x, z)) and free_spot(x, z, 3.0) and not in_building(x, z, 1.0):
                        take(x, z)
                        prop('table', x, z, a + (i * 0.7 + j * 0.3))
        if p.area > 2500:
            # a bosque: a grid of trees through the middle of a big plaza
            inner = p.buffer(-6.0)
            for i in range(-int(hx / 10), int(hx / 10) + 1):
                for j in range(-int(hz / 10), int(hz / 10) + 1):
                    x, z = local(o, i * 10.0 + 3.5, j * 10.0 + 3.5)
                    if inner.contains(Point(x, z)) and free_spot(x, z, 4.0) and not in_building(x, z, 2.0):
                        take(x, z)
                        tree(x, z, AIRY, 3.2, 9.0)
    elif kind == 'parking' and p.area > 300:
        inner = p.buffer(-4.0)
        for i in range(-int(hx / 28), int(hx / 28) + 1):
            for j in range(-int(hz / 28), int(hz / 28) + 1):
                x, z = local(o, i * 28.0, j * 28.0)
                if inner.contains(Point(x, z)):
                    prop('pole', x, z, a)
        # the attendant's booth at the corner nearest the street
        best = None
        for (x, z) in list(p.exterior.coords)[:-1]:
            dd = ROADU.distance(Point(x, z))
            if best is None or dd < best[0]:
                best = (dd, x, z)
        if best and best[0] < 12:
            c = p.centroid
            dx, dz = c.x - best[1], c.y - best[2]
            dl = math.hypot(dx, dz) or 1
            x, z = best[1] + dx / dl * 3.5, best[2] + dz / dl * 3.5
            if p.contains(Point(x, z)):
                prop('booth', x, z, facing(-dx, -dz))
    elif kind == 'vacant' and p.area > 120:
        ring_runs('hoarding', p, 0.2)
    elif kind == 'dogrun' and p.area > 60:
        ring_runs('lowfence', p, 0.3, gap=1.6)
    elif kind == 'cemetery':
        # headstones in rows, set back from the paths
        inner = p.buffer(-3.0)
        for i in range(-int(hx / 2.6), int(hx / 2.6) + 1):
            for j in range(-int(hz / 3.4), int(hz / 3.4) + 1):
                x, z = local(o, i * 2.6 + (hsh(i, j) - .5) * .6, j * 3.4)
                if inner.contains(Point(x, z)) and hsh(i, j, 3) < 0.55 and not BLOCKQ.contains(Point(x, z)):
                    prop('stone', x, z, facing(-math.sin(a), math.cos(a)) + (hsh(i, j, 4) - .5) * .25, int(hsh(i, j, 5) * 3))
    elif kind == 'median' and hz > 1.4 and hx > 8:
        n = int(2 * hx / 7)
        for i in range(n):
            x, z = local(o, -hx + 3.5 + i * 7, 0)
            if p.contains(Point(x, z)):
                prop('shrub', x, z, a, int(hsh(x, z) * 3))
    elif kind == 'pier':
        def landward(m):
            return LANDQ.contains(Point(m[0], m[1])) or LAND.distance(Point(m[0], m[1])) < 2.5
        ring_runs('railing', p, 0.35, skip=landward)
        if hx > 14:
            n = int(2 * hx / 24)
            for i in range(n + 1):
                for sgn in (-1, 1):
                    if hz < 5:
                        continue
                    x, z = local(o, -hx + 10 + i * 24, sgn * (hz - 1.3))
                    if p.contains(Point(x, z)) and not landward((x, z)):
                        prop('pierlamp', x, z, a)
                        x2, z2 = local(o, -hx + 22 + i * 24, sgn * (hz - 1.6))
                        if i < n and p.contains(Point(x2, z2)):
                            prop('bench', x2, z2, facing(-sgn * math.sin(a), sgn * math.cos(a)))
    SHAPE_INFO.append((o[0], o[1], o[2], o[3], o[4], sub2))

# ---------------------------------------------------------------- the esplanades: where a park meets the river
shore = LAND.boundary
n_esp = 0
for ln in (shore.geoms if hasattr(shore, 'geoms') else [shore]):
    L = ln.length
    d = 0.0
    seg = 4.0
    prev = None
    k = 0
    while d < L:
        p = ln.interpolate(d)
        q = ln.interpolate(min(L, d + 1.0))
        tx, tz = q.x - p.x, q.y - p.y
        tl = math.hypot(tx, tz) or 1
        nx, nz = -tz / tl, tx / tl
        ix, iz = p.x + nx * 2.0, p.y + nz * 2.0
        if not LANDQ.contains(Point(ix, iz)):
            nx, nz = -nx, -nz
        probe = Point(p.x + nx * 8, p.y + nz * 8)
        ok_ = PARKQ.contains(probe) and not ROADQ.contains(Point(p.x + nx * 3, p.y + nz * 3))
        cur = (p.x + nx * 0.6, p.y + nz * 0.6)
        if ok_ and prev is not None:
            run('railing', prev, cur)
            n_esp += 1
            if k % 8 == 0:
                lx, lz = p.x + nx * 2.2, p.y + nz * 2.2
                if free_spot(lx, lz, 3):
                    prop('pierlamp', lx, lz, math.atan2(nx, nz))
                    take(lx, lz)
            if k % 11 == 5:
                bx, bz = p.x + nx * 3.4, p.y + nz * 3.4
                if free_spot(bx, bz, 3) and not BLOCKQ.contains(Point(bx, bz)):
                    prop('bench', bx, bz, math.atan2(-nx, -nz))
                    take(bx, bz)
        prev = cur if ok_ else None
        d += seg
        k += 1
print('esplanade railing runs', n_esp)

# ---------------------------------------------------------------- fountains, rocks, rails
for x, z, r in FOUNTAINS:
    prop('fountain', x, z, 0, max(1, min(9, round(r))))
for k, p, sub in SHAPES:
    if KINDS[k] == 'rock' and p.area > 25:
        o = obb(p)
        n = min(6, 1 + int(p.area // 250))
        for i in range(n):
            x, z = local(o, (hsh(i, o[0]) - .5) * o[3] * 1.2, (hsh(i, o[1]) - .5) * o[4] * 1.2)
            if p.contains(Point(x, z)):
                prop('boulder', x, z, hsh(x, z) * 6.28, min(9, int(1 + p.area ** .5 / 8)))
for x, z, r in ROCKS:
    prop('boulder', x, z, hsh(x, z) * 6.28, 2)
for ln in RAILS:
    for part in (ln.intersection(LAND.buffer(5)).geoms if hasattr(ln.intersection(LAND.buffer(5)), 'geoms') else [ln.intersection(LAND.buffer(5))]):
        if part.is_empty or not isinstance(part, LineString):
            continue
        cs = list(part.simplify(0.5).coords)
        for i in range(len(cs) - 1):
            run('rail', cs[i], cs[i + 1])
add('rail', unary_union([ln.buffer(2.3, cap_style='flat') for ln in RAILS]), min_area=4.0)
while len(SHAPE_INFO) < len(SHAPES):         # shapes added after the furniture pass
    k, p, sub = SHAPES[len(SHAPE_INFO)]
    o = obb(p)
    SHAPE_INFO.append((o[0], o[1], o[2], o[3], o[4], 0))

# ---------------------------------------------------------------- cooling towers, on the roofs they stand on
n_ct = 0
for pr, g in geojson('cooling.geojson'):
    for p in polys_of(g):
        c = p.centroid
        if not LANDQ.contains(c) or p.area < 2:
            continue
        o = obb(p)
        # the kit is a 1 m tower: param and param2 are its length and width in quarter metres
        prop('cooling', c.x, c.y, facing(-math.sin(o[2]), math.cos(o[2])), max(4, min(255, int(round(o[3] * 8)))), max(4, min(255, int(round(o[4] * 8)))))
        n_ct += 1
print('cooling towers', n_ct)

# trees never stand in a building, on a road or in the water
TREES = [t for t in TREES if not in_building(t[0], t[1], 0.5) and not WATERQ.contains(Point(t[0], t[1]))]
print('trees total', len(TREES), 'props', len(PROPS_OUT), 'runs', len(RUNS_OUT))


# ---------------------------------------------------------------- write
# ground.bin, little-endian, served gzipped by the host:
#   'GRN1', f32 tile size, f32 grid units per metre, u32 tile count, then per tile: i16 tx, i16 tz, u32 offset, u32 length
#   per tile: u16 shapes, trees, props, runs
#     shape: u8 kind, u8 sub, u8 sub2, u16 rings, then the shape's box (its whole uncut shape's, so patterns run on
#            across the cuts): i16 centre x, z in grid units from the tile origin, u16 angle (65536ths of a
#            turn), u16 half length and half width in grid units;
#            then per ring u16 n and n x (varint dx, varint dz): each vertex in grid units from the tile origin,
#            stored as the step from the vertex before (the first from the origin).  A varint is zigzag LEB128.  Shapes are cut at
#            the tile lines; an edge lying on a tile line is a cut, not a real edge, and has no outline.
#     tree:  varint dx, dz (steps from the tree before, as for rings), u8 shape, u8 crown radius x20, u8 height x8
#     prop:  u8 kind, i16 x, z, u8 yaw (256ths of a turn), u8 param, u8 param2
#     run:   u8 kind, i16 x0, z0, x1, z1
def tkey(x, z):
    return (int(math.floor(x / TILE)), int(math.floor(z / TILE)))


tiles = defaultdict(lambda: {'shapes': [], 'trees': [], 'props': [], 'runs': []})
order = sorted(range(len(SHAPES)), key=lambda i: SHAPES[i][0])
n_pieces = n_verts = 0
for i in order:
    k, p, sub = SHAPES[i]
    x0, z0, x1, z1 = p.bounds
    for tx in range(int(math.floor(x0 / TILE)), int(math.floor(x1 / TILE)) + 1):
        for tz in range(int(math.floor(z0 / TILE)), int(math.floor(z1 / TILE)) + 1):
            b = box(tx * TILE, tz * TILE, (tx + 1) * TILE, (tz + 1) * TILE)
            piece = p if b.contains(p) else p.intersection(b)
            for q in polys_of(piece):
                if q.area < 0.5:
                    continue
                q = shapely.set_precision(q, 1 / Q)
                for qq in polys_of(q):
                    tiles[(tx, tz)]['shapes'].append((i, qq))
                    n_pieces += 1
                    n_verts += len(qq.exterior.coords) + sum(len(h.coords) for h in qq.interiors)
print('shape pieces', n_pieces, 'vertices', n_verts)
for t in TREES:
    tiles[tkey(t[0], t[1])]['trees'].append(t)
for pr_ in PROPS_OUT:
    tiles[tkey(pr_[1], pr_[2])]['props'].append(pr_)
for r_ in RUNS_OUT:
    tiles[tkey((r_[1] + r_[3]) / 2, (r_[2] + r_[4]) / 2)]['runs'].append(r_)


def varint(v):
    """Zigzag LEB128: small steps take a byte."""
    v = (v << 1) ^ (v >> 31)
    out = bytearray()
    while True:
        b = v & 0x7f
        v >>= 7
        if v:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def q16(v, o):
    return max(-32768, min(32767, int(round((v - o) * Q))))


def ang8(a):
    return int(round((a % (2 * math.pi)) / (2 * math.pi) * 256)) & 255


body = bytearray()
index = []
for (tx, tz), T in sorted(tiles.items()):
    ox, oz = tx * TILE, tz * TILE
    start = len(body)
    body += struct.pack('<HHHH', len(T['shapes']), len(T['trees']), len(T['props']), len(T['runs']))
    for i, p in T['shapes']:
        k, _, sub = SHAPES[i]
        cx, cz, a, hx, hz, sub2 = SHAPE_INFO[i]
        rings = [list(p.exterior.coords)[:-1]] + [list(h.coords)[:-1] for h in p.interiors]
        rings = [r for r in rings if len(r) >= 3]
        body += struct.pack('<BBBHhhHHH', k, sub, sub2, len(rings), q16(cx, ox), q16(cz, oz), int(round((a % (2 * math.pi)) / (2 * math.pi) * 65536)) & 0xffff,
                            min(65535, int(round(hx * Q))), min(65535, int(round(hz * Q))))
        for r in rings:
            body += struct.pack('<H', len(r))
            px = pz = 0
            for (x, z) in r:                     # each vertex as the step from the one before
                qx, qz = q16(x, ox), q16(z, oz)
                body += varint(qx - px) + varint(qz - pz)
                px, pz = qx, qz
    px = pz = 0
    for (x, z, s_, r, h) in sorted(T['trees'], key=lambda t: (int(t[1] // 32), t[0])):
        qx, qz = q16(x, ox), q16(z, oz)
        body += varint(qx - px) + varint(qz - pz) + struct.pack('<BBB', s_, min(255, int(r * 20)), min(255, int(h * 8)))
        px, pz = qx, qz
    for (k, x, z, yaw, param, param2) in T['props']:
        body += struct.pack('<BhhBBB', k, q16(x, ox), q16(z, oz), ang8(yaw), param, param2)
    for (k, x0, z0, x1, z1) in T['runs']:
        body += struct.pack('<Bhhhh', k, q16(x0, ox), q16(z0, oz), q16(x1, ox), q16(z1, oz))
    index.append((tx, tz, start, len(body) - start))

head = struct.pack('<4sffI', b'GRN1', TILE, Q, len(index))
for (tx, tz, off, ln) in index:
    head += struct.pack('<hhII', tx, tz, off, ln)
data = head + bytes(body)
with open(os.path.join(OUT, 'ground.bin'), 'wb') as f:
    f.write(data)
print('ground.bin', len(data), 'bytes,', len(gzip.compress(data, 6)), 'gzipped,', len(index), 'tiles')
print('kinds', KINDS)
print('props', PROPS)
print('runs', RUNS)
