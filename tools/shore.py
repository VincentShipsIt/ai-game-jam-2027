"""Run in Blender with --factory-startup --disable-autoexec. See AGENTS.md."""
import gzip
import hashlib
import json
from pathlib import Path
import sys
import zipfile

import bpy
import bmesh
from mathutils import Vector

archive, study = map(Path, sys.argv[sys.argv.index("--") + 1:])
if hashlib.sha256(archive.read_bytes()).hexdigest() != "e96a65ce4040b6b630f04470a60fd523d621c124cfbad062809cf7b94ccf714b":
    raise ValueError("Use the reviewed archive linked in AGENTS.md")
pack = zipfile.ZipFile(archive)
revision = "b0ca9bd96a8072ab36a3a5464f00ed1e06a16d07"
if pack.comment.decode() != revision:
    raise ValueError("Expected KayKit Dungeon Remastered 1.0 at " + revision)
root = next(n[:-len("barrel_large.obj")] for n in pack.namelist() if n.endswith("/obj/barrel_large.obj"))
licence = pack.read(next(n for n in pack.namelist() if n.endswith("/LICENSE.txt")))
if b"Creative Commons Zero, CC0" not in licence or b"Kay Lousberg" not in licence:
    raise ValueError("Check the licence before importing")
# Width, vertical stretch, lateral shear, treatment
pieces = {
    "barrel_large": (1.03, 1.16, 0, "tall staves, bronze hoops"),
    "barrel_small_stack": (2.12, 0.96, 0, "squat casks, bronze hoops"),
    "box_large": (1.24, 0.82, 0, "low coffer with bronze frame"),
    "crates_stacked": (2.32, 0.88, 0, "lower cargo pile, muted bindings"),
    "trunk_large_A": (1.62, 0.94, 0, "dark lid and bronze fittings"),
    "floor_wood_large": (4, 1.6, 0, "thicken landing planks"),
    "stairs_wood": (2.8, 0.76, 0, "shallow quay steps"),
    "table_long_broken": (1.72, 0.92, 0.08, "rack collapsed workbench"),
    "rubble_large": (7, 0.73, -0.22, "flatten and shear slate fall"),
    "wall_broken": (5, 0.84, 0.12, "lean broken seawall"),
    "wall_archedwindow_open": (4.4, 1.25, -0.06, "stretch and lean lookout arch"),
    "torch_lit": (0.66, 1.22, 0, "remove handle, retain bronze fire bowl"),
}
out = Path("assets/library")
out.mkdir(parents=True, exist_ok=True)
study.mkdir(parents=True, exist_ok=True)
manifest = Path("assets.json")
entries = json.loads(manifest.read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
# KayKit's atlas has eight columns and four rows. Bake the gradient into
# vertex colours so no palette texture, UV seams or image requests survive.
palette = study / "dungeon_texture.png"
palette.write_bytes(pack.read(root + palette.name))
image = bpy.data.images.load(str(palette))
pixels = image.pixels[:]
w, h = image.size
colors = {0:"192537", 1:"b77b42", 2:"865334", 4:"67402c", 6:"84603b", 7:"354455",
          9:"b18857", 23:"ff8b21"}


def build(name, width, stretch, lean, treatment):
    # Read geometry only. Never resolve OBJ material paths or extract a scene.
    data = pack.read(root + name + ".obj")
    verts, uvs, faces, corners = [], [], [], []
    for line in data.decode().splitlines():
        fields = line.split()
        if not fields:
            continue
        if fields[0] == "v":
            x, y, z = map(float, fields[1:])
            verts.append(Vector((x, -z, y)))
        elif fields[0] == "vt":
            uvs.append(tuple(map(float, fields[1:3])))
        elif fields[0] == "f":
            pairs = [p.split("/") for p in fields[1:]]
            faces.append([int(p[0])-1 for p in pairs])
            corners.extend(uvs[int(p[1])-1] for p in pairs)
    original = sum(len(f) - 2 for f in faces)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    attr = mesh.color_attributes.new(name="Tint", type="BYTE_COLOR", domain="CORNER")
    for i, (u, v) in enumerate(corners):
        j = (int(v*h)*w + int(u*w))*4
        attr.data[i].color = (*pixels[j:j+3], 1)

    def export(path):
        bpy.ops.export_scene.gltf(filepath=str(path), use_selection=True, export_apply=True,
            export_materials="NONE", export_vertex_color="ACTIVE",
            export_normals=False, export_texcoords=False, export_animations=False,
            export_cameras=False, export_lights=False)

    export(study / (name + ".glb"))
    stone = name.startswith(("wall", "rubble"))
    for i, (u, v) in enumerate(corners):
        tile = int(u*8) + 8*int((1-v)*4)
        hexcode = "46576b" if stone and tile == 1 else colors[tile]
        gain = 0.63 + 0.37*((v*4) % 1)
        if tile == 23:
            gain = 1
        attr.data[i].color_srgb = (*[int(hexcode[k:k+2],16)/255*gain for k in (0,2,4)], 1)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if name == "torch_lit":
        tint = bm.loops.layers.color.active
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.loops[0][tint][2] > f.loops[0][tint][0]], context="FACES")
    landing = name == "floor_wood_large"
    if not landing:
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.0001)
    bmesh.ops.dissolve_limit(bm, angle_limit=0.012, verts=list(bm.verts), edges=list(bm.edges))
    low = Vector(map(min, zip(*(v.co for v in bm.verts))))
    high = Vector(map(max, zip(*(v.co for v in bm.verts))))
    origin = (low+high)*0.5
    origin.z = low.z
    for v in bm.verts:
        v.co = (v.co-origin)*(width/(high.x-low.x))
        v.co.z *= stretch
        v.co.x += v.co.z*lean
        if name.startswith("wall"):
            # Tilt the coping as if one end of the foundation sank.
            v.co.z *= 1 + 0.16 * v.co.x / width
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    # Tide stain around the feet and subtle board-to-board variation.
    tint = mesh.color_attributes["Tint"]
    for poly in mesh.polygons:
        variation = 0.86 + 0.14 * ((poly.index * 17) % 13) / 12
        for i in poly.loop_indices:
            z = mesh.vertices[mesh.loops[i].vertex_index].co.z
            r, g, b, a = tint.data[i].color
            if r < 0.85:
                fade = variation * (0.44 + 0.56 * min(1, z / 0.38))
                tint.data[i].color = (r*fade, g*fade, b*fade, a)
    slug = name.lower().replace("_","-")
    for far in (True, False):
        if far and (landing or len(mesh.vertices) < 300):
            continue
        if far:
            mod = obj.modifiers.new("Distance", "DECIMATE")
            mod.ratio = 0.53
        elif landing:
            # The planks already have chamfers. A second bevel buckles the seams.
            mod = obj.modifiers.new("Plank edges", "DECIMATE")
            mod.ratio = 0.96
        else:
            mod = obj.modifiers.new("Worn edges", "BEVEL")
            mod.width = 0.013 if stone else 0.007
            mod.segments = 1
            mod.angle_limit = 0.85
            # Collapse the least visible cuts first, including coplanar bevel strips.
            evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
            count = sum(len(f.vertices) - 2 for f in evaluated.data.polygons)
            reduce = obj.modifiers.new("Silhouette", "DECIMATE")
            reduce.ratio = min(1, original * 0.94 / count)
        path = study / (slug + ("-far" if far else "-near") + ".glb")
        export(path)
        if not landing and not far:
            obj.modifiers.remove(reduce)
        obj.modifiers.remove(mod)
        raw = path.read_bytes()
        doc = json.loads(raw[20:20+int.from_bytes(raw[12:16],"little")])
        prim, = doc["meshes"][0]["primitives"]
        assert "COLOR_0" in prim["attributes"]
        packed = gzip.compress(raw, mtime=0)
        target = out / (slug + ("-far" if far else "") + ".bin")
        target.write_bytes(packed)
        finish = "weld, decimate" if far else "weld, bevel and simplify"
        if landing:
            finish = "retain original chamfers, simplify plank edges"
        entries[target.relative_to("assets").as_posix()] = dict(
            sha256=hashlib.sha256(packed).hexdigest(), size=len(packed),
            source="Kay Lousberg, KayKit Dungeon Remastered 1.0, https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
            licence="CC0 1.0", file=name+".obj", sourceSha256=hashlib.sha256(data).hexdigest(),
            changes=treatment + ", dissolve, bake colours and tide stain, " + finish,
            sourceTriangles=original, triangles=doc["accessors"][prim["indices"]]["count"]//3)
    bpy.data.objects.remove(obj, do_unlink=True)


for name, spec in pieces.items():
    build(name, *spec)
manifest.write_text(json.dumps(dict(sorted(entries.items())), indent=2, ensure_ascii=False)+"\n")
