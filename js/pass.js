/* Сцена «Перевал»: тасбих после намаза как одна дорога.
   Спуск в долину (33) → путь вдоль реки (33) → подъём (33) → рассвет на вершине (1).
   Один зикр — один шаг. По тропе идёт огонёк: людей и животных в сцене намеренно нет. */

const PASS_LEN = 100;

const PassMath = {
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  /* плавный переход 0→1 между a и b */
  ss(a, b, v) { const x = Math.max(0, Math.min(1, (v - a) / (b - a))); return x * x * (3 - 2 * x); },
  mix: (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k],
  rgb: (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
};

/* небо по ходу пути: [шаг, верх, середина, у горизонта] */
const PASS_SKY = [
  [0, [6, 10, 28], [14, 24, 56], [36, 52, 92]],
  [33, [8, 16, 40], [20, 36, 76], [54, 74, 116]],
  [66, [20, 28, 68], [58, 58, 112], [142, 106, 138]],
  [92, [30, 44, 92], [110, 86, 134], [236, 154, 126]],
  [100, [34, 72, 122], [120, 122, 156], [255, 204, 138]]
];

class Pass {
  constructor(canvas) {
    this.cv = canvas; this.c = canvas.getContext('2d');
    this.pos = 0; this.vel = 0; this.goal = 0; this.pulse = 0; this.rise = 0; this.t = 0; this.skip = false;
    this.seed = 1; this.W = this.H = 0;
    this.buildProfile();
  }
  /* каждый день деревья и хребты стоят немного иначе */
  setDay(key) { let h = 7; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 100003; this.seed = h; }
  hash(i, salt = 0) { const x = Math.sin(i * 127.1 + salt * 311.7 + this.seed * 0.713) * 43758.5453; return x - Math.floor(x); }
  noise(x, salt) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return this.hash(i, salt) * (1 - u) + this.hash(i + 1, salt) * u; }

  /* то же без сглаживания — острые гребни гор */
  sharp(x, salt) { const i = Math.floor(x), f = x - i; return this.hash(i, salt) * (1 - f) + this.hash(i + 1, salt) * f; }

  /* высота тропы: наклон задан по участкам, высота — его сумма */
  buildProfile() {
    const { ss } = PassMath;
    this.s0 = -30; this.ds = 0.25; this.E = [];
    let e = 0;
    for (let s = this.s0; s <= 140; s += this.ds) {
      this.E.push(e);
      const slope = 10 * (1 - ss(-14, -3, s)) - 21 * ss(0, 5, s) * (1 - ss(29, 35, s)) + 26 * ss(65, 71, s) * (1 - ss(96, 100, s)) - 34 * ss(100.2, 103.5, s);
      e += slope * this.ds;
    }
    const zero = this.elev(50); this.E = this.E.map((v) => v - zero);
  }
  elev(s) {
    const x = PassMath.clamp((s - this.s0) / this.ds, 0, this.E.length - 1.001), i = Math.floor(x), f = x - i;
    return this.E[i] * (1 - f) + this.E[i + 1] * f;
  }
  resize() {
    const d = Math.min(window.devicePixelRatio || 1, 2);
    this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = Math.round(this.W * d); this.cv.height = Math.round(this.H * d);
    this.c.setTransform(d, 0, 0, d, 0, 0);
    this.ST = 40; this.cx = this.W / 2; this.ly = this.H / 2 + 44;
    this.skip = false;
  }
  set(goal, jump) {
    this.goal = goal;
    if (jump) { this.pos = goal; this.vel = 0; this.rise = goal >= PASS_LEN ? 1 : 0; }
  }
  tap() { this.pulse = 1; }

  step(dt) {
    this.t += dt;
    const k = 60, damp = 2 * Math.sqrt(k);
    for (let left = dt; left > 0; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.vel += ((this.goal - this.pos) * k - this.vel * damp) * h; this.pos += this.vel * h;
    }
    if (Math.abs(this.goal - this.pos) < 0.0005 && Math.abs(this.vel) < 0.001) { this.pos = this.goal; this.vel = 0; }
    this.pulse *= Math.exp(-dt * 3.5);
    this.rise += ((this.goal >= PASS_LEN ? 1 : 0) - this.rise) * (1 - Math.exp(-dt * 1.5));
  }

  sky() {
    const { mix } = PassMath, p = Math.min(this.pos, 96) + 4 * this.rise;
    let i = 0; while (i < PASS_SKY.length - 2 && p > PASS_SKY[i + 1][0]) i++;
    const a = PASS_SKY[i], b = PASS_SKY[i + 1], k = PassMath.clamp((p - a[0]) / (b[0] - a[0]), 0, 1);
    return [mix(a[1], b[1], k), mix(a[2], b[2], k), mix(a[3], b[3], k)];
  }

  draw() {
    /* пока человек не нажимает, рисуем вдвое реже — бережём батарею */
    const settled = this.pos === this.goal && this.pulse < 0.02 && (this.rise < 0.01 || this.rise > 0.99);
    this.skip = settled && !this.skip; if (this.skip) return;

    const { ss, mix, rgb } = PassMath, c = this.c, W = this.W, H = this.H, cx = this.cx, ly = this.ly, ST = this.ST;
    const [top, mid, low] = this.sky(), camE = this.elev(this.pos), day = ss(55, 100, this.pos), hor = H * 0.47;
    const T = REDUCED ? 0 : this.t;

    /* небо */
    let g = c.createLinearGradient(0, 0, 0, hor + 70);
    g.addColorStop(0, rgb(top)); g.addColorStop(0.55, rgb(mid)); g.addColorStop(1, rgb(low));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const night = 1 - ss(52, 88, this.pos);
    if (night > 0.01) {
      c.fillStyle = '#fff';
      for (let i = 0; i < 80; i++) {
        c.globalAlpha = night * (0.25 + 0.65 * Math.abs(Math.sin(T * (0.4 + this.hash(i, 3)) + i)));
        const r = 0.5 + this.hash(i, 4) * 0.9;
        c.beginPath(); c.arc(this.hash(i, 1) * W, this.hash(i, 2) * hor, r, 0, 7); c.fill();
      }
      c.globalAlpha = 1;
    }
    /* солнце: сначала зарево, на последнем шаге поднимается диск */
    const glow = ss(74, 99, this.pos) * 0.45 + this.rise * 0.55, sx = W * 0.72, sy = hor + 52 - this.rise * 84;
    if (glow > 0.01) {
      g = c.createRadialGradient(sx, sy, 0, sx, sy, W * 0.95);
      g.addColorStop(0, `rgba(255,226,160,${0.95 * glow})`); g.addColorStop(0.28, `rgba(255,184,112,${0.42 * glow})`); g.addColorStop(1, 'rgba(255,170,110,0)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      if (this.rise > 0.01) this.sun(sx, sy);
    }

    /* дальние хребты: чем ниже идёт тропа, тем выше горы вокруг */
    const dark = mix([7, 13, 26], [38, 42, 76], day), snow = mix([150, 172, 208], [255, 214, 196], day);
    const px = this.pos * ST;
    const ridges = [[0.03, 0.115, 165, 120, 0.5, 11, 0.8], [0.08, 0.075, 110, 92, 0.3, 12, 0.3], [0.18, 0.17, 60, 80, 0.12, 13, 0]];
    ridges.forEach(([par, vk, amp, scale, haze, salt, sn], n) => {
      const base = hor + 18 + n * 24 + camE * vk, body = mix(dark, low, haze);
      c.beginPath(); c.moveTo(0, H);
      for (let x = 0; x <= W + 6; x += 6) {
        const u = (x + px * par) / scale + 40;
        const v = this.sharp(u, salt) * 0.66 + this.sharp(u * 2.7, salt + 1) * 0.24 + this.sharp(u * 6.3, salt + 2) * 0.1;
        c.lineTo(x, base - amp * v);
      }
      c.lineTo(W, H); c.closePath();
      g = c.createLinearGradient(0, base - amp, 0, base + 30);
      g.addColorStop(0, rgb(mix(body, snow, sn))); g.addColorStop(0.5, rgb(mix(body, snow, sn * 0.12))); g.addColorStop(1, rgb(mix(body, low, 0.25)));
      c.fillStyle = g; c.fill();
    });

    /* свет солнца ложится поверх гор */
    if (this.rise > 0.01) {
      g = c.createRadialGradient(sx, sy, 0, sx, sy, W * 0.6);
      g.addColorStop(0, 'rgba(255,206,132,0)'); g.addColorStop(0.115, 'rgba(255,206,132,0)'); g.addColorStop(0.125, `rgba(255,206,132,${0.42 * this.rise})`); g.addColorStop(0.35, `rgba(255,168,96,${0.2 * this.rise})`); g.addColorStop(1, 'rgba(255,120,60,0)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }

    /* море облаков, когда тропа уже высоко */
    const high = ss(380, 760, camE);
    if (high > 0.01) {
      const cy = hor + 78;
      g = c.createLinearGradient(0, cy - 40, 0, cy + 120);
      const cloud = mix(low, [255, 255, 255], 0.35);
      g.addColorStop(0, rgb(cloud, 0)); g.addColorStop(0.4, rgb(cloud, 0.75 * high)); g.addColorStop(1, rgb(mix(cloud, dark, 0.3), 0.9 * high));
      c.fillStyle = g; c.fillRect(0, cy - 40, W, H);
      c.fillStyle = rgb(cloud, 0.22 * high);
      for (let i = 0; i < 9; i++) {
        const w = 60 + this.hash(i, 21) * 90, span = W + 300;
        const x = ((this.hash(i, 22) * span + T * (3 + i % 3) - px * 0.12) % span + span) % span - 150;
        c.beginPath(); c.ellipse(x, cy + 4 + this.hash(i, 23) * 40, w, 13, 0, 0, 7); c.fill();
      }
    }

    const sAt = (x) => this.pos + (x - cx) / ST, xOf = (s) => cx + (s - this.pos) * ST;
    const yOf = (s) => ly + camE - this.elev(s) - (this.noise(s * 0.9, 31) - 0.5) * 7;
    const from = Math.floor(sAt(-60)), to = Math.ceil(sAt(W + 60));
    const frost = ss(560, 840, camE), earth = mix(mix([13, 27, 27], [38, 60, 48], day), mix([44, 56, 84], [66, 64, 98], day), frost);

    /* ели стоят за тропой; у вершины их нет */
    for (let i = from * 2; i <= to * 2; i++) {
      const s = i / 2 + this.hash(i, 41) * 0.35, e = this.elev(s);
      const dens = e < 40 ? 0.22 : 0.72 * (1 - ss(420, 640, e));
      if (this.hash(i, 42) > dens || (s > 39 && s < 60)) continue;
      this.spruce(xOf(s), yOf(s) + 4, 32 + this.hash(i, 43) * 42, rgb(mix(dark, earth, 0.45)));
    }
    /* аул у реки */
    [[43, 1], [46.4, 0.8], [56, 0.9]].forEach(([s, k]) => { if (s > from && s < to) this.yurt(xOf(s), yOf(s) + 4, 25 * k, day); });
    /* каменные туры на 33, 66 и 99 */
    [33, 66, 99].forEach((s) => { if (s > from && s < to) this.cairn(xOf(s) + 15, yOf(s + 0.37) + 3, this.pos >= s - 0.3, day); });

    /* земля */
    c.beginPath(); c.moveTo(-10, H + 10);
    for (let x = -10; x <= W + 10; x += 8) c.lineTo(x, yOf(sAt(x)));
    c.lineTo(W + 10, H + 10); c.closePath();
    g = c.createLinearGradient(0, ly - 60, 0, H);
    g.addColorStop(0, rgb(mix(earth, low, 0.16))); g.addColorStop(0.3, rgb(earth)); g.addColorStop(0.95, rgb(mix(earth, [4, 9, 14], 0.72)));
    c.fillStyle = g; c.fill();
    /* у вершины вдоль гребня лежит снег с неровным нижним краем */
    if (frost > 0.01) {
      c.beginPath();
      for (let x = -10; x <= W + 10; x += 6) c.lineTo(x, yOf(sAt(x)) - 1);
      for (let x = W + 10; x >= -10; x -= 6) { const s = sAt(x); c.lineTo(x, yOf(s) + 2 + ss(470, 860, this.elev(s)) * (14 + this.sharp(s * 2.6, 71) * 46)); }
      c.closePath(); c.fillStyle = rgb(mix(snow, low, 0.18), 0.92 * frost); c.fill();
      c.strokeStyle = rgb(mix(earth, snow, 0.35), 0.35 * frost); c.lineWidth = 1.4;
      for (let i = from * 2; i <= to * 2; i++) {
        const s = i / 2 + this.hash(i, 72) * 0.4, x = xOf(s), y = yOf(s) + 74 + this.hash(i, 73) * 190, w = 10 + this.hash(i, 74) * 24;
        c.beginPath(); c.moveTo(x - w, y + 7); c.lineTo(x, y); c.lineTo(x + w * 0.7, y + 9); c.stroke();
      }
    }
    /* трава, внизу — тюльпаны, их цвет проступает к рассвету */
    c.lineWidth = 1.2;
    for (let i = from * 5; i <= to * 5; i++) {
      const s = i / 5 + this.hash(i, 51) * 0.2, e = this.elev(s); if (e > 520 || this.hash(i, 52) > 0.62) continue;
      const x = xOf(s), y = yOf(s) + 2 + this.hash(i, 53) * 26, h = 5 + this.hash(i, 54) * 6;
      c.strokeStyle = rgb(mix(earth, [120, 170, 120], 0.3), 0.8);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(T * 1.2 + i) * 1.4, y - h); c.stroke();
      if (e < 60 && this.hash(i, 55) < 0.3) { c.fillStyle = rgb(mix([110, 50, 58], [226, 84, 62], day)); c.beginPath(); c.ellipse(x, y - h - 2, 2, 3, 0, 0, 7); c.fill(); }
    }

    /* река в долине */
    const wy = ly + camE + 40;
    if (wy < H) this.river(wy, low, mid, T);

    /* тропа: пройденные шаги светятся, как бусины */
    for (let s = Math.max(0, from); s <= Math.min(PASS_LEN, to); s++) {
      const x = xOf(s), y = yOf(s) + 7, on = s <= this.pos + 0.05;
      if (on) { c.fillStyle = 'rgba(255,190,110,.22)'; c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); }
      c.fillStyle = on ? '#ffd79a' : 'rgba(255,255,255,.34)';
      c.beginPath(); c.ellipse(x, y, on ? 3.2 : 2.4, on ? 2.2 : 1.7, 0, 0, 7); c.fill();
    }

    /* огонёк */
    const hop = REDUCED ? 0 : Math.abs(Math.sin(Math.PI * this.pos)) * 9;
    const fy = yOf(this.pos) - 13 - hop + Math.sin(T * 2) * 1.2, R = 58 + this.pulse * 26 + this.rise * 40;
    g = c.createRadialGradient(cx, fy, 0, cx, fy, R);
    g.addColorStop(0, 'rgba(255,232,180,.95)'); g.addColorStop(0.12, 'rgba(255,200,120,.6)'); g.addColorStop(0.45, 'rgba(255,160,80,.16)'); g.addColorStop(1, 'rgba(255,150,70,0)');
    c.fillStyle = g; c.beginPath(); c.arc(cx, fy, R, 0, 7); c.fill();
    c.fillStyle = '#fffaf0'; c.beginPath(); c.arc(cx, fy, 4.6 + this.pulse * 1.6, 0, 7); c.fill();
  }

  sun(x, y) { const c = this.c; c.fillStyle = `rgba(255,240,200,${Math.min(1, this.rise * 1.6)})`; c.beginPath(); c.arc(x, y, 27, 0, 7); c.fill(); }
  spruce(x, y, h, color) {
    const c = this.c, w = h * 0.2; c.fillStyle = color;
    c.beginPath(); c.moveTo(x, y - h);
    c.lineTo(x + w * 0.55, y - h * 0.62); c.lineTo(x + w * 0.3, y - h * 0.62);
    c.lineTo(x + w * 0.85, y - h * 0.32); c.lineTo(x + w * 0.45, y - h * 0.32);
    c.lineTo(x + w, y); c.lineTo(x - w, y);
    c.lineTo(x - w * 0.45, y - h * 0.32); c.lineTo(x - w * 0.85, y - h * 0.32);
    c.lineTo(x - w * 0.3, y - h * 0.62); c.lineTo(x - w * 0.55, y - h * 0.62);
    c.closePath(); c.fill();
  }
  yurt(x, y, r, day) {
    const { mix, rgb } = PassMath, c = this.c, felt = mix([74, 84, 108], [226, 210, 196], day), h = r * 0.72;
    c.fillStyle = rgb(felt);
    c.beginPath(); c.moveTo(x - r, y); c.lineTo(x - r, y - h); c.quadraticCurveTo(x - r * 0.62, y - h * 2, x, y - h * 2.05);
    c.quadraticCurveTo(x + r * 0.62, y - h * 2, x + r, y - h); c.lineTo(x + r, y); c.closePath(); c.fill();
    c.fillStyle = rgb(mix(felt, [150, 60, 44], 0.6)); c.fillRect(x - r, y - h - 1.5, r * 2, 3);
    const g = c.createRadialGradient(x, y - h * 0.4, 0, x, y - h * 0.4, r * 1.5), a = 0.55 * (1 - day * 0.7);
    g.addColorStop(0, `rgba(255,190,100,${a})`); g.addColorStop(1, 'rgba(255,170,90,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y - h * 0.4, r * 1.5, 0, 7); c.fill();
    c.fillStyle = '#ffcf87'; c.fillRect(x - r * 0.17, y - h * 0.84, r * 0.34, h * 0.84);
  }
  cairn(x, y, lit, day) {
    const { mix, rgb } = PassMath, c = this.c, col = mix([66, 76, 96], [84, 72, 92], day);
    if (lit) {
      const g = c.createRadialGradient(x, y - 24, 0, x, y - 24, 34);
      g.addColorStop(0, 'rgba(255,200,120,.6)'); g.addColorStop(1, 'rgba(255,170,90,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y - 24, 34, 0, 7); c.fill();
    }
    [[0, -3, 11, 5], [1, -11, 8.5, 4.4], [-1, -18, 6, 3.6], [0, -24, 3.6, 2.8]].forEach(([dx, dy, a, b], i) => {
      c.fillStyle = rgb(mix(col, lit ? [255, 205, 140] : [30, 36, 50], 0.12 + i * 0.1));
      c.beginPath(); c.ellipse(x + dx, y + dy, a, b, 0, 0, 7); c.fill();
    });
  }
  river(wy, low, mid, T) {
    const { mix, rgb } = PassMath, c = this.c, W = this.W, H = this.H;
    const g = c.createLinearGradient(0, wy, 0, Math.max(wy + 1, H));
    g.addColorStop(0, rgb(mix(low, [30, 60, 90], 0.45))); g.addColorStop(1, rgb(mix(mid, [4, 14, 28], 0.72)));
    c.fillStyle = g; c.beginPath(); c.moveTo(0, H);
    for (let x = 0; x <= W + 10; x += 10) c.lineTo(x, wy + (this.noise((x + this.pos * this.ST) / 46, 61) - 0.5) * 8);
    c.lineTo(W, H); c.closePath(); c.fill();
    /* отражение огонька и блики по течению */
    for (let i = 0; i < 9; i++) {
      const y = wy + 12 + i * 13; if (y > H) break;
      const w = 5 + this.hash(i, 65) * 13 + Math.sin(T * 2 + i) * 3;
      c.fillStyle = `rgba(255,196,120,${0.34 - i * 0.033})`; c.fillRect(this.cx - w + Math.sin(T * 1.4 + i * 2) * 3, y, w * 2, 2);
    }
    for (let i = 0; i < 26; i++) {
      const y = wy + 10 + this.hash(i, 62) * (H - wy), span = W + 80;
      const x = ((this.hash(i, 63) * span - this.pos * this.ST + T * 16) % span + span) % span - 40;
      c.fillStyle = `rgba(255,255,255,${0.05 + 0.12 * Math.abs(Math.sin(T + i))})`; c.fillRect(x, y, 14 + this.hash(i, 64) * 26, 1.3);
    }
  }
}
