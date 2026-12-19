"""The city's trees, modelled: one tree for each crown shape the ground plan gives (src/world/trees.js draws them
near the camera; further out the poster cards in src/world/ground.js take over).

  blender -b -P tools/blender/trees_kit.py -- assets/models/trees.glb [preview_dir]

(Blender 4.2 or later, headless.)  The helpers are in kitlib.py beside this script.

Each tree is modelled once at a reference size, 10 m tall with a 4 m crown radius (the plan's radius and height
scale it per tree), with its root at the origin.  Two levels of detail, tree_<shape>_hi and tree_<shape>_lo.
Materials: role_0 bark, role_1 leaves.
  round    London plane, oak, linden: a broad domed crown of clustered lobes on a forked trunk
  oval     callery pear, ginkgo: a narrow upright crown
  airy     honey locust, pagoda tree: an open crown of separate clumps on long limbs, the sky showing through
  conifer  pine, spruce: stacked tiers with ragged hems
A crown is a cluster of leaf clumps.  Each clump's outline is roughened by noise, but its normals point out from
its own centre (the illustrator's trick), so in the print's two-tone light each clump turns from sun to shade in
one clean curve, like a painted ball of leaves, and the cluster reads as a tree rather than a faceted rock.  The
undersides are flattened the way a pruned street tree's are.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib as bk  # noqa: E402

argv = bk.args()
OUT = argv[0] if argv else 'assets/models/trees.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

bk.reset()
BARK, LEAF = 0, 1
MATS = [bk.material('role_0', '#4a3a30'), bk.material('role_1', '#5f9a52')]
_n = [0]


def nm():
    _n[0] += 1
    return 'part%04d' % _n[0]


def role(ob, r):
    ob.data.materials.clear()
    for m in MATS:
        ob.data.materials.append(m)
    for p in ob.data.polygons:
        p.material_index = r
    return ob


def limb(a, b, r0, r1, seg):
    """A tapered branch from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    ob = bk.cylinder(nm(), r0, d.length, (0, 0, 0), segments=seg, radius_top=r1)
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    ob.data.transform(Matrix.Translation(a) @ rot)
    ob.data.update()
    bk.smooth(ob, 60)
    return role(ob, BARK)


def crown(centre, radii, subdiv, seed, lobes=2.2, depth=0.12, flat=0.45):
    """A clump of leaves: an icosphere roughened by noise, its underside flattened, with normals that point out
    from the clump's centre as if it were a smooth ellipsoid."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    off = Vector((seed * 3.1, seed * 7.7, seed * 1.3))
    normals = []
    for v in bm.verts:
        p = v.co.normalized()
        k = 1.0 + depth * noise.noise(p * lobes + off) + depth * 0.5 * noise.noise(p * lobes * 2.4 + off * 2)
        q = p * k
        if q.z < -flat:  # pruned underside
            q.z = -flat + (q.z + flat) * 0.35
        v.co = Vector((q.x * radii[0], q.y * radii[1], q.z * radii[2])) + Vector(centre)
        nrm = Vector((p.x / radii[0], p.y / radii[1], p.z / radii[2])).normalized()
        normals.append(nrm.lerp(Vector((0, 0, 1)), 0.15).normalized())  # a little skyward, as leaves face
    ob = bk.new_object(nm(), bm)
    ob.data.normals_split_custom_set_from_vertices(normals)
    return role(ob, LEAF)


def tier(z0, h, r, seg, seed):
    """One tier of a conifer: a cone with a ragged hem."""
    bm = bmesh.new()
    top = bm.verts.new((0, 0, z0 + h))
    hem = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        rr = r * (1.0 if i % 2 == 0 else 0.78) * (0.92 + 0.16 * noise.noise(Vector((i * 0.7, seed, 0))))
        hem.append(bm.verts.new((math.cos(a) * rr, math.sin(a) * rr, z0 + (0.0 if i % 2 == 0 else 0.25 * h))))
    for i in range(seg):
        bm.faces.new((hem[i], hem[(i + 1) % seg], top))
    bm.faces.new(list(reversed(hem)))
    ob = bk.new_object(nm(), bm)
    bk.smooth(ob, 50)
    return role(ob, LEAF)


def tree(name, parts):
    # no clean-up pass: a round trip through bmesh would drop the clumps' custom normals
    return bk.join(parts, name)


TREES = []
for lod, seg in (('hi', 6), ('lo', 4)):  # (an icosphere of subdivision 2 has 80 faces, 1 has 20)
    # ---- round: a forked trunk under a broad dome of leaf clumps
    p = [limb((0, 0, 0), (0.05, 0, 3.0), 0.26, 0.18, seg)]
    if lod == 'hi':
        p += [limb((0.05, 0, 2.7), (1.6, 0.4, 5.6), 0.13, 0.06, seg), limb((0.05, 0, 2.9), (-1.3, 1.0, 5.8), 0.12, 0.06, seg),
              limb((0.05, 0, 3.0), (0.2, -1.5, 6.2), 0.12, 0.06, seg)]
        clumps = [((0, 0, 7.3), (2.6, 2.6, 2.2)), ((1.9, 0.5, 6.1), (2.0, 2.0, 1.7)), ((-1.7, 1.1, 6.3), (2.0, 2.0, 1.7)),
                  ((0.3, -2.0, 6.2), (2.0, 2.0, 1.7)), ((-0.9, -1.2, 7.9), (1.7, 1.7, 1.5)), ((1.2, 1.4, 8.1), (1.6, 1.6, 1.4))]
    else:
        clumps = [((0, 0, 7.0), (3.0, 3.0, 2.5)), ((1.5, -0.6, 6.0), (2.3, 2.3, 1.9))]
    p += [crown(c, r, 2, k + 1) for k, (c, r) in enumerate(clumps)]
    TREES.append(tree('tree_round_' + lod, p))

    # ---- oval: one straight leader under a tall narrow crown
    p = [limb((0, 0, 0), (0, 0, 4.0), 0.2, 0.12, seg)]
    if lod == 'hi':
        clumps = [((0, 0, 5.1), (2.0, 2.0, 1.7)), ((0.6, 0.3, 6.6), (1.9, 1.9, 1.7)), ((-0.5, -0.4, 7.4), (1.8, 1.8, 1.6)),
                  ((0.1, 0.1, 8.7), (1.4, 1.4, 1.3))]
    else:
        clumps = [((0, 0, 6.6), (2.4, 2.4, 3.3))]
    p += [crown(c, r, 2, 11 + k, flat=0.6) for k, (c, r) in enumerate(clumps)]
    TREES.append(tree('tree_oval_' + lod, p))

    # ---- airy: long limbs to separate clumps; the gaps between them let the sky through
    p = [limb((0, 0, 0), (0, 0, 2.6), 0.2, 0.15, seg)]
    clumps = [((2.2, 0.6, 6.4), (1.7, 1.6, 1.1)), ((-1.9, 1.4, 6.8), (1.6, 1.6, 1.1)), ((0.4, -2.3, 6.6), (1.7, 1.6, 1.1)),
              ((-0.6, 0.0, 8.6), (1.8, 1.8, 1.1)), ((1.2, 1.9, 8.0), (1.3, 1.3, 0.9)), ((-2.1, -1.4, 7.8), (1.3, 1.3, 0.9))]
    clumps = clumps[:5] if lod == 'hi' else clumps[:4]
    for k, (c, r) in enumerate(clumps):
        if lod == 'hi':
            p.append(limb((0, 0, 2.4), (c[0] * 0.8, c[1] * 0.8, c[2] - 0.6), 0.1, 0.04, seg))
        p.append(crown(c, r, 2 if lod == 'hi' else 1, 21 + k, lobes=2.4, depth=0.14))
    TREES.append(tree('tree_airy_' + lod, p))

    # ---- conifer: four stacked tiers on a short trunk
    p = [limb((0, 0, 0), (0, 0, 2.2), 0.2, 0.12, seg)]
    tiers = [(1.6, 3.6, 2.9), (3.6, 3.2, 2.3), (5.6, 2.8, 1.7), (7.4, 2.6, 1.05)]
    for k, (z0, h, r) in enumerate(tiers):
        p.append(tier(z0, h, r, 12 if lod == 'hi' else 8, 31 + k))
    TREES.append(tree('tree_conifer_' + lod, p))

for o in list(bpy.data.objects):
    if o.type == 'MESH' and not o.name.startswith('tree_'):
        bpy.data.objects.remove(o)

bk.report(TREES)
if PREVIEW:
    import blkit as pv

    pv.studio(TREES)
    shots = []
    for o in TREES:
        for p_ in TREES:
            p_.hide_render = p_ is not o
        pv.camera('front', [o], lens=50)
        path = '%s/%s.png' % (PREVIEW, o.name)
        pv.render(path, label=o.name[5:], size=320)
        shots.append(path)
    for p_ in TREES:
        p_.hide_render = False
    pv.sheet(shots, PREVIEW + '/sheet.png', cols=4)
bk.export_glb(OUT, TREES)
