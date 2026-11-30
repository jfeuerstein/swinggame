#!/usr/bin/env python3
"""Builds assets/data/places.json: real Manhattan neighbourhoods and subway stations.

  python3 tools/build_places.py <raw_dir> assets/data

Sources: NYC Open Data "2020 Neighborhood Tabulation Areas" (9nt8-h7nd, Dept. of City
Planning) and New York State Open Data "MTA Subway Stations" (39hk-dx4f, MTA).
Uses the same local frame as build_city.py (metres, grid rotated 29 degrees).
"""
import json, math, os, sys
RAW = sys.argv[1] if len(sys.argv) > 1 else 'raw'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'assets/data'
LAT0, LON0 = 40.748441, -73.985664
ROT = math.radians(29.0)
M_LAT, M_LON = 110574.0, 111320.0 * math.cos(math.radians(LAT0))
CR, SR = math.cos(ROT), math.sin(ROT)


def proj(lon, lat):
    e, n = (lon - LON0) * M_LON, (lat - LAT0) * M_LAT
    return (e * CR - n * SR, -(e * SR + n * CR))


def simplify(pts, tol):
    if len(pts) < 4:
        return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]; bx, by = pts[b]
        dx, dy = bx - ax, by - ay; L = math.hypot(dx, dy)
        md, mi = -1, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            d = math.hypot(px - ax, py - ay) if L < 1e-9 else abs((px - ax) * dy - (py - ay) * dx) / L
            if d > md: md, mi = d, i
        if md > tol:
            keep[mi] = True; stack.append((a, mi)); stack.append((mi, b))
    return [p for p, k in zip(pts, keep) if k]


def area(p):
    return abs(sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))) / 2


# friendlier display names for the official tabulation-area labels
NICE = {'Financial District-Battery Park City': 'Financial District', 'Tribeca-Civic Center': 'Tribeca', 'SoHo-Little Italy-Hudson Square': 'SoHo & Little Italy',
        'Chinatown-Two Bridges': 'Chinatown', 'Chelsea-Hudson Yards': 'Chelsea', 'Midtown South-Flatiron-Union Square': 'Flatiron & Union Square',
        'Midtown-Times Square': 'Midtown', 'Stuyvesant Town-Peter Cooper Village': 'Stuyvesant Town', 'Murray Hill-Kips Bay': 'Murray Hill',
        'East Midtown-Turtle Bay': 'Turtle Bay', 'Upper West Side-Lincoln Square': 'Lincoln Square', 'Upper West Side (Central)': 'Upper West Side',
        'Upper West Side-Manhattan Valley': 'Manhattan Valley', 'Upper East Side-Lenox Hill-Roosevelt Island': 'Lenox Hill', 'Upper East Side-Carnegie Hill': 'Carnegie Hill',
        'Upper East Side-Yorkville': 'Yorkville', 'Manhattanville-West Harlem': 'Manhattanville', 'Hamilton Heights-Sugar Hill': 'Hamilton Heights',
        'Harlem (South)': 'Central Harlem', 'Harlem (North)': 'Harlem', 'East Harlem (South)': 'East Harlem', 'East Harlem (North)': 'El Barrio',
        'Washington Heights (South)': 'Washington Heights', 'Washington Heights (North)': 'Hudson Heights',
        'The Battery-Governors Island-Ellis Island-Liberty Island': 'The Battery', "Randall's Island": "Randall's Island"}

hoods = []
for f in json.load(open(os.path.join(RAW, 'nta.geojson')))['features']:
    pr, g = f['properties'], f['geometry']
    polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    rings = []
    for pg in polys:
        ring = simplify([proj(lon, lat) for lon, lat in pg[0]], 6.0)
        if len(ring) >= 4 and area(ring) > 4000:
            rings.append([round(v) for pt in ring[:-1] for v in pt])
    if not rings:
        continue
    name = pr['ntaname']
    hoods.append({'id': pr['nta2020'], 'n': NICE.get(name, name), 'full': name, 'park': 1 if pr.get('ntatype') == '9' else 0, 'p': rings})
hoods.sort(key=lambda h: h['id'])

seen = {}
for s in json.load(open(os.path.join(RAW, 'stations_raw.json'))):
    cid = s.get('complex_id') or s['station_id']
    x, z = proj(float(s['gtfs_longitude']), float(s['gtfs_latitude']))
    e = seen.setdefault(cid, {'id': 'st' + str(cid), 'n': s['stop_name'], 'r': [], 'xs': [], 'zs': []})
    for r in (s.get('daytime_routes') or '').split():
        if r not in e['r']: e['r'].append(r)
    e['xs'].append(x); e['zs'].append(z)
    if len(s['stop_name']) > len(e['n']) and 'Sq' in s['stop_name']: e['n'] = s['stop_name']
stations = [{'id': e['id'], 'n': e['n'], 'r': ' '.join(sorted(e['r'])), 'x': round(sum(e['xs']) / len(e['xs'])), 'z': round(sum(e['zs']) / len(e['zs']))} for e in seen.values()]
stations.sort(key=lambda s: s['z'])
out = json.dumps({'hoods': hoods, 'stations': stations}, separators=(',', ':'))
open(os.path.join(OUT, 'places.json'), 'w').write(out)
print('places.json %.0f KB: %d neighbourhoods, %d station complexes' % (len(out) / 1e3, len(hoods), len(stations)))
