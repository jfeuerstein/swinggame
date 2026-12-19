"""The city's traffic: eight vehicles modelled to their real sizes (src/world/traffic.js drives them).

  blender -b -P tools/blender/vehicles_kit.py -- assets/models/vehicles.glb [preview_dir]

(Blender 4.2 or later, headless.)  The helpers are in kitlib.py beside this script.  A preview sheet (the second
path) needs the `blkit` render helpers on Blender's path as well; the GLB does not.

One object per vehicle, named veh_<type>, its origin at the centre of its footprint on the ground, its front facing
Blender -Y (three.js +z).  Materials are named role_<n> and the game inks each role from the palette:
  0 tyre and rubber   1 glass   2 lamp, plate and sign (lit at night)   3 dark trim (grilles, sills, wells)
  4 paint (each car's own colour)   6 tail light   7 livery (each type's stripe colour)   8 bright metal
  9 fixed white panel (a box truck's box, a bus roof)
The bodies are lofted: a cross-section at each station along the car (front bumper to rear), with fixed rows (rocker,
side, shoulder crease, crown) so feature lines run the whole length, and a glasshouse lofted on top of it whose rows
are window, frame and roof.  Wheel arches are cut with a boolean, which leaves a dark wheel well behind each tyre.
Sizes are the real ones, in metres (a mid-size hybrid sedan cab, a 40 ft low-floor bus, a 14 ft box truck ...).
"""
import math
import os
import sys

import bmesh
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as bk  # noqa: E402

argv = bk.args()
OUT = argv[0] if argv else 'assets/models/vehicles.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

bk.reset()
TYRE, GLASS, LAMP, TRIM, PAINT, TAIL, LIVERY, METAL, PANEL = 0, 1, 2, 3, 4, 6, 7, 8, 9
ROLE_COLOURS = {TYRE: '#232428', GLASS: '#6f93b3', LAMP: '#f6f0dc', TRIM: '#3b3e46', PAINT: '#f2b524', TAIL: '#c8372d',
                LIVERY: '#2b67a3', METAL: '#c4c8ce', PANEL: '#efebe1'}
MATS = {r: bk.material('role_%d' % r, c) for r, c in ROLE_COLOURS.items()}
ORDER = sorted(MATS)
SLOT = {r: i for i, r in enumerate(ORDER)}
_n = [0]


def nm():
    _n[0] += 1
    return 'part%04d' % _n[0]


def slots(ob):
    ob.data.materials.clear()
    for r in ORDER:
        ob.data.materials.append(MATS[r])
    return ob


def R(ob, role):
    """Give a whole part one role."""
    slots(ob)
    for p in ob.data.polygons:
        p.material_index = SLOT[role]
    return ob


def B(size, at, role, rz=0.0, rx=0.0):
    """A box of size (x across, y along, z up) whose base centre is at `at` (Blender axes; the front is -y)."""
    ob = bk.box(nm(), size, at)
    ob.rotation_euler = (math.radians(rx), 0, math.radians(rz))
    return R(ob, role)


def C(r, h, at, role, seg=10, axis='X', top=None):
    return R(bk.cylinder(nm(), r, h, at, segments=seg, axis=axis, radius_top=top), role)


# ------------------------------------------------------------------ lofting
# A body section: (s, zb, zt, hwb, hwt) = station along the car (+ forward), bottom and top height, half-width of the
# sides and of the top.  Its rows, bottom centre round to bottom centre:
BODY_ROWS = ['bot', 'under', 'low', 'mid', 'up', 'sh', 'edge', 'top', 'top', 'edge', 'sh', 'up', 'mid', 'low', 'under', 'bot']


def body_ring(zb, zt, hwb, hwt, crown=0.025):
    h = zt - zb
    right = [(hwb * 0.86, zb), (hwb, zb + 0.06 * h + 0.015), (hwb, zb + 0.36 * h), (hwb, zb + 0.6 * h),
             (hwb - 0.012, zt - min(0.12, 0.2 * h)), (hwt, zt - 0.025), (hwt * 0.55, zt)]
    return [(0.0, zb)] + right + [(0.0, zt + crown)] + [(-w, z) for (w, z) in reversed(right)]


# A glasshouse section: (s, belt, zwin, zroof, hwb, hww, hwr): belt line, top of the side glass, roof, and the
# half-widths at the belt, at the top of the glass and at the roof edge (the tumblehome).
CABIN_ROWS = ['bot', 'band', 'win', 'rail', 'roof', 'roof', 'roof', 'roof', 'rail', 'win', 'band', 'bot']


def cabin_ring(belt, zwin, zroof, hwb, hww, hwr):
    right = [(hwb, belt - 0.08), (hwb, belt), (hww, zwin), (hwr, zroof - 0.035), (hwr * 0.6, zroof)]
    return [(0.0, belt - 0.08)] + right + [(0.0, zroof + 0.015)] + [(-w, z) for (w, z) in reversed(right)]


def loft(stations, rings, rows, role, cap_front=None, cap_back=None):
    """Bridge consecutive rings (all the same length) with quads; role(span, row, side) picks each quad's role."""
    bm = bmesh.new()
    vs = [[bm.verts.new((w, -s, z)) for (w, z) in ring] for s, ring in zip(stations, rings)]
    n = len(rings[0])
    roles = []
    for j in range(len(vs) - 1):
        a, b = vs[j], vs[j + 1]
        for i in range(n):
            i2 = (i + 1) % n
            f = bm.faces.new((a[i], b[i], b[i2], a[i2]))
            w = sum(v.co.x for v in f.verts)
            roles.append(role(j, rows[i], 1 if w > 0 else -1))
    for ring, r in ((vs[0], cap_front), (vs[-1], cap_back)):
        if r is not None:
            bm.faces.new(ring)
            roles.append(r)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = slots(bk.new_object(nm(), bm))
    # roles go on after the slots: clearing a mesh's materials resets its faces' indices
    for p, r in zip(ob.data.polygons, roles):
        p.material_index = SLOT[r]
    bk.smooth(ob, 38)
    return ob


def cut(ob, cutters):
    """Boolean the cutters out of ob (their faces become the wells, in the cutter's role)."""
    for c in cutters:
        m = ob.modifiers.new('cut', 'BOOLEAN')
        m.operation, m.object, m.solver = 'DIFFERENCE', c, 'EXACT'
        if hasattr(m, 'material_mode'):
            m.material_mode = 'TRANSFER'
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    ob.modifiers.clear()
    old = ob.data
    ob.data = me
    bpy.data.meshes.remove(old)
    for c in cutters:
        bpy.data.objects.remove(c)
    # the transferred slots point at the same materials; fold them back onto the shared slot order
    remap = [SLOT[int(m.name.split('_')[1])] if m else 0 for m in me.materials]
    idx = [remap[p.material_index] for p in me.polygons]
    me.materials.clear()
    for r in ORDER:
        me.materials.append(MATS[r])
    for p, k in zip(me.polygons, idx):
        p.material_index = k
    return ob


def arches(body, axles, r, hw):
    """Cut a wheel arch at each axle station."""
    ra = r + 0.06
    cs = [R(bk.cylinder(nm(), ra, hw * 2 + 0.6, (0, -s, r - ra), segments=20, axis='X'), TRIM) for s in axles]
    return cut(body, cs)


def wheels(axles, r, hw, width=0.23, dual=(), hub=METAL):
    """A tyre and a hub on each end of each axle; `dual` lists the axles with twin rear tyres."""
    parts = []
    for s in axles:
        for side in (1, -1):
            x = side * (hw - width / 2 - 0.03)
            parts.append(C(r, width, (x, -s, 0), TYRE, seg=14))
            parts.append(C(r * 0.6, 0.03, (x + side * width / 2, -s, r - r * 0.6), hub, seg=10))
            if s in dual:
                parts.append(C(r, width, (x - side * (width + 0.02), -s, 0), TYRE, seg=14))
    return parts


def vehicle(name, parts):
    ob = bk.join(parts, 'veh_' + name)
    bk.clean_mesh(ob, 1e-4)
    bk.smooth(ob, 38)
    return ob


# ------------------------------------------------------------------ the cars
def car(name, L, hw, wb, r, front_oh, body, cabin, spans, paint=PAINT, body_role=None, extra=()):
    """A car from its body and glasshouse stations.  body: (s, zb, zt, hwb, hwt) front to back;
    cabin: (s, belt, zwin, zroof, hwb, hww, hwr) front to back; spans: one tag per cabin span
    ('ws' windshield, 'door' side glass, 'bp' a pillar, 'rw' rear window over a C pillar, 'q' quarter glass,
    'panel' a blank cargo side)."""
    fa = L / 2 - front_oh
    axles = (fa, fa - wb)

    def brole(j, row, side):
        if body_role:
            k = body_role(j, row, side)
            if k is not None:
                return k
        return TRIM if row in ('bot', 'under') else paint

    b = loft([p[0] for p in body], [body_ring(*p[1:]) for p in body], BODY_ROWS, brole, paint, paint)
    b = arches(b, axles, r, hw)

    def crole(j, row, side):
        t = spans[j]
        if row in ('bot', 'band'):
            return paint
        if row == 'win':
            return GLASS if t in ('ws', 'door', 'q') else paint
        if row == 'rail':
            return paint
        return GLASS if t in ('ws', 'rw') else paint

    c = loft([p[0] for p in cabin], [cabin_ring(*p[1:]) for p in cabin], CABIN_ROWS, crole, paint, paint)
    return [b, c] + wheels(axles, r, hw) + list(extra)


def lamps_front(s, z, w, hw, h=0.1, d=0.08, rz=14):
    return [B((w, d, h), (side * (hw - w / 2 - 0.05), -s + 0.03, z), LAMP, rz=side * rz) for side in (1, -1)]


def lamps_back(s, z, w, hw, h=0.1, d=0.08, rz=10, role=TAIL):
    """Tail lights `s` behind the centre."""
    return [B((w, d, h), (side * (hw - w / 2 - 0.04), s - d / 2 + 0.03, z), role, rz=-side * rz) for side in (1, -1)]


def plate(s, z, front=True):
    return B((0.31, 0.03, 0.16), (0, -s - (-0.01 if front else 0.01), z), LAMP)


def mirrors(s, z, hw):
    return [B((0.17, 0.07, 0.11), (side * (hw + 0.06), -s, z), PAINT, rz=side * 8) for side in (1, -1)]


VEHICLES = []

# ---- yellow cab: a mid-size hybrid sedan, 4.85 x 1.84 x 1.46 m, with its roof sign
L, hw = 4.85, 0.92
f = L / 2
sedan_body = [(f, 0.36, 0.64, 0.66, 0.6), (f - 0.03, 0.27, 0.73, 0.8, 0.74), (f - 0.14, 0.22, 0.8, 0.88, 0.8),
              (f - 0.45, 0.22, 0.85, 0.91, 0.84), (f - 0.95, 0.22, 0.88, 0.92, 0.86), (0.95, 0.22, 0.91, 0.92, 0.87),
              (0.0, 0.22, 0.95, 0.92, 0.87), (-1.3, 0.22, 0.98, 0.92, 0.87), (-1.8, 0.23, 1.0, 0.91, 0.86),
              (-f + 0.22, 0.26, 0.99, 0.88, 0.83), (-f + 0.07, 0.3, 0.95, 0.84, 0.79), (-f, 0.38, 0.86, 0.76, 0.7)]
sedan_cabin = [(1.02, 0.9, 0.91, 0.925, 0.84, 0.83, 0.82), (0.28, 0.95, 1.27, 1.42, 0.85, 0.75, 0.66),
               (-0.36, 0.97, 1.28, 1.44, 0.85, 0.75, 0.66), (-0.48, 0.97, 1.28, 1.44, 0.85, 0.75, 0.66),
               (-0.98, 0.98, 1.26, 1.42, 0.85, 0.75, 0.65), (-1.72, 0.99, 1.0, 1.015, 0.82, 0.81, 0.8)]
SEDAN_SPANS = ['ws', 'door', 'bp', 'door', 'rw']


def sedan_details(L, hw, sign=False):
    f = L / 2
    out = lamps_front(f - 0.06, 0.66, 0.36, hw - 0.04, h=0.09) + lamps_back(f - 0.05, 0.8, 0.34, hw - 0.05, h=0.1)
    out += [B((0.72, 0.06, 0.13), (0, -f + 0.02, 0.38), TRIM),  # lower grille
            B((0.9, 0.05, 0.06), (0, -f + 0.035, 0.6), TRIM),  # upper grille slot
            plate(f - 0.02, 0.44), plate(-f + 0.05, 0.5, front=False)]
    out += mirrors(0.86, 0.95, hw - 0.02)
    if sign:  # the roof light: a lit wedge on two feet
        out += [B((0.24, 0.9, 0.32), (0, 0.32, 1.44), LAMP), B((0.08, 0.1, 0.05), (0, 0.0, 1.42), TRIM),
                B((0.08, 0.1, 0.05), (0, 0.64, 1.42), TRIM)]
    return out


VEHICLES.append(vehicle('taxi', car('taxi', L, hw, 2.82, 0.33, 0.95, sedan_body, sedan_cabin, SEDAN_SPANS,
                                    extra=sedan_details(L, hw, sign=True))))
# ---- private sedan: the same family, a little shorter
sc = 4.7 / 4.85
VEHICLES.append(vehicle('sedan', car('sedan', 4.7, hw, 2.74, 0.33, 0.92,
                                     [(s * sc, *p) for (s, *p) in sedan_body], [(s * sc, *p) for (s, *p) in sedan_cabin],
                                     SEDAN_SPANS, extra=sedan_details(4.7, hw))))

# ---- SUV: 4.95 x 2.0 x 1.78 m, upright, with roof rails
L, hw = 4.95, 1.0
f = L / 2
suv_body = [(f, 0.42, 0.8, 0.78, 0.72), (f - 0.03, 0.33, 0.93, 0.92, 0.86), (f - 0.15, 0.28, 1.0, 0.97, 0.91),
            (f - 0.9, 0.28, 1.06, 1.0, 0.94), (0.85, 0.28, 1.09, 1.0, 0.95), (-0.5, 0.28, 1.12, 1.0, 0.95),
            (-1.6, 0.28, 1.13, 1.0, 0.95), (-f + 0.16, 0.3, 1.13, 0.98, 0.93), (-f + 0.04, 0.35, 1.1, 0.94, 0.89),
            (-f, 0.42, 1.04, 0.88, 0.83)]
suv_cabin = [(0.92, 1.06, 1.075, 1.09, 0.92, 0.91, 0.9), (0.12, 1.1, 1.47, 1.74, 0.94, 0.86, 0.8),
             (-0.46, 1.11, 1.48, 1.75, 0.94, 0.86, 0.8), (-0.58, 1.11, 1.48, 1.75, 0.94, 0.86, 0.8),
             (-1.5, 1.12, 1.48, 1.75, 0.94, 0.86, 0.8), (-1.62, 1.12, 1.48, 1.75, 0.94, 0.86, 0.8),
             (-f + 0.14, 1.12, 1.47, 1.72, 0.93, 0.86, 0.79), (-f + 0.02, 1.12, 1.45, 1.66, 0.92, 0.85, 0.77)]
SUV_SPANS = ['ws', 'door', 'bp', 'door', 'bp', 'q', 'bp']


def suv_details(L, hw, bar=False):
    f = L / 2
    out = lamps_front(f - 0.05, 0.86, 0.4, hw - 0.04, h=0.12) + lamps_back(f - 0.03, 1.0, 0.16, hw - 0.04, h=0.26, rz=4)
    out += [B((1.0, 0.07, 0.3), (0, -f + 0.02, 0.6), TRIM),  # grille
            B((1.7, 0.1, 0.14), (0, -f + 0.03, 0.38), TRIM),  # bumper skirt
            B((1.6, 0.1, 0.14), (0, f - 0.03, 0.42), TRIM),
            plate(f - 0.03, 0.47), plate(-f + 0.06, 0.62, front=False),
            B((1.1, 0.04, 0.42), (0, f - 0.01, 1.2), GLASS)]  # rear window on the tailgate
    out += [B((0.05, 2.3, 0.05), (side * 0.66, 0.65, 1.74), TRIM) for side in (1, -1)]  # roof rails
    out += mirrors(0.84, 1.14, hw - 0.02)
    if bar:  # the light bar: red over the driver, blue over the passenger, on a dark base
        out += [B((1.2, 0.3, 0.05), (0, 0.2, 1.74), TRIM), B((0.55, 0.26, 0.1), (0.3, 0.2, 1.78), LIVERY),
                B((0.55, 0.26, 0.1), (-0.3, 0.2, 1.78), TAIL)]
    return out


VEHICLES.append(vehicle('suv', car('suv', L, hw, 2.87, 0.37, 0.92, suv_body, suv_cabin, SUV_SPANS,
                                   extra=suv_details(L, hw))))


# ---- police: the SUV in paper white, a livery band along the doors and the light bar
def police_band(j, row, side):
    return LIVERY if row == 'mid' and 1 <= j <= 7 else None


VEHICLES.append(vehicle('police', car('police', L, hw, 2.87, 0.37, 0.92, suv_body, suv_cabin, SUV_SPANS,
                                      body_role=police_band, extra=suv_details(L, hw, bar=True))))

# ---- cargo van: 5.53 x 2.05 x 2.3 m, a short nose and a tall box; glass only in the cab doors
L, hw = 5.53, 1.02
f = L / 2
van_body = [(f, 0.4, 0.82, 0.84, 0.78), (f - 0.04, 0.32, 0.95, 0.96, 0.9), (f - 0.25, 0.3, 1.06, 1.0, 0.95),
            (f - 0.8, 0.3, 1.12, 1.02, 0.97), (0.0, 0.32, 1.14, 1.02, 0.98), (-f + 0.1, 0.34, 1.15, 1.02, 0.98),
            (-f, 0.38, 1.12, 0.99, 0.95)]
van_cabin = [(1.62, 1.1, 1.12, 1.135, 0.95, 0.94, 0.93), (0.98, 1.13, 1.78, 2.28, 0.98, 0.95, 0.9),
             (0.3, 1.14, 1.78, 2.3, 0.98, 0.95, 0.9), (0.18, 1.14, 1.78, 2.3, 0.98, 0.95, 0.9),
             (-f + 0.02, 1.15, 1.78, 2.3, 0.98, 0.95, 0.9)]
VAN_SPANS = ['ws', 'door', 'bp', 'panel']
van_extra = (lamps_front(f - 0.05, 0.9, 0.32, hw - 0.05, h=0.14)
             + lamps_back(f - 0.02, 1.05, 0.12, hw - 0.03, h=0.4, rz=0)
             + [B((1.1, 0.07, 0.26), (0, -f + 0.02, 0.62), TRIM), B((1.9, 0.12, 0.16), (0, -f + 0.04, 0.36), TRIM),
                B((1.9, 0.12, 0.16), (0, f - 0.04, 0.38), TRIM), plate(f - 0.03, 0.45), plate(-f + 0.07, 0.5, front=False),
                B((0.02, 0.02, 1.15), (0, f + 0.005, 1.1), TRIM),  # rear door seam
                B((0.04, 1.6, 0.03), (hw - 0.005, 0.75, 1.3), TRIM),  # sliding door track, behind the B pillar
                ] + mirrors(1.45, 1.4, hw + 0.04))
VEHICLES.append(vehicle('van', car('van', L, hw, 3.3, 0.36, 0.86, van_body, van_cabin, VAN_SPANS, extra=van_extra)))

# ---- walk-in delivery van: 6.2 x 2.3 x 2.85 m, a flat upright windscreen and a roll-up rear door
L, hw = 6.2, 1.15
f = L / 2
del_body = [(f, 0.42, 0.9, 1.0, 0.96), (f - 0.05, 0.36, 1.02, 1.12, 1.08), (f - 0.3, 0.36, 1.08, 1.15, 1.12),
            (0.0, 0.4, 1.1, 1.15, 1.13), (-f + 0.05, 0.42, 1.1, 1.15, 1.13), (-f, 0.46, 1.08, 1.12, 1.1)]
del_cabin = [(f - 0.3, 1.07, 1.09, 1.1, 1.1, 1.1, 1.09), (f - 0.42, 1.08, 2.15, 2.84, 1.13, 1.12, 1.1),
             (f - 1.25, 1.09, 2.15, 2.85, 1.13, 1.12, 1.1), (f - 1.35, 1.09, 2.15, 2.85, 1.13, 1.12, 1.1),
             (-f, 1.1, 2.15, 2.85, 1.13, 1.12, 1.1)]
DEL_SPANS = ['ws', 'door', 'bp', 'panel']
del_extra = (lamps_front(f - 0.04, 0.98, 0.24, hw - 0.06, h=0.2, rz=0)
             + lamps_back(f - 0.02, 1.0, 0.14, hw - 0.04, h=0.3, rz=0)
             + [B((2.1, 0.12, 0.2), (0, -f + 0.05, 0.4), TRIM), plate(f - 0.04, 0.5), plate(-f + 0.1, 0.62, front=False)]
             + [B((1.9, 0.03, 0.025), (0, f + 0.005, 1.35 + 0.16 * k), TRIM) for k in range(8)]  # roll-up door slats
             + [B((0.05, 0.03, 1.5), (side * 0.98, f + 0.005, 1.2), TRIM) for side in (1, -1)]
             + [B((0.03, 4.2, 0.06), (side * (hw + 0.005), -0.6, 2.3), LIVERY) for side in (1, -1)]  # a painted band
             + mirrors(f - 0.5, 1.9, hw + 0.05))
VEHICLES.append(vehicle('delivery', car('delivery', L, hw, 3.8, 0.4, 1.0, del_body, del_cabin, DEL_SPANS, extra=del_extra)))

# ---- box truck: 7.4 x 2.3 x 3.4 m, a cab-over with a 14 ft box on a ladder frame, twin rear tyres
L, hw = 7.4, 1.0
f = L / 2
cab_body = [(f, 0.5, 1.12, 0.94, 0.9), (f - 0.05, 0.42, 1.2, 1.0, 0.96), (f - 0.3, 0.42, 1.24, 1.0, 0.97),
            (f - 1.75, 0.45, 1.24, 1.0, 0.97), (f - 1.85, 0.5, 1.2, 0.97, 0.94)]
cab_cabin = [(f - 0.06, 1.18, 1.2, 1.21, 0.95, 0.95, 0.94), (f - 0.2, 1.2, 1.95, 2.5, 0.97, 0.95, 0.9),
             (f - 1.2, 1.22, 1.95, 2.55, 0.97, 0.95, 0.9), (f - 1.85, 1.22, 1.95, 2.55, 0.97, 0.95, 0.9)]
fa = f - 1.0
truck_axles = (fa, fa - 4.3)
tb = loft([p[0] for p in cab_body], [body_ring(*p[1:]) for p in cab_body], BODY_ROWS,
          lambda j, row, side: TRIM if row in ('bot', 'under') else PAINT, PAINT, PAINT)
tb = arches(tb, truck_axles[:1], 0.4, hw)
tc = loft([p[0] for p in cab_cabin], [cabin_ring(*p[1:]) for p in cab_cabin], CABIN_ROWS,
          lambda j, row, side: GLASS if (row == 'win' and j == 1) or (row == 'roof' and j == 0) else PAINT, PAINT, PAINT)
box_l, box_s0 = 5.3, f - 1.95
truck = [tb, tc,
         B((2.3, box_l, 2.35), (0, -(box_s0 - box_l / 2), 1.05), PANEL),  # the box
         B((2.34, 0.06, 2.39), (0, -(box_s0 - box_l) - 0.02, 1.03), TRIM),  # rear frame
         B((2.34, 0.06, 2.39), (0, -box_s0 + 0.02, 1.03), TRIM),
         B((2.34, box_l, 0.08), (0, -(box_s0 - box_l / 2), 1.0), TRIM),  # floor rail
         B((2.32, box_l + 0.04, 0.06), (0, -(box_s0 - box_l / 2), 3.39), TRIM),  # roof rail
         B((0.2, 5.6, 0.22), (0.45, -(f - 4.0), 0.62), TRIM), B((0.2, 5.6, 0.22), (-0.45, -(f - 4.0), 0.62), TRIM),
         C(0.24, 0.9, (-0.75, -(f - 3.0), 0.42), METAL, seg=10, axis='Y'),  # fuel tank
         B((2.2, 0.14, 0.18), (0, -f + 0.07, 0.45), TRIM),  # front bumper
         B((2.1, 0.1, 0.14), (0, f - 0.05, 0.55), TRIM),  # rear bumper
         B((1.1, 0.06, 0.3), (0, -f + 0.02, 0.72), TRIM),  # grille
         plate(f - 0.03, 0.52), plate(-f + 0.08, 0.62, front=False)]
truck += lamps_front(f - 0.04, 0.82, 0.3, hw - 0.05, h=0.16, rz=0) + lamps_back(f - 0.08, 0.72, 0.22, hw + 0.1, h=0.14, rz=0)
truck += [B((0.03, box_l * 0.8, 0.5), (side * 1.155, -(box_s0 - box_l / 2), 2.2), LIVERY) for side in (1, -1)]
truck += mirrors(f - 0.25, 1.9, hw + 0.1) + wheels(truck_axles, 0.4, hw + 0.08, dual=(truck_axles[1],))
VEHICLES.append(vehicle('truck', truck))

# ---- city bus: a 40 ft low-floor bus, 12.2 x 2.59 x 3.2 m, a long window band, doors in front and middle
L, hw = 12.2, 1.295
f = L / 2
bus_body = [(f, 0.36, 1.0, 1.2, 1.18), (f - 0.06, 0.3, 1.1, 1.28, 1.26), (f - 0.4, 0.3, 1.12, 1.295, 1.28),
            (-f + 0.4, 0.3, 1.12, 1.295, 1.28), (-f + 0.06, 0.3, 1.1, 1.28, 1.26), (-f, 0.36, 1.0, 1.2, 1.18)]
pill = [(f - 0.02, 1.08, 1.1, 1.11, 1.26, 1.25, 1.24), (f - 0.12, 1.1, 2.62, 3.12, 1.28, 1.27, 1.2)]
spans = ['ws']
s = f - 0.12
for k, (w_, tag) in enumerate([(0.9, 'door'), (0.18, 'bp')] + [(1.25, 'door'), (0.16, 'bp')] * 7 + [(1.0, 'panel')]):
    s -= w_
    pill.append((max(s, -f + 0.02), 1.12, 2.62, 3.14, 1.28, 1.27, 1.2))
    spans.append(tag)
pill[-1] = (-f + 0.02, 1.12, 2.62, 3.12, 1.28, 1.27, 1.2)
spans[-1] = 'panel'


def bus_body_role(j, row, side):
    if row in ('low', 'under', 'bot'):
        return TYRE  # the dark skirt
    if row == 'up':
        return LIVERY  # a stripe under the windows
    return None


bus = car('bus', L, hw, 6.6, 0.48, 2.2, bus_body, pill, spans, body_role=bus_body_role)
bus += [B((2.3, 0.05, 0.28), (0, -f + 0.0, 2.72), LAMP),  # destination sign
        B((2.0, 0.08, 0.26), (0, -f + 0.02, 0.5), TRIM), B((2.0, 0.08, 0.26), (0, f - 0.02, 0.5), TRIM),
        B((1.8, 3.4, 0.32), (0, 0.4, 3.12), PANEL),  # roof air-conditioning pod
        B((0.06, 1.05, 1.9), (hw + 0.005, -(f - 0.75), 0.95), GLASS),  # front door
        B((0.06, 1.2, 1.9), (hw + 0.005, -(f - 6.3), 0.95), GLASS),  # rear door
        B((2.2, 0.04, 0.5), (0, f + 0.0, 2.3), GLASS),  # rear window
        plate(f - 0.06, 0.55), plate(-f + 0.08, 0.7, front=False)]
bus += lamps_front(f - 0.03, 0.82, 0.3, hw - 0.06, h=0.16, rz=0) + lamps_back(f - 0.02, 1.3, 0.18, hw - 0.04, h=0.5, rz=0)
bus += mirrors(f - 0.25, 2.4, hw + 0.12)
VEHICLES.append(vehicle('bus', bus))

for o in list(bpy.data.objects):
    if o.type == 'MESH' and not o.name.startswith('veh_'):
        bpy.data.objects.remove(o)

bk.report(VEHICLES)
if PREVIEW:
    import blkit as pv

    pv.studio(VEHICLES)
    shots = []
    for o in VEHICLES:
        for p_ in VEHICLES:
            p_.hide_render = p_ is not o
        for view in ('three_quarter', 'right'):
            pv.camera(view, [o], lens=50)
            path = '%s/%s_%s.png' % (PREVIEW, o.name, view)
            pv.render(path, label=o.name[4:], size=360)
            shots.append(path)
    for p_ in VEHICLES:
        p_.hide_render = False
    pv.sheet(shots, PREVIEW + '/sheet.png', cols=4)
bk.export_glb(OUT, VEHICLES)
