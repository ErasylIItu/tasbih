"""Модели для «Финикового сада» (js/garden.js): шесть разных финиковых пальм, цветы, бассейн-звезда.

Запуск из папки проекта:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python tools/blender/garden_models.py

У каждой пальмы записаны две формы: росток и взрослое дерево. Приложение плавно переводит одну в другую.
Блеск вершины (альфа) говорит, что это: до 0.2 лист, 0.3 ствол, 0.6 цветок или ножка, 0.8 финик.
Финики и цветы собраны в точку крепления и вырастают отдельно, когда дерево уже взрослое.
"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

LEAF, BARK, BLOOM, DATE = .1, .3, .6, .8
Z = Vector((0, 0, 1)); rad = math.radians

class Grow(Raw):
    """сетка, где у каждой вершины есть место «до роста»: o"""
    def __init__(self): super().__init__(); self.o = []; self.at = None
    def vert(self, p, n, c, x=0.0, g=0.0): self.o.append(tuple(self.at if self.at is not None else p)); return super().vert(p, n, c, x, g)

def quad(t, base, d, n, L, W, c, x, soft, tip, g=LEAF, droop=.16):
    """узкий листик, кончик свисает"""
    d, n = d.normalized(), n.normalized(); s = d.cross(n).normalized(); m = base + d * L * .42
    i = [t.vert(base, soft, c, x, g), t.vert(m + s * W, soft, c, x, g), t.vert(m - s * W, soft, c, x, g), t.vert(base + d * L - Z * L * droop, soft, tip, x, g)]
    t.f += [(i[0], i[1], i[2]), (i[1], i[3], i[2])]

def frond(t, base, a, e, bend, L, q, leaf, c0, c1, r, y):
    """перистый лист: стержень гнётся под своим весом, по бокам листочки"""
    N, pts, p = 12, [base], base.copy(); sway = r.uniform(-.25, .25)
    for j in range(N):
        u = (j + .5) / N; an = e - bend * u ** 1.35; b = a + sway * u * u; p = p + (polar(b, math.cos(an)) + Z * math.sin(an)) * (L / N); pts.append(p.copy())
    def at(u): k = min(N - 1e-6, max(0, u * N)); i = int(k); return pts[i].lerp(pts[i + 1], k - i)
    s = polar(a, 1).cross(Z); old = r.random()
    if q['leafs']:
        t.tube([at(u) for u in q['rib']], [.030 * (1 - u) + .004 for u in q['rib']], 3, lambda u: mix((.52, .50, .22), c1, u), (.05, .8), LEAF)
        for i in range(q['leafs']):
            u = .12 + .87 * i / (q['leafs'] - 1); p = at(u); f = (at(u + .04) - at(u - .04)).normalized(); up = s.cross(f).normalized(); up = up if up.z > 0 or abs(e) > 1.2 else -up
            w = leaf * math.sin(math.pi * (.13 + .80 * u)) ** .62 * r.uniform(.92, 1.08); k = r.random() * .22
            for sg in (-1, 1):
                d = s * sg + f * (.50 + .55 * u) + up * r.uniform(.28, .48); c = mix(c0, c1, min(1, u * .75 + k)); soft = (up + s * sg * .30 + Z * .25).normalized()
                quad(t, p, d, up - s * sg * .35, w, q['w'] * (.45 if y else 1), c, .12 + .75 * u * u, soft, mix(c, (.80, .80, .42), .30 + .3 * old * u))
    else:
        # издали: по пять широких зубцов с каждой стороны — край остаётся перистым
        for i in range(5):
            u = .10 + .17 * i; p, p2 = at(u), at(min(1, u + .11)); f = (p2 - p).normalized(); c = mix(c0, c1, min(1, u * .8 + .15)); x = .12 + .75 * u * u; n = (Z + polar(a, .3)).normalized(); w = leaf * math.sin(math.pi * (.16 + .72 * u)) ** .6
            for sg in (-1, 1): h = [t.vert(p, n, mix(c, (0, 0, 0), .18), x, LEAF), t.vert(p2, n, c, x, LEAF), t.vert(p + (s * sg + f * (.75 + .5 * u)) * w - Z * w * .28, n, mix(c, (.80, .80, .42), .2), x, LEAF)]; t.f.append(tuple(h))
        h = [t.vert(at(.80), (0, 0, 1), c1, .6, LEAF), t.vert(at(.86) + s * .05, (0, 0, 1), c1, .6, LEAF), t.vert(at(1), (0, 0, 1), c1, .8, LEAF)]; t.f.append(tuple(h))

def date(t, p, ax, R, H, c, seg):
    ax = ax.normalized(); X = ax.orthogonal().normalized(); Y = ax.cross(X); a = t.vert(p - ax * H, -ax, mix(c, (.95, .75, .35), .45), .12, DATE); b = t.vert(p + ax * H, ax, mix(c, (0, 0, 0), .15), .12, DATE)
    up, lo = [[t.vert(p + ax * H * h + (X * math.cos(k) + Y * math.sin(k)) * R * w, X * math.cos(k) + Y * math.sin(k) + ax * h * .8, c, .12, DATE) for k in [2 * math.pi * i / seg for i in range(seg)]] for h, w in ((-.48, .92), (.40, 1.0))]
    for i in range(seg): j = (i + 1) % seg; t.f += [(a, up[j], up[i]), (up[i], up[j], lo[j]), (up[i], lo[j], lo[i]), (b, lo[i], lo[j])]

def bunch(t, top, a, col, q, r, size=1.0):
    """гроздь: ножка дугой, от неё нити с финиками"""
    t.at = top; out = polar(a, 1); pt = lambda u: top + out * (.62 * size * u) + Z * (.30 * u - .62 * u * u) * size; E = pt(1)
    t.tube([pt(u) for u in (0, .35, .7, 1)], [.024, .020, .017, .012], 4 if q['dates'] else 3, (.86, .56, .16), (.0, .1), BLOOM)
    if q['dates']:
        for k in range(q['dates']):
            b = k * 2.4; sp = .17 * math.sqrt((k + .5) / q['dates']) * size; bot = E + polar(b, sp * 1.15) - Z * r.uniform(.50, .74) * size
            for i in range(4):
                u = .30 + .70 * i / 3; p = E.lerp(bot, u) + polar(b, sp * .55 * math.sin(math.pi * u)) + polar(r.random() * 6.28, .022); v = r.uniform(.78, 1.15)
                date(t, p, Vector((r.gauss(0, .25), r.gauss(0, .25), -1)), .040 * size, .062 * size, tuple(min(1, x * v) for x in col), 4)
    else:
        seg = q['blob']; prev = None
        # бугры и тёмные впадины через одну: издали читается как гроздь
        rows = ((.10, .04), (.28, .13), (.42, .15), (.56, .20), (.70, .15), (.84, .17), (1, .04)) if seg > 4 else ((.08, .05), (.45, .15), (1, .05))
        for j, (u, w) in enumerate(rows):
            q_ = lambda k: 1.16 if (j + k) % 2 else .74
            ring = [t.vert(E + polar(2 * math.pi * k / seg, w * size * q_(k) * r.uniform(.9, 1.1)) - Z * (u + .03 * r.uniform(-1, 1)) * .74 * size, polar(2 * math.pi * k / seg, 1) + Z * (.4 - u), tuple(x * (1.1 if q_(k) > 1 else .38) for x in col), .1, DATE) for k in range(seg)]
            if prev:
                for k in range(seg): j = (k + 1) % seg; t.f += [(prev[k], ring[k], ring[j]), (prev[k], ring[j], prev[j])]
            prev = ring
    t.at = None

def trunk(t, pt, R, q, y, c0, c1, r):
    n = q['rings']; t.tube([pt(-.06)] + [pt(i / n) for i in range(n + 1)], [R(0) * 1.55] + [R(i / n) * (1.45 if i == 0 else 1.06 if i % 2 else .96) for i in range(n + 1)], q['seg'], lambda u: mix(mix(c0, (0, 0, 0), .25), c0, u), (0, .02), BARK)
    for j in range(q['boots']):
        """следы старых листьев — ромбы по спирали"""
        u = (j + .3) / q['boots'] * .99; a = j * 2.39996; p = pt(u); w = R(u); h = w * 1.25 * (.35 if y else 1); d = polar(a, 1); s = d.cross(Z); c = mix(c0, c1, r.random() * .8 + .2 * u); b = p + d * w * .98
        i = [t.vert(b - Z * h * .7, d - Z * .3, mix(c, (0, 0, 0), .45), .01, BARK), t.vert(b + s * w * .55 + d * w * .10, d + s * .5, c, .01, BARK), t.vert(b - s * w * .55 + d * w * .10, d - s * .5, c, .01, BARK), t.vert(b + Z * h * .75 + d * w * .42, d + Z * .6, mix(c, (.95, .85, .65), .35), .01, BARK)]
        t.f += [(i[0], i[1], i[2]), (i[1], i[3], i[2])]

def garland(t, pt, R, q, r):
    """цветы, которые обвивают ствол"""
    for k in range(q['vine']):
        u = .04 + .74 * k / q['vine']; a = k * (17.0 / q['vine']) + r.uniform(-.25, .25); p = pt(u) + polar(a, R(u) * 1.18); d = polar(a, 1); t.at = p
        for i in range(2): e = polar(a + r.uniform(-1.4, 1.4), 1) + Z * r.uniform(-.7, .5); quad(t, p, e, d, .15 * q['big'], .040 * q['big'], (.20, .40, .14), .05, d, (.36, .56, .22), BLOOM, .1)
        c = r.choice([(.95, .30, .52), (.98, .46, .62), (.90, .20, .44), (1, .70, .78)]); o = p + d * .06
        for i in range(5): b = 1.2566 * i + a; X = d.cross(Z).normalized(); e = X * math.cos(b) + Z * math.sin(b) + d * .35; quad(t, o, e, d, .098 * q['big'], .036 * q['big'], mix(c, (1, .95, .9), .25), .05, (d + e * .3).normalized(), c, BLOOM, 0)
    t.at = None

Q = {'': dict(k=1.0, leafs=19, w=.021, rib=(0, .3, .6, 1), rings=14, seg=9, boots=74, dates=9, blob=0, vine=44, big=1), 'M': dict(k=.72, leafs=13, w=.044, rib=(0, .5, 1), rings=6, seg=6, boots=0, dates=0, blob=6, vine=18, big=1.6), 'L': dict(k=.62, leafs=0, w=0, rib=(), rings=3, seg=4, boots=0, dates=0, blob=4, vine=7, big=2.6)}
G0, G1, WOOD0, WOOD1 = (.13, .28, .10), (.44, .60, .22), (.33, .24, .16), (.60, .47, .33)
KINDS = {
    # стволы: (высота, наклон, изгиб, сторона, толщина снизу и сверху, листьев, длина листа, гроздей)
    'date': dict(st=[(4.6, .30, .10, .4, .17, .12, 28, 2.10, 5)], el=(80, -26), bend=78, leaf=.50, c=(G0, G1), fruit=(.80, .36, .07)),
    'medjool': dict(st=[(3.1, .08, .04, 1.0, .31, .27, 36, 2.05, 6)], el=(84, -34), bend=62, leaf=.46, c=((.09, .24, .11), (.32, .52, .22)), fruit=(.46, .11, .06)),
    'clump': dict(st=[(4.5, .85, .30, .2, .12, .09, 16, 1.60, 3), (3.4, 1.05, .35, 2.4, .12, .09, 15, 1.50, 2), (2.3, .95, .30, 4.4, .12, .09, 14, 1.40, 2)], el=(78, -22), bend=80, leaf=.40, c=((.17, .33, .10), (.54, .68, .24)), fruit=(.96, .66, .10)),
    'silver': dict(st=[(2.1, .12, .05, 2.0, .23, .20, 32, 2.15, 5)], el=(82, -18), bend=66, leaf=.48, c=((.25, .39, .33), (.62, .74, .62)), fruit=(.95, .44, .08)),
    'swan': dict(st=[(4.1, 1.55, .85, .0, .16, .11, 25, 1.95, 5)], el=(80, -28), bend=84, leaf=.52, c=((.18, .36, .09), (.60, .72, .20)), fruit=(.80, .17, .10)),
    'rose': dict(st=[(3.9, .22, .12, 3.0, .19, .14, 30, 2.05, 5)], el=(82, -26), bend=74, leaf=.50, c=(G0, (.42, .62, .24)), fruit=(.98, .72, .16), vine=1),
}
def palm(kind, suf, y):
    K, q, t, r = KINDS[kind], Q[suf], Grow(), random.Random(len(kind) * 7 + 3)
    for si, (H, lean, arc, side, r0, r1, n, L, nb) in enumerate(K['st']):
        d = polar(side, 1); s = polar(side + 1.57, 1); h = H * (.10 if y else 1); w = .55 if y else 1; foot = polar(side, .16 if len(K['st']) > 1 else 0)
        pt = lambda u: foot + Z * (h * u) + (d * (lean * u - arc * math.sin(math.pi * max(0, u)) * .55) + s * .06 * math.sin(u * 4)) * (.12 if y else 1); R = lambda u: (r0 + (r1 - r0) * min(1, u * 1.3)) * w * (1 + .12 * ss(.86, 1, u))
        trunk(t, pt, R, q, y, WOOD0, WOOD1, r); top = pt(1); m = max(7, round(n * q['k']))
        for k in range(m):
            v = (k + .5) / m; e = K['el'][0] + (K['el'][1] - K['el'][0]) * v ** .85; e = 58 + e * .30 if y else e; ln = L * (.80 + .20 * math.sin(math.pi * min(1, v * 1.2))) * r.uniform(.93, 1.07); c0, c1 = K['c']; g = .16 * (1 - v)
            frond(t, top + polar(k * 2.39996, r1 * w * .5) - Z * .10 * v * w, k * 2.39996 + r.uniform(-.1, .1), rad(e), rad(K['bend'] * (.45 if y else .62 + .38 * (1 - abs(v - .4)))), ln * (.34 if y else 1), q, K['leaf'] * (.36 if y else 1), mix(c0, (.05, .10, .04), .25 * v), mix(c1, (.78, .86, .40), g), r, y)
        for k in range(nb if suf != 'L' else min(nb, 3)): bunch(t, top - Z * .06, k * 6.283 / (nb if suf != 'L' else min(nb, 3)) + .5 + side, K['fruit'], q, r, 1.0 if len(K['st']) == 1 else .75)
        if K.get('vine'): garland(t, pt, R, q, r)
    return t
for kind in KINDS:
    for suf in Q:
        A, B = palm(kind, suf, 0), palm(kind, suf, 1); assert len(A.v) == len(B.v)
        # цветы и финики ждут на взрослом дереве, остальное начинает с ростка
        A.save(kind + suf, np.array([A.o[i] if A.c[i][3] > .5 else B.v[i] for i in range(len(A.v))], 'f8'))

# ---------- цветы ----------
def bloom(name, seed, cols, H, n, petals, size, far=False):
    t, r = Raw(), random.Random(seed)
    for k in range(6 if far else 16): t.blade(polar(r.uniform(0, 6.28), .22 * r.random()), polar(r.uniform(0, 6.28), 1), H * r.uniform(.45, .85), .040 if far else .020, r.uniform(.3, .9), (.13, .28, .10), (.38, .58, .22), 1 if far else 2, .6)
    for k in range(n):
        b = polar(k * 2.4, .30 * math.sqrt((k + .5) / n)); h = H * r.uniform(.75, 1.1); p = b * 1.25 + Z * h; c = r.choice(cols); ax = (Z + b * 1.2 + polar(r.random() * 6.28, .25)).normalized(); X = ax.orthogonal().normalized(); Y = ax.cross(X)
        if not far: t.tube([b, b * 1.15 + Z * h * .5, p], [.007, .006, .005], 3, (.26, .46, .16), (0, .6), LEAF)
        for ring in range(1 if far else 2):
            for i in range(petals if not far else 4):
                a = 2 * math.pi * (i + ring * .5) / (petals if not far else 4) + k; e = X * math.cos(a) + Y * math.sin(a) + ax * (.25 + .7 * ring); S = size * (1 - .3 * ring); quad(t, p, e, ax, S, S * (.5 if far else .36), mix(c, (1, .9, .7), .35), .6, (ax + e * .35).normalized(), c, BLOOM, 0)
        if not far: j = [t.vert(p + ax * .03, ax, (1, .80, .22), .6, BLOOM)] + [t.vert(p + ax * .018 + (X * math.cos(a) + Y * math.sin(a)) * size * .22, X * math.cos(a) + Y * math.sin(a) + ax, (.96, .62, .12), .6, BLOOM) for a in (0, 1.57, 3.14, 4.71)]; t.f += [(j[0], j[1 + i], j[1 + (i + 1) % 4]) for i in range(4)]
    t.save(name)
for i, (cols, H, n, p, s) in enumerate([([(.96, .30, .50), (.98, .50, .64)], .42, 9, 6, .085), ([(1, .96, .90), (1, .82, .30)], .34, 12, 7, .065), ([(.52, .32, .86), (.72, .48, .95)], .52, 10, 5, .070)]): bloom(f'bloom{i}', 40 + i, cols, H, n, p, s); bloom(f'bloom{i}L', 40 + i, cols, H, max(4, n // 2), p, s * 1.35, True)

# ---------- бассейн: восьмиконечная звезда из камня и чаша фонтана ----------
def star(R): return [polar(math.pi * i / 8, R if i % 2 == 0 else R * .7654) for i in range(16)]
def ringof(R, z, c, sub=3):
    P = star(R); out = []
    for i in range(16):
        for k in range(sub): out.append((P[i].lerp(P[(i + 1) % 16], k / sub) + Z * z, c, ((0, 1.0),)))
    return out
W0, W1, W2 = (.78, .70, .58), (.90, .84, .73), (.46, .62, .60)
p = Part(); p.loft([ringof(R, z, c) for R, z, c in [(4.02, -.30, W0), (4.02, .10, W0), (3.96, .13, W1), (3.88, .13, W1), (3.86, .34, W0), (3.94, .37, W1), (3.94, .46, W1), (3.90, .49, W1), (3.76, .49, W2), (3.66, .49, W2), (3.50, .49, W1), (3.46, .46, W1), (3.46, .34, W0), (3.46, -.9, W2)]])
prof = [(.0, -.9), (.34, -.9), (.30, -.1), (.16, .04), (.13, .40), (.22, .52), (.80, .66), (.92, .76), (.92, .80), (.84, .80), (.30, .70), (.10, .74), (.07, .98), (.0, 1.0)]
b = Part(); b.loft([[(polar(2 * math.pi * k / 28, max(R, .001), z), W1 if z > .5 else W0, ((0, 1.0),)) for k in range(28)] for R, z in prof]); p.join(b)
ob = p.obj('basin'); ob.data.polygons.foreach_set('use_smooth', [False] * len(ob.data.polygons)); m = ob.modifiers.new('e', 'EDGE_SPLIT'); m.split_angle = rad(32); bake(ob)
for f in ob.data.polygons: f.use_smooth = True
occlude(ob, 1.0, 1.0, .5); keep('basin', ob)
pack('garden')

for k, n in enumerate(SHOW): bpy.data.objects[n].location = ((k % 6) * 6, (k // 6) * 7, 0)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'tools', 'blender', 'garden_models.blend'), compress=True)
