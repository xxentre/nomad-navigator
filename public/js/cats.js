'use strict';
/* Category buttons (1.0.6): several at once, own icon and color, labels on the map, a list that folds to a
   slim bar while the points stay, and the 🏞 Parks button with the Parks filters. */

const CAT_STYLE = {
  gas: ['⛽', '#e8590c'], food: ['🍔', '#d6336c'], grocery: ['🛒', '#2b8a3e'], hospital: ['🏥', '#c92a2a'], pharmacy: ['💊', '#7048e8'],
  lodging: ['🛏', '#1971c2'], camp: ['⛺', '#5c940d'], water: ['💧', '#1098ad'], parking: ['🅿', '#495057'], rest: ['🚻', '#862e9c'],
  parks: ['🏞', '#2f9e44'],
};
const CT = { on: null, data: {}, parks: null, seq: 0, tmr: null, secFold: {}, items: new Map() };

function catPrefs() { const p = prefs(); return { on: p.cats_on || [], folded: !!p.cat_folded, labels: p.labels !== false }; }
function saveCatPrefs(part) {
  savePrefs(part);
  if (S.me) Object.assign(S.me.prefs, part);
}
function catOn() { if (!CT.on) CT.on = new Set(catPrefs().on.filter(c => CAT_STYLE[c])); return CT.on; }

function toggleCat(c) {
  const on = catOn();
  if (on.has(c)) { on.delete(c); delete CT.data[c]; if (c === 'parks') CT.parks = null; } else on.add(c);
  saveCatPrefs({ cats_on: [...on] });
  markCatButtons();
  if (on.has(c)) refreshCats(true); else { drawCatPoints(); renderCatList(); }
}
function clearCats() {
  catOn().clear(); CT.data = {}; CT.parks = null;
  saveCatPrefs({ cats_on: [] });
  markCatButtons(); drawCatPoints(); renderCatList();
}
function markCatButtons() {
  const on = catOn();
  $$('#cats button').forEach(b => {
    const c = b.dataset.c, act = on.has(c);
    b.classList.toggle('on', act);
    b.style.background = act ? CAT_STYLE[c][1] : '';
    b.style.borderColor = act ? CAT_STYLE[c][1] : '';
    b.style.color = act ? '#fff' : '';
  });
}

function viewBox() {
  const b = map.getBounds();
  return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
}

// Load the points for every category that is on, for the part of the map in view
function refreshCats(now) {
  clearTimeout(CT.tmr);
  if (!catOn().size || !map) return;
  CT.tmr = setTimeout(async () => {
    const seq = ++CT.seq;
    const ctr = map.getCenter(), bb = viewBox().map(v => v.toFixed(5)).join(','), z = map.getZoom();
    const jobs = [...catOn()].map(async c => {
      try {
        if (c === 'parks') {
          const pp = parkPrefs();
          const qs = new URLSearchParams({ types: pp.types.join(','), need: pp.need.join(','), acts: pp.acts.join(','), unknown: pp.unknown ? '1' : '0', unnamed: pp.unnamed ? '1' : '0', bbox: bb, z: z.toFixed(1) });
          const r = await api('/api/parks/map?' + qs);
          if (seq === CT.seq) CT.parks = r;
        } else {
          const r = await api(`/api/category?c=${c}&lat=${ctr.lat}&lon=${ctr.lng}&bbox=${bb}` + (c === 'camp' ? '&' + campQuery() : ''));
          if (seq === CT.seq) CT.data[c] = r;
        }
      } catch (e) { if (seq === CT.seq) CT.data[c] = { results: [], error: e.message }; }
    });
    await Promise.all(jobs);
    if (seq !== CT.seq) return;
    const anyReady = Object.values(CT.data).some(r => r.ready !== false) || CT.parks;
    if (!anyReady && Object.keys(CT.data).length) toast('Nearby search needs road data. An Admin can build it in ⚙ › Admin › Road data.', 'bad');
    drawCatPoints(); renderCatList();
  }, now ? 0 : 450);
}

/* ---------- on the map ---------- */
function catImage(name, emoji, color) {
  if (!map || map.hasImage(name)) return;
  const s = 56, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 3, 0, Math.PI * 2); g.fillStyle = color; g.fill();
  g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
  g.font = '28px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(emoji, s / 2, s / 2 + 2);
  map.addImage(name, g.getImageData(0, 0, s, s), { pixelRatio: 2 });
}
function ensureCatLayers() {
  if (!map || !map.isStyleLoaded()) return false;
  for (const [c, [em, col]] of Object.entries(CAT_STYLE)) catImage('cat-' + c, em, col);
  for (const [t, em] of Object.entries(PARK_ICON)) catImage('park-' + t, em, t.startsWith('c') ? '#5c940d' : '#2f9e44');
  if (!map.getSource('parkout')) {
    map.addSource('parkout', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'parkout-fill', type: 'fill', source: 'parkout', paint: { 'fill-color': '#2f9e44', 'fill-opacity': 0.05 } }, map.getLayer('area-fill') ? 'area-fill' : undefined);
    map.addLayer({ id: 'parkout-line', type: 'line', source: 'parkout', paint: { 'line-color': '#2f9e44', 'line-width': 1, 'line-opacity': 0.45 } }, map.getLayer('area-fill') ? 'area-fill' : undefined);
  }
  if (!map.getSource('catpts')) {
    map.addSource('catpts', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 38, clusterMaxZoom: 13 });
    map.addLayer({ id: 'catpts-cl', type: 'circle', source: 'catpts', filter: ['has', 'point_count'], paint: { 'circle-color': '#334', 'circle-opacity': 0.85, 'circle-radius': ['step', ['get', 'point_count'], 13, 10, 16, 50, 20], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'catpts-cn', type: 'symbol', source: 'catpts', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
    map.addLayer({ id: 'catpts-sym', type: 'symbol', source: 'catpts', filter: ['!', ['has', 'point_count']],
      layout: { 'icon-image': ['get', 'img'], 'icon-allow-overlap': true, 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Medium'], 'text-size': 11.5, 'text-offset': [0, 1.25], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 9 },
      paint: { 'text-color': '#1a1a1a', 'text-halo-color': '#fff', 'text-halo-width': 2.5 } });
  }
  applyLabelStyle();
  return true;
}

/* ---------- 1.0.7: readable labels ---------- */
const LABEL_SIZES = { s: 11, m: 13, l: 15 };
function labelDark() {
  // light text on the dark map; dark text on the light map and on USGS Topo
  const lp = typeof layerPrefs === 'function' ? layerPrefs() : {};
  const topo = lp.base === 'usgs' && typeof LY !== 'undefined' && (LY.areas || []).some(a => a.layers && a.layers.usgs);
  return isDark() && !topo;
}
function labelBoxImages() {
  for (const [n, bg, bd] of [['lblbox-d', 'rgba(20,22,26,0.92)', 'rgba(255,255,255,0.28)'], ['lblbox-l', 'rgba(255,255,255,0.95)', 'rgba(0,0,0,0.2)']]) {
    if (map.hasImage(n)) continue;
    const w = 40, hh = 32, r = 8, c = document.createElement('canvas'); c.width = w; c.height = hh;
    const g = c.getContext('2d'); g.fillStyle = bg; g.strokeStyle = bd; g.lineWidth = 2;
    g.beginPath(); if (g.roundRect) g.roundRect(1, 1, w - 2, hh - 2, r); else g.rect(1, 1, w - 2, hh - 2); g.fill(); g.stroke();
    map.addImage(n, g.getImageData(0, 0, w, hh), { pixelRatio: 2, stretchX: [[r, w - r]], stretchY: [[r, hh - r]], content: [r, r - 2, w - r, hh - r + 2] });
  }
}
function applyLabelStyle() {
  if (!map || !map.getLayer('catpts-sym')) return;
  const p = prefs(), dark = labelDark(), size = LABEL_SIZES[p.label_size] || 13, box = !!p.label_box;
  const tc = dark ? '#ffffff' : '#1a1a1a', hc = dark ? '#111111' : '#ffffff';
  if (map.getLayer('catpts-lbl')) map.removeLayer('catpts-lbl');
  if (box) {
    labelBoxImages();
    map.setLayoutProperty('catpts-sym', 'text-field', '');
    map.addLayer({ id: 'catpts-lbl', type: 'symbol', source: 'catpts', filter: ['all', ['!', ['has', 'point_count']], ['!=', ['get', 'label'], '']],
      layout: { 'icon-image': dark ? 'lblbox-d' : 'lblbox-l', 'icon-text-fit': 'both', 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Medium'], 'text-size': size, 'text-anchor': 'top', 'text-offset': [0, 1.5], 'text-max-width': 9 },
      paint: { 'text-color': tc } });
  } else {
    map.setLayoutProperty('catpts-sym', 'text-field', ['get', 'label']);
    map.setLayoutProperty('catpts-sym', 'text-size', size);
    map.setLayoutProperty('catpts-sym', 'text-offset', [0, size >= 15 ? 1.15 : 1.25]);
    map.setPaintProperty('catpts-sym', 'text-color', tc);
    map.setPaintProperty('catpts-sym', 'text-halo-color', hc);
    map.setPaintProperty('catpts-sym', 'text-halo-width', 2.5);
    map.setPaintProperty('catpts-sym', 'text-halo-blur', 0.3);
  }
}
function labelMenu(btn) {
  const p = prefs(), cp = catPrefs(), mark = on => (on ? '✓ ' : '\u2003');
  const set = part => { saveCatPrefs(part); drawCatPoints(); applyLabelStyle(); renderCatList(); };
  menu(btn, [
    { label: mark(cp.labels) + 'Show names on the map', onClick: () => set({ labels: !cp.labels }) },
    '-',
    { label: mark(p.label_size === 's') + 'Small', onClick: () => set({ label_size: 's', labels: true }) },
    { label: mark(!p.label_size || p.label_size === 'm') + 'Medium', onClick: () => set({ label_size: 'm', labels: true }) },
    { label: mark(p.label_size === 'l') + 'Large', onClick: () => set({ label_size: 'l', labels: true }) },
    '-',
    { label: mark(!!p.label_box) + 'Label boxes (easiest to read)', onClick: () => set({ label_box: !p.label_box, labels: true }) },
  ]);
}

function drawCatPoints() {
  if (!ensureCatLayers()) {
    // the map style is still loading (e.g. after switching light/dark): draw when it's ready
    if (map && !CT.waitStyle) { CT.waitStyle = true; map.once('idle', () => { CT.waitStyle = false; drawCatPoints(); }); }
    return;
  }
  const labels = catPrefs().labels;
  const feats = [];
  CT.items = new Map();
  let k = 0;
  for (const c of catOn()) {
    if (c === 'parks') continue;
    for (const x of (CT.data[c]?.results || [])) {
      const key = 'i' + (k++); CT.items.set(key, x);
      feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [x.lon, x.lat] }, properties: { k: key, img: 'cat-' + c, col: CAT_STYLE[c][1], label: labels ? x.name || '' : '' } });
    }
  }
  const outs = [];
  if (catOn().has('parks') && CT.parks) {
    for (const x of CT.parks.points) {
      const key = 'i' + (k++); CT.items.set(key, x);
      feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [x.lon, x.lat] }, properties: { k: key, img: 'park-' + x.type, col: x.type.startsWith('c') ? '#4d7c0f' : '#237032', label: labels ? x.name || '' : '' } });
    }
    for (const o of CT.parks.outlines || []) {
      const it = CT.parks.points.find(p => p.id === o.id);
      const key = 'o' + o.id; if (it) CT.items.set(key, it);
      outs.push({ type: 'Feature', geometry: o.geometry, properties: { k: key } });
    }
  }
  setSource('catpts', { type: 'FeatureCollection', features: feats });
  setSource('parkout', { type: 'FeatureCollection', features: outs });
}

// Called first by the map's click handler: a point, a cluster or a faint outline
function catClick(e) {
  if (!map.getLayer('catpts-sym')) return false;
  const pt = e.point; if (!pt) return false;
  const box = [[pt.x - 6, pt.y - 6], [pt.x + 6, pt.y + 6]];
  const f = map.queryRenderedFeatures(box, { layers: ['catpts-sym', 'catpts-cl'] })[0];
  if (f) {
    if (f.properties.point_count) {
      map.getSource('catpts').getClusterExpansionZoom(f.properties.cluster_id).then(z => map.easeTo({ center: f.geometry.coordinates, zoom: z, duration: 500 })).catch(() => {});
      return true;
    }
    const it = CT.items.get(f.properties.k);
    if (it) { showCard(it); return true; }
  }
  const o = map.queryRenderedFeatures(pt, { layers: ['parkout-fill'] })[0];
  if (o) { const it = CT.items.get(o.properties.k); if (it) { showCard(it); return true; } }
  return false;
}

/* ---------- the list (folds to a slim bar; points stay) ---------- */
function renderCatList() {
  let box = $('#catlist');
  if (!catOn().size) { box?.remove(); return; }
  if (!box) { box = h('div', { id: 'catlist' }); document.body.append(box); }
  box.innerHTML = '';
  const cp = catPrefs();
  const counts = [...catOn()].map(c => [c, c === 'parks' ? (CT.parks?.points.length ?? '…') : (CT.data[c]?.results?.length ?? '…')]);
  const sum = h('span', { class: 'grow cl-sum', onclick: () => { if (cp.folded) setFold(false); } }, counts.map(([c, n]) => h('span', { class: 'cl-chip', style: { borderColor: CAT_STYLE[c][1] } }, CAT_STYLE[c][0] + ' ' + n)));
  box.append(h('div', { class: 'cl-bar' }, sum,
    h('button', { class: 'small ghost', title: 'Names on the map: on or off, size, boxes', onclick: e => labelMenu(e.currentTarget) }, cp.labels ? '🏷 Labels ▾' : '🏷 Off ▾'),
    h('button', { class: 'small ghost', title: cp.folded ? 'Show the list' : 'Hide the list (the points stay on the map)', onclick: () => setFold(!cp.folded) }, cp.folded ? '▸ Show list' : '▾ Hide list'),
    h('button', { class: 'small ghost', title: 'Close all (removes the points)', onclick: clearCats }, '✕')));
  box.classList.toggle('folded', cp.folded);
  if (cp.folded) return;
  const body = h('div', { class: 'cl-body' });
  for (const c of catOn()) {
    const label = c === 'parks' ? '🏞 Parks' : (CATS.find(x => x[0] === c) || [c, c])[1];
    const r = c === 'parks' ? CT.parks : CT.data[c];
    const list = c === 'parks' ? (r?.points || []) : (r?.results || []);
    const fold = !!CT.secFold[c];
    body.append(h('div', { class: 'cl-head', style: { color: CAT_STYLE[c][1] }, onclick: () => { CT.secFold[c] = !fold; renderCatList(); } }, (fold ? '▸ ' : '▾ ') + label + ' · ' + (r ? (r.nearest ? 'none in view, nearest ' + list.length : list.length) : '…') + (c === 'parks' || (r && r.nearest) ? '' : ' in view'),
      h('span', { class: 'grow' }), h('button', { class: 'small ghost', title: 'Turn off ' + label, onclick: e => { e.stopPropagation(); toggleCat(c); } }, '✕')));
    if (fold) continue;
    if (c === 'camp' && r?.details) body.append(campFilterBar(() => refreshCats(true), r.hidden));
    if (c === 'parks') body.append(parksFilterBar(r));
    if (r && !list.length) body.append(h('div', { class: 'small muted', style: { padding: '4px 10px 8px' } }, r.error ? '⚠ ' + r.error : (c === 'parks' || c === 'camp' ? 'None here match these filters. Move or zoom out the map.' : 'None in this part of the map. Move or zoom out the map.')));
    for (const x of list.slice(0, 40)) {
      const sub = c === 'parks' ? (isCampKind(x.type) ? whoText(x.who, x) : x.type_label) + (x.states?.length ? ' · ' + x.states.join(', ') : '') : (x.line2 || '');
      body.append(h('div', { class: 'res', onclick: () => { flyTo(x.lat, x.lon); showCard(x); } },
        h('div', { class: 'ri' }, c === 'parks' ? (PARK_ICON[x.type] || '🏞') : resIcon(x)),
        h('div', { class: 'grow' }, h('div', { class: 'rn' }, x.name || 'Campsite (no name)'), h('div', { class: 'rl' }, sub)),
        x.km != null ? h('div', { class: 'rd' }, fmtDist(x.km * 1000)) : null));
    }
    if (list.length > 40) body.append(h('div', { class: 'tiny muted', style: { padding: '2px 10px 8px' } }, `+ ${list.length - 40} more on the map`));
  }
  box.append(body);
}
function setFold(f) { saveCatPrefs({ cat_folded: f }); renderCatList(); }

// The Parks filters for the 🏞 Parks button (shared with the Parks tab)
function parksFilterBar(r) {
  const pp = parkPrefs();
  const set = part => { setParkPrefs(part, false); refreshCats(true); };
  const bar = h('div', { class: 'campbar' });
  const kinds = h('details', { open: lsGet('pkBtnOpen', true) || undefined, ontoggle: e => lsSet('pkBtnOpen', e.target.open) },
    h('summary', { class: 'small' }, '🏞 What to show', h('span', { class: 'tiny muted' }, ` (${pp.types.length + (pp.unnamed ? 1 : 0)} ticked)`)));
  for (const [group, list] of PARK_KINDS) {
    const row = h('div', { class: 'chips' }, h('div', { class: 'pk-g' }, group));
    for (const [code, ic, label] of list) row.append(chip(pp.types.includes(code), ic, label, () => set({ types: toggleIn(pp.types, code) })));
    if (group === 'Campgrounds') row.append(chip(pp.unnamed, '📍', 'Unnamed campsites', () => set({ unnamed: !pp.unnamed })));
    kinds.append(row);
  }
  kinds.append(h('div', { class: 'row wrap', style: { gap: '6px', margin: '2px 0 4px' } },
    h('button', { class: 'small', onclick: () => set({ types: PARK_KINDS.flatMap(g => g[1].map(k => k[0])) }) }, 'All'),
    h('button', { class: 'small', onclick: () => set({ types: [] }) }, 'None'), helpLink('parks')));
  bar.append(kinds);
  if (pp.types.some(isCampKind)) bar.append(filterBlock('🔧 Amenities (campgrounds)', AMEN, pp.need, v => set({ need: toggleIn(pp.need, v) }), 'amenities'));
  bar.append(filterBlock('🎯 Activities', ACTS, pp.acts, v => set({ acts: toggleIn(pp.acts, v) }), 'activities'));
  if (pp.need.length || pp.acts.length) bar.append(h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: pp.unknown, onchange: e => set({ unknown: e.target.checked }) }), h('span', {}, 'Show ones with no details too (❔)')));
  if (r?.hidden) bar.append(h('div', { class: 'tiny muted' }, `${r.hidden} more here have no details recorded.`));
  if (r && (r.version || 0) < 2) bar.append(h('div', { class: 'tiny muted' }, 'Parks need road data built with 1.0.3 or newer.'));
  return bar;
}

function initCats() {
  markCatButtons();
  if (catOn().size) { renderCatList(); map.once('idle', () => refreshCats(true)); }
  map.on('moveend', () => { if (catOn().size && !Nav.active) refreshCats(); });
}
