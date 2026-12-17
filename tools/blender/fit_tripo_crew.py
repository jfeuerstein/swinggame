"""Seats a Tripo-generated, Tripo-rigged character on the game's rig, so it plays every clip in hero.glb.

    blender -b --python tools/blender/fit_tripo_crew.py -- <rig.glb> <tripo_rigged.glb> <out.glb>
                    [--preview <dir>] [--tris 16000] [--tex 1024]

<rig.glb> is any file with the game's armature (the Quaternius UAL2 rig, 72 bones, T pose, facing -y in
Blender) and its clips; <tripo_rigged.glb> is a model rigged by Tripo with the Mixamo bone convention.

  1. The Tripo model is turned to face -y, stood on the floor and scaled so its hips sit at the height of
     the game rig's pelvis (the clips move the pelvis in absolute units, so the legs must be as long).
  2. Its skeleton is posed into the game rig's T pose: every limb bone is turned to point the way the
     matching game bone points, and the pose is applied to the mesh.
  3. The game rig's joints are moved onto the character's joints.  Each bone keeps its orientation (only
     its head moves and its length changes), so a rotation in a clip means the same thing on every body.
  4. Tripo's skin weights are renamed to the game's bones; bones the game rig does not have hand their
     weights to the nearest ancestor it does.
  5. The mesh is decimated (UVs kept), its texture downsized, and the armature and mesh are exported
     without animations: the game plays the clips from hero.glb on this skeleton, by bone name, keeping
     only the root and pelvis translations (src/player/avatar.js).
"""
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
RIG, SRC, OUT = argv[0], argv[1], argv[2]
def opt(name, default):
    return type(default)(argv[argv.index(name) + 1]) if name in argv else default
PREVIEW = opt('--preview', '')
TRIS = opt('--tris', 16000)
TEX = opt('--tex', 1024)

# Mixamo name (without the mixamorig prefix) -> game bone
MAP = {'Hips': 'pelvis', 'Spine': 'spine_01', 'Spine1': 'spine_02', 'Spine2': 'spine_03', 'Neck': 'neck_01', 'Head': 'Head'}
for S, s in (('Left', 'l'), ('Right', 'r')):
    MAP.update({f'{S}Shoulder': f'clavicle_{s}', f'{S}Arm': f'upperarm_{s}', f'{S}ForeArm': f'lowerarm_{s}', f'{S}Hand': f'hand_{s}',
                f'{S}UpLeg': f'thigh_{s}', f'{S}Leg': f'calf_{s}', f'{S}Foot': f'foot_{s}', f'{S}ToeBase': f'ball_{s}', f'{S}Toe_End': f'ball_leaf_{s}'})
    for F, f in (('Thumb', 'thumb'), ('Index', 'index'), ('Middle', 'middle'), ('Ring', 'ring'), ('Pinky', 'pinky')):
        for i in (1, 2, 3):
            MAP[f'{S}Hand{F}{i}'] = f'{f}_0{i}_{s}'
        MAP[f'{S}Hand{F}4'] = f'{f}_04_leaf_{s}'
# which game bone a bone points at (its child along the chain), for aiming
AIM = {'spine_01': 'spine_02', 'spine_02': 'spine_03', 'spine_03': 'neck_01', 'neck_01': 'Head'}
for s in 'lr':
    AIM.update({f'clavicle_{s}': f'upperarm_{s}', f'upperarm_{s}': f'lowerarm_{s}', f'lowerarm_{s}': f'hand_{s}', f'hand_{s}': f'middle_01_{s}',
                f'thigh_{s}': f'calf_{s}', f'calf_{s}': f'foot_{s}', f'foot_{s}': f'ball_{s}', f'ball_{s}': f'ball_leaf_{s}'})
    for f in ('thumb', 'index', 'middle', 'ring', 'pinky'):
        AIM.update({f'{f}_01_{s}': f'{f}_02_{s}', f'{f}_02_{s}': f'{f}_03_{s}', f'{f}_03_{s}': f'{f}_04_leaf_{s}'})


def short(n):
    return n.split(':')[-1].replace('mixamorig', '')


def update():
    bpy.context.view_layer.update()


# ------------------------------------------------------------------ the game rig (its meshes go)
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=RIG)
game = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
game.name = 'Armature'
for o in [o for o in bpy.data.objects if o.type != 'ARMATURE' and o is not game]:
    bpy.data.objects.remove(o, do_unlink=True)
update()
GW = game.matrix_world
G_HEAD = {b.name: GW @ b.head_local for b in game.data.bones}

# ------------------------------------------------------------------ the generated character
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=SRC)
new = [o for o in bpy.data.objects if o not in before]
trig = next(o for o in new if o.type == 'ARMATURE')
meshes = [o for o in new if o.type == 'MESH' and o.vertex_groups]
trig.name = 'TripoRig'
for o in new:          # the importer's bone display shapes and empties
    if o is not trig and o not in meshes and not o.children: bpy.data.objects.remove(o, do_unlink=True)
update()
TB = {short(b.name): b for b in trig.data.bones}
print('tripo bones:', len(TB), sorted(TB)[:12], '...')
missing = [k for k in ('Hips', 'Spine', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot') if k not in TB]
if missing: raise SystemExit('tripo rig lacks ' + ', '.join(missing))

# a top-level frame to move everything at once: unparent the armature from any glTF empty first
for o in [trig] + meshes:
    if o.parent and o.parent.type == 'EMPTY':
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
update()
def thead(n): return trig.matrix_world @ trig.pose.bones[TB[n].name].head
# face -y: turn about z until the character's left shoulder is on +x
L = thead('LeftArm') - thead('RightArm')
turn = -math.atan2(L.y, L.x)
if abs(turn) > 1e-3:
    print('turning the model by', round(math.degrees(turn), 1), 'degrees')
    trig.matrix_world = Matrix.Rotation(turn, 4, 'Z') @ trig.matrix_world
    update()
# scale about the floor so the hips are at the game pelvis height, then centre the hips over the origin
lo = min((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
hip = thead('Hips')
k = (G_HEAD['pelvis'].z) / (hip.z - lo)
trig.matrix_world = Matrix.Translation(Vector((-hip.x * k, -hip.y * k + G_HEAD['pelvis'].y, -lo * k))) @ Matrix.Scale(k, 4) @ trig.matrix_world
update()
print('scale', round(k, 4), 'height', round(max((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box), 3))

# ------------------------------------------------------------------ pose the generated rig into the game's T pose
inv = {v: k_ for k_, v in MAP.items()}
def depth(b): return 0 if not b.parent else 1 + depth(b.parent)
order = sorted(game.data.bones, key=depth)
def tpb(game_name):
    n = inv.get(game_name)
    return trig.pose.bones[TB[n].name] if n in TB else None
TW = trig.matrix_world
for gb in order:
    src = tpb(gb.name); aim = AIM.get(gb.name)
    if not src or not aim or not tpb(aim): continue
    want = (G_HEAD[aim] - G_HEAD[gb.name]).normalized()
    a = TW @ src.head; b = TW @ tpb(aim).head
    have = (b - a)
    if have.length < 1e-5: continue
    R = have.normalized().rotation_difference(want).to_matrix().to_4x4()
    # rotate the pose bone about its head, in world space, then back into armature space
    Mw = TW @ src.matrix
    Mw = Matrix.Translation(a) @ R @ Matrix.Translation(-a) @ Mw
    src.matrix = TW.inverted() @ Mw
    update()
# bake the pose into the meshes
for o in meshes:
    mod = next((m for m in o.modifiers if m.type == 'ARMATURE'), None)
    if mod:
        with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
            bpy.ops.object.modifier_apply(modifier=mod.name)
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o], selected_editable_objects=[o]):
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
update()
T_HEAD = {gname: TW @ trig.pose.bones[TB[tname].name].head for tname, gname in MAP.items() if tname in TB}

# ------------------------------------------------------------------ move the game rig's joints onto the character
bpy.context.view_layer.objects.active = game
for o in bpy.context.selected_objects: o.select_set(False)
game.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
eb = game.data.edit_bones
GWi = GW.inverted()
old = {b.name: (GW @ b.head, GW @ b.tail) for b in eb}
newh, scale = {}, {}
for b in sorted(eb, key=depth):
    h0, t0 = old[b.name]
    p = b.parent.name if b.parent else None
    if b.name in T_HEAD: h = T_HEAD[b.name].copy()
    elif p in newh: h = h0 + (newh[p] - old[p][0])
    else: h = h0.copy()
    newh[b.name] = h
    aim = AIM.get(b.name)
    if aim in T_HEAD and b.name in T_HEAD:
        scale[b.name] = (T_HEAD[aim] - h).length / max((G_HEAD[aim] - G_HEAD[b.name]).length, 1e-6)
    else:
        scale[b.name] = scale.get(p, 1.0)
for b in eb:
    h0, t0 = old[b.name]
    roll = b.roll
    b.head = GWi @ newh[b.name]
    b.tail = GWi @ (newh[b.name] + (t0 - h0) * scale[b.name])
    b.roll = roll
bpy.ops.object.mode_set(mode='OBJECT')
update()

# ------------------------------------------------------------------ weights onto the game bones
parents = {short(b.name): (short(b.parent.name) if b.parent else None) for b in trig.data.bones}
def target(n):
    while n and n not in MAP: n = parents.get(n)
    return MAP.get(n, 'pelvis')
body = meshes[0]
if len(meshes) > 1:
    with bpy.context.temp_override(active_object=meshes[0], object=meshes[0], selected_objects=meshes, selected_editable_objects=meshes):
        bpy.ops.object.join()
body.name = 'Crew'
vg = body.vertex_groups
groups = {g.index: target(short(g.name)) for g in vg}
weights = [dict() for _ in body.data.vertices]
for v in body.data.vertices:
    for g in v.groups:
        t = groups.get(g.group)
        if t and g.weight > 0: weights[v.index][t] = weights[v.index].get(t, 0) + g.weight
vg.clear()
for v in body.data.vertices:
    w = weights[v.index]
    tot = sum(w.values()) or 1.0
    for name, x in w.items():
        g = vg.get(name) or vg.new(name=name)
        g.add([v.index], x / tot, 'REPLACE')
unweighted = sum(1 for w in weights if not w)
print('weights: groups', len(vg), 'unweighted vertices', unweighted)
mod = body.modifiers.new('Armature', 'ARMATURE'); mod.object = game
body.parent = game
bpy.data.objects.remove(trig, do_unlink=True)

# ------------------------------------------------------------------ budget: triangles and texture
tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
if tris > TRIS:
    dec = body.modifiers.new('Dec', 'DECIMATE'); dec.ratio = TRIS / tris
    with bpy.context.temp_override(object=body, active_object=body, selected_objects=[body]):
        bpy.ops.object.modifier_move_to_index(modifier='Dec', index=0)
        bpy.ops.object.modifier_apply(modifier='Dec')
for p in body.data.polygons: p.use_smooth = True
for m in body.data.materials:
    m.name = 'Crew'
    for n in (m.node_tree.nodes if m.use_nodes else []):
        if n.type == 'TEX_IMAGE' and n.image and max(n.image.size) > TEX:
            n.image.scale(TEX, TEX)
print('mesh', body.name, sum(len(p.vertices) - 2 for p in body.data.polygons), 'tris', [m.name for m in body.data.materials])

if PREVIEW:
    import blkit as bk
    os.makedirs(PREVIEW, exist_ok=True)
    bk.render_views(PREVIEW + '/rest', views=('front', 'right', 'three_quarter', 'back'), objs=[body], size=512, lighting='neutral')
    bk.pose_sheet(PREVIEW + '/poses.png', [('rest', None), ('Swing_R', 8), ('Jog_Fwd_Loop', 10), ('Roll', 14), ('Air_Fall_Loop', 6), ('Idle_Loop', 20)],
                  view='three_quarter', objs=[body])

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=False, export_skins=True, export_yup=True,
                          export_texcoords=True, export_normals=True, export_apply=False, export_image_format='JPEG',
                          export_jpeg_quality=86, use_selection=False)
print('wrote', OUT)
