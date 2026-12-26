'use strict';
/* Top bar, search, categories, side panel (Directions / Places / Recent) */
const MODES = [
  ['car', '🚗', 'Car'], ['truck', '🚚', 'Truck/RV'], ['motorcycle', '🏍', 'Moto'],
  ['bike', '🚲', 'Bike'], ['walk', '🚶', 'Walk'], ['scooter', '🛵', 'Scooter'],
];
const CATS = [['gas', '⛽ Gas'], ['food', '🍔 Food'], ['grocery', '🛒 Grocery'], ['hospital', '🏥 Hospital'], ['pharmacy', '💊 Pharmacy'],
  ['lodging', '🛏 Lodging'], ['camp', '⛺ Camp'], ['water', '💧 Water'], ['parking', '🅿 Parking'], ['rest', '🚻 Rest area'], ['parks', '🏞 Parks']];
const KIND_ICON = { 0: '🏙', 1: '🏪', 2: '🛣', 3: '🏠', 4: '⛰', 5: '🏞', 9: '🌐' };
const CAT_ICON = { 'amenity=fuel': '⛽', 'amenity=restaurant': '🍽', 'amenity=fast_food': '🍔', 'amenity=cafe': '☕', 'shop=supermarket': '🛒', 'shop=convenience': '🏪', 'amenity=hospital': '🏥', 'healthcare=hospital': '🏥', 'amenity=clinic': '🩺', 'amenity=pharmacy': '💊', 'tourism=hotel': '🏨', 'tourism=motel': '🛏', 'tourism=camp_site': '⛺', 'tourism=caravan_site': '🚐', 'amenity=drinking_water': '💧', 'amenity=water_point': '💧', 'natural=spring': '💧', 'amenity=parking': '🅿', 'highway=rest_area': '🚻', 'highway=trailhead': '🥾', 'natural=peak': '⛰', 'leisure=park': '🌳', 'highway=trail': '🥾', 'amenity=school': '🏫', 'amenity=police': '🚓', 'amenity=fire_station': '🚒', 'aeroway=aerodrome': '✈', 'amenity=place_of_worship': '⛪', 'boundary=national_park': '🏞', 'boundary=protected_area': '🌲', 'leisure=nature_reserve': '🌿', 'natural=water': '🌊', 'water=lake': '🌊', 'water=reservoir': '🌊', 'landuse=reservoir': '🌊', 'natural=bay': '🌊', 'waterway=river': '〰', 'natural=valley': '⛰', 'natural=ridge': '🏔', 'natural=mountain_range': '🏔', 'landuse=forest': '🌲', 'place=island': '🏝', 'tourism=attraction': '⭐', 'tourism=theme_park': '🎢', 'tourism=zoo': '🦁', 'tourism=information': 'ℹ️', 'tourism=viewpoint': '🔭', 'amenity=ranger_station': '🛖' };
function resIcon(r) { return CAT_ICON[r.cat] || KIND_ICON[r.kind] || '📍'; }

const D = {
  mode: 'car', stops: [null, null], routes: [], sel: 0, pick: null, avoid: {}, hills: 0.5, busy: false, err: '', seq: 0,
  speed: null,
};
let TAB = 'dir';

/* ---------- top bar ---------- */
function buildTop() {
  const unread = () => S.data.notices.filter(n => !n.read).length;
  const top = h('div', { id: 'top' },
    h('div', { class: 'brand' }, h('img', { src: '/favicon.svg', alt: '' }), h('span', { class: 'bt' }, 'Nomad Navigator')),
    h('div', { id: 'searchwrap' }, h('span', { class: 'sicon' }, '🔍'),
      h('input', { id: 'search', type: 'search', placeholder: 'Search address, business, place or coordinates', autocomplete: 'off' }),
      h('div', { id: 'results', class: 'hidden' })),
    h('button', { class: 'topbtn', title: 'Help', onclick: () => openHelp() }, '❓'),
    S.me ? h('button', { class: 'topbtn', id: 'bell', title: 'Notices', onclick: e => openNotices(e.currentTarget) }, '🔔', unread() ? h('span', { class: 'badge' }, unread()) : null) : null,
    h('button', { id: 'namebtn', class: 'ghost', onclick: e => nameMenu(e.currentTarget) }, S.me ? personDot(S.me) : h('span', { class: 'dot', style: { background: '#888' } }, '👤'), h('span', { class: 'small' }, S.me ? S.me.name : 'Guest')),
    h('button', { class: 'topbtn', title: 'Settings', onclick: () => openSettings() }, '⚙'),
  );
  document.body.append(top);
  setupSearch();
  const cats = h('div', { id: 'cats' });
  for (const [k, label] of CATS) cats.append(h('button', { 'data-c': k, title: 'Show or hide ' + label.slice(2).trim() + ' on the map (several can be on)', onclick: () => toggleCat(k) }, label));
  document.body.append(cats);
}
function refreshBell() {
  const b = $('#bell'); if (!b) return;
  $('.badge', b)?.remove();
  const n = S.data.notices.filter(x => !x.read).length;
  if (n) b.append(h('span', { class: 'badge' }, n));
}

function nameMenu(anchor) {
  menu(anchor, [
    S.me ? { label: '👤 My settings', onClick: () => openSettings('me') } : null,
    S.me ? { label: '🔒 Change my PIN', onClick: () => openSettings('pin') } : null,
    { label: '🔁 Switch person', onClick: () => showSignin(true) },
    S.me ? { label: '🚪 Sign out', onClick: signOut } : null,
    '-',
    { label: '📥 Import / Export', onClick: () => openSettings('io') },
    { label: '🔐 Get nomad1 certificate (https)', onClick: () => openHelp('https') },
    { label: '📱 N-Navigator for Android', onClick: () => openHelp('android') },
    { label: '❓ Help', onClick: () => openHelp() },
    { label: 'ℹ️ About', onClick: () => openSettings('about') },
  ]);
}

async function signOut() {
  if (Nav.active) Nav.stop();
  try { await api('/api/signout', { body: {} }); } catch { /* ignore */ }
  S.me = null; lsSet('guestOk', false); location.reload();
}

function openNotices(anchor) {
  const m = menu(anchor, []);
  m.style.width = '320px'; m.style.maxHeight = '60vh'; m.style.overflow = 'auto';
  if (!S.data.notices.length) m.append(h('div', { class: 'empty' }, 'No notices.'));
  for (const n of S.data.notices) {
    const row = h('div', { class: 'notice' + (n.read ? '' : ' unread') }, h('div', {}, n.text), h('div', { class: 'tiny muted' }, ago(n.t)));
    row.style.cursor = n.ref ? 'pointer' : '';
    row.onclick = () => {
      if (n.ref === 'road') { m.remove(); openSettings('road'); return; }
      if (n.ref === 'fixes') { m.remove(); openSettings('fixes'); return; }
      const pl = S.data.places.find(p => p.id === n.ref);
      if (pl) { m.remove(); flyTo(pl.lat, pl.lon); showCard({ name: pl.name, line2: pl.address, lat: pl.lat, lon: pl.lon, place: pl }); return; }
      const rt = S.data.routes.find(r => r.id === n.ref);
      if (rt) { m.remove(); openSavedRoute(rt); return; }
      const f = S.data.folders.find(x => x.id === n.ref);
      if (f) { m.remove(); setTab('places'); }
    };
    m.append(row);
  }
  if (S.data.notices.length) m.append(h('div', { class: 'row', style: { padding: '6px' } }, h('button', { class: 'small', onclick: async () => { await api('/api/notices/read', { body: { clear: true } }); m.remove(); await loadState(); } }, 'Clear all')));
  if (S.data.notices.some(n => !n.read)) api('/api/notices/read', { body: {} }).then(loadState).catch(() => {});
}

/* ---------- search ---------- */
function setupSearch() {
  const inp = $('#search'), box = $('#results');
  let timer = null, items = [], sel = -1, seq = 0;
  const close = () => { box.classList.add('hidden'); sel = -1; };
  const render = () => {
    box.innerHTML = '';
    if (!items.length) { box.append(h('div', { class: 'empty' }, S.boot.road.search ? 'Nothing found.' : 'Search needs road data. An Admin can build it in ⚙ › Admin › Road data.')); }
    items.forEach((r, i) => {
      box.append(h('div', { class: 'res' + (i === sel ? ' sel' : ''), onmousedown: e => { e.preventDefault(); choose(r); } },
        h('div', { class: 'ri' }, resIcon(r)),
        h('div', { class: 'grow' }, h('div', { class: 'rn' }, r.name), h('div', { class: 'rl' }, r.line2 || '')),
        r.km != null ? h('div', { class: 'rd' }, fmtDist(r.km * 1000)) : null));
    });
    box.classList.remove('hidden');
  };
  const choose = r => {
    close(); inp.blur();
    if (!r.area || prefs().list_zoom !== 'zoom') flyTo(r.lat, r.lon, r.kind === 0 ? 12 : 16);
    showCard(r);
    drawResults([r]);
    if (S.me) api('/api/recents', { body: { type: 'search', label: r.name, line2: r.line2, data: { lat: r.lat, lon: r.lon, name: r.name, line2: r.line2, kind: r.kind, cat: r.cat, id: r.id, area: r.area } } }).catch(() => {});
  };
  inp.addEventListener('input', () => {
    clearTimeout(timer);
    const q = inp.value.trim();
    if (q.length < 2) { close(); return; }
    timer = setTimeout(async () => {
      const my = ++seq; const c = map.getCenter();
      try {
        const r = await api(`/api/search?q=${encodeURIComponent(q)}&lat=${c.lat}&lon=${c.lng}`);
        if (my !== seq) return;
        items = r.results; sel = -1; render();
      } catch (e) { toast(e.message, 'bad'); }
    }, 220);
  });
  inp.addEventListener('keydown', e => {
    if (box.classList.contains('hidden')) return;
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); render(); e.preventDefault(); }
    else if (e.key === 'Enter') { if (items[sel >= 0 ? sel : 0]) choose(items[sel >= 0 ? sel : 0]); }
    else if (e.key === 'Escape') close();
  });
  inp.addEventListener('blur', () => setTimeout(close, 150));
  inp.addEventListener('focus', () => { if (items.length && inp.value.trim().length >= 2) render(); });
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,textarea,select') || $('.overlay')) return;
    if (e.key === '/') { e.preventDefault(); inp.focus(); }
    if (e.key === '?') openHelp();
  });
}

let activeCat = null;
// 1.0.6: the buttons toggle (several can be on); see cats.js. Kept for older links.
function runCategory(c) { if (!catOn().has(c)) toggleCat(c); }
async function runCategoryOld(c, again = false) {
  if (!again) {
    $$('#cats button').forEach(b => b.classList.toggle('on', b.dataset.c === c && activeCat !== c));
    if (activeCat === c) { activeCat = null; drawResults([]); $('#results').classList.add('hidden'); return; }
    activeCat = c;
  }
  const ctr = map.getCenter();
  try {
    const camp = c === 'camp';
    const r = await api(`/api/category?c=${c}&lat=${ctr.lat}&lon=${ctr.lng}` + (camp ? '&' + campQuery() : ''));
    if (!r.ready) { toast('Nearby search needs road data. An Admin can build it in ⚙ › Admin › Road data.', 'bad'); return; }
    if (!r.results.length && !(camp && r.details)) { toast('None found nearby.'); drawResults([]); return; }
    drawResults(r.results);
    if (r.results.length && !again) fitCoords(r.results.slice(0, 12).map(x => [x.lon, x.lat]).concat([[ctr.lng, ctr.lat]]));
    const box = $('#results'); box.innerHTML = '';
    box.append(h('div', { class: 'res', style: { cursor: 'default', fontWeight: 600 } }, CATS.find(x => x[0] === c)[1] + ' — nearest first', h('span', { class: 'grow' }), h('button', { class: 'small ghost', title: 'Close', onmousedown: e => { e.preventDefault(); box.classList.add('hidden'); activeCat = null; drawResults([]); $$('#cats button').forEach(b => b.classList.remove('on')); } }, '✕')));
    if (camp && r.details) box.append(campFilterBar(() => runCategory('camp', true), r.hidden));
    if (!r.results.length) box.append(h('div', { class: 'small muted', style: { padding: '8px' } }, 'None nearby match these filters.'));
    for (const x of r.results) {
      box.append(h('div', { class: 'res', onmousedown: e => { e.preventDefault(); flyTo(x.lat, x.lon); showCard(x); } },
        h('div', { class: 'ri' }, resIcon(x)), h('div', { class: 'grow' }, h('div', { class: 'rn' }, x.name), h('div', { class: 'rl' }, x.line2 || '')),
        h('div', { class: 'rd' }, fmtDist(x.km * 1000))));
    }
    box.classList.remove('hidden');
  } catch (e) { toast(e.message, 'bad'); }
}

/* ---------- panel ---------- */
function buildPanel() {
  const p = h('div', { id: 'panel' },
    h('div', { class: 'tabs' },
      h('button', { 'data-t': 'dir', onclick: () => setTab('dir') }, '🧭 Directions'),
      h('button', { 'data-t': 'places', onclick: () => setTab('places') }, '⭐ Places'),
      h('button', { 'data-t': 'recent', onclick: () => setTab('recent') }, '🕘 Recent'),
      h('button', { 'data-t': 'parks', onclick: () => setTab('parks') }, '🏞 Parks'),
      h('button', { class: 'collapse', title: 'Hide / show', onclick: togglePanel }, '▾')),
    h('div', { class: 'pbody', id: 'pbody' }));
  document.body.append(p);
  if (lsGet('panelCollapsed', false)) togglePanel();
}
function togglePanel() {
  const p = $('#panel'); p.classList.toggle('collapsed');
  const c = p.classList.contains('collapsed');
  document.body.classList.toggle('panel-collapsed', c);
  $('.collapse', p).textContent = c ? '▴' : '▾';
  lsSet('panelCollapsed', c);
}
function setTab(t) {
  TAB = t;
  const p = $('#panel');
  if (p.classList.contains('collapsed')) togglePanel();
  renderPanel();
}
function renderPanel() {
  $$('#panel .tabs button[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === TAB));
  const body = $('#pbody'); if (!body) return;
  const keep = body.scrollTop;
  body.innerHTML = '';
  if (TAB === 'dir') body.append(renderDirections());
  else if (TAB === 'places') body.append(renderPlaces());
  else if (TAB === 'parks') body.append(renderParks());
  else body.append(renderRecent());
  body.scrollTop = keep;
}

/* ---------- directions ---------- */
function renderDirections() {
  const wrap = h('div');
  if (!S.boot.road.ready) {
    wrap.append(h('div', { class: 'note warn' }, S.boot.road.building ? '⏳ Road data is being built. Directions will work when it finishes.' : '🗺 Directions need road data. ', !S.boot.road.building ? (S.me?.admin ? h('a', { href: '#', onclick: e => { e.preventDefault(); openSettings('road'); } }, 'Build it now') : 'Ask an Admin to build it in ⚙ › Admin › Road data.') : null));
  }
  const modes = h('div', { class: 'modes' });
  for (const [k, ic, label] of MODES) modes.append(h('button', { class: D.mode === k ? 'on' : '', title: label, onclick: () => { D.mode = k; savePrefs({ mode: k }); renderPanel(); computeRoute(); } }, ic, h('span', {}, label)));
  wrap.append(modes);
  const n = D.stops.length;
  D.stops.forEach((s, i) => {
    const color = i === 0 ? '#1e9e5a' : i === n - 1 ? '#d64545' : '#f2994a';
    const inp = h('input', { type: 'text', placeholder: i === 0 ? 'Start (or 📍 my location)' : i === n - 1 ? 'Destination' : 'Stop ' + i, value: s?.name || '' });
    const sugg = h('div', { class: 'sugg hidden' });
    const row = h('div', { class: 'stop', draggable: false },
      h('span', { class: 'grip', title: 'Drag to reorder', draggable: true }, '⋮⋮'),
      h('span', { class: 'sm', style: { background: color } }, String.fromCharCode(65 + Math.min(i, 25))),
      inp,
      h('button', { class: 'ghost small', title: 'Use my location', onclick: () => useMyLocation(i) }, '📍'),
      h('button', { class: 'ghost small', title: 'Click the map to set this stop', onclick: () => { D.pick = i; map.getCanvas().style.cursor = 'crosshair'; toast('Click the map to set ' + (i === 0 ? 'the start' : 'this stop') + '.'); } }, '🗺'),
      n > 2 ? h('button', { class: 'ghost small', title: 'Remove stop', onclick: () => { D.stops.splice(i, 1); renderPanel(); drawStops(); computeRoute(); } }, '✕') : null,
      sugg);
    setupStopInput(inp, sugg, i);
    const grip = $('.grip', row);
    grip.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move'; });
    row.addEventListener('dragover', e => { e.preventDefault(); row.classList.add('dragover'); });
    row.addEventListener('dragleave', () => row.classList.remove('dragover'));
    row.addEventListener('drop', e => {
      e.preventDefault(); row.classList.remove('dragover');
      const from = +e.dataTransfer.getData('text/plain');
      if (isNaN(from) || from === i) return;
      const [x] = D.stops.splice(from, 1); D.stops.splice(i, 0, x);
      renderPanel(); drawStops(); computeRoute();
    });
    wrap.append(row);
  });
  wrap.append(h('div', { class: 'row', style: { marginBottom: '4px' } },
    n < 10 ? h('button', { class: 'small', onclick: () => { D.stops.push(null); renderPanel(); } }, '+ Add stop') : h('span', { class: 'tiny muted' }, '10 stops is the most.'),
    h('button', { class: 'small', title: 'Reverse', onclick: () => { D.stops.reverse(); renderPanel(); drawStops(); computeRoute(); } }, '⇅ Reverse'),
    h('span', { class: 'grow' }),
    h('button', { class: 'small ghost', onclick: clearDirections }, 'Clear')));

  // options
  const opt = h('details', { class: 'opts', open: lsGet('optsOpen', false) });
  opt.addEventListener('toggle', () => lsSet('optsOpen', opt.open));
  opt.append(h('summary', {}, 'Route options'));
  const car = ['car', 'truck', 'motorcycle', 'scooter'].includes(D.mode);
  const av = (k, label, show = true) => show ? h('label', {}, h('input', { type: 'checkbox', checked: !!D.avoid[k], onchange: e => { D.avoid[k] = e.target.checked; savePrefs({ avoid: Object.assign({}, D.avoid) }); computeRoute(); } }), label) : null;
  opt.append(av('highways', 'Avoid highways', car), av('tolls', 'Avoid toll roads', car), av('ferries', 'Avoid ferries'), av('unpaved', 'Avoid unpaved / dirt roads', car));
  if (D.mode === 'truck') {
    const v = prefs().vehicle;
    opt.append(h('div', { class: 'small muted' }, `Truck/RV: ${v.height_ft} ft high, ${v.width_ft} ft wide, ${v.length_ft} ft long, ${Number(v.weight_lb).toLocaleString()} lb `, h('a', { href: '#', onclick: e => { e.preventDefault(); openSettings('me'); } }, 'change'), helpLink('truck')));
  }
  if (S.boot.road.current?.hills && ['bike', 'walk', 'scooter'].includes(D.mode)) {
    const sl = h('input', { type: 'range', min: 0, max: 1, step: 0.1, value: D.hills, style: { width: '100%' }, onchange: e => { D.hills = +e.target.value; savePrefs({ hills: D.hills }); computeRoute(); } });
    opt.append(h('div', { class: 'small' }, 'Hills: flattest ', sl, ' don\'t care', helpLink('hills')));
  }
  wrap.append(opt);

  if (D.busy) wrap.append(h('div', { class: 'muted small' }, '⏳ Finding routes…'));
  if (D.err) wrap.append(h('div', { class: 'note bad' }, D.err));
  if (D.routes.length) {
    D.routes.forEach((r, i) => {
      const via = biggestRoads(r);
      const climb = r.climb != null ? ` · ⛰ ${prefs().units === 'mi' ? Math.round(r.climb * 3.28084) + ' ft' : Math.round(r.climb) + ' m'} climb` : '';
      wrap.append(h('div', { class: 'alt' + (i === D.sel ? ' on' : ''), onclick: () => selectRoute(i) },
        h('div', { class: 'row' }, h('span', { class: 'big' }, fmtTime(r.time)), h('span', { class: 'muted' }, fmtDist(r.length)), h('span', { class: 'grow' }), i === 0 ? h('span', { class: 'pill ok' }, 'Best') : null),
        h('div', { class: 'small muted' }, (via ? 'via ' + via : '') + climb + (r.summary.has_toll ? ' · tolls' : '') + (r.summary.has_ferry ? ' · ferry' : '') + ' · arrive ' + fmtClock(Date.now() + r.time * 1000))));
    });
    const r = D.routes[D.sel];
    wrap.append(h('div', { class: 'actions' },
      h('button', { class: 'primary', onclick: () => Nav.start(false) }, '▶ Start'),
      h('button', { onclick: () => Nav.start(true), title: 'Drive the route by itself to try navigation' }, '▶ Practice'),
      S.me ? h('button', { onclick: saveRoute }, '💾 Save') : null,
      h('button', { onclick: shareRoute }, '🔗 Link'),
      h('button', { onclick: printRoute }, '🖨 Print'),
      h('button', { onclick: exportGpx }, '⬇ GPX')));
    const mans = h('div', { class: 'mans' });
    const mult = prefs().units === 'mi' ? 1609.344 : 1000;
    r.mans.forEach(m => {
      mans.append(h('div', { class: 'man', onclick: () => { const c = r.coords[m.b]; map.flyTo({ center: c, zoom: 17 }); } },
        h('div', { class: 'mi' }, manIcon(m.type)), h('div', { class: 'grow' }, m.instruction),
        m.length ? h('div', { class: 'md' }, fmtDist(m.length * mult)) : null));
    });
    wrap.append(mans);
  } else if (!D.busy && !D.err && D.stops.filter(Boolean).length < 2) {
    wrap.append(h('div', { class: 'empty' }, 'Search for a place, or tap the map, then choose 🧭 Directions here.'));
  }
  return wrap;
}

function biggestRoads(r) {
  const names = {};
  for (const m of r.mans) {
    const nm = (m.street_names || [])[0];
    if (nm && m.length) names[nm] = (names[nm] || 0) + m.length;
  }
  return Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]).join(', ');
}

function manIcon(t) {
  const M = { 1: '🟢', 2: '🟢', 3: '🟢', 4: '🏁', 5: '🏁', 6: '🏁', 7: '⬆', 8: '⬆', 9: '↗', 10: '➡', 11: '↘', 12: '↩', 13: '↪', 14: '↙', 15: '⬅', 16: '↖', 17: '⬆', 18: '↗', 19: '↖', 20: '↗', 21: '↖', 22: '⬆', 23: '↗', 24: '↖', 25: '⤨', 26: '🔄', 27: '↗', 28: '⛴', 29: '⛴', 37: '↗', 38: '↖' };
  return M[t] || '⬆';
}

function setupStopInput(inp, sugg, i) {
  let timer = null, seq = 0;
  const hide = () => sugg.classList.add('hidden');
  inp.addEventListener('focus', () => showSugg([]));
  inp.addEventListener('blur', () => setTimeout(hide, 180));
  const showSugg = list => {
    sugg.innerHTML = '';
    sugg.append(h('div', { class: 'res', onmousedown: e => { e.preventDefault(); hide(); useMyLocation(i); } }, h('div', { class: 'ri' }, '📍'), h('div', { class: 'rn' }, 'My location')));
    for (const p of S.data.places.slice(0, list.length ? 0 : 5)) {
      sugg.append(h('div', { class: 'res', onmousedown: e => { e.preventDefault(); hide(); setStop(i, { name: p.name, lat: p.lat, lon: p.lon }); } }, h('div', { class: 'ri' }, p.icon || '📍'), h('div', {}, h('div', { class: 'rn' }, p.name), h('div', { class: 'rl' }, 'Saved place'))));
    }
    for (const r of list) {
      sugg.append(h('div', { class: 'res', onmousedown: e => { e.preventDefault(); hide(); setStop(i, Object.assign({ name: r.name + (r.kind === 3 ? ', ' + (r.line2 || '').split(',')[0] : ''), lat: r.lat, lon: r.lon }, r.area ? { area: true } : {})); } },
        h('div', { class: 'ri' }, resIcon(r)), h('div', { class: 'grow' }, h('div', { class: 'rn' }, r.name), h('div', { class: 'rl' }, r.line2 || ''))));
    }
    sugg.classList.remove('hidden');
  };
  inp.addEventListener('input', () => {
    clearTimeout(timer);
    const q = inp.value.trim();
    if (q.length < 2) { showSugg([]); return; }
    timer = setTimeout(async () => {
      const my = ++seq; const c = map.getCenter();
      try {
        const r = await api(`/api/search?q=${encodeURIComponent(q)}&lat=${c.lat}&lon=${c.lng}`);
        if (my === seq) showSugg(r.results.slice(0, 8));
      } catch { /* ignore */ }
    }, 220);
  });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { const first = $('.res:nth-child(2)', sugg); if (first) first.dispatchEvent(new MouseEvent('mousedown')); } });
}

function setStop(i, s) { D.stops[i] = s; renderPanel(); drawStops(); computeRoute(); }

async function useMyLocation(i) {
  const fix = Loc.last && Date.now() - Loc.last.t < 60000 ? Loc.last : await Loc.once();
  if (!fix) return;
  setStop(i, { name: 'My location', lat: fix.lat, lon: fix.lon, me: true });
}

function directionsTo(it) {
  setTab('dir');
  const s = { name: it.name, lat: +it.lat, lon: +it.lon };
  if (it.area) s.area = true;   // a park or lake: directions go to its nearest road
  const last = D.stops.length - 1;
  D.stops[last] = s;
  if (!D.stops[0] && Loc.last && Date.now() - Loc.last.t < 120000) D.stops[0] = { name: 'My location', lat: Loc.last.lat, lon: Loc.last.lon, me: true };
  renderPanel(); drawStops(); computeRoute();
  if (!D.stops[0]) setTimeout(() => $('#pbody .stop input')?.focus(), 50);
}
function directionsFrom(it) {
  setTab('dir'); D.stops[0] = { name: it.name, lat: +it.lat, lon: +it.lon };
  renderPanel(); drawStops(); computeRoute();
}
function addStop(it) {
  setTab('dir');
  if (D.stops.length >= 10) { toast('10 stops is the most.', 'bad'); return; }
  const s = { name: it.name, lat: +it.lat, lon: +it.lon };
  const empty = D.stops.findIndex(x => !x);
  if (empty >= 0) D.stops[empty] = s; else D.stops.splice(D.stops.length - 1, 0, s);
  renderPanel(); drawStops(); computeRoute();
}
function clearDirections() {
  D.stops = [null, null]; D.routes = []; D.err = ''; D.sel = 0;
  renderPanel(); drawStops(); drawRoutes(); S.showTrack = null; drawTrack();
}

let routeTimer = null;
function computeRoute(opts = {}) {
  clearTimeout(routeTimer);
  routeTimer = setTimeout(() => doRoute(opts), 150);
}
async function doRoute({ fit = true } = {}) {
  const stops = D.stops.filter(Boolean);
  if (stops.length < 2) { D.routes = []; D.err = ''; drawRoutes(); renderPanel(); return; }
  const my = ++D.seq;
  D.busy = true; D.err = ''; renderPanel();
  try {
    const p = prefs();
    const r = await api('/api/route', { body: { stops, mode: D.mode, avoid: D.avoid, vehicle: p.vehicle, alternates: stops.length === 2, hills: D.hills, units: p.units, language: p.dir_lang || 'en-US' } });
    if (my !== D.seq) return;
    D.routes = r.routes.map(processRoute); D.sel = 0;
    drawRoutes();
    if (fit && !Nav.active) fitCoords(D.routes[0].coords);
    if (S.me && !Nav.active) api('/api/recents', { body: { type: 'route', label: stops.map(s => s.name).join(' → ').slice(0, 150), line2: MODES.find(m => m[0] === D.mode)[2] + ' · ' + fmtDist(D.routes[0].length), data: { stops: stops.filter(s => !s.me), mode: D.mode } } }).catch(() => {});
  } catch (e) {
    if (my !== D.seq) return;
    D.routes = []; D.err = e.message; drawRoutes();
  } finally {
    if (my === D.seq) { D.busy = false; renderPanel(); }
  }
}

function processRoute(r) {
  const coords = [], mans = [];
  let climb = null;
  r.legs.forEach((leg, li) => {
    const c = decodePolyline(leg.shape);
    const off = coords.length;
    coords.push(...c);
    for (const m of leg.maneuvers) mans.push(Object.assign({}, m, { b: m.begin_shape_index + off, e: m.end_shape_index + off, leg: li, last: li === r.legs.length - 1 }));
    if (leg.elevation && leg.elevation.length > 1) {
      climb = climb || 0;
      for (let k = 1; k < leg.elevation.length; k++) { const d = leg.elevation[k] - leg.elevation[k - 1]; if (d > 0) climb += d; }
    }
  });
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
  return { coords, mans, cum, length: cum[cum.length - 1], time: r.summary.time, summary: r.summary, legs: r.legs, climb };
}

function selectRoute(i) { D.sel = i; drawRoutes(); renderPanel(); }

async function saveRoute() {
  const stops = D.stops.filter(Boolean);
  const name = await promptBox('Save route', 'Name', stops.map(s => s.name).slice(0, 2).join(' → ').slice(0, 70));
  if (name == null) return;
  const r = D.routes[D.sel];
  try {
    await api('/api/routes', { body: { name, stops: stops.filter(s => !s.me || true), mode: D.mode, avoid: D.avoid, distance: r.length, time: r.time } });
    toast('Saved in ⭐ Places.', 'ok'); loadState();
  } catch (e) { toast(e.message, 'bad'); }
}
function routeLink() {
  const stops = D.stops.filter(Boolean);
  return location.origin + '/#r=' + D.mode + ';' + stops.map(s => `${(+s.lat).toFixed(6)},${(+s.lon).toFixed(6)},${encodeURIComponent(s.name)}`).join(';');
}
function shareRoute() {
  const link = routeLink();
  navigator.clipboard?.writeText(link).then(() => toast('Link copied. Open it on another device on your network.', 'ok')).catch(() => promptBox('Route link', 'Copy this link:', link));
}
function openLinkFromHash() {
  const m = location.hash.match(/^#r=([a-z]+);(.+)$/);
  if (!m) return;
  D.mode = m[1];
  D.stops = m[2].split(';').map(x => { const [a, b, ...n] = x.split(','); return { lat: +a, lon: +b, name: decodeURIComponent(n.join(',')) || 'Stop' }; }).filter(s => !isNaN(s.lat));
  while (D.stops.length < 2) D.stops.push(null);
  history.replaceState(null, '', '/');
  setTab('dir'); drawStops(); computeRoute();
}
function exportGpx() {
  const r = D.routes[D.sel]; const stops = D.stops.filter(Boolean);
  const x = s => esc(s);
  let g = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Nomad Navigator" xmlns="http://www.topografix.com/GPX/1/1">\n';
  stops.forEach(s => { g += `<wpt lat="${s.lat}" lon="${s.lon}"><name>${x(s.name)}</name></wpt>\n`; });
  g += '<rte><name>' + x(stops.map(s => s.name).join(' to ')) + '</name>\n';
  stops.forEach(s => { g += `<rtept lat="${s.lat}" lon="${s.lon}"><name>${x(s.name)}</name></rtept>\n`; });
  g += '</rte>\n<trk><name>' + x(stops.map(s => s.name).join(' to ')) + '</name><trkseg>\n';
  r.coords.forEach(c => { g += `<trkpt lat="${c[1].toFixed(6)}" lon="${c[0].toFixed(6)}"/>\n`; });
  g += '</trkseg></trk>\n</gpx>\n';
  download('nomad-navigator-route.gpx', g, 'application/gpx+xml');
}
function printRoute() {
  const r = D.routes[D.sel]; const stops = D.stops.filter(Boolean);
  let img = '';
  try { img = map.getCanvas().toDataURL('image/jpeg', 0.85); } catch { /* ignore */ }
  const mult = prefs().units === 'mi' ? 1609.344 : 1000;
  const rows = r.mans.map((m, i) => `<tr><td>${i + 1}</td><td>${manIcon(m.type)}</td><td>${esc(m.instruction)}</td><td style="white-space:nowrap">${m.length ? fmtDist(m.length * mult) : ''}</td></tr>`).join('');
  const w = window.open('', '_blank');
  if (!w) { toast('Allow pop-ups to print.', 'bad'); return; }
  w.document.write(`<!DOCTYPE html><html><head><title>Nomad Navigator — Directions</title><style>body{font:14px system-ui,sans-serif;margin:24px;color:#111}h1{font-size:20px;margin:0 0 4px}table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #ddd;padding:6px}img{max-width:100%;border:1px solid #ccc;margin:10px 0}</style></head><body>
<h1>🧭 ${esc(stops.map(s => s.name).join(' → '))}</h1>
<div>${esc(MODES.find(m => m[0] === D.mode)[2])} · ${fmtDist(r.length)} · ${fmtTime(r.time)} · printed ${new Date().toLocaleString()}</div>
${img ? `<img src="${img}">` : ''}
<table>${rows}</table><p style="color:#666;font-size:12px">Road data © OpenStreetMap contributors. Obey road signs; map data may be out of date. Nomad Navigator is provided as is, without warranty.</p>
<script>setTimeout(()=>print(),400)<\/script></body></html>`);
  w.document.close();
}

/* ---------- places ---------- */
function canEditItem(it) {
  if (!S.me) return false;
  if (it.folder) { const f = S.data.folders.find(x => x.id === it.folder); return f && (f.role === 'owner' || f.role === 'edit'); }
  return it.owner === S.me.id;
}

function renderPlaces() {
  const wrap = h('div');
  if (!S.me) { wrap.append(h('div', { class: 'empty' }, 'Sign in to save places and routes.'), h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'primary', onclick: () => showSignin(true) }, 'Sign in'))); return wrap; }
  wrap.append(h('div', { class: 'row', style: { marginBottom: '8px' } },
    h('button', { class: 'small', onclick: () => editFolder() }, '+ Folder'),
    h('button', { class: 'small', onclick: () => openSettings('io') }, '📥 Import / Export'),
    h('span', { class: 'grow' }), helpLink('places')));
  const hidden = lsGet('hiddenFolders', []);
  const groups = [{ id: null, name: 'My places', color: '#888', icon: '🔒', role: 'owner', mine: true }].concat(
    S.data.folders.slice().sort((a, b) => a.name.localeCompare(b.name)));
  for (const f of groups) {
    const key = f.id || 'mine';
    const places = S.data.places.filter(p => (p.folder || null) === f.id && (f.id || p.owner === S.me.id));
    const routes = S.data.routes.filter(r => (r.folder || null) === f.id && (f.id || r.owner === S.me.id));
    const open = lsGet('fopen.' + key, true);
    const shared = f.id && (Object.keys(f.members || {}).length || f.role !== 'owner');
    const box = h('div', { class: 'folder' });
    const head = h('div', { class: 'fh', onclick: () => { lsSet('fopen.' + key, !open); renderPanel(); } },
      h('span', {}, open ? '▾' : '▸'),
      h('span', { style: { color: f.color } }, f.icon || '📁'),
      h('span', { class: 'fn' }, f.name),
      shared ? h('span', { class: 'pill', title: f.role === 'owner' ? 'Shared by you' : 'Shared by ' + f.owner_name }, f.role === 'owner' ? '👥 shared' : (f.role === 'view' ? '👁 ' : '✏ ') + f.owner_name) : null,
      h('span', { class: 'tiny muted' }, places.length + routes.length),
      h('button', { class: 'ghost small', title: hidden.includes(key) ? 'Show on map' : 'Hide on map', onclick: e => { e.stopPropagation(); const hs = lsGet('hiddenFolders', []); const i = hs.indexOf(key); if (i >= 0) hs.splice(i, 1); else hs.push(key); lsSet('hiddenFolders', hs); drawPlaces(); renderPanel(); } }, hidden.includes(key) ? '🙈' : '👁'),
      f.id ? h('button', { class: 'ghost small', onclick: e => { e.stopPropagation(); folderMenu(e.currentTarget, f); } }, '⋯') : null);
    box.append(head);
    if (open) {
      if (!places.length && !routes.length) box.append(h('div', { class: 'item muted small' }, 'Nothing here yet.'));
      for (const p of places.sort((a, b) => a.name.localeCompare(b.name))) {
        box.append(h('div', { class: 'item', onclick: () => { flyTo(p.lat, p.lon); showCard({ name: p.name, line2: p.address, lat: p.lat, lon: p.lon, place: p }); } },
          h('span', { class: 'ii', style: { color: p.color } }, p.icon || '📍'),
          h('div', { class: 'in' }, h('div', {}, p.name), p.address || p.notes ? h('div', { class: 'tiny muted' }, p.address || p.notes) : null),
          h('button', { class: 'ghost small', onclick: e => { e.stopPropagation(); itemMenu(e.currentTarget, 'place', p); } }, '⋯')));
      }
      for (const r of routes.sort((a, b) => a.name.localeCompare(b.name))) {
        box.append(h('div', { class: 'item', onclick: () => openSavedRoute(r) },
          h('span', { class: 'ii' }, r.track ? '〰' : '🧭'),
          h('div', { class: 'in' }, h('div', {}, r.name), h('div', { class: 'tiny muted' }, r.track ? 'Track · ' + r.track.length + ' points' : (MODES.find(m => m[0] === r.mode)?.[2] || '') + (r.distance ? ' · ' + fmtDist(r.distance) : '') + (r.time ? ' · ' + fmtTime(r.time) : ''))),
          h('button', { class: 'ghost small', onclick: e => { e.stopPropagation(); itemMenu(e.currentTarget, 'route', r); } }, '⋯')));
      }
    }
    wrap.append(box);
  }
  return wrap;
}

function openSavedRoute(r) {
  if (r.track) {
    S.showTrack = r.track; drawTrack();
    fitCoords(r.track.map(p => [p[1], p[0]]));
    toast('Showing the track “' + r.name + '”. Use Directions to get to its start.');
    return;
  }
  setTab('dir');
  D.mode = r.mode && MODES.some(m => m[0] === r.mode) ? r.mode : D.mode;
  D.stops = r.stops.map(s => ({ name: s.name, lat: s.lat, lon: s.lon }));
  if (r.avoid) D.avoid = Object.assign({}, D.avoid, r.avoid);
  renderPanel(); drawStops(); computeRoute();
}

function itemMenu(anchor, type, it) {
  const coll = type === 'place' ? 'places' : 'routes';
  const editable = canEditItem(it);
  menu(anchor, [
    type === 'place' ? { label: '🧭 Directions here', onClick: () => directionsTo(it) } : { label: '🧭 Open in Directions', onClick: () => openSavedRoute(it) },
    it.track ? { label: '🏁 Directions to the start', onClick: () => directionsTo({ name: it.name + ' (start)', lat: it.track[0][0], lon: it.track[0][1] }) } : null,
    editable ? { label: '✏ Edit', onClick: () => type === 'place' ? editPlace(it) : renameRoute(it) } : null,
    editable ? { label: '📁 Move to folder…', onClick: () => moveItem(coll, it) } : null,
    { label: '📤 Send to…', onClick: () => sendTo(type, it) },
    editable ? '-' : null,
    editable ? { label: '🗑 Delete', onClick: async () => { if (await confirmBox('Delete', `Delete “${esc(it.name)}”?` + (it.folder ? ' It is in a shared folder, so it goes for everyone.' : ''), 'Delete', true)) { await api('/api/' + coll + '/delete', { body: { id: it.id } }); loadState(); } } } : null,
  ]);
}

async function renameRoute(r) {
  const name = await promptBox('Rename', 'Name', r.name);
  if (name) { await api('/api/routes', { body: { id: r.id, name } }); loadState(); }
}

function folderSelect(current) {
  const sel = h('select');
  sel.append(h('option', { value: '' }, '🔒 My places (only me)'));
  for (const f of S.data.folders) if (f.role === 'owner' || f.role === 'edit') sel.append(h('option', { value: f.id, selected: f.id === current }, (f.icon || '📁') + ' ' + f.name));
  return sel;
}

function moveItem(coll, it) {
  const sel = folderSelect(it.folder);
  modal({
    title: 'Move “' + it.name + '”', body: h('label', { class: 'field' }, h('span', {}, 'Folder'), sel),
    buttons: [{ label: 'Cancel' }, { label: 'Move', cls: 'primary', onClick: async () => {
      if (sel.value && !it.folder) { const f = S.data.folders.find(x => x.id === sel.value); if (f && Object.keys(f.members || {}).length && !await confirmBox('Shared folder', `“${esc(f.name)}” is shared, so others in it will see this.`, 'Move')) return false; }
      await api('/api/' + coll, { body: { id: it.id, folder: sel.value || null } }); loadState();
    } }],
  });
}

function editPlace(place, fromItem) {
  const p = place ? Object.assign({}, place) : { name: fromItem.name === 'Dropped pin' ? '' : fromItem.name, lat: fromItem.lat, lon: fromItem.lon, icon: '📍', color: '', notes: '', address: fromItem.kind === 3 ? fromItem.name + ', ' + (fromItem.line2 || '') : (fromItem.line2 || '').replace(/^[^·]*· /, ''), folder: null };
  const name = h('input', { type: 'text', value: p.name, placeholder: 'Name' });
  const emojis = h('div', { class: 'emojis' });
  PLACE_ICONS.forEach(ic => emojis.append(h('button', { class: ic === p.icon ? 'on' : '', onclick: e => { p.icon = ic; $$('button', emojis).forEach(b => b.classList.toggle('on', b === e.currentTarget)); } }, ic)));
  const colors = h('div', { class: 'colors' });
  ['', ...PLACE_COLORS].forEach(c => colors.append(h('button', { title: c || 'Folder color', class: c === (p.color || '') ? 'on' : '', style: { background: c || 'conic-gradient(#d64545,#2f80ed,#27ae60,#f2994a,#d64545)' }, onclick: e => { p.color = c; $$('button', colors).forEach(b => b.classList.toggle('on', b === e.currentTarget)); } })));
  const folder = folderSelect(p.folder);
  const addr = h('input', { type: 'text', value: p.address || '' });
  const notes = h('textarea', {}, p.notes || '');
  modal({
    title: place ? 'Edit place' : '⭐ Save place',
    body: h('div', {}, h('label', { class: 'field' }, h('span', {}, 'Name'), name), h('div', { class: 'field' }, h('span', {}, 'Icon'), emojis),
      h('div', { class: 'field' }, h('span', {}, 'Color'), colors), h('label', { class: 'field' }, h('span', {}, 'Folder'), folder),
      h('label', { class: 'field' }, h('span', {}, 'Address'), addr), h('label', { class: 'field' }, h('span', {}, 'Notes'), notes),
      h('div', { class: 'tiny muted' }, `${(+p.lat).toFixed(6)}, ${(+p.lon).toFixed(6)}`)),
    buttons: [{ label: 'Cancel' }, { label: 'Save', cls: 'primary', onClick: async () => {
      if (!name.value.trim()) { toast('Type a name.', 'bad'); return false; }
      const body = { id: place?.id, name: name.value, icon: p.icon, color: p.color, folder: folder.value || null, address: addr.value, notes: notes.value, lat: p.lat, lon: p.lon };
      await api('/api/places', { body }); toast('Saved.', 'ok'); closeCard(); await loadState();
    } }],
  });
}

function editFolder(f) {
  const name = h('input', { type: 'text', value: f?.name || '', placeholder: 'e.g. Family places' });
  let color = f?.color || '#2f80ed', icon = f?.icon || '📁';
  const colors = h('div', { class: 'colors' });
  PLACE_COLORS.concat(['#2f80ed']).filter((c, i, a) => a.indexOf(c) === i).forEach(c => colors.append(h('button', { class: c === color ? 'on' : '', style: { background: c }, onclick: e => { color = c; $$('button', colors).forEach(b => b.classList.toggle('on', b === e.currentTarget)); } })));
  const icons = h('div', { class: 'emojis' });
  ['📁', '👪', '🏕', '⛽', '🍔', '💧', '🥾', '🎣', '🚗', '⭐', '❤', '🏠'].forEach(ic => icons.append(h('button', { class: ic === icon ? 'on' : '', onclick: e => { icon = ic; $$('button', icons).forEach(b => b.classList.toggle('on', b === e.currentTarget)); } }, ic)));
  modal({
    title: f ? 'Folder' : 'New folder',
    body: h('div', {}, h('label', { class: 'field' }, h('span', {}, 'Name'), name), h('div', { class: 'field' }, h('span', {}, 'Icon'), icons), h('div', { class: 'field' }, h('span', {}, 'Color'), colors),
      !f ? h('div', { class: 'small muted' }, 'After making it, use the folder\'s ⋯ menu › Share to share it with others.') : null),
    buttons: [{ label: 'Cancel' }, { label: f ? 'Save' : 'Make folder', cls: 'primary', onClick: async () => {
      if (!name.value.trim()) { toast('Type a name.', 'bad'); return false; }
      await api('/api/folders', { body: { id: f?.id, name: name.value, color, icon } }); await loadState();
    } }],
  });
}

function folderMenu(anchor, f) {
  const owner = f.role === 'owner';
  menu(anchor, [
    owner || f.role === 'edit' ? { label: '✏ Rename / color', onClick: () => editFolder(f) } : null,
    owner ? { label: '👥 Share…', onClick: () => shareFolder(f) } : null,
    owner ? { label: '👑 Make someone else the owner…', onClick: () => transferFolder(f) } : null,
    { label: '⬇ Export this folder', onClick: () => openSettings('io') },
    '-',
    owner ? { label: '🗑 Delete folder', onClick: () => deleteFolder(f) } : { label: '🚪 Leave this folder', onClick: async () => { if (await confirmBox('Leave folder', `Stop seeing “${esc(f.name)}”? The owner can share it with you again.`, 'Leave')) { await api('/api/folders/leave', { body: { id: f.id } }); loadState(); } } },
  ]);
}

function shareFolder(f) {
  const others = S.people.filter(p => p.id !== S.me.id);
  const rows = h('div');
  if (!others.length) rows.append(h('div', { class: 'empty' }, 'There is nobody else yet. An Admin can add people in ⚙ › Admin › People.'));
  const sels = {};
  for (const p of others) {
    const sel = h('select', { style: { width: 'auto' } }, h('option', { value: '' }, 'Not shared'), h('option', { value: 'view', selected: f.members?.[p.id] === 'view' }, 'Can view'), h('option', { value: 'edit', selected: f.members?.[p.id] === 'edit' }, 'Can edit'));
    sels[p.id] = sel;
    rows.append(h('div', { class: 'row', style: { padding: '6px 0', borderBottom: '1px solid var(--bg3)' } }, personDot(p), h('span', { class: 'grow' }, p.name), sel));
  }
  modal({
    title: '👥 Share “' + f.name + '”', help: 'places', body: h('div', {}, h('div', { class: 'small muted', style: { marginBottom: '8px' } }, 'Can edit: add, change and remove places and routes in this folder. Can view: see them only.'), rows),
    buttons: [{ label: 'Cancel' }, { label: 'Save', cls: 'primary', onClick: async () => {
      const members = {}; for (const [pid, sel] of Object.entries(sels)) if (sel.value) members[pid] = sel.value;
      await api('/api/folders/share', { body: { id: f.id, members } }); toast('Sharing saved.', 'ok'); await loadState();
    } }],
  });
}

function transferFolder(f) {
  const sel = h('select'); S.people.filter(p => p.id !== S.me.id).forEach(p => sel.append(h('option', { value: p.id }, p.name)));
  modal({
    title: 'New owner for “' + f.name + '”', body: h('div', {}, h('label', { class: 'field' }, h('span', {}, 'Make this person the owner'), sel), h('div', { class: 'small muted' }, 'You stay in the folder with Can edit.')),
    buttons: [{ label: 'Cancel' }, { label: 'Make owner', cls: 'primary', onClick: async () => { if (!sel.value) return false; await api('/api/folders/transfer', { body: { id: f.id, to: sel.value } }); await loadState(); } }],
  });
}

function deleteFolder(f) {
  const keep = h('input', { type: 'checkbox', checked: true });
  modal({
    title: 'Delete “' + f.name + '”', body: h('div', {}, h('p', {}, 'The folder is removed for everyone it is shared with.'), h('label', { class: 'check' }, keep, h('span', {}, 'Keep its places and routes (move them to My places)'))),
    buttons: [{ label: 'Cancel' }, { label: 'Delete folder', cls: 'danger', onClick: async () => { await api('/api/folders/delete', { body: { id: f.id, keep_items: keep.checked } }); await loadState(); } }],
  });
}

function sendTo(type, it) {
  const others = S.people.filter(p => p.id !== S.me.id);
  if (!others.length) { toast('There is nobody else to send to yet.'); return; }
  const checks = {};
  const list = h('div');
  for (const p of others) { checks[p.id] = h('input', { type: 'checkbox' }); list.append(h('label', { class: 'check' }, checks[p.id], personDot(p, 22), h('span', {}, p.name))); }
  modal({
    title: '📤 Send “' + it.name + '”', body: h('div', {}, h('div', { class: 'small muted' }, 'Each person gets their own copy in their My places, and a 🔔 notice.'), list),
    buttons: [{ label: 'Cancel' }, { label: 'Send', cls: 'primary', onClick: async () => {
      const to = Object.entries(checks).filter(([, c]) => c.checked).map(([k]) => k);
      if (!to.length) { toast('Tick someone.', 'bad'); return false; }
      const r = await api('/api/send', { body: { type, id: it.id, to } }); toast('Sent to ' + r.sent + '.', 'ok');
    } }],
  });
}

/* ---------- recent ---------- */
function renderRecent() {
  const wrap = h('div');
  if (!S.me) { wrap.append(h('div', { class: 'empty' }, 'Sign in to keep a list of recent searches and routes.')); return wrap; }
  const list = S.data.recents;
  if (!list.length) { wrap.append(h('div', { class: 'empty' }, 'Your recent searches and routes show here.')); return wrap; }
  for (const r of list) {
    wrap.append(h('div', { class: 'item', onclick: () => {
      if (r.type === 'route' && r.data?.stops) { setTab('dir'); D.mode = r.data.mode || D.mode; D.stops = r.data.stops.slice(); while (D.stops.length < 2) D.stops.unshift(null); renderPanel(); drawStops(); computeRoute(); }
      else if (r.data) { flyTo(r.data.lat, r.data.lon); showCard(r.data); }
    } }, h('span', { class: 'ii' }, r.type === 'route' ? '🧭' : '🔍'), h('div', { class: 'in' }, h('div', {}, r.label), h('div', { class: 'tiny muted' }, (r.line2 || '') + ' · ' + ago(r.t)))));
  }
  wrap.append(h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '10px' } }, h('button', { class: 'small', onclick: async () => { await api('/api/recents/clear', { body: {} }); loadState(); } }, 'Clear the list')));
  return wrap;
}
