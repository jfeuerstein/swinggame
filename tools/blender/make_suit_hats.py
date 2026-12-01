"""Models the suit headgear onto the hero in Blender and exports the GLB.

    blender -b --python tools/blender/make_suit_hats.py -- <in.glb> <out.glb> [--preview <dir>]

Run it on the output of make_courier_kit.py.  Adds one skinned mesh per hat, each fitted to the head
it sits on and weighted rigidly to the head bone (the hood's lower edge follows the neck):

  Acc_TaxiCap     a cab-yellow cap with a short brim and a lit roof sign on top        (Checker Cab)
  Acc_Crown       a patina band with seven rays, the Liberty crown                      (Liberty Patina)
  Acc_Hood        a soft hood with a lined opening, down to the shoulders               (Midnight Violet)
  Acc_Conductor   a flat-topped conductor's cap with a peak, band and badge             (Express Line)
  Acc_TopHat      a tall silk hat with a gold band                                      (Gilded Age)
  Acc_Beanie      a knitted beanie with a rolled cuff and a pom-pom                     (Ember)

The game shows the one the suit asks for.  Material names (Acc_Main, Acc_Dark, Acc_Gold, Acc_Light)
are what it keys its inks on: Acc_Main takes the suit colour.
Re-running on its own output replaces the hats, so the script is safe to repeat.
Character space (Blender, Z up): forward = -Y, up = +Z, the character's right = -X.
"""
import bpy, bmesh, sys, math, os
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]
PREVIEW = argv[argv.index('--preview') + 1] if '--preview' in argv else None

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
for o in list(bpy.data.objects):
    if o.type == 'MESH' and (o.parent is None or o.name.startswith('Acc_')):
        bpy.data.objects.remove(o, do_unlink=True)
body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm and o.name.startswith('Mannequin'))
arm.data.pose_position = 'REST'
bpy.context.view_layer.update()
HEAD = next(b.name for b in arm.data.bones if b.name.lower() == 'head')
NECK = next((b.name for b in arm.data.bones if b.name.lower().startswith('neck')), HEAD)

BW = body.matrix_world
gname = {g.index: g.name for g in body.vertex_groups}
VP, VW = [], []
for v in body.data.vertices:
    VP.append(BW @ v.co)
    VW.append({gname[g.group]: g.weight for g in v.groups if g.weight > 0.01})
head = [VP[i] for i in range(len(VP)) if VW[i].get(HEAD, 0) > 0.6]
lo = Vector((min(p.x for p in head), min(p.y for p in head), min(p.z for p in head)))
hi = Vector((max(p.x for p in head), max(p.y for p in head), max(p.z for p in head)))
HC = (lo + hi) / 2                       # head centre
HR = max(hi.x - lo.x, hi.y - lo.y) / 2   # head radius (horizontal)
TOP = hi.z
print('head', tuple(round(c, 3) for c in HC), 'r', round(HR, 3), 'top', round(TOP, 3), 'chin', round(lo.z, 3))


def material(name, rgb, emit=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = 0.65
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*rgb, 1)
        bsdf.inputs['Emission Strength'].default_value = emit
    return m


MAT = {'Acc_Main': material('Acc_Main', (0.9, 0.65, 0.1)), 'Acc_Dark': material('Acc_Dark', (0.03, 0.035, 0.06)),
       'Acc_Gold': material('Acc_Gold', (0.92, 0.62, 0.1)), 'Acc_Light': material('Acc_Light', (1.0, 0.92, 0.7), emit=2.0)}
RIGID = {HEAD: 1.0}


class Part:
    def __init__(self, name, mats):
        self.name, self.mats, self.bm = name, mats, bmesh.new()
        self.done = self.bm.faces.layers.int.new('done')
        self.low = self.bm.verts.layers.int.new('low')       # verts that follow the neck rather than the head

    def _tag(self, mat):
        for f in self.bm.faces:
            if not f[self.done]:
                f.material_index = self.mats.index(mat)
                f[self.done] = 1

    def sphere(self, centre, radius, scale, mat, segs=20, rings=12):
        m = Matrix.Translation(centre) @ Matrix.Diagonal((*scale, 1.0))
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=m)
        self._tag(mat)

    def cyl(self, centre, r1, r2, depth, mat, segs=24, matrix=None, cap=True):
        m = (matrix or Matrix.Identity(4)) @ Matrix.Translation(centre)
        bmesh.ops.create_cone(self.bm, cap_ends=cap, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=m)
        self._tag(mat)

    def box(self, size, matrix, mat, bevel=0.0):
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=matrix @ Matrix.Diagonal((*size, 1.0)))
        if bevel:
            edges = list({e for v in res['verts'] for e in v.link_edges})
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=2, affect='EDGES', profile=0.5, clamp_overlap=True)
        self._tag(mat)

    def finish(self, low_z=None):
        bm = self.bm
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for f in me.polygons:
            f.use_smooth = True
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        for m in self.mats:
            me.materials.append(MAT[m])
        gh = ob.vertex_groups.new(name=HEAD)
        gn = ob.vertex_groups.new(name=NECK) if low_z is not None and NECK != HEAD else None
        for v in me.vertices:
            if gn is not None and v.co.z < low_z:
                k = min(1.0, (low_z - v.co.z) / 0.08)
                gh.add([v.index], 1.0 - k * 0.7, 'REPLACE'); gn.add([v.index], k * 0.7, 'REPLACE')
            else:
                gh.add([v.index], 1.0, 'REPLACE')
        ob.parent = arm
        mod = ob.modifiers.new('Armature', 'ARMATURE')
        mod.object = arm
        return ob


def frame(origin, x, y, z):
    m = Matrix((x.normalized(), y.normalized(), z.normalized())).transposed().to_4x4()
    m.translation = origin
    return m


FWD = Vector((0, -1, 0))
crown_z = TOP - HR * 0.55          # where a hat grips the head
fit = HR * 1.04                    # radius of a hat band, just off the skull

# ------------------------------------------------------------------ Checker Cab: cap with a roof sign
cap = Part('Acc_TaxiCap', ['Acc_Main', 'Acc_Dark', 'Acc_Light'])
cap.sphere(Vector((HC.x, HC.y + HR * 0.05, crown_z)), fit, (1.0, 1.06, 0.82), 'Acc_Main')
# delete the lower half of the dome so it sits like a cap
bm = cap.bm
for f in [f for f in bm.faces if f.calc_center_median().z < crown_z - 0.004]:
    bm.faces.remove(f)
for v in [v for v in bm.verts if not v.link_faces]:
    bm.verts.remove(v)
cap.cyl(Vector((0, 0, 0)), fit * 1.035, fit * 1.035, 0.032, 'Acc_Dark', matrix=Matrix.Translation(Vector((HC.x, HC.y + HR * 0.05, crown_z + 0.006))), cap=False)     # band, hiding the dome's cut edge
brim = frame(Vector((HC.x, HC.y - fit * 0.95, crown_z + 0.004)), Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
cap.box((fit * 1.5, fit * 0.85, 0.012), brim @ Matrix.Rotation(-0.12, 4, 'X'), 'Acc_Main', bevel=0.004)
sign = frame(Vector((HC.x, HC.y + HR * 0.05, crown_z + fit * 0.82 + 0.03)), Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
cap.box((0.13, 0.05, 0.05), sign, 'Acc_Light', bevel=0.008)
cap.box((0.145, 0.058, 0.012), sign @ Matrix.Translation((0, 0, -0.03)), 'Acc_Dark', bevel=0.003)
taxi_ob = cap.finish()

# ------------------------------------------------------------------ Liberty: band and seven rays
crown = Part('Acc_Crown', ['Acc_Main', 'Acc_Dark'])
cz = crown_z + 0.01
crown.cyl(Vector((HC.x, HC.y, cz)), fit * 1.02, fit * 1.0, 0.04, 'Acc_Main', cap=False)
crown.cyl(Vector((HC.x, HC.y, cz - 0.022)), fit * 1.05, fit * 1.05, 0.01, 'Acc_Dark', cap=False)
for k in range(7):
    a = math.radians(-75 + k * 25)                 # a fan across the front and sides
    d = Vector((math.sin(a), -math.cos(a), 0))
    base = Vector((HC.x, HC.y, cz)) + d * fit * 1.0
    axis = (d * 0.55 + Vector((0, 0, 1)) * 0.85).normalized()
    side = d.cross(Vector((0, 0, 1))).normalized()
    up = axis.cross(side).normalized()
    L = 0.11 if k in (2, 3, 4) else 0.09
    m = frame(base + axis * (L / 2), side, up, axis)
    crown.cyl(Vector((0, 0, 0)), 0.02, 0.0015, L, 'Acc_Main', segs=6, matrix=m)
crown_ob = crown.finish()

# ------------------------------------------------------------------ Midnight: hood
hood = Part('Acc_Hood', ['Acc_Main', 'Acc_Dark'])
hc = Vector((HC.x, HC.y + HR * 0.18, HC.z - HR * 0.05))
hood.sphere(hc, HR * 1.42, (1.0, 1.08, 1.18), 'Acc_Main', segs=24, rings=16)
bm = hood.bm
chin, brow = lo.z - 0.01, HC.z + HR * 0.55
for f in [f for f in bm.faces]:
    c = f.calc_center_median()
    face_open = c.y < hc.y - HR * 0.35 and chin < c.z < brow and abs(c.x - HC.x) < HR * 1.05
    if face_open or c.z < lo.z - HR * 0.45:
        bm.faces.remove(f)
for v in [v for v in bm.verts if not v.link_faces]:
    bm.verts.remove(v)
# a lining: give the shell thickness so the opening shows a dark rim
ret = bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=-0.012)
for f in bm.faces:
    if not f[hood.done]:
        f.material_index = hood.mats.index('Acc_Dark'); f[hood.done] = 1
hood_ob = hood.finish(low_z=lo.z + HR * 0.15)

# ------------------------------------------------------------------ Express Line: conductor's cap
cond = Part('Acc_Conductor', ['Acc_Main', 'Acc_Dark', 'Acc_Gold'])
cz2 = crown_z + 0.012
cond.cyl(Vector((HC.x, HC.y + 0.004, cz2 + 0.035)), fit * 1.0, fit * 1.12, 0.07, 'Acc_Main')                 # crown, flaring to the flat top
cond.cyl(Vector((HC.x, HC.y + 0.004, cz2 + 0.004)), fit * 1.03, fit * 1.03, 0.02, 'Acc_Dark', cap=False)     # band
peak = frame(Vector((HC.x, HC.y - fit * 0.98, cz2 - 0.006)), Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
cond.box((fit * 1.25, fit * 0.6, 0.01), peak @ Matrix.Rotation(-0.35, 4, 'X'), 'Acc_Dark', bevel=0.003)
badge = frame(Vector((HC.x, HC.y - fit * 1.04, cz2 + 0.04)), Vector((1, 0, 0)), Vector((0, 0, 1)), Vector((0, -1, 0)))
cond.cyl(Vector((0, 0, 0)), 0.016, 0.016, 0.006, 'Acc_Gold', segs=12, matrix=badge)
cond_ob = cond.finish()

# ------------------------------------------------------------------ Gilded Age: top hat
top = Part('Acc_TopHat', ['Acc_Main', 'Acc_Gold'])
tz = crown_z + 0.004
top.cyl(Vector((HC.x, HC.y, tz + 0.085)), fit * 0.98, fit * 1.04, 0.17, 'Acc_Main')                       # the tall crown
top.cyl(Vector((HC.x, HC.y, tz + 0.012)), fit * 0.99, fit * 0.99, 0.026, 'Acc_Gold', cap=False)            # band
top.cyl(Vector((HC.x, HC.y, tz - 0.004)), fit * 1.55, fit * 1.55, 0.01, 'Acc_Main')                        # brim
tophat_ob = top.finish()

# ------------------------------------------------------------------ Ember: beanie
bea = Part('Acc_Beanie', ['Acc_Main', 'Acc_Dark'])
bea.sphere(Vector((HC.x, HC.y + HR * 0.04, crown_z - 0.005)), fit * 1.02, (1.0, 1.05, 1.0), 'Acc_Main', segs=20, rings=12)
bm = bea.bm
for f in [f for f in bm.faces if f.calc_center_median().z < crown_z - 0.01]:
    bm.faces.remove(f)
for v in [v for v in bm.verts if not v.link_faces]:
    bm.verts.remove(v)
bea.cyl(Vector((HC.x, HC.y + HR * 0.04, crown_z - 0.004)), fit * 1.09, fit * 1.07, 0.04, 'Acc_Dark', cap=False)     # rolled cuff
bea.sphere(Vector((HC.x, HC.y + HR * 0.04, crown_z + fit * 1.02 + 0.015)), 0.028, (1, 1, 1), 'Acc_Dark', segs=10, rings=6)  # pom-pom
beanie_ob = bea.finish()

# the hats were fitted in the rest pose; animation exports from the posed armature
arm.data.pose_position = 'POSE'
bpy.context.view_layer.update()

# ------------------------------------------------------------------ preview renders
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 16
    sc.cycles.device = 'CPU'
    sc.render.resolution_x, sc.render.resolution_y = 360, 360
    world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.93, 0.89, 0.78, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 1.2
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0; sun.rotation_euler = (0.7, 0.2, 0.6)
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    hats = [taxi_ob, crown_ob, hood_ob, cond_ob, tophat_ob, beanie_ob]
    for h in hats:
        for o in hats:
            o.hide_render = o is not h
        for view, d in (('front', Vector((0.35, -1, 0.15))), ('side', Vector((-1, 0.2, 0.1)))):
            loc = HC + Vector((0, 0, 0.05)) + d.normalized() * 0.75
            cam.location = loc
            cam.rotation_euler = (HC + Vector((0, 0, 0.05)) - loc).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = os.path.join(PREVIEW, '%s_%s.png' % (h.name, view))
            bpy.ops.render.render(write_still=True)
    for o in hats:
        o.hide_render = False
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.objects.remove(sun, do_unlink=True)

# ------------------------------------------------------------------ export
for o in bpy.data.objects:
    o.select_set(o.type in ('ARMATURE', 'MESH'))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_force_sampling=True, export_frame_range=False, export_skins=True, export_yup=True, export_apply=False,
                          export_optimize_animation_size=True, export_materials='EXPORT', export_cameras=False, export_lights=False)
print('exported', OUT)
