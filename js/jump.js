/* Прыжки от первого лица: один зикр — один прыжок. Свой маленький WebGL2-движок, без библиотек (шейдеры и волны — js/jump-gl.js).
   Модели и движение ног сделаны в Blender: tools/blender/jump_models.py → models/jump.bin.
   Каждый мир за 100 прыжков меняется к лучшему: туман рассеивается, лава остывает, ночь кончается, в пустыню приходит вода.
   Проиграть нельзя: таймера и промахов нет. */

const JUMP_LEN = 100, JUMP_D = 3.5, JUMP_EYE = 1.5, JUMP_REACH = 0.72, JUMP_ARC = 0.75, JUMP_TIME = 0.58, JUMP_HILL = -(JUMP_LEN * JUMP_D + 42);

/* цвета как на экране (sRGB); sun — сила света; a — начало пути, b — конец */
const JUMP_THEMES = {
  lotus: {
    kind: 0, plane: -0.085, half: 6.6, deep: 1.1, lip: 0.35, steep: 0.34, mount: 5, hill: 0.42, chop: 0.34, clear: 0.62, dens: 0.0095, mist: [0.34, 0.55, 0.022], wind: 1, sunDir: [0.30, 0.33, -0.89],
    pad: { m: ['pad'], s: 1.06, sy: 1.1, r: 1.10, k: 55, c: 4.2, kick: 0.62 }, land: ['drop'], dots: { n: 70, up: 1, size: 0.035, c: [0.50, 0.46, 0.28], blink: 0.6 },
    front: (p) => p * 1.2 + 6, birth: (s) => s - 12, sky: [0, 70], dead: [0.95, 1.0, 1.02, 0.62], cover: [0.24, 0.36, 0.12, 0.8], fields: 0.7,
    grass: [0.30, 0.46, 0.17], grass2: [0.44, 0.55, 0.20], soil: [0.36, 0.29, 0.20], bed: [0.46, 0.43, 0.29], rock: [0.46, 0.43, 0.39], sand: [0, 0, 0],
    a: { top: [0.30, 0.46, 0.64], mid: [0.60, 0.71, 0.78], low: [0.80, 0.84, 0.84], amb: [0.68, 0.76, 0.84], gnd: [0.36, 0.42, 0.40], sun: [1.3, 1.15, 0.95], water: [0.10, 0.31, 0.32], ridge: [0.38, 0.48, 0.52], cloud: 0.8, star: 0, aur: 0, disc: 0.25 },
    b: { top: [0.13, 0.38, 0.76], mid: [0.44, 0.69, 0.90], low: [0.95, 0.87, 0.74], amb: [0.64, 0.75, 0.90], gnd: [0.42, 0.46, 0.30], sun: [3.0, 2.35, 1.5], water: [0.07, 0.39, 0.40], ridge: [0.30, 0.44, 0.52], cloud: 0.55, star: 0, aur: 0, disc: 1 }
  },
  stones: {
    kind: 1, plane: -0.5, half: 7.6, deep: 1.0, lip: 0.5, steep: 0.62, mount: 11, hill: 0.42, chop: 0.40, clear: 0.6, dens: 0.0115, mist: [0.28, 0.5, 0.03], wind: 1, sunDir: [0.30, 0.33, -0.89],
    pad: { m: ['stone0', 'stone1', 'stone2'], s: 1.04, sy: 0.95, r: 1.2, k: 260, c: 17, kick: 0.22, vary: 0.22 }, land: ['spark', 'dust'], dots: { n: 90, up: 3, size: 0.030, c: [1, 0.42, 0.10], c2: [0.42, 0.40, 0.25], blink: 0.5 },
    front: (p) => p * 3 - 140, birth: (s) => (s + 146) / 3, sky: [44, 92], dead: [0.55, 0.42, 0.42, 0.86], cover: [0.27, 0.42, 0.13, 1], fields: 0.7,
    grass: [0.30, 0.47, 0.17], grass2: [0.47, 0.60, 0.22], soil: [0.33, 0.27, 0.21], bed: [0.42, 0.39, 0.30], rock: [0.42, 0.39, 0.37], sand: [0, 0, 0],
    a: { top: [0.07, 0.04, 0.08], mid: [0.24, 0.10, 0.11], low: [0.50, 0.20, 0.11], amb: [0.42, 0.34, 0.38], gnd: [0.50, 0.20, 0.10], sun: [0.75, 0.36, 0.20], water: [0.05, 0.26, 0.28], ridge: [0.13, 0.06, 0.08], cloud: 0.9, star: 0, aur: 0, disc: 0 },
    b: { top: [0.14, 0.38, 0.74], mid: [0.46, 0.69, 0.88], low: [0.99, 0.86, 0.68], amb: [0.62, 0.72, 0.86], gnd: [0.42, 0.44, 0.30], sun: [2.9, 2.3, 1.5], water: [0.05, 0.29, 0.30], ridge: [0.32, 0.42, 0.50], cloud: 0.55, star: 0, aur: 0, disc: 1 }
  },
  /* полярная ночь с сиянием → восход */
  ice: {
    kind: 0, plane: -0.17, half: 8.6, deep: 2.6, lip: 0.5, steep: 0.55, mount: 15, hill: 0.42, chop: 0.26, clear: 0.42, dens: 0.0100, mist: [0.30, 0.45, 0.025], wind: 0.35, sunDir: [0.24, 0.17, -0.95], snow: 1,
    pad: { m: ['floe0', 'floe1', 'floe2'], s: 1.02, sy: 0.9, r: 1.16, k: 38, c: 3.6, kick: 0.40 }, land: ['snow', 'dropS'], dots: { n: 240, up: -1.4, size: 0.030, c: [0.85, 0.90, 1.0], solid: 1, blink: 0 },
    front: () => 400, birth: () => -999, sky: [20, 90], dead: [1, 1, 1, 0], cover: [0.86, 0.91, 0.97, 1], fields: 0,
    grass: [0.84, 0.89, 0.96], grass2: [0.92, 0.95, 0.99], soil: [0.66, 0.74, 0.84], bed: [0.30, 0.42, 0.50], rock: [0.40, 0.42, 0.48], sand: [0, 0, 0],
    a: { top: [0.03, 0.06, 0.16], mid: [0.07, 0.17, 0.30], low: [0.16, 0.32, 0.42], amb: [0.38, 0.52, 0.68], gnd: [0.28, 0.40, 0.52], sun: [0.10, 0.18, 0.22], water: [0.02, 0.12, 0.20], ridge: [0.10, 0.18, 0.28], cloud: 0, star: 1.6, aur: 1, disc: 0 },
    b: { top: [0.22, 0.42, 0.74], mid: [0.62, 0.70, 0.86], low: [1.0, 0.78, 0.66], amb: [0.62, 0.70, 0.88], gnd: [0.62, 0.58, 0.64], sun: [2.7, 1.75, 1.15], water: [0.03, 0.22, 0.32], ridge: [0.44, 0.50, 0.66], cloud: 0.35, star: 0, aur: 0, disc: 1 }
  },
  /* скальные столбы над облаками: предрассветные сумерки → ясное утро */
  peaks: {
    kind: 3, plane: -7.5, half: 15, deep: 6, lip: 0, steep: 0.5, mount: 34, hill: 0.95, chop: 0, clear: 1, dens: 0.0082, mist: [1.0, 0.42, 0.5], wind: 1.3, sunDir: [0.27, 0.26, -0.93],
    pad: { m: ['pillar0', 'pillar1', 'pillar2'], s: 1.0, sy: 1, r: 1.1, k: 400, c: 30, kick: 0.05, vary: 0.55 }, land: ['dust'], dots: { n: 60, up: 0.8, size: 0.028, c: [0.45, 0.40, 0.28], blink: 0.6 },
    front: () => 400, birth: () => -999, sky: [5, 80], dead: [1, 1, 1, 0], cover: [0.32, 0.46, 0.15, 0.9], fields: 0.5,
    grass: [0.30, 0.44, 0.16], grass2: [0.46, 0.55, 0.21], soil: [0.40, 0.34, 0.27], bed: [0.4, 0.36, 0.33], rock: [0.50, 0.45, 0.41], sand: [0, 0, 0],
    a: { top: [0.10, 0.13, 0.32], mid: [0.34, 0.32, 0.54], low: [0.80, 0.54, 0.56], amb: [0.50, 0.50, 0.72], gnd: [0.44, 0.40, 0.54], sun: [1.1, 0.62, 0.50], water: [0, 0, 0], ridge: [0.27, 0.26, 0.42], cloud: 0.45, star: 0.9, aur: 0, disc: 0.4 },
    b: { top: [0.10, 0.36, 0.76], mid: [0.42, 0.67, 0.92], low: [0.98, 0.88, 0.74], amb: [0.66, 0.76, 0.94], gnd: [0.60, 0.62, 0.66], sun: [3.0, 2.45, 1.7], water: [0, 0, 0], ridge: [0.36, 0.47, 0.62], cloud: 0.5, star: 0, aur: 0, disc: 1 }
  },
  /* ночной лес со светлячками → утро */
  forest: {
    kind: 0, plane: -0.42, half: 4.1, deep: 0.62, lip: 0.55, steep: 0.22, mount: 3, hill: 0.42, chop: 0.30, clear: 0.9, dens: 0.0135, mist: [0.42, 0.7, 0.032], wind: 0.7, sunDir: [0.26, 0.40, -0.88],
    pad: { m: ['stump0', 'stump1'], s: 0.98, sy: 0.95, r: 1.2, k: 400, c: 30, kick: 0.05, vary: 0.2 }, land: ['dust', 'dropS'], dots: { n: 110, up: 0.35, size: 0.075, c: [1.0, 0.86, 0.25], c2: [0.40, 0.38, 0.22], blink: 1 },
    front: () => 400, birth: () => -999, sky: [14, 84], dead: [1, 1, 1, 0], cover: [0.24, 0.38, 0.11, 1], fields: 0.4,
    grass: [0.22, 0.36, 0.13], grass2: [0.33, 0.44, 0.15], soil: [0.29, 0.22, 0.15], bed: [0.40, 0.35, 0.25], rock: [0.36, 0.34, 0.31], sand: [0, 0, 0],
    a: { top: [0.04, 0.08, 0.17], mid: [0.09, 0.18, 0.28], low: [0.17, 0.30, 0.37], amb: [0.36, 0.48, 0.60], gnd: [0.20, 0.27, 0.28], sun: [0.40, 0.55, 0.72], water: [0.03, 0.11, 0.12], ridge: [0.06, 0.12, 0.17], cloud: 0.2, star: 1.2, aur: 0, disc: 0.12 },
    b: { top: [0.24, 0.48, 0.76], mid: [0.62, 0.76, 0.80], low: [0.98, 0.88, 0.66], amb: [0.62, 0.72, 0.76], gnd: [0.38, 0.42, 0.26], sun: [3.1, 2.4, 1.4], water: [0.05, 0.22, 0.17], ridge: [0.32, 0.45, 0.42], cloud: 0.45, star: 0, aur: 0, disc: 1 }
  },
  /* сухая пустыня → вода и пальмы */
  desert: {
    kind: 2, plane: -0.42, half: 7.4, deep: 0.9, lip: 0.6, steep: 0.30, mount: 8, hill: 0.42, chop: 0.36, clear: 0.62, dens: 0.0105, mist: [0.30, 0.5, 0.025], wind: 1, sunDir: [0.30, 0.36, -0.88],
    pad: { m: ['mesa0', 'mesa1', 'mesa2'], s: 1.0, sy: 0.95, r: 1.2, k: 400, c: 26, kick: 0.05, vary: 0.25 }, land: ['dust', 'dust'], dots: { n: 70, up: 0.7, size: 0.022, c: [0.40, 0.32, 0.20], blink: 0.4 },
    front: (p) => p * 3 - 140, birth: (s) => (s + 146) / 3, sky: [40, 92], dead: [1.25, 0.86, 0.50, 0.92], cover: [0.42, 0.50, 0.18, 0.35], fields: 0.4,
    grass: [0.42, 0.52, 0.20], grass2: [0.62, 0.60, 0.30], soil: [0.80, 0.62, 0.42], bed: [0.72, 0.60, 0.42], rock: [0.70, 0.46, 0.31], sand: [0.86, 0.64, 0.42],
    a: { top: [0.36, 0.52, 0.72], mid: [0.72, 0.72, 0.70], low: [0.94, 0.78, 0.58], amb: [0.72, 0.68, 0.66], gnd: [0.66, 0.50, 0.36], sun: [2.9, 2.15, 1.35], water: [0.05, 0.36, 0.38], ridge: [0.70, 0.50, 0.38], cloud: 0, star: 0, aur: 0, disc: 1 },
    b: { top: [0.12, 0.42, 0.78], mid: [0.46, 0.72, 0.90], low: [1.0, 0.86, 0.66], amb: [0.66, 0.74, 0.86], gnd: [0.56, 0.50, 0.36], sun: [3.0, 2.35, 1.55], water: [0.04, 0.40, 0.42], ridge: [0.62, 0.50, 0.44], cloud: 0.45, star: 0, aur: 0, disc: 1 }
  }
};

/* модель: подробная → простая, на каком расстоянии менять, докуда рисовать, материал */
const JUMP_MODELS = {
  pad: { lod: ['pad', 'padL'], d: [12], far: 100, mat: 1, w: 2 }, lily: { lod: ['pad', 'padL'], d: [6.5], far: 75, mat: 1, w: 1 },
  lotus: { lod: ['lotus', 'lotusL'], d: [11], far: 70, mat: 2, w: 1 }, koi: { lod: ['koi'], d: [], far: 26, mat: 0, w: 1, fish: 1 },
  reeds: { lod: ['reeds', 'grassL'], d: [34], far: 60, mat: 3, w: 1 }, grass: { lod: ['grass', 'grassL'], d: [15], far: 44, mat: 3, w: 1 }, fern: { lod: ['fern', 'fernL'], d: [9], far: 48, mat: 3, w: 1.5 }, mushroom: { lod: ['mushroom'], d: [], far: 18, mat: 0, w: 1 },
  oak: { lod: ['oak', 'oakM', 'oakL'], d: [19, 48], far: 150, mat: 3, w: 4 }, elm: { lod: ['elm', 'elmM', 'elmL'], d: [19, 48], far: 150, mat: 3, w: 4 }, fir: { lod: ['fir', 'firM', 'firL'], d: [13, 34], far: 150, mat: 3, w: 4 }, palm: { lod: ['palm', 'palmM'], d: [26], far: 150, mat: 3, w: 4 }
};
for (const n of ['stone0', 'stone1', 'stone2', 'rock0', 'rock1', 'mesa0', 'mesa1', 'mesa2', 'pillar0', 'pillar1', 'pillar2']) JUMP_MODELS[n] = { lod: [n, n + 'L'], d: [n.startsWith('pillar') ? 20 : 15], far: 130, mat: 4, w: n.startsWith('pillar') ? 6 : 3 };
for (const n of ['floe0', 'floe1', 'floe2']) JUMP_MODELS[n] = { lod: [n, n + 'L'], d: [15], far: 110, mat: 6, w: 2 };
for (const n of ['stump0', 'stump1']) JUMP_MODELS[n] = { lod: [n, n + 'L'], d: [11], far: 90, mat: 5, w: 2 };

class Jump {
  constructor(canvas) {
    this.cv = canvas; this.gl = null; this.theme = ''; this.day = ''; this.seed = 1; this.world = null;
    this.pos = this.goal = this.rise = this.dip = this.dipV = this.t = 0; this.skip = false;
    this.gen = 0; this.q = 1; this.slow = 0; this.level = 0; this.models = null; this.loading = null; this.bad = false; this.W = this.H = 0;
    this.sim = new Ripples(); this.py = new Float32Array(JUMP_LEN + 2); this.pv = new Float32Array(JUMP_LEN + 2); this.pt = new Float32Array((JUMP_LEN + 2) * 4); this.base = new Float32Array(JUMP_LEN + 2);
    this.bits = []; this.bitA = new Float32Array(400 * 8); this.fish = []; this.inst = new Float32Array(16 * 7000);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl = null; this.world = null; });
    canvas.addEventListener('webglcontextrestored', () => { this.world = null; if (this.init() && this.models && this.theme) this.build(); });
  }
  init() {
    if (this.gl) return true;
    const gl = this.cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl || gl.isContextLost()) return false;
    this.progs = {}; this.gl = gl; this.gen++;
    try { this.prog('mesh'); } catch (e) { this.gl = null; return false; }
    this.quad = this.vao([[0, this.buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), 2, gl.FLOAT, 8]]);
    this.dots = this.vao([[0, this.buf(new Float32Array(Array.from({ length: 240 * 4 }, () => Math.random()))), 4, gl.FLOAT, 16]]);
    this.bitB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bitB); gl.bufferData(gl.ARRAY_BUFFER, this.bitA.byteLength, gl.DYNAMIC_DRAW); this.bitV = this.vao([[0, this.bitB, 4, gl.FLOAT, 32], [1, this.bitB, 4, gl.FLOAT, 32, 16]]);
    this.instB = gl.createBuffer();
    this.tex = { det: this.texture(this.det || (this.det = JumpTex.detail())), wav: this.texture(this.wav || (this.wav = JumpTex.waves())), sim: this.floats(this.sim.N, this.sim.N, gl.RGBA16F, gl.RGBA) };
    this.ref = this.mesh = this.world = this.mapT = this.landB = this.landA = null;
    return true;
  }
  prog(name, def = '') {
    const key = name + def; if (this.progs[key]) return this.progs[key];
    const gl = this.gl, G = JUMP_GLSL, [v, f] = { mesh: [G.meshV, G.ver + def + G.head + G.meshF], depth: [G.meshV, G.none], shot: [G.meshV, G.ver + G.head + G.shotF], card: [G.cardV, G.ver + def + G.head + G.cardF], leg: [G.legV, G.ver + G.head + G.meshF], sky: [G.skyV, G.ver + def + G.head + G.skyF], plane: [G.planeV, G.ver + def + G.head + G.planeF], dot: [G.dotV, G.dotF], bit: [G.bitV, G.bitF] }[name], p = gl.createProgram();
    [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(key + ': ' + gl.getShaderInfoLog(s)); });
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(key + ': ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); }
    gl.useProgram(p); ['uDet', 'uWav', 'uMap', 'uSim', 'uRef', 'uShM', 'uShA', 'uShN'].forEach((n, i) => { if (u[n]) gl.uniform1i(u[n], i); });
    return (this.progs[key] = { p, u });
  }
  buf(data, type) { const gl = this.gl, b = gl.createBuffer(), t = type || gl.ARRAY_BUFFER; gl.bindVertexArray(null); gl.bindBuffer(t, b); gl.bufferData(t, data, gl.STATIC_DRAW); return b; }
  /* список атрибутов: [номер, буфер, чисел, тип, шаг, сдвиг, нормировать] */
  vao(list, index) {
    const gl = this.gl, a = gl.createVertexArray(); gl.bindVertexArray(a);
    for (const [loc, b, n, type, stride, off, norm] of list) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, !!norm, stride, off || 0); }
    if (index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index); gl.bindVertexArray(null); return a;
  }
  texture({ N, px }) {
    const gl = this.gl, t = gl.createTexture(), an = gl.getExtension('EXT_texture_filter_anisotropic'); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t;
  }
  floats(w, h, inner, format, data = null) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, gl.FLOAT, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t;
  }

  /* модели из Blender: заголовок JSON и упакованные числа, сразу в видеопамять */
  fetchModels(file) {
    return fetch('models/' + file).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((buf) => {
      const len = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))), at = 4 + len, out = {};
      for (const [name, e] of Object.entries(head)) {
        if (name === 'jump') { out.jump = { frames: e.frames, m: new Float32Array(buf.slice(at + e.at, at + e.at + e.frames * e.bones * 48)) }; continue; }
        out[name] = { n: e.n, scale: e.scale, ni: e.ni, pos: new Int16Array(buf, at + e.pos, e.n * 4), nor: new Int8Array(buf, at + e.nor, e.n * 4), col: new Uint8Array(buf, at + e.col, e.n * 4), idx: new Uint16Array(buf, at + e.idx, e.ni),
          extra: e.bud !== undefined ? new Int16Array(buf, at + e.bud, e.n * 4) : e.skin !== undefined ? new Uint8Array(buf, at + e.skin, e.n * 4) : null };
      }
      return out;
    });
  }
  load() {
    return this.loading || (this.loading = this.fetchModels('jump.bin').then((out) => {
      this.models = Object.assign(out, this.extra); if (this.gl && this.theme) this.build();
    }).catch(() => { this.loading = null; this.bad = true; if (this.onFail) this.onFail(); }));
  }
  /* сетка модели; копии (место, поворот, размер, оттенок) приходят из общего буфера */
  getMesh(name) {
    if (!this.mesh) this.mesh = {}; if (this.mesh[name]) return this.mesh[name];
    const gl = this.gl, M = this.models[name], leg = name === 'legs', L = [[0, this.buf(M.pos), 4, gl.SHORT, 8], [1, this.buf(M.nor), 4, gl.BYTE, 4, 0, true], [2, this.buf(M.col), 4, gl.UNSIGNED_BYTE, 4, 0, true]];
    if (M.extra) L.push([3, this.buf(M.extra), 4, leg ? gl.UNSIGNED_BYTE : gl.SHORT, leg ? 4 : 8]);
    const a = this.vao(L, this.buf(M.idx, gl.ELEMENT_ARRAY_BUFFER));
    if (!leg) { gl.bindVertexArray(a); for (let k = 4; k < 8; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribDivisor(k, 1); } gl.bindVertexArray(null); }
    return (this.mesh[name] = { a, n: M.ni, scale: M.scale, bud: !leg && M.extra ? 1 : 0 });
  }

  /* картинка для отражения нужного размера */
  target(wd, h) {
    const gl = this.gl, o = this.ref;
    if (!o || o.w !== wd || o.h !== h) {
      if (o) { gl.deleteTexture(o.t); gl.deleteRenderbuffer(o.d); gl.deleteFramebuffer(o.f); } const n = (this.ref = { w: wd, h, t: gl.createTexture(), d: gl.createRenderbuffer(), f: gl.createFramebuffer() });
      gl.bindTexture(gl.TEXTURE_2D, n.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, wd, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindRenderbuffer(gl.RENDERBUFFER, n.d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, wd, h); gl.bindFramebuffer(gl.FRAMEBUFFER, n.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, n.t, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, n.d); gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }
  /* true — сцену можно показывать; false — телефон без WebGL2 */
  open(theme, day) {
    if (this.bad) { this.bad = false; return false; }
    if (!this.init()) return false;
    if (this.theme !== theme || this.day !== day || !this.world) {
      this.theme = theme; this.day = day;
      let h = 11; for (const ch of day + theme) h = (h * 31 + ch.charCodeAt(0)) % 100003; this.seed = h; this.world = null;
      if (this.models) this.build(); else this.load();
    }
    return true;
  }
  hash(i, s = 0) { const x = Math.sin(i * 127.1 + s * 311.7 + this.seed * 0.713) * 43758.5453; return x - Math.floor(x); }
  noise(x, y, s) {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), h = (a, b) => this.hash(a + b * 57.3, s);
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  }
  pathX(s) { return 1.5 * Math.sin(s * 0.23) + 0.9 * Math.sin(s * 0.11 + 1); }
  river(z) { return this.pathX(-z / JUMP_D) * 0.7; }
  /* высота земли: русло, берег, холмы; в конце пути — зелёный холм с террасами */
  height(x, z) {
    const T = JUMP_THEMES[this.theme], { ss } = PassMath, n2 = this.noise(x * 0.3 + 9, z * 0.25 + 70, 32), n = this.noise(x * 0.09 + 50, z * 0.06 + 90, 31), u = Math.abs(x - this.river(z)) - T.half - (n2 - 0.4) * 2.4;
    let h = u < 0 ? T.plane - Math.min(T.deep * (0.8 + 0.4 * n), -u * 0.42) : T.plane + ss(0, 2.6, u) * T.lip * (0.6 + 0.8 * n) + Math.max(0, u - 1.5) * (0.06 + n * T.steep) + n2 * 0.5 * ss(1, 5, u);
    if (u > 3) h += Math.pow(this.noise(x * 0.055 + 7, z * 0.05 + 3, 35), 1.7) * T.mount * ss(3, 22, u);
    const r = Math.hypot(x, z - JUMP_HILL) + (this.noise(x * 0.16, z * 0.16, 70) - 0.5) * 5, k = 26 - r;
    if (k > -2) { const st = 1.15, q = Math.max(0, k * T.hill) / st, f = q - Math.floor(q), y = T.plane - 0.8 + (Math.floor(q) + ss(0.62, 1, f)) * st + Math.min(k, 0) * 0.5; if (y > h) h = y; }
    return h;
  }

  /* ---------- мир ---------- */
  build() {
    const gl = this.gl, T = JUMP_THEMES[this.theme], H = (i, s) => this.hash(i, s), D = JUMP_D, sets = {}, theme = this.theme, W = this.world = { sets }, trees = [];
    const add = (m, x, y, z, rot, sx, sy, o = {}) => { const c = o.c || [1, 1, 1]; (sets[m] || (sets[m] = [])).push([x, y, z, rot, sx, sy, o.b ?? -999, H(x * 3.1 + z, 99), c[0], c[1], c[2], H(z * 1.7 + x, 98), 0, 0, o.pad ?? -1, 0]); };
    const pinks = [[1, 0.86, 0.84], [0.97, 0.33, 0.50], [0.90, 0.42, 0.66], [1, 0.80, 0.34]], shadeOf = (i, s, k = 0.3) => { const v = 1 - k / 2 + H(i, s) * k; return [v * (0.94 + H(i, s + 1) * 0.14), v, v * (0.9 + H(i, s + 2) * 0.15)]; };
    const tree = (m, x, y, z, k, i, o = {}) => { add(m, x, y, z, H(i, 46) * 6.28, k, k * (0.92 + H(i, 47) * 0.28), { c: shadeOf(i, 44, 0.4), ...o }); trees.push([x, z, k, m === 'palm' ? 0.5 : 1]); };
    const blossom = (i) => { const v = 0.9 + H(i, 48) * 0.3; return [2.9 * v, 1.05 * v, 3.1 * v]; };
    /* опоры */
    for (let i = -1; i <= JUMP_LEN; i++) {
      const P = T.pad, last = i === JUMP_LEN, k = last ? 1.6 : 1, x = this.pathX(i), z = -i * D; if (i >= 0) this.base[i] = i && P.vary ? (H(i, 5) - 0.5) * P.vary : 0;
      add(P.m[Math.floor(H(i, 2) * P.m.length)], x, i < 0 ? 0 : this.base[i], z, H(i, 3) * 6.28, (P.s + H(i, 1) * 0.12) * k, P.sy, { pad: Math.max(i, -1), c: shadeOf(i, 6, 0.2) });
      if (theme === 'peaks' || theme === 'stones') for (let q = 0; q < 5; q++) { const a = H(i * 7 + q, 7) * 6.28, r = (0.80 + H(i * 7 + q, 8) * 0.18) * k; if (Math.cos(a) * 0.9 > 0.2 || theme === 'peaks') add('grass', x + Math.cos(a) * r, (i < 0 ? 0 : this.base[i]) - 0.02, z + Math.sin(a) * r, a, 0.5, 0.35 + H(i * 7 + q, 9) * 0.35, { b: T.birth(i), c: shadeOf(i * 7 + q, 10) }); }
      if (theme === 'forest' && H(i, 11) < 0.55) { const a = H(i, 12) * 6.28; add('mushroom', x + Math.cos(a) * 1.0, this.base[Math.max(i, 0)] - 0.09, z + Math.sin(a) * 1.0, a, 0.55, 0.6, { c: H(i, 13) < 0.5 ? [1, 1, 1] : [0.8, 1.5, 1.6] }); }
    }
    const spot = (i, n, near, far, pow = 1.4) => { const s = (i / n) * 106 - 2, side = H(i, 10) < 0.5 ? -1 : 1, z = -s * D - H(i, 12) * 2; return [this.pathX(-z / D) + side * (near + H(i, 11) ** pow * (far - near)), z, s, side]; };
    const bank = (i, n, wide, seed) => { const s = (i / n) * 104 - 2, side = H(i, seed) < 0.5 ? -1 : 1, z = -s * D - H(i, seed + 1) * 3; return [this.river(z) + side * (T.half - 1.4 + H(i, seed + 2) ** 1.5 * wide), z, s]; };
    const wet = (x, z) => this.height(x, z) < T.plane - 0.08, H2 = (i, s, a, b) => a + H(i, s) * (b - a);
    /* рядом с дорогой, на воде */
    const lotusAt = (i, x, y, z, b) => { const r = H2(i, 16, 0.32, 0.56); add('lily', x, y - 0.02, z, H(i, 15) * 6.28, r * 1.5, 0.8, { b, c: shadeOf(i, 20) }); add('lotus', x, y + 0.02, z, H(i, 18) * 6.28, r, r, { b, c: pinks[Math.floor(H(i, 17) * 4)] }); };
    if (theme === 'lotus') for (let i = 0; i < 430; i++) { const [x, z, s] = spot(i, 430, 1.9, 7.5); if (!wet(x, z)) continue; if (H(i, 13) < 0.42) add('lily', x, -0.03, z, H(i, 15) * 6.28, H2(i, 14, 0.28, 0.8), 0.8, { c: shadeOf(i, 20) }); else lotusAt(i, x, -0.02, z, T.birth(s)); }
    if (theme === 'stones' || theme === 'desert') for (let i = 0; i < 260; i++) {
      const [x, z, s] = spot(i, 260, 2.1, 8), k = H(i, 13), P = T.plane; if (!wet(x, z)) continue;
      if (k < 0.45) { const r = H2(i, 14, 0.2, 0.75); add(theme === 'desert' && k < 0.2 ? 'mesa' + (i % 3) : 'rock' + (i % 2), x, P - 0.05 + (k < 0.2 && theme === 'desert' ? r * 0.3 : 0), z, H(i, 15) * 6.28, r, r * H2(i, 18, 0.5, 1.1), { c: theme === 'desert' && k >= 0.2 ? [1.7, 1.05, 0.62] : shadeOf(i, 20) }); }
      else if (k < 0.85) lotusAt(i, x, P + 0.05, z, T.birth(s));
    }
    if (theme === 'ice') for (let i = 0; i < 230; i++) { const [x, z] = spot(i, 230, 2.3, 9), r = H2(i, 14, 0.15, 0.95) ** 1.4; if (wet(x, z)) add('floe' + (i % 3), x, -0.03 - 0.13 * (1 - r), z, H(i, 15) * 6.28, r, r * 0.8 + 0.1, {}); }
    if (theme === 'forest') for (let i = 0; i < 210; i++) { const [x, z] = spot(i, 210, 1.8, 5), k = H(i, 13), P = T.plane; if (!wet(x, z)) continue; if (k < 0.45) { const r = H2(i, 14, 0.12, 0.42); add('rock' + (i % 2), x, P - 0.02, z, H(i, 15) * 6.28, r, r * 0.8, { c: shadeOf(i, 20) }); } else if (k < 0.65) add('lily', x, P + 0.04, z, H(i, 15) * 6.28, H2(i, 14, 0.18, 0.4), 0.7, { c: [0.8, 0.85, 0.8] }); }
    /* столбы-соседи с деревьями */
    if (theme === 'peaks') for (let i = 0; i < 120; i++) {
      const [x, z] = spot(i, 120, 5, 17, 1), k = H2(i, 14, 0.8, 2.6), y = H2(i, 16, -4.2, 2.6) - (k > 1.8 ? 0.5 : 0); add('pillar' + (i % 3), x, y, z, H(i, 15) * 6.28, k, 1.1, { c: shadeOf(i, 20, 0.25) });
      if (k > 1.25) { tree(H(i, 17) < 0.55 ? 'fir' : 'elm', x + (H(i, 18) - 0.5) * k * 0.6, y - 0.05, z, 0.45 + k * 0.28, i + 700, H(i, 19) < 0.2 ? { c: blossom(i) } : {}); }
      for (let q = 0; q < 4 * k; q++) { const a = H(i * 9 + q, 21) * 6.28, r = H(i * 9 + q, 22) ** 0.5 * k * 0.95; add('grass', x + Math.cos(a) * r, y - 0.03, z + Math.sin(a) * r, a, 0.9, 0.9, { c: shadeOf(i * 9 + q, 23) }); }
    }
    /* берег: трава, камыш, папоротник, камни */
    const B = { lotus: [[0.70, 'grass'], [0.78, 'fern'], [0.93, 'reeds'], [1, 'rock']], stones: [[0.66, 'grass'], [0.72, 'fern'], [0.84, 'reeds'], [1, 'rock']], ice: [[0.07, 'rock']], forest: [[0.44, 'grass'], [0.80, 'fern'], [0.87, 'reeds'], [0.95, 'mushroom'], [1, 'rock']], desert: [[0.55, 'grass'], [0.76, 'reeds'], [0.88, 'fern'], [1, 'rock']], peaks: [] }[theme];
    if (B.length) for (let i = 0; i < 3600; i++) {
      const [x, z, s] = bank(i, 3600, 13, 60), k = H(i, 63), t = B.find((q) => k < q[0]); if (!t) continue; const y = this.height(x, z) - 0.03, P = T.plane, m = t[1], b = T.birth(s); if (z < JUMP_HILL + 30) continue;
      if (m === 'reeds') { if (y > P + 0.25 || y < P - 0.4) continue; add('reeds', x, y - 0.05, z, H(i, 64) * 6.28, H2(i, 65, 0.8, 1.3), H2(i, 66, 0.8, 1.35), { b, c: shadeOf(i, 67) }); }
      else if (m === 'rock') { if (k < 0.955 && theme !== 'ice') continue; const r = H2(i, 65, 0.15, 0.7) ** 1.3 + 0.1; add('rock' + (i % 2), x, y, z, H(i, 64) * 6.28, r, r * 0.8, { c: theme === 'desert' ? [1.7, 1.05, 0.62] : shadeOf(i, 67) }); }
      else if (y > P + 0.03) add(m, x, y, z, H(i, 64) * 6.28, m === 'mushroom' ? 0.9 : H2(i, 65, 0.8, 1.5), m === 'mushroom' ? 0.9 : H2(i, 66, 0.7, 1.4), { b, c: shadeOf(i, 67, 0.4) });
    }
    /* деревья */
    const kinds = { lotus: ['oak', 'elm'], stones: ['oak', 'elm'], ice: ['fir'], forest: ['fir', 'fir', 'elm'], desert: ['palm'], peaks: ['fir'] }[theme], many = { forest: 900, ice: 620, desert: 230, peaks: 0 }[theme] ?? 640, close = theme === 'forest' ? 1.0 : 1.8;
    for (let i = 0; i < many; i++) {
      const s = (i / many) * 118 - 3, side = H(i, 40) < 0.5 ? -1 : 1, z = -s * D - H(i, 42) * 3, x = this.river(z) + side * (T.half + close + H(i, 41) ** 1.3 * 26), y = this.height(x, z) - 0.08; if (y < T.plane + 0.05 || z < JUMP_HILL + 30) continue;
      const m = kinds[Math.floor(H(i, 49) * kinds.length)], pink = (theme === 'lotus' || theme === 'stones') && H(i, 45) < 0.2;
      /* каждое третье — куст: крона у самой земли */
      if ((m === 'oak' || m === 'elm') && H(i, 50) < 0.38) { const k = H2(i, 43, 0.4, 0.85); add(m, x, y - (m === 'oak' ? 1.55 : 1.95) * k, z, H(i, 46) * 6.28, k, k, { b: T.birth(s), c: pink ? blossom(i) : shadeOf(i, 44, 0.4) }); trees.push([x, z, k, 0.4]); continue; }
      tree(m, x, y, z, H2(i, 43, 0.95, 1.75) * (theme === 'forest' ? 1.45 : m === 'fir' ? 1.35 : 1.5), i, { b: T.birth(s), ...(pink ? { c: blossom(i) } : {}) });
    }
    /* холм в конце пути */
    for (let i = 0; i < 90; i++) {
      const a = H(i, 81) * 6.2832, r = 4 + H(i, 80) ** 0.7 * 19, x = Math.cos(a) * r, z = JUMP_HILL + Math.sin(a) * r, y = this.height(x, z) - 0.05; if (y < T.plane + 0.6) continue;
      const m = kinds[i % kinds.length], late = T.birth(0) > -900 && theme !== 'lotus' ? 88 + H(i, 84) * 6 : -999;
      if (i < 46) tree(m, x, y, z, H2(i, 82, 0.8, 1.5), i + 500, { b: late, ...(theme !== 'ice' && theme !== 'desert' && H(i, 45) < 0.42 ? { c: blossom(i) } : {}) }); else add('grass', x, y, z, a, 1.6, 1.2, { b: late, c: theme === 'ice' ? [2, 2, 2] : shadeOf(i, 67) });
    }
    if (theme === 'ice') delete sets.grass;
    for (const k of Object.keys(sets)) { const a = sets[k].sort((p, q) => q[2] - p[2]), f = new Float32Array(a.length * 16); a.forEach((v, i) => f.set(v, i * 16)); sets[k] = { f, n: a.length }; }
    /* карта земли для воды и теней: высота и тень от деревьев */
    const MW = 128, ML = 640, x0 = -48, z0 = JUMP_HILL - 40, sx = 96 / MW, sz = (20 - z0) / ML, map = new Float32Array(MW * ML * 2);
    for (let j = 0; j < ML; j++) for (let i = 0; i < MW; i++) { const o = (j * MW + i) * 2; map[o] = this.height(x0 + (i + 0.5) * sx, z0 + (j + 0.5) * sz); map[o + 1] = 1; }
    const sl = Math.hypot(T.sunDir[0], T.sunDir[2]);
    for (const [tx, tz, k, d] of trees) for (let q = 0; q < 4; q++) {
      const L = k * (0.2 + q * 1.15), cx = tx - (T.sunDir[0] / sl) * L, cz = tz - (T.sunDir[2] / sl) * L, r = k * (q ? 0.95 : 0.55), am = (q ? 0.42 : 0.3) * d;
      for (let j = Math.max(0, Math.floor((cz - r * 1.8 - z0) / sz)); j <= Math.min(ML - 1, (cz + r * 1.8 - z0) / sz); j++) for (let i = Math.max(0, Math.floor((cx - r * 1.8 - x0) / sx)); i <= Math.min(MW - 1, (cx + r * 1.8 - x0) / sx); i++) { const e = ((x0 + (i + 0.5) * sx - cx) ** 2 + (z0 + (j + 0.5) * sz - cz) ** 2) / (r * r); map[(j * MW + i) * 2 + 1] *= 1 - am * Math.exp(-e); }
    }
    if (this.mapT) gl.deleteTexture(this.mapT); this.mapT = this.floats(MW, ML, gl.RG16F, gl.RG, map); W.map = [x0, z0, 96, 20 - z0];
    /* сетка земли */
    const lat = [0, 1.6, 3.1, 4.1, 5, 5.8, 6.6, 7.4, 8.2, 9.1, 10.1, 11.3, 12.8, 14.6, 16.8, 19.5, 23, 27, 32, 38, 46], L = [...lat.slice(1).reverse().map((v) => -v), ...lat], C = L.length, row = 1.25, rows = Math.ceil((18 - z0) / row), v = new Float32Array((rows + 1) * C * 9), ix = new Uint32Array(rows * (C - 1) * 6);
    for (let j = 0, o = 0; j <= rows; j++) for (let i = 0; i < C; i++, o += 9) {
      const z = 18 - j * row, x = this.river(z) + L[i], h = this.height(x, z), e = 0.35, dx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e), dz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz), r = Math.hypot(x, z - JUMP_HILL);
      v[o] = x; v[o + 1] = h; v[o + 2] = z; v[o + 3] = -dx / l; v[o + 4] = 1 / l; v[o + 5] = -dz / l; v[o + 6] = Math.floor(Math.max(0, (26 - r) * T.hill) / 1.15) * 0.5 + 0.1; v[o + 7] = r < 27 ? 1 : 0;
    }
    for (let j = 0, k = 0; j < rows; j++) for (let i = 0; i < C - 1; i++) { const a = j * C + i, b = a + 1, c = a + C, d = c + 1; ix[k++] = a; ix[k++] = b; ix[k++] = d; ix[k++] = a; ix[k++] = d; ix[k++] = c; }
    if (this.landB) { this.landB.forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(this.landA); } this.landB = [this.buf(v), this.buf(ix, gl.ELEMENT_ARRAY_BUFFER)];
    W.land = { a: this.landA = this.vao([[0, this.landB[0], 3, gl.FLOAT, 36], [1, this.landB[0], 3, gl.FLOAT, 36, 12], [2, this.landB[0], 3, gl.FLOAT, 36, 24]], this.landB[1]), row: (C - 1) * 6, rows, step: row };
    /* карпы */
    this.fish = theme === 'lotus' ? Array.from({ length: 7 }, (_, i) => ({ x: (H(i, 90) - 0.5) * 6, z: -2 - H(i, 91) * 12, a: H(i, 92) * 6.28, v: 0.4, k: 0.8 + H(i, 93) * 0.7, s: i })) : [];
    this.lin(T); this.py.set(this.base); this.pv.fill(0); this.pt.fill(0); this.bits = []; this.sim.reset(this.pathX(this.pos), -this.pos * D - 4.5); this.skip = false;
    this.prog('leg'); this.prog('sky'); this.prog('plane', `#define KIND ${T.kind}\n`); this.prog('dot'); this.prog('bit');
  }
  /* цвета темы → линейный свет (один раз) */
  lin(T) {
    if (T.ok) return; const g = (c) => c.map((v, i) => (i < 3 ? Math.pow(v, 2.2) : v));
    for (const k of ['grass', 'grass2', 'soil', 'bed', 'rock', 'sand', 'cover']) T[k] = g(T[k]);
    for (const e of [T.a, T.b]) for (const k of ['top', 'mid', 'low', 'amb', 'gnd', 'water', 'ridge']) e[k] = g(e[k]);
    const l = Math.hypot(...T.sunDir); T.sunDir = T.sunDir.map((v) => v / l); T.ok = true;
  }

  /* ---------- движение ---------- */
  resize() {
    const d = Math.min(window.devicePixelRatio || 1, 2) * this.q;
    this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = Math.round(this.W * d); this.cv.height = Math.round(this.H * d); this.skip = false;
  }
  set(goal, jump) {
    if (jump || goal < this.pos) { this.pos = goal; this.rise = goal >= JUMP_LEN ? 1 : 0; this.dip = this.dipV = 0; this.pv.fill(0); this.pt.fill(0); this.py.set(this.base); this.bits = []; this.sim.reset(this.pathX(goal), -goal * JUMP_D - 4.5); }
    this.goal = goal; this.skip = false;
  }
  tap() {}
  watery(z) { const T = JUMP_THEMES[this.theme]; return T.kind === 0 || (T.kind < 3 && (T.front(this.pos) + this.rise * 70) * JUMP_D + z > 6); }
  bit(x, y, z, vx, vy, vz, life, size, type) { if (this.bits.length < 160) this.bits.push({ x, y, z, vx, vy, vz, life, max: life, size, type }); }
  /* приземление: опора проседает, вода расходится кругами, летят капли, снег, пыль или искры */
  touch(i) {
    const T = JUMP_THEMES[this.theme], P = T.pad, x = this.pathX(i), z = -i * JUMP_D, y = this.base[i], R = Math.random, wet = this.watery(z);
    this.dipV = 1.5; this.pv[i] -= P.kick; this.pt[i * 4 + 2] -= (R() - 0.5) * P.kick * 0.5; this.pt[i * 4 + 3] += P.kick * 0.28;
    for (const kind of T.land) {
      if (kind.startsWith('drop') && wet) for (let k = 0, n = kind === 'drop' ? 38 : 16; k < n; k++) { const a = R() * 6.28, r = P.r * (0.98 + R() * 0.08), v = 0.5 + R() * 1.2; this.bit(x + Math.cos(a) * r, T.plane + 0.03, z + Math.sin(a) * r, Math.cos(a) * v, 0.9 + R() * R() * 2.4, Math.sin(a) * v, 2, 0.014 + R() * R() * 0.040, 0); }
      if (kind === 'dust' || kind === 'snow') for (let k = 0; k < 9; k++) { const a = R() * 6.28, v = 0.5 + R() * 0.6; this.bit(x + Math.cos(a) * 0.25, y + 0.05, z + Math.sin(a) * 0.25, Math.cos(a) * v, 0.15 + R() * 0.35, Math.sin(a) * v, 0.5 + R() * 0.5, 0.13 + R() * 0.12, 1); }
      if (kind === 'spark' && !wet) for (let k = 0; k < 20; k++) { const a = R() * 6.28, v = 0.5 + R() * 1.3; this.bit(x + Math.cos(a) * P.r, T.plane + 0.05, z + Math.sin(a) * P.r, Math.cos(a) * v, 1.2 + R() * 2.2, Math.sin(a) * v, 0.7 + R() * 0.6, 0.012 + R() * 0.016, 2); }
    }
    if (wet) this.sim.ring(x, z, P.r + 0.22, 0.15, P.k < 100 ? 0.042 : 0.020);
    for (const q of this.fish) { const d = Math.hypot(q.x - x, q.z - z); if (d < 3.2) { q.v = 2.4; q.a = Math.atan2(q.x - x, -(q.z - z)); } }
    if (this.onLand) this.onLand(this.theme, wet);
  }
  step(dt) {
    this.t += dt; if (!this.world) { this.pos = this.goal; return; }
    const T = JUMP_THEMES[this.theme], P = T.pad, D = JUMP_D;
    if (this.pos < this.goal) {
      /* если нажимают быстрее прыжка, прыжки ускоряются и не копятся */
      const was = Math.floor(this.pos + 1e-6); if (this.pos - was < 1e-6) { this.pv[was] -= P.kick * 0.7; this.pt[was * 4 + 3] -= P.kick * 0.2; }
      this.pos = Math.min(this.goal, this.pos + (dt / JUMP_TIME) * (1 + 1.3 * Math.max(0, this.goal - this.pos - 1)));
      const now = Math.floor(this.pos + 1e-6); if (now > was) this.touch(now);
    }
    const i0 = Math.max(0, Math.floor(this.pos) - 2), i1 = Math.min(JUMP_LEN, i0 + 6), gx = this.pathX(this.pos), gz = -this.pos * D, sim = this.sim, wet = this.watery(gz - 4), float = P.k < 100;
    if (wet) sim.move(gx, gz - 4.5);
    for (let left = Math.min(dt, 0.05); left > 0; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240); this.dipV += (-this.dip * 150 - this.dipV * 13) * h; this.dip += this.dipV * h;
      for (let i = i0; i <= i1; i++) {
        /* опора на пружине; лист и льдину качает волна у краёв */
        const x = this.pathX(i), z = -i * D, r = P.r * 1.15, o = i * 4, a = float ? sim.at(x + r, z) : 0, b = float ? sim.at(x - r, z) : 0, c = float ? sim.at(x, z + r) : 0, d = float ? sim.at(x, z - r) : 0, t = this.pt;
        this.pv[i] += ((this.base[i] + (a + b + c + d) * 0.22 - this.py[i]) * P.k - this.pv[i] * P.c) * h; this.py[i] += this.pv[i] * h;
        t[o + 2] += (((a - b) / (2 * r) * 0.8 - t[o]) * P.k * 1.2 - t[o + 2] * P.c) * h; t[o] += t[o + 2] * h; t[o + 3] += (((c - d) / (2 * r) * 0.8 - t[o + 1]) * P.k * 1.2 - t[o + 3] * P.c) * h; t[o + 1] += t[o + 3] * h;
      }
    }
    if (wet) { const pads = []; for (let i = i0; i <= i1; i++) pads.push([this.pathX(i), -i * D, P.r, float ? this.py[i] - this.base[i] : 0, this.pt[i * 4], this.pt[i * 4 + 1]]); sim.step(dt, pads); }
    for (const b of this.bits) {
      b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.type === 1) { const k = Math.exp(-dt * 3); b.vx *= k; b.vy *= k; b.vz *= k; b.size += dt * 0.30; } else { b.vy -= 7.5 * dt; if (b.y < T.plane && b.vy < 0) { if (b.type === 0) sim.drop(b.x, b.z, 0.13, -b.size * 0.5); b.life = 0; } }
    }
    this.bits = this.bits.filter((b) => b.life > 0);
    for (const q of this.fish) {
      q.v += (0.45 - q.v) * (1 - Math.exp(-dt * 1.2)); q.a += Math.sin(this.t * 0.5 + q.s * 2.1) * dt * 0.7; const far = q.x - this.river(q.z); if (Math.abs(far) > 4) q.a += Math.sin(Math.atan2(-far, 0.6) - q.a) * dt * 2;
      q.x += Math.sin(q.a) * q.v * dt; q.z -= Math.cos(q.a) * q.v * dt; if (q.z > gz + 2 || q.z < gz - 26) { q.z = gz - 9 - Math.random() * 12; q.x = this.river(q.z) + (Math.random() - 0.5) * 6; }
    }
    this.rise += ((this.pos >= JUMP_LEN ? 1 : 0) - this.rise) * (1 - Math.exp(-dt * 1.3));
    this.pace(dt);
  }
  pace(dt) {
    /* телефон не успевает — упрощаем картинку, а не плавность: чёткость, отражения, снова чёткость */
    this.slow = this.slow * 0.97 + (dt > 0.026 ? 1 : 0) * 0.03;
    if (this.slow > 0.6 && this.level < 5 && this.t > 2) { this.level++; this.slow = 0; if (this.level !== 3) { this.q *= 0.82; this.resize(); } }
  }

  /* ---------- кадр ---------- */
  /* собрать видимые копии: near — простые модели и короче (для отражения) */
  collect(cam, F, R, th, p, mirror, out) {
    const A = this.inst, { ss } = PassMath, T = JUMP_THEMES[this.theme], less = this.level > 1 ? 0.7 : 1, fly = this.rise;
    const put = (name, def, f, n) => {
      const far = Math.min(def.far * (fly > 0.02 ? 1.6 : 1), mirror ? 70 : 400) * less, L = def.lod.length, lists = [[], [], []];
      let lo = 0, hi = n; const zmax = cam[2] + def.w; while (lo < hi) { const m = (lo + hi) >> 1; if (f[m * 16 + 2] > zmax) lo = m + 1; else hi = m; }
      for (let i = lo; i < n; i++) {
        const o = i * 16, dx = f[o] - cam[0], dy = f[o + 1] - cam[1], dz = f[o + 2] - cam[2]; if (-dz > far) break;
        const depth = dx * F[0] + dy * F[1] + dz * F[2], side = Math.abs(dx * R[0] + dz * R[2]), w = def.w * Math.max(1, f[o + 4]); if (depth < -w || side > Math.max(depth, 0) * th + w * 1.25) continue;
        if (f[o + 6] > -900 && p <= f[o + 6]) continue; const d = Math.hypot(dx, dy, dz) / Math.max(0.6, Math.min(1.5, f[o + 4])); let l = 0; while (l < L - 1 && d > def.d[l]) l++; if (mirror && l < L - 1) l++; lists[l].push(o);
      }
      for (let l = 0; l < L; l++) {
        const q = lists[l]; if (!q.length) continue; const at = this.ni; if (at + q.length > 6990) return;
        for (const o of q) {
          const k = this.ni++ * 16; for (let e = 0; e < 16; e++) A[k + e] = f[o + e]; const b = f[o + 6], pad = f[o + 14]; A[k + 6] = b < -900 ? 1 : ss(b, b + 4, p);
          if (pad >= 0) { A[k + 1] = Math.max(this.py[pad], this.base[pad] - 0.045); const lim = (v) => Math.max(-0.035, Math.min(0.035, v)); A[k + 12] = lim(this.pt[pad * 4]); A[k + 13] = lim(this.pt[pad * 4 + 1]); }
          else if (T.kind === 0 && T.pad.k < 100 && def.mat !== 3 && A[k + 1] > T.plane - 0.2 && A[k + 1] < T.plane + 0.2) { const h = this.sim.at(f[o], f[o + 2]); A[k + 1] += h; }
        }
        out.push({ m: this.getMesh(def.lod[l]), mat: def.mat, at, n: q.length, fish: def.fish || 0 });
      }
    };
    for (const name of Object.keys(this.world.sets)) put(name, JUMP_MODELS[name], this.world.sets[name].f, this.world.sets[name].n);
    if (this.fish.length && !mirror) { const f = new Float32Array(this.fish.length * 16), T0 = T.plane - 0.24; this.fish.slice().sort((a, b) => b.z - a.z).forEach((q, i) => f.set([q.x, T0 - (q.s % 3) * 0.07, q.z, -q.a, q.k, q.k, -999, q.s * 0.13, 1, 1, 1, 0, 0, 0, -1, 0], i * 16)); put('koi', JUMP_MODELS.koi, f, this.fish.length); }
  }

  draw() {
    if (!this.gl || !this.world || !this.W) return;
    const settled = this.pos === this.goal && Math.abs(this.dip) < 0.002 && !this.bits.length && this.sim.energy < 0.002 && (this.rise < 0.01 || this.rise > 0.99);
    this.skip = settled && !this.skip; if (this.skip) return;

    const gl = this.gl, T = JUMP_THEMES[this.theme], { ss, mix } = PassMath, D = JUMP_D, sun = T.sunDir;
    const i = Math.floor(this.pos + 1e-6), f = Math.max(0, this.pos - i), e = f * f * (3 - 2 * f), s = i + e, arc = 4 * f * (1 - f), calm = REDUCED ? 0.25 : 1;
    const fly = ss(0, 1, this.rise) * calm, p = this.pos + this.rise * 4;
    const life = ss(T.sky[0], T.sky[1], this.pos), A = T.a, B = T.b, L = (k) => mix(A[k], B[k], life), N = (k) => A[k] + (B[k] - A[k]) * life;

    const yaw = Math.atan2(this.pathX(s + 0.7) - this.pathX(s - 0.7), 1.4 * D) * 0.8, lean = REDUCED ? 0 : Math.sin(Math.PI * Math.min(1, f / 0.7)), crouch = REDUCED || f > 0.18 ? 0 : Math.sin(Math.PI * f / 0.18),
      pitch = -0.34 + (arc * 0.05 - ss(0.55, 1, f) * (1 - ss(0.97, 1, f)) * 0.07) * calm - this.dip * 0.35 * calm - fly * 0.06;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), gx = this.pathX(s), gz = -s * D, ground = this.py[i] + ((this.py[Math.min(JUMP_LEN, i + 1)] ?? 0) - this.py[i]) * e;
    /* в толчке корпус обгоняет ноги — иначе кажется, что человек падает назад */
    const reach = JUMP_REACH - lean * 0.2, cam = [gx - sy * reach, JUMP_EYE + ground - this.dip * 0.9 * calm - crouch * 0.07 + arc * JUMP_ARC * calm + fly * 13, gz + cy * reach + fly * 9];
    const F = [sy * Math.cos(pitch), Math.sin(pitch), -cy * Math.cos(pitch)], R = [cy, 0, sy], U = [-sy * Math.sin(pitch), Math.cos(pitch), cy * Math.sin(pitch)];
    const asp = this.W / this.H, tv = (asp > 0.8 ? 0.72 : 0.9) + arc * 0.04 * calm, th = tv * asp, near = 0.05, far = 320, za = (far + near) / (near - far), zb = (2 * far * near) / (near - far);
    const dot = (a) => a[0] * cam[0] + a[1] * cam[1] + a[2] * cam[2], r = -dot(R), u = -dot(U), w = dot(F);
    const VP = new Float32Array([
      R[0] / th, U[0] / tv, -F[0] * za, F[0], R[1] / th, U[1] / tv, -F[1] * za, F[1], R[2] / th, U[2] / tv, -F[2] * za, F[2], r / th, u / tv, w * za + zb, -w]);
    const front = (T.front(this.pos) + this.rise * 70) * D, legs = this.rise < 0.02, wet = this.watery(gz - 2), mirror = wet && this.level < 3;

    /* кости ног: кадр анимации из Blender; каждый второй прыжок — с другой ноги (зеркально) */
    const foot = new Float32Array(8), uM = new Float32Array(16), J = this.models.jump, bones = this.bones || (this.bones = new Float32Array(96));
    if (legs) {
      const t = REDUCED ? 0 : f * (J.frames - 1), a = Math.min(J.frames - 2, Math.floor(t)), k = t - a, side = i % 2 ? -1 : 1;
      for (let n = 0; n < 6; n++) for (let c = 0; c < 4; c++) { for (let d = 0; d < 3; d++) { const o = n * 12 + c * 3 + d; bones[n * 16 + c * 4 + d] = J.m[a * 72 + o] * (1 - k) + J.m[(a + 1) * 72 + o] * k; } bones[n * 16 + c * 4 + 3] = c === 3 ? 1 : 0; }
      uM.set([cy * side, 0, sy * side, 0, 0, 1, 0, 0, -sy, 0, cy, 0, gx, ground + arc * JUMP_ARC * calm, gz, 1]);
      for (let n = 0; n < 2; n++) { const b = n * 48 + 32, x = n ? 0.17 : -0.17, z = -0.10, v = [0, 1, 2].map((d) => bones[b + d] * x + bones[b + 8 + d] * z + bones[b + 12 + d]); for (let d = 0; d < 3; d++) foot[n * 4 + d] = uM[d] * v[0] + uM[4 + d] * v[1] + uM[8 + d] * v[2] + uM[12 + d]; foot[n * 4 + 3] = 1; }
    }

    /* что видно: для кадра и для отражения; всё одним куском в видеопамять */
    const list = [], back = [], flip = [cam[0], 2 * T.plane - cam[1], cam[2]]; this.ni = 0;
    this.collect(cam, F, R, th, p, false, list); if (mirror) this.collect(cam, F, R, th, p, true, back);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, this.instB); gl.bufferData(gl.ARRAY_BUFFER, this.inst.subarray(0, this.ni * 16), gl.STREAM_DRAW);

    const bindT = (k, t) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t); };
    bindT(3, this.tex.sim); if (wet) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.sim.N, this.sim.N, gl.RGBA, gl.FLOAT, this.sim.pack()); else this.sim.energy = 0;
    bindT(0, this.tex.det); bindT(1, this.tex.wav); bindT(2, this.mapT); bindT(4, null);

    const low = L('low'), C = { uSunC: L('sun'), uAmb: L('amb'), uGnd: L('gnd'), uMid: L('mid'), uTop: L('top'), uWater: L('water') }, W = this.world;
    const use = (P, vp, eye, pass) => {
      const q = P.u; gl.useProgram(P.p); gl.uniformMatrix4fv(q.uVP, false, vp); gl.uniform3fv(q.uCam, eye); gl.uniform3fv(q.uSun, sun); for (const k in C) if (q[k]) gl.uniform3fv(q[k], C[k]); gl.uniform3fv(q.uFog, low);
      gl.uniform4f(q.uMist, T.mist[0] * (T.kind === 3 ? 1 : 1 - life * 0.6), T.mist[1], T.mist[2], 0); gl.uniform1f(q.uDens, T.dens * (1 - fly * 0.45) * (1.25 - life * 0.35)); gl.uniform1f(q.uPlane, T.plane); gl.uniform1f(q.uT, this.t); gl.uniform1f(q.uPass, pass); gl.uniform1f(q.uFront, front); gl.uniform4fv(q.uMapB, W.map);
      if (q.uFoot) gl.uniform4fv(q.uFoot, foot); return q;
    };
    const solid = (vp, eye, pass, items) => {
      const setup = (P) => {
        const q = use(P, vp, eye, pass); gl.uniform4fv(q.uDead, T.dead); gl.uniform4fv(q.uCover, T.cover); gl.uniform1f(q.uCovL, T.snow || 0); gl.uniform1f(q.uField, T.fields); gl.uniform1f(q.uClip, pass); gl.uniform1f(q.uLava, T.kind === 1 ? 1 : 0);
        gl.uniform3fv(q.uGrass, T.grass); gl.uniform3fv(q.uGrass2, T.grass2); gl.uniform3fv(q.uSoil, T.soil); gl.uniform3fv(q.uBed, T.bed); gl.uniform3fv(q.uRock, T.rock); return q;
      };
      if (legs) { const q = setup(this.prog('leg')), m = this.getMesh('legs'); gl.uniform1i(q.uMat, 8); gl.uniform1f(q.uScale, m.scale); gl.uniformMatrix4fv(q.uM, false, uM); gl.uniformMatrix4fv(q.uB, false, bones); gl.bindVertexArray(m.a); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); }
      const q = setup(this.prog('mesh')); gl.bindBuffer(gl.ARRAY_BUFFER, this.instB); gl.uniform1f(q.uWind, T.wind);
      for (const g of items) {
        gl.uniform1i(q.uMat, g.mat); gl.uniform1f(q.uScale, g.m.scale); gl.uniform1f(q.uBud, g.m.bud); gl.uniform1f(q.uFish, g.fish); gl.bindVertexArray(g.m.a);
        for (let k = 0; k < 4; k++) gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, 64, g.at * 64 + k * 16); gl.drawElementsInstanced(gl.TRIANGLES, g.m.n, gl.UNSIGNED_SHORT, 0, g.n);
      }
      /* земля */
      gl.uniform1i(q.uMat, 7); gl.uniform1f(q.uScale, 1); gl.uniform1f(q.uBud, 0); gl.uniform1f(q.uWind, 0); gl.uniform1f(q.uFish, 0); gl.bindVertexArray(W.land.a);
      gl.vertexAttrib4f(3, 0, 0, 0, 0); gl.vertexAttrib4f(4, 0, 0, 0, 0); gl.vertexAttrib4f(5, 1, 1, 1, 0); gl.vertexAttrib4f(6, 1, 1, 1, 1); gl.vertexAttrib4f(7, 0, 0, 0, 0);
      const a = Math.max(0, Math.floor((18 - cam[2] - 3) / W.land.step)), b = Math.min(W.land.rows, Math.ceil((18 - cam[2] + (pass ? 80 : 170)) / W.land.step)); if (b > a) gl.drawElements(gl.TRIANGLES, (b - a) * W.land.row, gl.UNSIGNED_INT, a * W.land.row * 4);
    };
    const sky = (vp, eye, pass, f3, u3) => {
      const q = use(this.prog('sky'), vp, eye, pass); gl.uniform3fv(q.uF, f3); gl.uniform3fv(q.uR, R); gl.uniform3fv(q.uU, u3); gl.uniform2f(q.uTan, th, tv); const c = L('ridge'), sc = C.uSunC; gl.uniform4f(q.uRidge, c[0], c[1], c[2], T.kind === 3 ? 0.34 : 0.26); gl.uniform1f(q.uSnow, T.snow || (T.kind === 3 ? 0.7 : 0));
      gl.uniform1f(q.uCloud, N('cloud')); gl.uniform1f(q.uStar, Math.max(0, N('star') * (1 - life))); gl.uniform1f(q.uAur, N('aur')); gl.uniform1f(q.uDisc, N('disc')); gl.uniform3f(q.uCloudC, C.uAmb[0] * 0.8 + sc[0] * 0.24, C.uAmb[1] * 0.8 + sc[1] * 0.24, C.uAmb[2] * 0.8 + sc[2] * 0.24);
      gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthFunc(gl.LESS);
    };
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);

    /* отражение: тот же мир вверх ногами в маленькую картинку */
    if (mirror) {
      const h = Math.round(Math.min(this.cv.height * 0.5, this.level > 1 ? 420 : 720)), wd = Math.round((h * this.cv.width) / this.cv.height);
      this.target(wd, h);
      const V = new Float32Array(VP); for (let k = 0; k < 4; k++) { V[12 + k] += 2 * T.plane * VP[4 + k]; V[4 + k] = -VP[4 + k]; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.ref.f); gl.viewport(0, 0, this.ref.w, this.ref.h); gl.clear(gl.DEPTH_BUFFER_BIT);
      solid(V, flip, 1, back); sky(V, flip, 1, [F[0], -F[1], F[2]], [U[0], -U[1], U[2]]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clear(gl.DEPTH_BUFFER_BIT);
    solid(VP, cam, 0, list); sky(VP, cam, 0, F, U);

    /* вода, лава, песок или облака */
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    let q = use(this.prog('plane', `#define KIND ${T.kind}\n`), VP, cam, 0); if (mirror) bindT(4, this.ref.t);
    gl.uniform4f(q.uSimB, this.sim.ox * 0.1, this.sim.oz * 0.1, 16, wet ? 1 : 0); gl.uniform3fv(q.uSand, T.sand); gl.uniform2f(q.uRes, this.cv.width, this.cv.height); gl.uniform2f(q.uRx, R[0], R[2]); gl.uniform2f(q.uFx, sy, -cy); gl.uniform1f(q.uHasRef, mirror ? 1 : 0); gl.uniform1f(q.uChop, T.chop); gl.uniform1f(q.uClear, T.clear);
    gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); bindT(4, null);

    /* брызги */
    if (this.bits.length) {
      const b = this.bitA; this.bits.forEach((v, k) => b.set([v.x, v.y, v.z, v.size, Math.min(1, (v.life / v.max) * (v.type === 1 ? 0.45 : 3)), v.type, 0, 0], k * 8)); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, this.bitB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, b, 0, this.bits.length * 8);
      const P = this.prog('bit'), g = (c) => c.map((v) => Math.min(1, Math.pow(v, 0.4545))), l = [0, 1, 2].map((k) => C.uAmb[k] * 0.9 + C.uSunC[k] * 0.35); gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, VP); gl.uniform1f(P.u.uPx, this.cv.height / tv);
      const tint = T.snow || T.kind === 3 ? [0.95, 0.97, 1] : T.soil; gl.uniform3fv(P.u.uPuff, g(l.map((v, k) => v * tint[k]))); gl.uniform3fv(P.u.uDrop, g(low.map((v, k) => v * 0.6 + C.uMid[k] * 0.4))); gl.bindVertexArray(this.bitV); gl.drawArrays(gl.POINTS, 0, this.bits.length);
    }
    /* искры, пыльца, снег, светлячки */
    const O = T.dots, P = this.prog('dot'); q = P.u; gl.useProgram(P.p); gl.uniformMatrix4fv(q.uVP, false, VP); gl.uniform3fv(q.uCam, cam); gl.uniform1f(q.uT, this.t); gl.uniform1f(q.uPx, this.cv.height * O.size); gl.uniform1f(q.uUp, O.c2 && life > 0.5 ? 1 : O.up); gl.uniform1f(q.uBlink, O.blink); gl.uniform1f(q.uSolid, O.solid || 0); gl.uniform3fv(q.uC, O.c2 ? mix(O.c, O.c2, life) : O.c);
    gl.bindVertexArray(this.dots); gl.drawArrays(gl.POINTS, 0, O.n); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    this.tris = list.reduce((a, g) => a + (g.m.n / 3) * g.n, 0); this.tris2 = back.reduce((a, g) => a + (g.m.n / 3) * g.n, 0);
  }
}
