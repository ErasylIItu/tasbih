/* Тасбих — логика приложения. Всё хранится на телефоне (localStorage), регистрации нет. */

const $ = (s) => document.querySelector(s);
const KEY = 'tasbih.v1';
const ICON = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z"/><path d="M15.5 9a4 4 0 010 6"/><path d="M18 6.5a7.5 7.5 0 010 11"/>',
  mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  reset: '<path d="M4 12a8 8 0 108-8 8.2 8.2 0 00-5.8 2.5L4 9"/><path d="M4 4v5h5"/>',
  goal: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0112 0v5.5l1.5 2h-15l1.5-2z"/><path d="M10 20.5a2.2 2.2 0 004 0"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  cal: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M12 13v4M10 15h4"/>'
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- хранилище ---------- */
const store = Object.assign(
  { lang: 'ru', sound: true, days: {}, total: 0, sessions: 0, counts: {}, targets: {}, reminders: ['08:00', '20:00'], hintSeen: 0, garden: 0,
    plan: [['istighfar', 100], ['salawat', 100], ['subhan', 100], ['hamd', 100], ['tahlil', 100]], planDay: '', planDone: {} },
  (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })()
);
let saveTimer = 0;
function save(now) {
  clearTimeout(saveTimer);
  const write = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} };
  now ? write() : (saveTimer = setTimeout(write, 500));
}
window.addEventListener('pagehide', () => save(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); });

const L = () => UI[store.lang];
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function addCount(n) { const k = dayKey(); store.days[k] = (store.days[k] || 0) + n; store.total += n; save(); }
function lastDays(n) {
  const out = []; const d = new Date();
  for (let i = n - 1; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i); out.push({ date: x, n: store.days[dayKey(x)] || 0 }); }
  return out;
}
function streak() {
  let s = 0; const d = new Date();
  for (let i = 0; i < 3650; i++) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i);
    if (store.days[dayKey(x)] > 0) s++; else if (i > 0) break;
  }
  return s;
}
const fmt = (n) => n >= 10000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1).replace('.0', '') + 'k' : String(n);

/* ---------- навигация ---------- */
const CARD_BG = { garden: 'garden.jpg', pass: 'alpine', jumpLotus: 'lotus.jpg', jumpStones: 'stones.jpg', jumpIce: 'ice.jpg', jumpPeaks: 'peaks.jpg', jumpForest: 'wood.jpg', jumpDesert: 'oasis.jpg', prayer: 'mosque', zikr: 'forest', salawat: 'dusk', istighfar: 'falls', morning: 'dawn', evening: 'desert' };
const CARD_AR = { garden: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ', pass: 'سُبْحَانَ اللَّهِ', jumpLotus: 'الْحَمْدُ لِلَّهِ', jumpStones: 'أَسْتَغْفِرُ اللَّهَ', jumpIce: 'اللَّهُ أَكْبَرُ', jumpPeaks: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ', jumpForest: 'لَا إِلَٰهَ إِلَّا اللَّهُ', jumpDesert: 'صَلَاة', prayer: 'سُبْحَانَ اللَّهِ', zikr: 'ذِكْر', salawat: 'صَلَاة', istighfar: 'اِسْتِغْفَار', morning: 'الصَّبَاح', evening: 'الْمَسَاء' };

function go(hash) { location.hash = hash; }
function back() { if (history.length > 1 && sessionStorage.getItem('nav')) history.back(); else go('#home'); }
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  if (id !== 'counter') { clearStepTimers(); stopLoop(); releaseWake(); }
}
let shownDay = dayKey();
function route() {
  shownDay = dayKey();
  const h = location.hash.replace(/^#/, '') || 'home', p = h.split('/');
  document.documentElement.lang = store.lang === 'kz' ? 'kk' : 'ru';
  document.title = L().app;
  $('#sheet').hidden = true;
  if (p[0] === 'seq' && SEQ[p[1]]) return openSeq(p[1]);
  if (p[0] === 'one' && LISTS[p[1]] && Z[p[2]]) return openOne(p[1], p[2]);
  if (p[0] === 'list' && LISTS[p[1]]) return renderList(p[1]);
  if (p[0] === 'prayer') return renderPrayer();
  if (p[0] === 'plan') return p[1] === 'add' ? renderPlanAdd() : renderPlan();
  if (p[0] === 'task' && planItem(p[1])) return openTask(p[1]);
  if (p[0] === 'remind') return renderRemind();
  renderHome();
}
window.addEventListener('hashchange', () => { sessionStorage.setItem('nav', '1'); route(); });
/* приложение вернули на экран уже в другой день: обновляем статистику и план */
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && shownDay !== dayKey() && /^#?(home|plan|task\/.*)?$/.test(location.hash)) route();
});

/* ---------- главная ---------- */
function renderHome() {
  const t = L(), today = store.days[dayKey()] || 0, week = lastDays(7), max = Math.max(1, ...week.map((d) => d.n));
  const weekSum = week.reduce((a, d) => a + d.n, 0);
  const ps = planStats();
  const card = (id, href, wide, sub) => `
    <button class="card${wide ? ' wide' : ''}${id.startsWith('jump') ? ' live' : ''}" type="button" data-go="${href}" style="background-image:url(img/bg/${CARD_BG[id].includes('.') ? CARD_BG[id] : CARD_BG[id] + '.webp'})">
      <span class="card-ar" lang="ar" dir="rtl" aria-hidden="true">${CARD_AR[id]}</span>
      <h2>${t[id]}</h2>${sub ? `<p>${sub}</p>` : ''}
    </button>`;
  $('#home').innerHTML = `<div class="wrap">
    <header class="topbar">
      <div class="brand"><h1>${t.app}</h1><p>${t.tagline}</p></div>
      <div class="seg" role="group" aria-label="Язык / Тіл">
        <button type="button" data-lang="ru" aria-pressed="${store.lang === 'ru'}">РУС</button>
        <button type="button" data-lang="kz" aria-pressed="${store.lang === 'kz'}">ҚАЗ</button>
      </div>
    </header>
    <div class="nudge${ps.all ? ' ok' : ''}"><span><b>${ps.all ? t.planAllDone : t.plan}</b><small>${ps.done} / ${ps.total} ${t.planOf}</small><i class="pbar"><i style="width:${ps.pct}%"></i></i></span><button class="btn" type="button" data-go="#plan">${ps.all ? t.open : ps.any ? t.contShort : t.start}</button></div>
    <section class="stat" aria-label="${t.stats}">
      <div class="stat-row">
        <div class="stat-cell main"><strong>${fmt(today)}</strong><span>${t.today}</span></div>
        <div class="stat-cell"><strong>${fmt(weekSum)}</strong><span>${t.week}</span></div>
        <div class="stat-cell"><strong>${streak()}</strong><span>${t.streak}</span></div>
        <div class="stat-cell"><strong>${fmt(store.total)}</strong><span>${t.total}</span></div>
      </div>
      <div class="bars" aria-hidden="true">
        ${week.map((d, i) => `<div class="bar${i === 6 ? ' today' : ''}"><i style="height:${Math.round((d.n / max) * 100)}%"></i><span>${t.days[d.date.getDay()]}</span></div>`).join('')}
      </div>
    </section>
    <h2 class="sec">${t.live}</h2>
    <nav class="grid" style="margin-bottom:16px">
      ${card('garden', '#seq/garden', true, t.gardenSub)}${['jumpLotus', 'jumpForest', 'jumpIce', 'jumpPeaks', 'jumpStones', 'jumpDesert'].map((id) => card(id, '#seq/' + id, false, t[id + 'Sub'])).join('')}${card('pass', '#seq/prayerPass', true, t.passSub)}
    </nav>
    <nav class="grid">
      ${card('prayer', '#prayer', true, t.prayerSub)}
      ${card('zikr', '#list/zikr')}${card('salawat', '#list/salawat')}
      ${card('istighfar', '#list/istighfar')}${card('morning', '#seq/morning')}
      ${card('evening', '#seq/evening')}
    </nav>
    <button class="row-btn" type="button" data-go="#remind">${icon('bell')}<div><b>${t.reminders}</b><small>${store.reminders.join(' · ') || t.remindersSub}</small></div>${icon('next')}</button>
    <button class="row-btn" type="button" id="homeSound" aria-pressed="${store.sound}">${icon(store.sound ? 'sound' : 'mute')}<div><b>${t.sound}</b><small>${store.sound ? 'On' : 'Off'}</small></div></button>
    <p class="note">v13</p>  </div>`;
  show('home');
}

document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]'); if (g) { Sound.unlock(); return go(g.dataset.go); }
  const l = e.target.closest('[data-lang]'); if (l) { store.lang = l.dataset.lang; save(true); return route(); }
  if (e.target.closest('#homeSound')) { store.sound = !store.sound; Sound.on = store.sound; save(true); Sound.unlock(); Sound.click(); return renderHome(); }
  if (e.target.closest('[data-back]')) return back();
});

function pageHead(title) {
  return `<header class="topbar"><button class="icon-btn" type="button" data-back aria-label="${L().back}">${icon('back')}</button><h1>${title}</h1></header>`;
}

/* ---------- выбор «После намаза» ---------- */
function renderPrayer() {
  const t = L();
  const opt = (seq, title, sub, bg) => `
    <button class="card wide" type="button" data-go="#seq/${seq}" style="background-image:url(img/bg/${bg}.webp)">
      <h2>${title}</h2><p>${sub}</p>
    </button>`;
  $('#list').innerHTML = `<div class="wrap">${pageHead(t.prayer)}
    <div class="grid">${opt('prayerShort', t.short, t.shortSub, 'sea')}${opt('prayerFull', t.full, t.fullSub, 'aurora')}${opt('prayerPass', t.pass, t.passSub, 'alpine')}</div></div>`;
  show('list'); $('#list').scrollTop = 0;
}

/* ---------- список зикров ---------- */
function renderList(cat) {
  const t = L(), lang = store.lang;
  $('#list').innerHTML = `<div class="wrap">${pageHead(t[cat])}<div class="zlist">
    ${LISTS[cat].map(([k, def]) => {
      const z = Z[k], goal = store.targets[k] ?? def, cur = store.counts[k] || 0;
      return `<button class="zitem" type="button" data-go="#one/${cat}/${k}">
        <p class="ar" lang="ar" dir="rtl">${z.ar}</p>
        <div class="zmeta"><b>${esc(z.t.kz)}</b><span>${cur ? cur + ' / ' : ''}${goal > 0 ? goal : '∞'}</span></div>
        <small>${esc(z.m[lang])}</small>
      </button>`;
    }).join('')}</div></div>`;
  show('list'); $('#list').scrollTop = 0;
}

/* ---------- счётчик ---------- */
const beads = new Beads($('#beads'));
const fx = new Fx($('#fx'));
const pass = new Pass($('#pass')), jump = new Jump($('#jump'));
jump.onLand = (theme, wet) => Sound.land(theme, wet);
/* финиковый сад рисует тот же движок */
const garden = new Garden(jump);
garden.onGrow = (i) => Sound.land('garden', i);
garden.onFail = () => { if (S.live === garden) route(); };
/* модели не скачались (нет сети) — открываем тот же счёт с чётками */
jump.onFail = () => { if (S.live === jump) route(); };
window.addEventListener('load', () => setTimeout(() => garden.load(), 1500));
/* сцена, которая рисует себя сама, или null — обычные чётки с фоном */
function liveScene(name) {
  if (name === 'pass') { pass.setDay(dayKey()); return pass; }
  if (name === 'garden') return garden.open() ? garden : null;
  if (JUMP_THEMES[name]) return jump.open(name, dayKey()) ? jump : null;
  return null;
}
/* шагов дороги пройдено: все прошлые этапы плюс текущий счёт */
const passPos = () => S.id === 'garden' ? store.garden : S.steps.slice(0, S.idx).reduce((a, s) => a + s.n, 0) + S.count;
const S = { kind: '', id: '', cat: '', steps: [], idx: 0, count: 0, target: 0, locked: false, groups: 1 };
/* отложенные действия шага (переход, завершение, смена текста): отменяются при уходе, сбросе и новом шаге */
let stepTimers = [];
function later(fn, ms) { stepTimers.push(setTimeout(fn, ms)); }
function clearStepTimers() { stepTimers.forEach(clearTimeout); stepTimers = []; }
let bgFlip = false, raf = 0, lastT = 0, wake = null;

function loop(ts) {
  const dt = Math.min(0.05, (ts - lastT) / 1000 || 0.016); lastT = ts;
  if (S.live) { S.live.step(dt); S.live.draw(); } else { beads.step(dt); beads.draw(); fx.frame(dt); }
  raf = requestAnimationFrame(loop);
}
function startLoop() { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(loop); } }
function stopLoop() { cancelAnimationFrame(raf); raf = 0; }
async function keepAwake() { try { if (navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) {} }
function releaseWake() { try { wake && wake.release(); } catch (e) {} wake = null; }
document.addEventListener('visibilitychange', () => {
  if (!$('#counter').classList.contains('active')) return;
  if (document.hidden) stopLoop(); else { startLoop(); keepAwake(); }
});
window.addEventListener('resize', () => { if ($('#counter').classList.contains('active')) { if (S.live) S.live.resize(); else { beads.resize(); fx.resize(); fx.setScene(S.scene); } fitText(); } });

function setBg(scene) {
  const a = $('#bgA'), b = $('#bgB'), on = bgFlip ? a : b, off = bgFlip ? b : a;
  on.style.backgroundImage = `url(img/bg/${scene}.webp)`;
  on.classList.add('on'); off.classList.remove('on'); bgFlip = !bgFlip;
  S.scene = scene; fx.setScene(scene);
}
function sizeClass(ar) { const n = ar.replace(/[ً-ْٰۖ-ۭ]/g, '').length; return n <= 22 ? 's1' : n <= 62 ? 's2' : n <= 130 ? 's3' : 's4'; }

function paintStep(animate) {
  clearStepTimers();
  const t = L(), lang = store.lang, st = S.steps[S.idx], z = Z[st.key], box = $('#cText');
  const fill = () => {
    $('#cAr').textContent = z.ar; $('#cTr').textContent = z.t.kz; $('#cMn').textContent = z.m[lang];
    box.className = 'c-text ' + sizeClass(z.ar); box.scrollTop = 0; fitText();
  };
  if (animate) { box.classList.add('out'); later(fill, 300); } else fill();
  if (S.live) S.live.set(passPos(), !animate); else if (S.scene !== st.scene || !animate) setBg(st.scene);
  S.target = st.n;
  beads.set(S.count, S.target, true);
  if (S.kind === 'seq') {
    const title = S.live === pass ? t.passSteps[st.g - 1] : S.id.startsWith('prayer') ? t.prayer : t[S.id];
    $('#cLabel').textContent = S.groups > 1 ? `${title} · ${st.g} ${t.of} ${S.groups}` : title;
    $('#cDots').innerHTML = Array.from({ length: S.groups }, (_, i) => `<i class="${i + 1 < st.g ? 'done' : i + 1 === st.g ? 'cur' : ''}"></i>`).join('');
  } else { $('#cLabel').textContent = S.kind === 'task' ? t.plan : t[S.cat]; $('#cDots').innerHTML = ''; }
  $('#cRing').classList.remove('done');
  paintCount();
}
function paintCount() {
  const c = $('#cCount'), n = S.count, tg = S.target;
  c.textContent = n; c.className = n > 9999 ? 'huge' : n > 999 ? 'big' : '';
  $('#cTarget').textContent = tg > 0 ? `/ ${tg}` : '∞';
  const p = tg > 0 ? Math.min(1, n / tg) : (n % 33) / 33;
  $('#ringFg').style.strokeDashoffset = 289.03 * (1 - p);
  $('#ringDot').style.transform = `rotate(${p * 360}deg)`;
  $('#ringDot').style.opacity = p > 0 ? 1 : 0;
}
function paintChrome() {
  const t = L();
  $('#btnBack').innerHTML = icon('back'); $('#btnBack').setAttribute('aria-label', t.back);
  $('#btnReset').innerHTML = icon('reset'); $('#btnReset').setAttribute('aria-label', t.reset);
  $('#btnGoal').innerHTML = icon('goal'); $('#btnGoal').setAttribute('aria-label', t.goal);
  $('#btnGoal').hidden = S.kind !== 'one';
  $('#btnSound').innerHTML = icon(store.sound ? 'sound' : 'mute'); $('#btnSound').setAttribute('aria-label', t.sound); $('#btnSound').setAttribute('aria-pressed', store.sound);
  $('#tapZone').setAttribute('aria-label', '+1');
  $('#cHint').textContent = t.hint; $('#cHint').classList.toggle('hide', store.hintSeen >= 12);
  $('#doneTl').textContent = t.accepted;
}
function enterCounter() {
  $('#cDone').hidden = true; S.locked = false;
  S.live = liveScene(S.steps[0].scene);
  /* нет WebGL — тот же счёт на обычном фоне с чётками */
  if (!S.live) S.steps.forEach((s) => { if (JUMP_THEMES[s.scene] || s.scene === 'garden') s.scene = { garden: 'orchard', lotus: 'sea', stones: 'dusk', ice: 'aurora', peaks: 'alpine', forest: 'forest', desert: 'desert' }[s.scene]; });
  const cl = $('#counter').classList; cl.toggle('live', !!S.live); cl.toggle('pass', S.live === pass); cl.toggle('jump', S.live === jump || S.live === garden); cl.toggle('garden', S.live === garden);
  show('counter');
  if (S.live) S.live.resize(); else { beads.resize(); fx.resize(); }
  paintChrome(); paintStep(false); startLoop(); keepAwake();
}
function openSeq(id) {
  const steps = SEQ[id].map(([key, n, scene, g]) => ({ key, n, scene, g }));
  Object.assign(S, { kind: 'seq', id, cat: '', steps, idx: 0, count: 0, groups: steps[steps.length - 1].g, scene: '' });
  enterCounter();
}
function openOne(cat, key) {
  const def = LISTS[cat].find((x) => x[0] === key) || [key, 33, 'forest'];
  const n = store.targets[key] ?? def[1];
  let count = store.counts[key] || 0; if (n > 0 && count >= n) count = 0;
  Object.assign(S, { kind: 'one', id: key, cat, steps: [{ key, n, scene: def[2], g: 1 }], idx: 0, count, groups: 1, scene: '' });
  enterCounter();
}

function tap() {
  if (S.locked || !$('#cDone').hidden) return;
  Sound.unlock();
  S.count++; addCount(1);
  if (S.kind === 'one') store.counts[S.id] = S.count;
  if (S.id === 'garden') store.garden++;
  if (S.kind === 'task') store.planDone[S.id] = S.count;
  if (S.live) { S.live.set(passPos()); S.live.tap(); } else { beads.set(S.count, S.target); beads.tap(); }
  if (S.live !== jump && S.live !== garden) Sound.click(); haptic(10);
  const plus = $('#cPlus'); plus.classList.remove('go'); void plus.offsetWidth; plus.classList.add('go');
  const ring = $('#cRing'); ring.classList.add('bump'); setTimeout(() => ring.classList.remove('bump'), 120);
  paintCount();
  if (store.hintSeen < 12 && ++store.hintSeen >= 12) $('#cHint').classList.add('hide');
  if (S.target > 0 && S.count >= S.target) {
    S.locked = true; ring.classList.add('done'); haptic([30, 50, 30]);
    const last = S.idx >= S.steps.length - 1;
    last ? Sound.finish() : Sound.chime(); if (last && S.live === garden) garden.finale();
    later(last ? finish : nextStep, last ? (S.live ? 4600 : 1100) : 850);
  } else if (S.target <= 0 && S.count % 33 === 0) { Sound.chime(); haptic([30, 50, 30]); }
}
function nextStep() {
  S.idx++; S.count = 0; paintStep(true);
  later(() => { $('#cText').classList.remove('out'); S.locked = false; }, 340);
}
function finish() {
  const t = L(), seq = S.kind === 'seq', task = S.kind === 'task';
  if (seq && S.id.startsWith('prayer')) store.sessions++;
  if (S.kind === 'one') store.counts[S.id] = 0;
  save(true);
  $('#doneTitle').textContent = seq && S.id.startsWith('prayer') ? t.doneTitle : t.doneZikr;
  $('#doneNote').hidden = S.id !== 'garden'; $('#doneNote').innerHTML = `${esc(t.gardenHadith)}<small>${t.gardenSrc}</small>`;
  if (task) {
    const nx = store.plan.find(([k, n]) => (store.planDone[k] || 0) < n);
    $('#doneTitle').textContent = nx ? t.doneZikr : t.planAllDone;
    $('#doneBtns').innerHTML = `${nx ? `<button class="btn" type="button" data-done="next" data-key="${nx[0]}">${t.nextTask}</button>` : ''}
      <button class="btn ghost" type="button" data-done="plan">${t.toPlan}</button>
      <button class="btn ghost" type="button" data-done="home">${t.home}</button>`;
    $('#cDone').hidden = false; $('#doneBtns button').focus({ preventScroll: true }); return;
  }
  $('#doneBtns').innerHTML = `<button class="btn" type="button" data-done="again">${t.again}</button>
    ${seq ? '' : `<button class="btn ghost" type="button" data-done="cont">${t.cont}</button>`}
    <button class="btn ghost" type="button" data-done="home">${t.home}</button>`;
  $('#cDone').hidden = false;
  $('#doneBtns button').focus({ preventScroll: true });
}
$('#doneBtns').addEventListener('click', (e) => {
  const a = e.target.closest('[data-done]'); if (!a) return;
  const act = a.dataset.done;
  if (act === 'home') return go('#home');
  if (act === 'plan') return location.replace('#plan');
  if (act === 'next') return location.replace('#task/' + a.dataset.key);
  $('#cDone').hidden = true; S.locked = false;
  if (act === 'again') { S.idx = 0; S.count = 0; if (S.kind === 'one') store.counts[S.id] = 0; paintStep(false); }
  if (act === 'cont') { S.count = S.target; S.steps[0].n = 0; store.targets[S.id] = 0; store.counts[S.id] = S.count; save(true); paintStep(false); }
});

$('#tapZone').addEventListener('pointerdown', (e) => { e.preventDefault(); tap(); });
$('#tapZone').addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) tap(); } });
$('#tapZone').addEventListener('contextmenu', (e) => e.preventDefault());
$('#btnBack').addEventListener('click', () => { save(true); back(); });
$('#btnSound').addEventListener('click', () => { store.sound = !store.sound; Sound.on = store.sound; save(true); Sound.unlock(); Sound.click(); paintChrome(); });
$('#btnReset').addEventListener('click', () => {
  if (S.kind === 'seq') { S.idx = 0; S.count = 0; S.locked = false; paintStep(false); }
  else { clearStepTimers(); S.count = 0; if (S.kind === 'task') store.planDone[S.id] = 0; else store.counts[S.id] = 0; save(true); S.locked = false; beads.set(0, S.target); paintCount(); $('#cRing').classList.remove('done'); }
});

/* ---------- выбор цели ---------- */
let goalPick = 33, goalOpts = [33, 99, 100, 1000, 0], goalSave = null;
function openGoal(value, opts, onSave) {
  const t = L(); goalPick = value; goalOpts = opts; goalSave = onSave;
  $('#sheetTitle').textContent = t.goal; $('#goalCustomLabel').textContent = t.custom;
  $('#sheetCancel').textContent = t.cancel; $('#sheetSave').textContent = t.save;
  $('#goalCustom').value = goalOpts.includes(goalPick) ? '' : goalPick;
  paintChips(); $('#sheet').hidden = false;
}
function paintChips() {
  $('#goalChips').innerHTML = goalOpts.map((n) => `<button type="button" data-n="${n}" aria-pressed="${goalPick === n}">${n || '∞ ' + L().noLimit}</button>`).join('');
}
$('#btnGoal').addEventListener('click', () => openGoal(S.target, [33, 99, 100, 1000, 0], (n) => {
  store.targets[S.id] = n; S.steps[0].n = n; S.target = n;
  if (n > 0 && S.count >= n) { S.count = 0; store.counts[S.id] = 0; }
  save(true); S.locked = false; paintStep(false);
}));
$('#goalChips').addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) { goalPick = +b.dataset.n; $('#goalCustom').value = ''; paintChips(); } });
$('#goalCustom').addEventListener('input', (e) => { const v = Math.floor(+e.target.value); if (v > 0) { goalPick = Math.min(100000, v); paintChips(); } });
$('#sheetCancel').addEventListener('click', () => { $('#sheet').hidden = true; });
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') $('#sheet').hidden = true; });
$('#sheetSave').addEventListener('click', () => { $('#sheet').hidden = true; if (goalSave) goalSave(goalPick); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('#sheet').hidden) $('#sheet').hidden = true; } });

/* ---------- напоминания (через календарь телефона) ---------- */
function renderRemind() {
  const t = L();
  $('#remind').innerHTML = `<div class="wrap">${pageHead(t.reminders)}
    <div class="panel">
      <p>${t.remText}</p>
      <div class="times">${store.reminders.map((v, i) => `
        <div class="time-row"><input type="time" value="${v}" data-i="${i}" aria-label="${t.reminders} ${i + 1}">
        <button class="icon-btn" type="button" data-del="${i}" aria-label="${t.remDel}">${icon('trash')}</button></div>`).join('')}</div>
      <button class="btn ghost block" type="button" id="remAdd" ${store.reminders.length >= 5 ? 'disabled' : ''}>${icon('plus')}${t.remAdd}</button>
      <button class="btn block" type="button" id="remExport" ${store.reminders.length ? '' : 'disabled'}>${icon('cal')}${t.remExport}</button>
      <p style="margin-top:14px">${t.remHow}</p>
    </div></div>`;
  show('remind');
}
$('#remind').addEventListener('change', (e) => { const i = e.target.dataset.i; if (i != null && e.target.value) { store.reminders[i] = e.target.value; save(true); } });
$('#remind').addEventListener('click', (e) => {
  const d = e.target.closest('[data-del]');
  if (d) { store.reminders.splice(+d.dataset.del, 1); save(true); return renderRemind(); }
  if (e.target.closest('#remAdd')) { store.reminders.push('13:00'); save(true); return renderRemind(); }
  if (e.target.closest('#remExport')) exportCalendar();
});
function exportCalendar() {
  const t = L(), now = new Date(), p = (n) => String(n).padStart(2, '0');
  const ymd = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const text = (s) => s.replace(/([,;\\])/g, '\\$1');
  const ev = [...new Set(store.reminders)].sort().map((hm) => [
    'BEGIN:VEVENT', `UID:tasbih-${hm.replace(':', '')}@tasbih.app`, `DTSTAMP:${stamp}`,
    `DTSTART:${ymd}T${hm.replace(':', '')}00`, 'DURATION:PT5M', 'RRULE:FREQ=DAILY',
    `SUMMARY:${text(t.remTitle)}`, `DESCRIPTION:${text(t.remBody)}`, 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(t.remTitle)}`, 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT'
  ].join('\r\n'));
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tasbih//PWA//RU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...ev, 'END:VCALENDAR'].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = 'tasbih-reminders.ics';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ---------- запуск ---------- */
Sound.on = store.sound;
document.addEventListener('pointerdown', () => Sound.unlock(), { once: true });
/* офлайн-кэш включается только на настоящем сайте (https), а не при разработке на localhost */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

/* ---------- подгонка текста: уменьшаем шрифт, пока дуа не поместится целиком ---------- */
function fitText() {
  const box = $('#cText'), els = [$('#cAr'), $('#cTr'), $('#cMn')];
  els.forEach((el) => { el.style.fontSize = ''; el.style.lineHeight = ''; });
  const base = els.map((el) => parseFloat(getComputedStyle(el).fontSize));
  const min = [17, 12.5, 12];
  for (let k = 0.95; k >= 0.55 && box.scrollHeight > box.clientHeight + 1; k -= 0.05) {
    els.forEach((el, i) => { el.style.fontSize = Math.max(min[i], base[i] * k) + 'px'; });
    els[0].style.lineHeight = k < 0.8 ? '1.85' : '';
  }
}
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if ($('#counter').classList.contains('active')) fitText(); });

/* когда телефон скачал новую версию — один раз перезагружаем страницу, чтобы она сразу применилась */
if ('serviceWorker' in navigator) {
  let hadController = !!navigator.serviceWorker.controller, reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; save(true); location.reload(); }
    hadController = true;
  });
}

/* ---------- план на сегодня ---------- */
const SCENE_OF = {}, CAT_OF = {};
Object.keys(LISTS).forEach((cat) => LISTS[cat].forEach(([k, , scene]) => { if (!SCENE_OF[k]) { SCENE_OF[k] = scene; CAT_OF[k] = cat; } }));
function planToday() {
  store.plan = (store.plan || []).filter(([k]) => Z[k]);
  if (store.planDay !== dayKey()) { store.planDay = dayKey(); store.planDone = {}; save(true); }
}
function planItem(key) { planToday(); return store.plan.find(([k]) => k === key); }
function planStats() {
  planToday();
  let done = 0, sum = 0, need = 0;
  store.plan.forEach(([k, n]) => { const c = Math.min(n, store.planDone[k] || 0); sum += c; need += n; if (c >= n) done++; });
  const total = store.plan.length;
  return { done, total, any: sum > 0, all: total > 0 && done === total, pct: need ? Math.round((sum / need) * 100) : 0 };
}
function renderPlan() {
  const t = L(), lang = store.lang, ps = planStats();
  $('#list').innerHTML = `<div class="wrap">${pageHead(t.plan)}
    <div class="panel plan-sum"><b>${ps.all ? t.planAllDone : `${ps.done} / ${ps.total} ${t.planOf}`}</b><i class="pbar"><i style="width:${ps.pct}%"></i></i></div>
    <div class="zlist">${store.plan.map(([k, n]) => {
      const z = Z[k], c = Math.min(n, store.planDone[k] || 0), ok = c >= n;
      return `<div class="task${ok ? ' ok' : ''}">
        <button class="task-main" type="button" data-go="#task/${k}">
          <span class="task-check" aria-hidden="true">${ok ? icon('check') : ''}</span>
          <span class="task-body"><b>${esc(z.t.kz)}</b><small>${esc(z.m[lang])}</small>
            <i class="pbar"><i style="width:${Math.round((c / n) * 100)}%"></i></i></span>
        </button>
        <button class="task-n" type="button" data-plan-n="${k}" aria-label="${t.goal}">${c} / ${n}</button>
        <button class="icon-btn" type="button" data-plan-del="${k}" aria-label="${t.remDel}">${icon('trash')}</button>
      </div>`;
    }).join('') || `<p class="note">${t.planEmpty}</p>`}</div>
    <button class="btn ghost block" type="button" data-go="#plan/add" style="margin-top:16px">${icon('plus')}${t.addZikr}</button>
  </div>`;
  show('list');
}
function renderPlanAdd() {
  const t = L(), lang = store.lang; planToday();
  const has = new Set(store.plan.map(([k]) => k)), seen = new Set();
  $('#list').innerHTML = `<div class="wrap">${pageHead(t.addZikr)}${Object.keys(LISTS).map((cat) => `
    <h2 class="sec">${t[cat]}</h2><div class="zlist">${LISTS[cat].filter(([k]) => !seen.has(k) && seen.add(k)).map(([k]) => {
      const z = Z[k], inPlan = has.has(k);
      return `<button class="zitem" type="button" data-plan-add="${k}" ${inPlan ? 'disabled' : ''}>
        <p class="ar" lang="ar" dir="rtl">${z.ar}</p>
        <div class="zmeta"><b>${esc(z.t.kz)}</b><span>${inPlan ? t.inPlan : '+'}</span></div>
        <small>${esc(z.m[lang])}</small></button>`;
    }).join('')}</div>`).join('')}</div>`;
  show('list'); $('#list').scrollTop = 0;
}
const PLAN_OPTS = [33, 100, 300, 500, 1000];
$('#list').addEventListener('click', (e) => {
  const add = e.target.closest('[data-plan-add]'), del = e.target.closest('[data-plan-del]'), num = e.target.closest('[data-plan-n]');
  if (add) {
    const k = add.dataset.planAdd;
    return openGoal(100, PLAN_OPTS, (n) => { if (n > 0 && !planItem(k)) { store.plan.push([k, n]); save(true); } back(); });
  }
  if (del) { store.plan = store.plan.filter(([k]) => k !== del.dataset.planDel); delete store.planDone[del.dataset.planDel]; save(true); return renderPlan(); }
  if (num) {
    const it = planItem(num.dataset.planN);
    return openGoal(it[1], PLAN_OPTS, (n) => { if (n > 0) { it[1] = n; save(true); renderPlan(); } });
  }
});
function openTask(key) {
  const it = planItem(key), n = it[1];
  let count = store.planDone[key] || 0; if (count >= n) { count = 0; store.planDone[key] = 0; }
  Object.assign(S, { kind: 'task', id: key, cat: CAT_OF[key] || 'zikr', steps: [{ key, n, scene: SCENE_OF[key] || 'forest', g: 1 }], idx: 0, count, groups: 1, scene: '' });
  enterCounter();
}

/* первый экран открываем в самом конце, когда все константы выше уже объявлены */
route();
