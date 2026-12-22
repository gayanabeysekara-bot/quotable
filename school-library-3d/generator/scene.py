"""Blender/Cycles stage.  usage: python scene.py WORKDIR WEBDIR  bake|outdoors|render NAME...|export"""
import sys, os, json, math, time, gzip, base64
import numpy as np
import bpy, mathutils
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import model

WORK, WEB, CMD, ARGS = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
TEX = f"{WORK}/tex"
Q = float(os.environ.get("QUALITY", 1))                 # sample multiplier
SUN = np.array([.45, .80, -.62]); SUN = SUN / np.linalg.norm(SUN)
SUN_E, SUN_C, SKY_E = 9.0, (1.0, .86, .68), 1.5
ATLAS, DENS = 2048, 1.2

# name: (albedo map, normal map, roughness, metalness, normal strength, emission)
MATS = dict(
    oak=("oak", "oak_n", .46, 0, .5, 0), floor=("floor", "floor_n", .34, 0, .5, 0), plaster=("plaster", "plaster_n", .9, 0, .5, 0),
    white=("plaster", "plaster_n", .92, 0, .3, 0), steel=(None, None, .42, .5, 0, 0), brass=(None, None, .27, 1, 0, 0),
    fabric=("fabric", "fabric_n", .95, 0, .6, 0), leaf=(None, None, .42, 0, 0, 0), gloss=(None, None, .22, 0, 0, 0),
    paper=(None, None, .9, 0, 0, 0), book=("spines", None, .55, 0, 0, 0), print=("prints", None, .7, 0, 0, 0),
    print_gloss=("prints", None, .2, 0, 0, 0), screen=("prints", None, .3, 0, 0, 1.1), glow=(None, None, .6, 0, 0, 3.0), bulb=(None, None, .6, 0, 0, 5.5))

VIEWS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "views.json")))

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"
PR = json.load(open(f"{TEX}/prints.json"))
LM, VB, GLASS, LIGHTS = model.build(PR)


# ------------------------------------------------------------ materials
def image(name, data=False):
    im = bpy.data.images.get(name + ".jpg") or bpy.data.images.load(f"{TEX}/{name}.jpg")
    im.colorspace_settings.name = "Non-Color" if data else "sRGB"
    return im


bake_img = bpy.data.images.new("bake", ATLAS, ATLAS, float_buffer=True, alpha=True)
MT = {}
for nm, (alb, nrm, rough, metal, ns, em) in MATS.items():
    m = bpy.data.materials.new(nm); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links
    out, pb = N["Material Output"], N["Principled BSDF"]
    col = N.new("ShaderNodeVertexColor"); col.layer_name = "Col"; base = col.outputs[0]
    uv = N.new("ShaderNodeUVMap"); uv.uv_map = "UV0"
    if alb:
        t = N.new("ShaderNodeTexImage"); t.image = image(alb); L.new(uv.outputs[0], t.inputs[0])
        mx = N.new("ShaderNodeVectorMath"); mx.operation = "MULTIPLY"; L.new(t.outputs[0], mx.inputs[0]); L.new(base, mx.inputs[1]); base = mx.outputs[0]
    L.new(base, pb.inputs["Base Color"])
    pb.inputs["Roughness"].default_value = rough; pb.inputs["Metallic"].default_value = metal
    if nrm:
        t = N.new("ShaderNodeTexImage"); t.image = image(nrm, True); L.new(uv.outputs[0], t.inputs[0])
        nm_ = N.new("ShaderNodeNormalMap"); nm_.uv_map = "UV0"; nm_.inputs["Strength"].default_value = ns
        L.new(t.outputs[0], nm_.inputs["Color"]); L.new(nm_.outputs[0], pb.inputs["Normal"])
    if nm == "fabric": pb.inputs["Sheen Weight"].default_value = .25
    if em:
        L.new(base, pb.inputs["Emission Color"]); pb.inputs["Emission Strength"].default_value = em
    full = pb.outputs[0]
    if nm == "leaf":
        tr = N.new("ShaderNodeBsdfTranslucent"); L.new(base, tr.inputs[0]); ms = N.new("ShaderNodeMixShader"); ms.inputs[0].default_value = .35
        L.new(pb.outputs[0], ms.inputs[1]); L.new(tr.outputs[0], ms.inputs[2]); full = ms.outputs[0]; L.new(full, out.inputs[0])
    df = N.new("ShaderNodeBsdfDiffuse")
    if nm in ("bulb", "glow"): df.inputs[0].default_value = (.02, .02, .02, 1)
    else: L.new(base, df.inputs[0])
    bi = N.new("ShaderNodeTexImage"); bi.image = bake_img; u1 = N.new("ShaderNodeUVMap"); u1.uv_map = "UV1"; L.new(u1.outputs[0], bi.inputs[0])
    N.active = bi
    MT[nm] = (m, out, full, df.outputs[0])


def use(bake):
    for m, out, full, df in MT.values(): m.node_tree.links.new(df if bake else full, out.inputs[0])


# ------------------------------------------------------------ lightmap atlas packing (shelf algorithm)
def cat(b):
    return dict(p=np.concatenate(b.p), n=np.concatenate(b.n), u=np.concatenate(b.u), c=np.concatenate(b.c), t=np.concatenate(b.t), q=b.q)


LM = {k: cat(b) for k, b in LM.items()}; VB = {k: cat(b) for k, b in VB.items()}
req = []
for k, b in LM.items():
    b["u1"] = np.zeros((len(b["p"]), 2))
    for q in b["q"]:
        if q[1] != "edge": req.append((k, q[0], *(max(2, round(v * DENS)) for v in q[1:3])))
RECTS, x, y, rh = [], 0, 0, 0
for k, i0, w, h in sorted(req, key=lambda r: (-min(r[2:]), -max(r[2:]))):
    rot = h > w
    a, c = (h, w) if rot else (w, h)
    if x + a + 3 > ATLAS: x, y, rh = 0, y + rh, 0
    X0, Y0 = x + 1, y + 1; x += a + 3; rh = max(rh, c + 3)
    e = .4; lo = np.array([X0 + e, Y0 + e]); hi = np.array([X0 + a - e, Y0 + c - e])
    uv = np.array([[lo[0], lo[1]], [hi[0], lo[1]], [hi[0], hi[1]], [lo[0], hi[1]]])
    if rot: uv = uv[[0, 3, 2, 1]]
    LM[k]["u1"][i0:i0 + 4] = uv / ATLAS
    RECTS.append((X0, Y0, a, c))
assert y + rh <= ATLAS, f"atlas overflow {y + rh}"
print("atlas rows used", y + rh)
for b in LM.values():
    for q in b["q"]:
        if q[1] == "edge": b["u1"][q[0]:q[0] + 4] = b["u1"][q[2]]


# ------------------------------------------------------------ meshes
def mesh(name, b, mat):
    me = bpy.data.meshes.new(name); p, t = b["p"], b["t"]
    me.vertices.add(len(p)); me.vertices.foreach_set("co", p.astype(np.float32).ravel())
    me.loops.add(t.size); me.loops.foreach_set("vertex_index", t.astype(np.int32).ravel())
    me.polygons.add(len(t)); me.polygons.foreach_set("loop_start", np.arange(0, t.size, 3, dtype=np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(t), bool))
    for nm in ("UV0", "UV1"):
        d = b["u"] if nm == "UV0" else b.get("u1")
        if d is None: continue
        l = me.uv_layers.new(name=nm); l.data.foreach_set("uv", d[t.ravel()].astype(np.float32).ravel())
    if "c" in b:
        a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", np.c_[b["c"], np.ones(len(p))].astype(np.float32).ravel())
    if "u1" not in b:
        a = me.color_attributes.new("Bake", "FLOAT_COLOR", "POINT"); me.color_attributes.active_color = a
    me.update(); me.validate()
    if "n" in b: me.normals_split_custom_set_from_vertices(b["n"].astype(np.float32))
    me.materials.append(mat); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o


OBJ = {("LM",) + k: mesh("LM_%s_%s" % k, b, MT[k[0]][0]) for k, b in LM.items()}
OBJ |= {("VB",) + k: mesh("VB_%s_%s" % k, b, MT[k[0]][0]) for k, b in VB.items()}
for k, o in OBJ.items():
    if k[1] in ("bulb", "glow"): o.visible_shadow = False

g = bpy.data.materials.new("glass"); g.use_nodes = True; nt = g.node_tree; nt.nodes.clear()
o_, tr, gl, mx, lw = (nt.nodes.new("ShaderNode" + n) for n in ("OutputMaterial", "BsdfTransparent", "BsdfGlossy", "MixShader", "Fresnel"))
lw.inputs[0].default_value = 1.3; tr.inputs[0].default_value = (.95, .975, .96, 1); gl.inputs["Roughness"].default_value = 0.0
nt.links.new(lw.outputs[0], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(gl.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o_.inputs[0])


def panes():
    out = []
    for gl in GLASS:
        if gl[0] == "slope": a, b, h = map(np.array, gl[1:]); out.append([a, b, b + [0, 0, h], a + [0, 0, h]])
        else: a, b = map(np.array, gl); out.append([a, [b[0], b[1], a[2]], b, [a[0], a[1], b[2]]])
    return np.array(out, float)


PN = panes()
gls = mesh("glass", dict(p=PN.reshape(-1, 3), t=np.concatenate([[(4 * i, 4 * i + 1, 4 * i + 2), (4 * i, 4 * i + 2, 4 * i + 3)] for i in range(len(PN))]), u=np.zeros((4 * len(PN), 2))), g)
gls.visible_shadow = False
# clock hands, five to four (the web page draws its own, live)
hb = model.Batch()
hands = []
for ang, ln, wd in ((360 * (3 + 55 / 60) / 12, .19, .022), (330, .28, .014)):
    a = math.radians(ang); d, s = np.array([0, -math.sin(a), math.cos(a)]), np.array([0, math.cos(a), math.sin(a)]); c = np.array([model.X - .04, 8.25, 3.35])
    hands.append([c - s * wd / 2 - d * .04, c + s * wd / 2 - d * .04, c + s * wd / 2 + d * ln, c - s * wd / 2 + d * ln])
hm = bpy.data.materials.new("hands"); hm.use_nodes = True; hm.node_tree.nodes["Principled BSDF"].inputs[0].default_value = (.02, .02, .02, 1)
hnd = mesh("hands", dict(p=np.array(hands).reshape(-1, 3), t=np.array([(0, 1, 2), (0, 2, 3), (4, 5, 6), (4, 6, 7)]), u=np.zeros((8, 2))), hm)

# ------------------------------------------------------------ light
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
sky = np.load(f"{TEX}/sky.npy"); si = bpy.data.images.new("sky", sky.shape[1], sky.shape[0], float_buffer=True)
si.pixels.foreach_set(np.dstack([sky[::-1], np.ones(sky.shape[:2], np.float32)]).astype(np.float32).ravel()); si.pack()
et = w.node_tree.nodes.new("ShaderNodeTexEnvironment"); et.image = si; bg = w.node_tree.nodes["Background"]; w.node_tree.links.new(et.outputs[0], bg.inputs[0])


def light(kind, name, loc, energy, color, **kw):
    l = bpy.data.lights.new(name, kind); l.energy = energy; l.color = color
    for k, v in kw.items(): setattr(l, k, v)
    o = bpy.data.objects.new(name, l); o.location = loc; sc.collection.objects.link(o); return o


sun = light("SUN", "sun", (0, 0, 20), SUN_E, SUN_C, angle=math.radians(.8)); sun.rotation_euler = mathutils.Vector(SUN).to_track_quat("-Z", "Y").to_euler()
WARM = (1.0, .74, .47); lamps = []
for i, (kind, loc, pr) in enumerate(LIGHTS):
    if kind == "area": lamps.append(light("AREA", f"l{i}", loc, pr[2], WARM, shape="RECTANGLE", size=pr[0], size_y=pr[1]))
    elif kind == "spot": lamps.append(light("SPOT", f"l{i}", loc, pr[0], WARM, spot_size=math.radians(150), spot_blend=.4, shadow_soft_size=.05))
    else: lamps.append(light("POINT", f"l{i}", loc, pr[0], WARM, shadow_soft_size=pr[1]))
for wx in model.WIN:                                    # sky portals make window light converge quickly
    p = light("AREA", "portal", (wx, -.37, (model.W0 + model.W1) / 2), 0, (1, 1, 1), shape="RECTANGLE", size=model.WW, size_y=model.W1 - model.W0)
    p.rotation_euler = (math.radians(90), 0, 0); p.data.cycles.is_portal = True


def lighting(sky_on, sun_on, lamps_on):
    bg.inputs[1].default_value = SKY_E * sky_on; sun.hide_render = not sun_on; sun.data.energy = SUN_E * float(sun_on)
    for l in lamps: l.hide_render = not lamps_on
    for l, (_, _, pr) in zip(lamps, LIGHTS): l.data.energy = (pr[2] if len(pr) == 3 else pr[0]) * float(lamps_on)
    for nm in ("glow", "bulb"): MT[nm][0].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = MATS[nm][5] * (lamps_on or 0) + .0


# ------------------------------------------------------------ the garden outside
def outdoors():
    r = np.random.default_rng(5); objs = []
    def dm(name, c, tr=0):
        m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; pb = nt.nodes["Principled BSDF"]; pb.inputs["Roughness"].default_value = .8
        if isinstance(c, str): v = nt.nodes.new("ShaderNodeVertexColor"); v.layer_name = "Col"; nt.links.new(v.outputs[0], pb.inputs[0]); src = v.outputs[0]
        else: pb.inputs[0].default_value = (*c, 1); src = None
        if tr:
            t = nt.nodes.new("ShaderNodeBsdfTranslucent"); nt.links.new(src, t.inputs[0]); ms = nt.nodes.new("ShaderNodeMixShader"); ms.inputs[0].default_value = tr
            nt.links.new(pb.outputs[0], ms.inputs[1]); nt.links.new(t.outputs[0], ms.inputs[2]); nt.links.new(ms.outputs[0], nt.nodes["Material Output"].inputs[0])
        return m
    leafm, grassm, bark = dm("lf", "Col", .45), dm("gr", "Col"), dm("bk", (.09, .065, .045))
    def cards(cen, size, col, m, name):
        n = len(cen); a, b = r.normal(size=(2, n, 3)); a /= np.linalg.norm(a, axis=1)[:, None]; b = np.cross(a, b); b /= np.linalg.norm(b, axis=1)[:, None]
        s = (size * r.uniform(.6, 1.3, n))[:, None]
        p = np.stack([cen - a * s, cen + b * s * .55, cen + a * s, cen - b * s * .55], 1).reshape(-1, 3); i = np.arange(n)[:, None] * 4
        return mesh(name, dict(p=p, t=np.concatenate([i + [0, 1, 2], i + [0, 2, 3]]), u=np.zeros((4 * n, 2)), c=np.repeat(col, 4, 0)), m)
    n = 60; gx, gy = np.meshgrid(np.linspace(-90, 110, n), np.linspace(-.6, -140, n), indexing="ij"); idx = np.arange(n * n).reshape(n, n)
    a, b, c, d = idx[:-1, :-1].ravel(), idx[:-1, 1:].ravel(), idx[1:, 1:].ravel(), idx[1:, :-1].ravel()
    objs.append(mesh("lawn", dict(p=np.stack([gx.ravel(), gy.ravel(), -.15 + 0 * gx.ravel()], 1), t=np.r_[np.c_[a, b, c], np.c_[a, c, d]], u=np.zeros((n * n, 2)), c=np.array([.085, .15, .035]) * r.uniform(.8, 1.2, (n * n, 1))), grassm))
    objs.append(cards(np.stack([r.uniform(-14, 36, 170000), -.7 - 22 * r.random(170000) ** 1.7, r.uniform(-.13, -.04, 170000)], 1), .032, np.array([.10, .19, .035]) * r.uniform(.6, 1.5, (170000, 1)), leafm, "grass"))
    protos = []
    for v in range(3):
        nb = 34; bc = r.normal(size=(nb, 3)); bc /= np.linalg.norm(bc, axis=1)[:, None]; bc = bc * r.uniform(.4, 1, (nb, 1)) * [2.5, 2.5, 2.1] + [0, 0, 5.4]
        k = 420; o = r.normal(size=(nb, k, 3)); o /= np.linalg.norm(o, axis=2)[..., None]; cen = (bc[:, None] + o * r.uniform(.55, 1, (nb, k, 1)) * r.uniform(.7, 1.25, (nb, 1, 1))).reshape(-1, 3)
        green = [np.array([.075, .15, .03]), np.array([.11, .17, .03]), np.array([.06, .13, .04])][v]
        lf = cards(cen, .11, green * r.uniform(.6, 1.5, (len(cen), 1)), leafm, f"tree{v}")
        model.VB.clear(); model.tube("t", [(0, 0, -.2), (.05, 0, 1.5), (0, .1, 3), (.1, 0, 5)], [.2, .15, .12, .05], sides=10)
        for j in range(6): model.tube("t", [(0, 0, 2.2 + j * .35), bc[j * 3] * .6 + [0, 0, 1.6], bc[j * 3]], [.07, .05, .02], sides=6)
        protos.append((lf, mesh(f"trunk{v}", cat(model.VB[("t", "main")]), bark)))
    spots = [(-6, -13), (1.5, -17), (7.5, -11.5), (12.5, -20), (17.5, -14), (24, -12), (30, -18), (-13, -22), (4, -30), (20, -31), (11, -36), (38, -28), (-24, -34), (28, -40)]
    spots += [(x_, -58 + r.uniform(-7, 7)) for x_ in np.arange(-70, 95, 6)]
    for i, (x_, y_) in enumerate(spots):
        for pr in protos[i % 3]:
            o = pr if i < 3 else pr.copy()
            if i >= 3: sc.collection.objects.link(o)
            s = r.uniform(.85, 1.35); o.location = (x_, y_, -.1); o.scale = (s, s, s * r.uniform(.95, 1.1)); o.rotation_euler = (0, 0, r.random() * 6.3); objs.append(o)
    return objs


def denoise(a):
    import pyoidn
    return np.asarray(pyoidn.denoise(np.ascontiguousarray(a, np.float32), hdr=True))


# ------------------------------------------------------------ commands
if CMD == "bake":
    use(True); gls.hide_render = hnd.hide_render = True
    sc.cycles.max_bounces = 8; sc.cycles.diffuse_bounces = 6; sc.cycles.use_adaptive_sampling = False; sc.cycles.sample_clamp_indirect = 6
    lm = [o for k, o in OBJ.items() if k[0] == "LM"]; vb = [o for k, o in OBJ.items() if k[0] == "VB"]
    res = {}
    for tag, lt, flt, spp in (("sky", (1, 0, 0), {"DIRECT", "INDIRECT"}, 384), ("sun", (0, 1, 0), {"INDIRECT"}, 256), ("lamps", (0, 0, 1), {"DIRECT", "INDIRECT"}, 320)):
        lighting(*lt)
        for target, objs, mul in (("IMAGE_TEXTURES", lm, .6), ("VERTEX_COLORS", vb, 1)):
            t0 = time.time(); sc.cycles.samples = max(4, int(spp * mul * Q))
            bpy.ops.object.select_all(action="DESELECT")
            for o in objs: o.select_set(True)
            bpy.context.view_layer.objects.active = objs[0]
            bpy.ops.object.bake(type="DIFFUSE", pass_filter=flt, target=target, margin=2, margin_type="EXTEND", use_clear=True, uv_layer="UV1" if objs is lm else "")
            if objs is lm:
                a = np.empty(ATLAS * ATLAS * 4, np.float32); bake_img.pixels.foreach_get(a); res[tag] = a.reshape(ATLAS, ATLAS, 4)[..., :3].copy()
            else:
                for k, o in OBJ.items():
                    if k[0] == "VB":
                        a = np.empty(len(o.data.vertices) * 4, np.float32); o.data.color_attributes["Bake"].data.foreach_get("color", a); res["%s|%s|%s" % (tag, k[1], k[2])] = a.reshape(-1, 4)[:, :3]
            print("BAKED", tag, target, round(time.time() - t0), "s", flush=True)
    np.savez(f"{WORK}/bake.npz", **res)

if CMD == "outdoors":                                   # what you see through the windows, as a panorama
    for o in list(OBJ.values()) + [gls, hnd]: o.hide_render = True
    outdoors(); lighting(1, 1, 0)
    cam = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
    cam.type = "PANO"; cam.panorama_type = "EQUIRECTANGULAR"; co.location = (11, 1.5, 1.7); co.rotation_euler = (math.radians(90), 0, math.radians(180))
    cam.longitude_min, cam.longitude_max, cam.latitude_min, cam.latitude_max = -math.pi / 2, math.pi / 2, -math.pi / 4, math.pi / 4
    sc.render.resolution_x, sc.render.resolution_y = 4096, 2048; sc.cycles.samples = int(48 * Q); sc.cycles.use_denoising = True
    sc.render.image_settings.file_format = "OPEN_EXR"; sc.render.filepath = f"{WORK}/outdoors.exr"; bpy.ops.render.render(write_still=True)

if CMD == "render":
    use(False); outdoors()
    cam = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
    sc.cycles.use_denoising = True; sc.cycles.max_bounces = 10; sc.cycles.diffuse_bounces = 6; sc.cycles.transparent_max_bounces = 12; sc.cycles.sample_clamp_indirect = 8
    sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False; sc.cycles.adaptive_threshold = .015
    sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"
    sc.render.image_settings.file_format = "JPEG"; sc.render.image_settings.quality = 92; sc.render.use_persistent_data = True
    W_ = int(os.environ.get("WIDTH", 1920)); sc.render.resolution_x, sc.render.resolution_y = W_, W_ * 9 // 16
    for v in VIEWS:
        if ARGS and v["id"] not in ARGS: continue
        lighting(v["day"], v["sun"], v["lamps"]); sc.cycles.samples = int(v.get("spp", 256) * Q); sc.view_settings.exposure = v["ev"]
        co.location = v["pos"]; co.rotation_euler = (mathutils.Vector(v["look"]) - mathutils.Vector(v["pos"])).to_track_quat("-Z", "Y").to_euler()
        cam.sensor_fit = "HORIZONTAL"; cam.angle = math.radians(v["hfov"]); cam.clip_start = .02
        cam.dof.use_dof = "focus" in v
        if "focus" in v: cam.dof.focus_distance = v["focus"]; cam.dof.aperture_fstop = v.get("fstop", 2.0)
        sc.render.filepath = f"{WORK}/still_{v['id']}.jpg"; t0 = time.time(); bpy.ops.render.render(write_still=True); print("RENDERED", v["id"], round(time.time() - t0), flush=True)

if CMD == "export":
    B = np.load(f"{WORK}/bake.npz"); os.makedirs(f"{WEB}/assets", exist_ok=True)
    meta = dict(materials={k: dict(map=v[0], normalMap=v[1], rough=v[2], metal=v[3], ns=v[4], em=v[5]) for k, v in MATS.items()}, meshes=[], sun=SUN.tolist(), sunE=SUN_E, sunC=SUN_C, skyE=SKY_E, views=VIEWS)
    day, lam = B["sky"] + B["sun"], B["lamps"].copy()
    day = day.copy()
    from scipy.ndimage import gaussian_filter1d
    for (x, y, a, c) in RECTS:                          # clean each large surface on its own, so nothing bleeds between them
        for im in (day, lam):
            r = im[y:y + c, x:x + a]
            if c >= 9: im[y:y + c, x:x + a] = denoise(r)
            elif a >= 8: im[y:y + c, x:x + a] = gaussian_filter1d(r, 1.6, axis=1, mode="nearest")   # thin boards: along the grain only
    from scipy.ndimage import distance_transform_edt
    mask = np.zeros((ATLAS, ATLAS), bool)
    for (x, y, a, c) in RECTS: mask[y:y + c, x:x + a] = True
    ii = distance_transform_edt(~mask, return_distances=False, return_indices=True)
    for nm, im in (("day", day), ("lamps", lam)):
        im = im[ii[0], ii[1]]; s = float(np.percentile(im, 99.95)); meta[nm + "Max"] = s
        Image.fromarray((np.sqrt(np.clip(im / s, 0, 1)) * 255 + .5).astype(np.uint8)[::-1]).save(f"{WEB}/assets/light-{nm}.jpg", quality=93, subsampling=0); print(nm, s, im.mean())
    vday = np.concatenate([B[f"sky|{k[0]}|{k[1]}"] + B[f"sun|{k[0]}|{k[1]}"] for k in VB]); vl = np.concatenate([B[f"lamps|{k[0]}|{k[1]}"] for k in VB])
    meta["vDayMax"], meta["vLampsMax"] = vs = [float(np.percentile(v, 99.9)) for v in (vday, vl)]; print("vertex", vs, vday.mean(), vl.mean())
    blob = bytearray()
    def put(a):
        while len(blob) % 4: blob.append(0)
        o = len(blob); blob.extend(a.tobytes()); return o
    def q16(a):
        lo, hi = a.min(0), a.max(0); s = np.maximum(hi - lo, 1e-6); return np.round((a - lo) / s * 65535).astype(np.uint16), lo.tolist(), s.tolist()
    for kind, D in (("LM", LM), ("VB", VB)):
        for (mat, grp), b in D.items():
            n = len(b["p"]); pq, lo, s = q16(b["p"]); uq, ulo, us = q16(b["u"])
            e = dict(kind=kind, mat=mat, group=grp, n=n, i=int(b["t"].size), lo=lo, s=s, ulo=ulo, us=us)
            e["pos"] = put(np.c_[pq, np.zeros(n, np.uint16)]); e["nrm"] = put(np.c_[np.round(b["n"] * 127).astype(np.int8), np.zeros(n, np.int8)]); e["uv"] = put(uq)
            e["col"] = put(np.c_[(np.sqrt(np.clip(b["c"] / 1.5, 0, 1)) * 255 + .5).astype(np.uint8), np.zeros(n, np.uint8)])
            if kind == "LM": e["uv1"] = put(np.round(b["u1"] * 65535).astype(np.uint16))
            else:
                enc = lambda v, m: np.c_[(np.sqrt(np.clip(v / m, 0, 1)) * 255 + .5).astype(np.uint8), np.zeros(n, np.uint8)]
                e["bd"] = put(enc(B[f"sky|{mat}|{grp}"] + B[f"sun|{mat}|{grp}"], vs[0])); e["bl"] = put(enc(B[f"lamps|{mat}|{grp}"], vs[1]))
            e["idx"] = put(b["t"].astype(np.uint32)); meta["meshes"].append(e)
    meta["glass"] = PN.round(4).reshape(-1).tolist()
    meta["bytes"] = len(blob)
    json.dump([base64.b64encode(gzip.compress(bytes(blob), 9)).decode()], open(f"{WEB}/assets/geometry.json", "w")); json.dump(meta, open(f"{WEB}/assets/library.json", "w"))
    for n in ("floor", "floor_n", "oak", "oak_n", "plaster", "plaster_n", "fabric", "fabric_n", "spines", "prints"): open(f"{WEB}/assets/{n}.jpg", "wb").write(open(f"{TEX}/{n}.jpg", "rb").read())
    if os.path.exists(f"{WORK}/outdoors.exr"):
        im = bpy.data.images.load(f"{WORK}/outdoors.exr"); a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(im.size[1], im.size[0], 4)[::-1, :, :3]
        Image.fromarray((np.sqrt(np.clip(a / 4, 0, 1)) * 255 + .5).astype(np.uint8)).save(f"{WEB}/assets/outdoors.jpg", quality=88, subsampling=0)
    meta["books"] = model.COUNT[0]
    names = ["geometry.json"] + [n + ".jpg" for n in "floor floor_n oak oak_n plaster plaster_n fabric fabric_n spines prints light-day light-lamps outdoors".split()]
    meta["download"] = sum(os.path.getsize(f"{WEB}/assets/{n}") for n in names); json.dump(meta, open(f"{WEB}/assets/library.json", "w"))
    for v in VIEWS:
        if os.path.exists(f"{WORK}/still_{v['id']}.jpg"): Image.open(f"{WORK}/still_{v['id']}.jpg").save(f"{WEB}/assets/still-{v['id']}.jpg", quality=88, subsampling=0)
    print("geometry MB", os.path.getsize(f"{WEB}/assets/geometry.json") / 1e6)
sys.stdout.flush(); os._exit(0)
