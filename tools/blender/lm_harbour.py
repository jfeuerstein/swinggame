"""The Oculus and the statue in the harbour, for landmark_kit.py (see its notes for the frame and the tones).

  oculus    the transit hall at the World Trade Center site, its origin at the hall's centre on the ground, its long
            axis along x: a low oval hall 106 m long (x -53..53) and 36 m wide at the ground (y -18..18), its walls
            white ribs with glass between rising from the oval's edge to a glazed spine (two white arches flanking a
            4 m skylight) that arches from 12 m over the ends to 29 m mid-length; from the arches two rows of white
            blades sweep up and outward as a pair of raised wings, their tips 20.5 m over the arches: 49.5 m up and
            31 m out mid-length, 36 m up and 27 m out at the last blades, which fan out a little along the axis;
            white goblet-shaped end portals rising under the last blades, a glazed entrance in each.
  liberty   the copper statue and her pedestal, origin at the centre of the top of the star fort she stands on
            (z = 0 there, the fort itself is the game's own data): a stepped granite foundation 28 m square to 24 m
            (z 0..12), the pedestal 19 m square at its foot narrowing to 15-16 m (z 12..39) with a loggia of four
            columns before a dark recess on each face (z 27.5..32.8) and a balcony cornice (z 37..39); the statue,
            facing -Y, from her copper base at z 39 to the top of the gold flame at z 85: a robed figure, weight on
            the left leg and the right heel raised behind, the right arm raised high with the torch, the head (chin
            z 68.8, diadem 73.5) under seven rays 3.4 m long fanning out to z 76, the left arm bent holding the tablet
            (7.2 x 4.1 x 0.6 m) against her left side.  The game turns her to her real heading.
"""
import math

from mathutils import Matrix, Vector

from kitgeo import B, S2, Pt, card, kit, lathe, loft, tube, xform

SQ = dict(seg=4, phase=math.pi / 4, sx=S2, sy=S2)  # a lathe drawn as a square, r its half-width
X1 = Vector((1, 0, 0))


def blade(path, w, h, tone, tip=None, cap0=None):
    """A blade along a polyline: a rectangular section w (across, kept level) by h (in the plane of the bend),
    each tapering as lists; tip closes it to a point."""
    P = [Vector(p) for p in path]
    W = w if isinstance(w, (list, tuple)) else [w] * len(P)
    H = h if isinstance(h, (list, tuple)) else [h] * len(P)
    rings = []
    for k, p in enumerate(P):
        d = (P[min(k + 1, len(P) - 1)] - P[max(k - 1, 0)]).normalized()
        a = (X1 - d * X1.dot(d)).normalized()
        b = d.cross(a)
        if b.z > 0:
            b = -b
        rings.append([p - a * W[k] / 2 - b * H[k] / 2, p + a * W[k] / 2 - b * H[k] / 2,
                      p + a * W[k] / 2 + b * H[k] / 2, p - a * W[k] / 2 + b * H[k] / 2])
    if tip is not None:
        rings.append(Pt(tip))
    return loft(rings, tone, cap0=cap0, cap1=tone)


def spike(base, d, length, r, tone, n=4, up=(0, 0, 1)):
    """A pointed spike (a ray, a thorn) from a ring of radius r at `base` out along d to its point; its base open."""
    d = Vector(d).normalized()
    a = Vector(up).cross(d)
    a = a.normalized() if a.length > 1e-6 else Vector((1, 0, 0))
    b = d.cross(a)
    base = Vector(base)
    ring = [base + (a * math.cos(2 * math.pi * i / n + math.pi / 4) + b * math.sin(2 * math.pi * i / n + math.pi / 4)) * r
            for i in range(n)]
    return loft([ring, Pt(base + d * length)], tone, cap0=None)


# ---- the Oculus

OC_A = 3.8  # the wall's top, where it meets the spine's arch (|y|)


def oc_half(x):
    """The hall's half-width at the ground: an oval 112 m long cut square by the end portals at x = +-53."""
    return 18.0 * math.sqrt(max(0.0, 1 - (x / 56.0) ** 2))


def oc_spine(x):
    """The spine's height: an elliptic arch, 29 m mid-length, 12 m at the end portals."""
    return 29.0 * math.sqrt(max(0.0, 1 - (x / 58.2) ** 2))


def oc_wall(x, s, sd):
    """A point on the wall at x, s from 0 at the ground to 1 at the spine, on the side sd (+1 north, -1 south):
    upright at its foot, leaning in toward the spine."""
    Y, zs = oc_half(x), oc_spine(x)
    return Vector((x, sd * (OC_A + (Y - OC_A) * (1 - s ** 1.3)), (zs - 0.4) * s))


def oc_normal(x, s, sd):
    Y, zs = oc_half(x), oc_spine(x)
    return Vector((0, sd * (zs - 0.4), (Y - OC_A) * 1.3 * s ** 0.3)).normalized()


def oc_tip(x):
    """A wing blade's tip: 20.5 m above the spine and 31 m out mid-length (so 49.5 m up), as far up over the spine
    but a little less far out toward the ends, the end blades fanning out along x."""
    u = x / 50.0
    return Vector((x + 3.0 * u ** 3, 31.0 - 4.0 * u * u, oc_spine(x) + 20.5))


def oculus(hi):
    """The Oculus: an oval hall of white ribs and glass under a glazed spine, and two wings of white blades."""
    if hi:
        S = [0, 0.2, 0.4, 0.6, 0.8, 1.0]
        top = [(-3.5, 0.5), (-2.7, 0.85), (-2.0, 0.45), (0, 0.75), (2.0, 0.45), (2.7, 0.85), (3.5, 0.5)]
        xs = [-52.6, -50.5, -47, -42, -35, -26, -14, 0, 14, 26, 35, 42, 47, 50.5, 52.6]
        n, rib_w, rib_d, raf_w, raf_h, ts = 26, 1.4, 0.8, 1.8, 2.2, [0, 0.3, 0.6, 0.88]
        flank = [(0, 0), (0.2, 4.0), (1.1, 8.0), (3.0, 11.5)]
    else:
        S = [0, 0.5, 1.0]
        top = [(-3.4, 0.6), (-2.0, 0.6), (2.0, 0.6), (3.4, 0.6)]
        xs = [-52.6, -46, -32, 0, 32, 46, 52.6]
        n, rib_w, rib_d, raf_w, raf_h, ts = 11, 2.8, 1.0, 3.4, 2.6, [0, 0.55]
        flank = [(0, 0), (1.5, 9.0)]
    nw = len(S) - 1
    kinds = ['wall'] * nw + ['top'] * (len(top) + 1) + ['wall'] * nw + ['floor']
    pts_top = [p for p in top]

    def ring(x):
        zs = oc_spine(x)
        return ([oc_wall(x, s, -1) for s in S] + [Vector((x, y, zs + dz)) for y, dz in pts_top] +
                [oc_wall(x, s, 1) for s in reversed(S)])

    def tone(b, i):
        k = kinds[i]
        if k == 'floor':
            return None
        if k == 'wall':  # glass between the ribs, the end portals white
            return 3 if b in (0, len(xs) - 2) else 12
        j = i - nw  # the spine: the skylight glass between the two white arches
        ya = ([-OC_A] + [p[0] for p in pts_top] + [OC_A])
        return 12 if abs(ya[j]) <= 2.05 and abs(ya[j + 1]) <= 2.05 else 3

    parts = [loft([ring(x) for x in xs], 3, side=tone, cap0=3, cap1=3)]
    for sd in (-1, 1):  # the end portals: white goblets flaring from the entrance up under the lowest blades
        rings = []
        for x, a, b, zr, zu in ((47.5, 9.0, 13.0, 20.0, 17.0), (53.0, 6.4, 11.5, 17.0, 11.5)):
            half = [(a + dy, z) for dy, z in flank] + [(b, zr), (2.0, zu)]
            rings.append([Vector((sd * x, -y, z)) for y, z in half] + [Vector((sd * x, y, z)) for y, z in half[::-1]])
        last = len(rings[0]) - 1
        parts.append(loft(rings, 3, side=lambda bb, i: None if i == last else 3))
        if hi:  # the glazed entrance
            parts.append(card((sd * 53.006, 0, 2.4), 7.5, 4.8, '+x' if sd > 0 else '-x', 12))
    frames = [-49.5 + 99.0 * k / (n - 1) for k in range(n)]
    for xk in frames:
        for sd in (-1, 1):
            rings = []  # the wall rib, standing out of the glass from the ground to the spine
            for s in S:
                nv = oc_normal(xk, s, sd)
                a, b = oc_wall(xk - rib_w / 2, s, sd), oc_wall(xk + rib_w / 2, s, sd)
                rings.append([a - nv * 0.45, b - nv * 0.45, b + nv * rib_d, a + nv * rib_d])
            parts.append(loft(rings, 3, side=lambda bb, i: None if i == 0 else 3, cap0=None, cap1=3))
            zs = oc_spine(xk)  # the wing blade, springing from the arch
            R = Vector((xk, sd * 2.6, zs - 0.6))
            T = oc_tip(xk)
            T.y *= sd
            C = (R + T) / 2 - Vector((0, 0, 0.8))
            path = [R * (1 - t) ** 2 + C * 2 * t * (1 - t) + T * t * t for t in ts]
            parts.append(blade(path, [raf_w * (1 - 0.3 * t) for t in ts], [raf_h * (1 - 0.5 * t) for t in ts], 3,
                               tip=T, cap0=3 if hi else None))
    return kit('oculus_hi' if hi else 'oculus_lo', parts)


# ---- the statue in the harbour

# the robe's sections, (z, x min, x max, y min, y max, fold depth), from her copper base to the root of her neck
ROBE = [(40.6, -5.3, 5.6, -4.7, 4.9, 0.30), (42.5, -5.0, 5.5, -4.6, 4.7, 0.34), (45.5, -4.5, 5.5, -4.4, 4.4, 0.34),
        (49.0, -4.1, 5.8, -4.3, 4.1, 0.32), (52.5, -4.3, 5.7, -4.1, 3.9, 0.30), (56.0, -4.4, 5.4, -3.9, 3.7, 0.26),
        (58.5, -4.7, 3.9, -3.6, 3.5, 0.20), (61.5, -4.6, 3.5, -3.4, 3.2, 0.15), (64.0, -4.3, 3.3, -3.1, 2.9, 0.10),
        (65.8, -3.9, 2.9, -2.8, 2.6, 0.06), (67.2, -3.0, 2.5, -2.3, 2.2, 0.0), (68.2, -1.7, 2.1, -1.6, 1.7, 0.0)]


def robe_at(z):
    for k in range(len(ROBE) - 1):
        a, b = ROBE[k], ROBE[k + 1]
        if a[0] <= z <= b[0]:
            f = (z - a[0]) / (b[0] - a[0])
            return [a[i] + (b[i] - a[i]) * f for i in range(6)]
    return list(ROBE[0] if z < ROBE[0][0] else ROBE[-1])


def robe_pt(th, z, folds=True, out=0.0):
    """A point on the robe at angle th (from +x, -90 degrees her front) and height z, `out` metres proud of it."""
    _, x0, x1, y0, y1, amp = robe_at(z)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    c, s = math.cos(th), math.sin(th)
    rx = (x1 - cx) if c >= 0 else (cx - x0)
    ry = (y1 - cy) if s >= 0 else (cy - y0)
    f = out
    if folds:  # long vertical folds, and the right knee pressing the robe forward
        f += amp * (0.6 * math.sin(5 * th + 0.4) + 0.4 * math.sin(9 * th + 2.1))
        dth = math.atan2(math.sin(th + math.radians(105)), math.cos(th + math.radians(105)))
        f += 0.6 * math.exp(-((z - 50.5) / 3.5) ** 2 - (dth / 0.5) ** 2)
    k = 1 + f / max(math.hypot(rx * c, ry * s), 0.3)
    return Vector((cx + rx * c * k, cy + ry * s * k, z))


def mantle(top0, top1, bot0, bot1, nu=7, nv=4, t=0.4, roll=0.45):
    """The mantle wrapped across the robe: a layer t proud of it between a diagonal upper edge from top0 to top1
    and a hem from bot0 to bot1 (each (angle in degrees, z)), its upper edge rolled over (a fold of radius roll)."""
    rings, edge = [], []
    for i in range(nu):
        u = i / (nu - 1)
        (a0, z0), (a1, z1) = [(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u) for p, q in ((top0, top1), (bot0, bot1))]
        vs = [j / (nv - 1) for j in range(nv)]
        at = lambda v, o: robe_pt(math.radians(a0 + (a1 - a0) * v), z0 + (z1 - z0) * v, out=o)  # noqa: E731
        rings.append([at(v, t) for v in vs] + [at(v, -0.3) for v in reversed(vs)])
        edge.append(at(0, t * 0.6))
    parts = [loft(rings, 21)]
    if roll:
        parts.append(tube(edge, roll, 21, sides=6, caps=(21, 21)))
    return parts


def tablet(c, size, tone):
    """The tablet: a keystone slab (width, length, thickness) centred on c, its face toward -y turned 40 degrees
    toward +x, its top leaning out 10 degrees and forward 20."""
    w, L, t = size
    M = (Matrix.Translation(c) @ Matrix.Rotation(math.radians(40), 4, 'Z') @ Matrix.Rotation(math.radians(20), 4, 'X')
         @ Matrix.Rotation(math.radians(10), 4, 'Y'))
    out = [(-w / 2 * 0.94, -L / 2), (w / 2 * 0.94, -L / 2), (w / 2 * 1.06, L / 2), (-w / 2 * 1.06, L / 2)]
    rings = [[M @ Vector((u, y, v)) for u, v in out] for y in (-t / 2, t / 2)]
    return loft(rings, tone)


def liberty(hi):
    """The statue in the harbour on her pedestal and foundation."""
    if not hi:
        parts = [lathe([(14.0, 0), (14.0, 4.4), (13.0, 4.4), (13.0, 8.4), (12.0, 8.4), (12.0, 12.0)], 36, cap1=36, **SQ),
                 lathe([(9.5, 12.0), (8.7, 27.5), (7.9, 27.5), (7.9, 32.8), (8.2, 32.8), (7.6, 37.0), (8.4, 37.2),
                        (8.2, 39.0)], 36, cap1=36, **SQ)]
        for k in range(4):  # the loggias, dark
            R = Matrix.Rotation(math.radians(90 * k), 4, 'Z')
            parts.append(xform(card((0, -7.906, 30.15), 10.0, 5.0, '-y', 0), R))
        parts.append(B((12.0, 11.8, 1.6), (0, 0.3, 39.0), 21, drop='-z'))
        zs = [40.6, 47.0, 54.0, 60.0, 65.5, 67.6]
        rings = [[robe_pt(-math.pi / 2 + 2 * math.pi * i / 10, z, folds=False) for i in range(10)] for z in zs]
        parts.append(loft(rings, 21, cap0=None, cap1=21))
        parts.append(lathe([(0, 68.9), (1.45, 69.6), (1.7, 71.2), (2.0, 72.0), (2.0, 73.3), (0, 73.7)], 21, seg=6,
                           at=(0.3, -0.4, 0), sx=1.05, sy=1.1))
        H = Vector((0.3, -0.4, 72.1))
        up = Vector((0, math.sin(math.radians(30)), math.cos(math.radians(30))))
        for ph in (-96, -64, -32, 0, 32, 64, 96):
            d = up * math.cos(math.radians(ph)) + X1 * math.sin(math.radians(ph))
            parts.append(spike(H + d * 1.1, d, 3.4, 0.42, 21, n=3, up=(0, -1, 0)))
        parts.append(tube([(-3.8, -0.2, 65.2), (-4.15, -0.9, 73.4), (-4.6, -1.5, 78.5)], [1.7, 1.0, 0.8], 21, sides=4,
                          caps=(21, None)))
        parts.append(lathe([(0, 76.4), (0.7, 76.6), (0.7, 80.4), (1.65, 81.5), (1.65, 83.2)], 21, seg=5,
                           at=(-4.72, -1.6, 0), cap1=21))
        parts.append(lathe([(1.1, 83.2), (0, 85.05)], 35, seg=5, at=(-4.72, -1.6, 0), cap0=35))
        parts.append(tube([(2.9, -0.2, 66.0), (4.2, -0.5, 57.4), (8.5, -0.1, 59.9)], [1.1, 0.9, 0.75], 21, sides=4,
                          caps=(21, 21)))
        parts.append(tablet((6.8, -1.3, 60.4), (4.14, 7.19, 0.61), 21))
        return kit('liberty_lo', parts)

    # the foundation and pedestal (granite), the loggia recesses dark
    parts = [lathe([(14.0, 0), (13.7, 4.4), (13.0, 4.4), (12.75, 8.4), (12.3, 8.4), (12.0, 12.0)], 36, cap1=36, **SQ),
             lathe([(9.5, 12.0), (9.5, 13.3), (9.15, 13.9), (9.05, 14.5), (8.7, 26.6), (8.95, 26.9), (8.95, 27.5),
                    (7.0, 27.5)], 36, cap0=36, cap1=36, **SQ),
             B((14.0, 14.0, 5.3), (0, 0, 27.5), 0, drop='-z +z'),
             lathe([(8.2, 32.8), (8.2, 34.4), (7.7, 34.6), (7.6, 37.0), (8.25, 37.2), (8.4, 37.8), (8.25, 38.2),
                    (8.2, 39.0), (6.2, 39.0)], 36, cap0=36, cap1=36, **SQ)]
    parts += [B((2.9, 2.9, 5.3), (sx * 6.45, sy * 6.45, 27.5), 36, drop='-z +z') for sx in (-1, 1) for sy in (-1, 1)]
    for k in range(4):
        for u in (-4.25, -1.42, 1.42, 4.25):
            p = Matrix.Rotation(math.radians(90 * k), 3, 'Z') @ Vector((u, -7.48, 0))
            parts.append(lathe([(0.4, 27.5), (0.4, 32.8)], 36, seg=6, at=(p.x, p.y, 0)))
    parts.append(B((12.0, 11.8, 1.6), (0, 0.3, 39.0), 21, drop='-z'))  # her copper base

    # the robe, the mantle's rolled folds across it front and back, the feet
    N = 32
    rings = [[robe_pt(-math.pi / 2 + 2 * math.pi * i / N, r[0]) for i in range(N)] for r in ROBE]
    parts.append(loft(rings, 21, cap0=None, cap1=21))
    parts += mantle((-25, 65.2), (-150, 53.0), (-12, 50.5), (-158, 43.0))  # front: left shoulder to right hip
    parts += mantle((45, 65.5), (150, 55.0), (22, 48.5), (162, 53.0))  # back
    parts.append(loft([[(-1.95, 3.2, 40.6), (-0.25, 3.2, 40.6), (-0.25, 3.2, 42.2), (-1.95, 3.2, 42.2)],
                       [(-1.8, 6.4, 42.3), (-0.4, 6.4, 42.3), (-0.4, 6.4, 44.0), (-1.8, 6.4, 44.0)]], 21, cap0=None))
    parts.append(loft([[(0.4, -3.8, 40.6), (2.2, -3.8, 40.6), (2.2, -3.8, 41.9), (0.4, -3.8, 41.9)],
                       [(0.65, -5.4, 40.6), (1.95, -5.4, 40.6), (1.95, -5.4, 41.2), (0.65, -5.4, 41.2)]], 21,
                      cap0=None))

    # the neck, head, hair and diadem, and the seven rays fanning out of it
    parts += [lathe([(1.0, 67.3), (0.95, 68.5), (0.9, 69.4)], 21, seg=10, at=(0.3, -0.2, 0)),
              lathe([(0, 68.75), (1.2, 68.9), (1.6, 69.5), (1.75, 70.4), (1.75, 71.3), (1.45, 72.0), (0, 72.35)], 21,
                    seg=12, at=(0.3, -0.4, 0), sx=1.05, sy=1.15),
              lathe([(0, 67.6), (1.3, 68.0), (1.6, 69.2), (1.4, 70.8), (0, 71.4)], 21, seg=8, at=(0.3, 0.6, 0),
                    sx=1.25, sy=0.9),  # the hair gathered behind, falling to the shoulders
              lathe([(1.55, 71.6), (1.75, 71.8), (2.05, 73.0), (1.85, 73.25), (0, 73.45)], 21, seg=12,
                    at=(0.3, -0.4, 0), sy=1.06)]
    H = Vector((0.3, -0.4, 72.1))
    up = Vector((0, math.sin(math.radians(30)), math.cos(math.radians(30))))
    for ph in (-96, -64, -32, 0, 32, 64, 96):
        d = up * math.cos(math.radians(ph)) + X1 * math.sin(math.radians(ph))
        parts.append(spike(H + d * 1.1, d, 3.4, 0.34, 21, up=(0, -1, 0)))

    # the right arm raised in its loose sleeve, the fist, the torch and its gold flame
    parts.append(tube([(-3.8, -0.2, 65.2), (-3.95, -0.5, 69.2), (-4.15, -0.9, 73.4), (-4.35, -1.2, 75.6),
                       (-4.55, -1.45, 77.6)], [1.6, 1.3, 0.95, 0.8, 0.65], 21, sides=8, caps=(21, None)))
    parts.append(lathe([(0, 63.8), (1.0, 64.3), (1.45, 65.6), (1.4, 67.4), (0.9, 69.0), (0, 69.6)], 21, seg=8,
                       at=(-4.45, -0.4, 0)))  # the loose sleeve bunched at the shoulder
    parts.append(lathe([(0, 77.5), (0.75, 77.7), (0.95, 78.6), (0.85, 79.8), (0, 80.1)], 21, seg=8,
                       at=(-4.65, -1.55, 0), sy=0.9))
    parts.append(lathe([(0, 76.4), (0.4, 76.55), (0.42, 80.6), (0.55, 80.75), (1.35, 81.4), (1.65, 81.5), (1.65, 83.15),
                        (1.5, 83.25), (0, 83.3)], 21, seg=12, at=(-4.72, -1.6, 0)))
    parts.append(lathe([(1.0, 83.2), (1.15, 83.7), (0.95, 84.35), (0.5, 84.85), (0, 85.05)], 35, seg=8,
                       at=(-4.72, -1.6, 0), cap0=35))

    # the left arm bent at the elbow, the hand at the tablet's edge, the tablet against her side
    parts += [tube([(2.9, -0.2, 66.0), (3.7, -0.4, 61.8), (4.2, -0.5, 57.6)], [1.1, 0.95, 0.85], 21, sides=8,
                   caps=(21, None)),
              lathe([(0, 56.7), (0.75, 56.95), (0.95, 57.6), (0.75, 58.25), (0, 58.5)], 21, seg=8, at=(4.2, -0.5, 0)),
              tube([(4.2, -0.5, 57.6), (6.4, -0.25, 58.7), (8.4, -0.05, 59.8)], [0.85, 0.8, 0.7], 21, sides=8,
                   caps=(None, None)),
              lathe([(0, 59.1), (0.75, 59.4), (0.85, 60.2), (0.6, 61.0), (0, 61.2)], 21, seg=8, at=(8.6, -0.25, 0)),
              tablet((6.8, -1.3, 60.4), (4.14, 7.19, 0.61), 21)]
    return kit('liberty_hi', parts)


PIECES = {
    'oculus': (oculus, (5000, 800)),
    'liberty': (liberty, (5000, 700)),
}
