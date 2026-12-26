'use strict';
/* Nomad Navigator — shared helpers, state, sounds, voice */
const PAGE_VERSION = '1.3.0';

/* 1.3.0: safety notice — shown once per person (saved on nomad1), once per device for Just look things up */
const SAFETY_POINTS = [
  ['🚦', 'Always obey road signs, closures and local laws.', 'They come before the app\'s directions.'],
  ['🗺', 'Map data can be wrong or out of date.', 'Roads, addresses, businesses, speed limits and turn rules come from OpenStreetMap volunteers, and offline data gets older over time.'],
  ['🚚', 'Truck and RV limits aren\'t guaranteed.', 'Height, width and weight limits are only as complete as the map data. Check clearances yourself.'],
  ['🚧', 'A road or trail on the map isn\'t permission to use it.', 'It may be closed, private, seasonal, or unsafe for your vehicle. Check access and permit rules before you go.'],
  ['📵', 'Don\'t use the device while driving.', 'Set your route before you leave, or let a passenger do it.'],
  ['🧭', 'Don\'t rely on it alone in remote areas or emergencies.', 'Carry paper maps, and tell someone your plans.'],
];
function safetyBody() {
  const b = h('div', { class: 'safety' });
  for (const [ic, t, d] of SAFETY_POINTS) b.append(h('div', { class: 'sp' }, h('span', { class: 'ic' }, ic), h('div', {}, h('b', {}, t), ' ', h('span', { class: 'muted' }, d))));
  b.append(h('p', { class: 'small muted', style: { marginTop: '10px' } }, 'Nomad Navigator is provided "as is", without warranty of any kind (MIT License). You use it at your own risk.'));
  return b;
}
function safetyOk() {
  if (S.me) return !!S.me.safety_ok;
  return lsGet('safetyAck', 0) >= (S.boot?.safety_version || 1);
}
// Shows the notice if it hasn't been accepted. Resolves true once "I understand" is pressed (or already was).
function safetyCheck() {
  if (safetyOk()) return Promise.resolve(true);
  if (S.safetyOpen) return S.safetyOpen;
  S.safetyOpen = new Promise(res => {
    let ok = false;
    modal({ title: '⚠ Before you use Nomad Navigator', body: safetyBody(), help: 'safety',
      buttons: [{ label: 'Later', cls: 'ghost' }, { label: 'I understand', cls: 'primary', onClick: async () => {
        if (S.me) { const r = await api('/api/me/safety', { body: {} }); S.me.safety_ok = r.me.safety_ok; }
        else lsSet('safetyAck', S.boot?.safety_version || 1);
        ok = true;
      } }],
      onClose: () => { S.safetyOpen = null; res(ok); if (ok && S.afterSafety) { const f = S.afterSafety; S.afterSafety = null; setTimeout(f, 300); } } });
  });
  return S.safetyOpen;
}
function showSafety() { modal({ title: '⚠ Safety and disclaimer', body: safetyBody(), help: 'safety' }); }

// 1.2.0: languages for written and spoken directions
const DIR_LANGS = [['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['es-ES', 'Español'], ['fr-FR', 'Français'], ['de-DE', 'Deutsch'],
  ['it-IT', 'Italiano'], ['pt-PT', 'Português (Portugal)'], ['pt-BR', 'Português (Brasil)'], ['nl-NL', 'Nederlands'], ['sv-SE', 'Svenska'],
  ['nb-NO', 'Norsk'], ['da-DK', 'Dansk'], ['fi-FI', 'Suomi'], ['pl-PL', 'Polski'], ['cs-CZ', 'Čeština'], ['el-GR', 'Ελληνικά']];
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/* ---------- global state ---------- */
const S = {
  boot: null, me: null, people: [], rev: 0, guest: false,
  data: { places: [], routes: [], folders: [], recents: [], notices: [], tones: [] },
};

const GUEST_PREFS = {
  units: 'mi', units_set: false, dir_lang: 'en-US', map_style: 'auto', voice: true, voice_name: '', voice_rate: 1,
  tones: { turn: 'chime', arrive: 'bell', notice: 'ping', reroute: 'double' }, tone_volume: 0.8,
  location_source: 'browser', usb_baud: 9600, mode: 'car',
  avoid: { highways: false, tolls: false, ferries: false, unpaved: false },
  vehicle: { height_ft: 11.5, width_ft: 8.5, length_ft: 40, weight_lb: 26000 }, hills: 0.5, hide_my_radio: false,
  keep_screen_on: true,
  cats_on: [], cat_folded: false, labels: true, list_zoom: 'keep', label_size: 'm', label_box: false,
  layers: { base: 'std', contours: false, relief: false, strength: 0.6, spacing: 40, terrain: false },
  parks: { types: ['np', 'sp'], need: [], acts: [], unknown: false, unnamed: false, sort: 'near', state: 'here', camp_who: 'all' },
};

function lsGet(k, d) { try { const v = localStorage.getItem('nn.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }
function lsSet(k, v) { try { localStorage.setItem('nn.' + k, JSON.stringify(v)); } catch { /* storage off */ } }

function prefs() {
  if (S.me) return S.me.prefs;
  return Object.assign({}, GUEST_PREFS, lsGet('guestprefs', {}));
}
async function savePrefs(part) {
  if (S.me) {
    Object.assign(S.me.prefs, part);
    try { const r = await api('/api/me/prefs', { body: part }); S.me.prefs = r.prefs; } catch (e) { toast(e.message, 'bad'); }
  } else {
    lsSet('guestprefs', Object.assign(lsGet('guestprefs', {}), part));
  }
}

/* ---------- api ---------- */
async function api(path, opts = {}) {
  const init = { method: opts.method || (opts.body !== undefined || opts.raw !== undefined ? 'POST' : 'GET'), headers: {}, credentials: 'same-origin' };
  if (opts.raw !== undefined) { init.body = opts.raw; if (opts.type) init.headers['Content-Type'] = opts.type; }
  else if (opts.body !== undefined) { init.body = JSON.stringify(opts.body); init.headers['Content-Type'] = 'application/json'; }
  let r;
  try { r = await fetch(path, init); } catch (e) { throw new Error("Can't reach nomad1. Check the network connection."); }
  let data = null;
  const ct = r.headers.get('Content-Type') || '';
  if (ct.includes('json')) data = await r.json(); else data = await r.text();
  if (!r.ok) {
    if (r.status === 401 && S.me && !opts.quiet401) { S.me = null; showSignin(); }
    throw new Error((data && data.error) || ('Error ' + r.status));
  }
  return data;
}

/* ---------- ui bits ---------- */
function toast(msg, kind = '', ms = 4200) {
  let box = $('#toasts');
  if (!box) { box = h('div', { id: 'toasts' }); document.body.append(box); }
  const t = h('div', { class: 'toast ' + kind }, msg);
  t.onclick = () => t.remove();
  box.append(t);
  setTimeout(() => t.remove(), ms);
}

function modal({ title, body, buttons = [{ label: 'Close' }], wide = false, onClose, help }) {
  const ov = h('div', { class: 'overlay' });
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); onClose && onClose(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  const mb = h('div', { class: 'mb' });
  if (typeof body === 'string') mb.innerHTML = body; else if (body) mb.append(body);
  const mf = h('div', { class: 'mf' });
  for (const b of buttons) {
    const btn = h('button', { class: b.cls || '' }, b.label);
    btn.onclick = async () => {
      if (b.onClick) {
        btn.disabled = true;
        let res;
        try { res = await b.onClick(mb, close); } catch (e) { toast(e.message, 'bad'); res = false; }
        btn.disabled = false;
        if (res === false) return;
      }
      close();
    };
    mf.append(btn);
  }
  const mh = h('div', { class: 'mh' }, h('span', { class: 'grow' }, title));
  if (help) mh.append(helpLink(help));
  mh.append(h('button', { class: 'ghost', title: 'Close', onclick: close }, '✕'));
  const m = h('div', { class: 'modal' + (wide ? ' wide' : '') }, mh, mb, buttons.length ? mf : null);
  ov.append(m);
  ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
  document.body.append(ov);
  setTimeout(() => { const f = $('input,select,textarea', mb); if (f && !wide) f.focus(); }, 30);
  return { el: m, body: mb, close };
}

function confirmBox(title, text, okLabel = 'OK', danger = false) {
  return new Promise(res => {
    let done = false;
    modal({
      title, body: h('div', { html: text }),
      buttons: [{ label: 'Cancel' }, { label: okLabel, cls: danger ? 'danger' : 'primary', onClick: () => { done = true; res(true); } }],
      onClose: () => { if (!done) res(false); },
    });
  });
}

function promptBox(title, label, value = '', okLabel = 'OK') {
  return new Promise(res => {
    let done = false;
    const inp = h('input', { type: 'text', value });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { done = true; res(inp.value.trim()); $('.overlay:last-child')?.remove(); } });
    modal({
      title, body: h('label', { class: 'field' }, h('span', {}, label), inp),
      buttons: [{ label: 'Cancel' }, { label: okLabel, cls: 'primary', onClick: () => { done = true; res(inp.value.trim()); } }],
      onClose: () => { if (!done) res(null); },
    });
  });
}

function menu(anchor, items) {
  $$('.menu').forEach(m => m.remove());
  const m = h('div', { class: 'menu' });
  for (const it of items) {
    if (it === '-') { m.append(h('hr')); continue; }
    if (!it) continue;
    m.append(h('button', { onclick: () => { m.remove(); it.onClick(); } }, it.label));
  }
  document.body.append(m);
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, bottom: anchor.y, right: anchor.x };
  let left = Math.min(r.left, innerWidth - m.offsetWidth - 8);
  let top = r.bottom + 4;
  if (top + m.offsetHeight > innerHeight - 8) top = Math.max(8, (r.top || r.bottom) - m.offsetHeight - 4);
  m.style.left = Math.max(8, left) + 'px'; m.style.top = top + 'px';
  setTimeout(() => document.addEventListener('mousedown', function off(e) {
    if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', off); }
  }), 0);
  return m;
}

function download(name, data, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function pickFile(accept) {
  return new Promise(res => {
    const inp = h('input', { type: 'file', accept, style: { display: 'none' } });
    inp.onchange = () => { res(inp.files[0] || null); inp.remove(); };
    document.body.append(inp); inp.click();
  });
}

/* ---------- formatting ---------- */
function fmtDist(m, units = prefs().units) {
  if (m == null || isNaN(m)) return '';
  if (units === 'mi') {
    const ft = m * 3.28084;
    if (ft < 1000) return Math.round(ft / 10) * 10 + ' ft';
    const mi = m / 1609.344;
    return (mi < 10 ? mi.toFixed(1) : Math.round(mi)) + ' mi';
  }
  if (m < 1000) return Math.round(m / 10) * 10 + ' m';
  const km = m / 1000;
  return (km < 10 ? km.toFixed(1) : Math.round(km)) + ' km';
}
function fmtTime(sec) {
  sec = Math.round(sec || 0);
  if (sec < 60) return '< 1 min';
  const m = Math.round(sec / 60);
  if (m < 60) return m + ' min';
  const hrs = Math.floor(m / 60), mm = m % 60;
  if (hrs >= 24) return Math.floor(hrs / 24) + ' d ' + (hrs % 24) + ' h';
  return hrs + ' h' + (mm ? ' ' + mm + ' min' : '');
}
function fmtClock(ts) { return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
// 1.0.9: "June 2026 (6 months old)" from an OpenStreetMap date like 2026-06-14
function osmAge(d, months) {
  if (!d) return '?';
  const t = Date.parse(d.slice(0, 10) + 'T12:00:00');
  if (isNaN(t)) return d;
  const days = Math.max(0, Math.floor((Date.now() - t) / 86400000)), mo = Math.floor(days / 30.44);
  const when = new Date(t).toLocaleDateString([], { month: 'long', year: 'numeric' });
  const age = mo >= 1 ? mo + ' month' + (mo === 1 ? '' : 's') + ' old' : days + ' day' + (days === 1 ? '' : 's') + ' old';
  const old = months && days > months * 30.44;
  return h('span', { title: d, style: old ? { color: '#d08000', fontWeight: '600' } : {} }, when + ' (' + age + ')');
}
function fmtDate(ts) { return ts ? new Date(ts * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''; }
function fmtBytes(b) {
  if (b == null) return '';
  if (b < 1024) return b + ' B';
  const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
  do { b /= 1024; i++; } while (b >= 1024 && i < 3);
  return (b < 10 ? b.toFixed(1) : Math.round(b)) + ' ' + u[i];
}
function ago(ts) {
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 90) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return Math.round(s / 86400) + ' d ago';
}
function initials(n) { return (n || '?').split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase(); }
function personDot(p, size) {
  const d = h('span', { class: 'dot', style: { background: p?.color || '#888' } }, initials(p?.name));
  if (size) Object.assign(d.style, { width: size + 'px', height: size + 'px' });
  return d;
}
function haversine(a, b) {
  const R = 6371000, p = Math.PI / 180;
  const dlat = (b[1] - a[1]) * p, dlon = (b[0] - a[0]) * p;
  const x = Math.sin(dlat / 2) ** 2 + Math.cos(a[1] * p) * Math.cos(b[1] * p) * Math.sin(dlon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function bearing(a, b) {
  const p = Math.PI / 180;
  const y = Math.sin((b[0] - a[0]) * p) * Math.cos(b[1] * p);
  const x = Math.cos(a[1] * p) * Math.sin(b[1] * p) - Math.sin(a[1] * p) * Math.cos(b[1] * p) * Math.cos((b[0] - a[0]) * p);
  return (Math.atan2(y, x) / p + 360) % 360;
}
function decodePolyline(str, precision = 6) {
  let index = 0, lat = 0, lng = 0; const coords = []; const factor = Math.pow(10, precision);
  while (index < str.length) {
    let b, shift = 0, result = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);
    shift = 0; result = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += (result & 1) ? ~(result >> 1) : (result >> 1);
    coords.push([lng / factor, lat / factor]);
  }
  return coords;
}
function encodePolyline(coords, precision = 6) {
  const f = Math.pow(10, precision); let out = '', plat = 0, plng = 0;
  const enc = v => { v = v < 0 ? ~(v << 1) : (v << 1); let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [lng, lat] of coords) {
    const la = Math.round(lat * f), ln = Math.round(lng * f);
    out += enc(la - plat) + enc(ln - plng); plat = la; plng = ln;
  }
  return out;
}

/* ---------- sounds ---------- */
const BUILTIN_TONES = {
  chime: { label: 'Chime', seq: [[880, 0, .18], [1320, .16, .32]], type: 'sine' },
  bell: { label: 'Bell', seq: [[660, 0, .9], [990, 0, .7], [1320, 0, .5]], type: 'sine' },
  ping: { label: 'Soft ping', seq: [[1200, 0, .25]], type: 'sine' },
  double: { label: 'Double beep', seq: [[1000, 0, .12], [1000, .18, .12]], type: 'square' },
  rise: { label: 'Rising', seq: [[523, 0, .12], [659, .12, .12], [784, .24, .2]], type: 'triangle' },
  horn: { label: 'Low horn', seq: [[220, 0, .4], [277, 0, .4]], type: 'sawtooth' },
  none: { label: 'No sound', seq: [] },
};
const Sound = {
  ctx: null, ok: false,
  unlock() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.ok = this.ctx.state === 'running';
    } catch { this.ok = false; }
    if (this.ok) $('#soundbar')?.remove();
    return this.ok;
  },
  play(name, vol) {
    vol = vol ?? prefs().tone_volume ?? 0.8;
    if (!name || name === 'none') return;
    if (name.startsWith('custom:')) {
      const a = new Audio('/tones/' + name.slice(7));
      a.volume = Math.max(0, Math.min(1, vol));
      a.play().catch(() => soundBlocked());
      return;
    }
    const t = BUILTIN_TONES[name] || BUILTIN_TONES.chime;
    if (!this.unlock()) { soundBlocked(); return; }
    const c = this.ctx, now = c.currentTime;
    for (const [f, st, dur] of t.seq) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = t.type || 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + st);
      g.gain.exponentialRampToValueAtTime(0.35 * vol, now + st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + st + dur);
      o.connect(g).connect(c.destination); o.start(now + st); o.stop(now + st + dur + 0.05);
    }
  },
  event(ev) { this.play(prefs().tones?.[ev] || 'none'); },
};
function soundBlocked() {
  if ($('#soundbar')) return;
  const b = h('div', { id: 'soundbar' }, '🔇 Click anywhere on this page to turn on sounds and spoken directions.');
  document.body.append(b);
}
document.addEventListener('pointerdown', () => { Sound.unlock(); }, { capture: true });

function toneOptions(selected) {
  const sel = h('select');
  for (const [k, t] of Object.entries(BUILTIN_TONES)) sel.append(h('option', { value: k, selected: k === selected }, t.label));
  if (S.data.tones.length) {
    const og = h('optgroup', { label: 'My custom tones' });
    for (const t of S.data.tones) og.append(h('option', { value: 'custom:' + t.id, selected: 'custom:' + t.id === selected }, '🎵 ' + t.name));
    sel.append(og);
  }
  return sel;
}

/* ---------- voice ---------- */
const Voice = {
  voices: [],
  // 1.2.0: voices for the chosen directions language
  load() { try { const lp = (prefs().dir_lang || 'en-US').slice(0, 2).toLowerCase(); this.voices = speechSynthesis.getVoices().filter(v => (v.lang || '').toLowerCase().startsWith(lp) || !v.lang); } catch { this.voices = []; } },
  say(text, force) {
    const p = prefs();
    if (!text || (!p.voice && !force) || !('speechSynthesis' in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const lang = p.dir_lang || 'en-US', lp = lang.slice(0, 2).toLowerCase();
      const all = speechSynthesis.getVoices();
      let v = all.find(v => v.name === p.voice_name);
      if (!v || !(v.lang || '').toLowerCase().startsWith(lp)) v = all.find(x => (x.lang || '').toLowerCase() === lang.toLowerCase()) || all.find(x => (x.lang || '').toLowerCase().startsWith(lp)) || v;
      if (v) u.voice = v;
      u.rate = p.voice_rate || 1;
      u.lang = v?.lang || lang;
      speechSynthesis.speak(u);
    } catch { /* no voice */ }
  },
};
if ('speechSynthesis' in window) { Voice.load(); speechSynthesis.onvoiceschanged = () => Voice.load(); }

/* ---------- help ---------- */
function helpLink(topic) {
  return h('button', { class: 'q', title: 'Help', onclick: e => { e.stopPropagation(); openHelp(topic); } }, '?');
}
