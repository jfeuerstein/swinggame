"""Authors the hero's tether-swinging animation set in Blender and exports the GLB.

    blender -b --python tools/blender/make_swing_anims.py -- <in.glb> <out.glb> [--preview <dir>]

The clips are original keyframe animation written for this game.  They follow the
body mechanics you expect from a rope-swinging hero (one arm on the line, legs
trailing then kicking through the bottom of the arc, a tuck on release, a
head-first dive, a ledge perch) but no animation data from any other game is used.

Poses are described in character space rather than as raw bone angles:
limbs are aimed along directions or solved with two-bone IK, the spine is bent in
degrees, and every pose starts from the rest pose.  That keeps the file readable
and makes it easy to add or retime clips.

Character space (Blender, Z up):  forward = -Y, up = +Z, the character's right = -X.
"""
import bpy, sys, math, os
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]
PREVIEW = argv[argv.index('--preview') + 1] if '--preview' in argv else None

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
for o in list(bpy.data.objects):                      # the importer adds a bone-shape helper mesh
    if o.type == 'MESH' and o.parent is None:
        bpy.data.objects.remove(o, do_unlink=True)
scene = bpy.context.scene
scene.render.fps = 24
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
bpy.ops.object.mode_set(mode='POSE')
PB = arm.pose.bones
for pb in PB:
    pb.rotation_mode = 'QUATERNION'

U, D, F, B, R, L = Vector((0, 0, 1)), Vector((0, 0, -1)), Vector((0, -1, 0)), Vector((0, 1, 0)), Vector((-1, 0, 0)), Vector((1, 0, 0))
SIDE = {'r': R, 'l': L}
THIGH, CALF = arm.data.bones['thigh_l'].length, arm.data.bones['calf_l'].length
UPPER, LOWER = arm.data.bones['upperarm_l'].length, arm.data.bones['lowerarm_l'].length
FINGERS = ['index', 'middle', 'ring', 'pinky']


def upd():
    bpy.context.view_layer.update()


def reset():
    for pb in PB:
        pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0); pb.scale = (1, 1, 1)
    upd()


def v(*parts):
    """Sum of weighted directions, e.g. v(U, 0.4, F) -> U + 0.4*F (normalised)."""
    out, w = Vector((0, 0, 0)), 1.0
    for p in parts:
        if isinstance(p, (int, float)):
            w = p
        else:
            out += p * w; w = 1.0
    return out.normalized()


def _set_rot(pb, rot3):
    upd()
    m = pb.matrix.copy()
    new = Matrix.Translation(m.to_translation()) @ (rot3 @ m.to_3x3()).to_4x4()
    pb.matrix = new
    upd()


def aim(name, direction):
    """Point a bone along a character-space direction with the smallest rotation from where it is."""
    pb = PB[name]; upd()
    y = pb.matrix.to_3x3().col[1].normalized()
    _set_rot(pb, y.rotation_difference(Vector(direction).normalized()).to_matrix())


def rot(name, axis, deg):
    """Rotate a bone about a character-space axis through its own head."""
    _set_rot(PB[name], Quaternion(Vector(axis).normalized(), math.radians(deg)).to_matrix())


def twist(name, deg):
    pb = PB[name]; upd()
    rot(name, pb.matrix.to_3x3().col[1], deg)


def move(name, offset):
    pb = PB[name]; upd()
    m = pb.matrix.copy(); m.translation = m.translation + Vector(offset)
    pb.matrix = m; upd()


def two_bone(root, target, l1, l2, hint):
    """Returns (dir1, dir2) for a two-bone chain reaching toward target, bending toward hint."""
    to = Vector(target) - root
    d = min(to.length, l1 + l2 - 1e-4)
    n = to.normalized()
    a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    hgt = math.sqrt(max(l1 * l1 - a * a, 0.0))
    side = Vector(hint) - n * Vector(hint).dot(n)
    side = side.normalized() if side.length > 1e-5 else n.orthogonal().normalized()
    joint = root + n * a + side * hgt
    return (joint - root).normalized(), (root + n * d - joint).normalized()


def leg(side, foot, knee=F, toe=None):
    """IK: put the ankle at `foot` (character space), knee bending toward `knee`."""
    upd()
    hip = PB['thigh_' + side].matrix.to_translation()
    d1, d2 = two_bone(hip, foot, THIGH, CALF, knee)
    aim('thigh_' + side, d1); aim('calf_' + side, d2)
    if toe is not None:
        aim('foot_' + side, toe)


def legdir(side, thigh, calf, point=0.0):
    """FK: aim the thigh and calf; `point` > 0 points the toes (degrees)."""
    aim('thigh_' + side, thigh); aim('calf_' + side, calf)
    if point:
        upd(); rot('foot_' + side, PB['foot_' + side].matrix.to_3x3().col[0], point)


def armdir(side, upper, lower, hand=None, shrug=0.0):
    if shrug:
        aim('clavicle_' + side, v(SIDE[side], 0.9, B, 0.35, U, shrug))
    aim('upperarm_' + side, upper); aim('lowerarm_' + side, lower)
    aim('hand_' + side, hand if hand is not None else lower)


def arm_ik(side, hand, elbow=B, shrug=0.0):
    if shrug:
        aim('clavicle_' + side, v(SIDE[side], 0.9, B, 0.35, U, shrug))
    upd()
    sh = PB['upperarm_' + side].matrix.to_translation()
    d1, d2 = two_bone(sh, hand, UPPER, LOWER, elbow)
    aim('upperarm_' + side, d1); aim('lowerarm_' + side, d2); aim('hand_' + side, d2)


def fist(side, curl=70.0):
    """Curl the fingers toward the palm."""
    upd()
    hx = PB['hand_' + side].matrix.to_3x3().col[0].normalized()
    palm = -hx if side == 'r' else hx
    for f in FINGERS:
        for i in (1, 2, 3):
            pb = PB['%s_0%d_%s' % (f, i, side)]; upd()
            y = pb.matrix.to_3x3().col[1].normalized()
            axis = y.cross(palm)
            if axis.length > 1e-4:
                _set_rot(pb, Quaternion(axis.normalized(), math.radians(curl)).to_matrix())
    for i in (2, 3):
        pb = PB['thumb_0%d_%s' % (i, side)]; upd()
        y = pb.matrix.to_3x3().col[1].normalized()
        axis = y.cross(palm)
        if axis.length > 1e-4:
            _set_rot(pb, Quaternion(axis.normalized(), math.radians(curl * 0.5)).to_matrix())


def spine(pitch=0.0, yaw=0.0, roll=0.0, pelvis=0.0):
    """Degrees. pitch > 0 folds forward, yaw > 0 turns to the character's left, roll > 0 leans to its right."""
    if pelvis:
        rot('pelvis', L, pelvis)
    for n in ('spine_01', 'spine_02', 'spine_03'):
        if pitch: rot(n, L, pitch / 3)
        if yaw: rot(n, U, yaw / 3)
        if roll: rot(n, F, roll / 3)


def head(pitch=0.0, yaw=0.0, roll=0.0):
    for n in ('neck_01', 'Head'):
        if pitch: rot(n, L, pitch / 2)
        if yaw: rot(n, U, yaw / 2)
        if roll: rot(n, F, roll / 2)


# ---------------------------------------------------------------- keyframing
_prev = {}
KEYED = [pb.name for pb in PB if not pb.name.endswith('_leaf_l') and not pb.name.endswith('_leaf_r')]


def new_action(name):
    act = bpy.data.actions.new(name)
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = act
    _prev.clear()
    return act


def key(frame):
    upd()
    for n in KEYED:
        pb = PB[n]
        q = pb.rotation_quaternion.copy()
        if n in _prev and q.dot(_prev[n]) < 0:        # keep neighbouring keys on the same side of the sphere
            q = -q; pb.rotation_quaternion = q
        _prev[n] = q
        pb.keyframe_insert('rotation_quaternion', frame=frame)
    PB['pelvis'].keyframe_insert('location', frame=frame)


def action_fcurves(act):
    """Blender 4.4 moved F-curves into layers / strips / channel bags, and 5.0 removed action.fcurves."""
    if getattr(act, 'layers', None):
        return [fc for layer in act.layers for strip in layer.strips for bag in strip.channelbags for fc in bag.fcurves]
    return list(act.fcurves)


def finish(act, name, linear=False):
    for fc in action_fcurves(act):
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR' if linear else 'BEZIER'
            kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'
        fc.update()
    arm.animation_data.action = None
    tr = arm.animation_data.nla_tracks.new(); tr.name = name
    s = tr.strips.new(name, int(act.frame_range[0]), act); s.name = name
    tr.mute = True
    CLIPS.append((name, act))


CLIPS = []


def clip(name, keys, linear=False):
    """keys: list of (frame, pose_function)."""
    # re-running on a file that already has this clip replaces it instead of duplicating it
    if arm.animation_data:
        for tr in [t for t in arm.animation_data.nla_tracks if t.name == name]:
            arm.animation_data.nla_tracks.remove(tr)
    act = new_action(name)
    for frame, fn in keys:
        reset(); fn(); key(frame)
    finish(act, name, linear)
    reset()


def other(s):
    return 'l' if s == 'r' else 'r'


# ================================================================== SWING
# One clip per gripping hand.  It is not played in real time: the game scrubs it
# by where the hero is on the arc (0 = line just caught, 0.5 = bottom, 1 = release),
# and rotates the whole figure to hang along the line.
def swing_pose(g, t):
    o, G, O = other(g), SIDE[g], SIDE[other(g)]

    sg = 1 if g == 'r' else -1                  # mirrors twists for the left-hand clip

    def reach():        # line just caught: stretched out, legs trailing behind
        spine(pitch=-18, yaw=12 * sg, roll=-5 * sg); head(pitch=-16)
        armdir(g, v(U, 0.38, F, 0.1, G), v(U, 0.28, F), shrug=0.75); fist(g, 80)
        armdir(o, v(D, 0.7, B, 0.5, O), v(D, 0.75, B, 0.5, O)); fist(o, 35)
        legdir(g, v(D, 0.38, B, 0.06, G), v(D, 0.75, B), 30)
        legdir(o, v(D, 0.65, B, 0.1, O), v(D, 1.2, B), 35)

    def drop():         # falling into the arc: one long line from grip to toes
        spine(pitch=-8, yaw=6 * sg, roll=-6 * sg); head(pitch=-6)
        armdir(g, v(U, 0.05, G), v(U, 0.05, F), shrug=0.9); fist(g, 80)
        armdir(o, v(D, 0.5, O, 0.25, B), v(D, 0.35, O, 0.1, F)); fist(o, 35)
        legdir(g, v(D, 0.14, B, 0.05, G), v(D, 0.28, B), 35)
        legdir(o, v(D, 0.26, B, 0.06, O), v(D, 0.5, B), 35)

    def bottom():       # fastest point: hips lead, torso lies back, legs sweep through together
        spine(pitch=-10, pelvis=-12, roll=-5 * sg); head(pitch=4)
        armdir(g, v(U, 0.2, B, 0.05, G), v(U, 0.18, B), shrug=0.9); fist(g, 80)
        armdir(o, v(D, 0.75, B, 0.3, O), v(D, 0.55, B, 0.2, O)); fist(o, 35)
        legdir(g, v(D, 0.8, F, 0.05, G), v(D, 0.45, F), 40)
        legdir(o, v(D, 0.6, F, 0.05, O), v(D, 0.2, F), 40)

    def rise():         # upswing: legs kick up ahead, free arm starts forward
        spine(pitch=2, pelvis=8, yaw=-8 * sg, roll=-4 * sg); head(pitch=-8)
        armdir(g, v(U, 0.32, B, 0.08, G), v(U, 0.38, B), shrug=0.8); fist(g, 80)
        armdir(o, v(D, 0.75, F, 0.55, O), v(F, 0.45, O, 0.2, U)); fist(o, 25)
        legdir(g, v(F, 0.6, D, 0.08, G), v(D, 0.5, F), 30)
        legdir(o, v(F, 0.9, D, 0.06, O), v(F, 0.65, D), 30)

    def tuck():         # release point: knees up, grip arm trailing, free hand reaching for the next line
        spine(pitch=18, pelvis=14, yaw=-16 * sg); head(pitch=-24)
        armdir(g, v(U, 0.9, B, 0.35, G), v(B, 0.5, U, 0.25, G), shrug=0.5); fist(g, 45)
        armdir(o, v(F, 0.55, U, 0.2, O), v(F, 0.45, U, 0.05, O), shrug=0.5); fist(o, 10)
        legdir(g, v(F, 0.95, U, 0.12, G), v(D, 0.5, B), 20)
        legdir(o, v(F, 0.55, U, 0.1, O), v(D, 0.85, B), 20)

    return [reach, drop, bottom, rise, tuck][t]


for g in ('r', 'l'):
    clip('Swing_' + g.upper(), [(0, swing_pose(g, 0)), (6, swing_pose(g, 1)), (12, swing_pose(g, 2)), (18, swing_pose(g, 3)), (24, swing_pose(g, 4))])


# ================================================================== AIR
def fall(a):
    """Freefall between lines: chest open, elbows and knees soft, limbs offset.  `a` (-1..1) adds the flutter."""
    def f():
        spine(pitch=-10 + 3 * a, pelvis=-4, yaw=4 * a); head(pitch=8)
        for s in ('l', 'r'):
            k = a if s == 'l' else -a
            armdir(s, v(SIDE[s], 0.08 + 0.08 * k, U, 0.2, F), v(SIDE[s], 0.5, F, 0.12 + 0.1 * k, U), shrug=0.3); fist(s, 20)
        legdir('l', v(D, 0.5 + 0.06 * a, F, 0.2, L), v(D, 0.45 - 0.1 * a, B, 0.05, L), 25)
        legdir('r', v(D, 0.12 - 0.06 * a, F, 0.2, R), v(D, 0.8 + 0.1 * a, B, 0.05, R), 25)
    return f


clip('Air_Fall_Loop', [(0, fall(0)), (9, fall(1)), (18, fall(0)), (27, fall(-1)), (36, fall(0))])


def dive(a):
    """Head-first dive: a straight line from fingertips-back to pointed toes."""
    def f():
        spine(pitch=-10, pelvis=-4); head(pitch=-38)
        for s in ('l', 'r'):
            k = a if s == 'l' else -a
            armdir(s, v(D, 0.34 + 0.05 * k, SIDE[s], 0.42, B), v(D, 0.16, SIDE[s], 0.3, B)); fist(s, 15)
            legdir(s, v(D, 0.05 + 0.02 * k, SIDE[s], 0.06 + 0.03 * k, B), v(D, 0.03, SIDE[s], 0.05, B), 55)
    return f


clip('Dive_Loop', [(0, dive(0)), (8, dive(1)), (16, dive(0)), (24, dive(-1)), (32, dive(0))])


# ================================================================== RELEASE FLIP
# Played on a perfect release.  The somersault itself (the 360 degree turn) is
# applied in code; the clip is the tuck and the open-out.
def flip_open():
    spine(pitch=-12); head(pitch=-10)
    for s in ('l', 'r'):
        armdir(s, v(SIDE[s], 0.5, U, 0.2, F), v(SIDE[s], 0.7, U, 0.3, F), shrug=0.4); fist(s, 15)
        legdir(s, v(D, 0.12, B, 0.12, SIDE[s]), v(D, 0.4, B), 40)


def flip_tuck():
    spine(pitch=46, pelvis=20); head(pitch=22)
    for s in ('l', 'r'):
        armdir(s, v(D, 0.9, F, 0.3, SIDE[s]), v(F, 0.4, D, -0.35, SIDE[s]), shrug=0.1); fist(s, 55)
        legdir(s, v(F, 0.75, U, 0.16, SIDE[s]), v(D, 0.75, B), 10)


clip('Swing_Release_Flip', [(0, swing_pose('r', 4)), (4, flip_tuck), (9, flip_tuck), (14, flip_open), (18, fall(0))])


# ================================================================== LEDGE
def crouch(depth, lean, look, hand_down=True):
    """Deep crouch with the feet planted; used for the perch and as the wind-up of a launch."""
    def f():
        move('pelvis', Vector((0, 0.06 * depth, -0.52 * depth)))
        spine(pitch=lean, pelvis=lean * 0.35); head(pitch=look)
        leg('l', Vector((0.2, -0.04, 0.1)), knee=v(F, 0.55, L, 0.2, U), toe=v(F, 0.18, L, 0.12, D))
        leg('r', Vector((-0.17, 0.10, 0.1)), knee=v(F, 0.4, R, 0.2, U), toe=v(F, 0.3, R, 0.25, D))
        if hand_down:
            arm_ik('r', Vector((-0.05, -0.34, 0.08)), elbow=v(B, 0.6, R)); fist('r', 30)
            armdir('l', v(D, 0.75, F, 0.35, L), v(F, 0.35, R, 0.45, D)); fist('l', 25)
        else:
            for s in ('l', 'r'):
                armdir(s, v(D, 0.9, B, 0.25, SIDE[s]), v(D, 0.7, B, 0.2, SIDE[s])); fist(s, 40)
    return f


clip('Perch_Idle_Loop', [(0, crouch(1.0, 34, -34)), (30, crouch(0.96, 31, -30)), (60, crouch(1.0, 34, -34))])


def spring():
    """Leaving the ledge: one arm and one knee lead, everything else trails."""
    spine(pitch=-8, yaw=-10); head(pitch=-12)
    armdir('r', v(U, 0.75, F, 0.15, R), v(U, 0.7, F), shrug=0.7); fist('r', 30)
    armdir('l', v(D, 0.6, B, 0.3, L), v(D, 0.5, B, 0.2, L)); fist('l', 40)
    legdir('l', v(D, 0.18, B, 0.05, L), v(D, 0.4, B), 45)
    legdir('r', v(F, 0.6, D, 0.05, R), v(D, 0.35, B), 30)


clip('Point_Launch', [(0, crouch(0.9, 40, -20, hand_down=False)), (3, crouch(1.0, 46, -14, hand_down=False)), (7, spring), (14, fall(0))])



# ================================================================== ZIP
def zip_pose(a):
    """Hauled along a tight line toward a ledge or a target: both hands on the line, legs streaming behind."""
    def f():
        spine(pitch=14, pelvis=6); head(pitch=-30)
        armdir('r', v(F, 0.3, U, 0.08, R), v(F, 0.22, U), shrug=0.5); fist('r', 80)
        armdir('l', v(F, 0.12, U, 0.12, L), v(F, 0.3, U, -0.12, L), shrug=0.4); fist('l', 80)
        legdir('l', v(D, 0.75 + 0.08 * a, B, 0.06, L), v(B, 0.55, D), 40)
        legdir('r', v(D, 0.45 - 0.08 * a, B, 0.06, R), v(D, 0.85, B), 40)
    return f


clip('Zip_Loop', [(0, zip_pose(0)), (6, zip_pose(1)), (12, zip_pose(0)), (18, zip_pose(-1)), (24, zip_pose(0))])

# ================================================================== TRICKS
# Held shapes for the air tricks.  The turn itself (corkscrew roll, flip, flat spin) is applied in code
# around the body's centre; each clip is the shape the body holds while it turns, with a little life in it.
SH = 1.42          # shoulder height, metres (the rig stands with the pelvis at 0.917)


def twist(a):
    """Corkscrew: a tight pencil, arms wrapped across the chest, legs pressed together, toes pointed."""
    def f():
        spine(pitch=-4 + 2 * a); head(pitch=6)
        arm_ik('r', Vector((0.11, -0.17, SH - 0.06 + 0.01 * a)), elbow=v(D, 0.6, F, 0.4, R)); fist('r', 60)
        arm_ik('l', Vector((-0.12, -0.14, SH - 0.12 - 0.01 * a)), elbow=v(D, 0.6, F, 0.4, L)); fist('l', 60)
        for s in ('l', 'r'):
            legdir(s, v(D, 0.035, SIDE[s] * -1, 0.04 * a, F), v(D, 0.02, B), 60)
    return f


def tuck(a):
    """Flip tuck: knees to the chest, hands on the shins."""
    def f():
        spine(pitch=48 + 3 * a, pelvis=22); head(pitch=26)
        for s in ('l', 'r'):
            legdir(s, v(F, 0.8, U, 0.15 + 0.05 * a, SIDE[s], 0.15), v(D, 0.8, B), 15)
        upd()
        for s in ('l', 'r'):
            k = PB['calf_' + s].matrix.to_translation()
            arm_ik(s, k + Vector((0, -0.05, -0.12)), elbow=v(SIDE[s], 0.7, B)); fist(s, 70)
    return f


def star(a):
    """Star: everything flung wide, chest open, head back."""
    def f():
        spine(pitch=-14 - 3 * a); head(pitch=-12)
        for s in ('l', 'r'):
            armdir(s, v(SIDE[s], 0.7 + 0.05 * a, U, 0.12, B), v(SIDE[s], 0.55, U, 0.1, B), shrug=0.5); fist(s, 8)
            legdir(s, v(D, 0.75 - 0.05 * a, SIDE[s], 0.1, B), v(D, 0.6, SIDE[s], 0.1, B), 45)
    return f


def grab(a):
    """Grab: one knee drawn up and that hand on the shoe, the other arm thrown up for style."""
    def f():
        spine(pitch=24, yaw=-8, pelvis=10); head(pitch=6, yaw=-10)
        legdir('r', v(F, 0.7, U, 0.25, R), v(D, 0.9, B, 0.15, R), 20)
        legdir('l', v(D, 0.5 + 0.05 * a, B, 0.08, L), v(D, 0.55, B), 40)
        upd()
        foot = PB['foot_r'].matrix.to_translation()
        arm_ik('r', foot + Vector((0.02, -0.02, 0.06)), elbow=v(R, 0.6, U)); fist('r', 75)
        armdir('l', v(U, 0.85, L, 0.35, B, 0.1 * a), v(U, 0.7, L, 0.2), shrug=0.8); fist('l', 15)
    return f


def lay(a):
    """Layout: one long arched line, arms straight overhead."""
    def f():
        spine(pitch=-12 - 2 * a); head(pitch=-8)
        for s in ('l', 'r'):
            armdir(s, v(U, 0.12, SIDE[s], 0.12, B), v(U, 0.06, SIDE[s], 0.1, B), shrug=0.9); fist(s, 5)
            legdir(s, v(D, 0.03, SIDE[s], 0.12, B), v(D, 0.18, B), 60)
    return f


for name, fn in (('Trick_Twist', twist), ('Trick_Tuck', tuck), ('Trick_Star', star), ('Trick_Grab', grab), ('Trick_Lay', lay)):
    clip(name, [(0, fn(0)), (6, fn(1)), (12, fn(0)), (18, fn(-1)), (24, fn(0))])

bpy.ops.object.mode_set(mode='OBJECT')
print('authored clips:', ', '.join(n for n, _ in CLIPS))

# ------------------------------------------------------------------ preview renders (optional)
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 12
    scene.cycles.device = 'CPU'
    scene.render.resolution_x, scene.render.resolution_y = 300, 380
    scene.render.film_transparent = False
    world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.93, 0.89, 0.78, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 2.5
    sun.rotation_euler = (math.radians(50), 0, math.radians(-40)); scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.lens = 60
    views = {'side': (Vector((4.6, -0.3, 1.25)), Vector((0, -0.05, 1.05))), 'front': (Vector((-2.6, -4.0, 1.5)), Vector((0, -0.05, 1.05)))}
    ad = arm.animation_data
    for name, act in CLIPS:
        for tr in ad.nla_tracks:
            tr.mute = True
        ad.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        n = 5
        for vi, (vn, (pos, look)) in enumerate(views.items()):
            cam.location = pos
            cam.rotation_euler = (look - pos).to_track_quat('-Z', 'Y').to_euler()
            for i in range(n):
                scene.frame_set(round(f0 + (f1 - f0) * i / (n - 1)))
                scene.render.filepath = os.path.join(PREVIEW, '%s_%s_%d.png' % (name, vn, i))
                bpy.ops.render.render(write_still=True)
        ad.action = None

# ------------------------------------------------------------------ export
for o in bpy.data.objects:
    o.select_set(o.type in ('ARMATURE', 'MESH'))
if PREVIEW:
    for o in list(bpy.data.objects):
        if o.type in ('LIGHT', 'CAMERA'):
            bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_force_sampling=True, export_frame_range=False, export_skins=True, export_yup=True, export_apply=False,
                          export_optimize_animation_size=True, export_materials='EXPORT', export_cameras=False, export_lights=False)
print('exported', OUT)
