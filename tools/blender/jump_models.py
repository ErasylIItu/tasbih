"""Модели и анимация для сцен с прыжками (js/jump.js).

Запуск из папки проекта:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python tools/blender/jump_models.py

Результат: models/jump.bin (его читает приложение) и tools/blender/jump_models.blend (можно открыть и править;
в приложение попадёт только то, что собирает этот скрипт).
Оси: в Blender X вправо, Y вперёд, Z вверх; в приложении X вправо, Y вверх, -Z вперёд.
"""
import json, math, os, random, struct
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FRAMES = 24
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rnd = random.Random(7)
mix = lambda a, b, k: tuple(a[i] + (b[i] - a[i]) * k for i in range(3))
ss = lambda a, b, v: (lambda x: x * x * (3 - 2 * x))(max(0.0, min(1.0, (v - a) / (b - a))))


# ---------- помощники ----------
class Part:
    """Кусок сетки: вершины, грани, цвет вершин, кости [(кость, вес)]."""
    def __init__(self): self.v, self.f, self.c, self.w = [], [], [], []
    def add(self, co, col, w=((0, 1.0),)):
        self.v.append(Vector(co)); self.c.append(tuple(col)); self.w.append(tuple(w)); return len(self.v) - 1
    def loft(self, rings, closed=True, cap=(False, False)):
        """rings: [[(co, col, w), ...], ...] — одинаковое число точек в каждом кольце"""
        idx = [[self.add(*p) for p in r] for r in rings]; n = len(idx[0])
        for a, b in zip(idx, idx[1:]):
            for i in range(n if closed else n - 1): self.f.append((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
        if cap[0]: self.f.append(tuple(reversed(idx[0])))
        if cap[1]: self.f.append(tuple(idx[-1]))
        return idx
    def join(self, o, m=None):
        k = len(self.v)
        self.v += [(m @ p) if m else p.copy() for p in o.v]; self.c += o.c; self.w += o.w
        self.f += [tuple(i + k for i in f) for f in o.f]
    def obj(self, name, subsurf=0, fix=True):
        me = bpy.data.meshes.new(name); me.from_pydata(self.v, [], self.f)
        col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        for i, c in enumerate(self.c): col.data[i].color = c if len(c) > 3 else (*c, 0)   # альфа — блеск
        ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
        for b in sorted({b for w in self.w for b, _ in w}):
            g = ob.vertex_groups.new(name=str(b))
            for i, w in enumerate(self.w):
                for bb, k in w:
                    if bb == b and k > 0: g.add([i], k, 'REPLACE')
        if subsurf:
            m = ob.modifiers.new('sub', 'SUBSURF'); m.levels = m.render_levels = subsurf
        bake(ob)
        if fix:
            bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()
        for p in ob.data.polygons: p.use_smooth = True
        return ob


def bake(ob):
    """применить модификаторы"""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    ob.modifiers.clear(); ob.data = me


def merge(name, obs):
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); obs[0].name = name
    return obs[0]


def occlude(ob, dist, power=1.0, floor=0.35, rays=48):
    """мягкие тени в углах — прямо в цвет вершин"""
    me = ob.data; me.calc_loop_triangles()
    tree = BVHTree.FromPolygons([v.co for v in me.vertices], [t.vertices for t in me.loop_triangles])
    dirs = []
    for i in range(rays):
        z = 1 - (i + 0.5) / rays; r = math.sqrt(1 - z * z); a = i * 2.39996; dirs.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    col = me.color_attributes['Col']
    for v in me.vertices:
        n = v.normal; q = n.to_track_quat('Z', 'Y'); hit = tot = 0.0
        for d in dirs:
            loc, _, _, l = tree.ray_cast(v.co + n * dist * 0.02, q @ d, dist); tot += d.z
            if loc: hit += d.z * (1 - l / dist)
        k = floor + (1 - floor) * (1 - hit / tot) ** power
        c = col.data[v.index].color; col.data[v.index].color = (c[0] * k, c[1] * k, c[2] * k, c[3])


OUT, PAY = {}, bytearray()
conv = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
def write(name, P, N, C, X, I, closed=None, W=None):
    """вершины: int16×4 позиция, int8×4 нормаль и гибкость, uint8×4 цвет и блеск; индексы uint16"""
    n = len(P); P, N = conv(P), conv(N); s = float(max(np.abs(P).max(), np.abs(conv(closed)).max() if closed is not None else 0)) / 32767; e = {'n': n, 'scale': s}
    assert n < 65536
    four = lambda a, w=None: np.concatenate([a, np.zeros((n, 1)) if w is None else w.reshape(n, 1)], 1)
    def put(key, arr):
        while len(PAY) % 4: PAY.append(0)
        e[key] = len(PAY); PAY.extend(arr.tobytes())
    put('pos', np.round(four(P / s)).astype('<i2')); put('nor', np.round(four(N, np.clip(X, 0, 1)) * 127).astype('i1')); put('col', np.round(np.clip(C, 0, 1) * 255).astype('u1'))
    I = np.array(I, '<u2').ravel(); put('idx', I); e['ni'] = len(I)
    if closed is not None: put('bud', np.round(four(conv(closed) / s)).astype('<i2'))
    if W is not None: put('skin', W)
    OUT[name] = e; print(f'{name:10} {n:5} верш. {len(I) // 3:5} треуг.')

def export(name, ob, closed=None, skin=False):
    me = ob.data; me.calc_loop_triangles(); n = len(me.vertices); W = None
    if skin:
        W = np.zeros((n, 4), 'u1')
        for v in me.vertices:
            g = sorted(((int(ob.vertex_groups[x.group].name), x.weight) for x in v.groups), key=lambda t: -t[1])[:2]
            t = sum(k for _, k in g); W[v.index] = (g[0][0], g[1][0] if len(g) > 1 else g[0][0], round(255 * g[0][1] / t), 0)
    write(name, np.array([v.co for v in me.vertices], 'f8'), np.array([v.normal for v in me.vertices], 'f8'), np.array([tuple(me.color_attributes['Col'].data[i].color) for i in range(n)], 'f8'),
          np.zeros(n), [t.vertices[:] for t in me.loop_triangles], closed, W)


# ---------- сетка со своими нормалями: листва, трава, хвоя ----------
class Raw:
    """v позиция, n нормаль, c цвет + блеск, x гибкость на ветру"""
    def __init__(self): self.v, self.n, self.c, self.x, self.f = [], [], [], [], []
    def vert(self, p, n, c, x=0.0, g=0.0):
        self.v.append(tuple(p)); self.n.append(tuple(Vector(n).normalized())); self.c.append((*c[:3], c[3] if len(c) > 3 else g)); self.x.append(x); return len(self.v) - 1
    def tube(self, pts, rad, seg, col, flex=(0, 0), g=0.0, tip=False):
        prev = None; N = len(pts)
        for i, p in enumerate(pts):
            p = Vector(p); d = (Vector(pts[min(N - 1, i + 1)]) - Vector(pts[max(0, i - 1)])).normalized()
            X = d.orthogonal().normalized(); Y = d.cross(X); r = rad[i] if hasattr(rad, '__len__') else rad
            c = col(i / (N - 1)) if callable(col) else col; x = flex[0] + (flex[1] - flex[0]) * i / (N - 1); ring = []
            for k in range(seg):
                a = 2 * math.pi * k / seg; n = X * math.cos(a) + Y * math.sin(a); ring.append(self.vert(p + n * r, n, c, x, g))
            if prev:
                for k in range(seg): self.f.append((prev[k], prev[(k + 1) % seg], ring[(k + 1) % seg])); self.f.append((prev[k], ring[(k + 1) % seg], ring[k]))
            prev = ring
        return prev
    def leaf(self, base, d, n, L, W, c, x, soft=None, tipc=None):
        """листик-ромб: 4 вершины, 2 треугольника; soft — мягкая нормаль кроны"""
        base, d, n = Vector(base), Vector(d).normalized(), Vector(n).normalized(); s = d.cross(n).normalized(); m = base + d * L * .45 + n * L * .07; q = soft or n
        i = [self.vert(base, q, c, x), self.vert(m + s * W, q, c, x), self.vert(m - s * W, q, c, x), self.vert(base + d * L, q, tipc or c, x)]
        self.f += [(i[0], i[1], i[2]), (i[1], i[3], i[2])]
    def blade(self, base, d, H, W, bend, c0, c1, seg=3, flex=1.0, up=Vector((0, 0, 1))):
        """травинка: сужается и гнётся вбок"""
        base, d = Vector(base), Vector(d).normalized(); s = d.cross(up).normalized(); prev = None
        for i in range(seg + 1):
            t = i / seg; p = base + up * (H * t * (1 - .25 * bend * t)) + d * (H * bend * t * t); w = W * (1 - t) ** .7; n = (up * .8 + d * -.35 + s * .0); c = mix(c0, c1, t); x = flex * t * t
            if i == seg: j = self.vert(p, n, c, x); self.f.append((prev[0], prev[1], j)); break
            r = (self.vert(p - s * w, n - s * .35, c, x), self.vert(p + s * w, n + s * .35, c, x))
            if prev: self.f += [(prev[0], prev[1], r[1]), (prev[0], r[1], r[0])]
            prev = r
    def add(self, ob, gloss=None):
        """подмешать обычный объект Blender"""
        k = len(self.v); me = ob.data; me.calc_loop_triangles()
        for v in me.vertices: self.vert(v.co, v.normal, tuple(me.color_attributes['Col'].data[v.index].color), 0, 0)
        self.f += [tuple(i + k for i in t.vertices) for t in me.loop_triangles]; bpy.data.objects.remove(ob)
    def save(self, name, closed=None):
        me = bpy.data.meshes.new(name); me.from_pydata(self.v, [], self.f); at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        for i, c in enumerate(self.c): at.data[i].color = c
        ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob); SHOW.append(name)
        write(name, np.array(self.v, 'f8'), np.array(self.n, 'f8'), np.array(self.c, 'f8'), np.array(self.x, 'f8'), np.array(self.f, 'i4'), closed); return ob

SHOW = []
def keep(name, ob, **k): SHOW.append(name); export(name, ob, **k)
polar = lambda a, r, z=0.0: Vector((r * math.cos(a), r * math.sin(a), z))
fbm = lambda p, o=4: sum(noise.noise(p * 2 ** i + Vector((i * 7.1, 0, 0))) / 2 ** i for i in range(o))


# ---------- лист кувшинки: край волной, капли росы ----------
def pad(name, seg, radii, drops, seed=1):
    p = Part(); center = p.add((0, 0, -.012), (0.58, 0.76, 0.40, .35)); prev = None
    for r in radii:
        ring = []
        for k in range(seg + 1):
            a = 0.10 + (2 * math.pi - 0.20) * k / seg; edge = min(k, seg - k) / seg
            wob = noise.noise(polar(a, 1.3, seed)) * .05 + math.sin(a * 9 + seed) * .010
            rr = r * (1 + wob * r * r) * (1 - 0.15 * (max(0, 1 - edge / 0.07) ** 2) * r)
            z = -.012 + .016 * math.sin(a * 3 + seed) * r * r + .022 * math.sin(a * 11 + seed) * ss(.7, 1, r) + 0.072 * ss(0.84, 1.0, r) - 0.010 * math.sin(math.pi * r)
            c = mix((0.40, 0.66, 0.30), (0.24, 0.52, 0.23), ss(0.05, 0.8, r)); c = mix(c, (0.55, 0.62, 0.28), ss(.93, 1, r) * .8)
            ring.append(p.add(polar(a, rr, z), (*c, .35)))
        for k in range(seg): p.f.append((center, ring[k], ring[k + 1]) if prev is None else (prev[k], ring[k], ring[k + 1], prev[k + 1]))
        prev = ring
    low = [p.add((p.v[i].x * 0.97, p.v[i].y * 0.97, p.v[i].z - 0.012 - 0.15 * ss(0, 0.08, min(k, seg - k) / seg)), (0.42, 0.27, 0.20, .3)) for k, i in enumerate(prev)]
    for k in range(seg): p.f.append((prev[k], low[k], low[k + 1], prev[k + 1]))
    ob = p.obj('tmp', fix=False); tree = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get()); t = Raw(); t.add(ob); r = random.Random(seed)
    for i in range(drops):
        a, d = r.uniform(.5, 5.8), r.uniform(.25, .9); s = r.uniform(.010, .034) * (1.2 if i < 4 else .8); c = polar(a, d, 1); hit = tree.ray_cast(c, Vector((0, 0, -1)))[0]
        if not hit: continue
        rows = []
        for th in (1.45, .95, .45):
            rows.append([t.vert(hit + Vector((s * math.sin(th) * math.cos(b), s * math.sin(th) * math.sin(b), s * .72 * math.cos(th))), (math.sin(th) * math.cos(b), math.sin(th) * math.sin(b), math.cos(th)), mix((0.62, .86, .60), (.26, .50, .28), math.cos(th)), 0, 1.0) for b in [2 * math.pi * q / 8 for q in range(8)]])
        top = t.vert(hit + Vector((0, 0, s * .72)), (0, 0, 1), (.30, .54, .32), 0, 1.0)
        for A, B in zip(rows, rows[1:]):
            for q in range(8): t.f += [(A[q], A[(q + 1) % 8], B[(q + 1) % 8]), (A[q], B[(q + 1) % 8], B[q])]
        for q in range(8): t.f.append((rows[-1][q], rows[-1][(q + 1) % 8], top))
    t.save(name)

pad('pad', 60, [.14, .3, .46, .62, .76, .86, .93, .975, 1.0], 26)
pad('padL', 22, [.45, .84, .95, 1.0], 0)


# ---------- лотос ----------
def lotus(name, whorls, NI, NJ, stamens):
    p, bud = Part(), []
    for n, L, up, W, off in whorls:
        for k in range(n):
            a = 2 * math.pi * k / n + off; R = Matrix.Rotation(a, 3, 'Z'); idx = []; jit = rnd.uniform(-.07, .07); js = [(j / (NJ - 1)) * 2 - 1 for j in range(NJ)]
            for i in range(NI):
                t = i / (NI - 1); w = W * math.sin(math.pi * min(0.985, 0.12 + 0.865 * t) ** 0.88) * 0.60
                for j in js:
                    def shape(ang, curl, x=t, j=j, w=w):
                        th = ang + curl * x * x; cup = 0.42 * w * j * j; r = 0.07 + L * x * math.cos(ang + curl * x * .6); z = L * x * math.sin(ang + curl * x * .6) + cup * math.cos(th)
                        return R @ Vector((r - cup * math.sin(th), j * w, z))
                    q = shape(up + jit, 0.62); c = shape(1.36, 0.16); c = Vector((c.x * 0.62, c.y * 0.62, c.z * 0.92))
                    idx.append(p.add(q, (ss(0.05, 1.0, t) ** 1.2, 0.70 + 0.30 * t - .10 * (1 - abs(j)) * (1 - t), 0, .12))); bud.append(c)
            for i in range(NI - 1):
                for j in range(NJ - 1): p.f.append((idx[i * NJ + j], idx[i * NJ + j + 1], idx[i * NJ + NJ + j + 1], idx[i * NJ + NJ + j]))
    k0 = len(p.v); S = 12 if stamens else 8
    p.loft([[((r * math.cos(b), r * math.sin(b), z), (0, s, 1, .1)) for b in [2 * math.pi * k / S for k in range(S)]] for r, z, s in ((0.08, 0.02, 0.5), (0.15, 0.24, .85), (0.155, 0.27, 1.0), (0.13, 0.285, 0.9), (0.02, 0.28, 0.8))])
    for k in range(stamens):
        a = k * 2.4; r = .16 + .05 * ((k * 7) % 5) / 5; h = .24 + .08 * ((k * 3) % 4) / 4; s = polar(a + 1.57, .010)
        i = [p.add(polar(a, r * .7, .05) - s, (0, .75, 1, 0)), p.add(polar(a, r * .7, .05) + s, (0, .75, 1, 0)), p.add(polar(a, r + .03, h) + s * 1.7, (0, 1.1, 1, 0)), p.add(polar(a, r + .03, h) - s * 1.7, (0, 1.1, 1, 0))]; p.f.append(tuple(i))
    bud += [Vector((v.x * 0.5, v.y * 0.5, v.z * 0.6)) for v in p.v[k0:]]
    keep(name, p.obj(name, fix=False), closed=np.array(bud, 'f8'))

lotus('lotus', [(9, 1.0, .20, .40, 0.0), (9, .96, .50, .38, .35), (8, .86, .84, .34, .1), (6, .70, 1.12, .28, .5)], 7, 5, 26)
lotus('lotusL', [(8, 1.00, 0.24, 0.42, 0.0), (7, 0.88, 0.75, 0.38, 0.3)], 4, 3, 0)


# ---------- трава, камыш, папоротник, гриб ----------
def tuft(name, n, seed, H, W, spread, seg, c0, c1):
    t, r = Raw(), random.Random(seed)
    for k in range(n):
        a = r.uniform(0, 6.283); t.blade(polar(r.uniform(0, 6.28), spread * r.random() ** .6), polar(a, 1), H * r.uniform(.55, 1.05), W, r.uniform(.15, .75), c0, mix(c1, (.8, .8, .4), r.random() * .25), seg)
    t.save(name)
tuft('grass', 20, 3, .55, .016, .24, 3, (.16, .28, .10), (.50, .68, .26)); tuft('grassL', 7, 4, .52, .035, .24, 1, (.18, .32, .12), (.46, .64, .25))

t, r = Raw(), random.Random(5)
for k in range(13): t.blade(polar(r.uniform(0, 6.28), .22 * r.random()), polar(r.uniform(0, 6.28), 1), r.uniform(.8, 1.45), .017, r.uniform(.05, .45), (.20, .32, .14), (.50, .62, .28), 4)
for k in range(4):
    b = polar(k * 1.7, .12); lean = polar(k * 2.1, .16); h = 1.15 + .13 * k; pt = lambda u: b + lean * u * u + Vector((0, 0, h * u))
    t.tube([pt(u) for u in (0, .4, .75, 1.12)], [.010, .009, .007, .003], 4, (.40, .52, .26), (0, .8))
    t.tube([pt(u) for u in (.76, .775, .86, .955, .97)], [.006, .026, .030, .026, .006], 7, (.36, .21, .12), (.55, .75))
t.save('reeds')

def fern(name, fr, seg):
    t, r = Raw(), random.Random(8)
    for k in range(fr):
        a = 2 * math.pi * k / fr + r.uniform(-.2, .2); d = polar(a, 1); L = r.uniform(.6, .85); at = lambda u: d * (L * u) + Vector((0, 0, L * (1.15 * u - 1.05 * u * u))); s = d.cross(Vector((0, 0, 1)))
        for i in range(1, seg):
            u = i / seg; p = at(u); f = (at(u + .05) - p).normalized(); n = s.cross(f); w = .26 * L * math.sin(math.pi * min(1, .12 + u * .88)) ** .8; c = mix((.14, .34, .13), (.42, .66, .26), u)
            for q in (-1, 1): t.leaf(p, s * q + f * .45, n if n.z > 0 else -n, w, L * .62 / seg, c, u * u * .8)
    t.save(name)
fern('fern', 9, 12); fern('fernL', 6, 5)

t = Raw()
for x, y, s, tilt in ((0, 0, 1, .1), (.13, .05, .62, -.2), (-.09, .09, .45, .25)):
    o = Vector((x, y, 0)); ax = Vector((tilt, 0, 1)); t.tube([o, o + ax * .10 * s, o + ax * .20 * s], [.030 * s, .022 * s, .020 * s], 8, (.90, .86, .76))
    prev = None
    for q, z, c in ((.018, .195, (.80, .70, .60)), (.115, .175, (.86, .76, .64)), (.125, .188, (.80, .28, .16)), (.105, .235, (.84, .30, .16)), (.060, .268, (.88, .36, .18)), (.004, .278, (.90, .40, .20))):
        ring = [t.vert(o + ax * z * s + polar(b, q * s), (math.cos(b) * q * 8, math.sin(b) * q * 8, (z - .19) * 14 + (.0 if z > .18 else -1)), c, 0, .5) for b in [2 * math.pi * k / 12 for k in range(12)]]
        if prev:
            for k in range(12): t.f += [(prev[k], prev[(k + 1) % 12], ring[(k + 1) % 12]), (prev[k], ring[(k + 1) % 12], ring[k])]
        prev = ring
t.save('mushroom')


# ---------- деревья: ветви и отдельные листья ----------
def canopy(t, blobs, n, L, seed, dark, lite, core=True):
    r = random.Random(seed); tot = sum(b[1] ** 2 for b in blobs); lo = min(b[0].z - b[1] for b in blobs); hi = max(b[0].z + b[1] for b in blobs)
    for bi, (c, R) in enumerate(blobs):
        if core:
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=R * .70, location=(0, 0, 0)); o = bpy.context.object; k = len(t.v)
            for v in o.data.vertices: t.vert(Vector((v.co.x, v.co.y, v.co.z * .8)) + c, v.co, mix(dark, (0, 0, 0), .45), .25)
            t.f += [tuple(i + k for i in f.vertices) for f in o.data.polygons]; bpy.data.objects.remove(o)
        for i in range(int(n * R * R / tot)):
            z = 1 - 2 * r.random(); a = r.random() * 6.283; q = math.sqrt(1 - z * z); d = Vector((q * math.cos(a), q * math.sin(a), z)); rr = R * r.uniform(.72, 1.06) * (1 + .22 * noise.noise(d * 2.2 + Vector((bi * 3.3, seed, 0))))
            p = c + Vector((d.x * rr, d.y * rr, d.z * rr * .82))
            if any(j != bi and (p - c2).length < R2 * .66 for j, (c2, R2) in enumerate(blobs)): continue
            g = ss(lo, hi, p.z) * .65 + .35 * (d.z * .5 + .5); g *= ss(.62, 1.0, rr / R) * .55 + .45
            t_ = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(-.35, .8))); f = (d + Vector((r.gauss(0, .5), r.gauss(0, .5), r.gauss(.25, .5)))).normalized(); t_ = (t_ - f * t_.dot(f)).normalized()
            t.leaf(p - t_ * L * .5, t_, f, L * r.uniform(.8, 1.25), L * .30, mix(dark, lite, g * r.uniform(.8, 1.15)), .35 + .3 * r.random(), (d + Vector((0, 0, .25))).normalized())

def broad(name, seed, spec, H=1.5, wide=1.0, dark=(.10, .24, .10), lite=(.46, .66, .24)):
    r = random.Random(seed); blobs = [(Vector((r.uniform(-.1, .1), r.uniform(-.1, .1), H + .95)), .72)]
    for i in range(6): a = i * 1.047 + r.uniform(-.3, .3); blobs.append((polar(a, r.uniform(.62, .85) * wide, H + r.uniform(.15, .62)), r.uniform(.44, .60)))
    lean = Vector((r.uniform(-.1, .1), r.uniform(-.1, .1), 0)); fork = lean * .8 + Vector((0, 0, H * .72))
    for suf, n, L, core, seg in spec:
        t = Raw(); bark = lambda u: mix((.24, .17, .12), (.36, .27, .20), u)
        t.tube([(0, 0, -.25), (0, 0, .02), lean * .1 + Vector((0, 0, .18)), lean * .4 + Vector((0, 0, H * .4)), fork, Vector((0, 0, H + .6))], [.30, .21, .145, .115, .10, .04], seg, bark)
        if seg > 5:
            for c, R in blobs[1:]: t.tube([fork - Vector((0, 0, .15)), fork.lerp(c, .5) + Vector((0, 0, -.06)), c], [.065, .042, .018], 5, bark(.7))
            for k in range(5): a = k * 1.26 + .4; t.tube([polar(a, .10, .16), polar(a, .26, .02), polar(a, .46, -.10)], [.07, .05, .02], 5, bark(.1))
        canopy(t, blobs, n, L, seed, dark, lite, core); t.save(name + suf)
SPEC = [('', 1500, .20, True, 9), ('M', 560, .29, True, 6), ('L', 120, .55, True, 4)]
broad('oak', 21, SPEC); broad('elm', 34, SPEC, 1.9, .82)

def fir(name, tiers, per, side, seg):
    t, r = Raw(), random.Random(6); H = 3.6; t.tube([(0, 0, -.25), (0, 0, .3), (0, 0, H * .97)], [.13, .10, .012], seg, (.30, .21, .15))
    for i in range(tiers):
        u = i / tiers; z = .42 + (H - .5) * u; R = 1.10 * (1 - u) ** .85 + .15; n = max(5, round(per * (1 - u * .5)))
        for k in range(n):
            a = 2 * math.pi * (k + .5 * (i % 2)) / n + r.uniform(-.12, .12); d = polar(a, 1); L = R * r.uniform(.86, 1.1); dr = .20 + .32 * (1 - u); s = d.cross(Vector((0, 0, 1)))
            jz = r.uniform(-.62, .62) * (H - .5) / tiers; p = lambda q: d * (L * q) + Vector((0, 0, z + jz - dr * L * q + .20 * L * q * q)); nn = (d * .45 + Vector((0, 0, 1))).normalized(); c = mix((.07, .19, .13), (.20, .40, .24), u * .4 + .4 * r.random())
            t.leaf(p(.03), p(1) - p(.03), nn, L, L * (.14 if side > 1 else .24 if side else .42), c, .12 + .2 * (1 - u), nn, mix(c, (.35, .55, .32), .5))
            for q in range(1, side + 1):
                v = q / (side + 1); w = L * .40 * (1 - v * .72)
                for sg in (-1, 1): t.leaf(p(v * .92), d * .75 + s * sg - Vector((0, 0, .26)), nn, w, w * (.15 if side > 1 else .42), mix(c, (.05, .14, .10), .25 * (1 - v)), .15 + .2 * (1 - u), nn, mix(c, (.35, .55, .32), .4))
    t.save(name)
fir('fir', 15, 11, 5, 7); fir('firM', 11, 9, 1, 5); fir('firL', 8, 7, 0, 4)

def palm(name, fronds, leafs, seg, rings):
    t, r = Raw(), random.Random(12); H = 3.1; pt = lambda u: Vector((.42 * u * u, .10 * math.sin(u * 3), H * u - .2 * (1 - u)))
    n = rings; t.tube([pt(i / n) for i in range(n + 1)], [(.125 - .045 * i / n) * (1.10 if i % 2 else .94) * (1.5 if i == 0 else 1) for i in range(n + 1)], seg, lambda u: mix((.36, .27, .19), (.52, .42, .30), .5 + .5 * math.sin(u * n * math.pi)))
    top = pt(1)
    for k in range(fronds):
        a = k * 2.4; d = polar(a, 1); up = 1.05 - 1.05 * (k / fronds); L = r.uniform(1.45, 1.75); s = d.cross(Vector((0, 0, 1))); at = lambda u: top + d * (L * u * (.55 + .45 * math.cos(up))) + Vector((0, 0, L * (up * u - (.62 + .35 * up) * u * u * 1.15)))
        for i in range(leafs):
            u = .10 + .88 * i / (leafs - 1); p = at(u); f = (at(min(1, u + .04)) - at(u - .04)).normalized(); n_ = s.cross(f).normalized(); n_ = n_ if n_.z > 0 else -n_; w = .50 * math.sin(math.pi * (.14 + .80 * u)) ** .7
            for q in (-1, 1): t.leaf(p, s * q + f * .75 - Vector((0, 0, .38)), n_ + s * q * .3, w, (.030 if leafs > 10 else .10), mix((.16, .32, .12), (.48, .62, .26), u * .8 + .2 * r.random()), .15 + .7 * u * u, (n_ + s * q * .35).normalized())
        t.tube([at(u) for u in (.02, .35, .7, .97)], [.022, .015, .009, .003], 3, (.50, .56, .28), (.1, .8))
    if leafs > 10:
        for k in range(9):
            a = k * 2.4; bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=.055, location=(0, 0, 0)); o = bpy.context.object; b = len(t.v); c = top + polar(a, .12 + .04 * (k % 3), -.14 - .05 * (k % 3))
            for v in o.data.vertices: t.vert(v.co + c, v.co, (.55, .28, .10), 0, .3)
            t.f += [tuple(i + b for i in f.vertices) for f in o.data.polygons]; bpy.data.objects.remove(o)
    t.save(name)
palm('palm', 20, 17, 9, 16); palm('palmM', 13, 6, 5, 6)


# ---------- опоры и камни ----------
def blob(name, sub, ratio, shape, color, ao=(.6, .55)):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=1, location=(0, 0, 0)); ob = bpy.context.object; ob.name = name; me = ob.data; col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for v in me.vertices: v.co = shape(v.co.copy())
    if ratio < 1: m = ob.modifiers.new('dec', 'DECIMATE'); m.ratio = ratio; bake(ob)
    me = ob.data
    for v in me.vertices: col = me.color_attributes['Col'].data[v.index]; q = color(v.co, v.normal); col.color = q if len(q) > 3 else (*q, 0)
    for f in me.polygons: f.use_smooth = True
    occlude(ob, ao[0], 1.0, ao[1], 32); return ob

def chip(p, seed, n=11, cut=.84, s=.85):
    q = 1.0
    for k in range(n):
        a = k * 2.4 + seed; N = Vector((math.cos(a), math.sin(a), .8 * math.sin(k * 1.7 + seed))).normalized(); d = p.dot(N) * q
        if d > cut: q *= 1 - (d - cut) / d * s
    return q

def stone(seed, flat):
    o = Vector((seed * 3.1, seed, 0))
    def shape(p):
        q = (1 + fbm(p * 1.3 + o, 4) * .20) * chip(p, seed); p = p * q; p *= 1 + .025 * noise.noise(p * 9 + o)
        if flat:
            z = p.z; top = .040 * noise.noise(Vector((p.x * 2.2, p.y * 2.2, seed))) + .012 * noise.noise(Vector((p.x * 8, p.y * 8, seed)))
            p.z = top - max(0, .42 - z) * .95 if z < .42 else top + (z - .42) * .05
            w = 1.06 + .16 * ss(0, -.5, p.z); p.x *= w; p.y *= w
        else: p.z *= .8
        return p
    return shape
grey = lambda p, n: (lambda k: (.50 * k, .485 * k, .465 * k))(.86 + .34 * noise.noise(p * 3.5) + .15 * noise.noise(p * 11))
for i in range(3): keep(f'stone{i}', blob(f'stone{i}', 5, .32, stone(i + 1, True), grey)); keep(f'stone{i}L', blob(f'stone{i}L', 4, .16, stone(i + 1, True), grey))
for i in range(2): keep(f'rock{i}', blob(f'rock{i}', 4, .55, stone(9 + i, False), grey)); keep(f'rock{i}L', blob(f'rock{i}L', 3, .38, stone(9 + i, False), grey))

# льдина: снег сверху, голубой скол по бокам
def floe(name, seed, seg, inner):
    out = lambda a: 1.10 + .16 * noise.noise(polar(a, 1.5, seed * 5)) + .07 * noise.noise(polar(a, 4.5, seed * 3)); snow = Part(); ice = Part(); A = [2 * math.pi * k / seg for k in range(seg)]
    top = lambda x, y: .035 * noise.noise(Vector((x * 1.6, y * 1.6, seed))) + .012 * noise.noise(Vector((x * 5, y * 5, seed)))
    rings = []
    for r in inner:
        rings.append([((lambda x, y: ((x, y, top(x, y) - .055 * ss(.86, 1, r) ** 2 + .02 * ss(.6, .85, r)), (.93, .955, .98, .15)))(out(a) * r * math.cos(a), out(a) * r * math.sin(a))) for a in A])
    idx = snow.loft(rings); snow.f = [tuple(reversed(f)) for f in snow.f]; c = snow.add((0, 0, top(0, 0)), (.93, .955, .98, .15))
    for k in range(seg): snow.f.append((c, idx[0][k], idx[0][(k + 1) % seg]))
    prof = [(.93, -.02, (.80, .93, .98)), (1.0, -.12, (.56, .82, .93)), (.965, -.22, (.40, .72, .88)), (1.03, -.34, (.30, .62, .82)), (.90, -.62, (.14, .42, .62)), (.6, -.8, (.08, .30, .48))]
    ice.loft([[((lambda k: polar(a, out(a) * r * k, z + .03 * noise.noise(polar(a, 3, z * 4 + seed))))(1 + .045 * noise.noise(polar(a, 6, z * 9))), (*q, .85)) for a in A] for r, z, q in prof])
    a, b = snow.obj('s', 0, False), ice.obj('i', 0, True); ob = merge(name, [a, b]); occlude(ob, .4, 1, .7, 24); keep(name, ob)
for i in range(3): floe(f'floe{i}', i + 1, 52, [.3, .58, .78, .88, .95, 1.0]); floe(f'floe{i}L', i + 1, 18, [.6, .92, 1.0])

# скальный столб, уходит в облака
def pillar(name, seed, seg, zs):
    p = Part(); A = [2 * math.pi * k / seg for k in range(seg)]; rings = []
    def R(a, z):
        d = polar(a, 1.6, z * .35 + seed * 9); deep = ss(0, 14, -z); strata = .07 * (abs(math.sin(z * 1.9 + noise.noise(d) * 2.5)) ** .5 - .6)
        crack = -.16 * max(0, 1 - abs(noise.noise(polar(a, 2.4, z * .10 + seed)) * 7)) * ss(.05, .7, -z)
        return (1.12 + .55 * deep + .16 * noise.noise(d) + .06 * noise.noise(d * 3.1) + strata * ss(.1, .8, -z) + crack) * (1 - .10 * ss(.25, 0, -z))
    for r in (.35, .68, .90): rings.append([((lambda q: (q.x, q.y, .045 * noise.noise(q * 1.8 + Vector((0, 0, seed)))))(polar(a, R(a, 0) * r)), (.34, .47, .20)) for a in A])
    for z in zs: rings.append([(polar(a, R(a, -z), -z), mix((.34, .44, .20), mix((.50, .44, .38), (.40, .37, .36), .5 + .5 * math.sin(z * 2.3)), ss(.02, .22, z + .10 * noise.noise(polar(a, 3, seed))))) for a in A])
    idx = p.loft(rings); c = p.add((0, 0, .02), (.34, .47, .20))
    for k in range(seg): p.f.append((c, idx[0][k], idx[0][(k + 1) % seg]))
    ob = p.obj(name, 0); occlude(ob, .8, 1.0, .5, 24); keep(name, ob)
Z = [0, .07, .2, .4, .65, .95, 1.3, 1.7, 2.2, 2.8, 3.5, 4.4, 5.5, 7, 9, 12, 16]
for i in range(3): pillar(f'pillar{i}', i + 1, 40, Z); pillar(f'pillar{i}L', i + 1, 14, [0, .2, .7, 1.7, 3.5, 7, 16])

# пень: годовые кольца, кора, корни, мох
def stump(name, seed, seg, nr, cuts):
    p = Part(); A = [2 * math.pi * k / seg for k in range(seg)]; rings = []; wob = lambda a: 1 + .05 * noise.noise(polar(a, 1.4, seed)) + .015 * math.sin(a * 7 + seed)
    for i in range(1, nr + 1):
        r = i / nr; k = .5 + .5 * math.sin(i * math.pi); band = (i % 2); c = mix((.74, .56, .36), (.52, .35, .20), band * .75); c = mix(c, (.40, .27, .16), ss(.80, 1, r) * .5)
        rings.append([(polar(a, .98 * r * wob(a) * (1 + (1 - r) * .02), .018 * noise.noise(polar(a, r * 3, seed)) - .02 * ss(.93, 1, r)), mix(c, (.36, .25, .16), .8 * max(0, 1 - abs(noise.noise(polar(a, .8, seed * 3)) * 16)) * ss(.1, .4, r))) for a in A])
    t = rings; idx = p.loft(t); c = p.add((0, 0, .0), (.50, .34, .20))
    for k in range(seg): p.f.append((c, idx[0][k], idx[0][(k + 1) % seg]))
    side = Part(); rs = []
    for z in cuts:
        rs.append([((lambda ridge, root: (polar(a, (1.0 + .05 * ridge + root) * wob(a), .02 - z), mix(mix((.20, .14, .10), (.42, .32, .24), .5 + .5 * ridge), (.26, .42, .14), ss(.05, .5, noise.noise(polar(a, 1.7, seed * 2)) + .35 - z * .9))))(math.sin(a * 21 + 3 * noise.noise(polar(a, 2, z * 2))) * .6 + noise.noise(polar(a, 9, z * 2.5)), .55 * ss(.35, 1.05, z) * max(0, math.sin(a * 4 + seed)) ** 2)) for a in A])
    side.loft(rs); ob = merge(name, [p.obj('t', 0), side.obj('b', 0)]); occlude(ob, .35, 1.0, .55, 24); keep(name, ob)
for i in range(2): stump(f'stump{i}', i + 1, 84, 15, [0, .05, .14, .28, .45, .65, .9, 1.15]); stump(f'stump{i}L', i + 1, 22, 5, [0, .3, .7, 1.15])

# песчаник: слои
def mesa(name, seed, seg, zs):
    p = Part(); A = [2 * math.pi * k / seg for k in range(seg)]; rnd2 = random.Random(seed); lay = [rnd2.uniform(-.07, .07) for _ in range(40)]
    def R(a, z):
        s = z * 7; i = int(s); f = s - i; l = lay[i] + (lay[i + 1] - lay[i]) * ss(.75, 1, f)
        return 1.12 + .17 * noise.noise(polar(a, 1.4, seed * 7)) + .05 * noise.noise(polar(a, 5, z * 1.5 + seed)) + l * ss(.03, .12, z) + .16 * ss(.2, 1.2, z) - .05 * ss(.08, 0, z)
    col = lambda a, z: mix(mix((.78, .52, .33), (.66, .38, .24), .5 + .5 * math.sin(z * 21 + noise.noise(polar(a, 2, z)) * 2)), (.88, .68, .46), .5 * ss(.10, 0, z))
    rings = [[((lambda q: (q.x, q.y, .035 * noise.noise(q * 2 + Vector((0, 0, seed)))))(polar(a, R(a, 0) * r)), (.86, .66, .45)) for a in A] for r in (.3, .6, .85)]
    rings += [[(polar(a, R(a, z), -z), col(a, z)) for a in A] for z in zs]; idx = p.loft(rings); c = p.add((0, 0, .0), (.86, .66, .45))
    for k in range(seg): p.f.append((c, idx[0][k], idx[0][(k + 1) % seg]))
    ob = p.obj(name, 0); occlude(ob, .4, 1.0, .5, 24); keep(name, ob)
for i in range(3): mesa(f'mesa{i}', i + 1, 52, [0, .04, .09, .14, .19, .25, .30, .36, .43, .50, .58, .68, .8, 1.0]); mesa(f'mesa{i}L', i + 1, 18, [0, .15, .35, .6, 1.0])

# карп
t = Raw(); N = 11
st = [(0, .012, .012), (.05, .045, .05), (.13, .072, .08), (.25, .088, .098), (.40, .085, .09), (.55, .062, .066), (.70, .038, .042), (.80, .020, .030)]; prev = None
for y, hw, hh in st:
    ring = []
    for k in range(10):
        a = 2 * math.pi * k / 10; q = Vector((hw * math.cos(a), .4 - y, hh * math.sin(a))); s = noise.noise(q * 6 + Vector((3, 0, 0))); c = mix((.95, .90, .84), (.95, .36, .10), ss(-.02, .10, s)) if math.sin(a) > -.4 else (.92, .88, .82)
        ring.append(t.vert(q, (math.cos(a), 0, math.sin(a)), c, y, .5))
    if prev:
        for k in range(10): t.f += [(prev[k], prev[(k + 1) % 10], ring[(k + 1) % 10]), (prev[k], ring[(k + 1) % 10], ring[k])]
    prev = ring
def fin(pts, c): i = [t.vert(p, (0, 0, 1), c, max(0, .4 - p[1]), .3) for p in pts]; t.f.append(tuple(i[:3])); (len(i) > 3) and t.f.append((i[0], i[2], i[3]))
O = (.96, .55, .30); fin([(0, -.36, 0), (.03, -.66, .09), (0, -.54, 0)], O); fin([(0, -.36, 0), (-.03, -.66, -.09), (0, -.54, 0)], O)
fin([(0, -.36, 0), (.11, -.62, .0), (0, -.52, 0)], O); fin([(0, -.36, 0), (-.11, -.62, .0), (0, -.52, 0)], O)
for q in (-1, 1): fin([(.06 * q, .22, -.03), (.21 * q, .10, -.05), (.15 * q, .06, -.05), (.07 * q, .13, -.03)], O)
t.save('koi')


# ---------- кроссовок (длина стопы вдоль Y, начало — под щиколоткой) ----------
SH = 1.62
def shoe(side, bone):
    white, grey, sole, accent, dark = (0.93, 0.92, 0.89), (0.80, 0.81, 0.81), (0.97, 0.96, 0.93), (0.93, 0.50, 0.26), (0.16, 0.19, 0.25)
    w = ((bone, 1.0),); st = [(-.088, .020, .070), (-.080, .033, .090), (-.050, .039, .098), (-.008, .040, .097), (.035, .041, .086), (.080, .0445, .069), (.120, .0485, .055), (.155, .0485, .0465), (.185, .042, .041), (.205, .030, .036), (.215, .014, .030)]
    spring = lambda y: 0.013 * max(0, (y - .12) / .095) ** 2 + 0.004 * max(0, (-.05 - y) / .04) ** 2
    bend = lambda y: side * -0.010 * math.sin(math.pi * max(0, min(1, (y + .088) / .303)))
    obs = []; up = Part(); rings = []
    for y, hw, top in st:
        ring = []
        for k in range(13):
            a = math.pi * k / 12; x = hw * math.copysign(abs(math.cos(a)) ** 0.72, math.cos(a)) * (1 - 0.20 * math.sin(a) ** 2); z = .018 + (top - .018) * math.sin(a) ** 0.78
            c = white
            if y > .15: c = grey                                        # носок
            if y < -.045 and z > .045: c = accent                       # задник
            if -.02 < y < .10 and abs(x) < .021 and z > top * .8: c = (0.72, 0.74, 0.76)  # язычок
            if y < .06 and z < .034: c = mix(white, grey, .6)
            ring.append(((x + bend(y), y, z + spring(y)), c, w))
        rings.append(ring)
    up.loft(rings, closed=False); up.f.append(tuple(range(13))); up.f.append(tuple(range(len(up.v) - 13, len(up.v))))
    obs.append(up.obj('up', 1))
    so = Part(); rings = []
    outline = [(-.094, .016), (-.087, .034), (-.055, .043), (-.01, .043), (.04, .0435), (.085, .0475), (.125, .0525), (.158, .0525), (.188, .0455), (.209, .033), (.221, .014)]
    for z, g, c in ((0.0, .965, (0.62, 0.42, 0.28)), (.006, 1.0, (0.66, 0.46, 0.30)), (.0085, 1.0, sole), (.020, 1.015, sole), (.0245, .985, sole)):
        pts = [(x * g + bend(y), y * g + (1 - g) * .06) for y, x in outline] + [(-x * g + bend(y), y * g + (1 - g) * .06) for y, x in reversed(outline)]
        rings.append([((x, y, z + spring(y)), c, w) for x, y in pts])
    so.loft(rings, cap=(True, True)); obs.append(so.obj('sole', 0))
    topz = lambda y: np.interp(y, [s[0] for s in st], [s[2] for s in st])
    la = Part()
    for i in range(6):
        y = .004 + i * .0165; ring = []
        for j in range(7):
            u = j / 6 * 2 - 1; x = u * .025; dy = .006 * u * (1 if i % 2 else -1); z = topz(y + dy) - .0095 * u * u + .0035 + spring(y)
            ring.append([((x + bend(y), y + dy + .0042 * math.cos(b), z + .0032 * math.sin(b)), (0.99, 0.98, 0.95), w) for b in [2 * math.pi * q / 5 for q in range(5)]])
        la.loft(ring, cap=(True, True))
    obs.append(la.obj('laces', 0))
    so2 = Part(); so2.loft([[((r * math.cos(b), y0 + r * 1.12 * math.sin(b), z + (y0 + .030) * -.55 * math.sin(b)), c, w) for b in [2 * math.pi * q / 12 for q in range(12)]] for r, y0, z, c in ((.036, -.030, .084, accent), (.039, -.030, .100, accent), (.036, -.031, .107, dark), (.032, -.034, .114, (0.88, 0.88, 0.86)), (.031, -.044, .130, (0.88, 0.88, 0.86)), (.031, -.062, .150, (0.88, 0.88, 0.86)), (.031, -.088, .176, (0.88, 0.88, 0.86)))])
    obs.append(so2.obj('sock', 0))
    return merge('shoe', obs)


# ---------- ноги: скелет, штанины, прыжок ----------
HIP = lambda s: Vector((s * 0.125, -0.78, 0.86))
ANK = lambda s: Vector((s * 0.17, -0.03, 0.17))
L1 = L2 = 0.53
def knee(h, a):
    d = a - h; m = (h + a) / 2; up = Vector((0, 0, 1)); up -= d.normalized() * up.dot(d.normalized())
    return m + up.normalized() * math.sqrt(max(0.0004, L1 * L1 - d.length_squared / 4))

arm = bpy.data.armatures.new('legs'); rig = bpy.data.objects.new('legs_rig', arm); scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
for i, s in enumerate((-1, 1)):
    h, a = HIP(s), ANK(s); k = knee(h, a)
    for j, (n, p, q) in enumerate((('thigh', h, k), ('shin', k, a), ('foot', a, a + Vector((0, 0.22, -0.02))))):
        b = arm.edit_bones.new(f'{n}{i}'); b.head, b.tail = p, q
        if j: b.parent = arm.edit_bones[f"{('thigh', 'shin')[j - 1]}{i}"]; b.use_connect = j == 1
        b.align_roll(Vector((0, 0, 1)))
bpy.ops.object.mode_set(mode='OBJECT')
BONES = ['thigh0', 'shin0', 'foot0', 'thigh1', 'shin1', 'foot1']

legs = []
for i, s in enumerate((-1, 1)):
    sh = shoe(s, i * 3 + 2)
    # лёгкий разворот носков наружу
    M = Matrix.Translation((ANK(s).x, 0, 0)) @ Matrix.Rotation(-s * 0.10, 4, 'Z') @ Matrix.Scale(SH, 4); sh.data.transform(M); legs.append(sh)
    t = Part(); h, a = HIP(s), ANK(s) + Vector((0, -.10, .115)); k = knee(HIP(s), ANK(s)); rings = []; N = 40
    for j in range(N + 1):
        u = j / N; c = (h * (1 - u) + a * u) + (k - (h + a) / 2) * (4 * u * (1 - u)) * (1 - 0.15 * abs(2 * u - 1))
        d = ((k - h).lerp(a - k, ss(.35, .65, u))).normalized(); X = Vector((1, 0, 0)); X = (X - d * X.dot(d)).normalized(); Z = X.cross(d)
        R = np.interp(u, [0, .3, .5, .8, .93, 1], [.118, .110, .098, .084, .088, .092]); ring = []
        th = 1 - ss(.38, .62, u); wt = ((i * 3, th), (i * 3 + 1, 1 - th))
        for q in range(28):
            b = 2 * math.pi * q / 28
            fold = 0.010 * math.sin(u * 58 + 2.2 * math.sin(b) + s) * (ss(.36, .5, u) * ss(.66, .5, u) + 0.9 * ss(.80, .93, u)) + 0.007 * noise.noise(Vector((math.cos(b) * 2, math.sin(b) * 2, u * 9 + s * 5)))
            r = R + fold; col = (0.24, 0.33, 0.48); fade = 0.35 * max(0, -math.sin(b)) * (1 - abs(u - .45)); col = mix(col, (0.46, 0.57, 0.72), fade)
            if abs(math.cos(b)) > .985: col = mix(col, (0.08, 0.11, 0.18), .55)   # боковой шов
            if u > .955: col = mix(col, (0.42, 0.50, 0.62), .45)                    # подворот
            ring.append((c + X * (r * math.cos(b)) + Z * (r * math.sin(b)), col, wt))
        rings.append(ring)
    t.loft(rings); legs.append(t.obj('trousers', 0))
for o in legs[::2]:
    for d in o.data.color_attributes['Col'].data: c = d.color; d.color = (c[0], c[1], c[2], .35)   # обувь блестит, ткань нет
body = merge('legs', legs); occlude(body, 0.16, 1.0, 0.42)
for g in list(body.vertex_groups): pass
export('legs', body, skin=True)

# цели для ног и ключевые кадры. Кадр 0 = стоим, FRAMES = приземлились. Нога 1 — ведущая.
ARC = 0.75  # высота прыжка, та же, что JUMP_ARC в js/jump.js
arc = lambda f: ARC * 4 * f * (1 - f)
# (доля прыжка, высота подошвы над опорой, вперёд, наклон носка в градусах)
KEYS = {
    1: [(0, 0, 0, 0), (.07, .05, .02, -10), (.22, .62, .14, 2), (.5, 1.06, .38, 16), (.74, .80, .36, 16), (.92, .10, .13, 9), (1, 0, 0, 0)],
    0: [(0, 0, 0, 0), (.10, .04, -.10, -20), (.20, .20, -.34, -48), (.42, .80, -.36, -36), (.68, .74, -.02, -10), (.90, .16, .08, 4), (1, 0, 0, 0)],
}
for i, s in enumerate((-1, 1)):
    tgt = bpy.data.objects.new(f'target{i}', None); scene.collection.objects.link(tgt); tgt.rotation_mode = 'XYZ'
    for f, z, y, pitch in KEYS[i]:
        fr = f * FRAMES; tgt.location = ANK(s) + Vector((0, y, z - arc(f))); tgt.rotation_euler = (math.radians(pitch), 0, 0)
        tgt.keyframe_insert('location', frame=fr); tgt.keyframe_insert('rotation_euler', frame=fr)
    pole = bpy.data.objects.new(f'pole{i}', None); scene.collection.objects.link(pole); pole.location = (s * 0.16, 0.2, 3)
    ik = rig.pose.bones[f'shin{i}'].constraints.new('IK'); ik.target = tgt; ik.chain_count = 2; ik.pole_target = pole; ik.pole_angle = 0; ik.use_stretch = True
    for n in (f'thigh{i}', f'shin{i}'): rig.pose.bones[n].ik_stretch = 0.25
# таз в полёте подаётся вперёд и чуть вверх
for f, y, z in ((0, 0, 0), (.12, .06, -.05), (.4, .14, .03), (.85, .0, -.02), (1, 0, 0)):
    rig.location = (0, y, z); rig.keyframe_insert('location', frame=f * FRAMES)
scene.frame_start, scene.frame_end = 0, FRAMES


def pose(frame):
    scene.frame_set(frame); dg = bpy.context.evaluated_depsgraph_get(); r = rig.evaluated_get(dg); res = []
    for i in range(2):
        for n in ('thigh', 'shin'): b = r.pose.bones[f'{n}{i}']; res.append(r.matrix_world @ b.matrix @ b.bone.matrix_local.inverted())
        # стопа: в лодыжке, наклон берём у цели
        t = bpy.data.objects[f'target{i}'].evaluated_get(dg); a = ANK((-1, 1)[i])
        res.append(t.matrix_world @ Matrix.Translation(-a))
    return res

# подбираем угол полюса так, чтобы в покое колени стояли как в исходной позе
best = None
for i in range(2):
    ik = rig.pose.bones[f'shin{i}'].constraints['IK']; scores = []
    for deg in range(-180, 180, 15):
        ik.pole_angle = math.radians(deg); m = pose(0)[i * 3]; scores.append((sum((m[a][b] - (a == b)) ** 2 for a in range(3) for b in range(3)), deg))
    ik.pole_angle = math.radians(min(scores)[1]); print('колено', i, min(scores))

S = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
rows = []
for f in range(FRAMES + 1):
    for m in pose(f): e = S @ m @ S.inverted(); rows += [e[r][c] for c in range(4) for r in range(3)]
while len(PAY) % 4: PAY.append(0)
OUT['jump'] = {'frames': FRAMES + 1, 'bones': 6, 'at': len(PAY)}; PAY.extend(np.array(rows, '<f4').tobytes())

# та же анимация в .blend — чтобы её было видно и можно было править
m = body.modifiers.new('rig', 'ARMATURE'); m.object = rig
for g, n in zip(range(6), BONES):
    if str(g) in body.vertex_groups: body.vertex_groups[str(g)].name = n
for i in range(2):
    c = rig.pose.bones[f'foot{i}'].constraints.new('COPY_ROTATION'); c.target = bpy.data.objects[f'target{i}']; c.mix_mode = 'ADD'; c.target_space = 'LOCAL'; c.owner_space = 'LOCAL'
for k, n in enumerate(SHOW): bpy.data.objects[n].location = (4 + (k % 10) * 4, (k // 10) * 5, 0)

os.makedirs(os.path.join(ROOT, 'models'), exist_ok=True)
head = json.dumps(OUT, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4)
path = os.path.join(ROOT, 'models', 'jump.bin')
with open(path, 'wb') as fh: fh.write(struct.pack('<I', len(head)) + head + PAY)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'tools', 'blender', 'jump_models.blend'), compress=True)
print('ГОТОВО', os.path.getsize(path), 'байт')
