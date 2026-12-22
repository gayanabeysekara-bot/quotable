"""The library as pure geometry (metres, z up). x: west->east 0..22, y: south->north 0..14."""
import math, json
import numpy as np

R = np.random.default_rng(7)
X, Y, H = 22.0, 14.0, 5.6
MEZZ, SLAB, MY = 2.9, 0.3, 11.0          # mezzanine floor level, slab thickness, front edge


def lin(r, g, b):                         # sRGB 0-255 -> linear
    c = np.array([r, g, b]) / 255
    return tuple(np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4))


GREEN, OCHRE, BRICK, CREAM = lin(66, 108, 92), lin(204, 148, 58), lin(172, 84, 56), lin(228, 218, 198)
BLUE, CHAR, WHITE, BRASS, STEEL = lin(70, 98, 122), lin(44, 44, 46), lin(240, 238, 232), lin(214, 172, 96), lin(38, 39, 41)

# ---------------------------------------------------------------- batches
class Batch:
    def __init__(s): s.p, s.n, s.u, s.c, s.t, s.q, s.k = [], [], [], [], [], [], 0

    def add(s, p, n, u, c, t, q=None):
        p = np.asarray(p, float); m = len(p)
        s.p.append(p); s.n.append(np.asarray(n, float)); s.u.append(np.asarray(u, float))
        s.c.append(np.broadcast_to(np.asarray(c, float), (m, 3)))
        s.t.append(np.asarray(t, int) + s.k)
        if q is not None: s.q.append((s.k,) + q)      # lightmap patch request
        s.k += m


LM, VB = {}, {}                          # lightmapped quads / vertex-baked meshes, keyed (material, group)
STACK, GROUP = [np.eye(4)], ["main"]


class at:                                # `with at(x,y,z,deg):` pushes a transform
    def __init__(s, x=0, y=0, z=0, rz=0, rx=0, ry=0):
        def r(a, i, j):
            m = np.eye(4); a = math.radians(a); m[i, i] = m[j, j] = math.cos(a); m[i, j], m[j, i] = -math.sin(a), math.sin(a); return m
        m = np.eye(4); m[:3, 3] = x, y, z
        s.m = m @ r(rz, 0, 1) @ r(ry, 2, 0) @ r(rx, 1, 2)
    def __enter__(s): STACK.append(STACK[-1] @ s.m)
    def __exit__(s, *a): STACK.pop()


class group:
    def __init__(s, g): s.g = g
    def __enter__(s): GROUP.append(s.g)
    def __exit__(s, *a): GROUP.pop()


def xf(p, n):
    m = STACK[-1]
    return np.asarray(p, float) @ m[:3, :3].T + m[:3, 3], np.asarray(n, float) @ m[:3, :3].T


def emit(store, mat, p, n, u, c, t, q=None):
    p, n = xf(p, n)
    store.setdefault((mat, GROUP[-1]), Batch()).add(p, n, u, c, t, q)


# ---------------------------------------------------------------- primitives
AX = "xyz"
from collections import defaultdict
TILE = defaultdict(lambda: 1.0, floor=4.0, plaster=2.0, white=2.0, fabric=.25)      # texture tile size, metres


def quad(mat, o, eu, ev, c=(1, 1, 1), dens=32, uvrect=None, grain="u", store=None):
    """Planar quad: origin o, edges eu, ev; normal = eu x ev. Goes into the lightmap atlas."""
    o, eu, ev = (np.asarray(v, float) for v in (o, eu, ev))
    lu, lv = np.linalg.norm(eu), np.linalg.norm(ev)
    n = np.cross(eu, ev); n /= np.linalg.norm(n)
    p = [o, o + eu, o + eu + ev, o + ev]
    if uvrect is not None:
        a, b, d, e = uvrect; uv = [(a, b), (d, b), (d, e), (a, e)]
    else:
        T = TILE[mat]; off = R.random(2) if mat != "floor" else np.zeros(2)
        w, h = lu / T, lv / T
        uv = [(0, 0), (w, 0), (w, h), (0, h)] if grain == "u" else [(0, 0), (0, w), (h, w), (h, 0)]
        uv = np.asarray(uv) + off
    emit(LM, mat, p, [n] * 4, uv, c, [(0, 1, 2), (0, 2, 3)], (max(2, round(lu * dens) + 1), max(2, round(lv * dens) + 1)))


def box(mat, lo, hi, c=(1, 1, 1), bev=.003, skip="", dens=32, grain=None, vb=False):
    """Box with softened edges. Chamfers borrow the lightmap colour of the face they round off."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    size = hi - lo
    g = int(np.argmax(size)) if grain is None else AX.index(grain)
    bev = min(bev, size.min() * .3)
    off = R.random(2)
    T = TILE[mat]
    tone = 1 + (R.normal(0, .045) if mat == "oak" else 0)
    c = np.asarray(c, float) * tone
    faces, base = {}, {}
    for a in range(3):
        for sgn in (-1, 1):
            nm = AX[a] + ("-" if sgn < 0 else "+")
            if nm in skip: continue
            b, d = (a + 1) % 3, (a + 2) % 3
            if sgn < 0: b, d = d, b
            n = np.zeros(3); n[a] = sgn
            P = np.zeros((4, 3)); P[:, a] = hi[a] if sgn > 0 else lo[a]
            P[:, b] = np.array([lo[b] + bev, hi[b] - bev, hi[b] - bev, lo[b] + bev])
            P[:, d] = np.array([lo[d] + bev, lo[d] + bev, hi[d] - bev, hi[d] - bev])
            if g == a: gu, gv = b, d
            else: gu, gv = g, (b if d == g else d)
            uv = np.stack([P[:, gu], P[:, gv]], 1) / T + off + a * .37
            faces[nm] = (P, n, uv)
            q = (max(2, round((size[b]) * dens) + 1), max(2, round(size[d] * dens) + 1))
            old = (VB if vb else LM).get((mat, GROUP[-1])); base[nm] = old.k if old else 0
            emit(VB if vb else LM, mat, P, [n] * 4, uv, c, [(0, 1, 2), (0, 2, 3)], None if vb else q)
    if bev <= 0: return
    keys = list(faces)
    for i, ka in enumerate(keys):
        for kb in keys[i + 1:]:
            if ka[0] == kb[0]: continue
            (Pa, na, ua), (Pb, nb, ub) = faces[ka], faces[kb]
            ia = [k for k in range(4) if abs((Pa[k] - (hi if nb.sum() > 0 else lo)) @ np.abs(nb)) < bev * 1.01 + 1e-9]
            ib = [k for k in range(4) if abs((Pb[k] - (hi if na.sum() > 0 else lo)) @ np.abs(na)) < bev * 1.01 + 1e-9]
            ax = 3 - AX.index(ka[0]) - AX.index(kb[0])
            ia.sort(key=lambda k: Pa[k][ax]); ib.sort(key=lambda k: Pb[k][ax])
            p = [Pa[ia[0]], Pa[ia[1]], Pb[ib[1]], Pb[ib[0]]]
            n = [na, na, nb, nb]
            uv = [ua[ia[0]], ua[ia[1]], ua[ia[1]], ua[ia[0]]]
            t = [(0, 1, 2), (0, 2, 3)]
            if np.cross(p[1] - p[0], p[2] - p[0]) @ (na + nb) < 0: t = [(0, 2, 1), (0, 3, 2)]
            emit(VB if vb else LM, mat, p, n, uv, c, t, None if vb else ("edge", [base[ka] + ia[j] for j in (0, 1, 1, 0)]))


def vbox(mat, lo, hi, c=(1, 1, 1), **k): box(mat, lo, hi, c, vb=True, **{"bev": .002, **k})


def grid(mat, P, c=(1, 1, 1), uv=None, wrap=False, flip=False, scale=1.0):
    """Smooth vertex-baked surface from a (rows, cols, 3) array of points."""
    P = np.asarray(P, float); r, k = P.shape[:2]
    if wrap:
        dv = np.concatenate([P[:, -2:-1], P, P[:, 1:2]], 1); dv = dv[:, 2:] - dv[:, :-2]
    else: dv = np.gradient(P, axis=1)
    du = np.gradient(P, axis=0) if r > 1 else P * 0
    n = np.cross(dv, du); l = np.linalg.norm(n, axis=-1, keepdims=True)
    for row, nb in ((0, 1), (r - 1, r - 2)):                     # poles
        bad = l[row, :, 0] < 1e-9
        n[row, bad] = n[nb].mean(0); l[row, bad] = np.linalg.norm(n[nb].mean(0))
    n = n / np.maximum(l, 1e-12)
    if flip: n = -n
    if uv is None:
        su = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P[:, k // 2], axis=0), axis=1))])
        w = np.linalg.norm(np.diff(P, axis=1), axis=2).sum(1).max()
        uv = np.stack(np.meshgrid(su, np.linspace(0, w, k), indexing="ij"), -1) / TILE[mat] * scale
    i = np.arange(r * k).reshape(r, k)
    a, b, d, e = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, 1:].ravel(), i[1:, :-1].ravel()
    t = np.concatenate([np.stack([a, b, d], 1), np.stack([a, d, e], 1)])
    if flip: t = t[:, ::-1]
    c = np.asarray(c, float)
    emit(VB, mat, P.reshape(-1, 3), n.reshape(-1, 3), np.asarray(uv).reshape(-1, 2), c.reshape(-1, 3) if c.ndim > 1 else c, t)


def tube(mat, pts, rad, c=(1, 1, 1), sides=10, cap=True):
    pts = np.asarray(pts, float); rad = np.broadcast_to(np.asarray(rad, float), len(pts)).copy()
    if cap:
        pts = np.concatenate([pts[:1], pts, pts[-1:]]); rad = np.concatenate([[1e-4], rad, [1e-4]])
    tan = np.gradient(pts, axis=0); tan[np.linalg.norm(tan, axis=1) < 1e-9] = pts[-1] - pts[0]
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    ref = np.array([0, 0, 1.]) if abs(tan[len(tan) // 2, 2]) < .8 else np.array([1., 0, 0])
    a = np.cross(tan, ref); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(tan, a)
    th = np.linspace(0, 2 * math.pi, sides + 1)
    P = pts[:, None] + rad[:, None, None] * (np.cos(th)[None, :, None] * a[:, None] + np.sin(th)[None, :, None] * b[:, None])
    grid(mat, P, c, wrap=True)


def revolve(mat, prof, c=(1, 1, 1), sides=28, uv=None):
    prof = np.asarray(prof, float); th = np.linspace(0, 2 * math.pi, sides + 1)
    P = np.stack([prof[:, :1] * np.cos(th), prof[:, :1] * np.sin(th), np.repeat(prof[:, 1:], sides + 1, 1)], -1)
    grid(mat, P, c, wrap=True, uv=uv)


def sphere(mat, r, c=(1, 1, 1), sides=28, uv=None):
    a = np.linspace(-math.pi / 2, math.pi / 2, sides // 2 + 1)
    revolve(mat, np.stack([np.maximum(np.cos(a), 1e-4) * r, np.sin(a) * r], 1), c, sides, uv)


def pillow(mat, lo, hi, r, c=(1, 1, 1), puff=0.0, n=9):
    """Upholstery: rounded box whose faces swell slightly."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float); h, m = (hi - lo) / 2, (hi + lo) / 2
    r = min(r, h.min() * .98)
    for a in range(3):
        for s in (-1, 1):
            b, d = (a + 1) % 3, (a + 2) % 3
            def sp(L):                       # samples concentrated at the rounded rims
                e = max(3, n // 3); th = np.linspace(0, math.pi / 4, e)
                rim = r * np.tan(th) / 1.0
                inner = np.linspace(-(L - r), L - r, n - 2 * e + 4)[1:-1]
                return np.concatenate([-(L - r) - rim[::-1], inner, (L - r) + rim])
            U, V = np.meshgrid(sp(h[b]), sp(h[d]), indexing="ij")
            p = np.zeros(U.shape + (3,)); p[..., a] = s * h[a]; p[..., b] = U; p[..., d] = V
            q = np.clip(p, -(h - r), h - r); dl = p - q; dl /= np.linalg.norm(dl, axis=-1, keepdims=True)
            bulge = puff * (1 - (U / h[b]) ** 2).clip(0) * (1 - (V / h[d]) ** 2).clip(0)
            P = q + dl * r; P[..., a] += s * bulge
            uv = np.stack([U, V], -1) / TILE[mat]
            grid(mat, P + m, c, uv=uv, flip=s > 0)


def decal(name, o, eu, ev, seg=5, mat="print", c=(1, 1, 1)):
    o, eu, ev = (np.asarray(v, float) for v in (o, eu, ev)); a, b, d, e = PR[name]
    s = np.linspace(0, 1, seg); U, V = np.meshgrid(s, s, indexing="ij")
    P = o + U[..., None] * eu + V[..., None] * ev
    grid(mat, P, c, uv=np.stack([a + U * (d - a), b + V * (e - b)], -1), flip=True)


# ---------------------------------------------------------------- books
def book(x, y, z, t, h, d, tilt=0.0, idx=None, lay=False):
    """One hardback standing at x (spine facing -y). t thickness, h height, d depth."""
    COUNT[0] += 1
    idx = int(R.integers(128)) if idx is None else idx
    u0, v0 = (idx % 32) / 32, 1 - (idx // 32 + 1) / 4
    tint = np.full(3, 1.0) * R.uniform(.82, 1.05)
    m = dict(rz=0, ry=tilt)
    with at(x, y, z, 90 if lay else 0, 0, 0):
        with (at(0, 0, 0, 0, 0, tilt) if not lay else at(0, 0, 0, 0, 0, 90)):
            # rounded spine, 5 columns x 4 rows
            a = np.linspace(-1, 1, 5); hv = np.array([.0, .06, .5, 1.]) * h
            px = t / 2 + a * t / 2; py = -.22 * t * (1 - a**2)
            P = np.stack([np.repeat(px[None], 4, 0), np.repeat(py[None], 4, 0), np.repeat(hv[:, None], 5, 1)], -1)
            uv = np.stack([np.repeat((u0 + (a * .47 + .5) / 32)[None], 4, 0), np.repeat((v0 + (.004 + .992 * hv / h) / 4)[:, None], 5, 1)], -1)
            grid("book", P, tint, uv=uv)
            # boards take the cloth colour just inside the spine edge
            cu = [(u0 + .5 / 32, v0 + .985 / 4)]
            for sx, n in ((0, (-1, 0, 0)), (t, (1, 0, 0))):
                p = [(sx, 0, 0), (sx, d, 0), (sx, d, h), (sx, 0, h)]
                emit(VB, "book", p, [n] * 4, cu * 4, tint * .95, [(0, 1, 2), (0, 2, 3)] if sx else [(0, 2, 1), (0, 3, 2)])
            b = .0025; z1 = h - .004
            p = [(b, .004, z1), (t - b, .004, z1), (t - b, d - .004, z1), (b, d - .004, z1)]
            emit(VB, "paper", p, [(0, 0, 1)] * 4, [(0, 0)] * 4, CREAM, [(0, 1, 2), (0, 2, 3)])
            for xa, xb in ((0, b), (t - b, t)):
                emit(VB, "book", [(xa, 0, h), (xb, 0, h), (xb, d, h), (xa, d, h)], [(0, 0, 1)] * 4, cu * 4, tint, [(0, 1, 2), (0, 2, 3)])


def row(w, clear, depth, z, front=.0, fill=.9):
    """Fill one shelf (local x 0..w, front edge at y=front) the way pupils leave it."""
    x = .012; end = w - .012
    if R.random() < .06: return
    stop = w * (1.0 if R.random() < fill * .6 else R.uniform(.62, .95))
    series = int(R.integers(128)); run = 0
    while x < end - .02:
        if x > stop:
            if R.random() < .4 and end - x > .26:                   # a small pile lying flat
                zz = z
                for _ in range(int(R.integers(2, 5))):
                    t = R.uniform(.018, .04); hh = R.uniform(.19, .235)
                    if zz + t > z + clear - .02: break
                    pile(x + .02 + R.uniform(0, .01), front + .035 + R.uniform(0, .012), zz, t, hh, .15); zz += t
            elif R.random() < .6:                                    # last one slumps
                h = min(clear - .02, R.uniform(.19, .24)); t = R.uniform(.02, .035)
                if x + math.sin(math.radians(16)) * h + t < end:
                    book(x + .003, front + .02, z + .0005, t, h * .98, .15)
            return
        if run == 0 and R.random() < .13: series = int(R.integers(128)); run = int(R.integers(3, 8)); st, sh = R.uniform(.024, .042), min(clear - .015, R.uniform(.2, .27))
        if run: t, h, idx = st, sh, series; run -= 1
        else: t, h, idx = R.uniform(.014, .05), min(clear - .015, R.choice([.18, .2, .215, .235, .25, .28]) * R.uniform(.96, 1.04)), None
        if x + t > end: return
        d = min(depth - .03, h * .68)
        book(x, front + .02 + abs(R.normal(0, .005)), z + .0005, t, h, d, idx=idx)
        x += t + .0008


def pile(x, y, z, t, h, d, rot=0, idx=None):
    """A book lying flat, spine toward -y: x..x+h along the shelf."""
    COUNT[0] += 1
    idx = int(R.integers(128)) if idx is None else idx
    u0, v0 = (idx % 32) / 32, 1 - (idx // 32 + 1) / 4
    tint = np.full(3, R.uniform(.85, 1.05))
    with at(x, y, z, rot):
        a = np.linspace(-1, 1, 5); hv = np.array([0, .5, 1.])
        P = np.stack([np.repeat(hv[:, None] * h, 5, 1), np.repeat(-.22 * t * (1 - a**2)[None], 3, 0), np.repeat((t / 2 + a * t / 2)[None], 3, 0)], -1)
        uv = np.stack([np.repeat((u0 + (a * -.47 + .5) / 32)[None], 3, 0), np.repeat((v0 + (.996 - .992 * hv) / 4)[:, None], 5, 1)], -1)
        grid("book", P, tint, uv=uv, flip=True)
        cu = [(u0 + .5 / 32, v0 + .985 / 4)] * 4
        emit(VB, "book", [(0, 0, t), (h, 0, t), (h, d, t), (0, d, t)], [(0, 0, 1)] * 4, cu, tint, [(0, 1, 2), (0, 2, 3)])
        b = .0025
        for xx, n, tr in ((h - .004, (1, 0, 0), [(0, 1, 2), (0, 2, 3)]), (.004, (-1, 0, 0), [(0, 2, 1), (0, 3, 2)])):
            emit(VB, "paper", [(xx, 0, b), (xx, d - .004, b), (xx, d - .004, t - b), (xx, 0, t - b)], [n] * 4, [(0, 0)] * 4, CREAM, tr)
        emit(VB, "paper", [(0, d - .004, b), (h, d - .004, b), (h, d - .004, t - b), (0, d - .004, t - b)], [(0, 1, 0)] * 4, [(0, 0)] * 4, CREAM, [(0, 2, 1), (0, 3, 2)])
        emit(VB, "book", [(0, 0, 0), (h, 0, 0), (h, d, 0), (0, d, 0)], [(0, 0, -1)] * 4, cu, tint, [(0, 2, 1), (0, 3, 2)])


def shelving(n, bay, height, depth, levels, plinth=.09, back=True, top=True):
    """n bays along +x, open side at y=0, back at y=depth."""
    T = .024
    W = n * bay + T
    for i in range(n + 1):
        box("oak", (i * bay, 0, 0), (i * bay + T, depth, height), skip="z-" + "y+", grain="z", dens=26)
    box("oak", (T, .03, 0), (W - T, .045, plinth), CHAR, bev=0, skip="z- z+ y+ x+ x-", dens=16)
    if back: quad("oak", (0, depth, 0), (W, 0, 0), (0, 0, height), dens=16, grain="v", c=(.8, .8, .8))
    gap = (height - plinth - T) / levels
    for i in range(n):
        for l in range(levels + 1):
            z = plinth + l * gap
            if l == levels and not top: continue
            box("oak", (i * bay + T, .004, z), ((i + 1) * bay, depth, z + T), skip="x- x+ y+", grain="x", dens=26, bev=.002)
            if l < levels:
                with at(i * bay + T, 0, 0): row(bay - T, gap - T, depth, z + T)


# ---------------------------------------------------------------- furniture
def chair(c, wood=True):
    s = np.linspace(0, 1, 15); t = np.linspace(-1, 1, 11)
    yy = np.interp(s, [0, .08, .45, .56, .66, 1], [-.235, -.22, .10, .175, .205, .275])
    zz = np.interp(s, [0, .08, .45, .56, .66, 1], [.435, .452, .438, .47, .55, .83])
    k = np.ones(5) / 5
    for _ in range(1):
        yy[2:-2] = np.convolve(yy, np.ones(3) / 3, "same")[2:-2]; zz[2:-2] = np.convolve(zz, np.ones(3) / 3, "same")[2:-2]
    wd = np.interp(s, [0, .06, .4, .6, .9, 1], [.175, .205, .215, .20, .19, .15])
    seat = np.clip(1 - s / .5, 0, 1); bk = np.clip((s - .55) / .3, 0, 1)
    def surf(o):
        P = np.stack([wd[:, None] * t[None], yy[:, None] - bk[:, None] * .035 * t[None]**2 , zz[:, None] + (seat[:, None] * .018 + .006) * t[None]**2], -1)
        nn = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)); nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
        return P - nn * o
    A, B = surf(0), surf(-.011)
    m = "oak" if wood else "gloss"
    grid(m, B, c, flip=False); grid(m, A, c, flip=True)
    rim = lambda q: np.concatenate([q[0], q[1:, -1], q[-1, -2::-1], q[-2::-1, 0]])
    grid(m, np.stack([rim(A), rim(B)]), np.asarray(c) * .85, flip=False)
    for sx in (-1, 1):
        for a, b in ((-.15, -.235), (.12, .25)):
            tube("oak" if wood else "steel", [(sx * .13, a, .432), (sx * .17, (a + b) / 2, .22), (sx * .21, b, .002)], [.016, .0145, .0105] if wood else .0095, c if wood else STEEL, 10)
    tube("steel", [(-.13, -.12, .42), (.13, -.12, .42)], .008, STEEL, 6)
    tube("steel", [(-.13, .1, .42), (.13, .1, .42)], .008, STEEL, 6)


def open_book(rz=0):
    with at(rz=rz):
        for s in (-1, 1):
            u = np.linspace(0, 1, 9); v = np.linspace(0, 1, 5)
            z = .008 + .020 * np.sin(np.clip(u * 1.25, 0, 1) * math.pi) ** .8 * (1 - u * .5) + .004
            P = np.stack([np.repeat((s * u * .15)[:, None], 5, 1), np.repeat(((v - .5) * .22)[None], 9, 0), np.repeat(z[:, None], 5, 1)], -1)
            a, b, d, e = PR["page"]; uu = u if s > 0 else 1 - u
            uv = np.stack(np.meshgrid(a + uu * (d - a), b + v * (e - b), indexing="ij"), -1)
            grid("print", P, uv=uv, flip=s > 0)
            vbox("gloss", (min(0, s * .156), -.114, 0), (max(0, s * .156), .114, .004), BRICK)
            vbox("paper", (min(s * .148, s * .15), -.11, .004), (max(s * .148, s * .15), .11, .011), CREAM, bev=0)


def laptop(rz=0):
    with at(rz=rz):
        vbox("steel", (-.16, -.11, 0), (.16, .11, .014), lin(150, 152, 156)); vbox("gloss", (-.14, -.02, .0141), (.14, .09, .0146), CHAR, bev=0)
        with at(0, .11, .014, rx=-18):
            vbox("steel", (-.16, 0, 0), (.16, .007, .215), lin(150, 152, 156))
            decal("screen", (-.152, -.0006, .01), (.304, 0, 0), (0, 0, .196), mat="screen")


def desk_lamp():
    revolve("brass", [(1e-4, 0.001), (.085, .001), (.085, .012), (.07, .02), (.012, .026), (.008, .05), (.008, .36), (1e-4, .365)], BRASS, 24)
    # green glass banker's shade, half-cylinder
    x = np.linspace(-.15, .15, 9); th = np.linspace(-.25, math.pi + .25, 13)
    for f, r in ((True, .066), (False, .063)):
        P = np.stack([np.repeat(x[:, None], 13, 1), np.repeat((r * np.cos(th))[None], 9, 0), np.repeat((.35 + r * .8 * np.sin(th))[None], 9, 0)], -1)
        grid("gloss" if f else "glow", P, lin(22, 104, 72) if f else (.9, .8, .55), flip=not f)
    tube("glow", [(-.09, 0, .355), (.09, 0, .355)], .012, (1, .86, .6), 8)


def table(L=2.8, W=1.2):
    box("oak", (-L / 2, -W / 2, .715), (L / 2, W / 2, .75), bev=.005, dens=60)
    for sx in (-1, 1):
        for sy in (-1, 1):
            a, b = (L / 2 - .12), (W / 2 - .1)
            box("oak", (sx * a - .035, sy * b - .035, 0), (sx * a + .035, sy * b + .035, .715), skip="z- z+", bev=.006)
    for sy in (-1, 1): box("oak", (-L / 2 + .155, sy * (W / 2 - .1) - .012, .625), (L / 2 - .155, sy * (W / 2 - .1) + .012, .715), skip="z+ x+ x-")
    for sx in (-1, 1): box("oak", (sx * (L / 2 - .12) - .012, -W / 2 + .135, .625), (sx * (L / 2 - .12) + .012, W / 2 - .135, .715), skip="z+ y+ y-")


def armchair(c):
    pillow("fabric", (-.40, -.36, .17), (.40, .36, .33), .05, c)
    pillow("fabric", (-.29, -.38, .32), (.29, .24, .46), .06, c, .018)
    with at(0, .27, .30, rx=-12): pillow("fabric", (-.39, -.07, -.05), (.39, .09, .58), .075, c, .015, 11)
    for s in (-1, 1): pillow("fabric", (s * .345 - .065, -.37, .2), (s * .345 + .065, .34, .6), .06, c, .006)
    for sx in (-1, 1):
        for sy in (-1, 1): tube("oak", [(sx * .32, sy * .29, .18), (sx * .35, sy * .32, .002)], [.02, .012], (1, 1, 1), 10)


def beanbag(c, seed):
    r = np.random.default_rng(seed); a = np.linspace(0, 1, 17); th = np.linspace(0, 2 * math.pi, 33)
    rad = np.interp(a, [0, .08, .25, .5, .75, .92, 1], [1e-4, .33, .44, .43, .30, .12, 1e-4])
    z = np.interp(a, [0, .08, .25, .5, .75, .92, 1], [.002, .01, .10, .27, .43, .50, .505])
    for _ in range(2): z[1:-1] = (z[:-2] + 2 * z[1:-1] + z[2:]) / 4; rad[1:-1] = (rad[:-2] + 2 * rad[1:-1] + rad[2:]) / 4
    lump = 1 + .035 * np.sin(3 * th + r.random() * 6)[None] * np.sin(a * 3)[:, None] + .02 * np.sin(7 * th + a[:, None] * 5) - .025 * np.abs(np.sin(3 * th))[None]
    P = np.stack([rad[:, None] * np.cos(th) * lump, rad[:, None] * np.sin(th) * lump + (.12 * a**2)[:, None], np.repeat(z[:, None], 33, 1) - .05 * np.exp(-((rad[:, None] * np.cos(th)) ** 2 + (rad[:, None] * np.sin(th) + .15) ** 2) / .05) * a[:, None]], -1)
    P[:, -1] = P[:, 0]
    grid("fabric", P, c, wrap=True)


def plant(h=1.6, n=46, seed=1, pot=WHITE, leaf=.26):
    r = np.random.default_rng(seed)
    revolve("gloss", [(1e-4, .002), (.13, .002), (.15, .03), (.185, .34), (.187, .36), (.172, .36), (.168, .31), (1e-4, .31)], pot, 32)
    stems = []
    for k in range(4):
        a = r.random() * 6.28; ln = r.uniform(.1, .28); s = np.linspace(0, 1, 8)
        S = np.stack([np.cos(a) * ln * s**1.6 + .03 * np.cos(a), np.sin(a) * ln * s**1.6 + .03 * np.sin(a), .30 + (h - .3) * s * r.uniform(.75, 1)], 1)
        stems.append(S); tube("leaf", S, np.linspace(.013, .005, 8), lin(96, 82, 58), 7)
    for i in range(n):
        S = stems[i % 4]; f = r.uniform(.25, 1); p = np.array([np.interp(f, np.linspace(0, 1, 8), S[:, j]) for j in range(3)])
        az = i * 2.4 + r.uniform(-.3, .3); up = r.uniform(.15, .8) * (0.6 + f * .6); L = leaf * r.uniform(.7, 1.15); W = L * .33
        s = np.linspace(0, 1, 8); t = np.linspace(-1, 1, 5)
        out = np.cos(up) * s * L + .0; hgt = np.sin(up) * s * L - .55 * L * s**2.2
        w = W * np.sin(np.pi * np.clip(s * .93 + .05, 0, 1)) ** .75
        x = out[:, None] + 0 * t; y = w[:, None] * t; z = hgt[:, None] + .35 * w[:, None] * np.abs(t)[None] - .0
        ca, sa = math.cos(az), math.sin(az)
        P = np.stack([p[0] + x * ca - y * sa, p[1] + x * sa + y * ca, p[2] + z], -1)
        g = np.asarray(lin(66, 108, 52)) * r.uniform(.6, 1.25) * np.array([1, 1, r.uniform(.7, 1.1)])
        col = g[None, None] * (1 + .5 * np.exp(-(t[None, :, None] / .18) ** 2) * np.ones((8, 1, 1)))
        grid("leaf", P, col, uv=np.zeros((8, 5, 2)))


def globe():
    revolve("oak", [(1e-4, .001), (.09, .001), (.09, .015), (.03, .03), (.012, .05), (.012, .07), (1e-4, .071)], (.7, .6, .55), 24)
    with at(0, 0, .22, 40, 0, 23):
        a, b, d, e = PR["globe"]; n = 36
        uv = np.stack(np.meshgrid(np.linspace(b, e, n // 2 + 1), np.linspace(a, d, n + 1), indexing="ij"), -1)[..., ::-1]
        sphere("print_gloss", .135, sides=n, uv=uv)
        th = np.linspace(-math.pi / 2, math.pi / 2, 22)
        tube("brass", np.stack([.150 * np.cos(th), 0 * th, .150 * np.sin(th)], 1), .005, BRASS, 8)


def pendant_dome(z, top):
    """Spun-metal dome pendant, hanging from `top` with its rim at z."""
    prof = [(.012, .24), (.05, .235), (.06, .20), (.12, .17), (.19, .10), (.225, .02), (.228, 0)]
    with at(0, 0, z):
        revolve("gloss", prof[::-1], GREEN, 36)
        revolve("glow", [(p[0] - .006, max(p[1] - .004, .003)) for p in prof], (1, .9, .72), 36)
        with at(0, 0, .07): sphere("bulb", .045, (1, .82, .55), 16)
        tube("steel", [(0, 0, .235), (0, 0, top - z)], .004, STEEL, 6)
        revolve("brass", [(.02, .235), (.02, .27), (1e-4, .28)], BRASS, 16)


def pendant_globe(z, r, top):
    with at(0, 0, z):
        sphere("bulb", r, (1, .84, .6), 32)
        revolve("brass", [(.05, r - .012), (.05, r + .03), (1e-4, r + .035)], BRASS, 20)
        tube("brass", [(0, 0, r + .03), (0, 0, top - z)], .005, BRASS, 8)


# ---------------------------------------------------------------- the building
LIGHTS = []                               # (kind, position, params) for the lamp bake
WIN = [2.2 + i * 3.52 for i in range(6)]
BEAMS = [3.96 + i * 3.52 for i in range(5)]
WW, W0, W1 = 2.7, .5, 4.95                # window width, sill, head


def shell():
    quad("floor", (0, 0, 0), (X, 0, 0), (0, Y, 0), dens=44)
    with group("roof"):
        quad("white", (0, Y, H), (X, 0, 0), (0, -Y, 0), dens=20)
        for b in BEAMS + [.09, X - .09]:
            box("oak", (b - .09, 0, H - .48), (b + .09, Y, H), skip="z+ y- y+", bev=.008, dens=22, c=(.95, .95, .95))
        # acoustic oak slats between the beams, in three strips
        for y0 in (2.4, 5.6, 8.8):
            for i in range(len(BEAMS) + 1):
                a = ([0.18] + [b + .09 for b in BEAMS])[i]; e = ([b - .09 for b in BEAMS] + [X - .18])[i]
                for k in range(9):
                    y = y0 + k * .13 - .52
                    box("oak", (a, y, H - .2), (e, y + .045, H - .06), skip="x- x+ z+", bev=0, dens=10, grain="x", c=(.9, .9, .9))
    # side and north walls
    quad("plaster", (0, 0, 0), (0, Y, 0), (0, 0, H), GREEN, dens=26)
    quad("plaster", (X, Y, 0), (0, -Y, 0), (0, 0, H), WHITE, dens=26)
    quad("plaster", (0, Y, 0), (X, 0, 0), (0, 0, H), WHITE, dens=14)
    # south wall: piers, spandrels, heads and real reveals
    with group("south"):
        D = .36
        edges = [0] + [v for w in WIN for v in (w - WW / 2, w + WW / 2)] + [X]
        for i in range(0, len(edges), 2):
            quad("plaster", (edges[i + 1], 0, 0), (edges[i] - edges[i + 1], 0, 0), (0, 0, H), WHITE, dens=26)
        for w in WIN:
            a, b = w - WW / 2, w + WW / 2
            quad("plaster", (b, 0, 0), (-WW, 0, 0), (0, 0, W0), WHITE, dens=26)
            quad("plaster", (b, 0, W1), (-WW, 0, 0), (0, 0, H - W1), WHITE, dens=26)
            quad("plaster", (a, -D, W0), (0, D, 0), (0, 0, W1 - W0), WHITE, dens=26)
            quad("plaster", (b, 0, W0), (0, -D, 0), (0, 0, W1 - W0), WHITE, dens=26)
            quad("plaster", (b, -D, W1), (-WW, 0, 0), (0, D, 0), WHITE, dens=26)
            F = .05; y0, y1 = -.30, -.22                              # black steel frame
            for v in (a, w - WW / 6 - .02, w + WW / 6 - .02, b - F):
                wd = F if v in (a, b - F) else .035
                box("steel", (v, y0, W0), (v + wd, y1, W1), STEEL, bev=.004, skip="z- z+", dens=16)
            for z, th in ((W0, F), (W0 + 1.0, .03), (W0 + 2.05, .03), (W0 + 3.1, F), (W1 - F, F)):
                box("steel", (a, y0 + .005, z), (b, y1 - .005, z + th), STEEL, bev=.004, skip="x- x+", dens=16)
            GLASS.append(((a, -.26, W0), (b, -.26, W1)))
        # window seat with cubbies running the whole length
        box("oak", (0.02, -.0, .47), (X - .02, .46, .505), bev=.005, skip="x- x+ y-", dens=40)
        for w in WIN: quad("oak", (w - WW / 2, -.36, .502), (WW, 0, 0), (0, .37, 0), dens=30)
        n = 25; bay = (X - .06) / n
        for i in range(n + 1): box("oak", (.02 + i * bay, .02, 0), (.044 + i * bay, .43, .47), skip="z- z+ y-", grain="z", dens=22)
        quad("oak", (X, .02, .06), (-X, 0, 0), (0, 0, .41), dens=12, c=(.7, .7, .7))
        for i in range(n):
            box("oak", (.044 + i * bay, .02, .05), (.02 + (i + 1) * bay, .425, .07), skip="x- x+ y- z-", dens=22)
            if i % 4 != 3:
                with at(.02 + (i + 1) * bay, .425, 0, 180): row(bay - .024, .36, .4, .07, fill=.5)
        k = 0
        for w in WIN:
            for dx in (-.75, .1, .8):
                if k % 5 != 2: pillow("fabric", (w + dx - .3, .03, .506), (w + dx + .28, .44, .565), .028, [GREEN, OCHRE, CREAM, BLUE][k % 4], .008)
                k += 1
            with at(w + 1.0, -.05, .56, 12 * (k % 3 - 1), rx=-22): pillow("fabric", (-.2, -.055, 0), (.2, .055, .38), .05, [OCHRE, BRICK, GREEN][k // 3 % 3], .035)
    for b in BEAMS:                                                   # columns meeting the beams
        with group("south"): box("oak", (b - .09, 0, .5), (b + .09, .16, H - .48), skip="y- z- z+", bev=.008, grain="z", dens=22)
    # skirtings
    box("plaster", (0, 10.1, 0), (.018, 11, .12), WHITE, skip="x- z-"); box("plaster", (X - .018, .5, 0), (X, 7.1, .12), WHITE, skip="x+ z-")


def mezzanine():
    z0 = MEZZ - SLAB
    quad("floor", (0, MY, MEZZ), (X, 0, 0), (0, Y - MY, 0), dens=30)
    quad("white", (0, Y, z0), (X, 0, 0), (0, MY - Y, 0), dens=26)
    # fascia with the quotation
    L = 11.5; x0 = 4.2; f = MY - .02
    quad("plaster", (0, f, z0 - .02), (X, 0, 0), (0, 0, SLAB + .04), GREEN, dens=26)
    quad("plaster", (0, f, MEZZ + .02), (X, 0, 0), (0, .06, 0), GREEN, dens=20)
    a, b, d, e = PR["quote"]
    for i in range(24):
        u = i / 24; du = 1 / 24
        P = np.array([[(x0 + L * uu, f - .002, z) for uu in (u, u + du)] for z in (z0 + .015 - .09, MEZZ + .015 + .0)])
        P[..., 2] = np.array([[z0 - .02 + .03] * 2, [z0 - .02 + .03 + .28] * 2])
        grid("print", P, uv=np.array([[(a + (d - a) * uu, v) for uu in (u, u + du)] for v in (b + .02 * (e - b), e - .02 * (e - b))]))
    for b_ in BEAMS: tube("steel", [(b_, MY + .12, .0), (b_, MY + .12, z0)], .055, STEEL, 20, cap=False)
    # glass balustrade, oak rail
    def rail(p, q, posts):
        p, q = np.array(p, float), np.array(q, float); v = q - p
        for k in range(posts):
            a, c = p + v * (k + .015) / posts, p + v * (k + .985) / posts
            GLASS.append((tuple(a + [0, 0, .06]), tuple(c + [0, 0, .98])))
        for k in range(posts + 1):
            a = p + v * k / posts; tube("steel", [a, a + [0, 0, 1.0]], .012, STEEL, 8)
        tube("oak", [p + [0, 0, 1.02], q + [0, 0, 1.02]], .026, (1, 1, 1), 14)
    rail((.03, MY + .04, MEZZ), (20.66, MY + .04, MEZZ), 14)
    # stair: 17 risers, open treads between steel stringers
    n = 17; rise = MEZZ / n; go = .27; x0 = 20.7 - (n - 1) * go; ya, yb = 9.75, 10.9
    for i in range(n - 1):
        box("oak", (x0 + i * go - .03, ya + .03, (i + 1) * rise - .045), (x0 + (i + 1) * go, yb - .03, (i + 1) * rise), bev=.005, dens=36, grain="y")
    ang = math.degrees(math.atan2(rise, go)); ln = math.hypot(go * (n - 1), rise * (n - 1))
    for y in (ya, yb - .03):
        with at(x0 - .1, y, .02, 0, 0, -ang): box("steel", (0, 0, -.02), (ln + .28, .03, .26), STEEL, dens=16)
    box("oak", (20.7, 9.75, MEZZ - .05), (X, MY, MEZZ), dens=30, bev=.004, grain="x", skip="x+"); box("steel", (20.7, 9.75, MEZZ - .28), (X, 9.8, MEZZ - .05), STEEL, dens=16)
    a, b_ = np.array((x0, ya + .015, rise)), np.array((20.7, ya + .015, MEZZ))
    for k in range(5):
        p, q = a + (b_ - a) * (k + .02) / 5, a + (b_ - a) * (k + .98) / 5
        GLASS.append(("slope", tuple(p + [0, 0, .1]), tuple(q + [0, 0, .1]), .84))
    for k in range(6): p = a + (b_ - a) * k / 5; tube("steel", [p, p + [0, 0, 1.0]], .012, STEEL, 8)
    tube("oak", [a + [-.15, 0, 1.02 - .1], a + [0, 0, 1.02], b_ + [0, 0, 1.02], (X, ya + .015, MEZZ + 1.02)], .026, (1, 1, 1), 14)
    GLASS.append(((20.72, ya + .015, MEZZ + .06), (X - .02, ya + .015, MEZZ + .98)))
    # recessed light lines under the slab and above the upper shelves
    for i in range(6):
        x = 1.9 + i * 3.52
        for z, y in ((z0 - .004, 12.6),):
            vbox("bulb", (x - 1.1, y - .03, z), (x + 1.1, y + .03, z + .004), (1, .9, .74), bev=0)
            LIGHTS.append(("area", (x, y, z - .012), (2.2, .06, 34)))
        LIGHTS.append(("area", (x, 12.7, H - .22), (2.2, .1, 42)))
        with group("roof"): vbox("bulb", (x - 1.1, 12.66, H - .2), (x + 1.1, 12.74, H - .17), (1, .9, .74), bev=0)


def stacks():
    n = 22; bay = (X - .1) / n
    with at(.04, Y - .34, 0): shelving(n, bay, 2.5, .33, 7)
    with at(.04, Y - .34, MEZZ): shelving(n, bay, 2.15, .33, 6)
    # four freestanding double-sided rows running away from the windows
    for r, x in enumerate((13.5, 15.35, 17.2, 19.05)):
        L, bays, hgt, dp = 4.4, 4, 1.42, .3
        with at(x + dp, 1.75, 0, 90): shelving(bays, L / bays, hgt, dp, 4)
        with at(x - dp, 1.75 + L + .024, 0, -90): shelving(bays, L / bays, hgt, dp, 4)
        for y in (1.75 - .03, 1.75 + L + .024): box("oak", (x - dp - .015, y, 0), (x + dp + .015, y + .03, hgt + .06), skip="z-", grain="z", dens=34, bev=.004)
        box("oak", (x - dp - .015, 1.75, hgt + .001), (x + dp + .015, 1.75 + L + .024, hgt + .03), bev=.004, dens=34, skip="y- y+ z-")
        yy = 1.75 + L + .056
        decal(f"sign{r + 2}", (x + .14, yy, .98), (-.28, 0, 0), (0, 0, .36))
        # face-out display on top
        for k in range(3):
            yk = 2.6 + k * 1.35 + R.uniform(-.1, .1); idx = int(R.integers(128))
            with at(x, yk, hgt + .03, 0):
                for j in range(int(R.integers(1, 4))): pile(-.11, -.08, j * .032, .032, .22, .155, rot=R.uniform(-9, 9))
    # rolling ladder on the upper gallery
    with at(9.3, Y - .62, 0):
        for s in (0, .42): tube("oak", [(s, -.38, .05), (s, .26, 2.4)], .02, (1, 1, 1), 10)
        for k in range(8):
            f = (k + 1) / 9; tube("oak", [(0, -.38 + .64 * f, .05 + 2.35 * f), (.42, -.38 + .64 * f, .05 + 2.35 * f)], .014, (1, 1, 1), 8)
        for s in (0, .42):
            with at(s, -.38, .035, 0, 90): revolve("steel", [(1e-4, -.012), (.034, -.012), (.034, .012), (1e-4, .012)], STEEL, 16)
    tube("steel", [(.1, Y - .37, 2.38), (X - .1, Y - .37, 2.38)], .011, STEEL, 10)


def study():
    k = 0
    pal = [(1, 1, 1), GREEN, (1, 1, 1), OCHRE]
    for tx in (7.0, 10.9):
        for ty in (3.05, 6.75):
            with at(tx, ty): 
                table()
                for sy in (-1, 1):
                    for j in (-.88, 0, .88):
                        pull = R.choice([.0, .04, .22], p=[.5, .3, .2])
                        with at(j + R.normal(0, .025), sy * (.66 + pull), 0, (180 if sy < 0 else 0) + R.normal(0, 5) + (R.choice([-22, 22]) if pull > .1 else 0)):
                            c = pal[k % 4]; chair(c, wood=c == (1, 1, 1)); k += 1
                with at(-.62, 0, .75): desk_lamp()
                with at(.62, 0, .75): desk_lamp()
            for dx in (-.7, .7):
                with group("roof"), at(tx + dx, ty): pendant_dome(2.35, H)
                LIGHTS.append(("spot", (tx + dx, ty, 2.44), (150,)))
                LIGHTS.append(("point", (tx + dx * .886, ty, 1.10), (5, .03)))
    T = .7505
    def put(tx, ty, f, *a):
        with at(tx, ty, T): f(*a)
    put(6.2, 2.75, open_book, 8); put(10.1, 7.05, open_book, 186); put(11.7, 2.72, open_book, -12); put(7.8, 6.42, open_book, 5)
    put(7.75, 3.35, laptop, 176); put(10.95, 6.45, laptop, -6)
    for (tx, ty, n, r) in ((6.95, 3.2, 4, 14), (11.75, 6.95, 5, -25), (10.35, 3.3, 3, 40), (6.3, 7.0, 2, 95), (7.35, 6.9, 5, 20)):
        z = 0
        with at(tx, ty, T, r):
            for j in range(n):
                t = R.uniform(.02, .045); s = R.uniform(.2, .26); pile(-s / 2, -s * .35, z, t, s, s * .7, R.uniform(-8, 8)); z += t
    put(10.9, 3.05, globe)
    for tx, ty in ((7.05, 2.72), (11.0, 6.95)):                      # pencil pots
        with at(tx, ty, T):
            revolve("gloss", [(1e-4, .001), (.036, .001), (.038, .1), (.034, .1), (.033, .02), (1e-4, .02)], BRICK, 20)
            for j in range(6):
                a = j * 1.05; tube("gloss", [(.012 * math.cos(a), .012 * math.sin(a), .02), (.034 * math.cos(a), .034 * math.sin(a), .165 + .01 * (j % 3))], .0036, [OCHRE, GREEN, BLUE, BRICK, OCHRE, CHAR][j], 6)


def nook():
    # three-tier reading steps against the green wall
    ya, yb = 1.6, 9.6
    for i in range(3):
        d = 2.25 - i * .75; h = .42 * (i + 1)
        n = 4; w = (yb - ya) / n
        for k in range(n): box("oak", (d - .75, ya + k * w, h - .035), (d, ya + (k + 1) * w - .002, h), bev=.004, dens=40, skip="x- z-", grain="y")
        quad("oak", (d - .02, ya, h - .42), (0, yb - ya, 0), (0, 0, .385), dens=26, c=(.92, .92, .92))
        for y, s in ((ya, -1), (yb, 1)):
            o = (d - .75, y, 0) if s < 0 else (d, y, 0); quad("oak", o, (.75 * -s, 0, 0), (0, 0, h - .035), dens=26, grain="v")
    cols = [OCHRE, CREAM, BLUE, BRICK, GREEN]; k = 0
    for i, ys in enumerate(((2.3, 4.9, 6.1, 8.6), (3.2, 5.6, 7.9), (2.4, 4.4, 6.9, 8.9))):
        d = 2.25 - i * .75; h = .42 * (i + 1)
        for y in ys:
            pillow("fabric", (d - .60, y - .27, h + .001), (d - .06, y + .27, h + .085), .04, cols[k % 5], .014)
            if k % 2 == 0:
                with at(d - .62, y + .05, h + .02, 90 + R.uniform(-15, 15), rx=-16): pillow("fabric", (-.21, -.06, 0), (.21, .05, .4), .05, cols[(k + 2) % 5], .04)
            k += 1
    with at(1.9, 7.4, .42, 80): open_book()
    with at(1.05, 4.95, .84, 30):
        pile(0, 0, 0, .035, .24, .17); pile(.01, 0, .035, .028, .22, .16, 7)
    # round rug
    a = np.linspace(0, 1, 26); th = np.linspace(0, 2 * math.pi, 73); r = 1.55
    with at(3.95, 8.55):
        P = np.stack([r * a[:, None] * np.cos(th), r * a[:, None] * np.sin(th), np.repeat((.012 * (1 - a**40))[:, None] + .001, 73, 1)], -1); P[:, -1] = P[:, 0]; P[0, :, :2] = 1e-4 * np.stack([np.cos(th), np.sin(th)], -1)
        ring = np.array([CREAM, BRICK, CREAM, GREEN, CREAM])[np.clip((a * 5).astype(int), 0, 4)]
        uv = P[..., :2] / .25
        grid("fabric", P, np.repeat(ring[:, None], 73, 1), uv=uv, flip=True)
    with at(3.2, 9.55, .012, 32): armchair(GREEN)
    with at(4.95, 9.35, .012, -38): armchair(OCHRE)
    with at(4.05, 8.75, .012):
        revolve("oak", [(1e-4, .40), (.29, .40), (.30, .41), (.30, .425), (.29, .435), (1e-4, .435)], sides=40)
        for j in range(3): c_, s_ = math.cos(j * 2.094), math.sin(j * 2.094); tube("oak", [(c_ * .15, s_ * .15, .4), (c_ * .24, s_ * .24, .002)], [.018, .011], (1, 1, 1), 10)
        with at(-.1, .02, .4355, 20): pile(0, 0, 0, .03, .24, .17); pile(.02, .01, .03, .024, .2, .15, -12)
    with at(3.35, 7.35, .012, 200): beanbag(BRICK, 3)
    with at(4.75, 7.45, .012, 160): beanbag(BLUE, 5)
    with at(2.75, 10.25): plant(1.95, 60, 4)
    with at(5.35, 10.35): plant(1.35, 40, 9, OCHRE, .22)
    with at(12.85, .95): plant(1.7, 50, 12, WHITE)
    with at(21.35, 6.75): plant(1.8, 54, 15, GREEN)
    with at(21.4, .95): plant(1.4, 44, 17, OCHRE)
    with at(.5, 11.5, MEZZ): plant(1.3, 40, 21, WHITE)
    # opal globes hanging over the nook, staggered
    for x, y, z, r in ((3.2, 8.2, 3.5, .21), (4.3, 9.0, 3.05, .16), (4.75, 7.9, 3.8, .25), (3.4, 5.2, 3.7, .2), (3.0, 3.1, 3.4, .17)):
        with group("roof"), at(x, y): pendant_globe(z, r, H)
        LIGHTS.append(("point", (x, y, z), (60 * (r / .2) ** 1.5, r)))
    # framed prints on the green wall
    for k, nm in enumerate(("p_solar", "p_fern", "p_moon")):
        y = 7.75 - k * 2.0; w, h, z = 1.2, 1.64, 2.15
        f = .035
        for (a0, z0, a1, z1) in ((0, 0, w, f), (0, h - f, w, h), (0, f, f, h - f), (w - f, f, w, h - f)): box("oak", (.002, y - a1, z + z0), (.04, y - a0, z + z1), skip="x-", bev=.002)
        decal(nm, (.018, y - w + f, z + f), (0, w - 2 * f, 0), (0, 0, h - 2 * f), 7)


def entrance():
    # doors in the east wall
    y0, y1, h = 7.35, 9.15, 2.35
    for a, b, c, d in ((y0 - .07, y0, 0, h + .07), (y1, y1 + .07, 0, h + .07), (y0, y1, h, h + .07)): box("oak", (X - .05, a, c), (X, b, d), skip="x+ z-")
    for a, b in ((y0 + .003, 8.247), (8.253, y1 - .003)):
        m = .11
        for p, q, c, d in ((a, a + m, .005, h), (b - m, b, .005, h), (a + m, b - m, .005, .3), (a + m, b - m, h - m, h)): box("oak", (X - .035, p, c), (X - .004, q, d), skip="x+", grain="z" if q - p < .2 else "y", c=(.95, .95, .95))
        quad("gloss", (X - .02, b - m, .3), (0, a - b + 2 * m, 0), (0, 0, h - m - .3), lin(120, 134, 140), dens=16)
        yy = b - .055 if a < 8 else a + .055
        tube("brass", [(X - .035, yy, .95), (X - .085, yy, .97), (X - .085, yy, 1.28), (X - .035, yy, 1.3)], .011, BRASS, 10)
    decal("exit", (X - .01, 8.5, 2.5), (0, -.5, 0), (0, 0, .19), mat="screen")
    with at(X - .012, 8.25, 3.35, -90):
        with at(0, 0, 0, 0, 90): revolve("steel", [(.36, 0), (.37, .02), (.37, .045), (.345, .045), (.34, .02)], STEEL, 48)
        decal("clock", (-.335, -.02, -.335), (.67, 0, 0), (0, 0, .67), 9)
    # notice board
    box("oak", (X - .035, 2.0, 1.05), (X, 5.4, 2.55), skip="x+")
    decal("cork", (X - .037, 5.35, 1.1), (0, -3.3, 0), (0, 0, 1.4), 9)
    # circulation desk, L-shaped
    ox, oy = 14.0, 7.5
    with at(ox, oy):
        box("oak", (0, 0, 1.02), (3.6, .42, 1.06), bev=.006, dens=44); box("oak", (0, .42, .72), (3.6, 1.05, .75), dens=34, bev=.004)
        for i in range(30): box("oak", (.02 + i * .1185, .02, .06), (.02 + i * .1185 + .1, .05, 1.02), skip="z- z+", grain="z", dens=22, bev=.006)
        quad("plaster", (0, .05, 0), (3.6, 0, 0), (0, 0, 1.02), lin(26, 40, 36), dens=16)
        for x in (0, 3.56): box("oak", (x, .02, 0), (x + .04, 1.05, .72), skip="z-", grain="z", dens=22); box("oak", (x, .02, .72), (x + .04, .42, 1.02), skip="z- z+", grain="z", dens=22)
        quad("oak", (3.6, .4, .06), (-3.6, 0, 0), (0, 0, .96), dens=16, c=(.85, .85, .85))
        for x in (.9, 2.5):
            with at(x, .72, .75, 180):
                vbox("steel", (-.11, -.09, 0), (.11, .09, .008), lin(160, 162, 166)); vbox("steel", (-.02, .03, .008), (.02, .04, .2), lin(160, 162, 166))
                vbox("steel", (-.27, .0, .13), (.27, .025, .47), lin(160, 162, 166)); decal("screen", (-.262, -.001, .138), (.524, 0, 0), (0, 0, .324), mat="screen")
                vbox("gloss", (-.2, -.24, 0), (.2, -.12, .014), WHITE)
        with at(.35, .2, 1.0605): 
            for j in range(4): pile(-.12, -.08, j * .034, .034, .24, .16, R.uniform(-10, 10))
        with at(3.2, .21, 1.0605, 30): globe()
        with at(1.75, .2, 1.0605):
            revolve("gloss", [(1e-4, .001), (.05, .001), (.075, .06), (.07, .13), (.045, .17), (.05, .19), (.045, .19), (.04, .17), (1e-4, .16)], WHITE, 24)
            for j in range(9):
                a = j * 2.4; e = np.array([.11 * math.cos(a), .11 * math.sin(a), .36 + .05 * (j % 3)]); tube("leaf", [(0, 0, .15), e * [.4, .4, .75], e], .0025, lin(76, 110, 60), 6)
                with at(*e): sphere("fabric", .028, [OCHRE, WHITE, BRICK][j % 3], 10)
        for x in (.9, 2.6):
            with at(x, 1.45, 0, 14 * (x - 1.7)): chair(GREEN, False)
    # returns trolley
    with at(12.4, 9.0, .11, 24):
        for z in (0, .42):
            box("oak", (0, 0, z), (.9, .4, z + .022), bev=.003); 
            with at(.02, .02, 0): row(.86, .3, .36, z + .022)
        for x in (0, .876): box("oak", (x, 0, -.0), (x + .024, .4, .86), grain="z", bev=.004)
        for x in (.06, .84):
            for y in (.05, .35):
                with at(x, y, -.065, 0, 90): revolve("steel", [(1e-4, -.014), (.044, -.014), (.044, .014), (1e-4, .014)], CHAR, 16)
        tube("steel", [(-.0, .05, .8), (-.09, .05, .84), (-.09, .35, .84), (0, .35, .8)], .011, STEEL, 10)
    # quiet reading spots on the gallery
    for x, c in ((3.2, BLUE), (6.6, BRICK), (12.4, OCHRE), (17.0, GREEN)):
        with at(x, 11.75, MEZZ, 180): armchair(c)


GLASS = []
PR = None
COUNT = [0]


def build(prints):
    global PR
    PR = prints
    shell(); mezzanine(); stacks(); study(); nook(); entrance()
    return LM, VB, GLASS, LIGHTS
