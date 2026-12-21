"""The landmarks at street level, for landmark_kit.py (see its notes for the frame and the tones): the music hall's
marquee and blade sign, Grand Central's 42nd Street front, the Washington Square Arch, St Patrick's west front and
its roofs.

Each piece's origin is the point its notes give, z = 0 at street level.  The game's own building walls are planes
(given in each piece's notes); everything here stands at least 0.3 m proud of them and never on them, and faces that
would lie on a roof of theirs are left out.
  radiocity_marquee  the marquee wrapping the corner of Sixth Avenue and 50th Street; the origin is the building's
                     south-west corner (its west wall the plane x = 0 for y 0..60.7, its south wall y = 0 for x
                     0..107.8): 2.6 m out from both walls, x -2.6..40 and y -2.6..26, z 4.6..7.4, a 3 m round corner
  radiocity_sign     the blade sign off the west wall at y = 5, same origin: x -4.8..-0.3, y 4.4..5.6, z 8..30, MUSIC
                     HALL stacked down both broad faces
  gct_facade         Grand Central's 42nd Street front, its origin the middle of the front at street level, facing -Y,
                     the building's south wall the plane y = 0 for x -42.85..42.85, 33 m tall: x -42.85..42.85, out to
                     y = -4.9 (the cornice over the column pairs), the sculpture group to z = 47
  wsq_arch           the Washington Square Arch, free-standing, its origin the centre of its foot: x -9.7..9.7 (the
                     cornice -10.2..10.2), y -3.55..3.55, z 0..23.5, the statues on the north (+Y) face out to y = 5.55
  stpat_front        St Patrick's twin west towers and the gable between them, its origin the middle of the west front
                     at street level, facing -X; the building's aisles a box 22 m tall whose west wall is x = 0 for y
                     -19.3..19.3, its clerestory cross 22..33 m (nave x 10.5..94.7, y -8..8; transept x 50.4..66.4,
                     y -23..23): towers x -0.6..10.5 (buttresses to -2.1), y 8.8..19.6 and -19.6..-8.8 (0.3 m clear
                     of the aisle walls), spires to z = 100; the roof between them runs back to x = 10.5, where
                     stpat_roof's nave roof meets it end to end
  stpat_roof         the slate roofs on the clerestory cross, same origin: eaves at z = 33 on its walls, ridges at 44,
                     the nave's east end hipped, stone gables at the transept ends, the copper fleche at the crossing
                     (58.4, 0) to z = 60, pinnacles along the eaves
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from kitgeo import B, Pt, Z, kit, lathe, line, loft, moved, part, prism, quads, rod, solid, strip, tube, xform  # noqa: F401,E501


# ---- shared helpers

def pointed(w, zs, za, n):
    """An arch of half-width w springing at zs with its apex at za (a round arch when za - zs == w), as points from
    (w, zs) over the apex to (-w, zs), n segments a side."""
    h = za - zs
    r = (w * w + h * h) / (2 * w)
    c = r - w
    ta = math.atan2(h, c)
    right = [(-c + r * math.cos(ta * k / n), zs + r * math.sin(ta * k / n)) for k in range(n + 1)]
    left = [(-u, v) for u, v in reversed(right[:-1])]
    return right + left


def opening(w, z0, zs, za, n):
    """The outline of an arched opening from its sill z0, anticlockwise in (u, v)."""
    return [(-w, z0), (w, z0)] + pointed(w, zs, za, n)[1:-1] + ([(-w, zs)] if zs > z0 else [])


def band(wi, wo, z0, zs, zai, zao, n):
    """An arch band (an inverted U) between an inner arch (wi, apex zai) and an outer one (wo, zao), both springing
    at zs, its legs down to z0."""
    o = ([(wo, z0)] if z0 < zs else []) + pointed(wo, zs, zao, n) + ([(-wo, z0)] if z0 < zs else [])
    i = ([(wi, z0)] if z0 < zs else []) + pointed(wi, zs, zai, n) + ([(-wi, z0)] if z0 < zs else [])
    return o + i[::-1]


class Face:
    """A plane to build on: O its origin, U and V its axes (u to the right, v up as seen from outside), N outward."""

    def __init__(self, O, U, V):
        self.O, self.U, self.V = Vector(O), Vector(U).normalized(), Vector(V).normalized()
        self.N = self.U.cross(self.V)

    def at(self, u, v, w=0.0):
        return self.O + self.U * u + self.V * v + self.N * w

    def slab(self, poly, w0, w1, tone, back=None, sides=None):
        """The outline poly (u, v) stood out from w0 to w1 off the plane; back is the tone of its face at w0 (None
        leaves it out: it lies on the wall)."""
        r0 = [self.at(u, v, w0) for u, v in poly]
        r1 = [self.at(u, v, w1) for u, v in poly]
        sides = sides or {}
        return loft([r0, r1], tone, side=lambda b, i: sides.get(i, tone), cap0=back, cap1=tone)

    def card(self, poly, w, tone):
        """A flat panel of the outline poly laid w off the plane, facing out."""
        return ([self.at(u, v, w) for u, v in poly], tone, self.N)

    def box(self, u0, u1, v0, v1, w0, w1, tone, drop='back'):
        """A box on the plane; drop names faces left out ('back' the one on the plane, 'bottom', 'top')."""
        d = drop.split()
        poly = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        return self.slab(poly, w0, w1, tone, back=None if 'back' in d else tone,
                         sides={0: None if 'bottom' in d else tone, 2: None if 'top' in d else tone})


def pyramids(items, tone, a, h):
    """Small four-sided pyramids (light bulbs, studs), each (c, n, s): its base a square of half-diagonal a centred at
    c on the plane of normal n, a corner along s, its point h out along n.  One part; the bases are left out."""
    verts, faces = [], []
    for c, n, s in items:
        c, n, s = Vector(c), Vector(n).normalized(), Vector(s).normalized()
        t = n.cross(s)
        k = len(verts)
        verts += [c + s * a, c + t * a, c - s * a, c - t * a, c + n * h]
        faces += [(k + i, k + (i + 1) % 4, k + 4) for i in range(4)]
    return part(verts, faces, [tone] * len(faces))


def skyline(blocks, x0, x1):
    """The front line of blocks (u0, u1, depth) standing out from a wall along x, from x0 to x1: points (x, -depth),
    the deepest block winning at each x."""
    cuts = sorted({x0, x1} | {min(max(u, x0), x1) for b in blocks for u in b[:2]})
    pts = []
    for a, b in zip(cuts, cuts[1:]):
        m = (a + b) / 2
        d = max([dd for u0, u1, dd in blocks if u0 <= m <= u1] or [0.0])
        for p in ((a, -d), (b, -d)):
            if not pts or abs(p[0] - pts[-1][0]) + abs(p[1] - pts[-1][1]) > 1e-9:
                pts.append(p)
    keep = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, b, c = keep[-1], pts[i], pts[i + 1]
        if abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > 1e-9:
            keep.append(b)
    return keep + [pts[-1]]


def plan_slab(front, yb, z0, z1, tone, top=True, bottom=False, back=True, ends=True):
    """A slab standing on the plan outline between the front line (points (x, y)) and the wall line y = yb."""
    poly = [(front[0][0], yb)] + front + [(front[-1][0], yb)]
    n = len(poly)
    sides = {n - 1: tone if back else None}  # the back, along y = yb
    if not ends:
        sides[0] = sides[n - 2] = None
    return prism(poly, z0, z1, tone, sides=sides, cap0=tone if bottom else None, cap1=tone if top else None)


def ellipse(cx, cy, z, rx, ry, seg, wob=0.0, phase=0.0):
    """A ring of seg points round (cx, cy) at height z; wob alternately pushes the points out and in (pleats)."""
    return [(cx + rx * (1 + wob * (-1) ** i) * math.cos(phase + 2 * math.pi * i / seg),
             cy + ry * (1 + wob * (-1) ** i) * math.sin(phase + 2 * math.pi * i / seg), z) for i in range(seg)]


def ball(c, r, seg=6, tone=36):
    """A small faceted sphere."""
    return lathe([(0, -r), (r * 0.7, -r * 0.7), (r, 0), (r * 0.7, r * 0.7), (0, r)], tone, seg=seg, at=c)


def pinnacle(x, y, z0, w, h_shaft, h_cap, tone=36, bottom=False):
    """A square pinnacle: a shaft w across from z0, a pyramid cap on it."""
    return [B((w, w, h_shaft), (x, y, z0), tone, drop='+z' if bottom else '-z +z'),
            lathe([(w / 2 * math.sqrt(2) * 1.12, z0 + h_shaft), (0, z0 + h_shaft + h_cap)], tone, seg=4,
                  at=(x, y, 0), phase=math.pi / 4, cap0=tone)]


# ---- the music hall at Sixth Avenue and 50th Street: the marquee round the corner and the blade sign

MQ_R0 = 0.4  # the marquee's corner centre is (0.4, 0.4): a ring d out from the walls has radius d + 0.4


def mq_stations(arc_n):
    """The marquee's stations from its north end on the west wall round the corner to its east end on the south
    wall: (base point, outward normal); a point d out from the walls is base + normal * (d + 0.4)."""
    st = [((MQ_R0, 26.0), (-1.0, 0.0))]
    for k in range(arc_n + 1):
        a = math.pi + 0.5 * math.pi * k / arc_n
        st.append(((MQ_R0, MQ_R0), (math.cos(a), math.sin(a))))
    st.append(((40.0, MQ_R0), (0.0, -1.0)))
    return st


def mq_point(st, d, z):
    (bx, by), (nx, ny) = st
    return Vector((bx + nx * (d + MQ_R0), by + ny * (d + MQ_R0), z))


def mq_along(d, step):
    """Points d out from the walls every `step` metres along the marquee (spaced evenly on each run): (x, y, normal,
    tangent)."""
    out = []
    r = d + MQ_R0
    runs = [('w', 26.0 - MQ_R0), ('a', 0.5 * math.pi * r), ('s', 40.0 - MQ_R0)]
    total = sum(L for _, L in runs)
    n = max(2, round(total / step))
    ds = total / n
    for k in range(n):
        s = (k + 0.5) * ds
        if s < runs[0][1]:
            p, nn, t = (-d, 26.0 - s), (-1, 0), (0, -1)
        elif s < runs[0][1] + runs[1][1]:
            a = math.pi + (s - runs[0][1]) / r
            p, nn, t = (MQ_R0 + r * math.cos(a), MQ_R0 + r * math.sin(a)), (math.cos(a), math.sin(a)), \
                (-math.sin(a), math.cos(a))
        else:
            p, nn, t = (MQ_R0 + s - runs[0][1] - runs[1][1], -d), (0, -1), (1, 0)
        out.append((p, Vector((nn[0], nn[1], 0)), Vector((t[0], t[1], 0))))
    return out


def radiocity_marquee(hi):
    """The marquee wrapping the corner: along the west wall from y = 26 to the corner and along the south wall to
    x = 40, round a 3 m corner, its front 2.6 m out from the walls (its back 0.3 m off them), z 4.6..7.4.  Cream
    panels on its front between a top and a bottom band, each band lined with a row of bulbs, thin neon stripes at
    the panels' edges and along its top; its soffit covered in bulbs; a steel top, tie rods back up to the walls."""
    if not hi:  # the section: soffit (bulbs), bottom band (bulbs), panel, top band (bulbs), top, back
        prof = [((0.3, 4.6), 13), ((2.6, 4.6), 13), ((2.6, 5.2), 3), ((2.6, 6.8), 13), ((2.6, 7.4), 11),
                ((0.3, 7.4), None)]
        rings = [[mq_point(s, d, z) for (d, z), _ in prof] for s in mq_stations(3)]
        return kit('radiocity_marquee_lo', [loft(rings, 3, side=lambda b, i: prof[i][1], cap0=0, cap1=0)])
    prof = [((0.3, 4.6), 0), ((2.6, 4.6), 0), ((2.6, 5.15), 37), ((2.6, 5.25), 0), ((2.5, 5.25), 3),
            ((2.5, 6.75), 0), ((2.6, 6.75), 37), ((2.6, 6.85), 0), ((2.6, 7.3), 37), ((2.6, 7.4), 11),
            ((0.3, 7.4), 11)]
    rings = [[mq_point(s, d, z) for (d, z), _ in prof] for s in mq_stations(8)]
    parts = [loft(rings, 0, side=lambda b, i: prof[i][1], cap0=0, cap1=0)]
    items = []
    for z in (4.875, 7.075):  # the bands' rows of bulbs
        for (x, y), n, t in mq_along(2.585, 0.5):
            items.append(((x, y, z), n, Z))
    for d in (0.62, 1.18, 1.74, 2.3):  # the soffit, four rows
        for (x, y), n, t in mq_along(d, 0.62):
            items.append(((x, y, 4.615), -Z, t))
    parts.append(pyramids(items, 13, 0.11, 0.1))
    for y in (3.6, 11.0, 18.0, 24.5):  # tie rods from the marquee's top back up to the walls, open at the walls
        parts.append(line([(-2.0, y, 7.39), (-0.07, y, 10.6)], 0.045, 11))
    for x in (6.0, 13.0, 20.0, 27.0, 34.0, 39.0):
        parts.append(line([(x, -2.0, 7.39), (x, -0.07, 10.6)], 0.045, 11))
    return kit('radiocity_marquee_hi', parts)


LETTERS = {}


def letter(ch, height, depth):
    """A letter of Blender's built-in font, emboldened, its capital `height` tall and centred on the origin, standing
    from z = 0 to z = depth: (verts, faces), the back (on the board) left out."""
    key = (ch, height, depth)
    if key in LETTERS:
        return LETTERS[key]
    cu = bpy.data.curves.new('glyph', type='FONT')
    cu.body = ch
    cu.size = 1.0
    cu.resolution_u = 2
    cu.extrude = 0.5
    cu.offset = 0.035
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    ob = bpy.data.objects.new('glyph', cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    bm = bmesh.new()
    bm.from_mesh(ev.to_mesh())
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)  # the face and its sides as one shell
    bm.verts.index_update()
    co = [v.co.copy() for v in bm.verts]
    fs = [tuple(v.index for v in f.verts) for f in bm.faces if not all(v.co.z < -0.49 for v in f.verts)]
    bm.free()
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    xs, ys = [c.x for c in co], [c.y for c in co]
    cx, cy, s = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, height / (max(ys) - min(ys))
    verts = [((c.x - cx) * s, (c.y - cy) * s, (c.z + 0.5) * depth) for c in co]
    LETTERS[key] = (verts, fs)
    return LETTERS[key]


def lettering(text, face, u, v0, pitch, gap, height, depth, tone):
    """Letters stacked down a face (top letter first) centred on u, the top letter's centre at v0; a space is a gap."""
    verts, faces, v = [], [], v0
    for ch in text:
        if ch == ' ':
            v -= gap
            continue
        lv, lf = letter(ch, height, depth)
        k = len(verts)
        verts += [face.at(u + x, v + y, z) for x, y, z in lv]
        faces += [tuple(k + i for i in f) for f in lf]
        v -= pitch
    return part(verts, faces, [tone] * len(faces))


def radiocity_sign(hi):
    """The blade sign standing out from the west wall at y = 5: a dark board x -4.8..-0.3 (0.3 m off the wall,
    stand-offs back to it), 1.2 m thick (y 4.4..5.6), z 8..28.4, MUSIC HALL in neon down both broad faces, one
    letter above the other, each 1.6 m tall and raised 0.12 m, a border of bulbs round each face and a neon stripe
    down its outer edge; on top a stepped steel cap and a red fan with lit rays to z = 30."""
    X0, X1, Y0, Y1, ZB, ZT = -4.8, -0.3, 4.4, 5.6, 8.0, 28.4
    xc = (X0 + X1) / 2
    zc = 18.2  # the middle of the lettering
    if not hi:
        q = []
        for y, n in ((Y0 - 0.1, (0, -1, 0)), (Y1 + 0.1, (0, 1, 0))):
            q.append(([(xc - 0.75, y, zc - 8.9), (xc + 0.75, y, zc - 8.9), (xc + 0.75, y, zc + 8.9),
                       (xc - 0.75, y, zc + 8.9)], 37, n))
        return kit('radiocity_sign_lo', [B((X1 - X0, Y1 - Y0, 30.0 - ZB), (xc, 5.0, ZB), 0), quads(q)])
    parts = [B((X1 - X0, Y1 - Y0, ZT - ZB), (xc, 5.0, ZB), 0, drop='+z')]
    faces = [Face((xc, Y0, 0), (1, 0, 0), (0, 0, 1)), Face((xc, Y1, 0), (-1, 0, 0), (0, 0, 1))]
    W, Hh = (X1 - X0) / 2, ZT - ZB
    items = []
    for f in faces:
        # the border: a raised frame round the face, its bulbs along the frame's middle
        o, i = 0.0, 0.42
        outer = [(-W + o, ZB + o), (W - o, ZB + o), (W - o, ZT - o), (-W + o, ZT - o)]
        inner = [(-W + i, ZB + i), (W - i, ZB + i), (W - i, ZT - i), (-W + i, ZT - i)]
        rs = [[f.at(u, v, w) for u, v in ring] for ring, w in ((outer, 0), (outer, 0.1), (inner, 0.1), (inner, 0))]
        parts.append(loft(rs, 0, side=lambda b, i: None if b == 3 else 0, closed=True))
        m = 0.21
        mid = [(-W + m, ZB + m), (W - m, ZB + m), (W - m, ZT - m), (-W + m, ZT - m)]
        for (ua, va), (ub, vb) in zip(mid, mid[1:] + mid[:1]):
            L = math.hypot(ub - ua, vb - va)
            n = max(1, round(L / 0.5))
            for k in range(n):
                t = k / n
                items.append((f.at(ua + (ub - ua) * t, va + (vb - va) * t, 0.08), f.N, f.V))
        parts.append(lettering('MUSIC HALL', f, 0.0, zc + 8.1, 1.9, 1.0, 1.6, 0.12, 37))
    edge = Face((X0, 5.0, 0), (0, -1, 0), (0, 0, 1))  # the outer edge: a neon stripe down it between bulbs
    parts.append(edge.box(-0.09, 0.09, ZB + 0.3, ZT - 0.3, 0, 0.08, 37))
    for k in range(40):
        v = ZB + 0.55 + k * (Hh - 1.1) / 39
        items += [(edge.at(s * 0.36, v, 0.0), edge.N, edge.V) for s in (-1, 1)]
    parts.append(pyramids(items, 13, 0.1, 0.09))
    # the cap: a stepped steel band, then a red fan with lit rays and a steel rim
    parts += [B((X1 - X0 + 0.3, Y1 - Y0 + 0.3, 0.35), (xc - 0.15, 5.0, ZT), 11),
              B((X1 - X0 - 0.5, Y1 - Y0 + 0.1, 0.3), (xc, 5.0, ZT + 0.35), 11, drop='-z')]
    zf = ZT + 0.65
    rx, rz = 1.75, 30.0 - 0.12 - zf  # the fan, a half ellipse, its steel rim 0.12 wide
    fan = Face((xc, 5.0, 0), (1, 0, 0), (0, 0, 1))
    semi = [(rx * math.cos(math.pi * k / 12), zf + rz * math.sin(math.pi * k / 12)) for k in range(13)]
    parts.append(fan.slab(semi, -0.45, 0.45, 37, back=37, sides={12: None}))
    rim = [((rx + 0.12) * math.cos(math.pi * k / 12), zf + (rz + 0.12) * math.sin(math.pi * k / 12)) for k in range(13)]
    parts.append(fan.slab(rim + semi[::-1], -0.5, 0.5, 11, back=11, sides={12: None, 25: None}))
    for f in (fan, Face((xc, 5.0, 0), (-1, 0, 0), (0, 0, 1))):  # the rays, on both faces
        for k in range(1, 6):
            a = math.pi * k / 6
            p0 = f.at(0.3 * rx * math.cos(a), zf + 0.3 * rz * math.sin(a), 0.45)
            p1 = f.at(0.9 * rx * math.cos(a), zf + 0.9 * rz * math.sin(a), 0.45)
            parts.append(strip(p0, p1, f.N, 0.13, 0.06, 13, sink=0.02, ends=13))
    for z in (9.0, 18.2, 27.4):  # stand-offs back to the wall, open at both ends
        parts.append(B((0.27, 0.6, 0.4), (-0.165, 5.0, z), 11, drop='+x -x'))
    return kit('radiocity_sign_hi', parts)


# ---- Grand Central's 42nd Street front

GCT_X = 42.85  # the front's half-width
GCT_WIN = (-16.0, 0.0, 16.0)  # the great windows' centres, each 10 m wide, arched from z 21 to 26
GCT_PAIRS = (-24.0, -8.0, 8.0, 24.0)  # the column pairs' centres
YW, YB, YP, YG, YC = -1.1, -1.4, -1.7, -0.5, -2.6  # the wall's face, the base storey's, the pavilions', the glass,
#                                                   the columns' axes (the wall's back is y = -0.3)


def extrude(outline, a0, a1, tone, axis, drop=None, cap0='same', cap1='same'):
    """prism() whose sides are left out where drop(p, q) says so (p, q the side's two outline points)."""
    n = len(outline)
    sides = {i: None for i in range(n) if drop and drop(outline[i], outline[(i + 1) % n])}
    return prism(outline, a0, a1, tone, axis=axis, sides=sides, cap0=cap0, cap1=cap1)


def gct_group():
    """The sculpture group on the attic, z 33..47, about 18 m wide: a standing draped figure in a winged cap, its
    mantle billowing out behind its shoulders, a reclining figure either side leaning in toward it (a club by one, a
    shield by the other), an eagle with spread wings perched on top; stylised masses, all pale stone."""
    Z0 = 34.0
    p = [B((19.0, 4.1, 1.0), (0, 0.6, 33.0), 36, drop='-z')]  # the plinth, y -1.45..2.65
    rings = [ellipse(0, 0.5, Z0, 2.0, 1.5, 10, wob=0.09), ellipse(0, 0.5, 36.2, 1.6, 1.2, 10, wob=0.08),
             ellipse(0, 0.45, 38.6, 1.15, 0.95, 10, wob=0.04), ellipse(0, 0.4, 40.6, 1.4, 0.9, 10),
             ellipse(0, 0.4, 41.9, 1.75, 0.85, 10), ellipse(0, 0.4, 42.35, 0.5, 0.5, 10)]
    p += [loft(rings, 36, cap0=None), ball((0, 0.3, 43.05), 0.7, seg=8)]
    for s in (-1, 1):  # the cap's little wings, the arms held out and down
        p.append(prism([(s * 0.55, 43.2), (s * 1.35, 43.75), (s * 1.2, 43.35), (s * 1.3, 43.1), (s * 0.55, 42.95)],
                       0.15, 0.45, 36, axis='Y'))
        p.append(tube([(s * 0.9, 0.3, 41.6), (s * 2.6, -0.1, 40.6), (s * 3.4, -0.55, 39.9)], [0.42, 0.36, 0.3], 36,
                      sides=6, caps=(36, 36)))
    half = [(1.3, Z0), (1.9, 37.0), (3.2, 38.5), (4.4, 38.9), (3.8, 40.2), (2.5, 41.5), (1.8, 42.8), (1.0, 44.0)]
    mantle = half + [(0.0, 44.35)] + [(-x, z) for x, z in reversed(half)]
    p.append(extrude(mantle, 1.15, 2.0, 36, 'Y', drop=lambda a, b: a[1] == b[1] == Z0))
    # the eagle, perched on the mantle's top behind the head, its wings raised to z 47
    p.append(loft([ellipse(0, 1.6, 44.3, 0.45, 0.4, 6), ellipse(0, 1.55, 45.0, 0.7, 0.55, 6),
                   ellipse(0, 1.45, 45.8, 0.55, 0.45, 6), Pt((0, 1.4, 46.3))], 36))
    p += [ball((0, 1.3, 46.4), 0.33, seg=6),
          loft([[(-0.12, 1.0, 46.3), (0.12, 1.0, 46.3), (0, 1.0, 46.5)], Pt((0, 0.62, 46.3))], 36)]
    wing = [(0.3, 45.1), (1.2, 45.0), (1.4, 45.5), (2.1, 45.45), (2.3, 45.95), (2.9, 45.95), (3.15, 46.4),
            (3.7, 46.45), (4.0, 47.0), (2.6, 46.95), (1.3, 46.6), (0.4, 46.1)]
    for s in (-1, 1):
        w = [(s * x, z) for x, z in wing]
        p.append(prism(w if s > 0 else w[::-1], 1.35, 1.85, 36, axis='Y'))
    # the reclining figures: draped legs out to the ends with a knee drawn up, a torso leaning in, a head, an arm
    # resting on the knee
    t = [(-1.5, 0.0), (1.6, 0.0), (1.7, 0.45), (1.2, 0.85), (0.4, 1.0), (-0.6, 0.92), (-1.35, 0.65), (-1.65, 0.3)]
    for s in (-1, 1):
        rs = [[(s * x, y, Z0 + h * v) for y, v in t] for x, h in ((1.6, 2.6), (3.6, 2.5), (5.4, 3.3), (6.6, 2.6),
                                                                   (8.0, 1.4), (9.2, 1.0))]
        p += [loft(rs, 36, side=lambda b, i: None if i == 0 else 36),
              tube([(s * 2.2, 0.1, 35.6), (s * 2.6, -0.1, 37.6), (s * 2.95, -0.35, 39.0)], [1.0, 0.9, 0.72], 36,
                   sides=8, caps=(36, 36)),
              ball((s * 3.1, -0.45, 39.85), 0.56, seg=8),
              tube([(s * 3.4, -0.45, 38.8), (s * 4.5, -0.95, 37.9), (s * 5.4, -1.2, 37.55)], [0.34, 0.3, 0.27], 36,
                   sides=6, caps=(36, 36))]
    p.append(tube([(-6.9, -1.6, 34.3), (-5.5, -1.75, 37.5)], [0.22, 0.42], 36, sides=6, caps=(36, 36)))  # club
    p.append(xform(lathe([(1.0, 0), (1.0, 0.22), (0.4, 0.42), (0, 0.45)], 36, seg=10, cap0=36),
                   Matrix.Translation((7.4, -1.25, 35.25)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))  # shield
    return p


def gct_clock():
    """The clock in front of the attic: a white dial 3.4 m across in a brass ring 4 m across, its face at
    y = -1.77, z = 29, dark hour marks and hands at ten past ten; its back runs into the attic."""
    R, y = 2.0, -1.65
    M = Matrix.Translation((0, y, 29.0)) @ Matrix.Rotation(-math.pi / 2, 4, 'X')
    parts = [xform(lathe([(R - 0.3, 0), (R - 0.3, -0.12), (R, -0.12), (R, 0.8)], 14, seg=24, cap0=3), M)]
    marks = []
    for k in range(12):
        a = 2 * math.pi * k / 12
        u, v = math.sin(a), math.cos(a)
        r0, r1, w = (R - 0.82, R - 0.42, 0.2) if k % 3 == 0 else (R - 0.7, R - 0.42, 0.11)
        c = Vector((u * (r0 + r1) / 2, y - 0.02, 29.0 + v * (r0 + r1) / 2))
        d, s = Vector((u, 0, v)), Vector((v, 0, -u))
        marks.append(([c - d * (r1 - r0) / 2 - s * w / 2, c - d * (r1 - r0) / 2 + s * w / 2,
                       c + d * (r1 - r0) / 2 + s * w / 2, c + d * (r1 - r0) / 2 - s * w / 2], 0, (0, -1, 0)))
    for ang, L, w in ((math.radians(305), 0.95, 0.2), (math.radians(60), 1.4, 0.13)):  # hour, minute
        d, s = Vector((math.sin(ang), 0, math.cos(ang))), Vector((math.cos(ang), 0, -math.sin(ang)))
        o = Vector((0, y - 0.04, 29.0))
        marks.append(([o - d * 0.3 - s * w / 2, o - d * 0.3 + s * w / 2, o + d * L + s * w / 4, o + d * L - s * w / 4],
                      0, (0, -1, 0)))
    return parts + [quads(marks)]


def gct_facade(hi):
    """Grand Central's 42nd Street front in pale stone, standing on the street before the building's own wall
    (y = 0, x -42.85..42.85, 33 m tall), its back 0.3 m off it.  A base storey z 0..6 with a dark doorway under each
    great window; the three great arched windows, 10 m wide, glazed in a dark iron grid, from z 6 to their round
    tops at 26, set in a wall 1.1 m out with an archivolt and keystone round each; four pairs of columns (1.3 m
    across, z 6..24, 1.5 m out) on tall pedestals, the entablature breaking forward over each pair; a cornice z
    26..27 projecting 1.5 m; an attic z 27..33; the clock before the attic at z 29; the sculpture group on top to
    z 47; corner pavilions at |x| 30..42.85 standing 0.6 m further out, each with a framed window, a doorway and
    flat pilasters."""
    if not hi:
        q = []
        for c in GCT_WIN:
            q.append(([(c + u, YW - 0.1, v) for u, v in opening(5.0, 6.0, 21.0, 26.0, 4)], 12, (0, -1, 0)))
            q.append(([(c - 3.2, YB - 0.1, 0), (c + 3.2, YB - 0.1, 0), (c + 3.2, YB - 0.1, 4.6),
                       (c - 3.2, YB - 0.1, 4.6)], 0, (0, -1, 0)))
        parts = [B((2 * GCT_X, 0.8, 26.0), (0, -0.7, 0), 36, drop='-z +z +y'), quads(q),
                 B((2 * GCT_X, 2.3, 1.0), (0, -1.45, 26.0), 36),
                 B((2 * GCT_X, 1.0, 6.0), (0, -0.8, 27.0), 36, drop='-z +y')]
        for s in (-1, 1):
            parts.append(B((12.85, 1.4, 26.0), (s * 36.425, -1.0, 0), 36, drop='-z +z +y'))
        for pc in GCT_PAIRS:
            parts += [B((1.3, 0.9, 24.0), (pc + s * 1.25, -1.55, 0), 36, drop='-z +y') for s in (-1, 1)]
        parts.append(xform(lathe([(2.0, 0), (2.0, 0.3)], 14, seg=8, cap0=3, phase=math.pi / 8),
                           Matrix.Translation((0, -1.6, 29.0)) @ Matrix.Rotation(-math.pi / 2, 4, 'X')))
        group = [(-9.2, 33.0), (9.2, 33.0), (9.2, 35.2), (5.0, 37.7), (2.3, 39.5), (2.0, 42.3), (4.0, 46.9),
                 (0.6, 46.0), (0.0, 46.6), (-0.6, 46.0), (-4.0, 46.9), (-2.0, 42.3), (-2.3, 39.5), (-5.0, 37.7),
                 (-9.2, 35.2)]
        parts.append(extrude(group, -1.4, 2.0, 36, 'Y', drop=lambda a, b: a[1] == b[1] == 33.0))
        return kit('gct_facade_lo', parts)

    parts = []
    # the window storey: one wall with the three arched openings through it
    out = [(-30.0, 6.0)]
    for c in GCT_WIN:
        out += [(c - 5.0, 6.0)] + [(c + u, v) for u, v in reversed(pointed(5.0, 21.0, 26.0, 8))] + [(c + 5.0, 6.0)]
    out += [(30.0, 6.0), (30.0, 26.6), (-30.0, 26.6)]
    flat = lambda a, b: (a[1] == b[1] == 6.0) or (a[0] == b[0] and abs(a[0]) == 30.0)  # noqa: E731  (top: in the cornice)
    parts.append(extrude(out, -0.35, YW, 36, 'Y', drop=flat))  # its back 0.05 in front of the cornice's
    # the base storey, the three doorways through it
    out = [(-30.0, 0.0)]
    for c in GCT_WIN:
        out += [(c - 3.2, 0.0), (c - 3.2, 4.6), (c + 3.2, 4.6), (c + 3.2, 0.0)]
    out += [(30.0, 0.0), (30.0, 6.0), (-30.0, 6.0)]
    parts.append(extrude(out, -0.3, YB, 36, 'Y', drop=lambda a, b: (a[1] == b[1] == 0.0) or (a[0] == b[0] and
                                                                                         abs(a[0]) == 30.0)))
    parts += [B((60.0, 0.5, 0.9), (0, YB - 0.05, 0), 36, drop='-z +y'),  # the plinth course, the sill course
              B((60.0, 0.6, 0.4), (0, YB - 0.1, 5.7), 36, drop='+y')]
    q = []
    for c in GCT_WIN:
        wf = Face((c, YW, 0), (1, 0, 0), (0, 0, 1))
        ring = band(5.0, 5.6, 6.1, 21.0, 26.0, 26.6, 8)
        nb = len(ring)
        k = len(pointed(5.6, 21.0, 26.6, 8)) + 1
        parts.append(wf.slab(ring, 0, 0.15, 36, sides={k: None, nb - 1: None}))  # the archivolt
        parts.append(wf.slab([(-0.5, 25.1), (0.5, 25.1), (0.72, 26.5), (-0.72, 26.5)], 0, 0.45, 36))  # keystone
        q.append(([(c + u, YG, v) for u, v in opening(5.0, 6.0, 21.0, 26.0, 8)], 12, (0, -1, 0)))  # the glass
        q.append(([(c + u, YG + 0.05, v) for u, v in opening(5.0, 6.0, 21.0, 26.0, 8)], 36, (0, 1, 0)))  # its back
        n = Vector((0, -1, 0))
        for u in (-3.0, -1.0, 1.0, 3.0):  # the iron grid
            top = 21.0 + math.sqrt(25.0 - u * u) - 0.04
            parts.append(strip((c + u, YG, 6.0), (c + u, YG, top), n, 0.26, 0.2, 0))
        for z, hw in ((9.0, 5.0), (12.0, 5.0), (15.0, 5.0), (18.0, 5.0), (21.0, 5.0), (23.6, 4.27)):
            parts.append(strip((c - hw, YG, z), (c + hw, YG, z), n, 0.22, 0.16, 0))
        # the doorway: bronze-framed dark doors under a glazed transom, set 0.6 m into the base
        yd = -0.8
        q += [([(c - 3.2, yd, 0), (c + 3.2, yd, 0), (c + 3.2, yd, 3.5), (c - 3.2, yd, 3.5)], 0, (0, -1, 0)),
              ([(c - 3.2, yd, 3.5), (c + 3.2, yd, 3.5), (c + 3.2, yd, 4.6), (c - 3.2, yd, 4.6)], 12, (0, -1, 0)),
              ([(c - 3.2, yd + 0.05, 0), (c + 3.2, yd + 0.05, 0), (c + 3.2, yd + 0.05, 4.6), (c - 3.2, yd + 0.05, 4.6)],
               36, (0, 1, 0))]  # the doorway's back, seen through it from behind
        parts.append(strip((c - 3.2, yd, 3.5), (c + 3.2, yd, 3.5), n, 0.2, 0.12, 14))
        for u in (-1.6, 0.0, 1.6):
            parts += [strip((c + u, yd, 0.0), (c + u, yd, 3.4), n, 0.16, 0.1, 14),
                      strip((c + u, yd, 3.6), (c + u, yd, 4.6), n, 0.12, 0.1, 0)]
    # the column pairs on their pedestals, the entablature broken forward over them
    for pc in GCT_PAIRS:
        parts += [B((4.6, 2.7, 0.7), (pc, -2.2, 0), 36, drop='-z'), B((4.3, 2.4, 4.85), (pc, -2.2, 0.7), 36,
                                                                      drop='-z +z'),
                  B((4.6, 2.7, 0.45), (pc, -2.2, 5.55), 36), B((4.3, 2.8, 2.0), (pc, -2.0, 24.0), 36, drop='+z'),
                  B((4.42, 2.86, 0.22), (pc, -2.03, 24.75), 36, drop='+y')]
        for s in (-1, 1):
            x = pc + s * 1.25
            parts += [B((1.6, 1.6, 0.35), (x, YC, 6.0), 36, drop='-z'),
                      lathe([(0.74, 6.35), (0.76, 6.5), (0.66, 6.72), (0.65, 12.0), (0.57, 23.0), (0.62, 23.12),
                             (0.8, 23.5)], 36, seg=10, at=(x, YC, 0)),
                      B((1.75, 1.75, 0.5), (x, YC, 23.5), 36, drop='+z')]
    # the corner pavilions
    for s in (-1, 1):
        xc = s * 36.425
        pf = Face((xc, YP, 0), (1, 0, 0), (0, 0, 1))
        parts += [B((12.85, 1.4, 26.0), (xc, -1.0, 0), 36, drop='-z +z'),
                  B((12.85, 0.5, 0.9), (xc, YP - 0.05, 0), 36, drop='-z +y'),
                  B((12.85, 0.6, 0.4), (xc, YP - 0.1, 5.7), 36, drop='+y')]
        for u0, u1 in ((-6.425, -5.025), (5.025, 6.425)):  # flat pilasters at its edges
            parts += [pf.box(u0, u1, 6.1, 24.4, 0, 0.25, 36, drop='back bottom'),
                      pf.box(max(u0 - 0.1, -6.425 if s < 0 else -9), min(u1 + 0.1, 6.425 if s > 0 else 9), 23.6, 24.4,
                             0.25, 0.4, 36, drop='back')]
        win = [(1.9, 8.5), (1.9, 19.5), (-1.9, 19.5), (-1.9, 8.5)]
        frame = [(2.3, 8.5), (2.3, 19.9), (-2.3, 19.9), (-2.3, 8.5)] + win[::-1]
        parts += [pf.slab(frame, 0, 0.15, 36, sides={3: None, 7: None}),
                  pf.box(-2.5, 2.5, 8.1, 8.5, 0, 0.3, 36), pf.box(-2.7, 2.7, 20.3, 20.85, 0, 0.5, 36),
                  pf.slab([(-2.3, 20.85), (2.3, 20.85), (0, 22.2)], 0, 0.35, 36)]
        q.append(pf.card(win, 0.04, 12))
        n = pf.N
        parts += [strip(pf.at(0, 8.5, 0.04), pf.at(0, 19.5, 0.04), n, 0.18, 0.12, 0),
                  strip(pf.at(-1.9, 14.0, 0.04), pf.at(1.9, 14.0, 0.04), n, 0.18, 0.12, 0),
                  strip(pf.at(-1.9, 17.0, 0.04), pf.at(1.9, 17.0, 0.04), n, 0.14, 0.1, 0)]
        door = [(1.6, 0.0), (1.6, 4.2), (-1.6, 4.2), (-1.6, 0.0)]
        parts += [pf.slab([(2.0, 0.9), (2.0, 4.6), (-2.0, 4.6), (-2.0, 0.9)] + [(-1.6, 0.9), (-1.6, 4.2), (1.6, 4.2),
                                                                                  (1.6, 0.9)], 0, 0.15, 36,
                          sides={3: None, 7: None}),
                  pf.box(-2.3, 2.3, 4.6, 5.0, 0, 0.35, 36)]
        q.append(pf.card(door, 0.04, 0))
    # the cornice, in two steps, breaking out over the pairs and the pavilions; the attic and its coping
    blocks = [(-GCT_X, GCT_X, -YW)] + [(s * 30.0, s * GCT_X, -YP) if s > 0 else (-GCT_X, -30.0, -YP) for s in (-1, 1)]
    blocks += [(pc - 2.15, pc + 2.15, 3.4) for pc in GCT_PAIRS]
    grow = lambda bl, d: [(a - d, b + d, dd + d) for a, b, dd in bl]  # noqa: E731
    parts += [plan_slab(skyline(grow(blocks, 0.75), -GCT_X, GCT_X), -0.3, 26.0, 26.45, 36, top=False, bottom=True),
              plan_slab(skyline(grow(blocks, 1.5), -GCT_X, GCT_X), -0.3, 26.45, 27.0, 36, bottom=True)]
    attic = [(-GCT_X, GCT_X, 1.3), (-GCT_X, -30.0, 1.9), (30.0, GCT_X, 1.9)] + [(pc - 2.3, pc + 2.3, 2.6)
                                                                                  for pc in GCT_PAIRS]
    parts += [plan_slab(skyline(attic, -GCT_X, GCT_X), -0.3, 27.0, 32.5, 36, top=False),
              plan_slab(skyline(grow(attic, 0.25), -GCT_X, GCT_X), -0.3, 32.5, 33.0, 36, bottom=True)]
    for x0, x1, y in ((10.6, 21.4, -1.3), (-21.4, -10.6, -1.3), (31.0, 41.85, -1.9), (-41.85, -31.0, -1.9)):
        af = Face(((x0 + x1) / 2, y, 0), (1, 0, 0), (0, 0, 1))
        h = (x1 - x0) / 2
        parts += [af.box(-h, h, 28.0, 31.8, 0, 0.12, 36), af.box(-h + 0.45, h - 0.45, 28.45, 31.35, 0.12, 0.2, 36)]
    parts += gct_clock() + gct_group()
    parts.append(quads(q))
    return kit('gct_facade_hi', parts)


# ---- the Washington Square Arch

def figure(at, turn, arm=1):
    """A standing draped figure 5.5 m tall on the point `at` (its feet), facing +y turned by `turn` degrees: a pleated
    robe, a mantle down its back, one hand at its waist and the other on a sword's hilt (arm picks the side)."""
    a = arm
    p = [loft([ellipse(0, 0, 0.0, 0.78, 0.62, 12, wob=0.08), ellipse(0, 0, 1.2, 0.66, 0.52, 12, wob=0.07),
               ellipse(0, 0, 2.5, 0.5, 0.38, 12, wob=0.03), ellipse(0, 0, 3.8, 0.56, 0.36, 12),
               ellipse(0, 0, 4.45, 0.7, 0.36, 12), ellipse(0, 0, 4.75, 0.17, 0.16, 12)], 36, cap0=None),
         ball((0, 0.03, 5.15), 0.31, seg=8),
         extrude([(-0.92, 0.0), (0.92, 0.0), (0.85, 2.5), (0.78, 4.4), (0.4, 4.7), (-0.4, 4.7), (-0.78, 4.4),
                  (-0.85, 2.5)], -0.62, -0.22, 36, 'Y', drop=lambda p_, q_: p_[1] == q_[1] == 0.0),
         tube([(a * 0.6, 0, 4.35), (a * 0.76, 0.12, 3.35), (a * 0.5, 0.48, 2.75)], [0.17, 0.15, 0.13], 36, sides=6,
              caps=(36, 36)),
         tube([(-a * 0.6, 0, 4.35), (-a * 0.8, 0.08, 3.3), (-a * 0.74, 0.22, 2.45)], [0.17, 0.15, 0.13], 36, sides=6,
              caps=(36, 36)),
         rod([(-a * 0.86, 0.36, 0.0), (-a * 0.75, 0.24, 2.55)], 0.1, 36, caps=(None, 36)),
         B((0.42, 0.12, 0.08), (-a * 0.75, 0.24, 2.3), 36)]
    return moved(p, at, turn)


def wsq_arch(hi):
    """The Washington Square Arch in white marble, free-standing on its foot: 19.4 m wide (x), 7.1 m deep (y), 23.5 m
    tall; a round-arched opening 9.1 m wide springing at z 9.8 (apex 14.35) through it north-south, its soffit
    coffered by ribs; piers on a plinth course, flat pilasters at their corners and up the jambs to impost blocks;
    an archivolt and keystone and raised flat spandrel panels on both faces; an architrave and frieze z 16..18.5, a
    cornice z 18.5..19.5 projecting 0.5 m, an attic z 19.5..23.5 with raised panels and a plain parapet round its
    roof.  On the north face a statue group before each pier: a pedestal 2.4 x 2 m, z 0..3, a standing draped
    figure 5.5 m tall on it, two flanking figures in relief on the pier behind."""
    W, D, O, ZS = 9.7, 3.55, 4.55, 9.8
    if not hi:
        out = [(-W, 0.0), (-O, 0.0)] + list(reversed(pointed(O, ZS, ZS + O, 4))) + [(O, 0.0), (W, 0.0), (W, 18.5),
                                                                                    (-W, 18.5)]
        parts = [extrude(out, -D, D, 36, 'Y', drop=lambda a, b: a[1] == b[1] == 0.0),
                 B((20.4, 8.1, 1.0), (0, 0, 18.5), 36), B((19.4, 7.1, 4.0), (0, 0, 19.5), 36, drop='-z')]
        for s in (-1, 1):
            parts += [B((2.4, 2.0, 3.0), (s * 7.125, D + 1.0, 0), 36, drop='-z -y'),
                      lathe([(0.75, 3.0), (0.5, 6.4), (0.68, 7.4), (0.3, 7.75), (0.3, 8.2), (0, 8.5)], 36, seg=4,
                            at=(s * 7.125, D + 1.05, 0), phase=math.pi / 4)]
        return kit('wsq_arch_lo', parts)
    out = [(-W, 0.0), (-O, 0.0)] + list(reversed(pointed(O, ZS, ZS + O, 8))) + [(O, 0.0), (W, 0.0), (W, 16.0),
                                                                                (-W, 16.0)]
    parts = [extrude(out, -D, D, 36, 'Y', drop=lambda a, b: a[1] == b[1] and a[1] in (0.0, 16.0))]
    for s in (-1, 1):
        parts += [B((5.65, 7.6, 1.2), (s * 7.125, 0, 0), 36, drop='-z'),  # the plinth course
                  B((1.4, 7.7, 0.5), (s * 5.0, 0, 9.4), 36)]  # the impost
        for t in (-1, 1):
            parts += [B((1.4, 1.4, 14.2), (s * 9.2, t * 3.05, 1.2), 36, drop='-z +z'),  # the corner pilasters
                      B((1.5, 1.5, 0.6), (s * 9.15, t * 3.05, 15.4), 36),
                      B((1.2, 1.0, 8.2), (s * 4.95, t * 3.25, 1.2), 36, drop='-z +z')]  # up the jambs
    q = []
    for f in (Face((0, -D, 0), (1, 0, 0), (0, 0, 1)), Face((0, D, 0), (-1, 0, 0), (0, 0, 1))):
        ring = band(4.45, 5.4, 9.9, 9.9, 14.35, 15.3, 8)
        k = len(pointed(5.4, 9.9, 15.3, 8))
        parts += [f.slab(ring, -0.05, 0.18, 36, back=36, sides={k - 1: None, len(ring) - 1: None}),  # closed behind:
                  f.slab([(-0.5, 13.9), (0.5, 13.9), (0.7, 15.9), (-0.7, 15.9)], -0.05, 0.36, 36, back=36)]  # seen
        #                                                                         through the opening from the far side
        t1, t2 = math.asin(0.6 / 5.6), math.acos(0.9 / 5.6)
        arc = [(5.6 * math.cos(t1 + (t2 - t1) * k / 6), ZS + 5.6 * math.sin(t1 + (t2 - t1) * k / 6)) for k in range(7)]
        span = [(8.3, 10.4)] + arc + [(0.9, 15.75), (8.3, 15.75)]
        parts += [f.slab(span, 0, 0.1, 36), f.slab([(-u, v) for u, v in reversed(span)], 0, 0.1, 36)]
        for u in (-6.25, 0.0, 6.25):  # the attic's panels
            parts += [f.box(u - 2.6, u + 2.6, 20.25, 22.45, 0, 0.1, 36)]
    for y in (-2.37, -1.18, 0.0, 1.18, 2.37):  # the soffit's coffers: ribs round the arch and along it
        rs = []
        for k in range(17):
            a = math.pi * k / 16
            rs.append([(r * math.cos(a), y + dy, ZS + r * math.sin(a)) for r, dy in ((4.36, -0.13), (4.62, -0.13),
                                                                                    (4.62, 0.13), (4.36, 0.13))])
        parts.append(loft(rs, 36))  # its back buried in the arch, kept so that it is a closed bar
    for j in range(1, 12):
        a = math.pi * j / 12
        parts.append(rod([(4.47 * math.cos(a), -D + 0.05, ZS + 4.47 * math.sin(a)),
                          (4.47 * math.cos(a), D - 0.05, ZS + 4.47 * math.sin(a))], 0.24, 36,
                         caps=(36, 36), up=(math.cos(a), 0, math.sin(a))))
    parts += [B((19.8, 7.5, 0.7), (0, 0, 16.0), 36), B((19.6, 7.3, 1.8), (0, 0, 16.7), 36, drop='-z +z'),
              B((19.9, 7.6, 0.4), (0, 0, 18.5), 36, drop='+z'), B((20.4, 8.1, 0.6), (0, 0, 18.9), 36),
              B((19.6, 7.3, 0.35), (0, 0, 19.5), 36, drop='-z'), B((19.4, 7.1, 3.15), (0, 0, 19.85), 36, drop='-z')]
    rect = lambda x, y, z: [(-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]  # noqa: E731
    parts.append(loft([rect(9.8, 3.65, 23.0), rect(9.8, 3.65, 23.5), rect(9.3, 3.15, 23.5), rect(9.3, 3.15, 23.0)],
                      36, closed=True))  # the parapet, closed under its 0.1 m overhang
    # the statue groups on the north face
    relief = [(-0.55, 0.0), (0.55, 0.0), (0.42, 1.6), (0.36, 2.6), (0.6, 3.5), (0.2, 3.75), (0.24, 4.1), (0.0, 4.4),
              (-0.24, 4.1), (-0.2, 3.75), (-0.6, 3.5), (-0.36, 2.6), (-0.42, 1.6)]
    for s in (-1, 1):
        x = s * 7.125
        parts += [B((2.6, 2.2, 0.45), (x, D + 1.0, 0), 36, drop='-z -y'), B((2.4, 2.0, 2.25), (x, D + 1.0, 0.45), 36,
                                                                            drop='-z +z -y'),
                  B((2.6, 2.2, 0.3), (x, D + 1.0, 2.7), 36, drop='-y')]
        parts += figure((x, D + 1.05, 3.0), 0, arm=s)
        for dx in (-1.15, 1.15):
            parts.append(extrude([(x + dx + u, 3.0 + v) for u, v in relief], D - 0.05, D + 0.35, 36, 'Y',
                                 drop=lambda a, b: a[1] == b[1] == 3.0, cap0=None))
    return kit('wsq_arch_hi', parts)


# ---- St Patrick's Cathedral: the west front (twin towers and spires, the gable between) and the roofs

SP_X0, SP_X1 = -0.6, 10.5  # the front's west face, the towers' east faces
SP_YI, SP_YO = 8.8, 19.6  # each tower's inner and outer faces (|y|)
SP_TX, SP_TY = (SP_X0 + SP_X1) / 2, (SP_YI + SP_YO) / 2  # each tower's axis (x, |y|)


def buttress(foot, out, along, width, stages, k=1.2, tone=36):
    """A stepped buttress against a wall, its foot's middle at `foot` on the wall, standing out along `out`: stages
    [(z_top, projection)] from the ground up, each top weathered back to the next stage with a slope (rise k per
    run), the last sloping back to the wall.  One prism: its back on the wall and its bottom left out."""
    o, t, f = Vector(out).normalized(), Vector(along).normalized(), Vector(foot)
    prof, z = [(0.0, f.z)], f.z
    for i, (zt, pr) in enumerate(stages):
        prof.append((pr, z))
        nxt = stages[i + 1][1] if i + 1 < len(stages) else 0.0
        prof += [(pr, zt)] + ([(nxt, zt + (pr - nxt) * k)] if nxt > 0 else [])
        z = zt + (pr - nxt) * k
    prof.append((0.0, z))
    prof = [p for i, p in enumerate(prof) if i == 0 or p != prof[i - 1]]
    P = lambda d, zz, s: f + o * d + Z * (zz - f.z) + t * s  # noqa: E731
    rings = [[P(d, zz, s) for d, zz in prof] for s in (-width / 2, width / 2)]
    n = len(prof)
    return loft(rings, tone, side=lambda b, i: None if i in (0, n - 1) else tone)


def crockets(edges, tone=36, size=0.55, th=0.24):
    """Crockets: small fins along sloping edges, each (a, b, out) a point on the edge, a point further up it and the
    direction the fin stands out to; one part."""
    verts, faces, tones = [], [], []
    for a, b, out in edges:
        a, b, out = Vector(a), Vector(b), Vector(out).normalized()
        e = (b - a).normalized()
        side = e.cross(out).normalized() * th / 2
        a2, b2 = a - out * 0.1, b - out * 0.1
        c = a + (b - a) * 0.45 + out * size + e * size * 0.35
        k = len(verts)
        verts += [a2 - side, b2 - side, c - side, a2 + side, b2 + side, c + side]
        tri = [(k, k + 1, k + 2), (k + 5, k + 4, k + 3), (k + 1, k + 4, k + 5, k + 2), (k + 2, k + 5, k + 3, k),
               (k, k + 3, k + 4, k + 1)]
        faces += tri
        tones += [tone, tone, tone, tone, None]
    return solid(verts, faces, tones)


def lancets(f, us, w, z0, zs, za, tone=38, n=4):
    """Pointed openings (panels laid 4 cm proud of face f) centred at each u in us."""
    return [f.card([(u + a, b) for a, b in opening(w, z0, zs, za, n)], 0.04, tone) for u in us]


def hood(f, w_in, w_out, z0, zs, za_in, za_out, depth, n=4):
    """A pointed hood moulding (an inverted U standing `depth` off face f), its legs down to z0."""
    ring = band(w_in, w_out, z0, zs, za_in, za_out, n)
    k = len(pointed(w_out, zs, za_out, n)) + 1
    return f.slab(ring, 0, depth, 36, sides={k: None, len(ring) - 1: None})


def circle(r, n, c=(0.0, 0.0), phase=0.0):
    return [(c[0] + r * math.cos(phase + 2 * math.pi * i / n), c[1] + r * math.sin(phase + 2 * math.pi * i / n))
            for i in range(n)]


def ring_frame(f, c, r0, r1, w0, w1, n, tone=36):
    """A round frame (an annulus r0..r1 about c on face f) standing from w0 to w1 off it."""
    rs = [[f.at(u, v, w) for u, v in circle(r, n, c)] for r, w in ((r1, w0), (r1, w1), (r0, w1), (r0, w0))]
    return loft(rs, tone, side=lambda b, i: None if b == 3 else tone, closed=True)


def stpat_tower_faces(s):
    """The four faces of the tower on side s (+1 north, -1 south): west, outer, east, inner, each centred on the
    tower's axis."""
    return [Face((SP_X0, s * SP_TY, 0), (0, -1, 0), (0, 0, 1)), Face((SP_TX, s * SP_YO, 0), (-s, 0, 0), (0, 0, 1)),
            Face((SP_X1, s * SP_TY, 0), (0, 1, 0), (0, 0, 1)), Face((SP_TX, s * SP_YI, 0), (s, 0, 0), (0, 0, 1))]


def stpat_front(hi):
    """St Patrick's west front in white marble, facing west (-X) on the plane x = -0.6, before the building's aisles
    (their west wall x = 0, y -19.3..19.3, 22 m tall).  Twin towers x -0.6..10.5, y 8.8..19.6 and -19.6..-8.8 (their
    outer faces 0.3 m clear of the aisles' side walls): square shafts z 0..48 with stepped corner buttresses, a side
    portal and a tall window in the lower stages, pairs of tall pointed openings under hoods in the upper stage on
    every face, a parapet and corner pinnacles at 48; octagonal belfries z 48..60, 9.5 m across, a pointed opening
    under a gablet on each face; octagonal spires z 60..100 banded twice, crockets up their edges, four pinnacles
    round their feet.  Between the towers the front wall to z 33: a tall pointed central portal (z 0..14, dark) set in
    a stepped arch under a gabled porch with pinnacles, a rose window 8 m across at z 27 (dark glass, spokes, a ring)
    under a pointed hood, a belt course at 33; above it a steep gable to z 45 with a small round window, a coping
    with crockets and a finial, and the slate roof behind it back to x = 10.5, open there to meet stpat_roof."""
    X0, X1, YI, YO, TX, TY = SP_X0, SP_X1, SP_YI, SP_YO, SP_TX, SP_TY
    Rb = 4.75 / math.cos(math.pi / 8)  # the belfry's corner radius
    gable = [(-8.8, 33.0), (8.8, 33.0), (8.8, 33.8), (8.0, 33.8), (0.0, 44.8), (-8.0, 33.8), (-8.8, 33.8)]
    roof = [(-8.0, 33.0), (8.0, 33.0), (0.0, 44.0)]
    if not hi:
        F = Face((X0, 0, 0), (0, -1, 0), (0, 0, 1))
        parts = [B((X1 - X0, 2 * YO, 33.0), (TX, 0, 0), 36, drop='-z'),
                 extrude(gable, X0, 0.6, 36, 'X', drop=lambda a, b: a[1] == b[1] == 33.0 or abs(a[0]) == abs(b[0]) == 8.8),
                 extrude(roof, 0.3, X1, 33, 'X', drop=lambda a, b: a[1] == b[1] == 33.0, cap0=None),
                 quads([F.card(circle(3.9, 8, (0, 27.0), math.pi / 8), 0.1, 38),
                        F.card(opening(2.6, 0.0, 9.6, 14.0, 2), 0.1, 0)])]
        for s in (-1, 1):
            parts += [B((X1 - X0, YO - YI, 15.0), (TX, s * TY, 33.0), 36, drop='-z'),
                      lathe([(Rb, 48.0), (Rb, 60.0), (4.3, 60.0), (0, 100.0)], 36, seg=8, at=(TX, s * TY, 0),
                            phase=math.pi / 8)]
            fw, fo = stpat_tower_faces(s)[:2]
            parts.append(quads(lancets(fw, (-1.25, 1.25), 0.85, 35.0, 43.6, 45.2, n=1) +
                               lancets(fo, (-1.25, 1.25), 0.85, 35.0, 43.6, 45.2, n=1)))
            for foot, out, along in (((X0, s * (YO - 0.8), 0), (-1, 0, 0), (0, 1, 0)),
                                     ((X0, s * (YI + 0.8), 0), (-1, 0, 0), (0, 1, 0)),
                                     ((X0 + 0.8, s * YO, 0), (0, s, 0), (1, 0, 0)),
                                     ((X1 - 0.8, s * YO, 0), (0, s, 0), (1, 0, 0))):
                parts.append(buttress(foot, out, along, 1.6, [(28.0, 1.5), (46.0, 0.8)]))
            for x in (X0 + 0.55, X1 - 0.55):
                for y in (s * (YI + 0.55), s * (YO - 0.55)):
                    parts.append(lathe([(0.75, 48.0), (0, 55.5)], 36, seg=4, at=(x, y, 0), phase=math.pi / 4, cap0=36))
        return kit('stpat_front_lo', parts)

    parts = [B((X1 - X0, 2 * YO, 33.0), (TX, 0, 0), 36, drop='-z'),  # the lower stages, towers and front wall
             B((0.4, 2 * YO - 0.2, 0.7), (X0 - 0.1, 0, 32.6), 36)]  # the belt course across the front
    F = Face((X0, 0, 0), (0, -1, 0), (0, 0, 1))  # the front wall's face, u = -y
    q = []
    for s in (-1, 1):
        parts.append(B((X1 - X0 + 0.55, 0.4, 0.7), ((X0 - 0.3 + X1 + 0.25) / 2, s * (YO + 0.1), 32.6), 36))
        parts.append(B((X1 - X0, YO - YI, 15.0), (TX, s * TY, 33.0), 36, drop='-z'))  # the shaft's upper stage
        sq = lambda d, z: [(X0 - d, s * (YI - d), z), (X1 + d, s * (YI - d), z), (X1 + d, s * (YO + d), z),  # noqa: E731
                           (X0 - d, s * (YO + d), z)]
        parts.append(loft([sq(0.15, 48.0), sq(0.15, 49.3), sq(-0.45, 49.3), sq(-0.45, 48.0)], 36,
                          side=lambda b, i: None if b == 3 else 36, closed=True))  # the parapet
        for x in (X0 + 0.45, X1 - 0.45):  # the corner pinnacles, on the buttresses' tops
            for y in (s * (YI + 0.45), s * (YO - 0.45)):
                parts += pinnacle(x, y, 46.6, 1.4, 6.0, 3.0, bottom=True)
        for foot, out, along in (((X0, s * (YO - 0.8), 0), (-1, 0, 0), (0, 1, 0)),
                                 ((X0, s * (YI + 0.8), 0), (-1, 0, 0), (0, 1, 0)),
                                 ((X0 + 0.8, s * YO, 0), (0, s, 0), (1, 0, 0)),
                                 ((X1 - 0.8, s * YO, 0), (0, s, 0), (1, 0, 0))):
            parts.append(buttress(foot, out, along, 1.6, [(14.0, 1.5), (28.0, 1.15), (40.0, 0.8), (46.0, 0.5)]))
        faces = stpat_tower_faces(s)
        for f in faces:  # the upper stage: a pair of tall openings under a hood on every face
            q += lancets(f, (-1.25, 1.25), 0.85, 35.0, 43.6, 45.2)
            parts += [hood(f, 2.35, 2.75, 34.6, 43.2, 46.2, 46.8, 0.3), f.box(-2.75, 2.75, 34.2, 34.6, 0, 0.35, 36)]
        fw, fo = faces[:2]
        q += lancets(fw, (0.0,), 1.6, 0.0, 5.8, 8.2) + lancets(fw, (0.0,), 1.3, 14.0, 23.6, 26.0)
        parts += [hood(fw, 1.6, 2.15, 0.0, 5.8, 8.2, 8.9, 0.4), fw.slab([(-2.5, 8.5), (2.5, 8.5), (0, 11.0)], 0, 0.3, 36),
                  hood(fw, 1.3, 1.65, 14.0, 23.6, 26.0, 26.6, 0.25), fw.box(-1.7, 1.7, 13.6, 14.0, 0, 0.3, 36)]
        q += lancets(fo, (0.0,), 1.0, 3.5, 8.0, 9.4) + lancets(fo, (0.0,), 1.3, 14.0, 23.6, 26.0)
        parts += [hood(fo, 1.0, 1.35, 3.5, 8.0, 9.4, 10.0, 0.25), fo.box(-1.4, 1.4, 3.1, 3.5, 0, 0.3, 36),
                  hood(fo, 1.3, 1.65, 14.0, 23.6, 26.0, 26.6, 0.25), fo.box(-1.7, 1.7, 13.6, 14.0, 0, 0.3, 36)]
        # the belfry and spire, banded, crockets up the spire's edges, pinnacles round its foot
        at = (TX, s * TY, 0)
        parts.append(lathe([(Rb, 48.0), (Rb, 59.3), (Rb + 0.3, 59.55), (Rb + 0.3, 60.0), (4.3, 60.0), (0.12, 99.0),
                            (0, 100.0)], 36, seg=8, at=at, phase=math.pi / 8))
        rz = lambda z: 4.3 - (4.3 - 0.12) * (z - 60.0) / 39.0  # noqa: E731  the spire's corner radius at z
        for zb in (72.0, 86.0):
            parts.append(lathe([(rz(zb) - 0.03, zb), (rz(zb) + 0.2, zb + 0.15), (rz(zb + 0.7) + 0.2, zb + 0.55),
                                (rz(zb + 0.7) - 0.03, zb + 0.7)], 36, seg=8, at=at, phase=math.pi / 8))
        edges = []
        for kk in range(8):
            ph = math.pi / 8 + kk * math.pi / 4
            e = Vector((math.cos(ph), math.sin(ph), 0))
            for zc in (63.0, 67.0, 76.0, 80.0, 90.0, 94.0):
                a = Vector(at) + e * rz(zc) + Z * zc
                b = Vector(at) + e * rz(zc + 1.1) + Z * (zc + 1.1)
                edges.append((a, b, e))
        parts.append(crockets(edges, size=0.5))
        for kk in range(8):  # the belfry's faces: an opening under a gablet
            th = kk * math.pi / 4
            nrm = Vector((math.cos(th), math.sin(th), 0))
            bf = Face(Vector(at) + nrm * 4.75, (-math.sin(th), math.cos(th), 0), (0, 0, 1))
            q += lancets(bf, (0.0,), 0.8, 49.5, 56.0, 57.6)
            parts += [hood(bf, 0.8, 1.1, 49.5, 56.0, 57.6, 58.2, 0.2),
                      bf.slab([(-1.55, 57.6), (1.55, 57.6), (0, 61.0)], 0, 0.35, 36)]
            if kk % 2:
                c = Vector(at) + Vector((math.cos(th), math.sin(th), 0)) * 4.55
                parts += pinnacle(c.x, c.y, 60.0, 0.9, 4.2, 2.8)
    # the central portal: a gabled porch, two more orders stepping in, the dark doors with a trumeau and lintel
    porch = [(-5.6, 0.0), (-3.4, 0.0)] + list(reversed(pointed(3.4, 9.6, 15.0, 6))) + [(3.4, 0.0), (5.6, 0.0), (5.6, 16.0),
                                                                                     (0.0, 20.5), (-5.6, 16.0)]
    parts.append(extrude(porch, X0 - 1.6, X0, 36, 'X', drop=lambda a, b: a[1] == b[1] == 0.0, cap1=None))
    for w_in, w_out, x0 in ((2.9, 3.45, X0 - 1.1), (2.4, 2.95, X0 - 0.6)):
        ring = band(w_in, w_out, 0.0, 9.6, 9.6 + (w_in + 2.0), 9.6 + (w_out + 2.0), 6)
        k = len(pointed(w_out, 9.6, 9.6 + w_out + 2.0, 6)) + 1
        parts.append(extrude(ring, x0, X0, 36, 'X', cap1=None, drop=lambda a, b: a[1] == b[1] == 0.0))
    q.append(F.card(opening(2.4, 0.0, 9.6, 14.0, 6), 0.05, 0))
    parts += [strip(F.at(-2.4, 9.3, 0.05), F.at(2.4, 9.3, 0.05), F.N, 0.4, 0.25, 36),
              strip(F.at(0, 0.0, 0.05), F.at(0, 9.1, 0.05), F.N, 0.5, 0.3, 36)]
    for y in (-5.6, 5.6):
        parts += pinnacle(X0 - 1.0, y, 0.0, 1.0, 17.0, 3.4)
    parts.append(lathe([(0.4, 20.0), (0.4, 21.0), (0, 23.0)], 36, seg=4, at=(X0 - 0.8, 0, 0), phase=math.pi / 4))
    edges = []
    for sgn in (-1, 1):
        for t in (0.2, 0.42, 0.64):
            a = Vector((X0 - 0.8, sgn * 5.6 * (1 - t), 16.0 + 4.5 * t))
            b = Vector((X0 - 0.8, sgn * 5.6 * (1 - t - 0.12), 16.0 + 4.5 * (t + 0.12)))
            edges.append((a, b, (0, sgn * 4.5, 5.6)))
    parts.append(crockets(edges, size=0.45))
    # the rose window under its pointed hood
    q.append(F.card(circle(3.6, 16, (0, 27.0)), 0.05, 38))
    parts += [ring_frame(F, (0, 27.0), 3.55, 4.3, 0.0, 0.45, 16), ring_frame(F, (0, 27.0), 1.85, 2.12, 0.05, 0.3, 12),
              ring_frame(F, (0, 27.0), 0.0001 + 0.35, 0.6, 0.05, 0.3, 8),
              hood(F, 4.6, 5.1, 20.5, 26.0, 34.0, 34.6, 0.35), F.box(-5.4, 5.4, 20.1, 20.5, 0, 0.4, 36)]
    for kk in range(12):
        a = 2 * math.pi * kk / 12
        parts.append(strip(F.at(0.5 * math.cos(a), 27.0 + 0.5 * math.sin(a), 0.05),
                           F.at(3.6 * math.cos(a), 27.0 + 3.6 * math.sin(a), 0.05), F.N, 0.2, 0.2, 36))
    q.append(F.card(circle(0.38, 8, (0, 27.0)), 0.06, 36))
    # the gable, its coping, crockets and finial, a small round window; the roof behind it
    coping = [(-8.8, 33.8), (-8.0, 33.8), (0.0, 44.8), (8.0, 33.8), (8.8, 33.8), (8.8, 34.25), (8.0, 34.25),
              (0.0, 45.35), (-8.0, 34.25), (-8.8, 34.25)]
    parts += [extrude(gable, X0, 0.6, 36, 'X', drop=lambda a, b: a[1] == b[1] == 33.0 or abs(a[0]) == abs(b[0]) == 8.8
                      or (a[1] > 33.5 and b[1] > 33.5)),
              extrude(coping, X0 - 0.2, 0.8, 36, 'X', drop=lambda a, b: abs(a[0]) == abs(b[0]) == 8.8),
              extrude(roof, 0.3, X1, 33, 'X', drop=lambda a, b: a[1] == b[1] == 33.0, cap0=None),  # its east end
              lathe([(0.45, 45.1), (0.45, 46.3), (0, 48.3)], 36, seg=4, at=(0.1, 0, 0), phase=math.pi / 4),
              ring_frame(F, (0, 38.6), 1.3, 1.7, 0.0, 0.25, 12)]
    q.append(F.card(circle(1.32, 12, (0, 38.6)), 0.04, 38))
    edges = []
    for sgn in (-1, 1):
        for t in (0.15, 0.33, 0.51, 0.69):
            a = Vector((0.1, sgn * 8.0 * (1 - t), 34.25 + 11.1 * t))
            b = Vector((0.1, sgn * 8.0 * (1 - t - 0.08), 34.25 + 11.1 * (t + 0.08)))
            edges.append((a, b, (0, sgn * 11.1, 8.0)))
    parts.append(crockets(edges, size=0.5, th=0.3))
    parts.append(quads(q))
    return kit('stpat_front_hi', parts)


def stpat_roof(hi):
    """The slate roofs on St Patrick's clerestory cross (its walls 22..33 m: the nave x 10.5..94.7, y -8..8, the
    transept x 50.4..66.4, y -23..23), the origin that of stpat_front: steep gabled roofs from eaves at z 33 on the
    walls to ridges at 44, the nave's ridge along x from 10.5, its east end hipped, the transept's ridge along y at
    x = 58.4 between stone gables at its ends (y = +-23, 0.6 m thick, a round window and a finial each); a slender
    copper fleche at the crossing to z 60, an octagonal lantern with dark openings under its spirelet; stone
    pinnacles 0.8 m square and 4 m tall along the eaves every 6 m.  The nave roof's west end (x = 10.5) abuts the
    front's roof between the towers."""
    E, R = 33.0, 44.0
    nave_v = [(10.5, -8, E), (10.5, 8, E), (10.5, 0, R), (94.7, -8, E), (94.7, 8, E), (86.7, 0, R)]
    nave_f = [(0, 3, 5, 2), (1, 2, 5, 4), (3, 4, 5), (0, 2, 1), (0, 1, 4, 3)]
    tr_v = [(50.4, -23, E), (66.4, -23, E), (58.4, -23, R), (50.4, 23, E), (66.4, 23, E), (58.4, 23, R)]
    tr_f = [(0, 2, 5, 3), (1, 4, 5, 2), (0, 1, 2), (3, 5, 4), (0, 3, 4, 1)]
    gable = [(50.1, 32.4), (66.7, 32.4), (66.7, 33.5), (58.4, 44.9), (50.1, 33.5)]
    parts = [solid(nave_v, nave_f, [33, 33, 33, 33, None]), solid(tr_v, tr_f, [33, 33, None, None, None])]
    for s in (-1, 1):
        parts.append(extrude(gable, s * 22.7, s * 23.3, 36, 'Y'))
    if not hi:
        parts.append(lathe([(1.7, 42.5), (1.7, 48.0), (0, 60.0)], 21, seg=6, at=(58.4, 0, 0)))
        return kit('stpat_roof_lo', parts)
    for a, b in (((10.5, 0, R), (86.7, 0, R)), ((58.4, -23.0, R), (58.4, 23.0, R)), ((86.7, 0, R), (94.75, -8.05, E)),
                 ((86.7, 0, R), (94.75, 8.05, E))):  # ridge and hip rolls
        parts.append(rod([a, b], 0.3, 33, caps=(33, 33)))
    for s in (-1, 1):  # the transept gables' finials, round windows and corner pinnacles
        gf = Face((58.4, s * 23.3, 0), (s, 0, 0), (0, 0, 1))
        parts += [lathe([(0.4, 44.6), (0.4, 45.8), (0, 47.6)], 36, seg=4, at=(58.4, s * 23.0, 0), phase=math.pi / 4),
                  ring_frame(gf, (0, 37.6), 1.6, 2.0, 0.0, 0.2, 12), quads([gf.card(circle(1.62, 12, (0, 37.6)), 0.03, 38)])]
        for x in (50.5, 66.3):
            parts += pinnacle(x, s * 23.0, 32.4, 1.0, 3.2, 2.0)
    # the fleche: an octagonal copper lantern with dark openings, a cornice, the spirelet and a ball
    fl = (58.4, 0.0, 0)
    parts += [lathe([(1.7, 42.5), (1.7, 48.0), (1.95, 48.15), (1.95, 48.45), (1.5, 48.6), (0.07, 59.4), (0, 59.66)],
                    21, seg=8, at=fl, phase=math.pi / 8),
              ball((58.4, 0.0, 59.83), 0.17, seg=6, tone=21)]
    q = []
    for kk in range(8):
        th = kk * math.pi / 4
        ff = Face(Vector(fl) + Vector((math.cos(th), math.sin(th), 0)) * 1.7 * math.cos(math.pi / 8),
                  (-math.sin(th), math.cos(th), 0), (0, 0, 1))
        q += [ff.card(opening(0.32, 44.6, 46.8, 47.4, 3), 0.03, 0)]
        parts.append(ff.slab([(-0.6, 47.6), (0.6, 47.6), (0, 48.9)], 0, 0.15, 21))
    parts.append(quads(q))
    # the pinnacles along the eaves
    for s in (-1, 1):
        for x in (13.5, 19.5, 25.5, 31.5, 37.5, 43.5, 49.5, 69.4, 75.4, 81.4, 87.4, 93.4):
            parts += pinnacle(x, s * 8.25, 32.4, 0.8, 3.2, 1.4, bottom=True)
        for x in (50.15, 66.65):
            for y in (11.0, 17.0):
                parts += pinnacle(x, s * y, 32.4, 0.8, 3.2, 1.4, bottom=True)
    return kit('stpat_roof_hi', parts)


PIECES = {
    'radiocity_marquee': (radiocity_marquee, (3500, 200)),
    'radiocity_sign': (radiocity_sign, (4500, 120)),
    'gct_facade': (gct_facade, (6000, 600)),
    'wsq_arch': (wsq_arch, (2500, 200)),
    'stpat_front': (stpat_front, (5000, 500)),
    'stpat_roof': (stpat_roof, (2500, 250)),
}
