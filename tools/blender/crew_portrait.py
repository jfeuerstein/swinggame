"""Renders a crew member's badge for the Crew menu: head and shoulders, three-quarter front, transparent background.

    blender -b --python tools/blender/crew_portrait.py -- <fitted.glb> <out.png> [size]

<fitted.glb> is the output of tools/blender/fit_tripo_crew.py (before pack_crew.mjs compresses it). The texture is
shown flat, the way the painted textures read in the game, with a soft key so the face has a shadow side.
"""
import bpy, sys, math
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]
SIZE = int(argv[2]) if len(argv) > 2 else 128

for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = [o for o in bpy.data.objects if o.type == 'MESH']
bpy.context.view_layer.update()
head = arm.matrix_world @ arm.data.bones['Head'].head_local
neck = arm.matrix_world @ arm.data.bones['neck_01'].head_local

# flat paint: the texture, lit mostly by itself with a little key light for the shadow side
for o in body:
    for m in o.data.materials:
        nt = m.node_tree
        tex = next((n for n in nt.nodes if n.type == 'TEX_IMAGE'), None)
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        for n in [n for n in nt.nodes if n not in (tex, out)]: nt.nodes.remove(n)
        dif = nt.nodes.new('ShaderNodeBsdfDiffuse'); emi = nt.nodes.new('ShaderNodeEmission'); add = nt.nodes.new('ShaderNodeAddShader')
        emi.inputs['Strength'].default_value = 0.62
        if tex:
            nt.links.new(tex.outputs['Color'], dif.inputs['Color']); nt.links.new(tex.outputs['Color'], emi.inputs['Color'])
        nt.links.new(dif.outputs[0], add.inputs[0]); nt.links.new(emi.outputs[0], add.inputs[1]); nt.links.new(add.outputs[0], out.inputs['Surface'])

sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True
sc.render.resolution_x = sc.render.resolution_y = SIZE * 2; sc.render.resolution_percentage = 50
sc.render.film_transparent = True
sc.view_settings.view_transform = 'Standard'
w = sc.world or bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.35
key = bpy.data.objects.new('Key', bpy.data.lights.new('Key', 'SUN')); sc.collection.objects.link(key)
key.data.energy = 2.2; key.rotation_euler = (math.radians(55), 0, math.radians(-35))

# camera: three-quarter front (the crew face -y), framed from below the collar to the top of the hair, hood or cap
top = max((o.matrix_world @ v.co).z for o in body for v in o.data.vertices)
low = neck.z - 0.13
centre = Vector((head.x, head.y, (top + low) / 2))
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = (top - low) * 1.12
d = Vector((0.45, -1.0, 0.12)).normalized()
cam.location = centre + d * 3
cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
sc.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('wrote', OUT)
