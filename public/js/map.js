'use strict';
/* Map, overlays, markers and the place card */
let map = null;
const MK = { places: [], stops: [], results: [], radio: [], me: null };
const PLACE_ICONS = ['📍', '🏠', '⭐', '🏕', '⛺', '💧', '⛽', '🍔', '🛒', '🏥', '🏫', '⛪', '🎣', '🥾', '🚗', '🅿', '🏞', '⛰', '🌲', '🏁', '🚩', '⚠', '🔧', '💊', '🐎', '📦', '🔋', '📻', '🧭', '❤'];
const PLACE_COLORS = ['#d64545', '#2f80ed', '#27ae60', '#f2994a', '#9b51e0', '#00a3a3', '#e84393', '#795548', '#34495e'];

function isDark() {
  const s = prefs().map_style;
  if (s === 'dark') return true;
  if (s === 'light') return false;
  return matchMedia('(prefers-color-scheme: dark)').matches;
}
function applyTheme() { document.body.classList.toggle('dark', isDark()); }

function buildStyle() {
  const flavor = isDark() ? 'dark' : 'light';
  const o = location.origin;
  return {
    version: 8,
    glyphs: o + '/assets/fonts/{fontstack}/{range}.pbf',
    sprite: o + '/assets/sprites/v4/' + flavor,
    sources: {
      protomaps: {
        type: 'vector', tiles: [o + '/tiles/{z}/{x}/{y}.mvt'], maxzoom: S.boot?.maps?.maxzoom || 15,
        attribution: '© <a href="https://openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors · Protomaps',
      },
    },
    layers: basemaps.layers('protomaps', basemaps.namedFlavor(flavor), { lang: ((prefs().dir_lang || 'en').slice(0, 2)) }),
  };
}

function initMap() {
  const saved = lsGet('view', null);
  const view = saved || { center: [-98.5, 39.5], zoom: 3.6 };
  map = new maplibregl.Map({
    container: 'map', style: buildStyle(), center: view.center, zoom: view.zoom, bearing: 0, pitch: 0,
    attributionControl: { compact: true }, canvasContextAttributes: { preserveDrawingBuffer: true },
    maxPitch: 70, dragRotate: true,
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
  // 1.2.0: first visit on this device: open on the road data's (or the installed maps') area, not on the US
  if (!saved && S.boot?.home) { const b = S.boot.home; try { map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, duration: 0, maxZoom: 9 }); } catch { /* bad box */ } }
  map.addControl(new maplibregl.ScaleControl({ unit: prefs().units === 'mi' ? 'imperial' : 'metric' }), 'bottom-left');
  map.on('style.load', addOverlays);
  map.on('click', onMapClick);
  map.on('moveend', () => { if (!Nav.active) lsSet('view', { center: map.getCenter().toArray(), zoom: map.getZoom() }); });
  map.on('dragstart', () => { if (Nav.active || Loc.follow) { Loc.follow = false; updateMapBtns(); } });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (prefs().map_style === 'auto') restyle(); });
}

function restyle() {
  applyTheme();
  map.setStyle(buildStyle(), { diff: false });
}

function addOverlays() {
  const empty = { type: 'FeatureCollection', features: [] };
  const add = (id, data) => { if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: data || empty }); };
  add('routes'); add('track'); add('trails'); add('acc'); add('done'); add('area'); add('actpts');
  const lay = l => { if (!map.getLayer(l.id)) map.addLayer(l); };
  // outline of a chosen park, forest, lake or river (1.0.3)
  lay({ id: 'area-fill', type: 'fill', source: 'area', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#2f9e44', 'fill-opacity': 0.10 } });
  lay({ id: 'actpts-c', type: 'circle', source: 'actpts', paint: { 'circle-radius': 6, 'circle-color': '#f2994a', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  lay({ id: 'area-line', type: 'line', source: 'area', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#2f9e44', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.5, 12, 3], 'line-opacity': 0.9 } });
  lay({ id: 'acc-fill', type: 'fill', source: 'acc', paint: { 'fill-color': '#1f6feb', 'fill-opacity': 0.12 } });
  lay({ id: 'track-line', type: 'line', source: 'track', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#9b51e0', 'line-width': 4, 'line-dasharray': [2, 1.5] } });
  lay({ id: 'trail-line', type: 'line', source: 'trails', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-opacity': 0.6, 'line-dasharray': [1, 1.5] } });
  lay({ id: 'route-alt', type: 'line', source: 'routes', filter: ['==', ['get', 'sel'], false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#8aa4c8', 'line-width': 6, 'line-opacity': 0.85 } });
  lay({ id: 'route-casing', type: 'line', source: 'routes', filter: ['==', ['get', 'sel'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0b3d91', 'line-width': 10 } });
  lay({ id: 'route-main', type: 'line', source: 'routes', filter: ['==', ['get', 'sel'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1f6feb', 'line-width': 6 } });
  lay({ id: 'route-done', type: 'line', source: 'done', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#9aa5b1', 'line-width': 6 } });
  map.on('click', 'route-alt', e => { e.preventDefault(); const i = e.features[0]?.properties?.idx; if (i != null) selectRoute(+i); });
  map.on('mouseenter', 'route-alt', () => map.getCanvas().style.cursor = 'pointer');
  map.on('mouseleave', 'route-alt', () => map.getCanvas().style.cursor = '');
  drawRoutes(); drawTrack(); drawRadio();
  if (AREA.geom) drawArea(AREA.geom);
  applyLayers();
  if (window.TOPO_DRAFT_DRAW) topoDraftDraw();
  if (typeof drawCatPoints === 'function') drawCatPoints();
}

const AREA = { geom: null, seq: 0 };
function drawArea(geom) {
  AREA.geom = geom;
  setSource('area', geom ? { type: 'Feature', geometry: geom, properties: {} } : { type: 'FeatureCollection', features: [] });
}
function fitBbox(bb) {
  const pad = innerWidth > 760 ? { left: 400, right: 40, top: 70, bottom: 40 } : { top: 60, left: 20, right: 20, bottom: innerHeight * 0.5 };
  map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: pad, duration: 900, maxZoom: 15 });
}
// A big area on the card: draw its outline, zoom to it, and list a few places inside it.
async function loadAreaIntoCard(card, it) {
  const seq = ++AREA.seq;
  let a;
  try { a = await api('/api/area?id=' + encodeURIComponent(it.id)); } catch { return; }
  if (seq !== AREA.seq || !card.isConnected) return;
  if (a.geometry) drawArea(a.geometry);
  if (a.bbox) { it._bbox = a.bbox; if (prefs().list_zoom === 'zoom') fitBbox(a.bbox); }
  const extra = $('.area-extra', card);
  extra.innerHTML = '';
  if (a.bbox) extra.append(h('div', { class: 'actions', style: { marginTop: '4px' } }, h('button', { class: 'small', onclick: () => fitBbox(a.bbox) }, '🔍 Zoom to the whole area')));
  const isLine = a.geometry && a.geometry.type === 'MultiLineString';
  extra.append(h('div', { class: 'tiny muted', style: { margin: '4px 0' } }, isLine ? 'Directions go to the nearest road to its middle. For a particular spot, tap it on the map.' : 'Directions go to the nearest road. For a particular entrance or visitor center, pick one below or search for it.'));
  if (a.acts && Object.keys(a.acts).length) extra.append(actsLine(it, a.acts, 'Activities'));
  if (a.inside && a.inside.length) {
    extra.append(h('div', { class: 'small', style: { fontWeight: 600, marginTop: '4px' } }, 'Inside'));
    for (const x of a.inside) extra.append(h('div', { class: 'res', style: { padding: '4px 0', cursor: 'pointer' }, onclick: () => { showCard(x); flyTo(x.lat, x.lon, 15); } },
      h('span', { class: 'ri' }, resIcon(x)), ' ', h('span', {}, x.name), h('span', { class: 'tiny muted' }, ' · ' + (x.line2 || '').split(' · ')[0])));
  }
}

function setSource(id, data) { const s = map && map.getSource(id); if (s) s.setData(data); }

/* ---------- markers ---------- */
function pinEl(icon, color, cls = '') {
  const el = h('div', { class: 'mk ' + cls, style: { background: color || '#d64545' } }, h('span', {}, icon));
  return el;
}
function clearMarkers(list) { list.forEach(m => m.remove()); list.length = 0; }

function drawPlaces() {
  if (!map) return;
  clearMarkers(MK.places);
  const hiddenFolders = lsGet('hiddenFolders', []);
  for (const p of S.data.places) {
    if (hiddenFolders.includes(p.folder || 'mine')) continue;
    const el = pinEl(p.icon || '📍', p.color || folderColor(p.folder) || '#d64545');
    el.title = p.name;
    el.addEventListener('click', e => { e.stopPropagation(); showCard({ name: p.name, line2: p.address || '', lat: p.lat, lon: p.lon, place: p }); });
    MK.places.push(new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -4] }).setLngLat([p.lon, p.lat]).addTo(map));
  }
}
function folderColor(fid) { return S.data.folders.find(f => f.id === fid)?.color; }

function drawStops() {
  if (!map) return;
  clearMarkers(MK.stops);
  const n = D.stops.length;
  D.stops.forEach((s, i) => {
    if (!s) return;
    const color = i === 0 ? '#1e9e5a' : i === n - 1 ? '#d64545' : '#f2994a';
    const el = pinEl(String.fromCharCode(65 + Math.min(i, 25)), color, 'stopmk');
    el.title = s.name;
    const m = new maplibregl.Marker({ element: el, anchor: 'bottom', draggable: !Nav.active }).setLngLat([s.lon, s.lat]).addTo(map);
    m.on('dragend', async () => {
      const ll = m.getLngLat();
      const name = await reverseName(ll.lat, ll.lng);
      D.stops[i] = { name, lat: ll.lat, lon: ll.lng };
      renderPanel(); computeRoute();
    });
    MK.stops.push(m);
  });
}

function drawResults(list) {
  if (!map) return;
  clearMarkers(MK.results);
  for (const r of list || []) {
    const el = h('div', { class: 'res-mk', title: r.name });
    el.addEventListener('click', e => { e.stopPropagation(); showCard(r); });
    MK.results.push(new maplibregl.Marker({ element: el }).setLngLat([r.lon, r.lat]).addTo(map));
  }
}

function drawRoutes() {
  if (!map || !map.getSource('routes')) return;
  const feats = D.routes.map((r, i) => ({ type: 'Feature', properties: { sel: i === D.sel, idx: i }, geometry: { type: 'LineString', coordinates: r.coords } }));
  feats.sort((a, b) => a.properties.sel - b.properties.sel);
  setSource('routes', { type: 'FeatureCollection', features: feats });
}

function drawTrack() {
  const t = S.showTrack;
  setSource('track', { type: 'FeatureCollection', features: t ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: t.map(p => [p[1], p[0]]) } }] : [] });
}

function fitCoords(coords, pad = 60) {
  if (!coords.length) return;
  const b = new maplibregl.LngLatBounds(coords[0], coords[0]);
  coords.forEach(c => b.extend(c));
  const left = innerWidth > 760 && !$('#panel')?.classList.contains('collapsed') ? 400 : pad;
  const bottom = innerWidth <= 760 ? innerHeight * 0.5 : pad;
  map.fitBounds(b, { padding: { top: pad + 30, left, right: pad, bottom }, maxZoom: 16, duration: 600 });
}

/* ---------- radio positions ---------- */
const Radio = { list: [], timer: null };
async function loadRadio() {
  if (!S.boot?.radio || !S.me) { Radio.list = []; drawRadio(); return; }
  try { const r = await api('/api/radio'); Radio.list = r.positions || []; } catch { Radio.list = []; }
  drawRadio();
}
function drawRadio() {
  if (!map) return;
  clearMarkers(MK.radio);
  const trails = [];
  for (const p of Radio.list) {
    const old = Date.now() / 1000 - p.time > 3600;
    const label = (p.person || p.short || p.long || p.node);
    const el = h('div', { class: 'radio-mk' + (old ? ' old' : '') }, h('div', { class: 'rb', style: { background: p.color || '#00a3a3' } }), h('div', { class: 'rl' }, '📡 ' + label));
    el.title = `${label} — ${ago(p.time)}`;
    el.addEventListener('click', e => {
      e.stopPropagation();
      const bits = [`📡 ${p.long || p.node}`, ago(p.time)];
      if (p.battery != null) bits.push('🔋 ' + p.battery + '%');
      if (p.alt != null) bits.push('⛰ ' + (prefs().units === 'mi' ? Math.round(p.alt * 3.28084) + ' ft' : Math.round(p.alt) + ' m'));
      showCard({ name: label, line2: bits.join(' · '), lat: p.lat, lon: p.lon, radio: p });
    });
    MK.radio.push(new maplibregl.Marker({ element: el, anchor: 'top', offset: [0, -9] }).setLngLat([p.lon, p.lat]).addTo(map));
    if (p.trail && p.trail.length > 1) trails.push({ type: 'Feature', properties: { color: p.color || '#00a3a3' }, geometry: { type: 'LineString', coordinates: p.trail.map(t => [t[1], t[0]]) } });
  }
  setSource('trails', { type: 'FeatureCollection', features: trails });
}

/* ---------- my location marker ---------- */
function drawMe(fix) {
  if (!map) return;
  if (!fix) { MK.me?.remove(); MK.me = null; setSource('acc', { type: 'FeatureCollection', features: [] }); return; }
  if (!MK.me) {
    const el = h('div', { class: 'me' }, h('div', { class: 'hd' }));
    MK.me = new maplibregl.Marker({ element: el, rotationAlignment: 'map' }).setLngLat([fix.lon, fix.lat]).addTo(map);
  }
  MK.me.setLngLat([fix.lon, fix.lat]);
  const hd = MK.me.getElement().querySelector('.hd');
  hd.style.display = fix.heading != null ? '' : 'none';
  MK.me.setRotation(fix.heading || 0);
  if (fix.acc && fix.acc < 2000 && !Nav.active) {
    const pts = [];
    for (let i = 0; i <= 32; i++) {
      const a = i / 32 * 2 * Math.PI;
      const dy = fix.acc * Math.cos(a) / 111320, dx = fix.acc * Math.sin(a) / (111320 * Math.cos(fix.lat * Math.PI / 180));
      pts.push([fix.lon + dx, fix.lat + dy]);
    }
    setSource('acc', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [pts] } }] });
  } else setSource('acc', { type: 'FeatureCollection', features: [] });
}

/* ---------- card ---------- */
async function reverseName(lat, lon) {
  try {
    const r = await api(`/api/reverse?lat=${lat}&lon=${lon}`);
    if (r.result) return r.result.name + (r.result.kind === 3 && r.result.line2 ? ', ' + r.result.line2.split(',')[0] : '');
  } catch { /* fall through */ }
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

async function onMapClick(e) {
  if (e.defaultPrevented) return;
  if (window.TOPO_PICK) { window.TOPO_PICK(e.lngLat); return; }
  if (window.FIX_PICK) { window.FIX_PICK(e.lngLat); return; }
  if (D.pick == null && typeof catClick === 'function' && catClick(e)) return;   // picking a stop comes first
  $$('.menu').forEach(m => m.remove());
  const { lat, lng } = e.lngLat;
  if (D.pick != null) {
    const i = D.pick; D.pick = null; map.getCanvas().style.cursor = '';
    D.stops[i] = { name: '…', lat, lon: lng };
    renderPanel();
    D.stops[i].name = await reverseName(lat, lng);
    renderPanel(); drawStops(); computeRoute();
    return;
  }
  if (Nav.active) return;
  const card = showCard({ name: 'Dropped pin', line2: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat, lon: lng });
  elevationLine(card, lat, lng);
  try {
    const r = await api(`/api/reverse?lat=${lat}&lon=${lng}`);
    const inTxt = r.inside ? 'In ' + r.inside.name : '';
    if (r.result && card.isConnected) {
      $('.ct', card).textContent = r.result.name;
      $('.cl', card).textContent = (r.result.line2 ? r.result.line2 + ' · ' : '') + `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      card._item.name = r.result.name; card._item.line2 = r.result.line2;
    }
    if (inTxt && card.isConnected) $('.cl', card).before(h('div', { class: 'small', style: { color: '#2f9e44' } }, '🏞 ' + inTxt));
  } catch { /* offline */ }
}

let cardMarker = null;
function closeCard() { $('#card')?.remove(); cardMarker?.remove(); cardMarker = null; if (AREA.geom) drawArea(null); AREA.seq++; setSource('actpts', { type: 'FeatureCollection', features: [] }); }
function showCard(item) {
  closeCard();
  const it = Object.assign({}, item);
  const coords = `${(+it.lat).toFixed(5)}, ${(+it.lon).toFixed(5)}`;
  const btns = h('div', { class: 'actions' },
    h('button', { class: 'primary', onclick: () => { directionsTo(it); closeCard(); } }, '🧭 Directions here'),
    h('button', { onclick: () => { directionsFrom(it); closeCard(); } }, '↗ From here'),
    D.stops.filter(Boolean).length >= 1 ? h('button', { onclick: () => { addStop(it); closeCard(); } }, '➕ Add stop') : null,
    S.me && !it.place ? h('button', { onclick: () => editPlace(null, it) }, '⭐ Save') : null,
    it.place && canEditItem(it.place) ? h('button', { onclick: () => editPlace(it.place) }, '✏ Edit') : null,
    it.place && S.me ? h('button', { onclick: () => sendTo('place', it.place) }, '📤 Send to…') : null,
    h('button', { title: 'Copy coordinates', onclick: () => { navigator.clipboard?.writeText(coords).then(() => toast('Copied ' + coords)).catch(() => promptBox('Coordinates', 'Copy these:', coords)); } }, '📋'),
  );
  const card = h('div', { id: 'card' },
    h('button', { class: 'ghost x', onclick: closeCard }, '✕'),
    h('div', { class: 'ct' }, (it.place ? (it.place.icon || '📍') + ' ' : '') + it.name),
    h('div', { class: 'cl muted small' }, (it.line2 && it.line2 !== coords ? it.line2 + ' · ' : '') + coords),
    it.place?.notes ? h('div', { class: 'small', style: { marginTop: '6px', whiteSpace: 'pre-wrap' } }, it.place.notes) : null,
    it.place?.from ? h('div', { class: 'tiny muted' }, 'Sent by ' + it.place.from) : null,
    it.km != null ? h('div', { class: 'tiny muted' }, fmtDist(it.km * 1000) + ' from the map center') : null,
    it.area ? h('div', { class: 'area-extra' }, h('div', { class: 'tiny muted' }, 'Loading the outline…')) : null,
    !it.area && it.id && CAMP_CATS.includes(it.cat) ? h('div', { class: 'place-extra' }) : null,
    btns);
  card._item = it;
  document.body.append(card);
  if (typeof fixCardExtras === 'function') fixCardExtras(card, it);
  const el = h('div', { class: 'res-mk', style: { background: '#1f6feb', width: '16px', height: '16px' } });
  cardMarker = new maplibregl.Marker({ element: el }).setLngLat([it.lon, it.lat]).addTo(map);
  if (it.area && it.id) loadAreaIntoCard(card, it);
  else if (it.id && CAMP_CATS.includes(it.cat)) loadPlaceIntoCard(card, it);
  return card;
}

function flyTo(lat, lon, zoom = 16) {
  const pad = innerWidth > 760 ? { left: 380 } : { bottom: innerHeight * 0.45 };
  if (prefs().list_zoom !== 'zoom') {
    // 1.0.6: keep the zoom; move only if the place is off screen or hidden under the panel or card
    const p = map.project([lon, lat]), el = map.getContainer();
    const panelOpen = innerWidth > 760 && !$('#panel')?.classList.contains('collapsed');
    const left = panelOpen ? 400 : 20, bottom = innerWidth <= 760 ? innerHeight * 0.5 : 20, top = 110;
    const inView = p.x > left && p.x < el.clientWidth - 70 && p.y > top && p.y < el.clientHeight - bottom;
    if (!inView) map.easeTo({ center: [lon, lat], padding: pad, duration: 700 });
    return;
  }
  map.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), zoom), padding: pad, duration: 900 });
}

/* ---------- map buttons ---------- */
function buildMapBtns() {
  const box = h('div', { id: 'mapbtns' },
    h('button', { id: 'btn-layers', title: 'Map layers: USGS Topo, contours, shaded relief, 3D', onclick: () => $('#layers-pop') ? $('#layers-pop').remove() : openLayers() }, '🗺'),
    h('button', { id: 'btn-loc', title: 'My location', onclick: () => Loc.toggleFollow() }, '◎'),
    h('button', { id: 'btn-3d', title: 'Tilt the map', onclick: () => map.easeTo({ pitch: map.getPitch() > 10 ? 0 : 55, duration: 500 }) }, '⛰'),
    h('button', { id: 'btn-north', title: 'North up', onclick: () => map.easeTo({ bearing: 0, pitch: 0, duration: 500 }) }, 'N'),
  );
  document.body.append(box);
}
function updateMapBtns() {
  const b = $('#btn-loc');
  if (b) b.classList.toggle('on', !!Loc.follow);
}
