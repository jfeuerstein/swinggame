"""The tops of the landmark towers, for landmark_kit.py (see its notes for the frame and the tones).

Each piece's origin is the centre of the roof it stands on, z = 0 at that roof, unless its notes say otherwise.
"""
import math

from mathutils import Matrix, Vector  # noqa: F401

from kitgeo import B, S2, Z, kit, lathe, loft, prism, quads, rod, solid, strip, xform  # noqa: F401

SQ = dict(seg=4, phase=math.pi / 4, sx=S2, sy=S2)  # a lathe radius as a square's half-width, sides on the axes


def NG(n):
    """A lathe radius as an n-gon's apothem, a flat facing +x."""
    k = 1 / math.cos(math.pi / n)
    return dict(seg=n, phase=math.pi / n, sx=k, sy=k)


OCT = NG(8)


def R4(k):
    return Matrix.Rotation(k * math.pi / 2, 4, 'Z')


def turned(parts, k):
    """Parts built on the -y face, turned to face k (0 -y, 1 +x, 2 +y, 3 -x)."""
    return [xform(o, R4(k)) for o in parts] if k else parts


def round_on(ap, z, n=8):
    """A ring of an n-gon of apothem ap at height z, a flat facing +x (as NG)."""
    k = ap / math.cos(math.pi / n)
    return [(k * math.cos(math.pi / n + 2 * math.pi * i / n), k * math.sin(math.pi / n + 2 * math.pi * i / n), z)
            for i in range(n)]


class Shell:
    """A closed solid written face by face (each polygon counter-clockwise seen from outside), its shared corners
    merged by position; a face of tone None closes it and is then left out."""

    def __init__(self):
        self.v, self.key, self.f, self.t = [], {}, [], []

    def add(self, pts, tone):
        idx = []
        for p in pts:
            k = tuple(round(c, 5) + 0.0 for c in p)
            if k not in self.key:
                self.key[k] = len(self.v)
                self.v.append(Vector(p))
            j = self.key[k]
            if not idx or idx[-1] != j:
                idx.append(j)
        if len(idx) > 1 and idx[0] == idx[-1]:
            idx.pop()
        if len(idx) >= 3:
            self.f.append(tuple(idx))
            self.t.append(tone)

    def build(self):
        return solid(self.v, self.f, self.t)


def dormer(d, zb, x, w, hw, hg, tone, win, win_w, win_h, head='pointed'):
    """A gabled dormer on a roof face that faces -y, the roof's surface at y = -d(z): its front wall w wide stands
    where the roof is at zb + 0.15, rises hw to the eaves and hg more to the ridge, and runs back into the roof; a
    window win_w by win_h on its front, its head 'pointed', 'round' or 'square'."""
    yf = -d(zb + 0.15)
    zr = zb + hw + hg
    yb = -d(zr) + 0.3
    out = [(x - w / 2, zb), (x + w / 2, zb), (x + w / 2, zb + hw), (x, zr), (x - w / 2, zb + hw)]
    body = prism(out, yf, yb, tone, axis='Y', sides={0: None}, cap1=None)
    z0, hx = zb + 0.35, win_w / 2
    if head == 'round':
        pts = arch_pts(x - hx, x + hx, z0 + win_h, 4, z0)
    else:
        pts = [(x - hx, z0), (x + hx, z0), (x + hx, z0 + win_h)]
        pts += [(x, z0 + win_h + hx * 1.1), (x - hx, z0 + win_h)] if head == 'pointed' else [(x - hx, z0 + win_h)]
    return [body, quads([([(u, yf - 0.02, v) for u, v in pts], win, (0, -1, 0))])]


def arch_pts(x0, x1, zs, n=6, z0=None):
    """The outline of a round-headed opening from x0 to x1, springing at zs (sill at z0, else just the arch)."""
    c, r = (x0 + x1) / 2, (x1 - x0) / 2
    arc = [(c + r * math.cos(math.pi * i / n), zs + r * math.sin(math.pi * i / n)) for i in range(n + 1)]
    return ([(x0, z0), (x1, z0)] if z0 is not None else []) + arc


# ---- the clock (the finished example)

def clock_face(hi):
    """A tower clock 7.6 m across, its origin at the dial's centre, the dial facing -Y on the plane y = 0 with the
    wall behind it at y = +0.4: a white dial in a brass ring, twelve dark hour marks and two hands (at ten past ten)."""
    R = 3.8
    if not hi:
        return kit('clock_face_lo', [xform(lathe([(R, 0), (R, 0.4)], 14, seg=12, cap0=3), Matrix.Rotation(-math.pi / 2, 4, "X"))])
    ring = xform(lathe([(R - 0.35, 0), (R, 0), (R, 0.4)], 14, seg=24, cap0=3), Matrix.Rotation(-math.pi / 2, 4, "X"))
    marks = []
    for k in range(12):
        a = 2 * math.pi * k / 12
        u, v = math.sin(a), math.cos(a)
        r0, r1, w = (R - 1.15, R - 0.5, 0.32) if k % 3 == 0 else (R - 0.95, R - 0.5, 0.18)
        c = Vector((u * (r0 + r1) / 2, -0.012, v * (r0 + r1) / 2))
        d, s = Vector((u, 0, v)), Vector((v, 0, -u))
        marks.append(([c - d * (r1 - r0) / 2 - s * w / 2, c - d * (r1 - r0) / 2 + s * w / 2,
                       c + d * (r1 - r0) / 2 + s * w / 2, c + d * (r1 - r0) / 2 - s * w / 2], 0, (0, -1, 0)))
    for ang, L, w in ((math.radians(305), R * 0.55, 0.34), (math.radians(60), R * 0.8, 0.22)):  # hour, minute
        d, s = Vector((math.sin(ang), 0, math.cos(ang))), Vector((math.cos(ang), 0, -math.sin(ang)))
        o = Vector((0, -0.03, 0))
        marks.append(([o - d * 0.5 - s * w / 2, o - d * 0.5 + s * w / 2, o + d * L + s * w / 4, o + d * L - s * w / 4],
                      0, (0, -1, 0)))
    return kit('clock_face_hi', [ring, quads(marks)])


# ---- the Chrysler crown

def half_turn(n):
    """(cos, sin) of i * pi / n for i = 0..n, mirrored exactly about the middle so that the points neighbouring
    faces share come out bit for bit the same."""
    cs = []
    for i in range(n + 1):
        if 2 * i < n:
            cs.append((math.cos(math.pi * i / n), math.sin(math.pi * i / n)))
        elif 2 * i == n:
            cs.append((0.0, 1.0))
        else:
            c, s = cs[n - i]
            cs.append((-c, s))
    return cs


TURN = [lambda x, y: (x, y), lambda x, y: (-y, x), lambda x, y: (-x, -y), lambda x, y: (y, -x)]  # exact quarter turns


def groin(a, zs, n, zb=None, tone=34):
    """Two half-cylinders of radius a crossing over a 2a square, springing at zs: a semicircular arch face on each
    side (its arc in n segments), the barrels' tops meeting in valleys that drop to the corners.  zb carries the
    faces straight down to zb below the springing."""
    cs = half_turn(n)
    sh = Shell()
    for R in TURN:
        def P(x, y, z):
            return R(x, y) + (z,)
        arc = [P(a * c, -a, zs + a * s) for c, s in cs]
        sh.add(([P(-a, -a, zb), P(a, -a, zb)] if zb is not None else []) + arc, tone)
        for (c0, s0), (c1, s1) in zip(cs, cs[1:]):  # the barrel's top from the arch back to the valleys
            sh.add([P(a * c0, -a, zs + a * s0), P(a * c0, -a * abs(c0), zs + a * s0),
                    P(a * c1, -a * abs(c1), zs + a * s1), P(a * c1, -a, zs + a * s1)], tone)
    z0 = zs if zb is None else zb
    sh.add([(-a, -a, z0), (-a, a, z0), (a, a, z0), (a, -a, z0)], None)
    return sh.build()


CHRYSLER = [(15.0 - 1.8 * k, 6.0 * k, s) for k, s in enumerate((14, 12, 11, 10, 8, 7, 5))]  # half-width, springing, windows


def chrysler_wall(k):
    """Where tier k's faces must start so that its corners stand inside the tier below (None: at the springing)."""
    if k == 0:
        return None
    a0, z0, _ = CHRYSLER[k - 1]
    a, zs, _ = CHRYSLER[k]
    zc = z0 + math.sqrt(a0 * a0 - a * a) - 0.25
    return zc if zc < zs else None


def chrysler_crown(hi):
    """The Chrysler Building's crown on its 32 m shaft: seven nested tiers, each two half-cylinders crossing over a
    square (a semicircular arch facing each way, the corners dropping to the springing line), 30 m wide and
    springing at z = 0 at the foot, 3.6 m narrower and 6 m higher each tier, apexes 15 .. 40.2 m; on every arch
    face a sunburst of stainless ribs and a band of triangular windows near the arch's edge; a vertical skirt at
    32 m so the shaft carries on into it, a short square lantern, and the eight-sided needle to 81 m."""
    parts = [B((32.0, 32.0, 2.0), (0, 0, 0), 34, drop='-z')]
    for k, (a, zs, S) in enumerate(CHRYSLER):
        parts.append(groin(a, zs, 2 * S if hi else 6, chrysler_wall(k)))
        tb, ta = max(a - 3.8, 0.45 * a), a - 0.55  # the window band
        for f in range(4):
            if not hi:  # the window band as one strip of panels round the arch
                cs = half_turn(6)
                q = [([(tb * c0, -a - 0.03, zs + tb * s0), (tb * c1, -a - 0.03, zs + tb * s1),
                       (ta * c1, -a - 0.03, zs + ta * s1), (ta * c0, -a - 0.03, zs + ta * s0)], 38, (0, -1, 0))
                     for (c0, s0), (c1, s1) in zip(cs, cs[1:])]
                parts += turned([quads(q)], f)
                continue
            w = 0.3 + 0.01 * a
            face, win = [], []
            for j in range(1, S):  # the ribs, every other one long on the lowest arch
                d = Vector((math.cos(math.pi * j / S), 0, math.sin(math.pi * j / S)))
                o = Vector((0, -a, zs))
                t0 = (3.0 if j % 2 == 0 else 6.5) if k == 0 else max(a - 6.5, 0.3 * a)
                face.append(strip(o + d * t0, o + d * (a - 0.3), (0, -1, 0), w, 0.22, 34, sink=0.03, ends=(34, 34)))
            g = (w / 2 + 0.15) / tb
            for j in range(S):  # a triangle in each sector, its point toward the arch
                f0, f1 = math.pi * j / S, math.pi * (j + 1) / S
                fm = (f0 + f1) / 2
                win.append(([(tb * math.cos(f0 + g), -a - 0.03, zs + tb * math.sin(f0 + g)),
                             (tb * math.cos(f1 - g), -a - 0.03, zs + tb * math.sin(f1 - g)),
                             (ta * math.cos(fm), -a - 0.03, zs + ta * math.sin(fm))], 38, (0, -1, 0)))
            face.append(quads(win))
            if k == 0:  # the sun the lowest arch's rays come from, half hidden behind the skirt
                face.append(prism(arch_pts(-3.0, 3.0, zs, 8), -a - 0.25, -a + 0.05, 34, axis='Y', sides={8: None},
                                  cap1=None))
            parts += turned(face, f)
    rn = lambda z: 1.2 * (81.0 - z) / 41.0  # noqa: E731  the needle's apothem
    if not hi:
        return kit('chrysler_crown_lo', parts + [B((3.4, 3.4, 3.15), (0, 0, 39.6), 34, drop='-z'),
                                                 lathe([(1.2, 40.0), (0, 81.0)], 34, **OCT)])
    parts += [B((3.4, 3.4, 2.8), (0, 0, 39.6), 34, drop='-z'), B((3.8, 3.8, 0.35), (0, 0, 42.4), 34),
              lathe([(1.2, 40.0), (0, 81.0)], 34, **OCT)]
    for z in (49.0, 58.0):  # two collars up the needle
        parts.append(lathe([(rn(z) - 0.04, z), (rn(z) + 0.2, z + 0.15), (rn(z) + 0.2, z + 0.55),
                            (rn(z + 0.7) - 0.04, z + 0.7)], 34, **OCT))
    lw = [([(-0.55, -1.73, 40.5), (0.55, -1.73, 40.5), (0, -1.73, 42.0)], 38, (0, -1, 0))]
    for f in range(4):
        parts += turned([quads(lw)], f)
    return kit('chrysler_crown_hi', parts)


# ---- the Empire State's mast

def esb_mast(hi):
    """The Empire State's mast on the 86th-floor roof (38 x 24 m): a stepped limestone base 20 m square to z = 6
    with four buttress wings, the 16-sided mast to z = 48 tapering from 15 to 11 m across with aluminium fins at its
    corners and tall windows between, the 102nd floor's glass drum (9 m) to 53, a stepped steel cap to 61 (6 to
    3 m), and the antenna to 123 m with two collars and a red beacon."""
    A = lambda z: 7.5 - 2.0 * (z - 6.0) / 42.0  # noqa: E731  the mast's apothem
    wing = [(-6.5, 0.0), (-11.0, 0.0), (-11.0, 2.4), (-8.6, 7.0), (-7.2, 13.0), (-6.5, 13.0)]
    if not hi:
        parts = [B((20.0, 20.0, 6.0), (0, 0, 0), 36, drop='-z')]
        for k in range(4):
            parts += turned([prism([(-7.0, 0.0), (-11.0, 0.0), (-11.0, 2.4), (-7.2, 12.0)], -1.8, 1.8, 36,
                                   axis='X', sides={0: None, 3: None})], k)
        parts += [loft([round_on(7.5, 6.0, 16), round_on(5.5, 48.0, 16)], 34,
                       side=lambda b, i: 38 if i % 2 else 34, cap0=None, cap1=34),
                  lathe([(4.5, 48.0), (4.5, 53.0)], 38, cap1=34, **OCT),
                  lathe([(3.0, 53.0), (3.0, 55.0), (1.5, 61.0)], 34, cap0=34, cap1=34, **OCT),
                  lathe([(0.8, 61.0), (0.2, 121.5), (0, 123.0)], [11, 20], seg=4)]
        return kit('esb_mast_lo', parts)
    parts = [B((20.0, 20.0, 3.2), (0, 0, 0), 36, drop='-z'), B((17.0, 17.0, 2.8), (0, 0, 3.2), 36, drop='-z')]
    for k in range(4):
        parts += turned([prism(wing, -1.8, 1.8, 36, axis='X', sides={0: None, 4: 34, 5: None})], k)
    zt = 47.2
    parts.append(lathe([(7.5, 6.0), (A(zt), zt), (A(zt) + 0.55, zt), (A(zt) + 0.55, 48.0), (4.8, 48.0)], 34,
                       cap1=34, **NG(16)))
    q = []
    for i in range(16):
        th = math.pi / 16 + 2 * math.pi * i / 16  # a corner: its fin
        d, e = Vector((math.cos(th), math.sin(th), 0)), Vector((-math.sin(th), math.cos(th), 0))
        ring = lambda z: [d * (A(z) / math.cos(math.pi / 16) + r) - e * s * 0.15 + Z * z  # noqa: E731
                          for r, s in ((-0.1, 1), (0.45, 1), (0.45, -1), (-0.1, -1))]
        parts.append(loft([ring(6.0), ring(zt)], 34, side=lambda b, j: None if j == 3 else 34, cap0=None, cap1=34))
        al = 2 * math.pi * i / 16  # a face: its window strips
        n, e = Vector((math.cos(al), math.sin(al), 0)), Vector((-math.sin(al), math.cos(al), 0))
        P = lambda z, s: n * (A(z) + 0.03) + e * s * 0.45 * A(z) * math.tan(math.pi / 16) + Z * z  # noqa: E731
        for z0, z1 in ((8.0, 19.4), (20.4, 32.6), (33.6, 46.2)):
            q.append(([P(z0, -1), P(z0, 1), P(z1, 1), P(z1, -1)], 38, n))
    parts.append(quads(q))
    rc = 4.5 / math.cos(math.pi / 16)
    parts += [lathe([(4.5, 48.0), (4.5, 52.6)], 38, **NG(16)),  # the glass drum, its frame
              lathe([(4.46, 50.2), (4.62, 50.2), (4.62, 50.45), (4.46, 50.45)], 34, **NG(16))]
    parts += [rod([(rc * math.cos(th), rc * math.sin(th), 48.0), (rc * math.cos(th), rc * math.sin(th), 52.6)], 0.22, 34)
              for th in (math.pi / 16 + 2 * math.pi * i / 16 for i in range(16))]
    parts.append(lathe([(4.75, 52.6), (4.75, 53.2), (3.0, 53.2), (3.0, 55.4), (2.5, 55.4), (2.5, 57.4), (2.0, 57.4),
                        (2.0, 59.4), (1.5, 59.4), (1.5, 61.0), (0.95, 61.0)], 34, cap0=34, cap1=34, **NG(16)))
    parts += [lathe([(0.8, 61.0), (0.55, 84.0), (0.75, 84.0), (0.75, 85.2), (0.45, 85.2), (0.3, 104.0), (0.48, 104.0),
                     (0.48, 105.0), (0.22, 105.0), (0.15, 122.4)], 11, cap1=11, **OCT),
              lathe([(0, 122.3), (0.36, 122.5), (0.36, 122.8), (0, 123.0)], 20, seg=6)]
    return kit('esb_mast_hi', parts)


# ---- One World Trade's spire

def wtc_spire(hi):
    """The roof of One World Trade, a square turned 45 degrees (corners at 31.25 m on the axes): a 6 m parapet of
    glass in a steel frame, 0.6 m thick, flush with the roof's edge; in the middle the spire's round base 9 m
    across to z = 8, the white mast tapering from 2.6 m to 0.5 m at z = 124, three thin platforms round it at 34,
    58 and 82 m, and a red beacon at the tip."""
    D, d = 31.25, 31.25 - 0.6 * S2
    dia = lambda r, z: [(r, 0, z), (0, r, z), (-r, 0, z), (0, -r, z)]  # noqa: E731
    rm = lambda z: 1.3 - 1.05 * (z - 8.0) / 116.0  # noqa: E731  the mast's radius
    if not hi:
        tones = {0: 12, 1: 11, 2: 12, 3: None}
        return kit('wtc_spire_lo', [loft([dia(D, 0), dia(D, 6.0), dia(d, 6.0), dia(d, 0)], 12,
                                         side=lambda b, i: tones[b], closed=True),
                                    lathe([(4.5, 0), (4.5, 7.4), (0, 8.0)], 3, **NG(8)),
                                    lathe([(1.3, 7.6), (0.25, 124.0), (0, 124.8)], [3, 20], seg=6)])
    tones = {0: 11, 1: 12, 2: 11, 3: 11, 4: 11, 5: 12, 6: 11, 7: None}
    parts = [loft([dia(D, 0), dia(D, 0.4), dia(D, 5.5), dia(D, 6.0), dia(d, 6.0), dia(d, 5.5), dia(d, 0.4), dia(d, 0)],
                  12, side=lambda b, i: tones[b], closed=True)]
    for k in range(4):  # the mullions, outside and in
        a, b = Vector(dia(D, 0)[k]), Vector(dia(D, 0)[(k + 1) % 4])
        n = Vector(((a + b) / 2).normalized())
        for m in range(1, 10):
            p = a + (b - a) * m / 10
            parts.append(strip(p, p + Z * 6.0, n, 0.22, 0.14, 11, sink=0.02, ends=(None, 11)))
            p = p - n * 0.6
            parts.append(strip(p, p + Z * 6.0, -n, 0.22, 0.14, 11, sink=0.02, ends=(None, 11)))
    parts += [lathe([(4.5, 0), (4.5, 6.8), (4.7, 6.8), (4.7, 7.3), (3.6, 8.0), (0, 8.0)], [3, 11, 11, 3, 3], **NG(16)),
              lathe([(1.3, 7.6), (0.25, 124.0)], 3, cap1=3, **OCT),
              lathe([(0, 123.9), (0.32, 124.15), (0.3, 124.6), (0, 124.9)], 20, seg=6)]
    for z in (20.0, 46.0, 70.0, 100.0):  # joints between the mast's sections
        parts.append(lathe([(rm(z) - 0.03, z), (rm(z) + 0.1, z), (rm(z) + 0.1, z + 0.5), (rm(z + 0.5) - 0.03, z + 0.5)],
                           11, **OCT))
    for z, R in ((34.0, 3.0), (58.0, 2.4), (82.0, 1.9)):  # the platforms
        parts.append(lathe([(rm(z) - 0.05, z), (R, z), (R, z + 0.4), (rm(z + 0.4) - 0.05, z + 0.4)], 11, seg=12))
    return kit('wtc_spire_hi', parts)


# ---- the Woolworth crown

def chamfered(h, c):
    """A square of half-width h, its corners cut c back along each side (counter-clockwise from above)."""
    return [(h - c, -h), (h, -h + c), (h, h - c), (h - c, h), (-h + c, h), (-h, h - c), (-h, -h + c), (-h + c, -h)]


def woolworth_crown(hi):
    """The Woolworth Building's Gothic crown on its 21.6 m square: tier A to z = 10 the full square with tall
    pointed windows and an octagonal turret at each corner (to 14, spirelets to 18); tier B to 17, 16.4 m, its
    turrets to 19 and spirelets to 22; the steep copper roof to 33 (15.6 to 5 m) with two gabled dormers a face;
    an open lantern to 38 on slender corner piers with pinnacles; a finial to 41."""
    CA, CB = [(sx * 9.5, sy * 9.5) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], \
        [(sx * 7.3, sy * 7.3) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    if not hi:
        parts = [prism(chamfered(10.6, 0.8), 0, 10.0, 36, cap0=None),
                 prism(chamfered(8.2, 1.0), 10.0, 17.0, 36, cap0=None),
                 lathe([(7.8, 17.0), (2.5, 33.0)], 21, cap1=21, **SQ),
                 B((4.6, 4.6, 4.4), (0, 0, 33.0), 21, ft={s: 38 for s in ('-x', '+x', '-y', '+y')}, drop='-z +z'),
                 lathe([(2.5, 37.4), (2.5, 38.0), (0.4, 39.0), (0, 41.0)], [21, 21, 14], cap0=21, **SQ)]
        parts += [lathe([(1.3, 0), (1.3, 14.0), (0, 18.0)], [36, 21], at=(x, y, 0), **SQ) for x, y in CA]
        parts += [lathe([(1.0, 10.0), (1.0, 19.0), (0, 22.0)], [36, 21], at=(x, y, 0), **SQ) for x, y in CB]
        def tall(c, w, z0, z1, y):
            return [(c - w / 2, y, z0), (c + w / 2, y, z0), (c + w / 2, y, z1), (c, y, z1 + w * 0.8), (c - w / 2, y, z1)]
        for k in range(4):  # the lancets, each a pointed panel
            parts += turned([quads([(tall(c, 2.4, 1.2, 6.9, -10.63), 38, (0, -1, 0)) for c in (-6.6, -2.2, 2.2, 6.6)] +
                                   [(tall(c, 1.8, 11.3, 15.0, -8.23), 38, (0, -1, 0)) for c in (-4.0, 0.0, 4.0)])], k)
        return kit('woolworth_crown_lo', parts)
    parts = [prism(chamfered(10.55, 0.9), 0, 9.4, 36, cap0=None, cap1=None),  # tier A's wall, its cornice and roof
             prism(chamfered(10.9, 1.3), 9.4, 10.0, 36),
             prism(chamfered(8.2, 1.0), 10.0, 16.5, 36, cap0=None, cap1=None),
             prism(chamfered(8.45, 1.1), 16.5, 17.0, 36)]
    parts += [lathe([(1.3, 0), (1.3, 13.4), (1.5, 13.5), (1.5, 14.0), (1.15, 14.0), (0, 18.0)], [36, 36, 36, 36, 21],
                    at=(x, y, 0), **OCT) for x, y in CA]
    parts += [lathe([(1.0, 10.0), (1.0, 18.5), (1.15, 18.55), (1.15, 19.0), (0.85, 19.0), (0, 22.0)], [36, 36, 36, 36, 21],
                    at=(x, y, 0), **OCT) for x, y in CB]
    def lancet(c, w, z0, z1):
        return [(c - w / 2, z0), (c + w / 2, z0), (c + w / 2, z1), (c + w * 0.35, z1 + w * 0.42), (c, z1 + w * 0.8),
                (c - w * 0.35, z1 + w * 0.42), (c - w / 2, z1)]
    k_roof = 5.3 / 16.0
    for k in range(4):
        face, win = [], []
        for c in (-6.6, -2.2, 2.2, 6.6):  # tier A: four tall lancets, a mullion up each, buttresses between
            win.append(([(u, -10.57, v) for u, v in lancet(c, 2.4, 1.2, 6.9)], 38, (0, -1, 0)))
            face.append(strip((c, -10.57, 1.2), (c, -10.57, 8.4), (0, -1, 0), 0.22, 0.12, 36, ends=36))
        for c in (-4.4, 0.0, 4.4):  # buttresses flush with the shaft below
            face += [B((0.7, 0.5, 11.0), (c, -10.55, 0), 36, drop='-z'),
                     lathe([(0.3, 11.0), (0, 12.4)], 36, at=(c, -10.55, 0), **SQ)]
        for c in (-2.0, 2.0):  # tier B's piers
            face += [B((0.5, 0.6, 7.6), (c, -8.2, 10.0), 36, drop='-z'),
                     lathe([(0.25, 17.6), (0, 18.8)], 36, at=(c, -8.2, 0), **SQ)]
        for c in (-4.0, 0.0, 4.0):  # tier B: three lancets
            win.append(([(u, -8.22, v) for u, v in lancet(c, 1.8, 11.3, 15.0)], 38, (0, -1, 0)))
        face.append(quads(win))
        for c in (-2.6, 2.6):  # the roof's dormers
            face += dormer(lambda z: 7.8 - (z - 17.0) * k_roof, 21.2, c, 1.6, 2.2, 1.2, 21, 38, 0.8, 1.4)
        parts += turned(face, k)
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):  # the roof's hips
        p0, p1 = Vector((sx * 7.75, sy * 7.75, 17.15)), Vector((sx * 2.5, sy * 2.5, 33.0))
        parts.append(strip(p0, p1, (sx * 16.0, sy * 16.0, 10.6), 0.3, 0.2, 21, sink=0.08, ends=(21, None)))
    parts.append(lathe([(7.8, 17.0), (2.5, 33.0)], 21, cap1=21, **SQ))
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):  # the lantern: piers, pinnacles
        parts += [B((0.7, 0.7, 4.4), (sx * 2.15, sy * 2.15, 33.0), 21, drop='-z'),
                  lathe([(0.32, 38.0), (0, 39.8)], 14, at=(sx * 2.15, sy * 2.15, 0), **SQ)]
    parts += [B((5.0, 0.7, 0.6), (0, s * 2.15, 37.4), 21) for s in (-1, 1)]
    parts += [B((0.7, 3.6, 0.6), (s * 2.15, 0, 37.4), 21, drop='-y +y') for s in (-1, 1)]
    parts += [lathe([(1.8, 38.0), (0.5, 39.0)], 21, **SQ),
              lathe([(0.45, 38.9), (0.25, 39.4), (0.38, 39.7), (0.1, 40.2), (0, 41.0)], 14, **OCT)]
    return kit('woolworth_crown_hi', parts)


# ---- the Metropolitan Life Tower

def metlife_top(hi):
    """The MetLife Tower's top on its 25.9 x 21.7 m roof: a marble loggia to z = 8, three tall round arches on each
    long face and two on each short one, under a cornice; the marble pyramid to 32 (the rectangle inset 0.8 m to a
    6 m square); the octagonal cupola 5 m across with round-arched openings, its gold dome to 46, and the gold
    lantern and finial to 53."""
    X, Y = 12.95, 10.85
    rect = lambda hx, hy, z: [(-hx, -hy, z), (hx, -hy, z), (hx, hy, z), (-hx, hy, z)]  # noqa: E731
    roof = loft([rect(X - 0.8, Y - 0.8, 8.0), rect(3.0, 3.0, 32.0)], 36, cap0=None)
    faces = [(Y, X, (-8.0, 0.0, 8.0)), (X, Y - 0.9, (-5.0, 5.0)), (Y, X, (-8.0, 0.0, 8.0)), (X, Y - 0.9, (-5.0, 5.0))]
    if not hi:
        parts = [B((2 * X, 2 * Y, 8.0), (0, 0, 0), 36, drop='-z'), roof,
                 lathe([(2.5, 32.0), (2.5, 41.0), (0.7, 46.0), (0, 53.0)], [36, 35, 35], cap0=None, **OCT)]
        for k, (y0, _, cs) in enumerate(faces):
            parts += turned([quads([([(u, -y0 - 0.02, v) for u, v in arch_pts(c - 2.5, c + 2.5, 4.6, 3, 1.0)], 38,
                                     (0, -1, 0)) for c in cs])], k)
        return kit('metlife_top_lo', parts)
    parts = [B((24.1, 19.9, 7.4), (0, 0, 0), 38, drop='-z +z'),  # the loggia's shadowed back wall
             B((2 * X + 0.9, 2 * Y + 0.9, 0.6), (0, 0, 7.4), 36), roof]
    for k, (y0, U, cs) in enumerate(faces):  # each face: sill and piers in one comb, the arches' heads over them
        comb = [(-U, 0.0), (U, 0.0), (U, 4.6)]
        head = [(-U, 4.6)]
        for c in reversed(cs):
            comb += [(c + 2.5, 4.6), (c + 2.5, 1.0), (c - 2.5, 1.0), (c - 2.5, 4.6)]
        for c in cs:
            head += list(reversed(arch_pts(c - 2.5, c + 2.5, 4.6, 8)))
        comb.append((-U, 4.6))
        head += [(U, 4.6), (U, 7.4), (-U, 7.4)]
        face = [prism(comb, -y0, -y0 + 0.9, 36, axis='Y', sides={0: None}, cap1=None),
                prism(head, -y0, -y0 + 0.9, 36, axis='Y', sides={len(head) - 2: None}, cap1=None)]
        face += [B((0.6, 0.2, 6.4), (c + s * 3.0, -y0 - 0.1, 1.0), 36, drop='+y')  # pilasters by each arch
                 for c in cs for s in (-1, 1)]
        run = (Y - 0.8 - 3.0) if k % 2 == 0 else (X - 0.8 - 3.0)
        d0 = (Y - 0.8) if k % 2 == 0 else (X - 0.8)
        for c in ((-4.5, 4.5) if k % 2 == 0 else (0.0,)):  # small round-headed dormers in the roof
            face += dormer(lambda z: d0 - (z - 8.0) * run / 24.0, 12.5, c, 1.6, 1.9, 0.9, 36, 38, 0.8, 0.9, head='round')
        parts += turned(face, k)
    prof = [(2.5, 32.0), (2.5, 40.4), (2.75, 40.4), (2.75, 41.0), (2.55, 41.0), (2.45, 42.2), (2.1, 43.6), (1.4, 44.9),
            (0.75, 45.7), (0.7, 46.0), (0.7, 48.6), (0.85, 48.6), (0.85, 49.0), (0.5, 49.0), (0.12, 50.5), (0.3, 51.2),
            (0.12, 51.8), (0, 53.0)]
    parts.append(lathe(prof, [36] * 4 + [35] * 13, **OCT))
    q = []
    for i in range(8):
        al = 2 * math.pi * i / 8
        n, e = Vector((math.cos(al), math.sin(al), 0)), Vector((-math.sin(al), math.cos(al), 0))
        q.append(([n * 2.52 + e * u + Z * v for u, v in arch_pts(-0.6, 0.6, 37.8, 6, 33.2)], 38, n))
        q.append(([n * 0.72 + e * u + Z * v for u, v in ((-0.14, 46.6), (0.14, 46.6), (0.14, 48.2), (-0.14, 48.2))], 38, n))
    parts.append(quads(q))
    return kit('metlife_top_hi', parts)


# ---- the New York Life Building's gold pyramid

def nylife_pyramid(hi):
    """The New York Life Building's gilded roof on its 30 m square: a stepped stone base to z = 3, the gold pyramid
    to 36 (28 m to 4 m square) with a raised rib on each hip, an octagonal gold lantern to 42 and a finial to 44."""
    if not hi:
        return kit('nylife_pyramid_lo', [B((30.0, 30.0, 3.0), (0, 0, 0), 36, drop='-z'),
                                         lathe([(14.0, 3.0), (2.0, 36.0)], 35, cap1=35, **SQ),
                                         lathe([(1.75, 35.8), (1.75, 39.6), (0.45, 42.0), (0, 44.0)], 35, **OCT)])
    parts = [B((30.0, 30.0, 1.6), (0, 0, 0), 36, drop='-z'), B((29.0, 29.0, 1.4), (0, 0, 1.6), 36, drop='-z'),
             lathe([(14.25, 3.0), (14.25, 3.4), (13.9, 3.4), (2.0, 36.0)], 35, cap1=35, **SQ)]
    h = lambda z: 13.9 - 11.9 * (z - 3.4) / 32.6  # noqa: E731
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        parts.append(strip((sx * h(3.45), sy * h(3.45), 3.45), (sx * 2.0, sy * 2.0, 36.0), (sx * 32.6, sy * 32.6, 23.8),
                           0.5, 0.32, 35, sink=0.12, ends=(35, None)))
    parts += [lathe([(1.75, 35.6), (1.75, 39.4), (1.95, 39.4), (1.95, 39.8), (1.6, 39.8), (0.45, 42.0)], 35, **OCT),
              lathe([(0.45, 41.9), (0.12, 42.6), (0.28, 43.0), (0.1, 43.4), (0, 44.0)], 35, seg=6)]
    q = []
    for i in range(8):
        al = 2 * math.pi * i / 8
        n, e = Vector((math.cos(al), math.sin(al), 0)), Vector((-math.sin(al), math.cos(al), 0))
        q.append(([n * 1.77 + e * u + Z * v for u, v in arch_pts(-0.36, 0.36, 38.4, 6, 36.6)], 38, n))
    parts.append(quads(q))
    return kit('nylife_pyramid_hi', parts)


# ---- 40 Wall Street

def wall40_top(hi):
    """40 Wall Street's top on its 28 m square: the steep copper pyramid to z = 26 (27 m to 3 m), two tiers of small
    gabled dormers on each face, a small lantern to 31 and the spire to 37."""
    if not hi:
        return kit('wall40_top_lo', [lathe([(13.5, 0), (1.5, 26.0)], 21, cap1=21, **SQ),
                                     B((2.6, 2.6, 3.6), (0, 0, 26.0), 21, drop='-z'),
                                     lathe([(1.4, 29.6), (0.3, 31.0), (0, 37.0)], [21, 14], cap0=21, **SQ)])
    parts = [lathe([(13.65, 0), (13.65, 0.3), (13.4, 0.3), (1.5, 26.0)], 21, cap1=21, **SQ)]
    d = lambda z: 13.4 - 11.9 * (z - 0.3) / 25.7  # noqa: E731
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        parts.append(strip((sx * d(0.35), sy * d(0.35), 0.35), (sx * 1.5, sy * 1.5, 26.0), (sx * 25.7, sy * 25.7, 23.8),
                           0.3, 0.2, 21, sink=0.08, ends=(21, None)))
    for k in range(4):
        face = []
        for zb, xs in ((4.0, (-6.0, -3.0, 0.0, 3.0, 6.0)), (12.0, (-3.0, 0.0, 3.0))):
            for x in xs:
                face += dormer(d, zb, x, 1.4, 1.6, 0.9, 21, 38, 0.8, 1.1, head='square')
        face.append(quads([([(u, -1.32, v) for u, v in ((-0.4, 26.6), (0.4, 26.6), (0.4, 28.4), (0, 29.0), (-0.4, 28.4))],
                            38, (0, -1, 0))]))
        parts += turned(face, k)
    parts += [B((2.6, 2.6, 3.6), (0, 0, 26.0), 21, drop='-z'), B((3.0, 3.0, 0.3), (0, 0, 29.6), 21),
              lathe([(1.4, 29.9), (0.35, 31.0)], 21, **SQ),
              lathe([(0.32, 30.9), (0.32, 31.5), (0.45, 31.7), (0.32, 31.9), (0, 37.0)], 14, **OCT)]
    return kit('wall40_top_hi', parts)


PIECES = {
    'clock_face': (clock_face, (400, 40)),
    'chrysler_crown': (chrysler_crown, (6000, 900)),
    'esb_mast': (esb_mast, (3000, 300)),
    'wtc_spire': (wtc_spire, (1500, 150)),
    'woolworth_crown': (woolworth_crown, (4000, 500)),
    'metlife_top': (metlife_top, (2500, 300)),
    'nylife_pyramid': (nylife_pyramid, (1200, 150)),
    'wall40_top': (wall40_top, (1500, 200)),
}
