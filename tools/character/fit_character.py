# Fits a generated character mesh (Tripo, or any GLB of a humanoid in a T- or A-pose) onto the game's own skeleton,
# so it plays every clip in assets/models/hero.glb, and writes it out as a suit: assets/models/suits/<id>.glb.
#
#   blender -b --python tools/character/fit_character.py -- assets/models/hero.glb generated.glb assets/models/suits/courier.glb
#       [--arms auto|DEG]   how far below horizontal the model's arms hang (0 = T-pose).  auto measures it
#       [--legs auto|DEG]   how far each leg is splayed from straight down
#       [--yaw DEG]         turn the model about the vertical first, if it does not face the way the hero does
#       [--tris 14000]      triangle budget (decimated before anything else)
#       [--tex 1024]        texture size
#       [--inks 14]         posterise the texture to this many flat inks (0 = leave it alone)
#       [--preview DIR]     render the result at rest and in a few clips
#
# How it works.  The generated mesh is scaled to the hero's height and stood on the same spot.  The hero's own
# skeleton is then posed to match the mesh (arms lowered, legs splayed), and every vertex of the mesh takes its
# bone weights from the hero's body where the two coincide.  With weights known, the pose is taken back out of
# the mesh (each vertex through the inverse of its blended bone transform), which leaves the new character in
# the skeleton's rest pose, bound to the same bones under the same names.  Nothing about the skeleton or the
# clips changes, so the game only has to swap one mesh for another.
#
# Needs Blender 4.2 or later (written against 5.2).  The mesh should be one figure, arms clear of the body,
# hands empty: anything fused to the torso stays fused.
import bpy, sys, os, math
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if len(argv) < 3:
    raise SystemExit('usage: fit_character.py -- hero.glb generated.glb out.glb [--arms auto|DEG] [--legs auto|DEG] [--yaw DEG] [--tris N] [--tex PX] [--inks N] [--preview DIR]')
HERO, SRC, OUT = [os.path.abspath(p) for p in argv[:3]]
opt = {'arms': 'auto', 'legs': 'auto', 'yaw': '0', 'tris': '14000', 'tex': '1024', 'inks': '14', 'preview': ''}
for i in range(3, len(argv) - 1, 2):
    opt[argv[i].lstrip('-')] = argv[i + 1]
BODY_NAME = 'Mannequin'


def log(*a):
    print('[fit]', *a, flush=True)


def select(objs, active=None):
    bpy.context.view_layer.update()
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]


def world_bounds(obj):
    co = np.empty(len(obj.data.vertices) * 3, dtype=np.float32); obj.data.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    m = np.array(obj.matrix_world)
    w = co @ m[:3, :3].T + m[:3, 3]
    return w.min(axis=0), w.max(axis=0)


# ------------------------------------------------------------------ the hero: skeleton and reference body
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.render.fps = 24
bpy.ops.import_scene.gltf(filepath=HERO, disable_bone_shape=True)
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
body = bpy.data.objects[BODY_NAME]
arm.animation_data_clear()            # the importer leaves a clip playing: the skeleton has to be in its rest pose, and stay there
for pb in arm.pose.bones:
    pb.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
lo, hi = world_bounds(body)
HEIGHT = float(hi[2] - lo[2])
log('hero rest height %.1f cm, %d bones' % (HEIGHT * 100, len(arm.data.bones)))

# ------------------------------------------------------------------ the generated mesh: one object, upright, same height, same spot
before = set(bpy.context.scene.objects)
bpy.ops.import_scene.gltf(filepath=SRC, disable_bone_shape=True)
new = [o for o in bpy.context.scene.objects if o not in before]
meshes = [o for o in new if o.type == 'MESH']
if not meshes:
    raise SystemExit('no mesh in ' + SRC)
for o in meshes:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    for m in list(o.modifiers):
        o.modifiers.remove(m)
    for g in list(o.vertex_groups):
        o.vertex_groups.remove(g)
select(meshes, meshes[0])
if len(meshes) > 1:
    bpy.ops.object.join()
suit = bpy.context.view_layer.objects.active
suit.name = 'Suit'
for o in new:
    if o.type != 'MESH' or o not in (suit,):
        if o.name in bpy.data.objects and o is not suit:
            bpy.data.objects.remove(o, do_unlink=True)
suit.rotation_mode = 'XYZ'
suit.rotation_euler.z += math.radians(float(opt['yaw']))
select([suit]); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
lo, hi = world_bounds(suit)
k = HEIGHT / float(hi[2] - lo[2])
suit.scale = (k, k, k)
select([suit]); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
lo, hi = world_bounds(suit)
# centred on the torso, not on the whole box (an arm held differently would drag the centre off)
co = np.empty(len(suit.data.vertices) * 3, dtype=np.float32); suit.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
core = co[(co[:, 2] > lo[2] + HEIGHT * 0.45) & (co[:, 2] < lo[2] + HEIGHT * 0.62)]
cx = float((core[:, 0].min() + core[:, 0].max()) / 2) if len(core) else float((lo[0] + hi[0]) / 2)
blo, bhi = world_bounds(body)
hero_y = float((blo[1] + bhi[1]) / 2)
suit.location = (-cx, hero_y - float((lo[1] + hi[1]) / 2), float(blo[2] - lo[2]))
select([suit]); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# lighter, before any weights exist
tris = sum(len(p.vertices) - 2 for p in suit.data.polygons)
want = int(opt['tris'])
if tris > want:
    mod = suit.modifiers.new('dec', 'DECIMATE'); mod.ratio = want / tris
    select([suit]); bpy.ops.object.modifier_apply(modifier=mod.name)
    log('decimated %d -> %d triangles' % (tris, sum(len(p.vertices) - 2 for p in suit.data.polygons)))
select([suit]); bpy.ops.object.shade_smooth()

n = len(suit.data.vertices)
co = np.empty(n * 3, dtype=np.float32); suit.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3).astype(np.float64)

# ------------------------------------------------------------------ how the mesh is standing
bones = arm.data.bones
A2W = np.array(arm.matrix_world)
def head(name):
    v = arm.matrix_world @ bones[name].head_local
    return np.array(v)

def arm_angle(sign):
    """Degrees below horizontal: from the shoulder joint to the fingertip (the vertex furthest out on that side)."""
    sh = head('upperarm_l' if sign > 0 else 'upperarm_r')
    side = co[co[:, 0] * sign > abs(sh[0])]
    if not len(side):
        return 0.0
    tip = side[np.argmax(side[:, 0] * sign)]
    # the fingertip of a lowered arm is the lowest far point, not the furthest: take the far end of the arm's own line
    far = side[side[:, 0] * sign > (abs(tip[0]) - 0.06)]
    tip = far.mean(axis=0)
    return max(0.0, min(80.0, math.degrees(math.atan2(sh[2] - tip[2], abs(tip[0]) - abs(sh[0])))))

def leg_angle(sign, pts, hip_name, foot_name=None):
    hip = head(hip_name)
    if foot_name:
        foot = head(foot_name); return math.degrees(math.atan2(abs(foot[0]) - abs(hip[0]), hip[2] - foot[2]))
    low = pts[(pts[:, 2] < blo[2] + 0.07) & (pts[:, 0] * sign > 0)]
    if not len(low):
        return 0.0
    fx = float((low[:, 0].min() + low[:, 0].max()) / 2)
    return math.degrees(math.atan2(abs(fx) - abs(hip[0]), hip[2] - (blo[2] + 0.05)))

arms = [arm_angle(1), arm_angle(-1)] if opt['arms'] == 'auto' else [float(opt['arms'])] * 2
rest_leg = [leg_angle(1, None, 'thigh_l', 'foot_l'), leg_angle(-1, None, 'thigh_r', 'foot_r')]
legs = [leg_angle(1, co, 'thigh_l') - rest_leg[0], leg_angle(-1, co, 'thigh_r') - rest_leg[1]] if opt['legs'] == 'auto' else [float(opt['legs']) - rest_leg[0], float(opt['legs']) - rest_leg[1]]
legs = [max(-12.0, min(25.0, a)) for a in legs]
log('arms hang %.0f / %.0f degrees below horizontal; legs turned out %.1f / %.1f degrees from the skeleton\'s' % (arms[0], arms[1], legs[0], legs[1]))

# ------------------------------------------------------------------ pose the skeleton to match
def turn(name, degrees):
    """Rotate a pose bone about the front-to-back axis through its own head (armature space)."""
    pb = arm.pose.bones[name]
    h = pb.bone.head_local
    pb.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(degrees), 4, 'Y') @ Matrix.Translation(-h) @ pb.bone.matrix_local
    bpy.context.view_layer.update()

turn('upperarm_l', arms[0]); turn('upperarm_r', -arms[1])
turn('thigh_l', -legs[0]); turn('thigh_r', legs[1])

# the hero's body in that pose, with its weights
dg = bpy.context.evaluated_depsgraph_get()
ev = body.evaluated_get(dg); me = ev.to_mesh()
gco = np.empty(len(me.vertices) * 3, dtype=np.float32); me.vertices.foreach_get('co', gco)
gco = gco.reshape(-1, 3).astype(np.float64) @ np.array(body.matrix_world)[:3, :3].T + np.array(body.matrix_world)[:3, 3]
ev.to_mesh_clear()
gname = {g.index: g.name for g in body.vertex_groups}
bone_index = {b.name: i for i, b in enumerate(bones)}
gw = [[(bone_index[gname[g.group]], g.weight) for g in v.groups if g.weight > 1e-4 and gname.get(g.group) in bone_index] for v in body.data.vertices]

# ------------------------------------------------------------------ weights from the body where the two coincide
# Each side of the figure only listens to its own side of the body, so one thigh cannot pull the other and a hand
# held near a hip does not take the hip's weights.
def tree(mask):
    idx = np.nonzero(mask)[0]; t = KDTree(len(idx))
    for i in idx:
        t.insert(Vector(gco[i]), int(i))
    t.balance(); return t
T_all, T_l, T_r = tree(np.ones(len(gco), bool)), tree(gco[:, 0] > -0.012), tree(gco[:, 0] < 0.012)
NB = len(bones)
W = np.zeros((n, NB), dtype=np.float64)
for i in range(n):
    p = co[i]
    t = T_l if p[0] > 0.03 else T_r if p[0] < -0.03 else T_all
    for (_, j, d) in t.find_n(Vector(p), 6):
        f = 1.0 / (d * d + 1e-6)
        for b, w in gw[j]:
            W[i, b] += w * f
# four bones a vertex at most (what the game's skinning reads), normalised
order = np.argsort(-W, axis=1)[:, :4]
rows = np.arange(n)[:, None]
keep = np.zeros_like(W); keep[rows, order] = W[rows, order]
keep /= np.maximum(keep.sum(axis=1, keepdims=True), 1e-12)
W = keep

# ------------------------------------------------------------------ take the pose back out
posemat = np.stack([np.array(arm.pose.bones[b.name].matrix @ b.matrix_local.inverted()) for b in bones])       # armature space
blend = np.einsum('vb,bij->vij', W, posemat)
inv = np.linalg.inv(blend)
W2A = np.linalg.inv(A2W)
ca = np.c_[co, np.ones(n)] @ W2A.T                       # into armature space
rest = np.einsum('vij,vj->vi', inv, ca)
rest = (rest @ A2W.T)[:, :3]
suit.data.vertices.foreach_set('co', rest.astype(np.float32).ravel()); suit.data.update()
for pb in arm.pose.bones:
    pb.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()

for b in bones:
    col = W[:, bone_index[b.name]]
    idx = np.nonzero(col > 1e-4)[0]
    if not len(idx):
        continue
    vg = suit.vertex_groups.new(name=b.name)
    for i in idx:
        vg.add([int(i)], float(col[i]), 'REPLACE')
suit.parent = arm
mod = suit.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
rlo, rhi = world_bounds(suit)
log('bound to %d bones; rest pose %.0f x %.0f x %.0f cm' % (len(suit.vertex_groups), (rhi[0] - rlo[0]) * 100, (rhi[1] - rlo[1]) * 100, (rhi[2] - rlo[2]) * 100))

# ------------------------------------------------------------------ the texture, in the game's flat inks
def posterise(img, size, inks):
    if img.size[0] != size or img.size[1] != size:
        img.scale(size, size)
    if inks <= 0:
        return
    px = np.empty(size * size * 4, dtype=np.float32); img.pixels.foreach_get(px); px = px.reshape(-1, 4)
    rgb = px[:, :3]
    # a small k-means on a sample finds the inks; every pixel then takes the nearest one
    rng = np.random.default_rng(7); sample = rgb[rng.choice(len(rgb), min(len(rgb), 40000), replace=False)]
    cent = sample[rng.choice(len(sample), inks, replace=False)].copy()
    for _ in range(12):
        d = ((sample[:, None, :] - cent[None, :, :]) ** 2).sum(axis=2); lab = d.argmin(axis=1)
        for c in range(inks):
            if (lab == c).any():
                cent[c] = sample[lab == c].mean(axis=0)
    out = np.empty_like(rgb)
    for s in range(0, len(rgb), 200000):
        d = ((rgb[s:s + 200000, None, :] - cent[None, :, :]) ** 2).sum(axis=2); out[s:s + 200000] = cent[d.argmin(axis=1)]
    px[:, :3] = out
    img.pixels.foreach_set(px.ravel()); img.update()

seen = set()
for slot in suit.material_slots:
    mat = slot.material
    if not mat or not mat.node_tree:
        continue
    for node in mat.node_tree.nodes:
        if node.type == 'TEX_IMAGE' and node.image and node.image.name not in seen:
            seen.add(node.image.name)
            posterise(node.image, int(opt['tex']), int(opt['inks']))
            node.image.pack()
log('textures:', ', '.join(sorted(seen)) or 'none (the game will draw it in the suit\'s flat colours)')

# ------------------------------------------------------------------ previews (before the hero's own meshes go)
def play(clip, frame):
    ad = arm.animation_data or arm.animation_data_create()
    act = bpy.data.actions.get(clip) or bpy.data.actions.get(clip + '_Armature')
    if not act:
        return False
    ad.action = act
    if hasattr(ad, 'action_suitable_slots') and len(ad.action_suitable_slots):
        ad.action_slot = ad.action_suitable_slots[0]
    bpy.context.scene.frame_set(frame); return True

if opt['preview']:
    os.makedirs(opt['preview'], exist_ok=True)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and o is not suit:
            o.hide_render = True
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = False
    sc.render.resolution_x = sc.render.resolution_y = 512; sc.render.film_transparent = False
    w = bpy.data.worlds.new('w'); sc.world = w
    if w.node_tree is None:
        w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.75, 0.75, 0.75, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 2.5; sun.rotation_euler = (math.radians(50), 0, math.radians(-35)); sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = HEIGHT * 1.35; sc.collection.objects.link(cam); sc.camera = cam
    def shot(name, direction):
        d = Vector(direction).normalized(); target = Vector((0, hero_y, blo[2] + HEIGHT * 0.52))
        cam.location = target + d * 6; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(opt['preview'], name + '.png'); bpy.ops.render.render(write_still=True)
    shot('rest_front', (0, -1, 0)); shot('rest_back', (0, 1, 0))
    for clip, frame, direction in [('Sprint_Loop', 6, (1, -0.6, 0.2)), ('Swing_R', 12, (1, -0.4, 0.1)), ('Perch_Idle_Loop', 10, (-0.7, -1, 0.3)), ('Jump_Loop', 20, (0.2, -1, 0.1))]:
        if play(clip, frame):
            shot(clip, direction)
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)

# ------------------------------------------------------------------ out: the skeleton and the suit, nothing else
for o in list(bpy.context.scene.objects):
    if o not in (arm, suit):
        bpy.data.objects.remove(o, do_unlink=True)
if arm.animation_data:
    arm.animation_data_clear()
os.makedirs(os.path.dirname(OUT), exist_ok=True)
select([arm, suit], arm)
kw = dict(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_animations=False, export_skins=True, export_apply=False)
props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
if 'export_image_format' in props:
    kw['export_image_format'] = 'WEBP' if int(opt['inks']) == 0 else 'AUTO'
bpy.ops.export_scene.gltf(**kw)
log('wrote %s (%.0f kB, %d triangles)' % (OUT, os.path.getsize(OUT) / 1024, sum(len(p.vertices) - 2 for p in suit.data.polygons)))
