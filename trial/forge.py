"""Blender -b -Y -P trial/forge.py -- <UAL GLB> <UAL2 GLB> <output GLB>"""

import bpy
import json
import random
import struct
import sys
from pathlib import Path
from math import sin, cos, pi, tau
from mathutils import Vector

first, second, output = map(Path, sys.argv[-3:])
random.seed(72)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(second.resolve()), bone_heuristic="BLENDER")
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
for obj in list(bpy.data.objects):
    if obj != rig:
        bpy.data.objects.remove(obj, do_unlink=True)
rig.animation_data_clear()
rig.name = "Hunter"
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bones = rig.data.edit_bones
# The gloves are closed around the grip. Remove finger and leaf joints.
for name in list(bones.keys()):
    if name.startswith(("index", "middle", "ring", "pinky", "thumb", "ball_leaf")):
        bones.remove(bones[name])


def pivot(name, parent, x, y, z):
    bone = bones.new(name)
    bone.parent = bones[parent]
    bone.head = (x, y, z)
    bone.tail = (x, y, z + 0.1)


pivot("lamp", "pelvis", 0.22, 0.195, 0.991)
pivot("belt", "pelvis", 0, 0.17, 0.991)
for sign, side in [(1, "l"), (-1, "r")]:
    # The middle of a closed glove. Local Y follows the blade, Z the cutting edge.
    socket = bones.new("grip-" + ("left" if sign == 1 else "right"))
    socket.parent = bones["hand_" + side]
    socket.head = (sign * 0.812, 0.0654, 1.4068)
    socket.tail = socket.head + Vector((0, -0.08, 0))
    socket.align_roll(Vector((-sign, 0, 0)))
    pivot("coat_" + side, "pelvis", sign * 0.09, 0.04, 0.96)
    pivot("hem_" + side, "coat_" + side, sign * 0.19, 0.16, 0.64)

pivot("curls", "Head", 0, 0.01, 1.675)


# Keep the boot sole and ankle fixed. Lengthen both load-bearing leg sections.
def height(z):
    return z + 0.09 * min(1, max(0, (z - 0.104) / 0.812))


positions = {b.name: (b.head.copy(), b.tail.copy()) for b in bones}
for bone in bones:
    h, t = positions[bone.name]
    h.z = height(h.z)
    t.z = height(t.z)
    bone.head = h
    bone.tail = t
bpy.ops.object.mode_set(mode="OBJECT")
for bone in rig.pose.bones:
    bone.matrix_basis.identity()
rig.data.pose_position = "REST"

navy = "213552"
wax = "304862"
dark = "161d2b"
leather = "503830"
hide = "785038"
brass = "ae814a"
gold = "d6ad70"
teal = "37645e"
edge = "263f45"
dyes = []
verts, faces, weights, colors = [], [], [], []


def vertex(p, b, c, f=1):
    verts.append((p[0], p[1], height(p[2])))
    weights.append({b: 1} if isinstance(b, str) else b)
    rgb = tuple(min(1, (v / 255) ** 2.2 * f) for v in bytes.fromhex(c))
    colors.append((*rgb, 1))
    dyes.append(float(c in (navy, wax, "455570", "26384e")))
    return len(verts) - 1


def surface(rows, wrap=True):
    for a, b in zip(rows, rows[1:]):
        for i in range(0 if wrap else 1, len(a)):
            faces.append((a[i - 1], a[i], b[i], b[i - 1]))


def loft(b, c, rings, n=12, x=0, y=0):
    rows = []
    for z, w, d, *off in rings:
        X, Y = off or (x, y)
        rows.append(
            [
                vertex(
                    (X + w * cos(i * tau / n), Y + d * sin(i * tau / n), z),
                    b(z) if callable(b) else b,
                    c,
                    random.uniform(0.82, 1.13),
                )
                for i in range(n)
            ]
        )
    surface(rows)
    faces.extend((tuple(reversed(rows[0])), tuple(rows[-1])))


def oval(b, c, x, y, z, w, d, h, n=9):
    loft(
        b,
        c,
        [
            (z + h * a, w * r, d * r)
            for a, r in [
                (-0.98, 0.2),
                (-0.58, 0.85),
                (0.03, 1),
                (0.72, 0.74),
                (0.99, 0.23),
            ]
        ],
        n,
        x,
        y,
    )


def cord(b, c, points, n=6):
    path = [Vector(p[:3]) for p in points]
    rows = []
    u = Vector((0, 0, 1))
    for j, (center, p) in enumerate(zip(path, points)):
        tangent = (path[min(j + 1, len(path) - 1)] - path[max(0, j - 1)]).normalized()
        if abs(u.dot(tangent)) > 0.97:
            u = Vector((1, 0, 0))
        v = tangent.cross(u).normalized()
        u = v.cross(tangent)
        rows.append(
            [
                vertex(
                    center + p[3] * (cos(i * tau / n) * u + sin(i * tau / n) * v), b, c
                )
                for i in range(n)
            ]
        )
    surface(rows)
    faces.extend((tuple(reversed(rows[0])), tuple(rows[-1])))


def spine(z):
    keys = [(0.95, "pelvis"), (1.09, "spine_01"), (1.24, "spine_02"), (1.4, "spine_03")]
    for (a, start), (b, end) in zip(keys, keys[1:]):
        if z < b:
            t = max(0, (z - a) / (b - a))
            return {start: 1 - t, end: t}
    return "spine_03"


loft(
    spine,
    navy,
    [
        (0.827, 0.186, 0.13),
        (0.91, 0.209, 0.154),
        (0.99, 0.191, 0.14),
        (1.08, 0.181, 0.137),
        (1.12, 0.204, 0.15),
        (1.14, 0.19, 0.148),
        (1.28, 0.238, 0.16),
        (1.386, 0.26, 0.166),
        (1.455, 0.23, 0.147),
        (1.51, 0.115, 0.106),
    ],
    16,
)
loft(
    "pelvis",
    leather,
    [
        (0.948, 0.218, 0.173),
        (0.963, 0.225, 0.177),
        (1.024, 0.209, 0.168),
        (1.033, 0.202, 0.16),
    ],
    16,
)
for z, w, d in [(0.961, 0.226, 0.179), (1.018, 0.214, 0.172)]:
    loft("pelvis", hide, [(z, w, d), (z + 0.006, w, d)], 16)
for i in range(9):
    a = pi * i / 8
    oval("pelvis", brass, 0.221 * cos(a), 0.173 * sin(a), 0.99, 0.008, 0.007, 0.008, 5)
# Cross belt follows the torso, with a folded brass clasp.
for side in [-1, 1]:

    def strap(t, u):
        return (
            -0.36 * t + 0.18 - u * 0.033,
            side * (0.139 + 0.043 * sin(pi * t) - 0.018 * abs(u)),
            1.039 + 0.421 * t - 0.031 * u,
        )

    for left, right, c in [(-1, -0.84, hide), (-0.84, 0.84, leather), (0.84, 1, hide)]:
        surface(
            [
                [
                    vertex(strap(i / 12, u), spine(strap(i / 12, u)[2]), c)
                    for u in [left, right]
                ]
                for i in range(13)
            ],
            False,
        )
for a, b in [
    ((-0.06, 1.25), (0, 1.316)),
    ((0, 1.316), (0.061, 1.255)),
    ((0.061, 1.255), (0, 1.19)),
    ((0, 1.19), (-0.06, 1.25)),
]:
    cord("spine_02", brass, [(a[0], 0.186, a[1], 0.008), (b[0], 0.186, b[1], 0.008)], 5)
# Rolled collar and folded hood.
loft(
    "spine_03",
    wax,
    [
        (1.36, 0.146, 0.119),
        (1.46, 0.242, 0.184),
        (1.532, 0.179, 0.17),
        (1.559, 0.121, 0.136),
    ],
)
loft(
    "spine_03",
    navy,
    [
        (1.299, 0.039, 0.037, 0, 0.148),
        (1.35, 0.124, 0.065, 0, 0.139),
        (1.41, 0.193, 0.103, 0, 0.118),
        (1.501, 0.211, 0.12, 0, 0.106),
        (1.554, 0.144, 0.082, 0, 0.082),
    ],
)
for i in range(2):
    cord(
        "spine_03",
        ("182639", "415673")[i],
        [
            (
                0.193 * t,
                0.24 - 0.12 * t * t,
                1.41 + 0.101 * abs(t) + i * 0.019,
                0.017 - i * 0.008,
            )
            for t in [-1, -0.65, -0.28, 0, 0.28, 0.65, 1]
        ],
    )
loft("neck_01", dark, [(1.49, 0.109, 0.11), (1.582, 0.1, 0.104)])
skin = "a66746"
loft(
    "Head",
    skin,
    [
        (1.531, 0.052, 0.079, 0, -0.038),
        (1.574, 0.086, 0.102, 0, -0.023),
        (1.651, 0.11, 0.115, 0, -0.014),
        (1.754, 0.104, 0.11),
        (1.798, 0.068, 0.07),
    ],
)
oval("Head", skin, 0, -0.128, 1.632, 0.02, 0.025, 0.031)
for s in [-1, 1]:
    oval("Head", skin, 0.104 * s, 0, 1.642, 0.017, 0.024, 0.038)
    cord(
        "Head",
        dark,
        [(s * 0.024, -0.129, 1.658, 0.005), (s * 0.074, -0.105, 1.665, 0.008)],
    )
    oval("Head", dark, s * 0.091, -0.042, 1.68, 0.02, 0.036, 0.048)
oval("Head", "181921", 0, 0.013, 1.716, 0.136, 0.144, 0.142, 14)
# Layered, wind-swept curled locks. Keep the roots on the scalp.
for i in range(42):
    a = i * 2.4
    t = i / 42
    r = 0.119 * (1 - 0.43 * t)
    x, y = r * sin(a), r * cos(a)
    z = 1.675 + 0.15 * t + min(0, y) * -0.51
    length = random.uniform(0.067, 0.126)
    c = random.choice(["191a22", "161820", "232430", "292833", "191c25"])
    cord(
        "curls",
        c,
        [
            (x * 0.8, y - 0.036, z - 0.023, 0.036),
            (x, y, z + 0.013, 0.044),
            (x + 0.018, y + length * 0.39, z + 0.031, 0.036),
            (x + 0.042, y + length * 0.76, z + 0.016, 0.024),
            (x + 0.079, y + length, z + 0.029, 0.013),
            (x + 0.089, y + length + 0.005, z + 0.048, 0.002),
        ],
        6,
    )


# Overlapping patinated plates with a folded chevron at each lower edge.
def plate(b, center, length, radius, axis, s=1, dome=False):
    x, y, z = center
    profile = (
        [(-0.86, 0.48, edge), (-0.64, 0.72, teal), (-0.32, 0.93, teal), (0, 1, teal)]
        if dome
        else [(-0.42, 0.84, edge), (-0.34, 0.9, teal), (0, 0.96, teal)]
    )
    profile += [
        (0.71, 1, teal),
        (0.77, 1.005, brass),
        (0.89, 1.025, gold),
        (0.95, 1.03, brass),
        (1, 0.99, edge),
        (1, 0.84, edge),
    ]
    rows = []
    for h, r, c in profile:
        row = []
        for i in range(16):
            a = tau * i / 16
            tip = (1 - abs(sin(a))) ** 3
            along = length * (h + 0.46 * tip * max(0, h))
            u = radius * r * cos(a)
            v = radius * r * sin(a)
            p = (
                (x + s * along, y + u, z + v)
                if axis == "arm"
                else (x + v, y + u, z - along)
            )
            tone = random.uniform(0.7, 1.26) if c == teal else random.uniform(0.87, 1.1)
            row.append(
                vertex(
                    p,
                    b,
                    random.choice(["447376", "458481", "356568", "436b67", "597f75"])
                    if c == teal
                    else c,
                    tone,
                )
            )
        rows.append(row)
    surface(rows)
    faces.append(tuple(reversed(rows[0])))


for s, suffix in [(1, "_l"), (-1, "_r")]:
    arm, fore, hand, thigh, calf, foot, tail = [
        name + suffix
        for name in ["upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "coat"]
    ]

    def sleeve(b, c, rings):
        cord(b, c, [(s * x, 0.065, 1.441, r) for x, r in rings], 12)

    sleeve(
        arm,
        navy,
        [
            (0.114, 0.061),
            (0.19, 0.099),
            (0.26, 0.098),
            (0.34, 0.085),
            (0.36, 0.097),
            (0.39, 0.081),
            (0.407, 0.091),
            (0.45, 0.077),
            (0.48, 0.079),
            (0.51, 0.054),
        ],
    )
    sleeve(
        fore,
        wax,
        [
            (0.417, 0.043),
            (0.47, 0.077),
            (0.49, 0.080),
            (0.52, 0.079),
            (0.55, 0.078),
            (0.59, 0.076),
            (0.705, 0.05),
        ],
    )
    sleeve(
        fore, leather, [(0.532, 0.083), (0.548, 0.084), (0.706, 0.056), (0.761, 0.053)]
    )
    sleeve(fore, brass, [(0.712, 0.061), (0.727, 0.059)])
    for i in reversed(range(3)):
        plate(
            fore,
            (s * (0.542 + i * 0.062), 0.065, 1.441),
            0.061,
            0.093 - i * 0.012,
            "arm",
            s,
        )
    # Pauldrons and articulated lames.
    plate(arm, (s * 0.279, 0.065, 1.443), 0.084, 0.116, "arm", s)
    plate(arm, (s * 0.188, 0.065, 1.455), 0.098, 0.132, "arm", s, True)
    oval(arm, brass, s * 0.207, 0.195, 1.451, 0.016, 0.009, 0.016, 7)
    oval(hand, "32282a", s * 0.788, 0.065, 1.44, 0.076, 0.064, 0.057)
    for i in range(4):
        y = 0.024 + i * 0.028
        cord(
            hand,
            "443230",
            [
                (s * 0.797, y, 1.47, 0.019),
                (s * 0.849, y, 1.456, 0.019),
                (s * 0.848, y, 1.404, 0.018),
                (s * 0.811, y, 1.395, 0.015),
            ],
            6,
        )
    cord(
        hand,
        "503935",
        [
            (s * 0.749, 0.032, 1.437, 0.023),
            (s * 0.774, 0.011, 1.397, 0.023),
            (s * 0.813, 0.026, 1.396, 0.019),
        ],
        7,
    )
    x = s * 0.089
    loft(
        thigh,
        "2d303d",
        [
            (0.484, 0.072, 0.077),
            (0.53, 0.086, 0.084),
            (0.573, 0.084, 0.093),
            (0.602, 0.093, 0.092),
            (0.655, 0.082, 0.086),
            (0.799, 0.103, 0.119),
            (0.921, 0.103, 0.113),
            (0.97, 0.062, 0.07),
        ],
        10,
        x,
    )
    loft(
        calf,
        leather,
        [
            (0.09, 0.059, 0.062, x, 0.033),
            (0.15, 0.063, 0.071, x, 0.028),
            (0.34, 0.083, 0.086, x, 0.016),
            (0.451, 0.081, 0.082, x, 0),
            (0.509, 0.086, 0.084, x, 0),
            (0.56, 0.067, 0.068, x, 0),
        ],
        10,
    )
    for i in reversed(range(4)):
        plate(
            calf,
            (x, 0.006 + i * 0.007, 0.464 - i * 0.082),
            0.088,
            0.093 - i * 0.008,
            "shin",
        )
    loft(
        foot,
        "392e2b",
        [
            (0.015, 0.082, 0.144, x, -0.036),
            (0.06, 0.081, 0.146, x, -0.038),
            (0.083, 0.075, 0.132, x, -0.032),
            (0.121, 0.065, 0.079, x, 0.023),
            (0.161, 0.059, 0.066, x, 0.031),
        ],
        10,
    )
    loft(
        foot,
        "191c24",
        [(0.001, 0.077, 0.14), (0.013, 0.085, 0.151), (0.039, 0.084, 0.15)],
        10,
        x,
        -0.037,
    )
    loft(foot, hide, [(0.097, 0.072, 0.09), (0.123, 0.071, 0.085)], 10, x, 0.019)
    # Two independent seams, two hinged sections each. Keep the centre
    # slit open and start the front edge outside the lifted thigh.
    rows = []
    for j in range(15):
        t = j / 14
        row = []
        for i in range(25):
            u = i / 24
            a = -0.76 + 0.99 * t + u * (2.34 - 1.08 * t)
            fold = sin(u * 5 * pi + t * 0.78) * 0.134 * t
            x = s * (cos(a) * (0.218 + 0.245 * t) * (1 + fold) + 0.016 * t * t)
            y = sin(a) * (0.157 + 0.201 * t) * (1 + fold) + 0.012 + 0.23 * t * t
            z = 0.982 - t * (
                0.592 + 0.183 * u + 0.043 * sin(3 * pi * u) + 0.026 * s * u
            )
            top = max(0, 1 - t * 4.7)
            bottom = min(1, max(0, (t - 0.32) * 2.45))
            blend = {"pelvis": top, tail: 1 - top - bottom, "hem" + suffix: bottom}
            row.append(
                vertex(
                    (x, y, z),
                    blend,
                    "455570" if j == 13 else navy if j < 13 else "26384e",
                    random.uniform(0.81, 1.12) * (1 + fold * 2),
                )
            )
        rows.append(row)
    surface(rows, False)

# Hinged oil lamp. The flame and aura use the game's live light.
x, y = 0.22, 0.195
cord(
    "lamp",
    brass,
    [
        (x - 0.042, y, 0.919, 0.008),
        (x - 0.039, y, 0.971, 0.009),
        (x, y, 0.992, 0.01),
        (x + 0.039, y, 0.971, 0.009),
        (x + 0.042, y, 0.919, 0.008),
    ],
)
loft(
    "lamp",
    brass,
    [
        (0.873, 0.082, 0.082),
        (0.89, 0.088, 0.088),
        (0.929, 0.049, 0.049),
        (0.944, 0.029, 0.029),
    ],
    8,
    x,
    y,
)
for z in [0.731, 0.8, 0.875]:
    loft("lamp", gold, [(z, 0.081, 0.081), (z + 0.012, 0.082, 0.082)], 8, x, y)
for i in range(8):
    a = tau * i / 8
    cord(
        "lamp",
        brass,
        [(x + 0.074 * cos(a), y + 0.074 * sin(a), z, 0.007) for z in [0.734, 0.884]],
        5,
    )
loft(
    "lamp",
    brass,
    [(0.707, 0.039, 0.039), (0.729, 0.081, 0.081), (0.737, 0.078, 0.078)],
    8,
    x,
    y,
)
mesh = bpy.data.meshes.new("Drowned Shore")
mesh.from_pydata(verts, [], faces)
mesh.update()
obj = bpy.data.objects.new("Oilskin", mesh)
bpy.context.collection.objects.link(obj)
obj.parent = rig
obj.modifiers.new("Skeleton", "ARMATURE").object = rig
groups = {b.name: obj.vertex_groups.new(name=b.name) for b in rig.data.bones}
for i, blend in enumerate(weights):
    for name, value in blend.items():
        if value > 0:
            groups[name].add([i], value, "REPLACE")
color = mesh.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
for v, c in zip(color.data, colors):
    v.color = c
mask = mesh.attributes.new("_DYE", "FLOAT", "POINT")
for datum, value in zip(mask.data, dyes):
    datum.value = value
for f in mesh.polygons:
    f.use_smooth = True
bpy.ops.export_scene.gltf(
    filepath=str(output.resolve()),
    export_animations=False,
    export_vertex_color="ACTIVE",
    export_materials="NONE",
    export_all_vertex_colors=True,
    export_attributes=True,
    export_normals=False,
)


# Preserve the original 30 Hz quaternion samples. Both sets have the same bind
# orientations but the first uses Rigify names. No source mesh data is copied.
def read(path):
    data = path.read_bytes()
    end = 20 + struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:end]), bytearray(data[end + 8 :])


doc, buffer = read(output)
nodes = {node["name"]: i for i, node in enumerate(doc["nodes"])}
doc["animations"] = []
names = {
    "DEF-hips": "pelvis",
    "DEF-spine.001": "spine_01",
    "DEF-spine.002": "spine_02",
    "DEF-spine.003": "spine_03",
    "DEF-head": "Head",
    "DEF-neck": "neck_01",
}
for old, new in zip(
    ("shoulder", "upper_arm", "forearm", "hand", "thigh", "shin", "foot", "toe"),
    ("clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball"),
):
    for side in "LR":
        names["DEF-" + old + "." + side] = new + "_" + side.lower()


def accessor(values, kind):
    while len(buffer) % 4:
        buffer.append(0)
    start = len(buffer)
    for row in values:
        buffer.extend(struct.pack("<" + "f" * len(row), *row))
    index = len(doc["bufferViews"])
    doc["bufferViews"].append(
        dict(buffer=0, byteOffset=start, byteLength=len(buffer) - start)
    )
    a = dict(bufferView=index, componentType=5126, count=len(values), type=kind)
    if kind == "SCALAR":
        a.update(min=values[0], max=values[-1])
    doc["accessors"].append(a)
    return len(doc["accessors"]) - 1


def add_clip(title, times, tracks):
    out = dict(name=title, samplers=[], channels=[])
    time = accessor([[x] for x in times], "SCALAR")
    for (name, path), rows in tracks.items():
        static = all(max(col) - min(col) < 0.00001 for col in zip(*rows))
        if static:
            rows = rows[:1]
        sampler = len(out["samplers"])
        out["channels"].append(
            dict(sampler=sampler, target=dict(node=nodes[name], path=path))
        )
        out["samplers"].append(
            dict(
                input=accessor([[0]], "SCALAR") if static else time,
                output=accessor(rows, "VEC4" if path == "rotation" else "VEC3"),
            )
        )
    doc["animations"].append(out)


def transfer(path, clips):
    src, data = read(path)

    def get(i):
        a = src["accessors"][i]
        view = src["bufferViews"][a["bufferView"]]
        n = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
        offset = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        return list(
            struct.iter_unpack(
                "<" + "f" * n, data[offset : offset + 4 * n * a["count"]]
            )
        )

    for a in src["animations"]:
        if a["name"] not in clips:
            continue
        tracks = {}
        for c in a["channels"]:
            target = c["target"]
            name = src["nodes"][target["node"]]["name"]
            name = names.get(name, name)
            if name not in nodes or name == "root" or target["path"] == "scale":
                continue
            if target["path"] == "translation" and name != "pelvis":
                continue
            sampler = a["samplers"][c["sampler"]]
            times = [x[0] for x in get(sampler["input"])]
            values = get(sampler["output"])
            if target["path"] == "translation":
                values = [(x, y, z + 0.09 * (z - 0.104) / 0.812) for x, y, z in values]
            tracks[name, target["path"]] = values
        assert all(len(v) == len(times) for v in tracks.values())
        add_clip(a["name"], times, tracks)


transfer(
    first,
    [
        "Idle_Loop",
        "Walk_Loop",
        "Sprint_Loop",
        "Jump_Start",
        "Jump_Loop",
        "Jump_Land",
        "Roll",
        "Hit_Chest",
    ],
)
transfer(second, ["Hit_Knockback"])
# Author original actions on the rebuilt armature, then write their local keys.
import runpy

runpy.run_path(str(Path(__file__).with_name("actions.py")))["animate"](doc, add_clip)
doc["buffers"][0]["byteLength"] = len(buffer)
doc["asset"]["copyright"] = (
    "Original hunter. Base rig and locomotion by Quaternius, CC0 1.0."
)
meta = json.dumps(doc, separators=(",", ":")).encode()
meta += b" " * (-len(meta) % 4)
output.write_bytes(
    struct.pack(
        "<4sIII4s", b"glTF", 2, 28 + len(meta) + len(buffer), len(meta), b"JSON"
    )
    + meta
    + struct.pack("<I4s", len(buffer), b"BIN\0")
    + buffer
)
