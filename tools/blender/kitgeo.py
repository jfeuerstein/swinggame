"""The geometry the kits are built from (arch_kit.py, landmark_kit.py): closed solids turned outward as a whole,
lofts, extrusions, boxes, lathes, swept tubes and bars, panels laid on faces, and the join that makes a kit piece.

Each kit fills MATS with its tone_<n> materials before building (part() looks the tones up there).
"""
import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

import kitlib as bk

MATS = {}  # tone number -> material, filled by the kit script
S2 = math.sqrt(2)
Z = Vector((0, 0, 1))
_n = [0]


def nm():
    _n[0] += 1
    return 'part%04d' % _n[0]


# ---- geometry: every part is built as a closed solid, turned outward as a whole by the sign of its volume, and
# only then are the faces nobody can see (on the wall, on the roof, buried in another part) left out


class Pt:
    """A ring closed to a single point: the tip of a cone."""

    def __init__(self, p):
        self.p = Vector(p)


def part(verts, faces, tones):
    """A part object from raw geometry: faces are vertex-index tuples, one tone per face."""
    slots = sorted(set(tones))
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for f, t in zip(faces, tones):
        bm.faces.new([vs[i] for i in f]).material_index = slots.index(t)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    ob = bk.new_object(nm(), bm)
    for t in slots:
        ob.data.materials.append(MATS[t])
    return ob


def solid(verts, faces, tones, xf=None):
    """A closed solid, its faces turned outward together; faces whose tone is None are then dropped."""
    V = [xf @ Vector(v) if xf is not None else Vector(v) for v in verts]
    vol = 0.0
    for f in faces:
        for i in range(1, len(f) - 1):
            vol += V[f[0]].dot(V[f[i]].cross(V[f[i + 1]]))
    if vol < 0:
        faces = [tuple(reversed(f)) for f in faces]
    keep = [k for k, t in enumerate(tones) if t is not None]
    return part(V, [faces[k] for k in keep], [tones[k] for k in keep])


def loft(rings, tone, side=None, cap0='same', cap1='same', closed=False, xf=None):
    """A solid through rings of points (each the same count, turning the same way; a Pt closes to a point).
    side(band, i) gives a face's tone (None drops it); cap0 and cap1 are the end tones (None leaves an end open);
    closed joins the last ring back to the first."""
    verts, idx = [], []
    for r in rings:
        if isinstance(r, Pt):
            verts.append(r.p)
            idx.append(len(verts) - 1)
        else:
            idx.append(list(range(len(verts), len(verts) + len(r))))
            verts.extend(Vector(p) for p in r)
    n = next(len(i) for i in idx if isinstance(i, list))
    faces, tones = [], []
    for b in range(len(rings) if closed else len(rings) - 1):
        A, Bq = idx[b], idx[(b + 1) % len(rings)]
        for i in range(n):
            j = (i + 1) % n
            if isinstance(A, int):
                faces.append((A, Bq[j], Bq[i]))
            elif isinstance(Bq, int):
                faces.append((A[i], A[j], Bq))
            else:
                faces.append((A[i], A[j], Bq[j], Bq[i]))
            tones.append(side(b, i) if side else tone)
    if not closed:
        for r, first, t in ((idx[0], True, cap0), (idx[-1], False, cap1)):
            if isinstance(r, list):
                faces.append(tuple(reversed(r)) if first else tuple(r))
                tones.append(tone if t == 'same' else t)
    return solid(verts, faces, tones, xf)


AXES = {'Z': lambda u, v, w: (u, v, w), 'X': lambda u, v, w: (w, u, v), 'Y': lambda u, v, w: (u, w, v)}


def prism(outline, a0, a1, tone, axis='Z', sides=None, cap0='same', cap1='same', xf=None):
    """Extrude a 2-D outline from a0 to a1 along `axis` (outline in x, y for 'Z'; y, z for 'X'; x, z for 'Y').
    sides maps a side index (outline[i] to outline[i + 1]) to its tone or None."""
    m = AXES[axis]
    r0 = [m(u, v, a0) for u, v in outline]
    r1 = [m(u, v, a1) for u, v in outline]
    sides = sides or {}
    return loft([r0, r1], tone, side=lambda b, i: sides.get(i, tone), cap0=cap0, cap1=cap1, xf=xf)


def B(size, at, tone, ft=None, drop='', rot=(0, 0, 0)):
    """A box of size (x, y, z) on its base centre `at`, turned by rot (degrees, about the base centre).  ft gives
    faces ('-x' '+x' '-y' '+y' '-z' '+z') other tones; drop names the faces left out."""
    sx, sy, sz = size
    ft = dict(ft or {})
    for k in drop.split():
        ft[k] = None
    get = lambda k: ft.get(k, tone)  # noqa: E731
    xf = Matrix.Translation(at) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
    out = [(-sx / 2, -sy / 2), (sx / 2, -sy / 2), (sx / 2, sy / 2), (-sx / 2, sy / 2)]
    return prism(out, 0, sz, tone, sides={0: get('-y'), 1: get('+x'), 2: get('+y'), 3: get('-x')},
                 cap0=get('-z'), cap1=get('+z'), xf=xf)


def lathe(profile, tones, seg=12, at=(0, 0, 0), cap0=None, cap1=None, phase=0.0, sx=1.0, sy=1.0):
    """Turn a (radius, height) profile about z.  tones: one, or one per profile segment; cap0, cap1 close the
    first and last ring.  A radius of 0 closes to a point.  sx, sy stretch it."""
    rings = []
    for r, z in profile:
        if r < 1e-9:
            rings.append(Pt((at[0], at[1], at[2] + z)))
        else:
            rings.append([(at[0] + sx * r * math.cos(phase + 2 * math.pi * i / seg),
                           at[1] + sy * r * math.sin(phase + 2 * math.pi * i / seg), at[2] + z) for i in range(seg)])
    if isinstance(tones, (list, tuple)):
        return loft(rings, 0, side=lambda b, i: tones[b], cap0=cap0, cap1=cap1)
    return loft(rings, tones, cap0=cap0, cap1=cap1)


def tube(path, r, tone, sides=6, caps=(None, None), up=(0, 0, 1), phase=0.0):
    """A tube swept along a polyline, mitred at the bends.  The ends are open unless caps gives them a tone (an
    open end is buried in another part)."""
    P = [Vector(p) for p in path]
    R = list(r) if isinstance(r, (list, tuple)) else [r] * len(P)
    D = [(P[k + 1] - P[k]).normalized() for k in range(len(P) - 1)]
    u = Vector(up)
    if abs(u.dot(D[0])) > 0.95:
        u = Vector((1, 0, 0)) if abs(D[0].x) < 0.9 else Vector((0, 1, 0))
    Ns = [(u - D[0] * u.dot(D[0])).normalized()]
    for k in range(1, len(D)):  # carry the frame round each bend without twisting it
        Ns.append(D[k - 1].rotation_difference(D[k]) @ Ns[-1])
    rings = []
    for k, p in enumerate(P):
        s = max(k - 1, 0)
        din, nn = D[s], Ns[s]
        m = (D[k - 1] + D[k]).normalized() if 0 < k < len(D) else din
        bn = din.cross(nn)
        ring = []
        for i in range(sides):
            a = phase + 2 * math.pi * i / sides
            o = (nn * math.cos(a) + bn * math.sin(a)) * R[k]
            ring.append(p + o - din * (o.dot(m) / din.dot(m)))
        rings.append(ring)
    return loft(rings, tone, cap0=caps[0], cap1=caps[1])


def rod(path, w, tone, caps=(None, None), up=(0, 0, 1)):
    """A square bar w across, swept along a polyline: rails, pickets, rungs, struts."""
    return tube(path, w / math.sqrt(2), tone, sides=4, caps=caps, up=up, phase=math.pi / 4)


def newell(V):
    n = Vector((0, 0, 0))
    for i in range(len(V)):
        a, b = V[i], V[(i + 1) % len(V)]
        n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
    return n


def quads(items):
    """Single-sided panels as one part, each [(points), tone, outward direction]: the open shells (a frame round an
    opening, a recess) and the panels laid just proud of a face.  A panel may be concave."""
    verts, faces, tones = [], [], []
    for pts, t, want in items:
        V = [Vector(p) for p in pts]
        if newell(V).dot(Vector(want)) < 0:
            V.reverse()
        faces.append(tuple(range(len(verts), len(verts) + len(V))))
        verts.extend(V)
        tones.append(t)
    return part(verts, faces, tones)


def both(pts, tone, n, gap=0.0015):
    """A two-sided panel for the light versions: two single-sided copies facing n and -n, each set gap off the
    middle so that neither shares a plane with the other."""
    n = Vector(n).normalized()
    return [([Vector(p) + n * gap for p in pts], tone, n), ([Vector(p) - n * gap for p in pts], tone, -n)]


def card(c, du, dv, face, tone):
    """A panel laid just proud of a face ('+x'/'-x': y by z, '+y'/'-y': x by z, '+z': x by y)."""
    ax = 'xyz'.index(face[1])
    u, v = [a for a in range(3) if a != ax]
    pts = []
    for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        p = Vector(c)
        p[u] += su * du / 2
        p[v] += sv * dv / 2
        pts.append(p)
    want = Vector((0, 0, 0))
    want[ax] = 1 if face[0] == '+' else -1
    return quads([(pts, tone, want)])


def inset2(poly, d):
    """A convex 2-D polygon offset inward by d (its corners in the same order)."""
    P = [Vector(p) for p in poly]
    n = len(P)
    flip = sum(P[i].x * P[(i + 1) % n].y - P[(i + 1) % n].x * P[i].y for i in range(n)) < 0
    if flip:
        P.reverse()
    L = []
    for i in range(n):
        e = (P[(i + 1) % n] - P[i]).normalized()
        L.append((P[i] + Vector((-e.y, e.x)) * d, e))
    out = []
    for i in range(n):
        (p1, e1), (p2, e2) = L[i - 1], L[i]
        t = ((p2.x - p1.x) * e2.y - (p2.y - p1.y) * e2.x) / (e1.x * e2.y - e1.y * e2.x)
        out.append(p1 + e1 * t)
    return out[::-1] if flip else out


def raised(O, U, V, N, poly, h, d, tone):
    """A raised panel on the plane through O spanned by U, V (N outward): poly in (u, v), standing h proud with its
    edges chamfered in by d."""
    base = [O + U * p[0] + V * p[1] for p in poly]
    top = [O + U * q.x + V * q.y + N * h for q in inset2(poly, d)]
    return loft([base, top], tone, cap0=None)


def strip(p0, p1, n, w, h, tone, sink=0.0, ends=(None, None)):
    """A glazing bar lying on a surface of normal n from p0 to p1: its top and two sides (its underside is in the
    glass); sink lowers it into the surface; ends gives its end faces a tone (one for both, or a pair)."""
    p0, p1, n = Vector(p0), Vector(p1), Vector(n).normalized()
    s = (p1 - p0).normalized().cross(n).normalized()
    ring = lambda p: [p - s * w / 2 - n * sink, p + s * w / 2 - n * sink, p + s * w / 2 + n * (h - sink),  # noqa: E731
                      p - s * w / 2 + n * (h - sink)]
    V = ring(p0) + ring(p1)
    faces = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (3, 2, 1, 0), (4, 5, 6, 7)]
    e0, e1 = ends if isinstance(ends, tuple) else (ends, ends)
    return solid(V, faces, [None, tone, tone, tone, e0, e1])


def kit(name, parts, smooth=40):
    """Join the parts into one mesh, check it, and shade it: smooth curves, crisp edges, big faces kept flat."""
    ob = bk.join(parts, name) if len(parts) > 1 else parts[0]
    ob.name = ob.data.name = name
    bk.apply_transforms(ob, location=True)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bad = sum(1 for f in bm.faces if f.calc_area() < 1e-9)
    bm.free()
    if bad:
        raise RuntimeError('%s has %d zero-area faces' % (name, bad))
    bk.smooth(ob, smooth)
    bk.flat_faces(ob)
    return ob


def mirror_x(src, name):
    """A copy of a piece mirrored in x, its faces turned back outward."""
    me = src.data.copy()
    me.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
    me.flip_normals()
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.name = me.name = name
    bk.flat_faces(ob)
    return ob


def xform(ob, M):
    """Move a finished part by the matrix M, its faces kept outward."""
    ob.data.transform(M)
    if M.determinant() < 0:
        ob.data.flip_normals()
    ob.data.update()
    return ob


def aim(p, d):
    """The matrix taking a part built round +z at the origin to point p with its z along d, its x kept level."""
    z = Vector(d).normalized()
    x = Z.cross(z)
    x = x.normalized() if x.length > 1e-6 else Vector((1, 0, 0))
    M = Matrix((x, z.cross(x), z)).transposed().to_4x4()
    M.translation = Vector(p)
    return M


def moved(parts, at, turn=0.0):
    """Parts built round the origin, turned by `turn` degrees about z and moved to `at`."""
    M = Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, 'Z')
    return [xform(o, M) for o in parts]


def panel(pts, tone):
    """A two-sided panel (cloth, netting, lattice) on a flat polygon, as quads() items."""
    return both(pts, tone, newell([Vector(p) for p in pts]))


def line(path, r, tone, caps=(None, None)):
    """A wire, rope, cable or thin bar: a three-sided tube along a polyline."""
    return tube(path, r, tone, sides=3, caps=caps)


def extent(o):
    co = [v.co for v in o.data.vertices]
    return [min(c[i] for c in co) for i in range(3)], [max(c[i] for c in co) for i in range(3)]


def outward(o):
    """Islands (connected pieces) whose faces point inward on the whole: the area-weighted normal against the
    direction from the island's centre, summed.  Closed or not, a part turned inside out sums negative."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    seen, bad = set(), []
    for f0 in bm.faces:
        if f0.index in seen:
            continue
        isl, stack = [], [f0]
        seen.add(f0.index)
        while stack:
            f = stack.pop()
            isl.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        stack.append(g)
        if len(isl) < 3:
            continue
        area = sum(f.calc_area() for f in isl)
        c = sum((f.calc_center_median() * f.calc_area() for f in isl), Vector()) / area
        flux = sum(f.calc_area() * f.normal.dot(f.calc_center_median() - c) for f in isl)
        if flux < 0:
            bad.append(tuple(round(v, 2) for v in c))
    bm.free()
    return bad
