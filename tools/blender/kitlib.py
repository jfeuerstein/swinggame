"""The few Blender helpers the furniture kit (props_kit.py) builds with: plain bpy and bmesh, no add-ons.

Lengths are metres; a primitive's origin is the centre of its base, placed at `base`.  Run the kit with
  blender -b -P tools/blender/props_kit.py -- assets/models/props.glb
(Blender 4.2 or later, including 5.x).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix


def args():
    """Arguments after `--` on the Blender command line."""
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def reset():
    """An empty scene in metres, so the script can be re-run."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.unit_settings.system = 'METRIC'
    s.unit_settings.scale_length = 1.0
    return s


def material(name, color):
    """A plain material (the game re-inks every tone, so only the name and a preview colour matter)."""
    m = bpy.data.materials.new(name)
    h = color.lstrip('#')
    rgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    m.diffuse_color = (*[c ** 2.2 for c in rgb], 1.0)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = m.diffuse_color
        bsdf.inputs['Roughness'].default_value = 0.8
    return m


def new_object(name, bm):
    """A mesh object from a bmesh (the bmesh is freed)."""
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def smooth(ob, angle=30):
    """Smooth shading, with edges sharper than `angle` degrees kept crisp."""
    me = ob.data
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if hasattr(me, 'set_sharp_from_angle'):
        me.set_sharp_from_angle(angle=math.radians(angle))
    me.update()


def flat_faces(ob):
    """Big flat faces keep a flat normal beside their rounded edges (a Weighted Normal modifier)."""
    if not any(m.type == 'WEIGHTED_NORMAL' for m in ob.modifiers):
        m = ob.modifiers.new('FlatFaces', 'WEIGHTED_NORMAL')
        m.keep_sharp, m.weight, m.mode = True, 100, 'FACE_AREA'
    return ob


def box(name, size, base=(0, 0, 0)):
    sx, sy, sz = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, 0, sz / 2), verts=bm.verts)
    ob = new_object(name, bm)
    ob.location = base
    return ob


def cylinder(name, radius, height, base=(0, 0, 0), segments=48, radius_top=None, axis='Z'):
    """A cylinder (a cone or frustum with radius_top) standing on `base`; axis 'X' or 'Y' lays it down
    along that axis, still resting on the base plane."""
    r2 = radius if radius_top is None else radius_top
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segments, radius1=radius, radius2=r2, depth=height)
    if axis == 'Z':
        bmesh.ops.translate(bm, vec=(0, 0, height / 2), verts=bm.verts)
    else:
        rot = Matrix.Rotation(math.radians(90), 3, 'Y' if axis == 'X' else 'X')
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=rot, verts=bm.verts)
        bmesh.ops.translate(bm, vec=(0, 0, max(radius, r2)), verts=bm.verts)
    ob = new_object(name, bm)
    ob.location = base
    smooth(ob, 40)
    return ob


def sphere(name, radius, base=(0, 0, 0), segments=48, rings=24):
    """A UV sphere resting on `base`."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    bmesh.ops.translate(bm, vec=(0, 0, radius), verts=bm.verts)
    ob = new_object(name, bm)
    ob.location = base
    smooth(ob, 180)
    return ob


def apply_transforms(ob, location=False):
    """Bake rotation and scale (and the location, if asked) into the mesh."""
    bpy.context.view_layer.update()
    mw = ob.matrix_world.copy()
    loc = mw.to_translation()
    m = mw if location else Matrix.Translation(-loc) @ mw
    ob.data.transform(m)
    if m.determinant() < 0:
        ob.data.flip_normals()
    ob.matrix_world = Matrix.Identity(4) if location else Matrix.Translation(loc)
    ob.data.update()


def join(objs, name):
    """Join mesh objects into the first one, renamed."""
    objs = list(objs)
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    with bpy.context.temp_override(active_object=objs[0], selected_objects=objs, selected_editable_objects=objs):
        bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def clean_mesh(ob, merge=1e-5):
    """Merge duplicate vertices, drop loose and degenerate geometry, point the normals outward."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    flat = [f for f in bm.faces if f.calc_area() < 1e-12]
    if flat:
        bmesh.ops.delete(bm, geom=flat, context='FACES')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def tri_count(objs):
    deps = bpy.context.evaluated_depsgraph_get()
    n = 0
    for o in objs:
        me = o.evaluated_get(deps).to_mesh()
        n += sum(len(p.vertices) - 2 for p in me.polygons)
        o.evaluated_get(deps).to_mesh_clear()
    return n


def report(objs):
    for o in objs:
        d = o.dimensions
        print('%-14s %6.2f x %6.2f x %6.2f m  %4d tris' % (o.name, d.x, d.y, d.z, tri_count([o])))


def export_glb(path, objs):
    """One GLB for three.js: modifiers applied, one node per kit, names and material names kept, +Y up."""
    path = os.path.abspath(path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_animations=False)
    print('wrote', path, os.path.getsize(path), 'bytes')
