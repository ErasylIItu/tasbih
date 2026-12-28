/* «Финиковый сад»: один зикр — один шаг по дорожке и одна новая пальма впереди. Пока дойдём до неё, она вырастет. Сад не обнуляется: завтра он растёт дальше.
   Движок, вода и часть моделей общие с прыжками (js/jump.js); пальмы, цветы и бассейн — tools/blender/garden_models.py → models/garden.bin.
   Дорожка — спираль от бассейна наружу, идём внутри сада: взрослые пальмы вплотную по бокам, на горизонте лес вместо пустыни.
   Дальние деревья рисуются снимками моделей (по 2 треугольника), снимки делает сам телефон при открытии. */

const GARDEN = {
  cap: 343, plane: -0.15, start: 11.5, pitch: 13.5, gap: 3.6, lead: 17.5, /* витки через 13,5 м, пальмы в ряду через 3,6 м, новая — в 17,5 м от нас */ kinds: ['date', 'medjool', 'clump', 'silver', 'swan', 'rose'],
  /* что и когда появляется: фонтан, кувшинки */
  fountain: 33, lotus: 45,
  grass: [0.20, 0.36, 0.12], grass2: [0.34, 0.47, 0.16], soil: [0.86, 0.66, 0.45], bed: [0.36, 0.62, 0.62], rock: [0.70, 0.52, 0.38], cover: [0.42, 0.50, 0.18, 0.12],
  /* время суток: каждые 100 пальм — следующее. Рассвет → день → закат → лунная ночь → день… */
  moods: [
    { top: [0.32, 0.46, 0.72], mid: [0.76, 0.70, 0.74], low: [1.0, 0.76, 0.58], amb: [0.64, 0.62, 0.72], gnd: [0.58, 0.47, 0.38], sun: [2.7, 1.75, 1.05], water: [0.04, 0.32, 0.36], ridge: [0.58, 0.46, 0.48], cloud: 0.35, star: 0, disc: 1, dir: [0.62, 0.36, -0.60], dens: 0.0105, dot: [0.45, 0.34, 0.20] },
    { top: [0.10, 0.38, 0.78], mid: [0.44, 0.71, 0.92], low: [0.98, 0.87, 0.70], amb: [0.64, 0.74, 0.88], gnd: [0.50, 0.50, 0.34], sun: [3.0, 2.45, 1.65], water: [0.03, 0.40, 0.44], ridge: [0.56, 0.54, 0.54], cloud: 0.5, star: 0, disc: 1, dir: [0.55, 0.62, -0.50], dens: 0.0075, dot: [0.42, 0.38, 0.22] },
    { top: [0.20, 0.27, 0.58], mid: [0.74, 0.50, 0.58], low: [1.0, 0.60, 0.34], amb: [0.72, 0.62, 0.74], gnd: [0.58, 0.48, 0.38], sun: [3.1, 1.60, 0.72], water: [0.05, 0.28, 0.38], ridge: [0.46, 0.32, 0.42], cloud: 0.65, star: 0, disc: 1, dir: [0.70, 0.27, -0.55], dens: 0.0085, dot: [0.60, 0.38, 0.14] },
    { top: [0.03, 0.07, 0.20], mid: [0.08, 0.17, 0.35], low: [0.20, 0.31, 0.47], amb: [0.42, 0.52, 0.74], gnd: [0.24, 0.30, 0.38], sun: [0.62, 0.76, 1.05], water: [0.02, 0.16, 0.26], ridge: [0.09, 0.15, 0.25], cloud: 0.2, star: 1.5, disc: 0.35, dir: [0.45, 0.60, -0.62], dens: 0.0085, dot: [1.0, 0.82, 0.28] }
  ]
};
Object.assign(JUMP_MODELS, {
  bloom0: { lod: ['bloom0', 'bloom0L'], d: [13], far: 46, mat: 9, w: 1 }, bloom1: { lod: ['bloom1', 'bloom1L'], d: [13], far: 46, mat: 9, w: 1 }, bloom2: { lod: ['bloom2', 'bloom2L'], d: [13], far: 46, mat: 9, w: 1 },
  basin: { lod: ['basin'], d: [], far: 200, mat: 10, w: 5 }
});
for (const k of GARDEN.kinds) JUMP_MODELS[k] = { lod: [k, k + 'M', k + 'L'], d: [10.5, 60], far: 160, mat: 9, w: 5 };
Object.assign(JUMP_MODELS, { turf: { lod: ['grass', 'grassL'], d: [9], far: 30, mat: 3, w: 1 }, bush: { lod: ['oakM', 'oakL'], d: [15], far: 60, mat: 3, w: 2 }, tree: { lod: ['oak', 'oakL'], d: [16], far: 200, mat: 3, w: 4 }, hill0: { lod: ['oakL'], d: [], far: 200, mat: 3, w: 8 }, hill1: { lod: ['elmL'], d: [], far: 200, mat: 3, w: 8 } });
for (let i = 0; i < 3; i++) { JUMP_MODELS['bloom' + i].d = [8]; JUMP_MODELS['bloom' + i].far = 28; }
/* что снимаем для дали: имя → подробная модель */
GARDEN.shots = { ...Object.fromEntries(GARDEN.kinds.map((k) => [k, k])), bush: 'oakM', tree: 'oak', hill0: 'oak', hill1: 'elm' };

class Garden {
  constructor(engine) { this.e = engine; this.pos = this.vel = this.goal = 0; this.t = 0; this.fly = this.end = 0; this.spin = 0; this.idle = 0; this.odd = false; this.plan = null; this.gen = -1; this.loading = null; this.bad = false; this.waves = []; this.jets = Array.from({ length: 280 }, (_, i) => ({ k: i, u: Math.random(), hit: 0 })); }
  hash(i, s = 0) { const x = Math.sin(i * 127.1 + s * 311.7 + 4.13) * 43758.5453; return x - Math.floor(x); }
  load() {
    return this.loading || (this.loading = Promise.all([this.e.load(), this.e.fetchModels('garden.bin')]).then(([, out]) => { if (!this.e.models) throw new Error('jump.bin'); this.e.extra = out; Object.assign(this.e.models, out); })
      .catch(() => { this.loading = null; this.bad = true; if (this.onFail) this.onFail(); }));
  }
  get ready() { return !!(this.e.gl && this.e.models && this.e.models.basin && this.plan); }
  open() {
    if (this.bad) { this.bad = false; return false; }
    if (!this.e.init()) return false; if (!this.plan) this.layout(); this.load(); return true;
  }
  resize() { this.e.resize(); this.idle = 0; }

  /* ---------- дорожка ---------- */
  /* точка дорожки через m метров от начала: x, z, угол, радиус */
  at(m) {
    if (!this.arc) { const A = (this.arc = [0]), G = GARDEN; let a = 0; for (let i = 1; i <= 620; i++) { for (let k = 0; k < 4; k++) a += 0.25 / Math.hypot(G.start + (G.pitch * a) / 6.283185, G.pitch / 6.283185); A.push(a); } }
    const A = this.arc, t = Math.max(0, Math.min(A.length - 1.001, m)), i = Math.floor(t), a = A[i] + (A[i + 1] - A[i]) * (t - i) + Math.min(0, m) / GARDEN.start, r = GARDEN.start + (GARDEN.pitch * Math.max(a, 0)) / 6.283185; return [Math.sin(a) * r, Math.cos(a) * r, a, r];
  }
  /* сколько метров до середины дорожки поперёк; Infinity — внутри, где дорожки нет */
  across(x, z) { const G = GARDEN, r = Math.hypot(x, z); let a = Math.atan2(x, z); if (a < 0) a += 6.283185; const q = (r - G.start) / G.pitch - a / 6.283185, n = Math.round(q); if (z > 0 && z < G.start + 1 && Math.abs(x) < 3) return Math.abs(x); return n < 0 ? Infinity : Math.abs(q - n) * G.pitch; }
  /* круг и место в нём: после 343 пальм идём по дорожке обратно к бассейну, потом снова от него */
  walk(p) { const C = GARDEN.cap, n = Math.floor(p / C), k = p - n * C; return { n, s: n % 2 ? C - k : k }; }
  /* где стоим к зикру p (метры по дорожке) и куда смотрим: 1 — от бассейна, −1 — к бассейну. Разворот занимает 20 зикров */
  way(p) { const M = this.metres, w = this.walk(p), s = Math.max(0, Math.min(M.length - 1.001, w.s)), i = Math.floor(s), t = w.n ? PassMath.ss(0, 20, p - w.n * GARDEN.cap) : 1, to = (w.n % 2 ? -1 : 1) * (2 * t - 1); return { m: M[i] + (M[i + 1] - M[i]) * (s - i) - to * GARDEN.lead, to }; }
  /* номер зикра, на котором пальма i растёт в круге n (0 — посадили), и какая пальма откликается на зикр i */
  when(i, n) { const C = GARDEN.cap; return n * C + (n % 2 ? C - 1 - i : i); }
  slot(i) { const C = GARDEN.cap, n = Math.floor(i / C), k = i - n * C; return n % 2 ? C - 1 - k : k; }
  reach(p) { const M = this.metres, s = Math.min(p, GARDEN.cap), i = Math.min(M.length - 2, Math.floor(s)); return this.at(M[i] + (M[i + 1] - M[i]) * (s - i))[3]; }
  /* докуда дошла трава: сначала у дорожки, потом зеленеют и холмы */
  green(p) { const { ss } = PassMath; return 5 + (this.reach(p) + 2) * ss(-1, 5, p) + 14 * ss(2, 20, p) + 110 * ss(3, 60, p); }

  /* ---------- посадки ---------- */
  layout() {
    const H = (i, s) => this.hash(i, s), G = GARDEN, P = []; let last = '';
    this.metres = [];
    /* три ряда: слева и справа от дорожки и посередине между витками; у бассейна среднего ряда нет */
    for (let u = G.lead + 0.5, i = 0; i <= G.cap; u += G.gap) {
      const rows = this.at(u)[3] - 6.75 < 8 ? [-1, 1] : [-1, 1, -2]; rows.forEach((row, j) => {
        if (i > G.cap) return; const m = u + (j * G.gap) / rows.length; this.metres.push(m); if (i === G.cap) { i++; return; }
        const [x0, z0, a] = this.at(m + (H(i, 1) - 0.5) * 0.6); let k = G.kinds[Math.floor(H(i, 3) * 5)]; if (k === last) k = G.kinds[(G.kinds.indexOf(k) + 1) % 5]; if (i % 7 === 3) k = 'rose'; if (i < 20 && row < 0 && (k === 'silver' || k === 'medjool')) k = 'date'; last = k;
        const off = row === -2 ? -5.9 + (H(i, 2) - 0.5) * 0.5 : row * ((k === 'silver' ? 3.8 : 3.3) + H(i, 2) * 0.35), v = 0.80 + H(i, 5) * 0.30; P.push({ x: x0 + Math.sin(a) * off, z: z0 + Math.cos(a) * off, kind: k, rot: H(i, 4) * 6.28, size: 1.34 + H(i, 6) * 0.30, c: [v * (0.86 + H(i, 7) * 0.22), v * 0.97, v * (0.86 + H(i, 8) * 0.25)] }); i++;
      });
    }
    /* номер зикра, к которому пальмы дойдут до отметки m метров */
    const M = this.metres, tapAt = (m) => { let lo = 0, hi = M.length - 1; while (lo < hi) { const c = (lo + hi) >> 1; if (M[c] < m) lo = c + 1; else hi = c; } return lo; }, END = M[G.cap] + 6;
    /* остальному — номер шага, после которого оно появится */
    const small = [], tint = (s) => { const v = 0.75 + H(s, 16) * 0.4; return [v * (0.95 + H(s, 17) * 0.25), v, v * 0.95]; }, born = (x, z) => { const r = Math.hypot(x, z); let a = Math.atan2(x, z); if (a < 0) a += 6.283185; const n = Math.max(0, Math.round((r - G.start) / G.pitch - a / 6.283185)), full = a + n * 6.283185; let lo = 0, hi = this.arc.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (this.arc[m] < full) lo = m + 1; else hi = m; } return tapAt(lo - 1); };
    const RM = this.at(END)[3] + 5;
    for (let i = 0; i < 19000; i++) { const s = i, r = Math.sqrt(20 + H(s, 11) * (RM * RM - 20)), a = H(s, 12) * 6.2832, x = Math.sin(a) * r, z = Math.cos(a) * r; if (this.star(x, z) < 1.7 || this.across(x, z) < 1.2) continue; small.push({ m: H(s, 19) < 0.03 ? 'fern' : 'turf', x, z, rot: H(s, 13) * 6.28, sx: 0.8 + H(s, 14) * 0.7, sy: 0.45 + H(s, 15) * 0.65, b: Math.max(0.3, born(x, z) - 9) + H(s, 18) * 5, c: tint(s) }); }
    /* цветы по обеим сторонам дорожки: цвет меняется по пути */
    for (let i = 0; i < 5200; i++) { const s = 90000 + i, u = (i / 5200) * (END + 6), [x0, z0, a] = this.at(u), off = (i & 1 ? 1 : -1) * (1.30 + H(s, 25) ** 1.6 * 1.5), x = x0 + Math.sin(a) * off, z = z0 + Math.cos(a) * off; if (this.star(x, z) < 1.7) continue; small.push({ m: 'bloom' + (Math.floor(u / 6 + (i & 1)) % 3), x, z, rot: H(s, 27) * 6.28, sx: 1.05 + H(s, 28) * 0.6, sy: 0.9 + H(s, 29) * 0.6, b: Math.max(0.5, tapAt(u - 5)) + H(s, 24) * 3, c: tint(s) }); }
    /* цветущие кусты между витками */
    const flush = [[1, 1, 1], [2.6, 0.95, 1.9], [1, 1, 1], [2.7, 2.1, 2.5], [2.5, 1.0, 0.75]];
    for (let i = 0; i < 300; i++) { const s = 60000 + i, u = 1 + (i / 300) * (END + 4), [x0, z0, a] = this.at(u), off = (H(s, 8) < 0.5 ? 1 : -1) * (3.9 + H(s, 1) * 1.5), k = 0.36 + H(s, 2) * 0.34; if (Math.hypot(x0 + Math.sin(a) * off, z0 + Math.cos(a) * off) < 7) continue; small.push({ m: 'bush', x: x0 + Math.sin(a) * off, z: z0 + Math.cos(a) * off, y: -1.45 * k, rot: H(s, 3) * 6.28, sx: k * 1.15, sy: k, b: Math.max(1, tapAt(u - 5)) + H(s, 4) * 3, c: flush[Math.floor(H(s, 5) * 5)], big: 1 }); }
    /* раскидистые деревья между витками: не дают саду казаться пустым впереди */
    for (let i = 0; i < 44; i++) { const s = 65000 + i, u = 30 + (i / 44) * (END - 24), [x0, z0, a] = this.at(u), off = 5.6 + H(s, 1) * 0.5, k = 0.95 + H(s, 2) * 0.5, v = 0.75 + H(s, 6) * 0.35; small.push({ m: 'tree', x: x0 + Math.sin(a) * off, z: z0 + Math.cos(a) * off, y: -0.05, rot: H(s, 3) * 6.28, sx: k, sy: k, b: 2 + H(s, 4) * 22, c: [v, v, v * 0.92], big: 1 }); }
    /* лес на холмах вокруг: с ним пустыня уходит с горизонта */
    for (let i = 0; i < 760; i++) { const s = 70000 + i, r = RM + 6 + H(s, 1) ** 1.25 * 78, a = H(s, 2) * 6.2832, x = Math.sin(a) * r, z = Math.cos(a) * r, k = 1.7 + H(s, 3) * 1.7, v = 0.65 + H(s, 6) * 0.4; small.push({ m: 'hill' + (i & 1), x, z, y: this.height(x, z) - 0.3, rot: H(s, 4) * 6.28, sx: k, sy: k * (0.9 + H(s, 5) * 0.3), b: 2 + ((r - RM) / 84) * 32 + H(s, 7) * 30, c: [v * 0.95, v, v * 0.9], big: 1, wood: 1 }); }
    /* кувшинки и лотосы в бассейне */
    const pinks = [[1, 0.86, 0.84], [0.97, 0.33, 0.50], [0.95, 0.55, 0.72]];
    for (let i = 0; i < 11; i++) { const a = i * 2.4, r = 1.55 + H(i, 31) * 0.95, x = Math.sin(a) * r, z = Math.cos(a) * r, k = 0.20 + H(i, 32) * 0.16, b = GARDEN.lotus + i * 4; small.push({ m: 'lily', x, z, y: GARDEN.plane + 0.01, rot: a * 3, sx: k * 1.4, sy: 0.6, b, c: [1, 1, 1], wet: 1 }); if (i % 2 === 0) small.push({ m: 'lotus', x, z, y: GARDEN.plane + 0.03, rot: a, sx: k, sy: k, b: b + 6, c: pinks[i % 3], wet: 1 }); }
    /* раскладываем по клеткам 8×8 м: проверяем только те, что рядом и впереди */
    const cells = {}; for (const q of small) { q.kx = q.sx; q.ky = q.sy; q.y = q.y ?? -0.03; q.ky0 = q.y; q.r = H(q.rot, 3); q.g = q.f = 1; q.small = 1; q.full = false; const i = Math.floor(q.x / 8), j = Math.floor(q.z / 8), k = q.big ? 'far' : i + ',' + j; (cells[k] || (cells[k] = { x: i * 8 + 4, z: j * 8 + 4, far: !!q.big, L: [] })).L.push(q); }
    this.plan = { P, small, cells: Object.values(cells) };
  }
  /* расстояние до края восьмиконечной звезды: внутри меньше нуля */
  star(x, z) { const p = Math.max(Math.abs(x), Math.abs(z)), q = Math.max(Math.abs(x + z), Math.abs(x - z)) * 0.7071; return Math.min(p, q) - 2.84; }
  dune(x, z) { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), h = (a, b) => this.hash(a + b * 57.3, 77); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; }
  height(x, z) { const r = Math.hypot(x, z), { ss } = PassMath; if (r < 4.4 && this.star(x, z) < -0.16) return -0.85; return ss(54, 120, r) * (Math.pow(this.dune(x * 0.035 + 9, z * 0.035 + 4), 1.3) * 17 + 3 + this.dune(x * 0.11, z * 0.11) * 1.6); }

  /* то, что живёт в видеопамяти: земля, карта дна, карта теней */
  build() {
    const e = this.e, gl = e.gl, N = 120, rs = [0]; this.gen = e.gen;
    for (let r = 0.5; r < 6; r += 0.17) rs.push(r); for (let r = 6; r < 210; r *= 1.075) rs.push(r);
    const v = new Float32Array(rs.length * (N + 1) * 9), ix = new Uint32Array((rs.length - 1) * N * 6), d = 0.3;
    rs.forEach((r, j) => { for (let i = 0; i <= N; i++) { const a = (i / N) * 6.283185, x = Math.sin(a) * r, z = Math.cos(a) * r, o = (j * (N + 1) + i) * 9, far = r > 5, dx = far ? (this.height(x + d, z) - this.height(x - d, z)) / (2 * d) : 0, dz = far ? (this.height(x, z + d) - this.height(x, z - d)) / (2 * d) : 0, l = Math.hypot(dx, 1, dz); v.set([x, this.height(x, z), z, -dx / l, 1 / l, -dz / l, 0.1, 0, 0], o); } });
    for (let j = 0, k = 0; j < rs.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1; ix.set([a, c, b, b, c, c + 1], k); k += 6; }
    this.land = { a: e.vao([[0, e.buf(v), 3, gl.FLOAT, 36], [1, e.buf(v), 3, gl.FLOAT, 36, 12], [2, e.buf(v), 3, gl.FLOAT, 36, 24]], e.buf(ix, gl.ELEMENT_ARRAY_BUFFER)), n: ix.length };
    const M = 64, map = new Float32Array(M * M * 2); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { map[(j * M + i) * 2] = this.star(((i + 0.5) / M) * 10 - 5, ((j + 0.5) / M) * 10 - 5) < -0.1 ? -0.85 : 0; map[(j * M + i) * 2 + 1] = 1; } this.map = e.floats(M, M, gl.RG16F, gl.RG, map);
    const S = 2048, t = gl.createTexture(), f = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, S, S, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, w] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); this.shadow = { t, f, S, vp: null, at: -9 };
    if (!GARDEN.ok) { const g = (c) => c.map((x, i) => (i < 3 ? Math.pow(x, 2.2) : x)); for (const k of ['grass', 'grass2', 'soil', 'bed', 'rock', 'cover']) GARDEN[k] = g(GARDEN[k]); for (const m of GARDEN.moods) for (const k of ['top', 'mid', 'low', 'amb', 'gnd', 'water', 'ridge']) m[k] = g(m[k]); GARDEN.ok = true; }
    this.shoot(); e.sim.reset(0, 0); e.bits = [];
  }
  /* снять каждое дерево с восьми сторон: цвет и направление поверхности. Свет считается потом, поэтому снимки годятся и днём, и ночью */
  shoot() {
    const e = this.e, gl = e.gl, names = Object.keys(GARDEN.shots), C = 160, W = C * 8, Hh = C * names.length, tex = [0, 1].map((k) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE6 + k); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA8, W, Hh); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; });
    const f = gl.createFramebuffer(), d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, W, Hh); gl.bindFramebuffer(gl.FRAMEBUFFER, f); tex.forEach((t, k) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, t, 0)); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    const P = e.prog('shot'), q = P.u; gl.useProgram(P.p); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.viewport(0, 0, W, Hh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, e.tex.det); this.shots = {};
    names.forEach((name, j) => {
      const src = GARDEN.shots[name], M = e.models[src], m = e.getMesh(src); let R = 0, T = 0; for (let i = 0; i < M.n; i++) { const x = M.pos[i * 4] * M.scale, y = M.pos[i * 4 + 1] * M.scale, z = M.pos[i * 4 + 2] * M.scale; R = Math.max(R, Math.hypot(x, z)); T = Math.max(T, y); } R *= 1.02; T += 0.12; const B = -0.12; this.shots[name] = { row: j, R, T, B, n: names.length };
      gl.uniform1f(q.uScale, m.scale); gl.uniform1f(q.uBud, m.bud); gl.uniform1f(q.uPalm, m.bud); gl.uniform1f(q.uWind, 0); gl.uniform1i(q.uMat, m.bud ? 9 : 3); gl.uniformMatrix4fv(q.uVP, false, new Float32Array([1 / R, 0, 0, 0, 0, 2 / (T - B), 0, 0, 0, 0, -0.05, 0, 0, -(T + B) / (T - B), 0, 1])); gl.bindVertexArray(m.a); for (let k = 4; k < 8; k++) gl.disableVertexAttribArray(k);
      gl.vertexAttrib4f(5, 1, 1, 1, 0); gl.vertexAttrib4f(6, 1, 1, 1, 0.5); gl.vertexAttrib4f(7, 0, 0, -1, 1); for (let k = 0; k < 8; k++) { gl.viewport(k * C + 2, j * C + 2, C - 4, C - 4); gl.vertexAttrib4f(4, 0, 0, 0, (k * Math.PI) / 4); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); }
      for (let k = 4; k < 8; k++) gl.enableVertexAttribArray(k);
    });
    gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteRenderbuffer(d); tex.forEach((t, k) => { gl.activeTexture(gl.TEXTURE6 + k); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }); gl.activeTexture(gl.TEXTURE0); gl.clearColor(0, 0, 0, 1); this.shotT = tex;
    this.card = e.vao([[0, e.buf(new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1])), 2, gl.FLOAT, 8]]); gl.bindVertexArray(this.card); for (let k = 4; k < 8; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribDivisor(k, 1); } gl.bindVertexArray(null);
  }

  /* ---------- движение ---------- */
  set(goal, jump) { if (jump && goal === this.goal && this.pos > 0) { this.end = 0; this.idle = 0; return; } if (jump || goal < this.goal) { this.pos = goal; this.vel = 0; this.end = this.fly = this.spin = 0; this.waves = []; this.e.bits = []; } this.goal = goal; this.idle = 0; }
  finale() { this.end = 1; }
  tap() {
    const i = this.goal - 1, p = this.plan && this.plan.P[this.slot(Math.max(0, i))]; if (!p) return; const R = Math.random, e = this.e;
    this.waves.push({ x: p.x, z: p.z, t: 0 }); if (this.waves.length > 4) this.waves.shift();
    for (let k = 0; k < 8; k++) { const a = R() * 6.28, v = 0.6 + R() * 0.6; e.bit(p.x + Math.cos(a) * 0.2, 0.08, p.z + Math.sin(a) * 0.2, Math.cos(a) * v, 0.25 + R() * 0.4, Math.sin(a) * v, 0.6 + R() * 0.4, 0.16 + R() * 0.14, 1); }
    for (let k = 0; k < 22; k++) { const a = R() * 6.28, v = 0.3 + R() * 0.8; e.bit(p.x + Math.cos(a) * 0.3, 0.2 + R() * 0.5, p.z + Math.sin(a) * 0.3, Math.cos(a) * v, 1.2 + R() * 2.4, Math.sin(a) * v, 0.8 + R() * 0.7, 0.030 + R() * 0.030, 2); }
    if (this.onGrow) this.onGrow(i);
  }
  step(dt) {
    this.t += dt; this.idle += dt; const e = this.e; e.t += dt;
    /* сад догоняет счёт мягкой пружиной, без перелёта */
    const w = 7; this.vel += ((this.goal - this.pos) * w * w - 2 * w * this.vel) * dt; this.pos += this.vel * dt; if (Math.abs(this.goal - this.pos) < 0.002 && Math.abs(this.vel) < 0.01) { this.pos = this.goal; this.vel = 0; }
    /* в конце круга камера взлетает и медленно обходит сад, потом возвращается */
    this.fly += (this.end - this.fly) * (1 - Math.exp(-dt * 1.1)); if (!REDUCED) { if (this.end) this.spin += dt * this.fly * 0.13; else this.spin *= Math.exp(-dt * 1.6); }
    for (const q of this.waves) q.t += dt; this.waves = this.waves.filter((q) => q.t < 3.2);
    for (const b of e.bits) { b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.type === 1) { const k = Math.exp(-dt * 3); b.vx *= k; b.vy *= k; b.vz *= k; b.size += dt * 0.3; } else b.vy -= 3.2 * dt; } e.bits = e.bits.filter((b) => b.life > 0);
    const on = PassMath.ss(GARDEN.fountain - 1, GARDEN.fountain + 4, this.pos); if (on > 0 && this.ready && this.wet) {
      for (const j of this.jets) { j.u += dt / (j.k < 70 ? 0.95 : 0.85); if (j.u >= 1) { j.u %= 1; if (j.k % 6 === 0 && j.k >= 70) e.sim.drop(j.x || 0, j.z || 0, 0.16, -0.010 * on); } }
      e.sim.step(dt, []);
    }
    e.pace(dt);
  }
  /* капли фонтана: 70 — столб над чашей, остальные — восемь дуг от углов звезды к середине */
  water(out) {
    const { ss } = PassMath, on = ss(GARDEN.fountain - 1, GARDEN.fountain + 4, this.pos), up = 0.55 + 0.95 * ss(GARDEN.fountain, 110, this.pos); if (on <= 0) return;
    for (const j of this.jets) {
      const u = j.u, r = this.hash(j.k, 51), a = this.hash(j.k, 52) * 6.28; let x, y, z, s;
      if (j.k < 70) { const q = 0.10 + 0.42 * r; x = Math.cos(a) * q * u; z = Math.sin(a) * q * u; y = 1.0 + up * on * 4 * u * (1 - u) * (0.75 + r * 0.25) - 0.22 * u; s = 0.062; }
      else { const i = j.k % 8, b = (i * Math.PI) / 4, q = 3.25 - 1.95 * u; x = Math.sin(b) * q + (r - 0.5) * 0.10 * u; z = Math.cos(b) * q + (this.hash(j.k, 53) - 0.5) * 0.10 * u; y = 0.45 + 3.2 * up * on * u * (1 - u) - 0.58 * u; s = 0.056; j.x = x; j.z = z; }
      out.push(x, y, z, s * (0.8 + r * 0.7), on * 1.5, 0, 0, 0);
    }
  }

  /* ---------- кадр ---------- */
  mood() {
    const k = this.pos / 100, i = Math.floor(k), at = (n) => GARDEN.moods[n ? ((n - 1) % 3) + 1 : 0], a = at(i), b = at(i + 1), f = PassMath.ss(0, 1, k - i), out = {};
    for (const key in a) out[key] = typeof a[key] === 'number' ? a[key] + (b[key] - a[key]) * f : a[key].map((v, n) => v + (b[key][n] - v) * f); const l = Math.hypot(...out.dir); out.dir = out.dir.map((v) => v / l); return out;
  }
  /* возраст пальмы (сколько зикров после посадки) → её вид. Когда места кончились, пальмы на пути становятся ещё крупнее */
  palms() {
    const { ss } = PassMath, out = []; if (!this.plan) return out; const N = this.walk(this.pos).n;
    this.plan.P.forEach((p, i) => {
      const a = this.pos - i; if (a <= 0) return; const u = Math.min(1, a), pop = u >= 1 ? 1 : 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2;
      let s = p.size * pop * (0.80 + 0.20 * ss(1, 6, a)) * (1 + 0.20 * ss(6, 60, a)), sway = 0; for (let n = Math.max(1, N - 5); n <= N; n++) s *= 1 + 0.06 * ss(0, 4, this.pos - this.when(i, n));
      for (const w of this.waves) { const d = Math.hypot(p.x - w.x, p.z - w.z), k = w.t * 11 - d; if (k > 0) sway += Math.sin(k * 1.5) * Math.exp(-k * 0.34 - d * 0.04) * 0.06; }
      out.push({ m: p.kind, x: p.x, y: -0.03, z: p.z, rot: p.rot, sx: s * (1 - sway * 0.5), sy: s * (1 + sway), g: 0.08 + 0.92 * ss(0.3, 6, a), f: 0.5 * ss(4, 8, a) + 0.5 * ss(6, 14, a), c: p.c, r: p.rot / 6.283, tall: 5.5, old: a > 18 });
    });
    return out;
  }
  /* mode: 0 кадр, 1 отражение, 2 тени. Далёкие взрослые деревья уходят в снимки (this.cards) */
  gather(items, cam, F, R, U, th, tv, mode) {
    const e = this.e, A = e.inst, sets = {}, cards = [], low = e.level > 1, shot = (mode === 1 ? 9 : low ? 18 : 24);
    for (const q of items) {
      const M = JUMP_MODELS[q.m], dx = q.x - cam[0], dy = q.y - cam[1], dz = q.z - cam[2], d = Math.hypot(dx, dy, dz); if (q.small && !q.big && (mode ? !(mode === 1 && q.wet) : d > M.far * (low ? 0.65 : 1))) continue; 
      if (mode === 2) { if (q.wood) continue; const B = this.box, x = q.x - B.c0[0], y = q.y - B.c0[1], z = q.z - B.c0[2], w = q.tall ? 3 * q.sx : q.big ? 2.6 * q.sx : M.w, a = x * B.X[0] + z * B.X[2], b = x * B.Y[0] + y * B.Y[1] + z * B.Y[2], t = b + (q.tall ? 6 * q.sy : 3) * B.Y[1]; if (Math.abs(a) > B.h + w || Math.max(b, t) < -B.h - w || Math.min(b, t) > B.h + w) continue; }
      const w = q.tall ? 3.4 * q.sx : q.wood ? 3.5 * q.sx : M.w; if (mode !== 2) { const my = dy + (q.tall ? 2.6 * q.sy : q.wood ? 1.5 * q.sy : 0), k = dx * F[0] + my * F[1] + dz * F[2]; if (k < -w || Math.abs(dx * R[0] + dz * R[2]) > Math.max(k, 0) * th + w * 1.15 || Math.abs(dx * U[0] + my * U[1] + dz * U[2]) > Math.max(k, 0) * tv + w * 1.5) continue; }
      if (mode !== 2 && this.shots[q.m] && (q.wood || (d > (q.m === 'tree' ? 14 : shot) && (q.old || q.big)))) { q.d = d; q.az = Math.atan2(-dx, -dz); cards.push(q); continue; }
      let l = 0; while (l < M.lod.length - 1 && d > M.d[l] * (mode ? 0.5 : low ? 0.7 : 1)) l++; if (mode && l === 0 && M.lod.length > 1) l = 1; if (mode === 2) { if (q.tall) l = d < 11 ? 1 : 2; else l = M.lod.length - 1; } (sets[M.lod[l]] || (sets[M.lod[l]] = { M, L: [] })).L.push(q);
    }
    const out = [], near = (a, b) => (a.x - cam[0]) ** 2 + (a.z - cam[2]) ** 2 - (b.x - cam[0]) ** 2 - (b.z - cam[2]) ** 2;
    const names = Object.keys(sets).sort((a, b) => (sets[b].L[0].tall ? 1 : 0) - (sets[a].L[0].tall ? 1 : 0));
    for (const name of names) { const { M, L } = sets[name], at = e.ni; if (L[0].tall && !mode) L.sort(near); for (const q of L) { if (e.ni > 6980) break; const k = e.ni++ * 16; A[k] = q.x; A[k + 1] = q.y; A[k + 2] = q.z; A[k + 3] = q.rot; A[k + 4] = q.sx; A[k + 5] = q.sy; A[k + 6] = q.g; A[k + 7] = q.r; A[k + 8] = q.c[0]; A[k + 9] = q.c[1]; A[k + 10] = q.c[2]; A[k + 11] = q.r; A[k + 12] = A[k + 13] = 0; A[k + 14] = -1; A[k + 15] = q.f; } out.push({ m: e.getMesh(name), mat: M.mat, at, n: e.ni - at }); }
    if (cards.length) {
      cards.sort((a, b) => a.d - b.d); const at = e.ni; for (const q of cards) { if (e.ni > 6980) break; const k = e.ni++ * 16, S = this.shots[q.m]; let c = Math.round((q.rot - q.az) / (Math.PI / 4)) % 8; if (c < 0) c += 8; A[k] = q.x; A[k + 1] = q.y; A[k + 2] = q.z; A[k + 3] = c; A[k + 4] = q.sx * S.R; A[k + 5] = q.sy * S.B; A[k + 6] = q.sy * S.T; A[k + 7] = S.row; A[k + 8] = q.c[0]; A[k + 9] = q.c[1]; A[k + 10] = q.c[2]; A[k + 11] = S.n; A[k + 12] = Math.sin(q.az); A[k + 13] = Math.cos(q.az); A[k + 14] = q.r; A[k + 15] = 0; } out.cards = { at, n: e.ni - at };
    }
    return out;
  }
  /* где на экране точка: x и y от −1 до 1, d — как далеко */
  spot(v, x, y, z) { const a = x - v.eye[0], b = y - v.eye[1], c = z - v.eye[2], d = a * v.F[0] + b * v.F[1] + c * v.F[2]; return [(a * v.R[0] + c * v.R[2]) / (d * v.th), (a * v.U[0] + b * v.U[1] + c * v.U[2]) / (d * v.tv), d]; }
  view(P) {
    const { ss } = PassMath, asp = this.e.W / this.e.H, tall = asp < 0.8, tv = tall ? 0.78 : 0.60, th = tv * asp, { m, to } = this.way(P), A = this.at(m), rad = this.reach(P), fly = ss(0, 1, this.fly);
    /* смотрим туда, где поднимается новая пальма: все 343 места при этом попадают в кадр */
    const aim = (d) => { const q = this.at(m + d * GARDEN.lead), k = 1 - (1 + 0.4 * ss(13, 17, q[3])) / q[3]; return Math.atan2(q[0] * k - A[0], -(q[1] * k - A[1])); };
    let yaw = aim(to < 0 ? -1 : 1); if (Math.abs(to) < 1) { const f = aim(1), b = aim(-1) - f; yaw = f + Math.atan2(Math.sin(b), Math.cos(b)) * (1 - to) / 2; }
    if (!REDUCED) yaw += Math.sin(this.t * 0.23) * 0.022; const bob = REDUCED ? 0 : Math.sin(Math.PI * (P - Math.floor(P))) * 0.05;
    let eye = [A[0], 2.35 + 0.45 * ss(0, 60, P) + bob, A[1]], pitch = (tall ? 0.085 : 0.05) + (REDUCED ? 0 : Math.sin(this.t * 0.17) * 0.008), F = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    if (fly > 0) { const a = A[2] + this.spin, D = rad + 8, top = [Math.sin(a) * D, 6 + rad * 0.85, Math.cos(a) * D], l = Math.hypot(D, top[1]), G = [-top[0] / l, (1.5 - top[1]) / l + (tall ? 0.16 : 0.08), -top[2] / l]; eye = eye.map((v, i) => v + (top[i] - v) * fly); F = F.map((v, i) => v + (G[i] - v) * fly); const n = Math.hypot(...F); F = F.map((v) => v / n); }
    const h = Math.hypot(F[0], F[2]), sy = F[0] / h, cy = -F[2] / h; return { eye, tv, th, rad, F, R: [cy, 0, sy], U: [-sy * F[1], h, cy * F[1]], fx: [sy, -cy], fly };
  }
  draw() {
    const e = this.e; if (!this.ready || !e.W) return; if (this.gen !== e.gen) this.build(); const gl = e.gl;
    this.odd = !this.odd; if (this.idle > 4 && this.odd && !this.fly) return;
    const V = this.view(this.pos), M = this.mood(), { eye: cam, F, R, U, tv, th } = V, T = GARDEN, { ss } = PassMath, near = 0.1, far = 340, za = (far + near) / (near - far), zb = (2 * far * near) / (near - far), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], r = -dot(R, cam), u = -dot(U, cam), w = dot(F, cam);
    const VP = new Float32Array([R[0] / th, U[0] / tv, -F[0] * za, F[0], R[1] / th, U[1] / tv, -F[1] * za, F[1], R[2] / th, U[2] / tv, -F[2] * za, F[2], r / th, u / tv, w * za + zb, -w]), lush = this.green(this.pos), pool = this.spot(V, 0, 0, 0), wetNear = pool[2] > -4 && pool[2] < 34 && Math.abs(pool[0]) < 1 + 5 / Math.max(1, pool[2] * th), mirror = e.level < 3 && wetNear; this.wet = wetNear || V.fly > 0;

    /* собрать: пальмы, цветы, бассейн */
    const items = this.palms(), on = ss(T.fountain - 1, T.fountain + 4, this.pos), S = this.shadow;
    for (const cell of this.plan.cells) {
      if (!cell.far) { const dx = cell.x - cam[0], dz = cell.z - cam[2], d = Math.hypot(dx, dz); if (d > 37 || (d > 9 && dx * V.fx[0] + dz * V.fx[1] < d * 0.45)) continue; }
      for (const q of cell.L) {
        if (this.pos <= q.b) { q.full = false; continue; }
        if (!q.full) { const g = ss(q.b, q.b + (q.wood ? 14 : 4), this.pos), k = g < 1 ? g * (1 + 0.5 * Math.sin(g * 3.14) * (1 - g)) : 1; if (q.wet) q.g = k; else { q.sx = q.kx * k; q.sy = q.ky * k; if (q.m === 'bush') q.y = q.ky0 * k; } q.full = g >= 1; }
        if (q.wet && on > 0) q.y = q.ky0 + e.sim.at(q.x, q.z); items.push(q);
      }
    }
    items.push({ m: 'basin', x: 0, y: 0, z: 0, rot: 0, sx: 1, sy: 1, g: 1, f: 1, c: [1, 1, 1], r: 0 });
    /* квадрат земли, на который смотрит солнце */
    const box = (() => { const s = M.dir, far = V.fly > 0.02, h = far ? 14 + (Math.min(V.rad, 34) - 6) * V.fly : 14, z = 70, mid = 11 * (1 - V.fly), a = Math.hypot(s[0], s[2]), X = [s[2] / a, 0, -s[0] / a], Y = [s[1] * X[2], s[2] * X[0] - s[0] * X[2], -s[1] * X[0]], c0 = [(cam[0] + V.fx[0] * mid) * (1 - V.fly * 0.6), 1, (cam[2] + V.fx[1] * mid) * (1 - V.fly * 0.6)], px = (2 * h) / S.S; return { s, h, z, X, Y, c0, px }; })(); this.box = box;
    e.ni = 0; const redo = !S.vp || this.vel || this.waves.length || this.fly > 0.01 || (this.t - S.at > 0.12 && e.level < 2 && !V.fly), list = this.gather(items, cam, F, R, U, th, tv, 0), back = mirror ? this.gather(items, [cam[0], 2 * T.plane - cam[1], cam[2]], [F[0], -F[1], F[2]], R, [-U[0], U[1], -U[2]], th, tv, 1) : [], cast = redo ? this.gather(items, cam, F, R, U, th, tv, 2) : [];
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, e.instB); gl.bufferData(gl.ARRAY_BUFFER, e.inst.subarray(0, e.ni * 16), gl.STREAM_DRAW);
    const mesh = (q, g) => { gl.uniform1f(q.uScale, g.m.scale); gl.uniform1f(q.uBud, g.m.bud); gl.uniform1f(q.uPalm, g.mat === 9 && g.m.bud ? 1 : 0); gl.bindVertexArray(g.m.a); for (let k = 0; k < 4; k++) gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, 64, g.at * 64 + k * 16); gl.drawElementsInstanced(gl.TRIANGLES, g.m.n, gl.UNSIGNED_SHORT, 0, g.n); };
    const bindT = (k, t) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t); };
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);

    /* тени: сад глазами солнца */
    if (redo) {
      const { s, h, z, X, Y, c0, px } = box, tx = Math.round(dot(X, c0) / px) * px, ty = Math.round(dot(Y, c0) / px) * px;
      S.vp = new Float32Array([X[0] / h, Y[0] / h, -s[0] / z, 0, X[1] / h, Y[1] / h, -s[1] / z, 0, X[2] / h, Y[2] / h, -s[2] / z, 0, -tx / h, -ty / h, dot(s, c0) / z, 1]); S.at = this.t; S.e = 0.6 / S.S;
      bindT(5, null); gl.bindFramebuffer(gl.FRAMEBUFFER, S.f); gl.viewport(0, 0, S.S, S.S); gl.clear(gl.DEPTH_BUFFER_BIT); const P = e.prog('depth'); gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, S.vp); gl.uniform1f(P.u.uT, this.t); gl.uniform1f(P.u.uWind, 1); gl.bindBuffer(gl.ARRAY_BUFFER, e.instB); for (const g of cast) mesh(P.u, g); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    bindT(5, S.t); bindT(6, this.shotT[0]); bindT(7, this.shotT[1]); bindT(3, e.tex.sim); if (on > 0 && wetNear) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, e.sim.N, e.sim.N, gl.RGBA, gl.FLOAT, e.sim.pack());
    bindT(0, e.tex.det); bindT(1, e.tex.wav); bindT(2, this.map); bindT(4, null);

    const C = { uSun: M.dir, uSunC: M.sun, uAmb: M.amb, uGnd: M.gnd, uMid: M.mid, uTop: M.top, uWater: M.water, uFog: M.low }, DEF = '#define GARDEN\n';
    const use = (P, vp, eye, pass) => { const q = P.u; gl.useProgram(P.p); gl.uniformMatrix4fv(q.uVP, false, vp); gl.uniform3fv(q.uCam, eye); for (const k in C) if (q[k]) gl.uniform3fv(q[k], C[k]); gl.uniform4f(q.uMist, 0.30, 0.16, 0.016, 0); gl.uniform1f(q.uDens, M.dens * (1 - V.fly * 0.35)); gl.uniform1f(q.uPlane, T.plane); gl.uniform1f(q.uT, this.t); gl.uniform1f(q.uPass, pass); gl.uniform4f(q.uMapB, -5, -5, 10, 10); if (q.uSVP) { gl.uniformMatrix4fv(q.uSVP, false, S.vp); gl.uniform1f(q.uShE, S.e); } if (q.uFoot) gl.uniform4fv(q.uFoot, new Float32Array(8)); return q; };
    const solid = (vp, eye, pass, L) => {
      const q = use(e.prog('mesh', DEF), vp, eye, pass); gl.uniform4f(q.uDead, 1, 1, 1, 0); gl.uniform4fv(q.uCover, T.cover); gl.uniform1f(q.uCovL, 0); gl.uniform1f(q.uField, 0); gl.uniform1f(q.uClip, pass); gl.uniform1f(q.uLava, 0); gl.uniform1f(q.uFish, 0); gl.uniform1f(q.uWind, 1); gl.uniform1f(q.uRad, lush);
      for (const k of ['Grass', 'Grass2', 'Soil', 'Bed', 'Rock']) gl.uniform3fv(q['u' + k], T[k.toLowerCase()]); gl.bindBuffer(gl.ARRAY_BUFFER, e.instB); for (const g of L) { gl.uniform1i(q.uMat, g.mat); mesh(q, g); }
      if (L.cards) { const c = use(e.prog('card', DEF), vp, eye, pass); gl.bindVertexArray(this.card); gl.bindBuffer(gl.ARRAY_BUFFER, e.instB); for (let k = 0; k < 4; k++) gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, 64, L.cards.at * 64 + k * 16); if (!pass) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, L.cards.n); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.useProgram(e.prog('mesh', DEF).p); }
      gl.uniform1i(q.uMat, 7); gl.uniform1f(q.uScale, 1); gl.uniform1f(q.uBud, 0); gl.uniform1f(q.uPalm, 0); gl.uniform1f(q.uWind, 0); gl.bindVertexArray(this.land.a); gl.vertexAttrib4f(3, 0, 0, 0, 0); gl.vertexAttrib4f(4, 0, 0, 0, 0); gl.vertexAttrib4f(5, 1, 1, 1, 0); gl.vertexAttrib4f(6, 1, 1, 1, 1); gl.vertexAttrib4f(7, 0, 0, 0, 0); gl.drawElements(gl.TRIANGLES, this.land.n, gl.UNSIGNED_INT, 0);
    };
    const sky = (vp, eye, pass, f3, u3) => { const q = use(e.prog('sky', DEF), vp, eye, pass), a = M.amb, s = M.sun; gl.uniform3fv(q.uF, f3); gl.uniform3fv(q.uR, R); gl.uniform3fv(q.uU, u3); gl.uniform2f(q.uTan, th, tv); gl.uniform4f(q.uRidge, ...M.ridge, 0.24); gl.uniform1f(q.uSnow, 0); gl.uniform1f(q.uCloud, M.cloud); gl.uniform1f(q.uStar, M.star); gl.uniform1f(q.uAur, 0); gl.uniform1f(q.uDisc, M.disc); gl.uniform3f(q.uCloudC, a[0] * 0.8 + s[0] * 0.24, a[1] * 0.8 + s[1] * 0.24, a[2] * 0.8 + s[2] * 0.24); gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(e.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthFunc(gl.LESS); };

    if (mirror) { const h = Math.round(Math.min(e.cv.height * 0.4, 560)), W = new Float32Array(VP); e.target(Math.round((h * e.cv.width) / e.cv.height), h); for (let k = 0; k < 4; k++) { W[12 + k] += 2 * T.plane * VP[4 + k]; W[4 + k] = -VP[4 + k]; } const flip = [cam[0], 2 * T.plane - cam[1], cam[2]]; gl.bindFramebuffer(gl.FRAMEBUFFER, e.ref.f); gl.viewport(0, 0, e.ref.w, e.ref.h); gl.clear(gl.DEPTH_BUFFER_BIT); solid(W, flip, 1, back); sky(W, flip, 1, [F[0], -F[1], F[2]], [U[0], -U[1], U[2]]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    gl.viewport(0, 0, e.cv.width, e.cv.height); gl.clear(gl.DEPTH_BUFFER_BIT); solid(VP, cam, 0, list); sky(VP, cam, 0, F, U);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); let q;
    if (wetNear || V.fly) { q = use(e.prog('plane', DEF + '#define KIND 0\n'), VP, cam, 0); if (mirror) bindT(4, e.ref.t);
    gl.uniform4f(q.uSimB, e.sim.ox * 0.1, e.sim.oz * 0.1, 16, on > 0 ? 1 : 0); gl.uniform2f(q.uRes, e.cv.width, e.cv.height); gl.uniform2f(q.uRx, R[0], R[2]); gl.uniform2f(q.uFx, V.fx[0], V.fx[1]); gl.uniform1f(q.uHasRef, mirror ? 1 : 0); gl.uniform1f(q.uChop, 0.22); gl.uniform1f(q.uClear, 0.9); gl.bindVertexArray(e.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); bindT(4, null); }

    /* фонтан, пыль и золотые искры новой пальмы */
    const B = []; this.water(B); for (const b of e.bits) B.push(b.x, b.y, b.z, b.size, Math.min(1, (b.life / b.max) * (b.type === 1 ? 0.45 : 2.2)), b.type, 0, 0);
    if (B.length) { const n = Math.min(400, B.length / 8), P = e.prog('bit'), g = (c) => c.map((v) => Math.min(1, Math.pow(v, 0.4545))), l = [0, 1, 2].map((k) => M.amb[k] * 0.9 + M.sun[k] * 0.35); e.bitA.set(B.slice(0, n * 8)); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, e.bitB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, e.bitA, 0, n * 8); gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, VP); gl.uniform1f(P.u.uPx, e.cv.height / tv); gl.uniform3fv(P.u.uPuff, g(l.map((v, k) => v * T.soil[k]))); gl.uniform3fv(P.u.uDrop, g([0, 1, 2].map((k) => M.amb[k] * 0.7 + M.sun[k] * 0.12 + 0.12))); gl.bindVertexArray(e.bitV); gl.drawArrays(gl.POINTS, 0, n); }
    /* пыльца днём, светлячки ночью */
    const P = e.prog('dot'), night = Math.min(1, M.star); q = P.u; gl.useProgram(P.p); gl.uniformMatrix4fv(q.uVP, false, VP); gl.uniform3f(q.uCam, cam[0] + V.fx[0] * 8, 1.9, cam[2] + V.fx[1] * 8 + 10); gl.uniform1f(q.uT, this.t); gl.uniform1f(q.uPx, e.cv.height * (0.045 + 0.10 * night)); gl.uniform1f(q.uUp, 0.7); gl.uniform1f(q.uBlink, 0.5 + 0.5 * night); gl.uniform1f(q.uSolid, 0); gl.uniform3fv(q.uC, M.dot); gl.bindVertexArray(e.dots); gl.drawArrays(gl.POINTS, 0, Math.round(Math.min(150, 20 + this.pos)));
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null); bindT(5, null); bindT(6, null); bindT(7, null); gl.activeTexture(gl.TEXTURE0);
    this.tris = [list, back, cast].map((L) => L.reduce((a, g) => a + (g.m.n / 3) * g.n, 0));
  }
}
