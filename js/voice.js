/* Счёт по голосу. Всё считается на телефоне: звук не записывается и никуда не отправляется.
   Человек говорит зикр несколько раз — запоминаем, как он звучит (образцы), потом ищем в потоке похожие места.
   Правильность произношения не проверяется, только похожесть на образцы. */

/* звук 16 кГц → раз в 10 мс 24 числа: тембр (12) и как он меняется (12) */
class VoiceFeatures {
  constructor(rate) {
    this.rate = rate; this.step = rate / 16000; this.pos = 0; this.tail = new Float32Array(0); this.pcm = []; this.last = 0;
    const T = 24; this.taps = T; const cut = Math.min(1, 1 / this.step) * 0.92; this.fir = [];
    for (let p = 0; p < 32; p++) { const f = new Float32Array(T * 2); let s = 0; for (let i = 0; i < T * 2; i++) { const x = i - T + 1 - p / 32, w = 0.5 + 0.5 * Math.cos((Math.PI * x) / T), v = (x === 0 ? cut : Math.sin(Math.PI * x * cut) / (Math.PI * x)) * Math.max(0, w); f[i] = v; s += v; } for (let i = 0; i < T * 2; i++) f[i] /= s; this.fir.push(f); }
    this.win = Float32Array.from({ length: 400 }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / 399));
    this.cos = new Float32Array(256); this.sin = new Float32Array(256); for (let i = 0; i < 256; i++) { this.cos[i] = Math.cos((2 * Math.PI * i) / 512); this.sin[i] = Math.sin((2 * Math.PI * i) / 512); }
    const B = (this.bands = 24), mel = (f) => 1127 * Math.log(1 + f / 700), inv = (m) => 700 * (Math.exp(m / 1127) - 1), lo = mel(120), hi = mel(6800), e = Array.from({ length: B + 2 }, (_, i) => (inv(lo + ((hi - lo) * i) / (B + 1)) / 16000) * 512);
    this.fb = Array.from({ length: B }, (_, b) => { const a = []; for (let k = Math.ceil(e[b]); k <= e[b + 2]; k++) { const w = k < e[b + 1] ? (k - e[b]) / (e[b + 1] - e[b]) : (e[b + 2] - k) / (e[b + 2] - e[b + 1]); if (w > 0) a.push([k, w]); } return a; });
    this.dct = Array.from({ length: 12 }, (_, c) => Float32Array.from({ length: B }, (_, b) => Math.cos((Math.PI * (c + 1) * (b + 0.5)) / B)));
    this.noise = new Float32Array(B).fill(1e-7); this.hist = [];
  }
  /* вернёт массив кадров { f: 24 числа, e: громкость, m: полосы } */
  push(input) {
    const buf = new Float32Array(this.tail.length + input.length); buf.set(this.tail); buf.set(input, this.tail.length); const T = this.taps, out = [];
    while (this.pos + T * 2 < buf.length) { const i = Math.floor(this.pos), f = this.fir[Math.floor((this.pos - i) * 32)]; let s = 0; for (let k = 0; k < T * 2; k++) s += buf[i + k] * f[k]; this.pcm.push(s); this.pos += this.step; }
    const cut = Math.floor(this.pos); this.tail = buf.slice(cut); this.pos -= cut;
    while (this.pcm.length >= 400) { const r = this.frame(); this.pcm.splice(0, 160); if (r) out.push(r); }
    return out;
  }
  frame() {
    const re = new Float32Array(512), im = new Float32Array(512), p = this.pcm; let prev = this.last; for (let i = 0; i < 400; i++) { re[i] = (p[i] - 0.97 * prev) * this.win[i]; prev = p[i]; } this.last = p[159];
    for (let i = 1, j = 0; i < 512; i++) { let b = 256; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
    for (let n = 2; n <= 512; n <<= 1) { const h = n >> 1, q = 512 / n; for (let i = 0; i < 512; i += n) for (let k = 0; k < h; k++) { const c = this.cos[k * q], s = -this.sin[k * q], a = i + k, b = a + h, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
    const B = this.bands, m = new Float32Array(B); let e = 0; for (let b = 0; b < B; b++) { let s = 0; for (const [k, w] of this.fb[b]) s += w * (re[k] * re[k] + im[k] * im[k]); m[b] = s; e += s; }
    /* шум комнаты прибавляем всегда, чтобы тишина и слабые звуки не прыгали */
    const l = new Float32Array(B), c = new Float32Array(12); for (let b = 0; b < B; b++) l[b] = Math.log(m[b] + this.noise[b] * 3 + 1e-9); for (let k = 0; k < 12; k++) { let s = 0; for (let b = 0; b < B; b++) s += l[b] * this.dct[k][b]; c[k] = s; }
    const h = this.hist; h.push({ c, e, m }); if (h.length < 5) return null; if (h.length > 5) h.shift();
    const f = new Float32Array(24); for (let k = 0; k < 12; k++) { f[k] = h[2].c[k]; f[12 + k] = (h[3].c[k] - h[1].c[k] + 2 * (h[4].c[k] - h[0].c[k])) / 10; } return { f, e: h[2].e, m: h[2].m };
  }
}

/* поиск одного образца в потоке: выравнивание с растяжением от половины до двойной скорости */
class VoiceSpotter {
  constructor(tpl) { this.t = tpl; this.L = tpl.length; this.reset(); }
  reset() { const n = this.L; this.a = new Float32Array(n).fill(1e9); this.b = new Float32Array(n).fill(1e9); this.sa = new Int32Array(n); this.sb = new Int32Array(n); this.dp = new Float32Array(n).fill(1e9); this.d = new Float32Array(n); }
  /* засчитали повтор до кадра end: всё, что началось раньше, больше не годится */
  cut(end) { for (let i = 0; i < this.L; i++) { if (this.sa[i] <= end) this.a[i] = 1e9; if (this.sb[i] <= end) this.b[i] = 1e9; } }
  step(f, now) {
    const { t, L, a, b, sa, sb, dp, d } = this, n = this.n || new Float32Array(L), sn = this.sn || new Int32Array(L);
    for (let i = 0; i < L; i++) { const q = t[i]; let s = 0; for (let k = 0; k < 24; k++) { const x = q[k] - f[k]; s += x * x; } d[i] = Math.sqrt(s / 24); }
    n[0] = d[0]; sn[0] = now;
    for (let i = 1; i < L; i++) {
      let v = a[i - 1] + d[i], s = sa[i - 1]; const y = b[i - 1] + 0.5 * (d[i] + dp[i]) + 0.05; if (y < v) { v = y; s = sb[i - 1]; } if (i > 1) { const z = a[i - 2] + d[i - 1] + d[i] + 0.05; if (z < v) { v = z; s = sa[i - 2]; } }
      n[i] = v; sn[i] = s;
    }
    this.n = b; this.sn = sb; this.b = a; this.sb = sa; this.a = n; this.sa = sn; this.d = dp; this.dp = d; this.start = sn[L - 1]; return n[L - 1] / L;
  }
}

class VoiceCounter {
  /* on: { level(громкость 0..1), sample(сколько образцов), ready(), count(всего), bad(причина) } */
  constructor(rate, on = {}, need = 5) { this.fe = new VoiceFeatures(rate); this.on = on; this.need = need; this.mode = 'noise'; this.now = 0; this.strict = 0.45; this.raw = []; this.shares = []; this.floor = 0; this.seg = null; this.quiet = 0; this.pre = []; this.noiseF = []; this.total = 0; }
  push(input) { for (const r of this.fe.push(input)) this.frame(r); }
  frame(r) {
    this.now++; if (this.on.level && this.now % 5 === 0) this.on.level(Math.max(0, Math.min(1, Math.log10(r.e / (this.floor || r.e || 1) + 1e-9) / 4)));
    if (this.mode === 'noise') {
      this.noiseF.push(r); if (this.noiseF.length < 100) return;
      const N = this.noiseF, med = (g) => N.map(g).sort((x, y) => x - y)[N.length >> 1]; this.floor = med((x) => x.e) + 1e-7; for (let b = 0; b < this.fe.bands; b++) this.fe.noise[b] = med((x) => x.m[b]) + 1e-8;
      this.quietM = this.fe.noise.slice(); this.mode = 'learn'; if (this.on.sample) this.on.sample(0); return;
    }
    /* речь — это когда сразу несколько полос заметно громче шума */
    let up = 0; const q = this.quietM, B = this.fe.bands; for (let b = 0; b < B; b++) if (r.m[b] > q[b] * 5) up++; const loud = up >= 4;
    if (!loud) { for (let b = 0; b < B; b++) q[b] += (r.m[b] - q[b]) * 0.01; this.floor += (r.e - this.floor) * 0.01; }
    /* сколько громких кадров было всего — чтобы тишина не считалась повтором */
    const V = this.voiced || (this.voiced = new Int32Array(4096)); V[this.now & 4095] = V[(this.now - 1) & 4095] + (loud ? 1 : 0);
    if (this.mode === 'learn') this.learn(r, loud); else if (this.mode === 'count') this.search(r, loud);
  }
  learn(r, loud) {
    if (!this.seg) { this.pre.push(r); if (this.pre.length > 6) this.pre.shift(); this.run = loud ? (this.run || 0) + 1 : 0; if (this.run >= 5) { this.seg = this.pre.slice(); this.quiet = 0; this.v0 = this.voicedNow() - 5; } return; }
    this.seg.push(r); this.quiet = loud ? 0 : this.quiet + 1; if (this.quiet < 45 && this.seg.length < 900) return;
    this.seg0 = this.voicedNow() - this.v0; const s = this.seg.slice(0, this.seg.length - this.quiet + 2).map((x) => x.f); this.seg = null; this.pre = []; this.run = 0;
    if (s.length < 35 || s.length >= 890) { if (this.on.bad) this.on.bad(s.length < 35 ? 'short' : 'long'); return; }
    this.shares.push(this.seg0 / s.length); this.raw.push(s); if (this.on.sample) this.on.sample(this.raw.length); if (this.raw.length >= this.need) this.train();
  }
  voicedNow() { return this.voiced[this.now & 4095]; }
  static best(tpl, seq) { const s = new VoiceSpotter(tpl); let m = 1e9; seq.forEach((f, i) => { const v = s.step(f, i); if (v < m) m = v; }); return m; }
  train() {
    const all = this.raw.flat(), mean = new Float32Array(24), dev = new Float32Array(24); for (const f of all) for (let k = 0; k < 24; k++) mean[k] += f[k] / all.length; for (const f of all) for (let k = 0; k < 24; k++) dev[k] += (f[k] - mean[k]) ** 2 / all.length; for (let k = 0; k < 24; k++) dev[k] = Math.sqrt(dev[k]) + 1e-3;
    this.norm = (f) => { const o = new Float32Array(24); for (let k = 0; k < 24; k++) o[k] = (f[k] - mean[k]) / dev[k]; return o; };
    let T = this.raw.map((s) => s.map(this.norm)); const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    /* образец, непохожий на остальные (кашель, оговорка), выбрасываем и просим повторить */
    const cross = T.map((a, i) => med(T.filter((_, j) => j !== i).map((b) => VoiceCounter.best(a, b)))), mid = med(cross), lens = med(T.map((t) => t.length)), odd = cross.findIndex((c, i) => c > mid * 1.45 || T[i].length > lens * 1.7 || T[i].length < lens * 0.55);
    if (odd >= 0 && (this.retry = (this.retry || 0) + 1) < 4) { this.raw.splice(odd, 1); this.shares.splice(odd, 1); if (this.on.bad) this.on.bad('odd'); if (this.on.sample) this.on.sample(this.raw.length); return; }
    /* граница «свой — чужой»: между похожестью образцов друг на друга и на самих себя задом наперёд */
    const neg = med(T.map((a, i) => med(T.filter((_, j) => j !== i).map((b) => VoiceCounter.best(a, b.slice().reverse()))))); this.posS = mid; this.negS = neg; this.len = lens; this.loudShare = med(this.shares);
    this.sp = T.map((t) => new VoiceSpotter(t)); this.mem = T.map(() => []); this.low = null; this.mode = 'count'; if (this.on.ready) this.on.ready();
  }
  get limit() { const p = Math.max(this.posS, this.negS * 0.42); return Math.min(p + (this.negS - p) * this.strict, this.negS * (0.41 + this.strict * 0.73)); }
  search(r) {
    const f = this.norm(r.f), now = this.now, C = []; this.sp.forEach((s, k) => { const v = s.step(f, now), m = this.mem[k]; m.push([v, s.start, now]); if (m.length > 9) m.shift(); let b = m[0]; for (const x of m) if (x[0] < b[0]) b = x; C.push(b); });
    C.sort((x, y) => x[0] - y[0]); const v = (C[0][0] + C[1][0]) / 2, start = C[0][1], end = C[0][2]; this.score = v;
    const span = end - start, said = (this.voiced[end & 4095] - this.voiced[start & 4095]) / Math.max(1, span);
    if (v < this.limit && span > this.len * 0.5 && said > this.loudShare * 0.55 && (!this.low || v < this.low.v)) this.low = { v, end, at: now };
    if (this.low && now - this.low.at >= 14) { for (const s of this.sp) s.cut(this.low.end - 6); this.mem = this.sp.map(() => []); this.low = null; this.total++; if (this.on.count) this.on.count(this.total); }
  }
}
if (typeof module !== 'undefined') module.exports = { VoiceCounter, VoiceFeatures, VoiceSpotter };
