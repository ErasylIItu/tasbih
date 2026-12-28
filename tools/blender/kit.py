"""Общие помощники для моделей: сетка, листья, тени в углах, запись в файл для приложения."""
import json, math, os, random, struct
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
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

def pack(name):
    """всё, что записано через write, — в models/<name>.bin"""
    os.makedirs(os.path.join(ROOT, 'models'), exist_ok=True)
    head = json.dumps(OUT, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4); path = os.path.join(ROOT, 'models', name + '.bin')
    with open(path, 'wb') as fh: fh.write(struct.pack('<I', len(head)) + head + PAY)
    print('ГОТОВО', os.path.getsize(path), 'байт')
