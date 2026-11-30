"""Models the courier kit onto the hero in Blender and exports the GLB.

    blender -b --python tools/blender/make_courier_kit.py -- <in.glb> <out.glb> [--preview <dir>]

Adds four skinned meshes on the existing rig, each fitted to the body it sits on:
  Kit_Bag      canvas messenger bag behind the right hip: rounded body, flap with an ink hem,
               buckle strap, brass buckle and strap tabs  (rigid on the pelvis)
  Kit_Strap    cross-body strap from the bag, up across the chest, over the left shoulder
               and back down across the back, laid on the body surface  (weights copied from the body)
  Kit_Goggles  goggles pushed up on the head: band, two lens cups with brass rims and a bridge  (rigid on the head)
  Kit_Scarf    a wrap round the neck, a knot at the back and a tail that hangs on a chain of
               six new bones (scarf_01..scarf_06, scarf_end) for the game to drive with its own physics

Material names (Kit_Bag, Kit_Strap, Kit_Metal, Kit_Lens, Kit_Scarf) are what the game keys its inks on.
Re-running on its own output replaces the kit, so the script is safe to repeat.
Character space (Blender, Z up): forward = -Y, up = +Z, the character's right = -X.
"""
import bpy, bmesh, sys, math, os
from mathutils import Vector, Matrix
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]
PREVIEW = argv[argv.index('--preview') + 1] if '--preview' in argv else None

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
for o in list(bpy.data.objects):
    if o.type == 'MESH' and (o.parent is None or o.name.startswith('Kit_')):
        bpy.data.objects.remove(o, do_unlink=True)
body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm)
arm.data.pose_position = 'REST'
bpy.context.view_layer.update()
HEAD = next(b.name for b in arm.data.bones if b.name.lower() == 'head')

# ------------------------------------------------------------------ body measurements (bind pose, world space)
BW = body.matrix_world
BN = BW.to_3x3().inverted().transposed()
gname = {g.index: g.name for g in body.vertex_groups}
VP, VN, VW = [], [], []
for v in body.data.vertices:
    VP.append(BW @ v.co)
    VN.append((BN @ v.normal).normalized())
    VW.append({gname[g.group]: g.weight for g in v.groups if g.weight > 0.01})


def kd_of(idx):
    t = KDTree(len(idx))
    for k, i in enumerate(idx):
        t.insert(VP[i], k)
    t.balance()
    return t, idx


ALL = kd_of(range(len(VP)))
FRONT = kd_of([i for i in range(len(VP)) if VN[i].y < -0.25])
BACK = kd_of([i for i in range(len(VP)) if VN[i].y > 0.25])


def region(bone, wmin):
    pts = [VP[i] for i in range(len(VP)) if VW[i].get(bone, 0) > wmin]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def surface(g, tree=ALL, out=0.012):
    """Nearest body point to a guide point, pushed out along the surface normal."""
    co, k, d = tree[0].find(g)
    i = tree[1][k]
    return VP[i] + VN[i] * out, VN[i].copy()


def body_weights(p, n=4):
    """Inverse-distance blend of the weights of the nearest body vertices."""
    acc, tot = {}, 0.0
    for co, k, d in ALL[0].find_n(p, n):
        w = 1.0 / max(d, 1e-4)
        tot += w
        for g, x in VW[ALL[1][k]].items():
            acc[g] = acc.get(g, 0.0) + x * w
    return {g: x / tot for g, x in acc.items() if x / tot > 0.02}


def smooth(pts, passes=3, closed=False):
    for _ in range(passes):
        out = pts[:]
        rng = range(len(pts)) if closed else range(1, len(pts) - 1)
        for i in rng:
            out[i] = (pts[i - 1] + pts[i] * 2 + pts[(i + 1) % len(pts)]) / 4
        pts = out
    return pts


def resample(pts, n):
    L = [0.0]
    for i in range(1, len(pts)):
        L.append(L[-1] + (pts[i] - pts[i - 1]).length)
    out, j = [], 0
    for k in range(n):
        s = L[-1] * k / (n - 1)
        while j < len(L) - 2 and L[j + 1] < s:
            j += 1
        t = (s - L[j]) / max(L[j + 1] - L[j], 1e-6)
        out.append(pts[j].lerp(pts[j + 1], t))
    return out


# ------------------------------------------------------------------ materials
def material(name, rgb):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = 0.7
    return m


MAT = {k: material(k, c) for k, c in {'Kit_Bag': (0.86, 0.78, 0.6), 'Kit_Strap': (0.02, 0.025, 0.05), 'Kit_Metal': (0.9, 0.55, 0.08),
                                     'Kit_Lens': (0.1, 0.55, 0.5), 'Kit_Scarf': (0.8, 0.12, 0.06)}.items()}


class Part:
    """One kit object: geometry goes into a bmesh with per-face materials and per-vertex weights."""

    def __init__(self, name, mats):
        self.name, self.mats, self.bm, self.wlist = name, mats, bmesh.new(), []

    def mat(self, name):
        return self.mats.index(name)

    def box(self, size, matrix, mat, bevel=0.0, segs=2, weights=None):
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=matrix @ Matrix.Diagonal((*size, 1.0)))
        vs = res['verts']
        if bevel:
            edges = list({e for v in vs for e in v.link_edges})
            # bevel in world units: the cube is already scaled, so the offset is metres
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=segs, affect='EDGES', profile=0.5, clamp_overlap=True)
        self._tag(mat, weights)

    def strip(self, rings, mat, closed=False, cap=True, weights=None):
        """rings: list of vertex loops (lists of Vectors) along a path; quads between consecutive loops."""
        bm = self.bm
        loops = [[bm.verts.new(p) for p in r] for r in rings]
        m = len(rings[0])
        n = len(loops)
        for i in range(n - 1 + (1 if closed else 0)):
            a, b = loops[i], loops[(i + 1) % n]
            for k in range(m):
                try:
                    bm.faces.new((a[k], a[(k + 1) % m], b[(k + 1) % m], b[k]))
                except ValueError:
                    pass
        if cap and not closed:
            for lp, rev in ((loops[0], True), (loops[-1], False)):
                try:
                    bm.faces.new(list(reversed(lp)) if rev else lp)
                except ValueError:
                    pass
        self._tag(mat, weights)

    def _tag(self, mat, weights):
        """Gives every face made since the last call this material, and every new vertex these weights.
        Uses its own face/vertex layers: bmesh operators such as bevel clear the built-in tags."""
        bm = self.bm
        done = bm.faces.layers.int.get('done') or bm.faces.layers.int.new('done')
        wid = bm.verts.layers.int.get('wid') or bm.verts.layers.int.new('wid')
        for f in bm.faces:
            if not f[done]:
                f.material_index = self.mat(mat)
                f[done] = 1
        if weights is not None:
            self.wlist.append(weights)
            k = len(self.wlist)
        for v in bm.verts:
            if v[wid] == 0:
                v[wid] = k if weights is not None else -1

    def finish(self, weigh, smooth_shade=True):
        bm = self.bm
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        wid = bm.verts.layers.int.get('wid')
        bm.verts.index_update()
        per_vert = [self.wlist[v[wid] - 1] if v[wid] > 0 else None for v in bm.verts]
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for f in me.polygons:
            f.use_smooth = smooth_shade
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        for m in self.mats:
            me.materials.append(MAT[m])
        groups = {}
        for v in me.vertices:
            w = per_vert[v.index] or weigh(v.co)
            for g, x in w.items():
                if g not in groups:
                    groups[g] = ob.vertex_groups.new(name=g)
                groups[g].add([v.index], x, 'REPLACE')
        ob.parent = arm
        mod = ob.modifiers.new('Armature', 'ARMATURE')
        mod.object = arm
        return ob


def frame(origin, x, y, z):
    m = Matrix((x.normalized(), y.normalized(), z.normalized())).transposed().to_4x4()
    m.translation = origin
    return m


# ------------------------------------------------------------------ messenger bag (behind the right hip)
hip_pts = [VP[i] for i in range(len(VP)) if 0.88 < VP[i].z < 1.0]
hip_right = min(p.x for p in hip_pts)
hip_back = max(p.y for p in hip_pts if p.x < -0.05)
bag_c = Vector((hip_right * 0.5, hip_back + 0.052, 0.935))
ang = 0.5                                                   # turned toward the hero's right side
bx, by, bz = Vector((math.cos(ang), math.sin(ang), 0)), Vector((-math.sin(ang), math.cos(ang), 0)), Vector((0, 0, 1))
BAG = frame(bag_c, bx, by, bz)
L = lambda x, y, z: BAG @ Matrix.Translation((x, y, z))
bag = Part('Kit_Bag', ['Kit_Bag', 'Kit_Strap', 'Kit_Metal'])
RIGID_HIP = {'pelvis': 1.0}
bag.box((0.30, 0.085, 0.22), L(0, 0, 0), 'Kit_Bag', bevel=0.024, segs=3, weights=RIGID_HIP)
bag.box((0.316, 0.099, 0.15), L(0, 0.003, 0.043), 'Kit_Bag', bevel=0.02, segs=3, weights=RIGID_HIP)           # flap over the top
bag.box((0.32, 0.103, 0.014), L(0, 0.003, -0.028), 'Kit_Strap', bevel=0.004, segs=1, weights=RIGID_HIP)       # ink hem on the flap
bag.box((0.038, 0.012, 0.11), L(0, 0.054, -0.012), 'Kit_Strap', bevel=0.003, segs=1, weights=RIGID_HIP)       # buckle strap
bag.box((0.056, 0.016, 0.042), L(0, 0.06, -0.05), 'Kit_Metal', bevel=0.006, segs=2, weights=RIGID_HIP)        # buckle
for sx in (-1, 1):
    bag.box((0.024, 0.05, 0.045), L(sx * 0.158, 0, 0.085), 'Kit_Metal', bevel=0.005, segs=1, weights=RIGID_HIP)  # strap tabs
bag_ob = bag.finish(lambda p: RIGID_HIP, smooth_shade=False)
tab_r = BAG @ Vector((-0.158, 0, 0.11))     # where the strap meets the bag
tab_l = BAG @ Vector((0.158, 0, 0.11))

# ------------------------------------------------------------------ cross-body strap
def run(a, b, tree, n=14):
    return [surface(a.lerp(b, k / (n - 1)), tree, 0.013)[0] for k in range(n)]

sh_top, _ = surface(Vector((0.115, 0.012, 1.56)), ALL, 0.013)
front = run(Vector((0.1, -0.09, 1.45)), Vector((-0.14, -0.11, 1.03)), FRONT)
side = [surface(g, ALL, 0.013)[0] for g in (Vector((-0.18, -0.07, 1.0)), Vector((-0.2, 0.0, 0.99)))]
back = run(Vector((0.1, 0.1, 1.45)), Vector((0.02, 0.14, 1.05)), BACK)
up = Vector((0, 0, 1))
path = ([tab_r, tab_r + up * 0.035 - bx * 0.012] + list(reversed(side)) + list(reversed(front)) + [sh_top] + back
        + [tab_l + up * 0.035 + bx * 0.012, tab_l])
path = resample(smooth(path, 4), 64)
rings = []
for i, p in enumerate(path):
    t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
    _, n = surface(p, ALL, 0.0)
    n = (n - t * n.dot(t)).normalized()
    w = t.cross(n).normalized()
    hw, th = 0.023, 0.007
    rings.append([p - w * hw, p + w * hw, p + w * hw + n * th, p - w * hw + n * th])
strap = Part('Kit_Strap', ['Kit_Strap'])
strap.strip(rings, 'Kit_Strap')
strap_ob = strap.finish(lambda p: body_weights(p, 4))

# ------------------------------------------------------------------ goggles pushed up on the head
hlo, hhi = region(HEAD, 0.6)
hc = (hlo + hhi) / 2
hx, hy = (hhi.x - hlo.x) / 2, (hhi.y - hlo.y) / 2
zb = hc.z + (hhi.z - hc.z) * 0.18
HEADT = kd_of([i for i in range(len(VP)) if VW[i].get(HEAD, 0) > 0.5])
band = []
for k in range(40):
    a = k / 40 * math.tau
    g = Vector((hc.x + (hx + 0.04) * math.cos(a), hc.y + (hy + 0.04) * math.sin(a), zb - 0.018 * math.sin(a)))
    band.append(surface(g, HEADT, 0.008))
bp = smooth([b[0] for b in band], 3, closed=True)
bn = smooth([b[1] for b in band], 3, closed=True)
rings = []
for i, p in enumerate(bp):
    n = bn[i].normalized()
    up = (Vector((0, 0, 1)) - n * n.z).normalized()
    rings.append([p - up * 0.015, p + up * 0.015, p + up * 0.015 + n * 0.008, p - up * 0.015 + n * 0.008])
gog = Part('Kit_Goggles', ['Kit_Strap', 'Kit_Metal', 'Kit_Lens'])
RIGID_HEAD = {HEAD: 1.0}
gog.strip(rings, 'Kit_Strap', closed=True, weights=RIGID_HEAD)


def cup(centre, axis, r, depth, mat, segs=14, weights=None, open_back=False):
    axis = axis.normalized()
    u = axis.cross(Vector((0, 0, 1))).normalized()
    v = axis.cross(u).normalized()
    ring = lambda off, rad: [centre + axis * off + (u * math.cos(k / segs * math.tau) + v * math.sin(k / segs * math.tau)) * rad for k in range(segs)]
    gog.strip([ring(0, r), ring(depth, r), ring(depth, r * 0.82)], mat, cap=True, weights=weights)


for side_a in (-0.4, 0.4):
    a = -math.pi / 2 + side_a
    k = int(round((a % math.tau) / math.tau * 40)) % 40
    p, n = bp[k], bn[k].normalized()
    cup(p + n * 0.004, n, 0.031, 0.016, 'Kit_Metal', weights=RIGID_HEAD)          # brass rim
    cup(p + n * 0.016, n, 0.025, 0.008, 'Kit_Lens', weights=RIGID_HEAD)           # lens
kf = int(round(((-math.pi / 2) % math.tau) / math.tau * 40)) % 40
pf, nf = bp[kf], bn[kf].normalized()
gog.box((0.03, 0.012, 0.012), frame(pf + nf * 0.016, Vector((1, 0, 0)), nf, Vector((0, 0, 1))), 'Kit_Metal', bevel=0.003, segs=1, weights=RIGID_HEAD)
gog_ob = gog.finish(lambda p: RIGID_HEAD)

# ------------------------------------------------------------------ scarf: neck wrap, knot, tail on a bone chain
nlo, nhi = region('neck_01', 0.45)
nc = (nlo + nhi) / 2
rx, ry = (nhi.x - nlo.x) / 2 + 0.02, (nhi.y - nlo.y) / 2 + 0.02
zw = nlo.z + 0.03
rings = []
SEG = 28
for k in range(SEG):
    a = k / SEG * math.tau
    c = Vector((nc.x + rx * math.cos(a), nc.y + ry * math.sin(a), zw - 0.014 * max(0.0, -math.sin(a))))    # droops a little at the front
    out = Vector((math.cos(a), math.sin(a), 0))
    rings.append([c + out * (math.cos(j / 10 * math.tau) * 0.016) + Vector((0, 0, 1)) * (math.sin(j / 10 * math.tau) * 0.03 + 0.004 * math.sin(a * 3)) for j in range(10)])
scarf = Part('Kit_Scarf', ['Kit_Scarf'])
scarf.strip(rings, 'Kit_Scarf', closed=True)
knot_c = Vector((nc.x, nc.y + ry + 0.03, zw - 0.006))
scarf.box((0.062, 0.05, 0.052), Matrix.Translation(knot_c), 'Kit_Scarf', bevel=0.018, segs=3)

# the chain hangs straight from the knot in the rest pose
CH, BL = 6, 0.12
S0 = knot_c + Vector((0, 0.012, -0.024))
D = Vector((0, 0.24, -1)).normalized()
bpy.context.view_layer.objects.active = arm
for o in bpy.context.selected_objects:
    o.select_set(False)
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
for b in [b for b in eb if b.name.startswith('scarf_')]:
    eb.remove(b)
inv = arm.matrix_world.inverted()
prev = eb['neck_01']
for i in range(CH + 1):
    b = eb.new('scarf_%02d' % (i + 1) if i < CH else 'scarf_end')
    h = S0 + D * BL * i
    b.head = inv @ h
    b.tail = inv @ (h + D * (BL if i < CH else 0.04))
    b.roll = 0.0
    b.parent = prev
    b.use_connect = i > 0
    b.use_deform = i < CH
    prev = b
bpy.ops.object.mode_set(mode='OBJECT')

TL = BL * CH - 0.02
tail = []
NT = 26
for k in range(NT):
    t = k / (NT - 1)
    c = S0 + D * (TL * t)
    hw = 0.056 - 0.012 * t
    x = Vector((1, 0, 0))
    nrm = x.cross(D).normalized()            # faces back, away from the body
    if k < NT - 1:
        tail.append([c - x * hw, c + x * hw, c + x * hw + nrm * 0.016, c - x * hw + nrm * 0.016])
    else:                                     # the end is cut in a V
        notch = c - D * 0.045
        tail.append([c - x * hw, c + x * hw, c + x * hw + nrm * 0.016, c - x * hw + nrm * 0.016])
        tail.append([notch - x * 0.004, notch + x * 0.004, notch + x * 0.004 + nrm * 0.016, notch - x * 0.004 + nrm * 0.016])
scarf.strip(tail[:-1], 'Kit_Scarf')
end = tail[-2]
fork = tail[-1]
bm = scarf.bm
va = [bm.verts.new(p) for p in end]
vb = [bm.verts.new(p) for p in fork]
for f in ((va[0], va[3], vb[3], vb[0]), (va[1], vb[1], vb[2], va[2])):
    try:
        bm.faces.new(f)
    except ValueError:
        pass
scarf._tag('Kit_Scarf', None)


def scarf_weights(p):
    t = (p - S0).dot(D)
    lateral = (p - S0 - D * t)
    if t > -0.005 and lateral.length < 0.06:
        f = max(0.0, min(CH - 1.0, t / BL))
        i0 = int(f); fr = f - i0; i1 = min(i0 + 1, CH - 1)
        w = {'scarf_%02d' % (i0 + 1): 1 - fr}
        w['scarf_%02d' % (i1 + 1)] = w.get('scarf_%02d' % (i1 + 1), 0) + fr
        if t < 0.05:                          # blend into the neck where the tail leaves the knot
            k = 1 - max(t, 0) / 0.05
            w = {g: x * (1 - k) for g, x in w.items()}
            w['neck_01'] = w.get('neck_01', 0) + k
        return w
    return body_weights(p, 4)


scarf_ob = scarf.finish(scarf_weights)
print('kit:', [(o.name, len(o.data.vertices)) for o in (bag_ob, strap_ob, gog_ob, scarf_ob)], flush=True)

# ------------------------------------------------------------------ preview renders (workbench, no display needed)
arm.data.pose_position = 'POSE'
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'                 # CPU path tracing: works without a display or GPU
    sc.cycles.samples = 10
    sc.cycles.device = 'CPU'
    sc.render.resolution_x, sc.render.resolution_y = 420, 520
    world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.93, 0.89, 0.78, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 1.2
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0; sun.rotation_euler = (0.7, 0.2, 0.6)
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    ad = arm.animation_data
    for t in ad.nla_tracks:
        t.mute = True
    for pose, frame_k in (('rest', None), ('Swing_R', 0.45), ('Perch_Idle_Loop', 0.3)):
        if frame_k is None:
            ad.action = None
            for pb in arm.pose.bones:
                pb.matrix_basis = Matrix.Identity(4)
            sc.frame_set(1)
        else:
            act = bpy.data.actions[pose + '_Armature']
            ad.action = act
            sc.frame_set(int(act.frame_range[0] + (act.frame_range[1] - act.frame_range[0]) * frame_k))
        for view, loc in (('front', (0.6, -2.6, 1.35)), ('back', (-0.9, 2.4, 1.4)), ('side', (-2.6, 0.4, 1.3))):
            cam.location = loc
            d = Vector((0, 0, 1.15)) - Vector(loc)
            cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = os.path.join(PREVIEW, '%s_%s.png' % (pose, view))
            bpy.ops.render.render(write_still=True)
    ad.action = None
    for t in ad.nla_tracks:
        t.mute = False
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.objects.remove(sun, do_unlink=True)

# ------------------------------------------------------------------ export
for o in bpy.data.objects:
    o.select_set(o.type in ('ARMATURE', 'MESH'))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_force_sampling=True, export_frame_range=False, export_skins=True, export_yup=True, export_apply=False,
                          export_optimize_animation_size=True, export_materials='EXPORT', export_cameras=False, export_lights=False)
print('exported', OUT)
