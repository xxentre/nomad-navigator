'use strict';
/* ⚙ › Admin › ⛰ Topo maps (1.0.5): add, download, pause, update, export/import and remove topo areas. */

const SW_ARIZONA = [-114.8, 31.9, -112.0, 34.3];   // Yuma, Quartzsite, Parker, Gila Bend, Ajo, Organ Pipe, Wickenburg
let TOPO_DRAFT = null;          // the Add area form while a box is being drawn on the map

const fmtBox = bb => bb.map(v => (+v).toFixed(3)).join(', ');
const STATUS = { queued: ['⏳ Waiting', ''], downloading: ['⬇ Downloading', ''], paused: ['⏸ Paused', 'warn'], ready: ['✅ Ready', 'ok'], partial: ['⚠ Some tiles missing', 'warn'], error: ['⚠ Stopped', 'bad'], missing: ['⚠ Map files missing', 'bad'] };

async function secTopo(b) {
  b.append(h('h2', {}, '⛰ Topo maps', helpLink('topo')));
  const status = h('div'), list = h('div'), copy = h('div');
  b.append(h('div', { class: 'small muted' }, 'Add an area before a trip and remove it afterward to get the space back. USGS Topo maps and elevation (for contours, shaded relief, 3D and tap-for-elevation) are downloaded to nomad1, so the area works without internet afterward.'),
    h('div', { class: 'actions', style: { margin: '8px 0' } }, h('button', { class: 'primary', onclick: () => topoAddDialog() }, '➕ Add area')), status, list, copy);
  let T;
  const load = async () => { try { T = await api('/api/admin/topo'); } catch (e) { status.textContent = '⚠ ' + e.message; return false; } return true; };
  if (!await load()) return;
  const render = () => {
    status.innerHTML = ''; list.innerHTML = '';
    const j = T.job;
    if (j) {
      const a = T.areas.find(x => x.id === j.area);
      status.append(h('div', { class: 'note' }, h('b', {}, j.kind === 'export' ? '📦 Exporting' : j.kind === 'import' ? '📥 Importing' : '⬇ Downloading ' + (a ? '“' + a.name + '”' : '')),
        h('div', { class: 'bar' }, h('div', { style: { width: Math.round((j.pct || 0) * 100) + '%' } })),
        h('div', { class: 'small' }, j.step || ''),
        h('div', { class: 'tiny muted' }, Math.round((j.pct || 0) * 100) + '%' + (j.rate ? ` · ${j.rate} tiles a second` : '') + (j.eta ? ' · about ' + fmtTime(j.eta) + ' left' : '') + ' · running ' + fmtTime(Date.now() / 1000 - j.started)),
        a ? h('div', { class: 'actions' }, h('button', { class: 'small', onclick: () => topoCtl(a.id, 'pause') }, '⏸ Pause'), h('button', { class: 'small danger', onclick: () => topoRemove(a) }, 'Cancel and remove')) : null));
    } else if (T.last) {
      status.append(h('div', { class: 'note ' + (T.last.ok ? '' : 'bad') }, (T.last.ok ? '✅ ' : '⚠ ') + T.last.message));
    }
    status.append(h('div', { class: 'small muted', style: { margin: '6px 0' } }, `Disk: USGS Topo tiles ${fmtBytes(T.sizes.usgs_bytes)} · elevation files ${fmtBytes(T.sizes.dem_bytes)} · free space ${fmtBytes(T.free_bytes)}`));
    if (!T.areas.length) { list.append(h('div', { class: 'note' }, 'No topo areas yet. Press ➕ Add area. The first suggestion is Southwest Arizona.')); return; }
    const t = h('table', { class: 't' });
    for (const a of T.areas) {
      const [st, cls] = STATUS[a.status] || [a.status, ''];
      const lay = [a.layers.usgs ? '🗺 USGS Topo (zoom ' + a.maxz + ')' : null, a.layers.dem ? '⛰ Contours + relief' : null].filter(Boolean).join(' · ');
      const prog = a.layers.usgs && a.tiles_total ? `${(a.tiles_done || 0).toLocaleString()} of ${a.tiles_total.toLocaleString()} tiles` : '';
      const running = T.job && T.job.area === a.id;
      t.append(h('tr', {},
        h('td', {}, h('b', {}, a.name), a.enabled === false ? h('span', { class: 'badge', style: { marginLeft: '6px' } }, 'turned off') : null,
          h('div', { class: 'tiny muted' }, lay), h('div', { class: 'tiny muted' }, fmtBox(a.bbox)),
          a.error ? h('div', { class: 'tiny', style: { color: 'var(--danger)' } }, a.error) : null),
        h('td', { class: 'small' }, h('span', { class: 'badge ' + cls }, st), prog ? h('div', { class: 'tiny muted' }, prog) : null,
          a.missing ? h('div', { class: 'tiny muted' }, a.missing.toLocaleString() + ' tiles not available') : null),
        h('td', { class: 'small muted' }, fmtBytes(a.bytes || 0), a.downloaded ? h('div', { class: 'tiny' }, fmtDate(a.downloaded)) : null),
        h('td', {}, h('div', { class: 'row wrap', style: { gap: '4px' } },
          h('button', { class: 'small', onclick: () => { closeModalSettings(); fitBbox(a.bbox); } }, 'Show on map'),
          ['queued', 'downloading'].includes(a.status) ? h('button', { class: 'small', onclick: () => topoCtl(a.id, 'pause') }, '⏸ Pause') : null,
          ['paused', 'partial', 'error', 'missing'].includes(a.status) ? h('button', { class: 'small primary', onclick: () => topoCtl(a.id, 'resume') }, a.status === 'missing' ? '⬇ Download again' : '▶ Resume') : null,
          h('button', { class: 'small', onclick: () => topoCtl(a.id, a.enabled === false ? 'on' : 'off') }, a.enabled === false ? 'Turn on' : 'Turn off'),
          a.layers.usgs && !running ? h('button', { class: 'small', onclick: () => topoUpdate(a) }, '🔄 Update') : null,
          a.status === 'ready' && !T.job ? h('button', { class: 'small', onclick: () => topoCtl(a.id, 'export') }, '📦 Export') : null,
          h('button', { class: 'small', onclick: async () => { const n = await promptBox('Rename area', 'Name', a.name); if (n) topoCtl(a.id, 'rename', { name: n }); } }, '✏'),
          h('button', { class: 'small danger', onclick: () => topoRemove(a) }, 'Remove')))));
    }
    list.append(t);
  };
  const renderCopy = () => {
    copy.innerHTML = '';
    copy.append(h('h3', {}, '📥 Import a topo area'));
    copy.append(h('div', { class: 'small' }, 'Put a topo area file (', h('code', {}, '.tar'), ', made with 📦 Export) in ', h('code', { style: { wordBreak: 'break-all' } }, '/opt/project-nomad/storage/nomad-navigator/topo/imports/'), ' and press Check again, or upload it here. No internet needed.'));
    const fileIn = h('input', { type: 'file', accept: '.tar', style: { display: 'none' }, onchange: e => { if (e.target.files[0]) uploadRoadFile(e.target.files[0], 'topo'); e.target.value = ''; } });
    copy.append(h('div', { class: 'row wrap', style: { margin: '8px 0', gap: '8px' } }, fileIn, h('button', { onclick: () => fileIn.click() }, '📥 Upload a file…'), h('button', { onclick: () => showSection('topo') }, 'Check again')), uploadBox);
    const files = (where, arr, action) => {
      if (!arr.length) return;
      const t = h('table', { class: 't' });
      for (const x of arr.filter(f => !(where === 'exports' && f.partial))) t.append(h('tr', {}, h('td', { class: 'small', style: { wordBreak: 'break-all' } }, x.name, x.partial ? h('div', { class: 'tiny muted' }, 'Upload not finished. Choose the same file again to continue.') : null), h('td', { class: 'small muted' }, fmtBytes(x.size)),
        h('td', {}, action(x), ' ', h('button', { class: 'small danger', onclick: async () => { if (!await confirmBox('Delete file', `Delete <b>${esc(x.name)}</b>?`, 'Delete', true)) return; try { await api('/api/admin/road/file-delete', { body: { where, name: x.name, kind: 'topo' } }); showSection('topo'); } catch (e) { toast(e.message, 'bad'); } } }, 'Delete'))));
      copy.append(h('div', { class: 'small', style: { marginTop: '6px' } }, where === 'exports' ? 'Exported area files (copy them with scp or a USB drive from …/topo/exports/, or download):' : 'Files in the imports folder:'), t);
    };
    files('imports', T.imports, x => x.partial ? null : h('button', { class: 'small primary', disabled: !!T.job, onclick: async () => { try { await api('/api/admin/topo/import', { body: { name: x.name, delete_after: true } }); toast('Import started.', 'ok'); poll(); } catch (e) { toast(e.message, 'bad', 8000); } } }, 'Import'));
    files('exports', T.exports, x => h('a', { class: 'btn small', href: '/api/admin/road/export-file?kind=topo&name=' + encodeURIComponent(x.name), download: x.name }, '⬇ Download'));
  };
  const poll = async () => {
    if (!SET || !$('.sbody h2')?.textContent.includes('Topo maps')) { clearInterval(roadTimer); return; }
    const was = !!T.job;
    if (await load()) { render(); if (was && !T.job) { renderCopy(); LY.loaded = false; applyLayers(); } }
  };
  render(); renderCopy();
  roadTimer = setInterval(poll, 2500);
}

function closeModalSettings() { if (SET?.m?.close) SET.m.close(); }

async function topoCtl(id, action, extra) {
  try {
    const r = await api('/api/admin/topo/control', { body: Object.assign({ id, action }, extra || {}) });
    if (action === 'export') toast('Export started: ' + r.file, 'ok');
    LY.loaded = false; applyLayers();
    showSection('topo');
  } catch (e) { toast(e.message, 'bad', 8000); }
}

async function topoRemove(a) {
  if (!await confirmBox('Remove topo area', `<p>Remove <b>${esc(a.name)}</b> and delete its map files (about ${fmtBytes(a.bytes || 0)})?</p><p class="small">Tiles that another area also covers are kept. Saved places, routes, road data and the regular map aren't touched. You can add it again later (it needs internet), or keep an 📦 Export of it first.</p>`, 'Remove', true)) return;
  try { const r = await api('/api/admin/topo/control', { body: { id: a.id, action: 'remove' } }); toast('Removed. Freed ' + fmtBytes(r.freed || 0) + '.', 'ok'); LY.loaded = false; applyLayers(); showSection('topo'); } catch (e) { toast(e.message, 'bad'); }
}

async function topoUpdate(a) {
  const sel = h('select', {}, h('option', { value: 15, selected: a.maxz === 15 }, 'Zoom 15 (smaller)'), h('option', { value: 16, selected: a.maxz === 16 }, 'Zoom 16 (more detail, about 4× the size)'));
  const body = h('div', {}, h('p', {}, 'Download the USGS Topo tiles for ', h('b', {}, a.name), ' again (USGS refreshes the map about once a year). The map keeps working with the tiles you have while it downloads.'), h('label', { class: 'small' }, 'Detail ', sel));
  let ok = false;
  await new Promise(res => modal({ title: 'Update topo area', body, help: 'topo', buttons: [{ label: 'Cancel' }, { label: 'Update', cls: 'primary', onClick: () => { ok = true; } }], onClose: res }));
  if (ok) topoCtl(a.id, 'update', { maxz: +sel.value });
}

/* ---------- Add area ---------- */
async function topoAddDialog(draft) {
  let T = null;
  try { T = await api('/api/admin/topo'); } catch { /* ok */ }
  const d = draft || TOPO_DRAFT || { name: (T && T.areas.length) ? '' : 'Southwest Arizona', bbox: SW_ARIZONA.slice(), maxz: 15, layers: { usgs: true, dem: true } };
  TOPO_DRAFT = null;
  const nameIn = h('input', { type: 'text', value: d.name, placeholder: 'For example: Southwest Arizona' });
  const box = ['West', 'South', 'East', 'North'].map((l, i) => h('input', { type: 'number', step: '0.01', value: (+d.bbox[i]).toFixed(3), title: l, style: { width: '100%' } }));
  const est = h('div', { class: 'note small' }, 'Working out the size…');
  const usgsCk = h('input', { type: 'checkbox', checked: d.layers.usgs }), demCk = h('input', { type: 'checkbox', checked: d.layers.dem });
  const zSel = h('select', { style: { width: 'auto' } }, h('option', { value: 15, selected: d.maxz !== 16 }, 'Zoom 15 (about 1:18,000; start here)'), h('option', { value: 16, selected: d.maxz === 16 }, 'Zoom 16 (more detail, about 4× the size)'));
  const getBox = () => box.map(i => +i.value);
  const current = () => ({ name: nameIn.value.trim(), bbox: getBox(), maxz: +zSel.value, layers: { usgs: usgsCk.checked, dem: demCk.checked } });
  const setBox = bb => { bb.forEach((v, i) => { box[i].value = (+v).toFixed(3); }); refresh(); };
  let tmr = null;
  const refresh = () => { clearTimeout(tmr); tmr = setTimeout(async () => {
    const c = current();
    try {
      const e = await api('/api/admin/topo/estimate', { body: c });
      const need = e.bytes + e.dem_bytes;
      est.className = 'note small' + (need * 1.2 > e.free_bytes ? ' bad' : '');
      est.innerHTML = '';
      const offUS = !topoInUS(c.bbox);
      est.append(h('div', {}, h('b', {}, 'About ' + e.km2.toLocaleString() + ' km²')),
        offUS && c.layers.usgs ? h('div', { style: { color: '#b06a00', fontWeight: '600' } }, '⚠ The USGS Topo map covers the US only. Untick it for this area; contours and shaded relief work everywhere.') : null,
        c.layers.usgs ? h('div', {}, `🗺 USGS Topo: about ${e.tiles.toLocaleString()} tiles, about ${fmtBytes(e.bytes)} (desert tiles are often smaller)`) : null,
        c.layers.dem ? h('div', {}, `⛰ Elevation: ${e.dem_cells} file${e.dem_cells === 1 ? '' : 's'}` + (e.dem_have ? ` (${e.dem_have} already here)` : '') + `, about ${fmtBytes(e.dem_bytes)}`) : null,
        h('div', {}, `Download time: about ${fmtTime(e.seconds)} (depends on the internet and the USGS server)`),
        h('div', {}, `Free space now: ${fmtBytes(e.free_bytes)}` + (need * 1.2 > e.free_bytes ? ' ⚠ not enough' : '')));
    } catch (err) { est.className = 'note small bad'; est.textContent = '⚠ ' + err.message; }
  }, 300); };
  box.forEach(i => i.addEventListener('input', refresh)); [usgsCk, demCk, zSel].forEach(i => i.addEventListener('change', refresh));
  // ways to choose the area
  const stSel = h('select', { style: { width: 'auto' }, onchange: e => { const st = (T?.states || []).find(x => x[0] === e.target.value); if (st) { setBox(st[2]); if (!nameIn.value) nameIn.value = st[1]; } } }, h('option', { value: '' }, 'Pick a state…'));
  for (const [c, n] of (T?.states || [])) stSel.append(h('option', { value: c }, n));
  const pq = h('input', { type: 'search', placeholder: 'Park, forest or other area…' });
  const pres = h('div', { class: 'small' });
  let pt = null;
  pq.addEventListener('input', () => { clearTimeout(pt); pt = setTimeout(async () => {
    pres.innerHTML = '';
    if (pq.value.trim().length < 2) return;
    try {
      const r = await api('/api/search?q=' + encodeURIComponent(pq.value.trim()));
      for (const x of r.results.filter(x => x.area).slice(0, 6)) pres.append(h('div', { class: 'res', style: { cursor: 'pointer', padding: '3px 0' }, onclick: async () => {
        try { const a = await api('/api/area?id=' + x.id); if (a.bbox) { const pad = 0.02; setBox([a.bbox[0] - pad, a.bbox[1] - pad, a.bbox[2] + pad, a.bbox[3] + pad]); if (!nameIn.value) nameIn.value = x.name; pres.innerHTML = ''; } } catch (e) { toast(e.message, 'bad'); }
      } }, h('span', { class: 'ri' }, resIcon(x)), ' ', x.name, h('span', { class: 'tiny muted' }, ' · ' + (x.line2 || ''))));
      if (!pres.childNodes.length) pres.append(h('div', { class: 'tiny muted' }, 'No parks or forests found by that name.'));
    } catch { /* offline */ }
  }, 300); });
  const body = h('div', {},
    h('label', { class: 'small' }, 'Name', nameIn),
    h('div', { class: 'small', style: { fontWeight: 600, marginTop: '8px' } }, 'Area'),
    h('div', { class: 'row wrap', style: { gap: '6px', margin: '4px 0' } },
      h('button', { class: 'small', onclick: () => { const b = map.getBounds(); setBox([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); } }, '🗺 Use what the map shows'),
      h('button', { class: 'small', onclick: () => { TOPO_DRAFT = current(); m.close(); closeModalSettings(); topoDrawBox(); } }, '✏ Draw a box on the map'),
      h('button', { class: 'small', onclick: () => { setBox(SW_ARIZONA); if (!nameIn.value) nameIn.value = 'Southwest Arizona'; } }, 'Southwest Arizona'),
      stSel),
    pq, pres,
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginTop: '6px' } }, ...['West', 'South', 'East', 'North'].map((l, i) => h('label', { class: 'tiny muted' }, l, box[i]))),
    h('div', { class: 'small', style: { fontWeight: 600, marginTop: '10px' } }, 'Layers'),
    h('label', { class: 'check small' }, usgsCk, h('span', {}, '🗺 USGS Topo map', h('div', { class: 'tiny muted' }, 'The USGS topographic map (The National Map), shown as the map inside the area.'))),
    h('label', { class: 'check small' }, demCk, h('span', {}, '⛰ Contours + shaded relief', h('div', { class: 'tiny muted' }, 'Elevation for contours, relief, 3D terrain and tap-for-elevation. Reuses Hills files you already have.'))),
    h('label', { class: 'small' }, 'Detail (USGS Topo) ', zSel),
    est,
    h('div', { class: 'tiny muted' }, 'Download before you leave: adding an area needs internet. Boundaries on the map aren\'t permission to enter: check access rules (military ranges, tribal lands, closures).'));
  const m = modal({ title: '➕ Add topo area', body, wide: true, help: 'topo', buttons: [{ label: 'Cancel' }, { label: '⬇ Download', cls: 'primary', onClick: async () => {
    const c = current();
    if (!c.name) { toast('Give the area a name.', 'bad'); return false; }
    try { await api('/api/admin/topo/add', { body: c }); toast('Download started: ' + c.name, 'ok'); LY.loaded = false; applyLayers(); if (SET) showSection('topo'); else openSettings('topo'); } catch (e) { toast(e.message, 'bad', 8000); return false; }
  } }] });
  refresh();
}

function topoDrawBox() {
  const banner = h('div', { class: 'topo-banner' }, '✏ Click two opposite corners of the box on the map. ', h('button', { class: 'small', onclick: () => done(null) }, 'Cancel'));
  document.body.append(banner);
  const pts = [];
  const draw = (a, b) => {
    const data = a && b ? { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[a.lng, a.lat], [b.lng, a.lat], [b.lng, b.lat], [a.lng, b.lat], [a.lng, a.lat]]] }, properties: {} } : { type: 'FeatureCollection', features: [] };
    if (!map.getSource('topo-draft')) { map.addSource('topo-draft', { type: 'geojson', data }); map.addLayer({ id: 'topo-draft-l', type: 'line', source: 'topo-draft', paint: { 'line-color': '#8a6d3b', 'line-width': 2.5 } }); }
    else map.getSource('topo-draft').setData(data);
  };
  window.TOPO_DRAFT_DRAW = true;
  window.topoDraftDraw = () => draw(pts[0], pts[1] || pts[0]);
  const move = e => { if (pts.length === 1) draw(pts[0], e.lngLat); };
  map.on('mousemove', move);
  const done = bb => {
    window.TOPO_PICK = null; window.TOPO_DRAFT_DRAW = false; map.off('mousemove', move); banner.remove();
    setTimeout(() => { if (map.getLayer('topo-draft-l')) map.removeLayer('topo-draft-l'); if (map.getSource('topo-draft')) map.removeSource('topo-draft'); }, 800);
    const d = TOPO_DRAFT || { name: '', bbox: SW_ARIZONA.slice(), maxz: 15, layers: { usgs: true, dem: true } };
    if (bb) d.bbox = bb;
    openSettings('topo');
    setTimeout(() => topoAddDialog(d), 300);
  };
  window.TOPO_PICK = ll => {
    pts.push(ll);
    if (pts.length === 2) { draw(pts[0], pts[1]); done([Math.min(pts[0].lng, pts[1].lng), Math.min(pts[0].lat, pts[1].lat), Math.max(pts[0].lng, pts[1].lng), Math.max(pts[0].lat, pts[1].lat)]); }
  };
}

// 1.2.0: does a box [w, s, e, n] touch the US (where USGS Topo exists)?
function topoInUS(b) {
  const US = [[-125, 24, -66.9, 49.5], [-180, 51, -129, 72], [-161, 18.5, -154, 22.5], [-68, 17.6, -64.5, 18.6], [144.5, 13, 146.2, 20.7]];
  return !!b && US.some(u => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1]);
}
