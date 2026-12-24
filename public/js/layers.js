'use strict';
/* 🗺 Map layers (1.0.5): USGS Topo map, contours, shaded relief and 3D terrain, plus "tap for elevation".
   Contours, relief and 3D are drawn in the browser from nomad1's elevation tiles (/topo/dem/…), using the
   bundled maplibre-contour library; the USGS Topo tiles come from downloaded areas (/topo/usgs/…). */

const LY = { dem: null, areas: [], loaded: false, cells: new Set(), warnHooked: false };
const LY_LAYERS = ['usgs-layer', 'hs-layer', 'contour-lines', 'contour-labels', 'topo-edges-line'];
const LY_SOURCES = ['usgs-src', 'hs-src', 'contour-src', 'dem3d-src', 'topo-edges'];

function layerPrefs() { return Object.assign({ base: 'std', contours: false, relief: false, strength: 0.6, spacing: 40, terrain: false }, prefs().layers || {}); }
function setLayerPrefs(part) {
  const p = Object.assign(layerPrefs(), part);
  savePrefs({ layers: p });
  if (S.me) S.me.prefs.layers = p;
  applyLayers();
}

function demSource() {
  if (LY.dem || !window.mlcontour) return LY.dem;
  LY.dem = new mlcontour.DemSource({ url: location.origin + '/topo/dem/{z}/{x}/{y}', encoding: 'terrarium', maxzoom: 12, worker: true, cacheSize: 120, timeoutMs: 20000 });
  LY.dem.setupMaplibre(maplibregl);
  return LY.dem;
}

async function loadTopoAreas() {
  try {
    const r = await api('/api/topo/areas');
    LY.areas = r.areas || [];
    LY.cells = new Set((r.elev_cells || []).map(c => c[0] + ',' + c[1]));
  } catch { LY.areas = []; }
  LY.loaded = true;
}

// 1.0.8: is there elevation (topo areas or Hills data) for the part of the map in view? 'all', 'some' or 'none'
function viewElevation() {
  if (!map) return 'none';
  const b = map.getBounds();
  const x0 = Math.floor(b.getWest()), x1 = Math.floor(b.getEast()), y0 = Math.floor(b.getSouth()), y1 = Math.floor(b.getNorth());
  const total = (x1 - x0 + 1) * (y1 - y0 + 1);
  let have = 0;
  if (total <= 600) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (LY.cells.has(x + ',' + y)) have++;
  } else {
    for (const k of LY.cells) { const [x, y] = k.split(',').map(Number); if (x >= x0 && x <= x1 && y >= y0 && y <= y1) have++; }
  }
  return have === 0 ? 'none' : have >= total ? 'all' : 'some';
}
function updateLayerWarn() {
  const b = $('#btn-layers'); if (!b) return;
  const lp = layerPrefs();
  const wants = lp.contours || lp.relief || lp.terrain;
  const warn = wants && LY.loaded && viewElevation() === 'none';
  b.classList.toggle('warn', warn);
  b.title = warn ? 'Map layers. ⚠ No elevation data here, so contours and relief can\'t be drawn. Tap for more.' : 'Map layers: USGS Topo, contours, shaded relief, 3D';
  const st = $('#ly-elev'); if (st) st.replaceWith(elevStatus());
}
function elevStatus() {
  const v = viewElevation();
  const el = h('div', { id: 'ly-elev', class: 'tiny', style: { marginTop: '6px', padding: '6px 8px', borderRadius: '8px', background: v === 'none' ? 'rgba(230,160,30,0.15)' : 'rgba(60,160,80,0.12)' } });
  if (v === 'all') el.append('✅ Elevation data here: contours, relief, 3D and tap-for-elevation work.');
  else if (v === 'some') el.append('◐ Elevation data covers part of this view. Contours and relief show only there.');
  else {
    el.append(h('b', {}, '⚠ No elevation data here yet.'), ' Contours, relief and 3D need it. It comes from a topo area, or from ⛰ Hills data in Road data.');
    if (S.me?.admin) el.append(h('div', { style: { marginTop: '6px' } }, h('button', { class: 'small primary', onclick: () => { $('#layers-pop')?.remove(); addTopoHere(); } }, '➕ Add a topo area here')));
    else el.append(h('div', { style: { marginTop: '4px' } }, 'Ask an Admin to add a topo area here.'));
  }
  return el;
}
function addTopoHere() {
  const b = map.getBounds(), r = v => Math.round(v * 1000) / 1000;
  topoAddDialog({ name: '', bbox: [r(b.getWest()), r(b.getSouth()), r(b.getEast()), r(b.getNorth())], maxz: 15, layers: { usgs: false, dem: true } });
}

function unionBox(list) {
  if (!list.length) return null;
  return [Math.min(...list.map(a => a.bbox[0])), Math.min(...list.map(a => a.bbox[1])), Math.max(...list.map(a => a.bbox[2])), Math.max(...list.map(a => a.bbox[3]))];
}

function contourThresholds(spacing, metric) {
  if (metric) return spacing === 20 ? { 10: [200, 1000], 11: [100, 500], 12: [50, 250], 13: [20, 100], 14: [5, 25] } : { 10: [200, 1000], 11: [100, 500], 12: [50, 250], 13: [20, 100], 14: [10, 50] };
  return spacing === 20 ? { 10: [400, 2000], 11: [200, 1000], 12: [200, 1000], 13: [40, 200], 14: [20, 100] } : { 10: [400, 2000], 11: [200, 1000], 12: [200, 1000], 13: [80, 400], 14: [40, 200] };
}

async function applyLayers() {
  if (!map) return;
  if (!map.isStyleLoaded()) {
    // the style is still loading: set the layers up as soon as it's ready
    if (!LY.waitStyle) { LY.waitStyle = true; map.once('idle', () => { LY.waitStyle = false; applyLayers(); }); }
    return;
  }
  if (!LY.loaded) await loadTopoAreas();
  const lp = layerPrefs();
  try { map.setTerrain(null); } catch { /* none */ }
  for (const id of LY_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of LY_SOURCES) if (map.getSource(id)) map.removeSource(id);
  const before = map.getLayer('acc-fill') ? 'acc-fill' : undefined;
  const o = location.origin;
  const usgsAreas = LY.areas.filter(a => a.layers.usgs);
  const demAreas = LY.areas.filter(a => a.layers.dem);
  if (lp.base === 'usgs' && usgsAreas.length) {
    const bb = unionBox(usgsAreas);
    map.addSource('usgs-src', { type: 'raster', tiles: [o + '/topo/usgs/{z}/{x}/{y}'], tileSize: 256, minzoom: 5, maxzoom: Math.max(...usgsAreas.map(a => a.maxz)), bounds: bb, attribution: 'USGS The National Map' });
    map.addLayer({ id: 'usgs-layer', type: 'raster', source: 'usgs-src', paint: { 'raster-fade-duration': 150 } }, before);
  }
  const dem = (lp.relief || lp.contours || lp.terrain) ? demSource() : null;
  // 1.0.8: elevation can come from topo areas and from Hills data, so bound it by every cell that has it
  let demBounds;
  if (LY.cells.size) {
    const xs = [...LY.cells].map(k => +k.split(',')[0]), ys = [...LY.cells].map(k => +k.split(',')[1]);
    demBounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 1, Math.max(...ys) + 1];
  } else if (demAreas.length) demBounds = unionBox(demAreas);
  const credit = '3DEP and SRTM elevation courtesy of the U.S. Geological Survey';
  if (dem && lp.relief) {
    map.addSource('hs-src', { type: 'raster-dem', encoding: 'terrarium', tiles: [dem.sharedDemProtocolUrl], tileSize: 256, maxzoom: 12, bounds: demBounds, attribution: credit });
    map.addLayer({ id: 'hs-layer', type: 'hillshade', source: 'hs-src', paint: { 'hillshade-exaggeration': 0.15 + 0.6 * lp.strength, 'hillshade-shadow-color': '#3d3a33', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#5a5344' } }, before);
  }
  if (dem && lp.contours) {
    const metric = prefs().units !== 'mi';
    map.addSource('contour-src', { type: 'vector', tiles: [dem.contourProtocolUrl({ multiplier: metric ? 1 : 3.28084, thresholds: contourThresholds(+lp.spacing || 40, metric), contourLayer: 'contours', elevationKey: 'ele', levelKey: 'level', extent: 4096, buffer: 1 })], maxzoom: 15, bounds: demBounds, attribution: credit });
    const col = isDark() ? 'rgba(235,215,170,' : 'rgba(120,80,30,';
    map.addLayer({ id: 'contour-lines', type: 'line', source: 'contour-src', 'source-layer': 'contours', paint: { 'line-color': col + (0.35 + 0.55 * lp.strength) + ')', 'line-width': ['match', ['get', 'level'], 1, 1.3, 0.6] } }, before);
    map.addLayer({ id: 'contour-labels', type: 'symbol', source: 'contour-src', 'source-layer': 'contours', filter: ['>', ['get', 'level'], 0],
      layout: { 'symbol-placement': 'line', 'text-size': 10.5, 'text-field': ['concat', ['number-format', ['get', 'ele'], {}], metric ? ' m' : ' ft'], 'text-font': ['Noto Sans Medium'] },
      paint: { 'text-color': col + '0.95)', 'text-halo-color': isDark() ? '#222' : '#fff', 'text-halo-width': 1.2 } }, before);
  }
  if (dem && lp.terrain) {
    map.addSource('dem3d-src', { type: 'raster-dem', encoding: 'terrarium', tiles: [dem.sharedDemProtocolUrl], tileSize: 256, maxzoom: 12, bounds: demBounds });
    try { map.setTerrain({ source: 'dem3d-src', exaggeration: 1.5 }); } catch { /* old browser */ }
    if (map.getPitch() < 20) map.easeTo({ pitch: 55, duration: 600 });
  }
  if ((lp.base === 'usgs' || lp.relief || lp.contours) && LY.areas.length) {
    map.addSource('topo-edges', { type: 'geojson', data: { type: 'FeatureCollection', features: LY.areas.map(a => ({ type: 'Feature', properties: { name: a.name }, geometry: { type: 'Polygon', coordinates: [[[a.bbox[0], a.bbox[1]], [a.bbox[2], a.bbox[1]], [a.bbox[2], a.bbox[3]], [a.bbox[0], a.bbox[3]], [a.bbox[0], a.bbox[1]]]] } })) } });
    map.addLayer({ id: 'topo-edges-line', type: 'line', source: 'topo-edges', paint: { 'line-color': '#8a6d3b', 'line-width': 1.2, 'line-dasharray': [3, 3], 'line-opacity': 0.8 } }, before);
  }
  const b = $('#btn-layers'); if (b) b.classList.toggle('on', lp.base === 'usgs' || lp.contours || lp.relief || lp.terrain);
  if (!LY.warnHooked) { LY.warnHooked = true; map.on('moveend', updateLayerWarn); }
  updateLayerWarn();
  if (typeof applyLabelStyle === 'function') applyLabelStyle();
}

async function openLayers() {
  $('#layers-pop')?.remove();
  await loadTopoAreas();
  applyLayers();
  const lp = layerPrefs();
  const metric = prefs().units !== 'mi';
  const usgsAreas = LY.areas.filter(a => a.layers.usgs), demAreas = LY.areas.filter(a => a.layers.dem);
  const radio = (v, label) => h('label', { class: 'check small' }, h('input', { type: 'radio', name: 'lybase', checked: lp.base === v, onchange: () => { setLayerPrefs({ base: v }); if (v === 'usgs' && !usgsAreas.length) toast('No USGS Topo areas yet. An Admin adds them in ⚙ › Admin › ⛰ Topo maps.', '', 6000); } }), h('span', {}, label));
  const tick = (k, label, sub) => h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: !!lp[k], onchange: e => setLayerPrefs({ [k]: e.target.checked }) }), h('span', {}, label, sub ? h('div', { class: 'tiny muted' }, sub) : null));
  const pop = h('div', { id: 'layers-pop', class: 'pop' },
    h('div', { class: 'row', style: { alignItems: 'center' } }, h('b', { class: 'grow' }, '🗺 Map layers'), helpLink('layers'), h('button', { class: 'ghost small', onclick: () => pop.remove() }, '✕')),
    h('div', { class: 'tiny muted', style: { marginTop: '6px' } }, 'Map'),
    radio('std', 'Standard'), radio('usgs', 'USGS Topo' + (usgsAreas.length ? '' : ' (no areas yet)')),
    h('div', { class: 'tiny muted', style: { marginTop: '6px' } }, 'Over the map'),
    tick('contours', 'Contours'), tick('relief', 'Shaded relief'),
    h('label', { class: 'small', style: { display: 'block', margin: '4px 0' } }, 'Strength ', h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: lp.strength, style: { width: '120px', verticalAlign: 'middle' }, onchange: e => setLayerPrefs({ strength: +e.target.value }) })),
    h('label', { class: 'small', style: { display: 'block', margin: '4px 0' } }, 'Contour spacing ', h('select', { style: { width: 'auto' }, onchange: e => setLayerPrefs({ spacing: +e.target.value }) },
      h('option', { value: 40, selected: +lp.spacing !== 20 }, metric ? '10 m' : '40 ft'), h('option', { value: 20, selected: +lp.spacing === 20 }, metric ? '5 m (more in flat land)' : '20 ft (more in flat desert)'))),
    tick('terrain', '3D terrain', 'Tilt with two fingers or the ⛰ button.'),
    elevStatus(),
    h('div', { class: 'tiny muted', style: { marginTop: '6px' } }, (LY.areas.length ? 'Topo areas: ' + LY.areas.map(a => a.name).join(', ') + '. ' : 'No topo areas yet. '),
      S.me?.admin ? h('a', { href: '#', onclick: e => { e.preventDefault(); pop.remove(); openSettings('topo'); } }, 'Manage topo areas') : null));
  document.body.append(pop);
  setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!pop.contains(e.target) && e.target.id !== 'btn-layers') { pop.remove(); document.removeEventListener('mousedown', off); } }), 0);
}

async function elevationLine(card, lat, lon) {
  try {
    const r = await api(`/api/elevation?lat=${lat}&lon=${lon}`);
    if (r.m == null || !card.isConnected) return;
    const metric = prefs().units !== 'mi';
    const txt = metric ? Math.round(r.m).toLocaleString() + ' m' : Math.round(r.m * 3.28084).toLocaleString() + ' ft';
    $('.cl', card)?.after(h('div', { class: 'small', style: { color: '#8a6d3b' } }, '⛰ Elevation about ' + txt));
  } catch { /* no elevation */ }
}
