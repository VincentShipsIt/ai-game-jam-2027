"""Original key poses for the Blender armature, expressed in the export's Y-up frame.

Each key specifies pelvis height, spine lean and turn in degrees, then the
two glove targets relative to the chest. Each glove also has a blade vector.
The pole vectors choose the side of each two-bone bend. Between poses the
player interpolates local rotations, preserving bone lengths.
"""

from math import radians, sqrt
from mathutils import Matrix, Quaternion, Vector

X, Y, Z = [Vector(a) for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1))]


def rot(axis, degrees):
    return Quaternion(axis, radians(degrees))


def pose(
    height=0.94,
    lean=7,
    turn=0,
    r=(-0.41, -0.43, 0.13, -0.7, -0.31, 0.76),
    l=(0.41, -0.43, 0.13, 0.7, -0.31, 0.76),
    feet=None,
    tilt=0,
    bank=0,
    hips=0,
    look=0,
    shift=0,
):
    return locals()


def animate(doc, add_clip):
    nodes = {n["name"]: n for n in doc["nodes"]}
    parents = {
        doc["nodes"][i]["name"]: name
        for name, n in nodes.items()
        for i in n.get("children", [])
    }

    def bind(name):
        x, y, z, w = nodes[name].get("rotation", (0, 0, 0, 1))
        return Quaternion((w, x, y, z))

    def offset(name):
        return Vector(nodes[name]["translation"])

    def solve(key):
        rotations = {"root": bind("root")}
        points = {"root": Vector((0, 0, 0))}
        tracks = {}

        def locate(name):
            p = parents[name]
            return points[p] + rotations[p] @ offset(name)

        def setq(name, world=None):
            parent = rotations[parents[name]]
            local = parent.inverted() @ world if world is not None else bind(name)
            rotations[name] = parent @ local
            points[name] = locate(name)
            tracks[name, "rotation"] = (local.x, local.y, local.z, local.w)

        def limb(upper, lower, end, target, pole):
            origin = locate(upper)
            a, b = offset(lower).length, offset(end).length
            d = target - origin
            length = min(a + b - 0.0001, max(abs(a - b) + 0.001, d.length))
            d.normalize()
            elbow = (pole - d * d.dot(pole)).normalized()
            reach = (length * length + a * a - b * b) / (2 * length)
            line = d * reach + elbow * sqrt(max(0, a * a - reach * reach))
            for bone, axis in [(upper, line), (lower, d * length - line)]:
                rest = rotations[parents[bone]] @ bind(bone)
                setq(bone, (rest @ Y).rotation_difference(axis) @ rest)

        base = rot(Z, key["bank"]) @ rot(X, key["tilt"])
        pelvis = base @ rot(Y, key["hips"])
        setq("pelvis", pelvis @ rot(X, 14.46))
        points["pelvis"] = Vector((0, key["height"], -0.05 + key["shift"]))
        tracks["pelvis", "translation"] = tuple(
            rotations["root"].inverted() @ points["pelvis"]
        )
        for i, b in enumerate(["spine_01", "spine_02", "spine_03"]):
            f = (i + 1) / 3
            q = (
                base
                @ rot(Y, key["hips"] * (1 - f) + key["turn"] * f)
                @ rot(X, key["lean"] * f)
            )
            setq(b, q @ rot(X, [7, -1.83, -1.86][i]))
        setq("neck_01", q)
        setq(
            "Head",
            base
            @ rot(Y, key["turn"] * 0.37 + key["look"])
            @ rot(X, key["lean"] * 0.34),
        )
        for sign, side in [(-1, "r"), (1, "l")]:
            setq("clavicle_" + side)
            glove = key[side]
            target = points["spine_03"] + base @ Vector(glove[:3])
            # +Z of a fist is the thumb side, hence +Y on the grip socket.
            blade = base @ Vector(glove[3:]).normalized()
            knuckles = base @ Vector((sign * 0.22, -0.72, 0.68))
            across = knuckles.cross(blade).normalized()
            hand = (
                Matrix((across, blade.cross(across), blade))
                .transposed()
                .to_quaternion()
            )
            wrist = target - hand @ Vector((sign * 0.034, 0.0731, 0))
            limb(
                "upperarm_" + side,
                "lowerarm_" + side,
                "hand_" + side,
                wrist,
                base @ Vector((sign, -0.77, -0.49)),
            )
            setq("hand_" + side, hand)
            feet = key["feet"]
            if feet:
                x, y, z, pitch = feet[0 if sign < 0 else 1]
            else:
                x, y, z, pitch = sign * 0.193, 0.104 - key["height"], sign * 0.182, 0
            planted = feet is None or feet is wide
            frame = Quaternion() if planted else base
            ankle = points["pelvis"] + frame @ Vector(
                (x, 0.104 - key["height"] if planted else y, z - key["shift"])
            )
            limb(
                "thigh_" + side,
                "calf_" + side,
                "foot_" + side,
                ankle,
                base @ Vector((sign * 0.38, 0, 1)),
            )
            setq("foot_" + side, frame @ rot(Y, sign * 10) @ rot(X, pitch + 120.74))
            setq("ball_" + side)
        return tracks

    def clip(name, keys):
        poses = [solve(p) for t, p in keys]
        add_clip(
            name, [t for t, p in keys], {k: [p[k] for p in poses] for k in poses[0]}
        )

    wide = ((-0.47, -0.42, -0.19, 0), (0.39, -0.42, 0.16, 0))
    guard = pose(
        0.89,
        13,
        -13,
        (-0.45, -0.29, 0.21, -0.72, 0.19, 0.68),
        (0.48, -0.22, 0.3, 0.78, 0.26, 0.51),
    )
    open_r = (-0.66, 0.08, 0.04, -1, 0.29, 0.12)
    open_l = (0.66, 0.08, 0.04, 1, 0.29, 0.12)
    low_r = (-0.49, -0.38, 0.22, -0.94, -0.21, 0.17)
    low_l = (0.49, -0.38, 0.22, 0.94, -0.21, 0.17)
    high_r = (-0.31, 0.52, 0.11, -0.49, 0.94, -0.04)
    high_l = (0.31, 0.52, 0.11, 0.49, 0.94, -0.04)
    split = ((-0.24, -0.71, -0.43, 55), (0.29, -0.22, 0.33, 19))
    trail = ((-0.22, -0.61, -0.58, 67), (0.19, -0.74, -0.29, 53))
    # A short outside cut, opposite return, then both arms cut through a wide V.
    clip(
        "Quick",
        [
            (0, guard),
            (0.1, pose(0.88, 9, 36, open_r, low_l)),
            (0.23, pose(0.79, 26, -42, (0.22, -0.14, 0.55, 0.95, -0.24, 0.4), open_l)),
            (0.36, pose(0.82, 14, -38, low_r, high_l)),
            (0.51, pose(0.76, 27, 42, open_r, (-0.23, -0.27, 0.52, -1, -0.28, 0.19))),
            (
                0.64,
                pose(
                    0.72,
                    26,
                    10,
                    (-0.06, 0.21, 0.56, 0.64, 0.82, 0.22),
                    (0.1, 0.34, 0.46, -0.71, 0.89, 0.16),
                ),
            ),
            (0.81, pose(0.91, 4, -8, open_r, open_l)),
            (0.91, pose(0.79, 20, -11, low_r, low_l)),
            (1, guard),
        ],
    )
    # Progress .4 is a fully stationary, indefinitely holdable anticipation.
    loaded = pose(
        0.8,
        -16,
        26,
        (-0.16, 0.54, 0.11, 0.06, 0.94, -0.63),
        (0.15, 0.55, 0.1, 0.19, 0.88, -0.7),
        shift=-0.10,
    )
    clip(
        "Heavy",
        [
            (0, guard),
            (0.19, pose(0.82, -3, 19, open_r, open_l)),
            (0.4, loaded),
            (0.51, pose(0.89, 0, 15, high_r, high_l)),
            (
                0.66,
                pose(
                    0.64,
                    45,
                    -25,
                    (-0.24, -0.22, 0.57, -0.19, -0.58, 0.91),
                    (0.21, -0.29, 0.48, 0.17, -0.65, 0.83),
                    shift=0.18,
                ),
            ),
            (0.8, pose(0.62, 49, -29, low_r, low_l, shift=0.15)),
            (1, guard),
        ],
    )
    clip(
        "Flight",
        [
            (0, pose(0.99, 18, 45, low_r, high_l, split, 27, -22)),
            (
                0.29,
                pose(
                    1,
                    13,
                    51,
                    (-0.59, 0.12, -0.21, -0.91, 0.37, -0.3),
                    (0.25, 0.33, 0.41, -0.33, 1, 0.15),
                    split,
                    21,
                    -24,
                ),
            ),
            (
                0.56,
                pose(
                    1,
                    7,
                    -9,
                    (-0.68, 0.04, 0.05, -1, 0, -0.17),
                    (0.69, 0, 0.06, 1, 0, -0.18),
                    trail,
                    32,
                    14,
                ),
            ),
            (
                0.78,
                pose(
                    0.98,
                    14,
                    -55,
                    (-0.25, 0.04, 0.52, 0.91, 0.39, 0.2),
                    (0.55, -0.16, -0.26, 0.98, -0.3, -0.24),
                    trail,
                    28,
                    33,
                ),
            ),
            (1, pose(0.99, 16, -24, low_r, open_l, split, 22, 10)),
        ],
    )
    point = pose(
        1,
        0,
        0,
        (-0.098, 0.55, 0.21, 0.06, 1, 0.17),
        (0.098, 0.55, 0.21, -0.06, 1, 0.17),
        ((-0.29, -0.84, -0.09, 61), (0.25, -0.72, -0.34, 75)),
        149,
        -13,
    )
    clip(
        "Dive",
        [
            (0, pose(0.99, 10, 0, open_r, open_l, split, 40)),
            (0.23, pose(1, 18, 0, high_r, high_l, split, 99, -10)),
            (0.48, point),
            (0.68, point),
            (
                0.79,
                pose(
                    0.79,
                    31,
                    0,
                    (-0.2, 0.26, 0.54, -0.22, 0.31, 0.89),
                    (0.2, 0.26, 0.54, 0.22, 0.31, 0.89),
                    trail,
                    54,
                ),
            ),
            (0.89, pose(0.48, 58, 0, low_r, low_l)),
            (1, pose(0.65, 32, 0, low_r, low_l)),
        ],
    )
    clip(
        "Rising",
        [
            (0, guard),
            (
                0.25,
                pose(0.52, 52, -45, low_r, (0.58, -0.13, -0.08, 0.87, -0.37, -0.35)),
            ),
            (0.46, pose(0.79, 14, 9, (-0.43, 0.17, 0.48, -0.52, 0.68, 0.65), low_l)),
            (
                0.64,
                pose(
                    1,
                    -11,
                    32,
                    (-0.32, 0.56, 0.08, -0.14, 1, 0.11),
                    (0.56, -0.27, -0.11, 0.82, -0.6, -0.21),
                    ((-0.18, -0.34, 0.27, 44), (0.19, -0.85, -0.22, 23)),
                    0,
                    -13,
                ),
            ),
            (1, pose(0.92, 4, 15, open_r, low_l)),
        ],
    )
    clip(
        "Counter",
        [
            (0, pose(0.52, 51, -37, low_r, low_l, wide, 0, -16)),
            (
                0.24,
                pose(
                    0.53,
                    36,
                    -38,
                    (0.05, -0.2, 0.47, 0.77, 0.24, 0.71),
                    high_l,
                    wide,
                    0,
                    -18,
                ),
            ),
            (
                0.5,
                pose(
                    0.46,
                    51,
                    39,
                    (-0.63, -0.18, 0.08, -1, -0.04, 0.15),
                    (0.52, -0.17, -0.18, 0.83, -0.19, -0.46),
                    wide,
                    0,
                    24,
                ),
            ),
            (0.71, pose(0.55, 29, 41, open_r, low_l, wide)),
            (1, guard),
        ],
    )
    braced = ((-0.28, -0.35, 0.61, -58), (0.25, -0.17, 0.66, -61))
    clip(
        "Wrench",
        [
            (0, pose(0.95, 14, 9, low_r, low_l, braced, -13)),
            (
                0.33,
                pose(
                    0.93,
                    35,
                    0,
                    (-0.22, 0.11, 0.48, -0.33, 0.79, 0.43),
                    (0.23, 0.14, 0.51, 0.31, 0.85, 0.39),
                    braced,
                    -8,
                ),
            ),
            (
                0.67,
                pose(
                    0.95,
                    -15,
                    25,
                    (-0.57, 0.14, 0.08, -0.83, 0.41, 0.13),
                    (0.57, -0.15, -0.06, 0.78, 0.28, 0.33),
                    ((-0.44, -0.24, 0.61, -58), (0.46, -0.15, 0.62, -61)),
                    -38,
                    -22,
                ),
            ),
            (
                0.85,
                pose(
                    1,
                    -15,
                    -13,
                    open_r,
                    low_l,
                    ((-0.34, -0.6, 0.57, -37), (0.22, -0.58, 0.57, -40)),
                    -67,
                    17,
                ),
            ),
            (1, pose(1, 2, -22, open_r, open_l, split, -44, 16)),
        ],
    )
    for name, pitch, legs, arm, other in [
        (
            "Hang",
            -29,
            ((-0.25, -0.84, -0.19, 39), (0.32, -0.53, 0.22, 14)),
            low_r,
            low_l,
        ),
        ("Swing", -27, split, open_r, open_l),
        ("Reel", -10, split, high_r, low_l),
        ("Zip", 54, trail, low_r, low_l),
    ]:
        keys = []
        for t, k in [(0, 0), (0.25, 1), (0.5, 0), (0.75, -1), (1, 0)]:
            feet = [
                (x, y + 0.074 * k * s, z + 0.132 * k * s, a + 9 * k * s)
                for (x, y, z, a), s in zip(legs, (-1, 1))
            ]
            keys.append(
                (
                    t,
                    pose(
                        0.99,
                        6 + k * 7,
                        k * 16,
                        arm,
                        other,
                        feet,
                        pitch + 6 * k,
                        8 * k,
                        look=-13 * k,
                    ),
                )
            )
        clip(name, keys)
    for name, tilt in [("Climb", 0), ("Ceiling", -86), ("Shake", -8)]:
        keys = []
        for t, k in [(0, 1), (0.25, 0), (0.5, -1), (0.75, 0), (1, 1)]:
            stride = k if name != "Shake" else 0.23 * k
            feet = [(s * 0.25, -0.51 + stride * s * 0.21, 0.33, -22) for s in (-1, 1)]
            hands = [
                (s * 0.29, 0.285 - stride * s * 0.24, 0.34, s * 0.4, 0.9, 0.03)
                for s in (-1, 1)
            ]
            keys.append(
                (
                    t,
                    pose(
                        1,
                        9,
                        9 * k,
                        *hands,
                        feet,
                        tilt,
                        k * (19 if name == "Shake" else 5),
                        look=9 * k,
                    ),
                )
            )
        clip(name, keys)
    # Give the long coat and belt room behind the sliding hip.
    slide_feet = ((-0.29, -0.37, 0.79, -26), (0.35, -0.28, 0.37, -8))

    def slide(k):
        return pose(
            0.4 + 0.02 * k,
            -5,
            13 + 7 * k,
            (-0.58, -0.16, 0.22, -0.9, 0.13, 0.34),
            (0.42, -0.38, -0.16, 0.81, 0.11, -0.53),
            slide_feet,
            -9,
            9,
            look=-11,
        )

    clip(
        "Slide",
        [
            (0, slide(0)),
            (0.25, slide(1)),
            (0.5, slide(0)),
            (0.75, slide(-1)),
            (1, slide(0)),
        ],
    )
    flat = ((-0.23, -0.88, 0.06, -8), (0.18, -0.83, 0.08, -12))
    clip(
        "Down",
        [
            (0, pose(0.84, -18, 16, open_r, low_l)),
            (
                0.43,
                pose(
                    0.64,
                    -9,
                    -6,
                    low_r,
                    open_l,
                    ((-0.22, -0.57, 0.21, -17), (0.17, -0.47, 0.19, -12)),
                    -32,
                    -12,
                ),
            ),
            (0.75, pose(0.2, 4, 5, low_r, open_l, flat, -87, 0)),
            (1, pose(0.2, 3, 4, low_r, low_l, flat, -90)),
        ],
    )
    for name in ["Sword", "Lance"]:
        clip(
            name,
            [
                (0, guard),
                (0.39, pose(0.81, -5, 37, high_r, open_l)),
                (0.67, pose(0.71, 29, -36, low_r, low_l)),
                (1, guard),
            ],
        )
