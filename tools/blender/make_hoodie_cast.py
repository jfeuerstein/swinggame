"""Dresses the hero's rig as the hoodie crew and exports the GLB.

    blender -b --python tools/blender/make_hoodie_cast.py -- <mannequin.glb> <out.glb> [--preview <dir>]

The input is the hero with the bare mannequin body (the build before this script: the swing set, the old
courier kit and hats are in it, and everything but the armature, its clips and the "Mannequin" mesh is
dropped).  The mannequin is cut up: its hands and neck stay as skin, the rest is replaced by clothes built
on its surface, so every piece deforms with the same bone weights and the animations need no changes.

Pieces (meshes; the game shows, hides and inks them by name):
  Body          hands, wrists and neck in the Skin material
  Head          a stylised head with ears; the face is a painted mask (Face material, uv in a 2x2 atlas)
  Hoodie        an oversized hoodie: a boxy body that drapes from the chest, baggy sleeves gathered into
                rib cuffs, a rib hem, a kangaroo pocket and a collar band
  Hood_Up       the hood worn up: round over the skull with a peak, open at the face, falling to the collar
  Hood_Down     the hood down: a soft roll lying on the upper back
  Cords         the two drawstrings with their tips (they hang from the hood's neck opening)
  Pants_Joggers baggy trousers gathered at the ankle      Pants_Jeans   straight legs with a turn-up
  Shoes         chunky high-top sneakers: upper, toe cap, collar, tongue and a thick sole
  Hair_*        hairstyles for the hood down: Curls, Locs, Bob, Puffs, Fade, Bun
  Fringe_*      what shows under a hood: Curls, Bangs
  Acc_Backpack  a backpack with straps          Acc_Phones   headphones round the neck
  Acc_Cap       a cap worn backwards            Acc_Glasses  round glasses

Materials (the game keys its colours on these names): Skin, Face, Hoodie, Rib, Lining, Cord, Pants, Shoe,
Sole, Hair, AccMain, AccDark, AccLight.  Every clothing mesh carries its rest-pose position in metres in two
uv sets: uv0 = (0.5 + x/2, z/2) and uv1 = (0.5 + y/2, region), so the game can paint stripes, panels and
prints that stay put while the body moves.  Region: .1 torso, .3 sleeve, .5 rib, .7 hood, .9 pocket.
Character space (Blender, Z up): forward = -Y, up = +Z, the character's right = -X.
"""
import bpy, bmesh, sys, math, os, random
from mathutils import Vector, Matrix
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]
PREVIEW = argv[argv.index('--preview') + 1] if '--preview' in argv else None
rnd = random.Random(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o.name != 'Mannequin':
        bpy.data.objects.remove(o, do_unlink=True)
body = bpy.data.objects['Mannequin']
arm.data.pose_position = 'REST'
bpy.context.view_layer.update()
COL = body.users_collection[0]

# ------------------------------------------------------------------ materials
MATS = {}
def mat(name, hexc):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    v = int(hexc[1:], 16)
    c = [((v >> s) & 255) / 255 for s in (16, 8, 0)]
    c = [x ** 2.2 for x in c]
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*c, 1)
    bsdf.inputs['Roughness'].default_value = 0.8
    m.diffuse_color = (*c, 1)
    MATS[name] = m
    return m
for n, h in [('Skin', '#b98a6a'), ('Face', '#b98a6a'), ('Hoodie', '#d9a531'), ('Rib', '#b8861f'), ('Lining', '#f1e6cf'), ('Cord', '#f1e6cf'),
             ('Pants', '#4b5a3a'), ('Shoe', '#f3eee2'), ('Sole', '#2b2f3a'), ('Hair', '#1b1612'), ('AccMain', '#2a8f87'), ('AccDark', '#1c2230'), ('AccLight', '#e8e3d6')]:
    mat(n, h)

# ------------------------------------------------------------------ the mannequin, measured in the rest pose
BW = body.matrix_world
gname = {g.index: g.name for g in body.vertex_groups}
def vclass(v):
    best = max(v.groups, key=lambda e: e.weight, default=None)
    n = gname[best.group] if best else ''
    for k, c in [('Head', 'head'), ('neck', 'neck'), ('hand', 'hand'), ('index', 'hand'), ('middle', 'hand'), ('ring', 'hand'), ('pinky', 'hand'), ('thumb', 'hand'),
                 ('upperarm', 'arm'), ('lowerarm', 'arm'), ('clavicle', 'torso'), ('spine', 'torso'), ('pelvis', 'torso'), ('thigh', 'leg'), ('calf', 'leg'), ('foot', 'foot'), ('ball', 'foot')]:
        if n.startswith(k): return c
    return 'none'
CL = [vclass(v) for v in body.data.vertices]
P = [BW @ v.co for v in body.data.vertices]
TREE = KDTree(len(P))
for i, p in enumerate(P): TREE.insert(p, i)
TREE.balance()


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def copy_of_body(name, keep_face):
    """A copy of the mannequin keeping only the faces keep_face(vertex indices) accepts (weights come along)."""
    me = body.data.copy(); me.name = name
    ob = bpy.data.objects.new(name, me)
    COL.objects.link(ob)
    ob.parent = arm; ob.matrix_world = BW.copy()
    for m in body.modifiers:
        if m.type == 'ARMATURE':
            mm = ob.modifiers.new('Armature', 'ARMATURE'); mm.object = arm
    bm = bmesh.new(); bm.from_mesh(me)
    dead = [f for f in bm.faces if not keep_face([v.index for v in f.verts])]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(me); bm.free()
    me.materials.clear()
    return ob


def subdivide(ob, levels=1):
    """Catmull-Clark in place (weights interpolate with it), keeping the armature binding."""
    for m in list(ob.modifiers): ob.modifiers.remove(m)
    sd = ob.modifiers.new('Sub', 'SUBSURF'); sd.levels = levels; sd.render_levels = levels
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_apply(modifier='Sub')
    mm = ob.modifiers.new('Armature', 'ARMATURE'); mm.object = arm


def bind(ob, weights):
    """weights: per vertex {bone: w}."""
    for g in list(ob.vertex_groups): ob.vertex_groups.remove(g)
    groups = {}
    for i, wd in enumerate(weights):
        tot = sum(wd.values()) or 1
        for b, w in wd.items():
            g = groups.get(b) or groups.setdefault(b, ob.vertex_groups.new(name=b))
            g.add([i], w / tot, 'REPLACE')
    ob.parent = arm
    if not any(m.type == 'ARMATURE' for m in ob.modifiers):
        mm = ob.modifiers.new('Armature', 'ARMATURE'); mm.object = arm


def weights_from_body(ob, k=3):
    """Each vertex takes the weights of the nearest body vertices (blended over k neighbours)."""
    out = []
    W = ob.matrix_world
    for v in ob.data.vertices:
        p = W @ v.co
        acc = {}
        hits = TREE.find_n(p, k)
        tot = 0
        for (q, i, d) in hits:
            wgt = 1.0 / (d + 0.01)
            tot += wgt
            for e in body.data.vertices[i].groups:
                if e.weight > 0.01:
                    nm = gname[e.group]; acc[nm] = acc.get(nm, 0) + e.weight * wgt
        top = sorted(acc.items(), key=lambda kv: -kv[1])[:4]
        out.append(dict(top))
    return out


def new_mesh_object(name, bm, material):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); COL.objects.link(ob)
    if material: me.materials.append(MATS[material] if isinstance(material, str) else material)
    return ob


def rest_uvs(ob, region_of=None):
    """uv0 = (0.5 + x/2, z/2), uv1 = (0.5 + y/2, region): rest-pose metres for the game's painted details."""
    me = ob.data
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    u0 = me.uv_layers.new(name='UVMap'); u1 = me.uv_layers.new(name='UVRest')
    W = ob.matrix_world
    for poly in me.polygons:
        reg = region_of(poly) if region_of else 0.1
        for li in poly.loop_indices:
            p = W @ me.vertices[me.loops[li].vertex_index].co
            u0.data[li].uv = (min(1, max(0, 0.5 + p.x / 2)), min(1, max(0, p.z / 2)))
            u1.data[li].uv = (min(1, max(0, 0.5 + p.y / 2)), reg)


def shade_smooth(ob):
    for p in ob.data.polygons: p.use_smooth = True


def orient(ob, ref=None, pick=None):
    """Face every surface outward.  The game draws its ink line as an inverted hull, so a face wound the wrong
    way shows as a blot of ink.  Windings are made consistent per connected island, then the island is turned
    so its normals point away from ref(centre) (default: the island's own centroid), judged on the faces pick()
    accepts.  A folded band (a hem turned up inside) keeps its fold."""
    W = ob.matrix_world
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    seen = set()
    for f0 in bm.faces:
        if f0.index in seen: continue
        isl, stack = [], [f0]; seen.add(f0.index)
        while stack:
            f = stack.pop(); isl.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen: seen.add(g.index); stack.append(g)
        c0 = sum((W @ f.calc_center_median() for f in isl), Vector()) / len(isl)
        score = 0.0
        for f in isl:
            c = W @ f.calc_center_median()
            if pick and not pick(c): continue
            r = ref(c) if ref else c0
            score += f.calc_area() * (1 if (W.to_3x3() @ f.normal).dot(c - r) > 0 else -1)
        if score < 0: bmesh.ops.reverse_faces(bm, faces=isl)
    bm.to_mesh(ob.data); bm.free()


def body_axis(c):
    """The nearest point on the body's centre line: the arm's axis for a sleeve (the T pose), else the torso's."""
    if abs(c.x) > 0.21 and c.z > 1.25: return Vector((c.x, 0.065, 1.441))
    if c.z < 0.95 and abs(c.x) > 0.02: return Vector((0.1 if c.x > 0 else -0.1, 0.0, c.z))    # a leg
    return Vector((0, 0.02, c.z))


# ------------------------------------------------------------------ Body: hands, wrists and neck
def is_skin(i):
    c = CL[i]
    return c in ('hand', 'neck') or (c == 'arm' and abs(P[i].x) > 0.655)
skin = copy_of_body('Body', lambda vs: all(is_skin(i) for i in vs))
skin.data.materials.append(MATS['Skin'])
shade_smooth(skin)

# ------------------------------------------------------------------ Hoodie
SLEEVE_END = 0.70
def in_hoodie(i):
    c, p = CL[i], P[i]
    if abs(p.x) < 0.115 and p.z > 1.462: return False          # the neck opening, cut clean for the collar band
    return c in ('torso', 'arm') and abs(p.x) < SLEEVE_END and p.z > 0.9
hood = copy_of_body('Hoodie', lambda vs: all(in_hoodie(i) for i in vs))
subdivide(hood, 1)
ARM_Y, ARM_Z = 0.065, 1.441          # the arm axis in the T pose


def _torso_profile():
    """Half width and front / back depth of the torso by height (2 cm rows), smoothed, with the hoodie's ease
    added and the drape below the chest (the cloth hangs from the chest instead of following the waist)."""
    rows = {}
    for i, p in enumerate(P):
        if CL[i] != 'torso' or abs(p.x) > 0.21: continue
        k = int(round(p.z / 0.02))
        a, bf, bb = rows.get(k, (0.0, 0.0, 0.0))
        rows[k] = (max(a, abs(p.x)), max(bf, -(p.y - 0.012)), max(bb, p.y - 0.012))
    ks = sorted(rows)
    sm = {}
    for k in range(ks[0], ks[-1] + 1):
        acc = [0.0, 0.0, 0.0]; wt = 0.0
        for j in range(k - 4, k + 5):
            if j in rows:
                w = 1.0 / (1 + abs(j - k))
                for c in range(3): acc[c] += rows[j][c] * w
                wt += w
        sm[k] = tuple(c / wt for c in acc) if wt else (0.15, 0.12, 0.12)
    chest = max(range(int(1.24 / 0.02), int(1.36 / 0.02) + 1), key=lambda k: sm.get(k, (0,))[0])
    ca, cbf, cbb = sm[chest]
    out = {}
    for k, (a, bf, bb) in sm.items():
        z = k * 0.02
        dr = smoothstep(1.3, 1.05, z)
        a = max(a, ca * (1 - 0.04 * dr)) if z < chest * 0.02 else a
        bf = max(bf, cbf * (1 - 0.02 * dr)) if z < chest * 0.02 else bf
        bb = max(bb, cbb * 0.96) if z < chest * 0.02 else bb
        full = 1.0 + 0.05 * smoothstep(1.05, 0.9, z)
        out[k] = ((a + 0.035) * full, (bf + 0.035) * full, (bb + 0.03) * full)
    return out
TORSO = _torso_profile()
def torso_at(z):
    k = z / 0.02; k0 = int(math.floor(k)); t = k - k0
    a = TORSO.get(k0) or TORSO[min(TORSO, key=lambda j: abs(j - k0))]
    b = TORSO.get(k0 + 1) or a
    return tuple(a[c] + (b[c] - a[c]) * t for c in range(3))


def chest_radius(ang):
    """Half-size of the chest section at z ~1.25 toward an angle (from +x, around z), for the drape."""
    return 0.155 + 0.02 * abs(math.cos(ang))


me = hood.data
bm = bmesh.new(); bm.from_mesh(me)
bm.verts.ensure_lookup_table()
bm.normal_update()
W = hood.matrix_world
for v in bm.verts:
    p = W @ v.co
    n = v.normal
    ax = abs(p.x)
    # every vertex gets both treatments, blended across the armpit so there is no seam between them
    ws = smoothstep(0.16, 0.27, ax) * smoothstep(1.26, 1.37, p.z)
    if True:
        # sleeve: baggy, gathered toward the cuff, scrunched in rings above it
        d = Vector((0, p.y - ARM_Y, p.z - ARM_Z))
        r = d.length or 1e-4
        k = 1.0 - smoothstep(0.5, SLEEVE_END, ax)
        extra = 0.012 + 0.03 * k * smoothstep(0.22, 0.4, ax) + 0.022 * (1 - smoothstep(0.2, 0.32, ax))
        scrunch = 0.006 * math.sin(ax * 95.0 + 1.3) * smoothstep(0.48, 0.56, ax) * (1 - smoothstep(0.64, 0.69, ax))
        sag = -0.012 * smoothstep(0.3, 0.55, ax) * (1 - smoothstep(0.6, 0.7, ax)) * max(0.0, -d.z / r)
        qs = p + d.normalized() * (extra + scrunch) + Vector((0, 0, sag))
    if True:
        # body: a smooth boxy section measured off the torso (so no muscle shows through), puffed off it, and
        # below the chest hanging straight down instead of following the waist
        A, BF, BB = torso_at(p.z)
        d = Vector((p.x, p.y - 0.012, 0))
        r = d.length or 1e-4
        ca, sa = d.x / r, d.y / r
        Bq = BF if sa < 0 else BB
        nexp = 2.7
        rr = 1.0 / ((abs(ca) / A) ** nexp + (abs(sa) / Bq) ** nexp) ** (1 / nexp)
        qt = Vector((ca * rr, 0.012 + sa * rr, p.z))
        # over the shoulders the section stops being a ring: there the fabric just lies on the body
        qn = p + n * 0.03
        qn.z += 0.008 * smoothstep(0.1, 0.2, abs(p.x))
        q = qt.lerp(qn, smoothstep(1.4, 1.47, p.z))
        # soft horizontal folds over the belly
        q += Vector((ca, sa, 0)) * (0.0025 * math.sin(p.z * 55.0 + p.x * 9.0) * smoothstep(1.12, 0.98, p.z))
    q = q.lerp(qs, ws)
    v.co = W.inverted() @ q
bm.to_mesh(me); bm.free()
# relax the result so it reads as fabric, not muscle
bm = bmesh.new(); bm.from_mesh(me)
inner = [v for v in bm.verts if not v.is_boundary]
for _ in range(6):
    bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
bm.to_mesh(me); bm.free()
me.materials.append(MATS['Hoodie']); me.materials.append(MATS['Rib'])


def ring_bands(ob, pick_loop, length, tighten, direction, mat_index=1, lip=0.012):
    """Grow a rib band out of the open boundary loops pick_loop(centre) accepts: `length` along `direction(centre)`,
    pulled in toward its own centre by `tighten`, then turned in at the end so the opening has thickness."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    bm.edges.ensure_lookup_table()
    W = ob.matrix_world; Wi = W.inverted()
    seen = set(); loops = []
    for e in bm.edges:
        if not e.is_boundary or e.index in seen: continue
        loop = [e]; seen.add(e.index)
        grow = True
        while grow:
            grow = False
            for v in (loop[-1].verts[0], loop[-1].verts[1]):
                for e2 in v.link_edges:
                    if e2.is_boundary and e2.index not in seen:
                        loop.append(e2); seen.add(e2.index); grow = True; break
                if grow: break
        loops.append(loop)
    for loop in loops:
        verts = list({v for e in loop for v in e.verts})
        cen = sum((W @ v.co for v in verts), Vector()) / len(verts)
        if not pick_loop(cen): continue
        dvec = direction(cen)
        ext = bmesh.ops.extrude_edge_only(bm, edges=loop)
        nv = [g for g in ext['geom'] if isinstance(g, bmesh.types.BMVert)]
        for v in nv:
            p = W @ v.co
            q = p + dvec * length
            q = cen + dvec * length + (q - cen - dvec * length) * (1 - tighten)
            v.co = Wi @ q
        for f in [g for g in ext['geom'] if isinstance(g, bmesh.types.BMFace)]: f.material_index = mat_index
        ne = [g for g in ext['geom'] if isinstance(g, bmesh.types.BMEdge) and all(v in nv for v in g.verts)]
        ext2 = bmesh.ops.extrude_edge_only(bm, edges=ne)
        nv2 = [g for g in ext2['geom'] if isinstance(g, bmesh.types.BMVert)]
        c2 = cen + dvec * length
        for v in nv2:
            p = W @ v.co
            v.co = Wi @ (c2 + (p - c2) * (1 - lip / max((p - c2).length, 1e-4)) - dvec * 0.004)
        for f in [g for g in ext2['geom'] if isinstance(g, bmesh.types.BMFace)]: f.material_index = mat_index
    bm.to_mesh(me); bm.free()


# cuffs at the wrists, the hem at the hips, a collar band at the neck
ring_bands(hood, lambda c: abs(c.x) > 0.6, 0.05, 0.28, lambda c: Vector((1 if c.x > 0 else -1, 0, 0)))
ring_bands(hood, lambda c: c.z < 1.0, 0.065, 0.1, lambda c: Vector((0, 0, -1)))


def neckline_to_collar(ob, rx=0.121, ry=0.106, cy=0.018, z0=1.448):
    """The loose chest stands proud of the collar, which left a gap to see into: pull the neck opening onto
    the collar's lower edge (just inside it), and ease the next two rows of the hoodie toward it."""
    W, Wi = ob.matrix_world, ob.matrix_world.inverted()
    bm = bmesh.new(); bm.from_mesh(ob.data)
    rim = [v for v in bm.verts if any(e.is_boundary for e in v.link_edges) and (W @ v.co).z > 1.38 and abs((W @ v.co).x) < 0.17]
    def target(p):
        a = math.atan2((p.y - cy) / ry, p.x / rx)
        return Vector((math.cos(a) * rx, cy + math.sin(a) * ry, z0 + 0.012 * max(0.0, math.sin(a))))
    ring, done = set(rim), set(rim)
    for v in rim: v.co = Wi @ target(W @ v.co)
    for k in (0.55, 0.22):
        ring = {e.other_vert(v) for v in ring for e in v.link_edges} - done
        for v in ring:
            p = W @ v.co
            if p.z < 1.33: continue
            t = target(p); t.z = min(p.z, t.z)
            v.co = Wi @ (p + (t - p) * k)
        done |= ring
    bm.to_mesh(ob.data); bm.free()
neckline_to_collar(hood)
# the hoodie keeps the body's outward winding; only the extruded hem and cuff bands can come out inside-out.
# Turn each band face outward: the band away from the body (or arm) axis, the rolled lip under it downward
# (hem) or out along the arm (cuffs)
def _bands_outward(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    flip = []
    for f in bm.faces:
        if f.material_index != 1: continue
        c, n = f.calc_center_median(), f.normal
        cuff = abs(c.x) > 0.6
        if cuff:
            want = Vector((1 if c.x > 0 else -1, 0, 0)) if abs(n.x) > 0.6 else Vector((0, c.y - 0.065, c.z - 1.441))
        else:
            want = Vector((0, 0, -1)) if abs(n.z) > 0.6 else Vector((c.x, c.y - 0.02, 0))
        if n.dot(want) < 0: flip.append(f)
    bmesh.ops.reverse_faces(bm, faces=flip)
    bm.to_mesh(ob.data); bm.free()
    print('bands: turned', len(flip), 'faces outward')
_bands_outward(hood)


def hoodie_region(poly):
    if poly.material_index == 1: return 0.5
    p = hood.matrix_world @ poly.center
    return 0.3 if abs(p.x) > 0.21 and p.z > 1.3 else 0.1
rest_uvs(hood, hoodie_region)
shade_smooth(hood)

# kangaroo pocket: a panel on the belly, standing just proud of the hoodie
def pocket():
    bm = bmesh.new()
    rows, cols = 6, 10
    pts = []
    zt, zb = 1.1, 0.95
    for j in range(rows + 1):
        z = zb + (zt - zb) * j / rows
        half = 0.105 + 0.03 * (1 - j / rows)           # wider at the bottom, the hand openings slope in
        row = []
        for i in range(cols + 1):
            x = -half + 2 * half * i / cols
            # find the hoodie surface in front of this point
            row.append(bm.verts.new((x, -0.5, z)))
        pts.append(row)
    for j in range(rows):
        for i in range(cols):
            # cut the hand openings: the top corners slope away
            bm.faces.new((pts[j][i], pts[j][i + 1], pts[j + 1][i + 1], pts[j + 1][i]))
    return bm
pk_bm = pocket()
# project onto the hoodie front
hood_tree = KDTree(len(hood.data.vertices))
for v in hood.data.vertices: hood_tree.insert(hood.matrix_world @ v.co, v.index)
hood_tree.balance()
front = [hood.matrix_world @ v.co for v in hood.data.vertices]
for v in pk_bm.verts:
    best = None
    for q in front:
        if abs(q.x - v.co.x) < 0.02 and abs(q.z - v.co.z) < 0.02 and q.y < 0 and (best is None or q.y < best): best = q.y
    v.co.y = (best if best is not None else -0.16) - 0.007
# slope the openings: drop the top outer corners
for v in pk_bm.verts:
    if abs(v.co.x) > 0.06 and v.co.z > 1.03:
        k = smoothstep(0.06, 0.13, abs(v.co.x))
        v.co.z -= 0.05 * k * smoothstep(1.03, 1.1, v.co.z)
pocket_ob = new_mesh_object('Pocket', pk_bm, 'Hoodie')
orient(pocket_ob, lambda c: Vector((c.x, 0.1, c.z)))
bmesh.ops.recalc_face_normals
rest_uvs(pocket_ob, lambda p: 0.9)
bind(pocket_ob, weights_from_body(pocket_ob))
shade_smooth(pocket_ob)

# collar: a rib band round the neck opening, standing up a little and turned in at the top
def collar():
    bm = bmesh.new()
    N = 28
    rings = []
    # outer face up the band, over the top, and turned in to hug the neck so no gap shows into the hoodie
    for (h, rx, ry, cy) in [(0.0, 0.119, 0.104, 0.018), (0.018, 0.112, 0.098, 0.022), (0.036, 0.104, 0.091, 0.026),
                            (0.040, 0.096, 0.084, 0.026), (0.030, 0.086, 0.076, 0.022), (0.018, 0.071, 0.066, 0.012),
                            (0.008, 0.058, 0.058, 0.004)]:
        ring = []
        for i in range(N):
            a = 2 * math.pi * i / N
            ring.append(bm.verts.new((math.cos(a) * rx, cy + math.sin(a) * ry, 1.452 + h + 0.012 * max(0.0, math.sin(a)))))
        rings.append(ring)
    for a in range(len(rings) - 1):
        for i in range(N):
            bm.faces.new((rings[a][i], rings[a][(i + 1) % N], rings[a + 1][(i + 1) % N], rings[a + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm
collar_ob = new_mesh_object('Collar', collar(), 'Rib')
orient(collar_ob, lambda c: Vector((0, 0.02, c.z)), pick=lambda c: math.hypot(c.x, c.y - 0.02) > 0.1)
rest_uvs(collar_ob, lambda p: 0.5)
bind(collar_ob, weights_from_body(collar_ob, k=4))
shade_smooth(collar_ob)

# ------------------------------------------------------------------ trousers
def in_legs(i):
    c, p = CL[i], P[i]
    return c in ('leg', 'torso') and p.z < 0.98 and p.z > 0.095
def make_pants(name, bag, cuff):
    ob = copy_of_body(name, lambda vs: all(in_legs(i) for i in vs))
    subdivide(ob, 1)
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me); bm.normal_update()
    W = ob.matrix_world
    for v in bm.verts:
        p = W @ v.co
        if p.z > 0.9:
            q = p + v.normal * 0.012
        else:
            side = 1 if p.x > 0 else -1
            cx, cy = 0.089 * side, 0.01
            d = Vector((p.x - cx, p.y - cy, 0)); r = d.length or 1e-4
            # straight from the thigh down: the cloth hangs off the widest part instead of hugging the calf
            hang = smoothstep(0.75, 0.35, p.z)
            target = max(r, 0.075 + bag)
            rr = r + 0.012 + (target - r) * hang * 0.85
            if cuff: rr = rr * (1 - 0.45 * smoothstep(0.2, 0.12, p.z))       # joggers gather at the ankle
            q = Vector((cx + d.x / r * rr, cy + d.y / r * rr, p.z))
            # folds: rings over the knee, a stack of creases above the ankle
            q += Vector((d.x / r, d.y / r, 0)) * (0.004 * math.sin(p.z * 80.0 + side) * smoothstep(0.3, 0.2, p.z) + 0.003 * math.sin(p.z * 45.0) * smoothstep(0.6, 0.5, p.z) * smoothstep(0.4, 0.5, p.z))
        v.co = W.inverted() @ q
    bm.to_mesh(me); bm.free()
    bm = bmesh.new(); bm.from_mesh(me)
    inner = [v for v in bm.verts if not v.is_boundary]
    for _ in range(4): bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(me); bm.free()
    me.materials.append(MATS['Pants']); me.materials.append(MATS['Pants'])
    ring_bands(ob, lambda c: c.z < 0.3, 0.035 if cuff else 0.03, 0.2 if cuff else -0.04, lambda c: Vector((0, 0, -1)), mat_index=1)
    rest_uvs(ob, lambda poly: 0.5 if poly.material_index == 1 else 0.1)
    shade_smooth(ob)
    return ob
pants_j = make_pants('Pants_Joggers', 0.01, True)
pants_s = make_pants('Pants_Jeans', 0.0, False)
for _p in (pants_j, pants_s): orient(_p, body_axis, pick=lambda c: 0.2 < c.z < 0.85)

# ------------------------------------------------------------------ sneakers
def footprint(t):
    """Half width of the sneaker at t (0 heel .. 1 toe)."""
    w = 0.047 + 0.019 * math.sin(min(1, t * 1.25) * math.pi * 0.8)
    if t > 0.82: w *= math.sqrt(max(0.05, 1 - ((t - 0.82) / 0.18) ** 2))
    if t < 0.08: w *= math.sqrt(max(0.3, 1 - ((0.08 - t) / 0.08) ** 2))
    return w
HEEL_Y, SHOE_L, SOLE_H = 0.105, 0.335, 0.036


def loft(rings_pts, cap0=True, cap1=True):
    bm = bmesh.new()
    rings = [[bm.verts.new(p) for p in r] for r in rings_pts]
    M = len(rings[0])
    for a in range(len(rings) - 1):
        for b in range(M):
            bm.faces.new((rings[a][b], rings[a][(b + 1) % M], rings[a + 1][(b + 1) % M], rings[a + 1][b]))
    if cap0: bm.faces.new(list(reversed(rings[0])))
    if cap1: bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def sneaker(side):
    """A chunky high-top: the upper lofted heel to toe over the sole, high at the ankle, low and round at the toe."""
    cx = 0.089 * side
    rings = []
    N = 16
    for i in range(N + 1):
        t = i / N
        y = HEEL_Y - t * SHOE_L
        w = footprint(t) * 0.96
        top = 0.19 - 0.12 * smoothstep(0.25, 0.62, t) - 0.035 * smoothstep(0.75, 1.0, t)
        ring = []
        M = 14
        for k in range(M):
            a = math.pi * k / (M - 1)                       # 0 .. pi across the top, outer side to inner side
            # a rounded box section: flat-ish sides, a domed top
            sx = math.cos(a); sz = max(0.0, math.sin(a))
            x = cx + w * (1.0 if sx > 0 else -1.0) * min(1.0, abs(sx) * 1.6) ** 0.8
            z = SOLE_H - 0.004 + (top - SOLE_H) * (sz ** 0.7)
            ring.append((x, y, z))
        rings.append(ring)
    return loft(rings)


def sole(side):
    """A thick cupsole under one foot, 3.6 cm tall with a rounded edge and a toe spring."""
    cx = 0.089 * side
    rings = []
    N = 16
    for i in range(N + 1):
        t = i / N
        y = HEEL_Y - t * SHOE_L
        w = footprint(t)
        lift = 0.012 * smoothstep(0.8, 1.0, t)
        ring = [(cx + dx * w, y, z + lift) for (dx, z) in [(-1.0, 0.0), (-1.05, 0.012), (-1.03, 0.03), (-0.96, SOLE_H), (0.96, SOLE_H), (1.03, 0.03), (1.05, 0.012), (1.0, 0.0)]]
        rings.append(ring)
    return loft(rings)


def merged(name, parts, material):
    bm = bmesh.new()
    for b in parts:
        tmp = bpy.data.meshes.new('t'); b.to_mesh(tmp); b.free(); bm.from_mesh(tmp); bpy.data.meshes.remove(tmp)
    return new_mesh_object(name, bm, material)


shoes = merged('Shoes', [sneaker(1), sneaker(-1)], 'Shoe')
sole_ob = merged('Soles', [sole(1), sole(-1)], 'Sole')
for ob in (shoes, sole_ob):
    orient(ob)
    bind(ob, weights_from_body(ob, k=4))
    shade_smooth(ob)
rest_uvs(shoes, lambda poly: 0.1)
rest_uvs(sole_ob, lambda poly: 0.5)

# ------------------------------------------------------------------ head
HEAD_C = Vector((0.0, -0.004, 1.70))
def head_mesh():
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=36, v_segments=26, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co
        front = max(0.0, -y); below = max(0.0, -z); back = max(0.0, y)
        sx, sy, sz = 0.081, 0.1, 0.118
        X = x * sx * (1 - 0.34 * smoothstep(0.05, 0.95, below))
        Y = y * sy * (1 - 0.42 * back * smoothstep(0.1, 0.9, below)) * (0.93 if y < 0 else 1.04)
        Z = z * sz * (1 + 0.12 * below)
        # a flatter face, a chin that comes forward, cheekbones
        Y -= 0.012 * front * smoothstep(0.55, 0.95, below)
        X *= 1 + 0.05 * front * math.exp(-((z + 0.05) / 0.2) ** 2)
        q = Vector((X, Y, Z))
        # nose: a ridge down the middle of the face, a ball at the tip
        nz = (z + 0.02)
        nose = math.exp(-(x / 0.12) ** 2) * math.exp(-((nz + 0.1) / 0.16) ** 2) * front
        q.y -= 0.022 * nose
        # brow, eye sockets, lips
        q.y -= 0.005 * front * math.exp(-(((z - 0.13) / 0.07) ** 2)) * (1 - math.exp(-(x / 0.12) ** 2) * 0.5)
        q.y += 0.006 * front * math.exp(-((abs(x) - 0.33) / 0.13) ** 2 - ((z - 0.05) / 0.09) ** 2)
        q.y -= 0.004 * front * math.exp(-(x / 0.2) ** 2 - ((z + 0.42) / 0.06) ** 2)
        v.co = HEAD_C + q
    # ears
    for side in (1, -1):
        e = bmesh.new()
        bmesh.ops.create_uvsphere(e, u_segments=10, v_segments=8, radius=1.0)
        for v in e.verts:
            x, y, z = v.co
            v.co = HEAD_C + Vector((side * (0.079 + 0.009 * (x * side + 1)), 0.006 + y * 0.018, -0.012 + z * 0.032))
        tmp = bpy.data.meshes.new('t'); e.to_mesh(tmp); e.free(); bm.from_mesh(tmp); bpy.data.meshes.remove(tmp)
    return bm
head_ob = new_mesh_object('Head', head_mesh(), 'Face')
# the face mask uv: an orthographic front projection into the first quarter of a 2x2 atlas; the back of the
# head maps to a blank corner, so the face never prints on it
me = head_ob.data
uv = me.uv_layers.new(name='UVMap')
FACE_W, FACE_Z0, FACE_H = 0.2, 1.56, 0.26
for poly in me.polygons:
    for li in poly.loop_indices:
        p = me.vertices[me.loops[li].vertex_index].co
        if p.y < 0.02:
            uv.data[li].uv = (0.25 + p.x / FACE_W * 0.5, (p.z - FACE_Z0) / FACE_H * 0.5)
        else:
            uv.data[li].uv = (0.005, 0.005)
# weights: the skull on the head bone, the bottom blending into the neck
hw = []
for v in me.vertices:
    p = v.co
    k = smoothstep(1.6, 1.64, p.z)
    hw.append({'Head': k, 'neck_01': 1 - k} if k < 1 else {'Head': 1.0})
bind(head_ob, hw)
shade_smooth(head_ob)

# ------------------------------------------------------------------ shared shapes for everything on the head
def latlong(center, radii, nu=32, nv=20, phi_max=math.pi, keep=None, bottom=None):
    """A lat-long grid: phi from the crown (0) down, theta round from the front (-y).  keep(pos, phi, theta)
    drops faces whose centre it rejects; bottom(phi, theta, pos) can move the last rows (a drape)."""
    bm = bmesh.new()
    grid = []
    for j in range(nv + 1):
        phi = phi_max * j / nv
        row = []
        for i in range(nu):
            th = 2 * math.pi * i / nu
            x = radii[0] * math.sin(phi) * math.sin(th)
            y = -radii[1] * math.sin(phi) * math.cos(th)
            z = radii[2] * math.cos(phi)
            pos = Vector(center) + Vector((x, y, z))
            if bottom: pos = bottom(phi, th, pos)
            row.append(bm.verts.new(pos))
        grid.append(row)
    for j in range(nv):
        for i in range(nu):
            q = (grid[j][i], grid[j][(i + 1) % nu], grid[j + 1][(i + 1) % nu], grid[j + 1][i])
            c = sum((v.co for v in q), Vector()) / 4
            th = 2 * math.pi * (i + 0.5) / nu
            if keep is None or keep(c, phi_max * (j + 0.5) / nv, th):
                if len(set(q)) == 4:
                    try: bm.faces.new(q)
                    except ValueError: pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def thicken(ob, t, inner_mat=None, rim_mat=None):
    """Give a single sheet a thickness; the inside and the rim can take their own material."""
    mod = ob.modifiers.new('Solid', 'SOLIDIFY'); mod.thickness = t; mod.offset = -1; mod.use_rim = True
    if inner_mat:
        ob.data.materials.append(MATS[inner_mat]); mod.material_offset = 1; mod.material_offset_rim = 1
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_apply(modifier='Solid')


def head_weights(ob, top=1.64, low=1.55):
    out = []
    for v in ob.data.vertices:
        z = (ob.matrix_world @ v.co).z
        k = smoothstep(low, top, z)
        if k >= 1: out.append({'Head': 1.0})
        else:
            m = smoothstep(1.46, 1.53, z)
            out.append({k_: w for k_, w in (('Head', k), ('neck_01', (1 - k) * m), ('spine_03', (1 - k) * (1 - m))) if w > 0.001})
    return out


def rigid(ob, bone):
    bind(ob, [{bone: 1.0} for _ in ob.data.vertices])


def merge_bms(parts):
    bm = bmesh.new()
    for b in parts:
        tmp = bpy.data.meshes.new('t'); b.to_mesh(tmp); b.free(); bm.from_mesh(tmp); bpy.data.meshes.remove(tmp)
    return bm


def blob(center, radii, sub=1):
    b = bmesh.new()
    bmesh.ops.create_icosphere(b, subdivisions=sub, radius=1.0)
    for v in b.verts: v.co = Vector(center) + Vector((v.co.x * radii[0], v.co.y * radii[1], v.co.z * radii[2]))
    return b


def tube(path, radius, sides=8, taper=1.0, cap=True):
    """A tube along a list of points, radius tapering to radius*taper at the end."""
    b = bmesh.new()
    rings = []
    for k, p in enumerate(path):
        p = Vector(p)
        t = (Vector(path[min(k + 1, len(path) - 1)]) - Vector(path[max(k - 1, 0)])).normalized()
        a = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        u = t.cross(a).normalized(); w = t.cross(u)
        r = radius * (1 + (taper - 1) * k / max(1, len(path) - 1))
        rings.append([b.verts.new(p + (u * math.cos(2 * math.pi * i / sides) + w * math.sin(2 * math.pi * i / sides)) * r) for i in range(sides)])
    for a_ in range(len(rings) - 1):
        for i in range(sides):
            b.faces.new((rings[a_][i], rings[a_][(i + 1) % sides], rings[a_ + 1][(i + 1) % sides], rings[a_ + 1][i]))
    if cap:
        b.faces.new(list(reversed(rings[0]))); b.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    return b


# ------------------------------------------------------------------ the hood, up
FACE_OPEN = lambda c: (c.x / 0.088) ** 2 + ((c.z - 1.664) / 0.13) ** 2 < 1.0 and c.y < 0.0
HOOD_C, HOOD_R, HOOD_PHI = (0, 0.02, 1.705), (0.126, 0.142, 0.148), math.radians(165)
HOOD_ZMIN = HOOD_C[2] + HOOD_R[2] * math.cos(HOOD_PHI)
def hood_bottom(phi, th, pos):
    # below the jaw the hood falls to the collar: the last rows stretch down to it, blending toward the collar
    # ellipse, and the back hangs fuller, the way the cloth bunches behind the neck
    z0, z1 = 1.63, 1.466
    back = max(0.0, -math.cos(th))
    pos = pos + Vector((0, 0.012 * back, 0)) * smoothstep(1.75, 1.6, pos.z)
    if pos.z >= z0: return pos
    k = (z0 - pos.z) / (z0 - HOOD_ZMIN)
    cx, cy = 0.12 * math.sin(th), 0.018 - 0.106 * math.cos(th)
    tgt = Vector((cx * (1 + 0.12 * back), cy + 0.035 * back, z1))
    q = Vector((pos.x, pos.y, z0 - k * (z0 - z1)))
    q.x += (tgt.x - q.x) * smoothstep(0, 1, k); q.y += (tgt.y - q.y) * smoothstep(0, 1, k)
    return q
hood_up = new_mesh_object('Hood_Up', latlong(HOOD_C, HOOD_R, nu=36, nv=24, phi_max=HOOD_PHI,
                                              keep=lambda c, ph, th: not FACE_OPEN(c), bottom=hood_bottom), 'Hoodie')
# the opening was cut along grid lines, so its edge steps: slide each rim vertex onto the oval (in x and z;
# the shell is nearly flat across the face so y can stay), then relax the rim along itself
def _snap_face_rim(ob, ax=0.088, az=0.13, zc=1.664):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    rim = [v for v in bm.verts if v.co.y < 0.0 and v.co.z > 1.5 and any(e.is_boundary for e in v.link_edges)]
    for v in rim:
        dx, dz = v.co.x / ax, (v.co.z - zc) / az
        r = math.hypot(dx, dz)
        if r > 1e-6:
            v.co.x, v.co.z = v.co.x / r, zc + (v.co.z - zc) / r
    for _ in range(3):
        moved = {}
        for v in rim:
            nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(nb) == 2: moved[v] = (v.co + nb[0].co + nb[1].co) / 3
        for v, c in moved.items(): v.co = c
    bm.to_mesh(ob.data); bm.free()
_snap_face_rim(hood_up)
# a peak where the two halves of the hood are sewn together
for v in hood_up.data.vertices:
    p = v.co
    if p.y < 0.0 and p.z > 1.75:
        v.co.y -= 0.014 * math.exp(-(p.x / 0.03) ** 2) * smoothstep(1.75, 1.83, p.z)
        v.co.z += 0.008 * math.exp(-(p.x / 0.03) ** 2) * smoothstep(1.78, 1.84, p.z) * (1 if p.y < -0.05 else 0.5)
orient(hood_up, lambda c: Vector(HOOD_C), pick=lambda c: c.z > 1.6)
thicken(hood_up, 0.012, inner_mat='Lining')
rest_uvs(hood_up, lambda poly: 0.7)
bind(hood_up, head_weights(hood_up))
shade_smooth(hood_up)

# ------------------------------------------------------------------ the hood, down: a soft roll on the upper back
def hood_roll():
    # the hood lying on the back, and its rim bunched round the neck, crossing in a shallow V at the front
    b = blob((0, 0.135, 1.425), (0.125, 0.05, 0.075), sub=3)
    for v in b.verts:
        p = v.co
        # flat where it lies on the back, a crease along the middle, the top tucked to the collar
        if p.y < 0.115: p.y = 0.115 + (p.y - 0.115) * 0.25
        p.y += 0.008 * math.exp(-(p.x / 0.02) ** 2) * (1 if p.z < 1.43 else 0)
        p.z -= 0.01 * (abs(p.x) / 0.125) ** 2
    path, radii = [], []
    for k in range(25):
        a = math.radians(-150 + 300 * k / 24)          # 0 at the back of the neck
        f = smoothstep(105, 150, abs(math.degrees(a)))
        path.append((math.sin(a) * 0.122 * (1 - 0.45 * f), 0.02 + math.cos(a) * 0.108, 1.478 - 0.065 * f))
    rim = tube(path, 0.03, sides=10, taper=1.0, cap=True)
    for v in rim.verts:
        # thicker at the back, thinner where the two sides cross
        d = min(((v.co - Vector(q)).length, i) for i, q in enumerate(path))[1]
        a = abs(-150 + 300 * d / 24)
        k = 1.15 - 0.45 * smoothstep(60, 150, a)
        c = Vector(path[d]); v.co = c + (v.co - c) * k
    for f in b.faces:
        c = f.calc_center_median()
        if c.z > 1.47 and c.y < 0.15: f.material_index = 1      # the lining shows along the top edge of the roll
    return merge_bms([b, rim])
hood_down = new_mesh_object('Hood_Down', hood_roll(), 'Hoodie')
hood_down.data.materials.append(MATS['Lining'])
rest_uvs(hood_down, lambda poly: 0.7)
bind(hood_down, weights_from_body(hood_down, k=4))
shade_smooth(hood_down)

# ------------------------------------------------------------------ drawstrings
cords = []
for side in (1, -1):
    x0 = 0.035 * side
    fy = lambda z: 0.012 - torso_at(z)[1] - 0.007            # just proud of the hoodie's front
    path = [(x0, -0.1, 1.47), (x0 * 1.05, fy(1.42) + 0.01, 1.43)] + [(x0 * (1.1 + 0.02 * k), fy(z), z) for k, z in enumerate([1.39, 1.35, 1.31, 1.27, 1.24])]
    cords.append(tube(path, 0.0055, sides=6))
    cords.append(tube([(x0 * 1.2, fy(1.245), 1.245), (x0 * 1.2, fy(1.215), 1.212)], 0.0075, sides=6))
cords_ob = new_mesh_object('Cords', merge_bms(cords), 'Cord')
rest_uvs(cords_ob, lambda poly: 0.5)
bind(cords_ob, weights_from_body(cords_ob, k=4))
shade_smooth(cords_ob)

# ------------------------------------------------------------------ hair
SCALP_C, SCALP_R = Vector((0, 0.006, 1.705)), (0.086, 0.104, 0.122)
def hairline_z(th):
    a = abs(((th + math.pi) % (2 * math.pi)) - math.pi)          # 0 at the front, pi at the back
    return 1.775 - 0.06 * smoothstep(0.0, 1.57, a) - 0.1 * smoothstep(1.57, 3.14, a)
def scalp(offset, lift_top=0.0, nu=32, nv=16, phi_max=math.radians(125)):
    def bottom(phi, th, pos):
        d = pos - SCALP_C
        k = smoothstep(1.7, 1.83, pos.z)
        return pos + d.normalized() * (offset + lift_top * k)
    return latlong(SCALP_C, SCALP_R, nu=nu, nv=nv, phi_max=phi_max, keep=lambda c, ph, th: c.z > hairline_z(th) - 0.005, bottom=bottom)
def surface_points(n, zmin_fn, offset, seed):
    """n points spread over the scalp above the hairline (a golden-angle spiral), pushed out by offset."""
    r = random.Random(seed); out = []
    for k in range(n * 3):
        if len(out) >= n: break
        zz = 1 - 2 * (k + 0.5) / (n * 3)
        th = k * 2.399963
        rr = math.sqrt(max(0, 1 - zz * zz))
        d = Vector((rr * math.sin(th), -rr * math.cos(th), zz))
        pos = SCALP_C + Vector((d.x * SCALP_R[0], d.y * SCALP_R[1], d.z * SCALP_R[2]))
        if pos.z < zmin_fn(math.atan2(d.x, -d.y)): continue
        out.append(pos + d.normalized() * (offset + r.uniform(-0.004, 0.004)))
    return out
HAIR = {}
# curls: a cap of tight curls
curls = [scalp(0.01)] + [blob(p, (r_, r_, r_), sub=1) for p in surface_points(46, hairline_z, 0.018, 1) for r_ in [random.Random(int(p.x * 1e4)).uniform(0.022, 0.03)]]
HAIR['Hair_Curls'] = merge_bms(curls)
# locs: a cap and locs falling to the shoulders
locs = [scalp(0.012)]
for k in range(14):
    th = math.pi * (0.32 + 1.36 * k / 13)                   # round the sides and back
    d = Vector((math.sin(th), -math.cos(th), 0))
    root = SCALP_C + Vector((d.x * SCALP_R[0] * 0.95, d.y * SCALP_R[1] * 0.95, 0.07))
    path = [root + d * 0.012 * j + Vector((0, 0, -0.045 * j)) for j in range(6)]
    locs.append(tube([tuple(p) for p in path], 0.011, sides=6, taper=0.7))
HAIR['Hair_Locs'] = merge_bms(locs)
# bob: a straight cut at the jaw with a fringe across the forehead
HAIR['Hair_Bob'] = latlong((0, 0.01, 1.705), (0.1, 0.118, 0.134), nu=32, nv=18, phi_max=math.radians(140),
                           keep=lambda c, ph, th: c.z > 1.6 and not ((c.x / 0.07) ** 2 + ((c.z - 1.665) / 0.1) ** 2 < 1.0 and c.y < 0) )
# puffs: a close cap and two big puffs on top
HAIR['Hair_Puffs'] = merge_bms([scalp(0.006), blob((0.072, 0.02, 1.83), (0.062, 0.058, 0.058), sub=2), blob((-0.072, 0.02, 1.83), (0.062, 0.058, 0.058), sub=2)])
# fade: volume on top, tight at the sides
HAIR['Hair_Fade'] = scalp(0.003, lift_top=0.024)
# bun: a cap and a bun on the crown
HAIR['Hair_Bun'] = merge_bms([scalp(0.008), blob((0, 0.06, 1.85), (0.05, 0.048, 0.044), sub=2)])
# under a hood: what peeks out of the opening
def _rim_z(x): return 1.664 + 0.13 * math.sqrt(max(0.0, 1 - (x / 0.088) ** 2))
HAIR['Fringe_Curls'] = merge_bms([blob((x, -0.088 + 0.025 * (abs(x) / 0.045) ** 2, _rim_z(x) - 0.016 - 0.006 * random.Random(k).random()), (0.016, 0.014, 0.015), sub=1)
                                  for k, x in enumerate([-0.045, -0.03, -0.015, 0.0, 0.015, 0.03, 0.045])])
HAIR['Fringe_Bangs'] = latlong((0, 0.006, 1.705), (0.094, 0.112, 0.128), nu=32, nv=12, phi_max=math.radians(80),
                               keep=lambda c, ph, th: c.y < -0.035 and c.z > 1.745 and abs(c.x) < 0.07)
for name, b in HAIR.items():
    ob = new_mesh_object(name, b, 'Hair')
    if name == 'Hair_Bob' or name == 'Fringe_Bangs':
        orient(ob, lambda c: Vector(HEAD_C)); thicken(ob, 0.008)
    rigid(ob, 'Head')
    shade_smooth(ob)

# ------------------------------------------------------------------ accessories
def rbox(center, size, bevel=0.02, seg=3):
    b = bmesh.new()
    bmesh.ops.create_cube(b, size=1.0)
    for v in b.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector(center)
    bmesh.ops.bevel(b, geom=list(b.edges), offset=bevel, segments=seg, affect='EDGES', profile=0.5)
    return b
# backpack: the bag, a front pocket and two shoulder straps
back_y = 0.012 + torso_at(1.2)[2]
pack = rbox((0, back_y + 0.075, 1.21), (0.27, 0.13, 0.36), bevel=0.035)
pocket_b = rbox((0, back_y + 0.145, 1.14), (0.2, 0.03, 0.15), bevel=0.012, seg=2)
straps = []
for side in (1, -1):
    x = 0.075 * side
    tz = 1.385
    fy = lambda z: 0.012 - torso_at(z)[1] - 0.012
    path = [(x, back_y + 0.02, tz), (x * 1.15, 0.07, 1.5), (x * 1.25, -0.05, 1.49), (x * 1.3, fy(1.42), 1.42), (x * 1.35, fy(1.33), 1.33), (x * 1.45, fy(1.24), 1.24), (x * 1.9, fy(1.16) + 0.04, 1.15), (x * 2.2, 0.06, 1.13)]
    straps.append(tube(path, 0.016, sides=6, cap=False))
pk = new_mesh_object('Acc_Backpack', merge_bms([pack, pocket_b]), 'AccMain')
st = new_mesh_object('Acc_Straps', merge_bms(straps), 'AccDark')
for v in st.data.vertices:                        # flatten the tubes into webbing
    pass
orient(st)
rigid(pk, 'spine_03'); bind(st, weights_from_body(st, k=4))
for o in (pk, st): shade_smooth(o)
# headphones round the neck: two cups and the band behind
cups = []
for side in (1, -1):
    c = tube([(0.072 * side, 0.004, 1.5), (0.1 * side, 0.004, 1.5)], 0.038, sides=14)
    cups.append(c)
band = tube([(0.09 * math.cos(a), 0.004 + 0.085 * math.sin(a), 1.52 + 0.02 * math.sin(a)) for a in [i * math.pi / 10 for i in range(11)]], 0.009, sides=6)
ph = new_mesh_object('Acc_Phones', merge_bms(cups + [band]), 'AccMain')
ph.data.materials.append(MATS['AccDark'])
for poly in ph.data.polygons:
    if abs(poly.center.x) > 0.095: poly.material_index = 1
bind(ph, [{'neck_01': 0.6, 'spine_03': 0.4} for _ in ph.data.vertices])
shade_smooth(ph)
# cap worn backwards: the crown and a brim at the back
crown = latlong((0, 0.006, 1.708), (0.094, 0.11, 0.128), nu=28, nv=10, phi_max=math.radians(78), keep=lambda c, ph, th: True)
brim = bmesh.new()
bv = []
for i in range(9):
    a = math.pi * (0.25 + 0.5 * i / 8)
    bv.append((brim.verts.new((0.075 * math.cos(a), 0.09 + 0.0 * math.sin(a), 1.755)), brim.verts.new((0.09 * math.cos(a), 0.09 + 0.085 * math.sin(a), 1.735))))
for i in range(8):
    brim.faces.new((bv[i][0], bv[i + 1][0], bv[i + 1][1], bv[i][1]))
cap_ob = new_mesh_object('Acc_Cap', merge_bms([crown, brim]), 'AccMain')
orient(cap_ob, lambda c: Vector(HEAD_C)); thicken(cap_ob, 0.006)
rigid(cap_ob, 'Head'); shade_smooth(cap_ob)
# round glasses
gl = []
for side in (1, -1):
    ring = [(0.031 * side + 0.017 * math.cos(2 * math.pi * k / 16), -0.104, 1.702 + 0.016 * math.sin(2 * math.pi * k / 16)) for k in range(17)]
    gl.append(tube(ring, 0.0024, sides=5, cap=False))
    gl.append(tube([(0.048 * side, -0.104, 1.706), (0.083 * side, -0.07, 1.708), (0.086 * side, 0.03, 1.7)], 0.0022, sides=5))
gl.append(tube([(-0.014, -0.106, 1.706), (0.0, -0.109, 1.709), (0.014, -0.106, 1.706)], 0.0022, sides=5))
gl_ob = new_mesh_object('Acc_Glasses', merge_bms(gl), 'AccDark')
rigid(gl_ob, 'Head'); shade_smooth(gl_ob)

# ------------------------------------------------------------------ the face atlas: four faces in a 2x2 grid
# R = ink (brows, lash lines, pupils, nostrils, mouth, freckles), G = the whites of the eyes, B = the iris
import numpy as np
FS = 256
def face_tile(kind):
    j, i = np.mgrid[0:FS, 0:FS]
    x = ((i + 0.5) / FS - 0.5) * FACE_W
    z = FACE_Z0 + (j + 0.5) / FS * FACE_H
    R = np.zeros((FS, FS)); G = np.zeros((FS, FS)); Bc = np.zeros((FS, FS))
    def aa(d, w=0.0007): return np.clip(0.5 - d / w, 0, 1)
    EZ, EX = 1.703, 0.031
    eye_w = [0.0125, 0.0135, 0.0125, 0.012][kind]; eye_h = [0.0058, 0.0072, 0.0042, 0.006][kind]
    for side in (1, -1):
        ex = EX * side
        dx, dz = (x - ex) / eye_w, (z - EZ) / eye_h
        inside = dx ** 2 + dz ** 2
        G = np.maximum(G, aa((np.sqrt(inside) - 1) * eye_h))
        ir = np.sqrt((x - ex + 0.0012 * side) ** 2 + (z - EZ - 0.0005) ** 2)
        Bc = np.maximum(Bc, aa(ir - 0.0052) * (inside < 1.05))
        R = np.maximum(R, aa(ir - 0.0026) * (inside < 1.05))
        # upper lash line: a thick stroke along the top of the eye, flicked out at the corner
        top = EZ + eye_h * np.sqrt(np.clip(1 - dx ** 2, 0, 1))
        lash = aa(np.abs(z - top - 0.0008) - 0.0014) * (np.abs(dx) < 1.15)
        flick = aa(np.abs(z - (EZ + eye_h * 0.4 + (x * side - EX - eye_w) * 0.5)) - 0.0011) * ((x * side - EX) > eye_w * 0.8) * ((x * side - EX) < eye_w * 1.35)
        R = np.maximum(R, np.maximum(lash, flick))
        # brows
        by = [1.7215, 1.7255, 1.718, 1.7225][kind]
        arch = [0.0015, 0.004, -0.0006, 0.0025][kind]
        thick = [0.0032, 0.0026, 0.0036, 0.0024][kind]
        bx = (x - ex) / 0.016
        bz = by + arch * (1 - bx ** 2) - (0.0015 * side * (x - ex) / 0.016 if kind == 2 else 0)
        brow = aa(np.abs(z - bz) - thick * (1 - 0.45 * np.clip(bx * side, 0, 1))) * (np.abs(bx) < 1.0)
        R = np.maximum(R, brow)
        # nostrils
        R = np.maximum(R, 0.55 * aa(np.sqrt((x - 0.0065 * side) ** 2 + ((z - 1.664) * 1.6) ** 2) - 0.0021))
    # mouth
    mw = [0.013, 0.016, 0.012, 0.015][kind]
    smile = [0.0016, 0.0034, 0.0, 0.0028][kind]
    mx = x / mw
    mz = 1.637 + smile * mx ** 2 + (0.0018 * mx if kind == 2 else 0)
    R = np.maximum(R, 0.85 * aa(np.abs(z - mz) - 0.0011) * (np.abs(mx) < 1.0))
    # freckles across the nose and cheeks
    if kind == 3:
        rng = np.random.default_rng(3)
        for _ in range(26):
            fx = rng.uniform(-0.045, 0.045); fz = rng.uniform(1.668, 1.688)
            if abs(fx) < 0.008 and fz < 1.672: continue
            R = np.maximum(R, 0.38 * aa(np.sqrt((x - fx) ** 2 + (z - fz) ** 2) - 0.0011))
    return np.clip(R, 0, 1), np.clip(G, 0, 1), np.clip(Bc, 0, 1)
atlas = np.zeros((FS * 2, FS * 2, 4)); atlas[..., 3] = 1
for k in range(4):
    R, G, Bc = face_tile(k)
    ox, oy = (k % 2) * FS, (k // 2) * FS
    atlas[oy:oy + FS, ox:ox + FS, 0] = R; atlas[oy:oy + FS, ox:ox + FS, 1] = G; atlas[oy:oy + FS, ox:ox + FS, 2] = Bc
img = bpy.data.images.new('FaceMask', FS * 2, FS * 2, alpha=False)
img.colorspace_settings.name = 'Non-Color'
img.pixels.foreach_set(atlas.astype(np.float32).ravel())
img.file_format = 'PNG'
img.pack()
fm = MATS['Face']
nt = fm.node_tree
tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img; tex.interpolation = 'Linear'
nt.links.new(tex.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])

# ------------------------------------------------------------------ budget: the big skinned pieces are subdivided
# for their shape; collapse them back down so a whole outfit draws in about 22k triangles on a phone
def decimate(ob, ratio):
    m = ob.modifiers.new('Dec', 'DECIMATE'); m.ratio = ratio
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_move_to_index(modifier='Dec', index=0)
        bpy.ops.object.modifier_apply(modifier='Dec')
for _name, _r in (('Body', 0.42), ('Hoodie', 0.5), ('Pants_Jeans', 0.5), ('Pants_Joggers', 0.5), ('Hood_Up', 0.6), ('Hair_Bob', 0.6)):
    decimate(bpy.data.objects[_name], _r)

# ------------------------------------------------------------------ the mannequin itself goes
bpy.data.objects.remove(body, do_unlink=True)

for o in bpy.data.objects:
    if o.type == 'MESH': print('mesh', o.name, len(o.data.polygons), 'faces', [m.name for m in o.data.materials])
if PREVIEW:
    import blkit as bk
    os.makedirs(PREVIEW, exist_ok=True)
    # previews only: paint the mask over skin the way the game's shader does (the export keeps the plain link)
    skin_rgba = tuple(MATS['Skin'].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value)
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex.outputs['Color'], sep.inputs['Color'])
    m1 = nt.nodes.new('ShaderNodeMix'); m1.data_type = 'RGBA'; m1.inputs['A'].default_value = skin_rgba; m1.inputs['B'].default_value = (0.92, 0.9, 0.86, 1)
    nt.links.new(sep.outputs['Green'], m1.inputs['Factor'])
    m2 = nt.nodes.new('ShaderNodeMix'); m2.data_type = 'RGBA'; m2.inputs['B'].default_value = (0.25, 0.14, 0.07, 1)
    nt.links.new(m1.outputs['Result'], m2.inputs['A']); nt.links.new(sep.outputs['Blue'], m2.inputs['Factor'])
    m3 = nt.nodes.new('ShaderNodeMix'); m3.data_type = 'RGBA'; m3.inputs['B'].default_value = (0.05, 0.04, 0.04, 1)
    nt.links.new(m2.outputs['Result'], m3.inputs['A']); nt.links.new(sep.outputs['Red'], m3.inputs['Factor'])
    nt.links.new(m3.outputs['Result'], nt.nodes['Principled BSDF'].inputs['Base Color'])
    LOOKS = [('Hood_Up', 'Fringe_Curls', 'Pants_Joggers', ('Acc_Backpack', 'Acc_Straps')),
             ('Hood_Down', 'Hair_Bob', 'Pants_Jeans', ('Acc_Phones',)),
             ('Hood_Down', 'Hair_Locs', 'Pants_Joggers', ('Acc_Glasses',)),
             ('Hood_Up', 'Fringe_Bangs', 'Pants_Jeans', ()),
             ('Hood_Down', 'Hair_Fade', 'Pants_Joggers', ('Acc_Cap', 'Acc_Backpack', 'Acc_Straps')),
             ('Hood_Down', 'Hair_Puffs', 'Pants_Jeans', ()),
             ('Hood_Down', 'Hair_Curls', 'Pants_Joggers', ('Acc_Phones',)),
             ('Hood_Down', 'Hair_Bun', 'Pants_Jeans', ('Acc_Glasses',))]
    OPTIONAL = lambda n: n.startswith(('Hair_', 'Fringe_', 'Hood_', 'Pants_', 'Acc_'))
    def wear(look):
        hood, hair, pants, acc = look
        for o in bpy.data.objects:
            if o.type == 'MESH' and OPTIONAL(o.name): o.hide_render = o.name not in (hood, hair, pants) + tuple(acc)
    wear(LOOKS[0])
    bk.render_views(PREVIEW + '/rest', views=('front', 'right', 'three_quarter', 'back'), size=512, lighting='neutral')
    bk.pose_sheet(PREVIEW + '/poses.png', [('rest', None), ('Swing_R', 8), ('Jog_Fwd_Loop', 10), ('Roll', 14), ('Air_Fall_Loop', 6), ('Idle_Loop', 20)], view='three_quarter')
    cells = []
    bk.rest_pose(False); bk.set_clip('Idle_Loop', quiet=True); bpy.context.scene.frame_set(20)
    bk.world('#8a8f99', 0.9); bk.sun(3.0, elevation=40, azimuth=-30)
    for k, look in enumerate(LOOKS):
        wear(look)
        heads = [o for o in bpy.data.objects if o.type == 'MESH' and not o.hide_render and (o.name in ('Head', 'Collar') or OPTIONAL(o.name) and not o.name.startswith('Pants_'))]
        bk.camera((-0.55, -1, 0.15), [o for o in heads if o.name.startswith(('Head', 'Hood', 'Hair', 'Fringe', 'Acc_Cap', 'Acc_Glasses', 'Acc_Phones'))], lens=85, margin=1.35)
        p = f'{PREVIEW}/look{k}.png'; bk.render(p, label=' + '.join((look[0], look[1]) + tuple(look[3])), engine='CYCLES', size=320)
        cells.append(p)
    bk.sheet(cells, PREVIEW + '/looks.png', cols=4)
    nt.links.new(tex.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])

# Blender 5 samples every clip through the rig's action slot, and a rig that has never had an action bound
# exports all 27 clips as the rest pose: bind one before exporting (the preview above happens to do this too)
import blkit as bk
bk.rest_pose(False); bk.set_clip('Idle_Loop', quiet=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=True, export_skins=True, export_yup=True,
                          export_texcoords=True, export_normals=True, export_apply=False)
print('wrote', OUT)
