'use strict';

/* ---------- Données ---------- */
const SVG = 'https://assets.tarkov.dev/maps/svg/';
const MAPS = [
  { id: 'customs',     name: 'Customs',           url: SVG + 'Customs.svg' },
  { id: 'woods',       name: 'Woods',             url: SVG + 'Woods.svg' },
  { id: 'shoreline',   name: 'Shoreline',         url: SVG + 'Shoreline.svg' },
  { id: 'interchange', name: 'Interchange',       url: SVG + 'Interchange.svg' },
  { id: 'reserve',     name: 'Reserve',           url: SVG + 'Reserve.svg' },
  { id: 'lighthouse',  name: 'Lighthouse',        url: SVG + 'Lighthouse.svg' },
  { id: 'streets',     name: 'Streets of Tarkov', url: SVG + 'StreetsOfTarkov.svg' },
  { id: 'factory',     name: 'Factory',           url: SVG + 'Factory.svg' },
  { id: 'groundzero',  name: 'Ground Zero',       url: SVG + 'GroundZero.svg' },
  { id: 'terminal',    name: 'Terminal',          url: SVG + 'Terminal.svg' },
  { id: 'lab',         name: 'The Lab',           url: null },
  { id: 'labyrinth',   name: 'Labyrinth',         url: null },
];

const TYPES = [
  { id: 'quest',   name: 'Quest',      icon: '🎯', color: '#e5b842' },
  { id: 'loot',    name: 'Item',      icon: '📦', color: '#5cb85c' },
  { id: 'key',     name: 'Key/door',  icon: '🔑', color: '#a970d6' },
  { id: 'extract', name: 'Extract', icon: '🚪', color: '#3d8fe0' },
  { id: 'danger',  name: 'Danger',     icon: '⚠️', color: '#e0523d' },
  { id: 'other',   name: 'Other',      icon: '📍', color: '#9a9a9a' },
];
const typeOf = id => TYPES.find(t => t.id === id) || TYPES[TYPES.length - 1];

const LS_MARKERS = 'tm.markers.v1';
const LS_SETTINGS = 'tm.settings.v1';

let markers = load(LS_MARKERS, {});        // { mapId: [ {id,x,y,type,label,note,done} ] }
const LS_INK = 'tm.ink.v1';
let settings = load(LS_SETTINGS, {});
settings = { route: false, hideDone: false, mode: 'draw', color: '#ff4d4d', extracts: false, places: false, ...settings };
let PLACES = {};               // place names (labels.json, tarkov.dev map labels)
fetch('labels.json').then(r => r.json()).then(d => { PLACES = d.maps || {}; if (cur) renderMarkers(); }).catch(() => {});
let EXTRACTS = {};             // positions des extractions PMC (fichier extracts.json, données tarkov.dev)
fetch('extracts.json').then(r => r.json()).then(d => { EXTRACTS = d.maps || {}; if (cur) renderMarkers(); syncToolbar(); }).catch(() => {});
/* Quêtes : données tarkov.dev (quests.json) + état local */
const LS_QUESTS = 'tm.quests.v1';
// Preloaded active quests (Reserve, then Streets). Each id is added once,
// so a quest the user removed is not added back on the next update.
const RESERVE_QUESTS = ['608974d01a66564e74191fc0', '6089732b59b92115597ad789', '6089736efa70fc097863b8f6',
  '5ede55112c95834b583f052a', '60896bca6ee58f38c417d4f2', '60896888e4a85c72ef3fa300'];
const DEFAULT_QUESTS = RESERVE_QUESTS.concat(['639135534b15ca31f76bc317', '64e7b971f9d6fa49d6769b44',
  '64f731ab83cfca080a361e42',
  // Woods: Thirsty - Delivery, Weapons Circulation, Capturing Outposts
  '665eec4a4dfc83b0ed0a9dca', '5a27ba1c86f77461ea5a3c56', '60e71b9bbd90872cb85440f3']);
// Objectives already done when a quest is preloaded (Thirsty: the Customs propane is stashed).
const DEFAULT_DONE = { '665eec4a4dfc83b0ed0a9dca': ['6661a18a12e8457716d59f5d', '6661a1a1b1953d6c96da8f0e'] };
// Preloaded once, then finished: removed once (Road Closed, Paramedic, Urban Medicine).
const RETIRED_QUESTS = ['639282134ed9512be67647ed', '64f3176921045e77405d63b5', '639135e0fa894f0a866afde6'];
let qstate = load(LS_QUESTS, null) || { active: [], done: {}, show: true, seeded: [], retired: [] };
if (!qstate.seeded) qstate.seeded = RESERVE_QUESTS.slice(); // saved before seeding existed
if (!qstate.retired) qstate.retired = [];
for (const id of DEFAULT_QUESTS) if (!qstate.seeded.includes(id)) {
  qstate.seeded.push(id);
  if (!qstate.active.includes(id)) qstate.active.push(id);
  for (const o of DEFAULT_DONE[id] || []) qstate.done[o] = 1;
}
for (const id of RETIRED_QUESTS) if (!qstate.retired.includes(id)) {
  qstate.retired.push(id);
  qstate.seeded.push(id); // never preload it again
  qstate.active = qstate.active.filter(x => x !== id);
}
const saveQ = () => localStorage.setItem(LS_QUESTS, JSON.stringify(qstate));
let QUESTS = [], QBYID = {};
fetch('quests.json').then(r => r.json()).then(d => {
  QUESTS = d.quests || []; QBYID = Object.fromEntries(QUESTS.map(q => [q.id, q]));
  if (cur) { renderMarkers(); renderQuests(); } else renderHome();
}).catch(() => {});
let curCustom = false;         // image importée par l'utilisateur : les extracts ne seraient pas alignés
let ink = load(LS_INK, {});                // { mapId: { strokes: [{id,t,c,p:[[x,y]...]}], texts: [{id,t,c,x,y,s}] } }
const COLORS = ['#ff4d4d', '#ffd54a', '#4dff88', '#4dd2ff', '#ffffff'];

function load(k, def) { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } }
function saveMarkers() { localStorage.setItem(LS_MARKERS, JSON.stringify(markers)); }
function saveInk() { localStorage.setItem(LS_INK, JSON.stringify(ink)); }
function saveSettings() { localStorage.setItem(LS_SETTINGS, JSON.stringify(settings)); }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- IndexedDB (images des cartes) ---------- */
const dbp = new Promise((res, rej) => {
  const r = indexedDB.open('tarkov-marker', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('images');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function idb(mode, fn) {
  const db = await dbp;
  return new Promise((res, rej) => {
    const tx = db.transaction('images', mode);
    const req = fn(tx.objectStore('images'));
    tx.oncomplete = () => res(req && req.result);
    tx.onerror = () => rej(tx.error);
  });
}
const imgGet = id => idb('readonly', s => s.get(id));
const imgPut = (id, v) => idb('readwrite', s => s.put(v, id));
const imgDel = id => idb('readwrite', s => s.delete(id));
const imgKeys = () => idb('readonly', s => s.getAllKeys());

async function downloadMap(map) {
  const r = await fetch(map.url, { cache: 'reload' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const blob = await r.blob();
  await imgPut(map.id, { blob, custom: false, date: Date.now() });
  return blob;
}

/* ---------- Utilitaires UI ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200);
}
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
}
function menu(items) {
  const box = $('#menuItems'); box.innerHTML = '';
  for (const it of items) {
    if (it === '-') { box.insertAdjacentHTML('beforeend', '<div class="sep"></div>'); continue; }
    const b = document.createElement('button');
    b.textContent = it.label;
    if (it.danger) b.className = 'danger';
    b.onclick = () => { $('#dlgMenu').close(); it.action(); };
    box.appendChild(b);
  }
  $('#dlgMenu').showModal();
}
$('#dlgMenu').addEventListener('click', e => { if (e.target.id === 'dlgMenu') e.target.close(); });

/* ---------- Écran d'accueil ---------- */
async function renderHome() {
  const cached = new Set(await imgKeys().catch(() => []));
  const grid = $('#mapGrid'); grid.innerHTML = '';
  for (const m of MAPS) {
    const list = markers[m.id] || [];
    const todo = list.filter(k => !k.done).length;
    const nInk = ink[m.id] ? ink[m.id].strokes.length + ink[m.id].texts.length : 0;
    const nQ = questObjsOn(m.id).filter(x => !qstate.done[x.o.id]).length;
    const b = document.createElement('button');
    b.className = 'card';
    const status = cached.has(m.id) ? 'Offline ✓' : (m.url ? 'Not downloaded' : 'Image needed');
    b.innerHTML = `<span class="name">${esc(m.name)}</span>
      <span class="meta">${[list.length ? `${todo}/${list.length} marker${list.length > 1 ? 's' : ''} to do` : '', nInk ? `${nInk} annotation${nInk > 1 ? 's' : ''}` : '', nQ ? `🎯 ${nQ} quest objective${nQ > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') || 'Empty'}<br>${status}</span>
      ${todo + nQ ? `<span class="badge">${todo + nQ}</span>` : ''}`;
    b.onclick = () => openMap(m);
    grid.appendChild(b);
  }
}

$('#btnMenu').onclick = () => menu([
  { label: '⬇ Download all maps (offline)', action: downloadAll },
  { label: '⇪ Export my data (JSON file)', action: exportJson },
  { label: '⇩ Import data (JSON file)', action: () => $('#fileJson').click() },
  '-',
  { label: 'ℹ About', action: () => alert('Tarkov Marker\n\n✏ Draw: circle a spot with one finger.\nT Text: tap the map to write.\n📍 Pin: marker with a type and a done box.\nQUESTS tab: your active quests and their objectives.\nTwo fingers: zoom and move the map.\n\nYour data and maps are stored on this phone only.\n\nMaps, extracts and quests: tarkov.dev / Shebuka. Unofficial app.') },
]);

async function downloadAll() {
  let ok = 0, fail = 0;
  for (const m of MAPS.filter(m => m.url)) {
    const cur = await imgGet(m.id);
    if (cur && cur.custom) { ok++; continue; }
    toast(`Downloading: ${m.name}…`);
    try { await downloadMap(m); ok++; } catch { fail++; }
  }
  toast(fail ? `${ok} maps OK, ${fail} failed` : `${ok} maps available offline`);
  renderHome();
}

function exportJson() {
  const data = JSON.stringify({ app: 'tarkov-marker', version: 3, markers, ink, quests: qstate });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  a.download = `tarkov-marker-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$('#fileJson').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const inc = data.markers || data;
    if (typeof inc !== 'object') throw 0;
    const replace = confirm('Replace all your current data?\n\nOK = replace\nCancel = merge with existing data');
    if (replace) { markers = {}; if (data.ink) ink = {}; }
    for (const [mid, v] of Object.entries(data.ink || {})) {
      const d = inkOf(mid);
      d.strokes.push(...(v.strokes || []).map(k => ({ ...k, id: uid() })));
      d.texts.push(...(v.texts || []).map(k => ({ ...k, id: uid() })));
    }
    saveInk();
    if (data.quests && data.quests.active) {
      if (replace) qstate = data.quests;
      else { qstate.active = [...new Set([...qstate.active, ...data.quests.active])]; Object.assign(qstate.done, data.quests.done || {}); }
      saveQ();
    }
    for (const [mid, list] of Object.entries(data.markers ? data.markers : (data.ink ? {} : inc))) {
      if (!Array.isArray(list)) continue;
      markers[mid] = (markers[mid] || []).concat(list.filter(k => typeof k.x === 'number' && typeof k.y === 'number')
        .map(k => ({ ...k, id: uid() })));
    }
    saveMarkers(); renderHome(); toast('Data imported');
  } catch { alert('Invalid file.'); }
};

/* ---------- Écran carte ---------- */
let cur = null;               // carte ouverte
let W = 0, H = 0;             // taille de l'image
let view = { x: 0, y: 0, s: 1 }, fitS = 1;
let objectUrl = null;
const vp = $('#viewport'), stage = $('#stage'), img = $('#mapImg');

async function openMap(m) {
  history.pushState({ s: 'map' }, '');
  cur = m;
  $('#mapTitle').textContent = m.name;
  $('#panel').classList.remove('open');
  showScreen('mapScreen');
  syncToolbar();
  img.removeAttribute('src'); stage.style.visibility = 'hidden';
  $('#markers').innerHTML = ''; $('#route').innerHTML = ''; $('#ink').innerHTML = ''; $('#qzones').innerHTML = '';
  $('#qpanel').classList.remove('open'); renderQuests();
  await showImage();
}

function setLoading(html) {
  const l = $('#loading');
  if (!html) { l.classList.add('hidden'); return; }
  l.innerHTML = `<div>${html}</div>`; l.classList.remove('hidden');
}

async function showImage() {
  const m = cur;
  let rec = await imgGet(m.id).catch(() => null);
  if (!rec) {
    if (!m.url) {
      setLoading(`No image for <b>${esc(m.name)}</b>.<br>Import a map image (screenshot, wiki map…).<br><button class="primary" onclick="document.getElementById('fileImage').click()">Import an image</button>`);
      return;
    }
    setLoading('Downloading map…');
    try { rec = { blob: await downloadMap(m) }; }
    catch (e) {
      setLoading(`Could not download the map (${esc(e.message)}).<br>Check your connection.<br><button class="primary" id="btnRetry">Retry</button>`);
      $('#btnRetry').onclick = showImage;
      return;
    }
  }
  if (cur !== m) return;
  curCustom = !!rec.custom;
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = URL.createObjectURL(rec.blob);
  img.style.width = img.style.height = '';
  img.onload = async () => {
    W = img.naturalWidth; H = img.naturalHeight;
    if ((!W || !H) && rec.blob.type.includes('svg')) {
      const vb = (await rec.blob.text()).match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
      if (vb) { W = +vb[1]; H = +vb[2]; }
    }
    if (!W || !H) { W = 2000; H = 2000; }
    // Les SVG trop petits seraient flous une fois zoomés : on les agrandit.
    if (rec.blob.type.includes('svg') && Math.max(W, H) < 3000) { const k = 3000 / Math.max(W, H); W *= k; H *= k; }
    img.style.width = W + 'px'; img.style.height = H + 'px';
    for (const r of [$('#route'), $('#ink'), $('#qzones')]) { r.setAttribute('width', W); r.setAttribute('height', H); r.setAttribute('viewBox', `0 0 ${W} ${H}`); }
    setLoading(null);
    fit();
    stage.style.visibility = '';
    renderMarkers();
  };
  img.onerror = () => setLoading('Unreadable image. Try downloading again or importing another image.');
  img.src = objectUrl;
}


/* --- Vue : zoom / déplacement --- */
function fit() {
  const r = vp.getBoundingClientRect();
  fitS = Math.min(r.width / W, r.height / H);
  view = { s: fitS, x: (r.width - W * fitS) / 2, y: (r.height - H * fitS) / 2 };
  apply();
}
function clampView() {
  view.s = Math.min(Math.max(view.s, fitS * 0.6), fitS * 25);
  const r = vp.getBoundingClientRect();
  const mw = W * view.s, mh = H * view.s, pad = 80;
  view.x = Math.min(Math.max(view.x, r.width - mw - pad - Math.max(0, (r.width - mw) / 2)), pad + Math.max(0, (r.width - mw) / 2));
  view.y = Math.min(Math.max(view.y, r.height - mh - pad - Math.max(0, (r.height - mh) / 2)), pad + Math.max(0, (r.height - mh) / 2));
}
let raf = 0;
function apply() {
  clampView();
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    stage.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.s})`;
    const inv = 1 / view.s;
    stage.style.setProperty('--k', inv);
    for (const p of $('#markers').children) p.style.transform = `scale(${inv})`;
  });
}
function zoomAt(cx, cy, factor) {
  const ns = Math.min(Math.max(view.s * factor, fitS * 0.6), fitS * 25);
  const k = ns / view.s;
  view.x = cx - (cx - view.x) * k; view.y = cy - (cy - view.y) * k; view.s = ns;
  apply();
}
function centerOn(px, py) {
  const r = vp.getBoundingClientRect();
  if (view.s < fitS * 3) view.s = fitS * 3;
  view.x = r.width / 2 - px * view.s; view.y = r.height / 2 - py * view.s;
  apply();
}

const ptrs = new Map();
let gesture = null; // {moved, startX, startY, t, multi, last: {x,y,d}}
function local(e) { const r = vp.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function pinchInfo() {
  const [a, b] = [...ptrs.values()];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
}
const toImg = p => [(p.x - view.x) / view.s / W, (p.y - view.y) / view.s / H];
vp.addEventListener('pointerdown', e => {
  if (!W || e.target.closest('.overlay-msg, .qtab')) return;
  vp.setPointerCapture(e.pointerId);
  const p = local(e); ptrs.set(e.pointerId, p);
  if (ptrs.size === 1) {
    gesture = { moved: false, sx: p.x, sy: p.y, t: Date.now(), multi: false, target: e.target, last: p, stroke: null };
    if (settings.mode === 'draw' && !e.target.closest('.pin, .note, .qpin, .qtab')) {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      el.setAttribute('stroke', settings.color);
      $('#ink').appendChild(el);
      gesture.stroke = { pts: [toImg(p)], el };
    }
  } else {
    // 2e doigt : on annule le trait en cours et on passe en zoom/déplacement
    if (gesture.stroke) { gesture.stroke.el.remove(); gesture.stroke = null; }
    gesture.multi = true; gesture.last = pinchInfo();
  }
});
vp.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId) || !gesture) return;
  const p = local(e); ptrs.set(e.pointerId, p);
  if (ptrs.size >= 2) {
    const n = pinchInfo(), o = gesture.last;
    view.x += n.x - o.x; view.y += n.y - o.y;
    if (o.d > 0) zoomAt(n.x, n.y, n.d / o.d); else apply();
    gesture.last = n; gesture.moved = true;
  } else if (gesture.stroke) {
    if (Math.hypot(p.x - gesture.last.x, p.y - gesture.last.y) < 3) return;
    gesture.moved = true;
    gesture.stroke.pts.push(toImg(p));
    gesture.stroke.el.setAttribute('d', pathD(gesture.stroke.pts));
    gesture.last = p;
  } else {
    if (Math.hypot(p.x - gesture.sx, p.y - gesture.sy) > 8) gesture.moved = true;
    if (gesture.moved) { view.x += p.x - gesture.last.x; view.y += p.y - gesture.last.y; apply(); }
    gesture.last = p;
  }
});
function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return;
  const p = ptrs.get(e.pointerId);
  ptrs.delete(e.pointerId);
  if (ptrs.size === 1) { gesture.last = [...ptrs.values()][0]; return; }
  if (ptrs.size === 0 && gesture) {
    const st = gesture.stroke;
    if (st) {
      if (st.pts.length >= 2 && e.type === 'pointerup') {
        inkOf(cur.id).strokes.push({ id: uid(), t: Date.now(), c: settings.color,
          p: st.pts.map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]) });
        saveInk();
      }
      st.el.remove(); renderInk();
    }
    if (e.type === 'pointerup' && !gesture.moved && !gesture.multi && Date.now() - gesture.t < 600) onTap(p, gesture.target);
    gesture = null;
  }
}
vp.addEventListener('pointerup', endPtr);
vp.addEventListener('pointercancel', endPtr);
vp.addEventListener('wheel', e => { e.preventDefault(); const p = local(e); zoomAt(p.x, p.y, e.deltaY < 0 ? 1.2 : 1 / 1.2); }, { passive: false });
vp.addEventListener('dblclick', e => { const p = local(e); zoomAt(p.x, p.y, 2); });
window.addEventListener('resize', () => { if (cur && W) apply(); });

function onTap(p, target) {
  const pin = target && target.closest && target.closest('.pin');
  const note = target && target.closest && target.closest('.note');
  const mode = settings.mode;
  if (mode === 'erase') {
    if (note) { removeInk('texts', note.dataset.id); return; }
    if (pin) { editMarker(pin.dataset.id); return; }
    const hit = strokeAt(p);
    if (hit) removeInk('strokes', hit.id); else toast('Tap a line or a text to erase it');
    return;
  }
  const qp = target && target.closest && target.closest('.qpin');
  if (qp && mode !== 'erase') { openObjective(qp.dataset.q, qp.dataset.o); return; }
  if (note) { editText(note.dataset.id); return; }
  if (pin) { editMarker(pin.dataset.id); return; }
  const [x, y] = toImg(p);
  if (x < 0 || y < 0 || x > 1 || y > 1) return;
  if (mode === 'text') editText(null, { x, y });
  else if (mode === 'pin') editMarker(null, { x, y });
}

/* --- Annotations libres (dessin + texte) --- */
const inkOf = id => (ink[id] ||= { strokes: [], texts: [] });
function pathD(pts) {
  if (!pts.length) return '';
  const P = pts.map(([x, y]) => [x * W, y * H]);
  let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  // courbe lissée en passant par les milieux
  for (let i = 1; i < P.length - 1; i++) {
    const mx = (P[i][0] + P[i + 1][0]) / 2, my = (P[i][1] + P[i + 1][1]) / 2;
    d += ` Q${P[i][0].toFixed(1)} ${P[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const L = P[P.length - 1];
  return d + ` L${L[0].toFixed(1)} ${L[1].toFixed(1)}`;
}
function renderInk() {
  if (!cur || !W) return;
  const d = inkOf(cur.id);
  $('#ink').innerHTML = d.strokes.map(k => `<path stroke="${esc(k.c)}" d="${pathD(k.p)}"/>`).join('');
}
function strokeAt(p) {
  const d = inkOf(cur.id);
  const [tx, ty] = [(p.x - view.x) / view.s, (p.y - view.y) / view.s];
  const tol = 16 / view.s;
  let best = null, bestD = tol;
  for (const k of d.strokes) {
    for (let i = 0; i < k.p.length - 1; i++) {
      const ax = k.p[i][0] * W, ay = k.p[i][1] * H, bx = k.p[i + 1][0] * W, by = k.p[i + 1][1] * H;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      const u = Math.max(0, Math.min(1, ((tx - ax) * dx + (ty - ay) * dy) / l2));
      const dist = Math.hypot(tx - ax - u * dx, ty - ay - u * dy);
      if (dist < bestD) { bestD = dist; best = k; }
    }
  }
  return best;
}
function removeInk(kind, id) {
  const d = inkOf(cur.id);
  d[kind] = d[kind].filter(k => k.id !== id);
  saveInk(); renderMarkers();
}
function undo() {
  const d = inkOf(cur.id);
  const all = [...d.strokes.map(k => ['strokes', k]), ...d.texts.map(k => ['texts', k])];
  if (!all.length) { toast('Nothing to undo'); return; }
  const [kind, k] = all.reduce((a, b) => (b[1].t > a[1].t ? b : a));
  removeInk(kind, k.id);
}

let editingText = null, pendingText = null;
function editText(id, pos) {
  const d = inkOf(cur.id);
  editingText = id ? d.texts.find(k => k.id === id) : null;
  pendingText = pos || null;
  $('#tValue').value = editingText?.s || '';
  $('#btnTDelete').classList.toggle('hidden', !editingText);
  $('#dlgText').showModal();
  setTimeout(() => $('#tValue').focus(), 50);
}
$('#formText').onsubmit = e => {
  e.preventDefault();
  const v = $('#tValue').value.trim();
  if (editingText) { if (v) editingText.s = v; else removeInk('texts', editingText.id); }
  else if (v && pendingText) inkOf(cur.id).texts.push({ id: uid(), t: Date.now(), c: settings.color, ...pendingText, s: v });
  saveInk(); $('#dlgText').close(); renderMarkers();
};
$('#btnTCancel').onclick = () => $('#dlgText').close();
$('#btnTDelete').onclick = () => { if (editingText) removeInk('texts', editingText.id); $('#dlgText').close(); };

/* --- Repères --- */
const list = () => (markers[cur.id] ||= []);

function renderMarkers() {
  if (!cur) return;
  const box = $('#markers'); box.innerHTML = '';
  const inv = 1 / view.s;
  const all = list();
  let n = 0;
  const pts = [];
  all.forEach(k => {
    if (!k.done) n++;
    if (k.done && settings.hideDone) return;
    const t = typeOf(k.type);
    const el = document.createElement('div');
    el.className = 'pin' + (k.done ? ' done' : '');
    el.dataset.id = k.id;
    el.style.left = (k.x * W) + 'px'; el.style.top = (k.y * H) + 'px';
    el.style.transform = `scale(${inv})`;
    el.innerHTML = `<div class="pin-in">
      <div class="head" style="background:${t.color}"><span>${t.icon}</span></div>
      ${!k.done && settings.route ? `<span class="num">${n}</span>` : ''}
      ${k.label ? `<span class="lbl">${esc(k.label)}</span>` : ''}</div>`;
    box.appendChild(el);
    if (!k.done) pts.push(`${k.x * W},${k.y * H}`);
  });
  $('#route').innerHTML = settings.route && pts.length > 1 ? `<polyline points="${pts.join(' ')}"/>` : '';
  if (settings.places && !curCustom) for (const l of PLACES[cur.id] || []) {
    const el = document.createElement('div');
    el.className = 'place';
    el.style.left = (l.u * W) + 'px'; el.style.top = (l.v * H) + 'px';
    el.style.transform = `scale(${inv})`;
    el.innerHTML = `<span style="${l.r ? `transform:translate(-50%,-50%) rotate(${l.r}deg);` : ''}${l.s ? `font-size:${13 * l.s / 100}px` : ''}">${esc(l.n)}</span>`;
    box.appendChild(el);
  }
  if (settings.extracts && !curCustom) for (const e of EXTRACTS[cur.id] || []) {
    const el = document.createElement('div');
    el.className = 'exfil' + (e.f === 'shared' ? ' shared' : '');
    el.style.left = (e.u * W) + 'px'; el.style.top = (e.v * H) + 'px';
    el.style.transform = `scale(${inv})`;
    el.innerHTML = `<div class="exfil-in"><i></i><span>${esc(e.n)}</span></div>`;
    box.appendChild(el);
  }
  let zones = '';
  if (qstate.show && !curCustom) for (const { q, o, p } of questObjsOn(cur.id)) {
    const done = !!qstate.done[o.id];
    if (done && settings.hideDone) continue;
    if (p.z) zones += `<polygon class="${done ? 'done' : ''}" points="${p.z.reduce((a, c, i) => a + (i % 2 ? `,${c * H} ` : `${c * W}`), '')}"/>`;
    const el = document.createElement('div');
    el.className = 'qpin' + (done ? ' done' : '');
    el.dataset.q = q.id; el.dataset.o = o.id;
    el.style.left = (p.u * W) + 'px'; el.style.top = (p.v * H) + 'px';
    el.style.transform = `scale(${inv})`;
    el.innerHTML = `<div class="qpin-in"><i></i><b>${done ? '✓' : ''}</b><span>${esc(q.n)}</span></div>`;
    box.appendChild(el);
  }
  $('#qzones').innerHTML = zones;
  for (const k of inkOf(cur.id).texts) {
    const el = document.createElement('div');
    el.className = 'note'; el.dataset.id = k.id;
    el.style.left = (k.x * W) + 'px'; el.style.top = (k.y * H) + 'px';
    el.style.transform = `scale(${inv})`;
    el.innerHTML = `<div class="note-in" style="color:${esc(k.c)}">${esc(k.s)}</div>`;
    box.appendChild(el);
  }
  renderInk();
  renderList();
}

function renderList() {
  const ol = $('#markerList'); ol.innerHTML = '';
  const all = list();
  $('#emptyList').classList.toggle('hidden', all.length > 0);
  all.forEach((k, i) => {
    const t = typeOf(k.type);
    const li = document.createElement('li');
    if (k.done) li.className = 'done';
    li.innerHTML = `<input type="checkbox" ${k.done ? 'checked' : ''} aria-label="Done">
      <span class="dot" style="background:${t.color}">${t.icon}</span>
      <span class="txt">${esc(k.label || t.name)}<small>${esc(k.note || t.name)}</small></span>
      <button data-a="up" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button data-a="down" aria-label="Move down" ${i === all.length - 1 ? 'disabled' : ''}>↓</button>`;
    li.querySelector('input').onchange = ev => { k.done = ev.target.checked; saveMarkers(); renderMarkers(); };
    li.querySelector('.txt').onclick = () => {
      $('#panel').classList.remove('open');
      if (k.done && settings.hideDone) { settings.hideDone = false; saveSettings(); syncToolbar(); renderMarkers(); }
      centerOn(k.x * W, k.y * H);
      const el = $(`.pin[data-id="${k.id}"]`);
      if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    };
    li.querySelector('[data-a=up]').onclick = () => { all.splice(i - 1, 0, all.splice(i, 1)[0]); saveMarkers(); renderMarkers(); };
    li.querySelector('[data-a=down]').onclick = () => { all.splice(i + 1, 0, all.splice(i, 1)[0]); saveMarkers(); renderMarkers(); };
    ol.appendChild(li);
  });
}

/* --- Dialogue repère --- */
let editing = null, pendingPos = null, selType = 'quest';
const dlg = $('#dlgMarker');
(function buildTypes() {
  const box = $('#fTypes');
  for (const t of TYPES) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.t = t.id;
    b.style.borderColor = t.color;
    b.textContent = `${t.icon} ${t.name}`;
    b.onclick = () => { selType = t.id; syncTypes(); };
    box.appendChild(b);
  }
})();
function syncTypes() { document.querySelectorAll('#fTypes button').forEach(b => b.classList.toggle('sel', b.dataset.t === selType)); }

function editMarker(id, pos) {
  editing = id ? list().find(k => k.id === id) : null;
  pendingPos = pos || null;
  $('#dlgTitle').textContent = editing ? 'Edit marker' : 'New marker';
  $('#fLabel').value = editing?.label || '';
  $('#fNote').value = editing?.note || '';
  $('#fDone').checked = !!editing?.done;
  selType = editing?.type || settings.lastType || 'quest';
  syncTypes();
  $('#btnDelete').classList.toggle('hidden', !editing);
  dlg.showModal();
  if (!editing) setTimeout(() => $('#fLabel').focus(), 50);
}
$('#formMarker').onsubmit = e => {
  e.preventDefault();
  const data = { type: selType, label: $('#fLabel').value.trim(), note: $('#fNote').value.trim(), done: $('#fDone').checked };
  if (editing) Object.assign(editing, data);
  else if (pendingPos) list().push({ id: uid(), ...pendingPos, ...data });
  settings.lastType = selType; saveSettings();
  saveMarkers(); dlg.close(); renderMarkers();
};
$('#btnCancel').onclick = () => dlg.close();
$('#btnDelete').onclick = () => {
  if (!editing || !confirm('Delete this marker?')) return;
  markers[cur.id] = list().filter(k => k !== editing);
  saveMarkers(); dlg.close(); renderMarkers();
};

/* --- Barre d'outils --- */
const MODE_HELP = {
  view: 'View mode: one finger moves the map',
  draw: 'Draw with one finger · two fingers to zoom/move',
  text: 'Tap the map to write a text',
  pin: 'Tap the map to place a marker',
  erase: 'Tap a line or a text to erase it',
};
function syncToolbar() {
  document.querySelectorAll('.toolbar [data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === settings.mode));
  $('#btnColor .sw').style.background = settings.color;
  $('#btnExtracts').classList.toggle('active', settings.extracts);
  $('#btnPlaces').classList.toggle('active', settings.places);
  vp.dataset.mode = settings.mode;
}
document.querySelectorAll('.toolbar [data-mode]').forEach(b => b.onclick = () => {
  settings.mode = b.dataset.mode; saveSettings(); syncToolbar(); toast(MODE_HELP[settings.mode]);
});
$('#btnColor').onclick = () => {
  settings.color = COLORS[(COLORS.indexOf(settings.color) + 1) % COLORS.length];
  saveSettings(); syncToolbar();
};
$('#btnUndo').onclick = undo;
$('#btnExtracts').onclick = () => {
  settings.extracts = !settings.extracts; saveSettings(); syncToolbar(); renderMarkers();
  if (!settings.extracts) return;
  if (curCustom) toast('Extracts unavailable with an imported image');
  else if (!(EXTRACTS[cur.id] || []).length) toast('No extract data for this map');
  else toast(`${EXTRACTS[cur.id].length} PMC extracts shown`);
};
$('#btnPlaces').onclick = () => {
  settings.places = !settings.places; saveSettings(); syncToolbar(); renderMarkers();
  if (!settings.places) return;
  if (curCustom) toast('Place names unavailable with an imported image');
  else if (!(PLACES[cur.id] || []).length) toast('No place names for this map');
};
$('#btnFit').onclick = () => W && fit();
$('#btnList').onclick = () => $('#panel').classList.toggle('open');
$('#btnClosePanel').onclick = () => $('#panel').classList.remove('open');

$('#btnMapMenu').onclick = () => {
  const items = [
    { label: (settings.route ? '☑' : '☐') + ' Route between markers', action: () => { settings.route = !settings.route; saveSettings(); renderMarkers(); } },
    { label: (settings.hideDone ? '☑' : '☐') + ' Hide done markers', action: () => { settings.hideDone = !settings.hideDone; saveSettings(); renderMarkers(); } },
    { label: '🧽 Erase all drawings and texts', danger: true, action: () => {
      if (!confirm(`Erase all drawings and texts on ${cur.name}?`)) return;
      ink[cur.id] = { strokes: [], texts: [] }; saveInk(); renderMarkers(); } },
    '-',
    { label: '🖼 Import my own image for this map', action: () => $('#fileImage').click() }];
  if (cur.url) items.push({ label: '⟳ Re-download the tarkov.dev map', action: async () => {
    setLoading('Downloading map…');
    try { await downloadMap(cur); } catch (e) { toast('Failed: ' + e.message); }
    showImage();
  } });
  items.push('-',
    { label: '↺ Mark all markers as not done', action: () => { list().forEach(k => k.done = false); saveMarkers(); renderMarkers(); } },
    { label: '🧹 Delete done markers', action: () => {
      if (!confirm('Delete all markers marked done on this map?')) return;
      markers[cur.id] = list().filter(k => !k.done); saveMarkers(); renderMarkers(); } },
    { label: '🗑 Delete all markers on this map', danger: true, action: () => {
      if (!confirm(`Delete the ${list().length} markers on ${cur.name}?`)) return;
      markers[cur.id] = []; saveMarkers(); renderMarkers(); } });
  menu(items);
};

$('#fileImage').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f || !cur) return;
  if ((list().length || inkOf(cur.id).strokes.length || inkOf(cur.id).texts.length) && !confirm('Existing markers and drawings are placed relative to the image: they may be offset if the new image is framed differently. Continue?')) return;
  await imgPut(cur.id, { blob: f, custom: true, date: Date.now() });
  toast('Image saved');
  showImage();
};

/* ---------- Onglet Quêtes ---------- */
// objectifs positionnés sur une carte, pour les quêtes en cours
function questObjsOn(mapId) {
  const res = [];
  for (const id of qstate.active) {
    const q = QBYID[id]; if (!q) continue;
    for (const o of q.o) for (const p of o.p || []) if (p.m === mapId) res.push({ q, o, p });
  }
  return res;
}
const MAPNAME = id => (MAPS.find(m => m.id === id) || {}).name || id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
function renderQuests() {
  $('#qShow').checked = qstate.show;
  $('#qNames').checked = qstate.names !== false;
  vp.classList.toggle('qnames-off', qstate.names === false);
  const box = $('#qActive'); box.innerHTML = '';
  const here = cur ? cur.id : null;
  const list = qstate.active.map(id => QBYID[id]).filter(Boolean)
    .sort((a, b) => (b.maps.includes(here) - a.maps.includes(here)) || a.n.localeCompare(b.n, 'en'));
  let open = 0;
  for (const q of list) {
    const onMap = q.maps.includes(here);
    const left = q.o.filter(o => !o.opt && !qstate.done[o.id]).length;
    if (onMap) open += q.o.filter(o => !qstate.done[o.id] && (o.p || []).some(p => p.m === here)).length;
    const div = document.createElement('div');
    div.className = 'quest' + (onMap ? '' : ' other');
    div.innerHTML = `<h3><span>${esc(q.n)}</span><button data-a="rm" aria-label="Remove">✕</button></h3>
      <div class="qm">${esc(q.t)}${q.e && q.e !== q.n ? ' · ' + esc(q.e) : ''} · ${q.maps.map(m => esc(MAPNAME(m))).join(', ') || 'any map'}${left ? '' : ' · <b>completed ✓</b>'}</div>
      <ul></ul>`;
    const ul = div.querySelector('ul');
    for (const o of q.o) {
      const li = document.createElement('li');
      const done = !!qstate.done[o.id];
      if (done) li.className = 'done';
      const pts = (o.p || []).filter(p => p.m === here);
      li.innerHTML = `<input type="checkbox" ${done ? 'checked' : ''}>
        <span class="od">${o.opt ? '<span class="opt">(optional)</span> ' : ''}${esc(o.d)}</span>
        ${pts.length ? `<button title="Show on map">◎${pts.length > 1 ? pts.length : ''}</button>` : ''}`;
      li.querySelector('input').onchange = ev => {
        if (ev.target.checked) qstate.done[o.id] = 1; else delete qstate.done[o.id];
        saveQ(); renderQuests(); renderMarkers();
      };
      const b = li.querySelector('button');
      if (b) { let i = 0; b.onclick = () => { const p = pts[i++ % pts.length]; focusObjective(o.id, p); }; }
      ul.appendChild(li);
    }
    div.querySelector('[data-a=rm]').onclick = () => {
      if (!confirm(`Remove "${q.n}" from your active quests?`)) return;
      qstate.active = qstate.active.filter(x => x !== q.id); saveQ(); renderQuests(); renderMarkers();
    };
    box.appendChild(div);
  }
  if (!list.length) box.innerHTML = '<p class="hint">No active quests. Add some with the search below.</p>';
  $('#qtabCount').textContent = open || '';
}
function focusObjective(oid, p) {
  $('#qpanel').classList.remove('open');
  if (!qstate.show) { qstate.show = true; saveQ(); renderMarkers(); renderQuests(); }
  centerOn(p.u * W, p.v * H);
  for (const el of document.querySelectorAll(`.qpin[data-o="${oid}"]`)) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
}
function openObjective(qid, oid) {
  const q = QBYID[qid], o = q && q.o.find(x => x.id === oid); if (!o) return;
  $('#qdTitle').textContent = q.n;
  $('#qdMeta').textContent = [q.t, q.e && q.e !== q.n ? q.e : ''].filter(Boolean).join(' · ');
  $('#qdDesc').textContent = (o.opt ? '(optional) ' : '') + o.d;
  $('#qdDone').checked = !!qstate.done[o.id];
  $('#qdDone').onchange = ev => {
    if (ev.target.checked) qstate.done[o.id] = 1; else delete qstate.done[o.id];
    saveQ(); renderQuests(); renderMarkers();
  };
  $('#qdWiki').href = 'https://escapefromtarkov.fandom.com/wiki/' + encodeURIComponent((q.e || q.n).replace(/ /g, '_'));
  $('#dlgQuest').showModal();
}
$('#qtab').onclick = () => { renderQuests(); $('#panel').classList.remove('open'); $('#qpanel').classList.toggle('open'); };
$('#btnCloseQ').onclick = () => $('#qpanel').classList.remove('open');
$('#qShow').onchange = e => { qstate.show = e.target.checked; saveQ(); renderMarkers(); };
$('#qNames').onchange = e => { qstate.names = e.target.checked; saveQ(); vp.classList.toggle('qnames-off', !qstate.names); };
const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
$('#qSearch').oninput = e => {
  const t = norm(e.target.value.trim()), ul = $('#qResults'); ul.innerHTML = '';
  if (t.length < 2) return;
  const res = QUESTS.filter(q => !qstate.active.includes(q.id) && (norm(q.n).includes(t) || norm(q.e).includes(t))).slice(0, 25);
  for (const q of res) {
    const li = document.createElement('li');
    const npos = q.o.filter(o => o.p).length;
    li.innerHTML = `${esc(q.n)}<small>${esc(q.t)}${q.e && q.e !== q.n ? ' · ' + esc(q.e) : ''} · ${q.maps.map(m => esc(MAPNAME(m))).join(', ') || 'any map'}${npos ? ` · ${npos} objective${npos > 1 ? 's' : ''} on the map` : ''}</small>`;
    li.onclick = () => { qstate.active.push(q.id); saveQ(); e.target.value = ''; ul.innerHTML = ''; renderQuests(); renderMarkers(); toast(`"${q.n}" added`); };
    ul.appendChild(li);
  }
  if (!res.length) ul.innerHTML = '<li class="hint">No quest found.</li>';
};

/* ---------- Démarrage ---------- */
renderHome();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
// Bouton retour Android : revenir à la liste des cartes au lieu de quitter l'app.
history.replaceState({ s: 'home' }, '');
window.onpopstate = () => {
  if ($('#dlgMarker').open) { $('#dlgMarker').close(); history.pushState({ s: 'map' }, ''); return; }
  if ($('#qpanel').classList.contains('open')) { $('#qpanel').classList.remove('open'); history.pushState({ s: 'map' }, ''); return; }
  if ($('#panel').classList.contains('open')) { $('#panel').classList.remove('open'); history.pushState({ s: 'map' }, ''); return; }
  if (cur) { cur = null; showScreen('home'); renderHome(); }
};
$('#btnBack').onclick = () => history.back();
