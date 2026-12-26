let CTRY_OPEN = false;
'use strict';
/* ⚙ Settings, Admin panels, Import/Export, About */
let SET = null; // {modal, section}

function openSettings(section) {
  const nav = h('div', { class: 'snav' });
  const body = h('div', { class: 'sbody' });
  const wrap = h('div', { class: 'settings' }, nav, body);
  const m = modal({ title: '⚙ Settings', body: wrap, wide: true, buttons: [], onClose: () => { SET = null; clearInterval(roadTimer); } });
  m.body.style.padding = '0';
  SET = { m, nav, body };
  const sections = [
    ['h', 'Me'],
    ['me', '👤 My settings', !!S.me || true],
    ['voice', '🔊 Voice & tones', true],
    ['loc', '📍 Location', true],
    ['pin', '🔒 My PIN', !!S.me],
    ['io', '📥 Import / Export', true],
    ['about', 'ℹ️ About', true],
  ];
  if (S.me?.admin) sections.push(['h', 'Admin'], ['people', '👥 People', true], ['signin', '🔑 Sign-in', true], ['road', '🗺 Road data', true], ['topo', '⛰ Topo maps', true], ['fixes', '✏ Place fixes' + (S.data?.fixes_pending ? ' (' + S.data.fixes_pending + ')' : ''), true],
    ['radio', '📡 Radio positions', true], ['backups', '💾 Backups', true], ['https', '🔐 HTTPS', true], ['log', '🗂 Activity log', true]);
  for (const [id, label, show] of sections) {
    if (id === 'h') { nav.append(h('div', { class: 'sh' }, label)); continue; }
    if (!show) continue;
    nav.append(h('button', { 'data-s': id, onclick: () => showSection(id) }, label));
  }
  showSection(section || 'me');
}

let roadTimer = null;
function showSection(id) {
  if (!SET) return;
  clearInterval(roadTimer);
  $$('button', SET.nav).forEach(b => b.classList.toggle('on', b.dataset.s === id));
  const b = SET.body; b.innerHTML = '';
  const fn = { me: secMe, voice: secVoice, loc: secLoc, pin: secPin, io: secIO, about: secAbout, people: secPeople, signin: secSignin, road: secRoad, topo: secTopo, fixes: secFixes, radio: secRadio, backups: secBackups, https: secHttps, log: secLog }[id];
  if (fn) fn(b);
}

const field = (label, el, helpId) => h('label', { class: 'field' }, h('span', {}, label, helpId ? helpLink(helpId) : null), el);
const check = (label, checked, onchange, note) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked, onchange: e => onchange(e.target.checked) }), h('span', {}, label, note ? h('div', { class: 'tiny muted' }, note) : null));

/* ---------- me ---------- */
function secMe(b) {
  const p = prefs();
  b.append(h('h2', {}, '👤 My settings'));
  if (!S.me) b.append(h('div', { class: 'note' }, 'You are not signed in; these settings are kept on this device only.'));
  const units = h('select', { onchange: e => { savePrefs({ units: e.target.value, units_set: true }); renderPanel(); } }, h('option', { value: 'mi', selected: p.units === 'mi' }, 'Miles and feet'), h('option', { value: 'km', selected: p.units === 'km' }, 'Kilometers and meters'));
  const style = h('select', { onchange: async e => { await savePrefs({ map_style: e.target.value }); restyle(); } }, ...[['auto', 'Same as the device (light/dark)'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => h('option', { value: v, selected: p.map_style === v }, l)));
  const mode = h('select', { onchange: e => { savePrefs({ mode: e.target.value }); D.mode = e.target.value; renderPanel(); } }, ...MODES.map(([k, ic, l]) => h('option', { value: k, selected: p.mode === k }, ic + ' ' + l)));
  b.append(field('Distances', units), field('Map colors', style), field('Usual travel mode', mode));
  const dl = h('select', { onchange: e => { savePrefs({ dir_lang: e.target.value }); Voice.load(); if (typeof restyle === 'function') restyle(); } });
  for (const [v, t] of DIR_LANGS) dl.append(h('option', { value: v, selected: (p.dir_lang || 'en-US') === v }, t));
  b.append(field(h('span', {}, 'Directions language', helpLink('dirlang')), dl));
  b.append(h('h3', {}, '🚚 Truck / RV', helpLink('truck')));
  const v = Object.assign({}, p.vehicle);
  // 1.2.0: stored in feet and pounds; shown in meters and tonnes for people who use km
  const metric = p.units === 'km';
  const num = (k, label, step, f) => field(label, h('input', { type: 'number', step, min: 0, value: f ? +(v[k] * f).toFixed(2) : v[k],
    onchange: e => { v[k] = f ? +(+e.target.value / f).toFixed(2) : +e.target.value; savePrefs({ vehicle: Object.assign({}, v) }); } }));
  const M = metric ? 0.3048 : 0, T = metric ? 0.000453592 : 0;
  b.append(h('div', { class: 'row wrap' }, h('div', { class: 'grow' }, num('height_ft', metric ? 'Height (meters)' : 'Height (feet)', metric ? 0.1 : 0.5, M)), h('div', { class: 'grow' }, num('width_ft', metric ? 'Width (meters)' : 'Width (feet)', metric ? 0.1 : 0.5, M)),
    h('div', { class: 'grow' }, num('length_ft', metric ? 'Length with trailer (meters)' : 'Length with trailer (feet)', metric ? 0.5 : 1, M)), h('div', { class: 'grow' }, num('weight_lb', metric ? 'Weight (tonnes)' : 'Weight (pounds)', metric ? 0.5 : 500, T))));
  b.append(h('h3', {}, '🗺 Map and lists', helpLink('categories')));
  const lz = h('select', { onchange: e => saveCatPrefs({ list_zoom: e.target.value }) }, h('option', { value: 'keep', selected: p.list_zoom !== 'zoom' }, 'Keep my zoom (just move the map there)'), h('option', { value: 'zoom', selected: p.list_zoom === 'zoom' }, 'Zoom in to it'));
  const cf = h('select', { onchange: e => { saveCatPrefs({ cat_folded: e.target.value === 'fold' }); renderCatList(); } }, h('option', { value: 'show', selected: !p.cat_folded }, 'Show the list'), h('option', { value: 'fold', selected: !!p.cat_folded }, 'Start folded (only the points on the map)'));
  b.append(field('When I pick from a list', lz), field('Category lists (⛽ Gas, 🛏 Lodging…)', cf));
  b.append(check('Show names (labels) next to the points on the map', p.labels !== false, x => { saveCatPrefs({ labels: x }); drawCatPoints(); renderCatList(); }));
  const ls = h('select', { onchange: e => { saveCatPrefs({ label_size: e.target.value }); applyLabelStyle(); } });
  for (const [v, t] of [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]) ls.append(h('option', { value: v, selected: (p.label_size || 'm') === v }, t));
  b.append(field('Label size', ls));
  b.append(check('Label boxes: each name on a small box (easiest to read, covers more of the map)', !!p.label_box, x => { saveCatPrefs({ label_box: x }); applyLabelStyle(); }));
  b.append(h('h3', {}, '🧭 Navigation'));
  b.append(check('Keep the screen on while navigating', p.keep_screen_on, x => savePrefs({ keep_screen_on: x })));
  if (S.me) {
    b.append(h('h3', {}, '📡 My radio', helpLink('radio')));
    b.append(check('Hide my radio\'s position from others', p.hide_my_radio, x => savePrefs({ hide_my_radio: x }), 'Matched by your name in Nomad Messages. Admins choose who can see radio positions.'));
  }
}

/* ---------- voice & tones ---------- */
function secVoice(b) {
  const p = prefs();
  b.append(h('h2', {}, '🔊 Voice & tones', helpLink('voice')));
  b.append(check('Spoken directions', p.voice, x => savePrefs({ voice: x })));
  Voice.load();
  const vs = h('select', { onchange: e => savePrefs({ voice_name: e.target.value }) }, h('option', { value: '' }, 'Device default'), ...Voice.voices.map(v => h('option', { value: v.name, selected: v.name === p.voice_name }, v.name + ' (' + v.lang + ')')));
  const rate = h('input', { type: 'range', min: 0.6, max: 1.6, step: 0.1, value: p.voice_rate || 1, onchange: e => savePrefs({ voice_rate: +e.target.value }) });
  b.append(h('div', { class: 'row wrap' }, h('div', { class: 'grow' }, field('Voice', vs)), h('div', { style: { width: '180px' } }, field('Speed', rate)),
    h('button', { onclick: () => Voice.say('In half a mile, turn right onto Main Street.', true) }, '▶ Test')));
  if (!Voice.voices.length) b.append(h('div', { class: 'tiny muted' }, 'This device has no voices for speech (or hasn\'t loaded them yet).'));
  b.append(h('h3', {}, 'Tones'));
  const tones = Object.assign({}, p.tones);
  const vol = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: p.tone_volume ?? 0.8, onchange: e => savePrefs({ tone_volume: +e.target.value }) });
  const t = h('table', { class: 't' });
  for (const [ev, label] of [['turn', 'Before a turn'], ['arrive', 'Arriving'], ['notice', 'Notices'], ['reroute', 'Rerouting']]) {
    const sel = toneOptions(tones[ev]);
    sel.onchange = () => { tones[ev] = sel.value; savePrefs({ tones: Object.assign({}, tones) }); Sound.play(sel.value); };
    t.append(h('tr', {}, h('td', {}, label), h('td', {}, sel), h('td', {}, h('button', { class: 'small', onclick: () => Sound.play(sel.value) }, '▶'))));
  }
  b.append(t, field('Tone volume', vol));
  b.append(h('h3', {}, '🎵 My custom tones'));
  if (!S.me) { b.append(h('div', { class: 'muted small' }, 'Sign in to upload your own sounds.')); return; }
  const list = h('div');
  if (!S.data.tones.length) list.append(h('div', { class: 'muted small' }, 'None yet.'));
  for (const tn of S.data.tones) list.append(h('div', { class: 'row', style: { padding: '4px 0' } }, h('span', { class: 'grow' }, '🎵 ' + tn.name + ' ', h('span', { class: 'tiny muted' }, fmtBytes(tn.size))),
    h('button', { class: 'small', onclick: () => Sound.play('custom:' + tn.id) }, '▶'),
    h('button', { class: 'small danger', onclick: async () => { if (await confirmBox('Delete tone', 'Delete “' + esc(tn.name) + '”?', 'Delete', true)) { await api('/api/tones/delete', { body: { id: tn.id } }); await loadState(); showSection('voice'); } } }, 'Delete')));
  b.append(list, h('button', { onclick: async () => {
    const f = await pickFile('audio/*,.mp3,.wav,.ogg,.m4a');
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) { toast('That file is bigger than 3 MB.', 'bad'); return; }
    const name = await promptBox('Name this tone', 'Name', f.name.replace(/\.[^.]+$/, '').slice(0, 40));
    if (name == null) return;
    try { await api('/api/tones/upload?name=' + encodeURIComponent(name || 'My tone'), { raw: f, type: f.type || 'application/octet-stream' }); toast('Tone added.', 'ok'); await loadState(); showSection('voice'); } catch (e) { toast(e.message, 'bad'); }
  } }, '⬆ Upload a sound'), h('div', { class: 'tiny muted' }, 'mp3, wav, ogg or m4a, up to 3 MB. It then shows in every tone list above.'));
}

/* ---------- location ---------- */
function secLoc(b) {
  const p = prefs();
  b.append(h('h2', {}, '📍 Location', helpLink('location')));
  if (!window.isSecureContext) b.append(h('div', { class: 'note warn' }, 'This page is open with http://, so the browser won\'t share your location. Open ', h('a', { href: 'https://' + location.hostname + ':' + (location.port || 8590) + '/' }, 'https://' + location.hostname + ':' + (location.port || 8590)), ' instead. ', helpLink('https')));
  const src = p.location_source;
  const radio = (v, label, note) => h('label', { class: 'check' }, h('input', { type: 'radio', name: 'locsrc', checked: src === v, onchange: async () => { await savePrefs({ location_source: v }); Loc.stop(); await Loc.closeUsb(); showSection('loc'); } }), h('span', {}, label, h('div', { class: 'tiny muted' }, note)));
  b.append(radio('browser', 'This device\'s location', 'Phones and tablets use GPS (works offline). Computers without GPS get a rough Wi-Fi location that needs internet.'),
    radio('usb', 'USB GPS receiver (computer)', 'Chrome or Edge, over https. Fully offline.'),
    radio('off', 'Off', 'Plan routes without your position.'));
  if (src === 'usb') {
    const baud = h('select', { style: { width: 'auto' }, onchange: e => savePrefs({ usb_baud: +e.target.value }) }, ...[4800, 9600, 19200, 38400, 57600, 115200].map(x => h('option', { value: x, selected: +p.usb_baud === x }, x + ' baud')));
    b.append(h('div', { class: 'note' }, h('div', { class: 'row wrap' }, h('button', { class: 'primary', onclick: () => Loc.connectUsb() }, '🔌 Connect USB GPS'), baud, helpLink('location')),
      h('div', { class: 'small', style: { marginTop: '6px' } }, Loc.usbPort ? '✅ Connected.' : Loc.usbSupported() ? 'Plug the receiver in, press Connect and choose it in the list. Most receivers use 9600 or 4800 baud.' : '❌ This browser can\'t read USB GPS receivers. Use Chrome or Edge with https.')));
  }
  b.append(h('h3', {}, 'Test'));
  const out = h('div', { class: 'small' }, Loc.last ? `Last position: ${Loc.last.lat.toFixed(5)}, ${Loc.last.lon.toFixed(5)} (±${Math.round(Loc.last.acc || 0)} m) ${ago(Loc.last.t / 1000)}` : 'No position yet.');
  b.append(h('button', { onclick: async () => { out.textContent = 'Waiting…'; const f = await Loc.once(20000); if (f) { out.textContent = `✅ ${f.lat.toFixed(5)}, ${f.lon.toFixed(5)} (±${Math.round(f.acc || 0)} m)`; map.flyTo({ center: [f.lon, f.lat], zoom: 15 }); } else out.textContent = 'No position.'; } }, 'Find me now'), out);
}

/* ---------- pin ---------- */
function secPin(b) {
  b.append(h('h2', {}, '🔒 My PIN'));
  const old = h('input', { type: 'password', inputmode: 'numeric', maxlength: 8 });
  const n1 = h('input', { type: 'password', inputmode: 'numeric', maxlength: 8 });
  const n2 = h('input', { type: 'password', inputmode: 'numeric', maxlength: 8 });
  if (S.me.has_pin) b.append(field('Current PIN', old));
  b.append(field('New PIN (4 to 8 digits)', n1), field('New PIN again', n2));
  b.append(h('button', { class: 'primary', onclick: async () => {
    if (n1.value !== n2.value) { toast('The two new PINs are different.', 'bad'); return; }
    try { await api('/api/me/pin', { body: { old: old.value, new: n1.value, no_pin: false } }); toast('PIN changed.', 'ok'); S.me.has_pin = true; S.me.no_pin = false; old.value = n1.value = n2.value = ''; } catch (e) { toast(e.message, 'bad'); }
  } }, 'Change PIN'));
  b.append(h('h3', {}, 'No PIN'));
  b.append(h('div', { class: 'small muted' }, 'With no PIN, tapping your name signs you in on any device on your network.'));
  if (!S.me.no_pin) {
    const cur = h('input', { type: 'password', inputmode: 'numeric', maxlength: 8, placeholder: 'Current PIN' });
    b.append(h('div', { class: 'row', style: { marginTop: '8px', maxWidth: '420px' } }, cur, h('button', { onclick: async () => { try { await api('/api/me/nopin', { body: { no_pin: true, pin: cur.value } }); S.me.no_pin = true; toast('PIN turned off for you.', 'ok'); showSection('pin'); } catch (e) { toast(e.message, 'bad'); } } }, 'Turn my PIN off')));
  } else b.append(h('div', { class: 'note' }, 'Your PIN is off. Set a new PIN above to turn it back on.'));
}

/* ---------- import / export ---------- */
function secIO(b) {
  b.append(h('h2', {}, '📥 Import / Export', helpLink('import')));
  if (!S.me) { b.append(h('div', { class: 'note' }, 'Sign in to import and export your places.')); return; }
  const explain = (title, text, actionLabel, action) => modal({ title, body: `<p>${text}</p>`, buttons: [{ label: 'Cancel' }, { label: actionLabel, cls: 'primary', onClick: action }] });
  const folderSel = () => { const s = h('select', { style: { width: 'auto' } }, h('option', { value: 'all' }, 'Everything I can see'), h('option', { value: 'mine' }, '🔒 My places only')); S.data.folders.forEach(f => s.append(h('option', { value: f.id }, (f.icon || '📁') + ' ' + f.name))); return s; };

  b.append(h('h3', {}, 'Import'));
  const dest = folderSelect(null); dest.style.width = 'auto';
  const doImport = (kind, accept, text) => explain('Import ' + kind, text, 'Choose file…', async () => {
    const f = await pickFile(accept); if (!f) return;
    try {
      const r = await api('/api/import?filename=' + encodeURIComponent(f.name) + '&folder=' + encodeURIComponent(dest.value), { raw: f, type: 'application/octet-stream' });
      toast(`Imported ${r.places} place${r.places === 1 ? '' : 's'} and ${r.tracks} track${r.tracks === 1 ? '' : 's'} from ${r.kind}.`, 'ok', 6000); await loadState();
    } catch (e) { toast(e.message, 'bad', 8000); }
  });
  b.append(h('div', { class: 'row wrap' }, h('span', {}, 'Put imports in:'), dest));
  b.append(h('div', { class: 'actions' },
    h('button', { onclick: () => doImport('places (CSV)', '.csv,text/csv', 'Adds places from a CSV spreadsheet file. The first line must have column names: at least <b>name, latitude, longitude</b>. Optional: address, notes, icon, color, folder (a folder column puts places into folders with that name, making them if needed).') }, 'Places (CSV)'),
    h('button', { onclick: () => doImport('GPX', '.gpx', 'Adds the waypoints in a GPX file as places, and its tracks and routes as tracks you can show on the map.') }, 'GPX (waypoints, tracks)'),
    h('button', { onclick: () => doImport('GeoJSON', '.geojson,.json', 'Adds points as places and lines as tracks from a GeoJSON file.') }, 'GeoJSON'),
    h('button', { onclick: () => doImport('KML', '.kml', 'Adds placemarks as places and paths as tracks from a KML file (Google Earth). KMZ files must be unzipped first.') }, 'KML')));
  b.append(h('h3', {}, 'Export places'));
  const which = folderSel();
  const doExport = fmt => explain('Export places (' + fmt.toUpperCase() + ')', 'Downloads the places you chose as a ' + fmt.toUpperCase() + ' file' + (fmt === 'csv' ? ' (opens in Excel, Numbers or Google Sheets, and can be imported again).' : fmt === 'gpx' ? ' for GPS units and other map apps.' : '.'), 'Download', () => { location.href = '/api/export/places?fmt=' + fmt + '&folder=' + encodeURIComponent(which.value); });
  b.append(h('div', { class: 'row wrap' }, h('span', {}, 'Which places:'), which));
  b.append(h('div', { class: 'actions' }, ...['csv', 'gpx', 'geojson', 'kml'].map(f => h('button', { onclick: () => doExport(f) }, f.toUpperCase()))));
  b.append(h('div', { class: 'tiny muted' }, 'To export a route, open it in Directions and press ⬇ GPX.'));
  if (S.me.admin) {
    b.append(h('h3', {}, 'Full Backup / Full Restore (Admin)'));
    b.append(h('div', { class: 'actions' },
      h('button', { onclick: () => explain('Full Backup', 'Downloads one .zip file with everything in Nomad Navigator: people, PINs (scrambled), places, routes, folders, settings and custom tones. Road data is not included (it can be rebuilt).', 'Download', () => { location.href = '/api/backup/download'; }) }, '💾 Full Backup'),
      h('button', { class: 'danger', onclick: () => explain('Full Restore', 'Replaces <b>everything</b> in Nomad Navigator with a Full Backup file. A backup of the current state is made first, so this can be undone in ⚙ › Admin › Backups.', 'Choose file…', async () => {
        const f = await pickFile('.zip'); if (!f) return;
        if (!await confirmBox('Full Restore', 'Replace everything with “' + esc(f.name) + '”?', 'Restore', true)) return;
        try { await api('/api/backup/restore', { raw: f, type: 'application/zip' }); toast('Restored.', 'ok'); setTimeout(() => location.reload(), 800); } catch (e) { toast(e.message, 'bad'); }
      }) }, '♻ Full Restore')));
  }
}

/* ---------- about ---------- */
async function secAbout(b) {
  b.append(h('h2', {}, 'ℹ️ About Nomad Navigator'));
  let a;
  try { a = await api('/api/about'); } catch (e) { b.append(h('div', { class: 'note bad' }, e.message)); return; }
  const t = h('table', { class: 't' });
  const row = (k, v) => t.append(h('tr', {}, h('td', { class: 'muted' }, k), h('td', {}, v)));
  row('Server', 'Nomad Navigator ' + a.versions.server);
  row('This page', 'Nomad Navigator ' + PAGE_VERSION + (PAGE_VERSION !== a.versions.server ? ' — reload with Ctrl+Shift+R to update' : ''));
  if (window.NNavigatorNative?.appVersion) row('The app on this phone', 'N-Navigator ' + window.NNavigatorNative.appVersion() + (window.NNavigatorNative.apkBuild ? ' (APK built ' + window.NNavigatorNative.apkBuild() + ')' : ''));
  row('Routing engine', a.versions.routing_engine || '—');
  row('Road data', a.road ? h('span', {}, `${a.road.states.length} state${a.road.states.length === 1 ? '' : 's'} · OpenStreetMap from `, osmAge(a.road.osm_date), ` · built ${fmtDate(a.road.built)}${a.road.hills ? ' · with hills' : ''}`) : 'Not built yet');
  row('Search entries', a.search_count ? a.search_count.toLocaleString() : '—');
  row('Map files (from Project NOMAD)', a.maps.length ? a.maps.length + ' files, ' + fmtBytes(a.maps.reduce((s, m) => s + m.size, 0)) : 'None found — see the directions, Step 4');
  row('Python', a.versions.python);
  row('Connection', location.protocol === 'https:' ? '🔒 https' : 'http (location needs https)');
  b.append(t);
  if (a.system) b.append(thisComputerBox(a.system, a.maps.length));
  b.append(h('div', { class: 'note small', style: { marginTop: '10px' } }, '⚠ ', h('a', { href: '#', onclick: e => { e.preventDefault(); showSafety(); } }, 'Safety and disclaimer'),
    ' · Always obey road signs; map data can be out of date. Provided as is, without warranty (MIT License).'));
  b.append(h('h3', {}, 'What\'s new'));
  b.append(changelogBox(a.changelog));
  b.append(h('h3', {}, 'nomad1 certificate (for https)'));
  b.append(h('div', { class: 'small' }, h('a', { href: '/ca.crt' }, '⬇ Download nomad1-ca.crt'), ' · ', h('a', { href: '#', onclick: e => { e.preventDefault(); openHelp('https'); } }, 'How to trust it'),
    a.https_info?.fingerprint ? h('div', { class: 'tiny muted', style: { wordBreak: 'break-all' } }, 'SHA-256: ' + a.https_info.fingerprint) : null));
  b.append(h('h3', {}, 'Credits'));
  b.append(h('div', { class: 'small muted' }, 'Map data © OpenStreetMap contributors (ODbL). Map pictures: Protomaps basemap (from Project NOMAD). Map drawing: MapLibre GL JS (BSD). Routing: Valhalla (MIT). Fonts: Noto Sans (OFL). Hills: NASA SRTM.'));
}

// "This computer" in About: what the app can see, against the System requirements (Help).
function thisComputerBox(sy, mapCount) {
  const G = 1073741824;
  const rows = [];
  const add = (ok, what, val, tip) => rows.push(h('tr', {}, h('td', {}, ok === null ? 'ℹ️' : ok ? '✅' : '⚠'), h('td', { class: 'muted' }, what), h('td', {}, val, tip ? h('div', { class: 'tiny muted' }, tip) : null)));
  const x86 = /^(x86_64|amd64)$/i.test(sy.arch || '');
  add(x86, 'Processor', sy.arch || '?', x86 ? '' : 'Nomad Navigator needs a 64-bit Intel/AMD (x86_64) computer.');
  add(!sy.host_mem ? null : sy.host_mem >= 7.5 * G, 'Computer memory (RAM)', sy.host_mem ? fmtBytes(sy.host_mem) : '?',
    sy.host_mem >= 30 * G ? 'Enough to build the whole US.' : sy.host_mem >= 15 * G ? 'Enough for big regions; for the whole US, try a low-memory build or import road data.' : sy.host_mem >= 7.5 * G ? 'Enough for states or regions, or for importing road data.' : 'Below 8 GB: import road data built on a bigger computer.');
  add(!sy.mem_limit || sy.mem_limit >= 1.9 * G, 'Memory this app may use', sy.mem_limit ? fmtBytes(sy.mem_limit) : 'no limit',
    sy.mem_limit && sy.mem_limit < 1.9 * G ? 'For everyday use set Resource Limits to 4096 MB in Project NOMAD (Edit App). Builds need more.' : 'Everyday use needs about 4 GB (4096 MB). Builds need more; ⚙ › Admin › Road data tells you.');
  add((sy.cpus || 1) >= 2, 'CPUs this app may use', (sy.cpus || '?') + (sy.host_cpus ? ' of ' + sy.host_cpus : ''), (sy.cpus || 1) < 2 ? 'Set CPU to at least 2 in Resource Limits.' : '');
  add(sy.free_bytes >= 40 * G ? true : sy.free_bytes >= 5 * G ? null : false, 'Free disk space', fmtBytes(sy.free_bytes), sy.free_bytes >= 40 * G ? 'Enough to build the whole US.' : 'Building the whole US needs about 40 GB free; one state about 2 GB.');
  add(mapCount > 0, 'Map files from Project NOMAD', mapCount ? mapCount + (mapCount === 1 ? ' file' : ' files') : 'none', mapCount ? '' : 'See the directions, Step 4.');
  return h('div', {}, h('h3', {}, 'This computer ', helpLink('requirements')), h('table', { class: 't syscheck' }, rows));
}

function changelogBox(md) {
  const box = h('div', { class: 'chlog' });
  const parts = (md || '').split(/^## /m).slice(1);
  const older = h('details', {}, h('summary', {}, 'Show older versions'));
  parts.forEach((p, i) => {
    const [head, ...rest] = p.split('\n');
    const items = rest.filter(l => l.trim().startsWith('-')).map(l => h('li', {}, l.replace(/^\s*-\s*/, '')));
    const d = h('details', { open: i < 3 }, h('summary', {}, head.trim()), h('ul', {}, items));
    if (i < 3) box.append(d); else older.append(d);
  });
  if (parts.length > 3) box.append(older);
  return box;
}

/* ---------- admin: people ---------- */
async function secPeople(b) {
  b.append(h('h2', {}, '👥 People', helpLink('people')));
  await loadState();
  const t = h('table', { class: 't' }, h('tr', {}, h('th', {}, ''), h('th', {}, 'Name'), h('th', {}, 'Role'), h('th', {}, 'PIN'), h('th', { title: 'Has pressed I understand on the safety notice' }, '⚠ Safety'), h('th', {}, '')));
  for (const p of S.people) {
    t.append(h('tr', {}, h('td', {}, personDot(p)), h('td', {}, p.name), h('td', {}, p.admin ? '⭐ Admin' : 'Member'),
      h('td', { class: 'small' }, p.no_pin ? 'No PIN' : p.has_pin ? (p.must_change ? 'Starting PIN' : 'Set') : 'Chooses at first sign-in'),
      h('td', { class: 'small' }, p.safety_at ? '✅ ' + fmtDate(p.safety_at) : h('span', { class: 'muted' }, 'Not yet')),
      h('td', {}, h('button', { class: 'small', onclick: () => personDialog(p) }, 'Edit'))));
  }
  b.append(t, h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => personDialog() }, '+ Add person')));
}
function personDialog(p) {
  const name = h('input', { type: 'text', value: p?.name || '' });
  let color = p?.color || PLACE_COLORS[S.people.length % PLACE_COLORS.length];
  const colors = h('div', { class: 'colors' });
  PLACE_COLORS.forEach(c => colors.append(h('button', { class: c === color ? 'on' : '', style: { background: c }, onclick: e => { color = c; $$('button', colors).forEach(x => x.classList.toggle('on', x === e.currentTarget)); } })));
  const admin = h('input', { type: 'checkbox', checked: !!p?.admin });
  const nopin = h('input', { type: 'checkbox', checked: !!p?.no_pin });
  const pin = h('input', { type: 'password', inputmode: 'numeric', maxlength: 8, placeholder: 'Leave empty: they choose their own' });
  const body = h('div', {}, field('Name', name), h('div', { class: 'field' }, h('span', {}, 'Color'), colors),
    h('label', { class: 'check' }, admin, h('span', {}, '⭐ Admin (manages people, road data, backups)')),
    h('label', { class: 'check' }, nopin, h('span', {}, 'No PIN for this person (tap name to sign in)')),
    field(p ? 'Reset PIN to (optional)' : 'Starting PIN (optional)', pin));
  const buttons = [{ label: 'Cancel' }];
  if (p && p.id !== S.me.id) buttons.unshift({ label: 'Remove', cls: 'danger', onClick: async () => { if (!await confirmBox('Remove ' + esc(p.name), 'Their private places, routes and tones are deleted. Shared folders they own go to an editor in the folder, if there is one.', 'Remove', true)) return false; await api('/api/admin/people/delete', { body: { id: p.id } }); showSection('people'); } });
  if (p) buttons.push({ label: 'Clear PIN', onClick: async () => { await api('/api/admin/people/resetpin', { body: { id: p.id, pin: '' } }); toast(p.name + ' chooses a new PIN at next sign-in.', 'ok'); showSection('people'); } });
  buttons.push({ label: p ? 'Save' : 'Add', cls: 'primary', onClick: async () => {
    if (!p) await api('/api/admin/people/add', { body: { name: name.value, color, admin: admin.checked, no_pin: nopin.checked, pin: pin.value } });
    else {
      await api('/api/admin/people/update', { body: { id: p.id, name: name.value, color, admin: admin.checked, no_pin: nopin.checked } });
      if (pin.value) await api('/api/admin/people/resetpin', { body: { id: p.id, pin: pin.value } });
    }
    showSection('people');
  } });
  modal({ title: p ? 'Edit ' + p.name : 'Add person', body, buttons });
}

/* ---------- admin: sign-in ---------- */
async function secSignin(b) {
  b.append(h('h2', {}, '🔑 Sign-in'));
  const r = await api('/api/admin/settings'); const s = r.settings;
  const save = async part => { try { await api('/api/admin/settings', { body: part }); toast('Saved.', 'ok'); } catch (e) { toast(e.message, 'bad'); showSection('signin'); } };
  b.append(check('Let people search and get directions without signing in', s.guest_allowed, x => save({ guest_allowed: x }), 'Nothing is saved for them. Turn off to require sign-in for everything.'));
  const mins = h('select', { style: { width: 'auto' }, onchange: e => save({ auto_signout_min: +e.target.value }) }, ...[[0, 'Never'], [15, '15 minutes'], [60, '1 hour'], [240, '4 hours'], [1440, '1 day']].map(([v, l]) => h('option', { value: v, selected: +s.auto_signout_min === v }, l)));
  b.append(field('Sign out automatically after this long without use', mins));
  b.append(h('h3', {}, 'PINs for everyone'));
  b.append(check('Turn off PINs for everyone', s.pins_off_all, async x => {
    const pin = await promptBox('Confirm with your PIN', 'Your Admin PIN', '');
    if (pin == null) { showSection('signin'); return; }
    if (x && !await confirmBox('Turn off PINs', 'Members will not be asked for a PIN. Anyone using a device on your network can sign in as any Member and see their places.', 'Turn off PINs', true)) { showSection('signin'); return; }
    await save({ pins_off_all: x, admin_pin: pin }); showSection('signin');
  }));
  if (s.pins_off_all) b.append(check('Keep the Admin PIN on', s.keep_admin_pin, x => save({ keep_admin_pin: x }), 'Recommended: protects the Admin panels.'));
}

/* ---------- admin: road data ---------- */
async function secRoad(b) {
  b.append(h('h2', {}, '🗺 Road data', helpLink('road')));
  const status = h('div'); const picker = h('div'); const copyBox = h('div');
  b.append(status, picker, copyBox);
  let R = await api('/api/admin/road');
  let chosen = new Set(R.settings.states && R.settings.states.length ? R.settings.states : R.installed_maps);
  let hills = !!R.settings.hills, keep = !!R.settings.keep_downloads, speed = R.settings.speed || 'auto';
  const stInfo = Object.fromEntries(R.states.map(s => [s.code, s]));
  const mb = c => (R.remote_sizes[c] || stInfo[c].bytes || stInfo[c].est_mb * 1048576);

  // 1.0.9: how old the road data is, a reminder, and "is there newer data?"
  const remindBox = h('div');
  const setRemind = async body => { const r = await api('/api/admin/road/remind', { body }); R.remind = r.remind; renderStatus(); };
  const checkLine = ck => {
    if (!ck) return null;
    if (!ck.ok) return h('div', { class: 'small', style: { marginTop: '6px' } }, '⚠ ' + (ck.error || "Couldn't check."));
    const when = 'Checked ' + ago(ck.checked) + '. ';
    if (ck.newer_count) return h('div', { class: 'small', style: { marginTop: '6px' } }, h('b', {}, '🆕 Newer data available: '),
      `about ${ck.days_newer >= 31 ? Math.floor(ck.days_newer / 30.44) + ' month' + (Math.floor(ck.days_newer / 30.44) === 1 ? '' : 's') : (ck.days_newer || 0) + ' days'} newer for ${ck.newer_count} state${ck.newer_count === 1 ? '' : 's'} (download about ${fmtBytes(ck.download_bytes)}). `,
      'Press ', h('b', {}, '🔄 Update road data'), ' below. ', h('span', { class: 'muted' }, when));
    return h('div', { class: 'small', style: { marginTop: '6px' } }, '✅ Your road data is up to date (the newest files are from ' + ck.newest + '). ', h('span', { class: 'muted' }, when));
  };
  const renderRemind = () => {
    const rm = R.remind || {};
    remindBox.innerHTML = '';
    if (rm.show) remindBox.append(h('div', { class: 'note warn' },
      h('div', {}, h('b', {}, '🗓 Road data is ' + (rm.age_days >= 31 ? Math.floor(rm.age_days / 30.44) + ' months' : rm.age_days + ' days') + ' old. '), 'Consider ', h('b', {}, '🔄 Update road data'), ' below (needs internet; directions keep working while it builds). ', helpLink('roadupdate')),
      h('div', { class: 'row', style: { marginTop: '6px', gap: '6px' } },
        h('button', { class: 'small', onclick: () => setRemind({ action: 'later' }) }, 'Remind me later (1 month)'),
        h('button', { class: 'small ghost', onclick: () => setRemind({ action: 'dismiss' }) }, "Don't remind me for this data"))));
    const box = h('div', { class: 'note' });
    const sel = h('select', { style: { width: 'auto', minWidth: '130px' }, onchange: e => setRemind({ remind_months: +e.target.value }) });
    for (const [v, t] of [[0, 'Off'], [3, '3 months'], [6, '6 months'], [12, '12 months']]) sel.append(h('option', { value: v, selected: (rm.months ?? 6) === v }, t));
    const btn = h('button', { class: 'small', onclick: async () => {
      btn.disabled = true; btn.textContent = '🔎 Checking…';
      try { const r = await api('/api/admin/road/check', { body: {} }); R.remind = r.remind; R.remind.check = r.check; } catch (e) { toast(e.message, 'err'); }
      renderStatus();
    } }, '🔎 Check for newer data');
    box.append(h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'nowrap', alignItems: 'center' } },
        h('span', { class: 'small' }, 'Remind me when road data is older than'), sel, helpLink('roadupdate')),
      h('div', { class: 'row', style: { gap: '8px', marginTop: '6px', alignItems: 'center', flexWrap: 'wrap' } }, btn, h('span', { class: 'tiny muted' }, 'Needs internet. Asks the download server how new its files are; downloads nothing.')),
      h('label', { class: 'check', style: { marginTop: '4px' } }, h('input', { type: 'checkbox', checked: !!rm.auto_check, onchange: e => setRemind({ auto_check: e.target.checked }) }),
        h('span', { class: 'small' }, 'Check automatically once a week when there\'s internet')),
      rm.dismissed ? h('div', { class: 'tiny muted', style: { marginTop: '4px' } }, 'Reminders are off for this road data. ', h('a', { href: '#', onclick: e => { e.preventDefault(); setRemind({ action: 'undismiss' }); } }, 'Turn them back on')) : '',
      checkLine(rm.check) || '');
    remindBox.append(box);
    status.append(remindBox);
  };

  const renderStatus = () => {
    status.innerHTML = '';
    const cur = R.current, job = R.job;
    if (job && job.state === 'running') {
      const kindTitle = { export: '📦 Exporting road data', import: '📥 Importing road data' }[job.kind] || '⏳ Building road data';
      status.append(h('div', { class: 'note' }, h('b', {}, kindTitle), h('div', { class: 'bar' }, h('div', { style: { width: Math.round((job.pct || 0) * 100) + '%' } })),
        h('div', { class: 'small' }, job.step), h('div', { class: 'tiny muted' }, Math.round((job.pct || 0) * 100) + '% · running ' + fmtTime(job.elapsed || (Date.now() / 1000 - job.started)) + (job.eta_step ? ' · this step: about ' + fmtTime(job.eta_step) + ' left' : '') + ' · started by ' + (job.who || '?') + (job.kind === 'export' ? ' · directions keep working' : ' · the old road data keeps working until this finishes')),
        job.phase === 'routing' ? h('div', { class: 'tiny muted' }, 'The routing step can\'t estimate its time left. For the whole US it usually takes about 45–90 minutes on nomad1; one state takes minutes. The bar moves at each of its 12 steps.') : null,
        h('div', { class: 'actions' }, h('button', { class: 'danger small', onclick: async () => { if (await confirmBox('Cancel', 'Stop this? The road data you have now keeps working.', 'Stop', true)) { await api('/api/admin/road/cancel', { body: {} }); } } }, job.kind === 'export' ? 'Cancel export' : job.kind === 'import' ? 'Cancel import' : 'Cancel build'),
          h('button', { class: 'small', onclick: showRoadLog }, 'Show log'))));
    } else if (job && job.state && job.state !== 'running' && job.message) {
      status.append(h('div', { class: 'note ' + (job.state === 'done' ? '' : 'bad') }, (job.state === 'done' ? '✅ ' : '⚠ ') + job.message, ' ', h('button', { class: 'small', onclick: showRoadLog }, 'Show log')));
      const m0 = R.memory || {};
      if (job.state === 'done' && job.kind !== 'export' && m0.limit && m0.limit > 5 * GIB) status.append(h('div', { class: 'note' }, (job.kind === 'import' ? '💡 Import done. ' : '💡 Building is done. ') + 'For everyday use you can lower this app\'s Resource Limits in Project NOMAD back to ', h('b', {}, (m0.everyday_mb || 4096) + ' MB'), ' and ', h('b', {}, (m0.everyday_cpu || 2) + ' CPU'), '. Raise them again before the next build; this panel will tell you. ', helpLink('memory')));
    }
    if (cur && !(job && job.state === 'running') && (R.search_version || 0) < (R.search_version_now || 0)) {
      status.append(h('div', { class: 'note warn' }, h('b', {}, '🔎 Search is missing parks, forests, lakes and rivers. '), 'This road data was made before 1.0.3. To add them (with their outlines on the map), press ', h('b', {}, 'Apply changes'), ' below with the same states ticked. With Keep downloads ticked, nothing is downloaded again; routing keeps working while it builds. ', helpLink('search')));
    }
    if (cur) {
      status.append(h('div', { class: 'note' }, h('div', {}, h('b', {}, 'In use now: '), `${cur.states.length} state${cur.states.length === 1 ? '' : 's'} (${cur.states.join(', ')})`),
        h('div', { class: 'small muted' }, 'OpenStreetMap from ', osmAge(cur.osm_date, R.remind?.months), ` · built ${fmtDate(cur.built)} · routing ${fmtBytes(cur.routing_bytes)} · search ${fmtBytes(cur.search_bytes)} (${(cur.search_count || 0).toLocaleString()} entries)${cur.hills ? ' · with hills' : ''} · routing ${R.routing_ok ? '✅ running' : '⚠ not running'}`)));
      renderRemind();
      if (R.fixes_retire) status.append(h('div', { class: 'note' }, `✏ OpenStreetMap now has ${R.fixes_retire} of your place fix${R.fixes_retire === 1 ? '' : 'es'} itself. `,
        h('a', { href: '#', onclick: e => { e.preventDefault(); FX_TAB = 'approved'; showSection('fixes'); } }, 'Review and retire them')));
    } else if (!(job && job.state === 'running')) {
      status.append(h('div', { class: 'note warn' }, 'No road data yet. Choose states or countries below and press Apply changes. Downloading needs internet; after that nothing does.'));
    }
  };

  const renderPicker = () => {
    picker.innerHTML = '';
    const running = R.job && R.job.state === 'running';
    picker.append(h('div', { class: 'actions' },
      h('button', { onclick: () => { chosen = new Set([...chosen].filter(c => !(R.us_codes || []).includes(c)).concat(R.us_codes || Object.keys(stInfo))); renderPicker(); } }, '🇺🇸 Whole US'),
      h('button', { onclick: () => { chosen = new Set(R.installed_maps); renderPicker(); }, title: 'The states and countries Project NOMAD has map pictures for' }, '🖼 Match my installed maps (' + R.installed_maps.length + ')'),
      h('button', { onclick: () => { chosen = new Set(); renderPicker(); } }, 'Clear')));
    // 1.2.0: other countries — popular ones and one-tap groups
    if (R.popular) {
      const pop = h('div', { class: 'actions', style: { flexWrap: 'wrap' } }, h('span', { class: 'small muted' }, '⭐ Popular:'));
      for (const c of R.popular) pop.append(h('button', { class: 'small' + (chosen.has(c) ? ' primary' : ''), onclick: () => { chosen.has(c) ? chosen.delete(c) : chosen.add(c); CTRY_OPEN = true; renderPicker(); } }, stInfo[c].name.split(' (')[0]));
      for (const sc of R.shortcuts || []) pop.append(h('button', { class: 'small', title: sc.states.map(c => stInfo[c].name).join(', '), onclick: () => { const all = sc.states.every(c => chosen.has(c)); sc.states.forEach(c => all ? chosen.delete(c) : chosen.add(c)); CTRY_OPEN = true; renderPicker(); } }, sc.name));
      pop.append(helpLink('countries'));
      picker.append(pop);
    }
    const regionBox = reg => {
      const all = reg.states.every(c => chosen.has(c));
      const some = reg.states.some(c => chosen.has(c));
      const box = h('input', { type: 'checkbox', checked: all, onchange: e => { reg.states.forEach(c => e.target.checked ? chosen.add(c) : chosen.delete(c)); renderPicker(); } });
      box.indeterminate = some && !all;
      const regSize = reg.states.reduce((s, c) => s + mb(c), 0);
      const sts = h('div', { class: 'sts' });
      for (const c of reg.states) {
        const s = stInfo[c];
        sts.append(h('label', { class: 'st' }, h('input', { type: 'checkbox', checked: chosen.has(c), onchange: e => { e.target.checked ? chosen.add(c) : chosen.delete(c); renderPicker(); } }),
          h('span', {}, s.name), R.installed_maps.includes(c) ? h('span', { title: 'Project NOMAD has map pictures for this state' }, '🖼') : null,
          h('span', { class: 'sz' }, (R.remote_sizes[c] ? '' : '≈') + fmtBytes(mb(c)))));
      }
      return h('div', { class: 'region' }, h('label', { class: 'rh' }, box, h('span', { class: 'grow' }, reg.name), h('span', { class: 'small muted' }, fmtBytes(regSize))), sts);
    };
    for (const reg of R.regions) picker.append(regionBox(reg));
    if (R.country_regions) {
      const nC = R.country_regions.reduce((n, r) => n + r.states.filter(c => chosen.has(c)).length, 0);
      const open = CTRY_OPEN || nC > 0;
      const head = h('div', { class: 'region', style: { cursor: 'pointer' }, onclick: () => { CTRY_OPEN = !open; renderPicker(); } },
        h('div', { class: 'rh' }, h('span', { class: 'grow' }, (open ? '▾ ' : '▸ ') + '🌎 Other countries' + (nC ? ` (${nC} chosen)` : '')),
          h('span', { class: 'small muted' }, 'Canada, Mexico, Central & South America, Europe, Australia & NZ, southern Africa')));
      picker.append(head);
      if (open) {
        picker.append(h('div', { class: 'tiny muted', style: { margin: '-4px 0 6px' } }, 'Only what you tick is downloaded and built. Countries and US states are built into one network, so routes cross borders. USGS Topo maps cover the US only; contours, relief and 3D work everywhere.'));
        for (const reg of R.country_regions) picker.append(regionBox(reg));
      }
    }
    // 1.2.0: NOMAD map files whose name isn't recognized
    if (R.unmatched_maps && R.unmatched_maps.length) {
      const um = h('div', { class: 'note' }, h('b', {}, '🖼 Map files not matched'), helpLink('countries'),
        h('div', { class: 'tiny muted' }, 'Project NOMAD has these map files, but their names don\'t say which state or country they are. Choose one, so "Match my installed maps" includes them.'));
      const opts = [['', 'This map is for…']].concat(Object.values(stInfo).map(s => [s.code, s.name]).sort((a, b) => a[1].localeCompare(b[1])));
      for (const f of R.unmatched_maps) {
        const sel = h('select', { style: { width: 'auto' }, onchange: async e => { const r = await api('/api/admin/road/map_alias', { body: { file: f.file, code: e.target.value } }); Object.assign(R, r); renderPicker(); } });
        for (const [v, t] of opts) sel.append(h('option', { value: v, selected: (R.map_alias || {})[f.file] === v }, t));
        um.append(h('div', { class: 'row', style: { gap: '8px', alignItems: 'center', marginTop: '4px' } }, h('code', { class: 'small' }, f.file), sel));
      }
      picker.append(um);
    }
    const codes = [...chosen];
    const dl = codes.reduce((s, c) => s + mb(c), 0);
    const built = dl * (R.factors.routing + R.factors.search);
    const hillsMb = codes.reduce((s, c) => s + stInfo[c].hills_mb, 0) * 1048576;
    picker.append(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: hills, onchange: e => { hills = e.target.checked; renderPicker(); } }), h('span', {}, '⛰ Hills data (elevation for bike/walk climb and steepness)', helpLink('hillsdata'), h('div', { class: 'tiny muted' }, 'About ' + fmtBytes(hillsMb) + ' for the chosen states (already-downloaded tiles are reused).'))));
    picker.append(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: keep, onchange: e => { keep = e.target.checked; renderPicker(); } }), h('span', {}, 'Keep downloads', h('div', { class: 'tiny muted' }, 'Keeps the state files so later changes rebuild faster. Uses the download size again on disk.'))));
    const need = dl * (keep ? 2 : 1) + built * 2 + (hills ? hillsMb : 0);
    const tot = h('div', { class: 'totals' },
      h('span', {}, 'States and countries chosen'), h('b', {}, codes.length),
      h('span', {}, 'Download (needs internet)'), h('b', {}, fmtBytes(dl)),
      h('span', {}, 'Road data kept (routing + search, estimate)'), h('b', {}, fmtBytes(built)),
      hills ? h('span', {}, 'Hills data') : null, hills ? h('b', {}, fmtBytes(hillsMb)) : null,
      h('span', {}, 'Free space now'), h('b', {}, fmtBytes(R.free_bytes)),
      h('span', {}, 'Room needed while building'), h('b', {}, fmtBytes(need)));
    picker.append(tot);
    if (need > R.free_bytes) picker.append(h('div', { class: 'note bad' }, '⚠ There may not be enough free space for this build.'));
    // Memory and CPU. Project NOMAD gives each app limits (Edit App › Resource Limits); a build that doesn't fit is stopped part way.
    const mem = R.memory || {};
    const plan = roadPlan(dl, speed, mem);
    const memShort = !!(codes.length && !plan.fits);
    // The number to type in Nomad: enough for a normal-speed build, but leaving 2 GB for the computer itself.
    let recGb = Math.max(mem.recommend_gb || 16, Math.ceil(plan.need_normal / GIB) + 1);
    if (mem.host) recGb = Math.min(recGb, Math.floor(mem.host / GIB) - 2);
    const canRaise = recGb * GIB > (mem.limit || 0) && recGb * GIB >= plan.need;
    const upCmd = `sudo docker update --memory ${recGb}g --memory-swap ${recGb + 4}g nomad_custom_nomad_navigator`;
    const recCpu = mem.recommend_cpu || 2;
    if (codes.length) picker.append(h('label', { class: 'check' }, h('span', {}, 'Build speed ', helpLink('buildspeed'),
      h('select', { style: { marginLeft: '8px', width: 'auto' }, onchange: e => { speed = e.target.value; renderPicker(); } },
        [['auto', 'Automatic (fits the memory limit)'], ['low', '🐢 Low-memory (1 thread, slowest)'], ['fast', '⚡ Fast (all allowed CPUs)']].map(([v, t]) => h('option', { value: v, selected: speed === v }, t))),
      h('div', { class: 'tiny muted' }, `${plan.threads} build thread${plan.threads === 1 ? '' : 's'} · about ${fmtBytes(plan.need)} of memory needed (an estimate)`))));
    if (memShort) {
      const tooBigForComputer = !canRaise || (mem.host && plan.need > mem.host * 0.8);
      picker.append(h('div', { class: 'note bad' },
        h('b', {}, '⚠ Not enough memory for this build. '), 'This app may use at most ' + fmtBytes(mem.limit) + ', and these states need about ' + fmtBytes(plan.need) + (speed === 'fast' ? '' : ' even with a low-memory build') + '.' + (canRaise ? ' Project NOMAD sets this limit:' : ''),
        !canRaise ? null : h('ol', { class: 'small', style: { margin: '6px 0 6px 18px', padding: 0 } },
          h('li', {}, 'Open Project NOMAD (', h('b', {}, 'http://nomad1:8080'), '), and Edit ', h('b', {}, 'Nomad Navigator'), '.'),
          h('li', {}, 'Under ', h('b', {}, 'Resource Limits'), ', set memory to ', copyChip(String(recGb * 1024)), ' (MB) and CPU to ', copyChip(String(recCpu)), '.'),
          h('li', {}, 'Press ', h('b', {}, 'Save & Restart'), '. That restarts this app for a moment (it would stop a build that is running).'),
          h('li', {}, 'Come back here and press ', h('b', {}, 'Check again'), '.')),
        !canRaise ? null : h('details', { class: 'small' }, h('summary', {}, 'Or, without restarting (SSH tab on nomad1)'),
          h('pre', { style: { background: 'var(--bg)', padding: '8px', borderRadius: '6px', whiteSpace: 'pre-wrap', margin: '6px 0' } }, upCmd),
          h('button', { class: 'small', onclick: () => copyText(upCmd) }, '📋 Copy'),
          h('div', { class: 'tiny muted' }, 'This one goes back to the Resource Limits numbers when Nomad restarts the app.')),
        h('div', { class: 'row wrap', style: { marginTop: '6px' } }, h('button', { class: 'small', onclick: () => showSection('road') }, 'Check again'), helpLink('memory')),
        tooBigForComputer ? h('div', { class: 'small', style: { marginTop: '6px' } }, '💡 This computer has ' + fmtBytes(mem.host) + ' of memory, which may not be enough for these states. Choose fewer states, or import road data built on a bigger computer (below). ', helpLink('smallcomputers')) : null));
    } else if (codes.length) {
      if (plan.low_memory) picker.append(h('div', { class: 'note warn' }, `🐢 Low-memory build: ${plan.threads} build thread${plan.threads === 1 ? '' : 's'} of ${plan.cpus}. Slower, but it fits in this app's ${fmtBytes(mem.limit)}. For a faster build, set Resource Limits memory to ${recGb * 1024} MB in Nomad. `, helpLink('buildspeed')));
      else picker.append(h('div', { class: 'small muted', style: { margin: '6px 0' } }, '🧠 Memory: ' + (mem.limit ? 'this app may use up to ' + fmtBytes(mem.limit) + ' — enough for these states.' : 'no limit on this app — fine.'), ' ', helpLink('memory')));
      if (mem.cpus <= 2 && (mem.host_cpus || 0) > 2) picker.append(h('div', { class: 'note warn' }, `⚙ This app may use only ${mem.cpus} CPU${mem.cpus === 1 ? '' : 's'} of the computer's ${mem.host_cpus}, so building will be slow. In Nomad, set Resource Limits CPU to ${recCpu} for builds (2 is fine for everyday use). `, helpLink('memory')));
    }
    const missing = codes.filter(c => !R.installed_maps.includes(c));
    if (missing.length) picker.append(h('div', { class: 'note' }, '🖼 No map pictures for: ' + missing.map(c => stInfo[c].name).join(', ') + '. Routing and search still work there; the map shows only a rough world view. ', helpLink('mapsmissing')));
    picker.append(h('div', { class: 'actions' },
      h('button', { class: 'primary', disabled: running || !codes.length, onclick: () => applyRoad(codes, hills, keep, false, dl, memShort, speed) }, 'Apply changes'),
      R.current ? h('button', { disabled: running, onclick: () => { const d2 = R.current.states.reduce((s, c) => s + mb(c), 0); applyRoad(R.current.states, !!R.current.hills, keep, true, d2, !roadPlan(d2, speed, mem).fits, speed); } }, '🔄 Update road data (fresh download)') : null,
      h('button', { onclick: showRoadLog }, 'Show log')));
    picker.append(h('h3', {}, 'Disk'));
    picker.append(h('div', { class: 'small' }, `Kept downloads: ${fmtBytes(R.downloads_bytes)} · Hills files: ${fmtBytes(R.elevation_bytes)} `,
      R.downloads_bytes ? h('button', { class: 'small', onclick: async () => { await api('/api/admin/road/remove', { body: { what: 'downloads' } }); showSection('road'); } }, 'Remove downloads') : null, ' ',
      R.elevation_bytes ? h('button', { class: 'small', onclick: async () => { try { await api('/api/admin/road/remove', { body: { what: 'hills' } }); showSection('road'); } catch (e) { toast(e.message, 'bad', 8000); } } }, 'Remove hills files') : null));
    if (R.history.length) {
      picker.append(h('h3', {}, 'Past builds, exports and imports'));
      const t = h('table', { class: 't' });
      const kindIcon = { build: '🛠', export: '📦', import: '📥' };
      R.history.forEach(x => t.append(h('tr', {}, h('td', { class: 'small' }, fmtDate(x.t)), h('td', {}, (kindIcon[x.kind] || '🛠') + (x.ok ? '✅' : '⚠')), h('td', { class: 'small' }, x.message),
        h('td', { class: 'small muted', style: { whiteSpace: 'nowrap' } }, fmtTime(x.seconds), x.peak_mem ? h('div', { title: 'Highest memory use while it ran' }, '🧠 ' + fmtBytes(x.peak_mem) + (x.threads ? ' · ' + x.threads + ' thread' + (x.threads === 1 ? '' : 's') : '')) : null))));
      picker.append(t);
    }
  };

  const applyRoad = async (codes, hl, kp, fresh, dl, memShort, sp) => {
    let force = false;
    if (memShort) {
      if (!await confirmBox('Not enough memory', 'This app\'s memory limit is lower than this build needs, so Docker will probably stop it part way. Raise it first in Project NOMAD (Edit App › Resource Limits; the numbers are in the red box), then press <b>Check again</b>.<br><br>Start anyway?', 'Start anyway', true)) return;
      force = true;
    }
    const text = `<p>${fresh ? 'Download fresh road data and rebuild' : 'Build road data'} for <b>${codes.length} state${codes.length === 1 ? '' : 's'}</b>${hl ? ' with hills' : ''}.</p>
<p>Download: about <b>${fmtBytes(dl)}</b> from download.geofabrik.de (needs internet). A whole-US build takes a few hours; small builds take minutes. Directions keep using the current road data until the new data is ready. You can close this page.</p>`;
    if (!await confirmBox('Apply road data changes', text, 'Start')) return;
    try { await api('/api/admin/road/apply', { body: { states: codes, hills: hl, keep_downloads: kp, fresh, force, speed: sp || 'auto' } }); toast('Started.', 'ok'); refresh(); } catch (e) { toast(e.message, 'bad'); }
  };
  const refresh = async () => {
    try { R = await api('/api/admin/road'); } catch { return; }
    if (!SET || !$('.sbody h2')?.textContent.includes('Road data')) { clearInterval(roadTimer); return; }
    renderStatus();
    const running = R.job && R.job.state === 'running';
    if (!running && refresh.wasRunning) { renderPicker(); renderCopy(); bootRefresh(); }
    refresh.wasRunning = running;
    $$('.actions button.primary', picker).forEach(x => x.disabled = running || !chosen.size);
  };
  // ---- copy road data to another computer (1.0.2) ----
  const renderCopy = () => {
    copyBox.innerHTML = '';
    const running = R.job && R.job.state === 'running';
    copyBox.append(h('h3', {}, '📦 Copy road data to another computer', helpLink('copyroad')));
    copyBox.append(h('div', { class: 'small muted' }, 'Build once on a computer with enough memory, then copy the result to another Nomad Navigator. Importing needs no build and little memory.'));
    // export
    let exHills = false;
    const exSize = () => (R.current ? (R.current.routing_bytes || 0) + (R.current.search_bytes || 0) : 0) + (exHills ? R.elevation_bytes : 0);
    const sizeEl = h('span', {}, fmtBytes(exSize()));
    copyBox.append(h('div', { class: 'row wrap', style: { margin: '8px 0', gap: '8px', alignItems: 'center' } },
      h('button', { disabled: running || !R.current, onclick: async () => {
        if (!await confirmBox('Export road data', `<p>Makes one file with the road data in use now${exHills ? ' and the hills data' : ''}: about <b>${fmtBytes(exSize())}</b>.</p><p>It's saved on this computer in <code>/opt/project-nomad/storage/nomad-navigator/roaddata/exports/</code>. When it's ready, copy it with scp or a USB drive, or use ⬇ Download. Directions keep working while it runs.</p>`, 'Export')) return;
        try { await api('/api/admin/road/export', { body: { hills: exHills } }); toast('Export started.', 'ok'); refresh(); } catch (e) { toast(e.message, 'bad', 8000); }
      } }, '📦 Export road data'),
      R.elevation_bytes ? h('label', { class: 'small' }, h('input', { type: 'checkbox', onchange: e => { exHills = e.target.checked; sizeEl.textContent = fmtBytes(exSize()); } }), ' ⛰ Include hills data (+' + fmtBytes(R.elevation_bytes) + ')') : null,
      h('span', { class: 'small muted' }, 'About ', sizeEl)));
    if (R.exports.length) {
      const t = h('table', { class: 't' });
      R.exports.filter(x => !x.partial).forEach(x => t.append(h('tr', {}, h('td', { class: 'small', style: { wordBreak: 'break-all' } }, x.name), h('td', { class: 'small muted' }, fmtBytes(x.size)), h('td', { class: 'small muted' }, fmtDate(x.mtime)),
        h('td', {}, h('a', { class: 'btn small', href: '/api/admin/road/export-file?name=' + encodeURIComponent(x.name), download: x.name }, '⬇ Download'), ' ',
          h('button', { class: 'small danger', onclick: () => delRoadFile('exports', x.name) }, 'Delete')))));
      copyBox.append(h('div', { class: 'small' }, 'Export files on this computer:'), t);
    }
    // import
    copyBox.append(h('h3', {}, '📥 Import road data'));
    copyBox.append(h('div', { class: 'small' }, 'Copy a road data file (', h('code', {}, '.tar'), ') into ', h('code', { style: { wordBreak: 'break-all' } }, '/opt/project-nomad/storage/nomad-navigator/roaddata/imports/'), ' (scp or USB drive) and press Check again, or upload it here.'));
    const fileIn = h('input', { type: 'file', accept: '.tar', style: { display: 'none' }, onchange: e => { if (e.target.files[0]) uploadRoadFile(e.target.files[0]); e.target.value = ''; } });
    copyBox.append(h('div', { class: 'row wrap', style: { margin: '8px 0', gap: '8px' } }, fileIn,
      h('button', { disabled: !!UPLOAD.file, onclick: () => fileIn.click() }, '📥 Upload a file…'),
      h('button', { onclick: () => showSection('road') }, 'Check again')));
    copyBox.append(uploadBox);
    if (R.imports.length) {
      const t = h('table', { class: 't' });
      R.imports.forEach(x => t.append(h('tr', {}, h('td', { class: 'small', style: { wordBreak: 'break-all' } }, x.name, x.partial ? h('div', { class: 'tiny muted' }, 'Upload not finished. Choose the same file with “Upload a file…” to continue where it stopped.') : null), h('td', { class: 'small muted' }, fmtBytes(x.size)), h('td', { class: 'small muted' }, fmtDate(x.mtime)),
        h('td', {}, x.partial ? null : h('button', { class: 'small primary', disabled: running, onclick: () => importRoadFile(x) }, 'Import'), ' ',
          h('button', { class: 'small danger', onclick: () => delRoadFile('imports', x.name) }, 'Delete')))));
      copyBox.append(t);
    } else copyBox.append(h('div', { class: 'small muted' }, 'No files in the imports folder.'));
  };
  const delRoadFile = async (where, name) => {
    if (!await confirmBox('Delete file', `Delete <b>${esc(name)}</b>? The road data in use isn't affected.`, 'Delete', true)) return;
    try { await api('/api/admin/road/file-delete', { body: { where, name } }); showSection('road'); } catch (e) { toast(e.message, 'bad'); }
  };
  const importRoadFile = async (x) => {
    const del = h('input', { type: 'checkbox', checked: true });
    const body = h('div', {}, h('p', {}, 'Import ', h('b', {}, x.name), ' (' + fmtBytes(x.size) + ')?'),
      h('p', { class: 'small' }, 'It is checked first (every file, the routing engine version, a test search and a test route). Only then does it replace the road data in use. If anything is wrong, the road data you have now stays. Needs about ' + fmtBytes(x.size) + ' of free space.'),
      h('label', { class: 'check small' }, del, h('span', {}, 'Delete the import file afterwards (saves ' + fmtBytes(x.size) + ')')));
    const okd = await new Promise(res => { let done = false; modal({ title: 'Import road data', body, help: 'copyroad', buttons: [{ label: 'Cancel' }, { label: 'Import', cls: 'primary', onClick: () => { done = true; res(true); } }], onClose: () => { if (!done) res(false); } }); });
    if (!okd) return;
    try { await api('/api/admin/road/import', { body: { name: x.name, delete_after: del.checked } }); toast('Import started.', 'ok'); refresh(); } catch (e) { toast(e.message, 'bad', 8000); }
  };

  renderStatus(); renderPicker(); renderCopy();
  refresh.wasRunning = R.job && R.job.state === 'running';
  roadTimer = setInterval(refresh, 2500);
}
const GIB = 1073741824;
// Same estimate as the server's build_plan (roaddata.py): memory grows with the download and the build threads.
function roadNeed(dl, t) { return Math.max(3 * GIB, 1.5 * GIB + dl * (0.45 + 0.13 * Math.max(1, t))); }
function roadPlan(dl, speed, mem) {
  const cpus = mem.cpus || 2, lim = mem.limit;
  let t = speed === 'low' ? 1 : cpus;
  if (speed !== 'low' && speed !== 'fast') while (lim && t > 1 && roadNeed(dl, t) > lim) t--;
  const need = roadNeed(dl, t);
  return { threads: t, cpus, need, need_normal: roadNeed(dl, cpus), fits: !lim || need <= lim, low_memory: t < Math.min(cpus, 2) || ((speed || 'auto') === 'auto' && t < cpus) };
}
function copyText(t) { navigator.clipboard?.writeText(t).then(() => toast('Copied.')).catch(() => promptBox('Copy', 'Copy this:', t)); }
function copyChip(t) { return h('button', { class: 'small', title: 'Copy', onclick: () => copyText(t) }, h('b', {}, t), ' 📋'); }

// Resumable upload of a road data file: 8 MB pieces; after a dropped connection it asks the server how much arrived.
const UPLOAD = { file: null, stop: false };
const uploadBox = h('div');
async function uploadRoadFile(file, kind = 'road') {
  let name = file.name.replace(/[^A-Za-z0-9._ -]/g, '-').replace(/^[^A-Za-z0-9]+/, '');
  if (!/\.tar$/i.test(name)) { toast('Choose a road data file ending in .tar (made with 📦 Export road data).', 'bad', 8000); return; }
  name = name.replace(/\.tar$/i, '.tar');
  UPLOAD.file = file; UPLOAD.stop = false;
  const bar = h('div', { style: { width: '0%' } }), txt = h('div', { class: 'small' }, 'Starting…');
  const stopBtn = h('button', { class: 'small danger', onclick: () => { UPLOAD.stop = true; } }, 'Stop upload');
  uploadBox.innerHTML = '';
  uploadBox.append(h('div', { class: 'note' }, h('b', {}, '📥 Uploading ' + name), h('div', { class: 'bar' }, bar), txt,
    h('div', { class: 'tiny muted' }, 'Keep this page open. If the connection drops, it continues by itself; if you close the page, choose the same file again later to continue.'),
    h('div', { class: 'actions' }, stopBtn)));
  const CH = 8 * 1024 * 1024, total = file.size, t0 = Date.now();
  let off = 0, fails = 0, startOff = null;
  const q = 'name=' + encodeURIComponent(name) + (kind === 'topo' ? '&kind=topo' : '');
  const status = async () => { const r = await fetch('/api/admin/road/upload?' + q, { credentials: 'same-origin' }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Upload error'); return j; };
  try {
    const st = await status();
    if (st.complete) { txt.textContent = 'This file is already in the imports folder.'; }
    else {
      off = st.size;
      if (off > total) throw new Error('A different, longer file with this name is half uploaded. Delete it in the list first.');
      startOff = off;
      while (off < total) {
        if (UPLOAD.stop) throw new Error('Upload stopped. Choose the same file again to continue.');
        try {
          const r = await fetch(`/api/admin/road/upload?${q}&offset=${off}&total=${total}`, { method: 'POST', credentials: 'same-origin', body: file.slice(off, Math.min(total, off + CH)), headers: { 'Content-Type': 'application/octet-stream' } });
          const j = await r.json().catch(() => ({}));
          if (r.status === 409 && typeof j.size === 'number') { off = j.size; continue; }
          if (!r.ok) throw Object.assign(new Error(j.error || 'Upload error ' + r.status), { fatal: r.status !== 502 && r.status !== 503 && r.status !== 504 });
          off = j.size; fails = 0;
        } catch (e) {
          if (e.fatal) throw e;
          if (++fails > 30) throw new Error('The connection keeps dropping. Choose the same file again later to continue.');
          txt.textContent = '⚠ Connection dropped; trying again in 5 seconds…';
          await new Promise(r => setTimeout(r, 5000));
          try { off = (await status()).size; } catch { }
          continue;
        }
        const fr = off / total, el = (Date.now() - t0) / 1000, sp = (off - startOff) / Math.max(el, 1);
        bar.style.width = (fr * 100).toFixed(1) + '%';
        txt.textContent = `${fmtBytes(off)} of ${fmtBytes(total)} (${Math.round(fr * 100)}%)` + (sp > 0 && el > 5 ? ` · about ${fmtTime((total - off) / sp)} left` : '');
      }
      txt.textContent = '✅ Uploaded. Press Import next to it below.';
      toast('Upload finished.', 'ok');
    }
  } catch (e) { txt.textContent = '⚠ ' + e.message; }
  UPLOAD.file = null;
  stopBtn.remove();
  const sec = kind === 'topo' ? 'topo' : 'road';
  if ($('.sbody h2')?.textContent.includes(kind === 'topo' ? 'Topo maps' : 'Road data')) { const keep = uploadBox.firstChild; showSection(sec); setTimeout(() => { if (keep && !uploadBox.firstChild) uploadBox.append(keep); }, 50); }
}

async function showRoadLog() {
  const txt = await api('/api/admin/road/log');
  modal({ title: 'Road data build log', body: h('pre', { style: { fontSize: '12px', whiteSpace: 'pre-wrap', maxHeight: '60vh', overflow: 'auto' } }, txt || '(empty)'), wide: true });
}

/* ---------- admin: radio ---------- */
async function secRadio(b) {
  b.append(h('h2', {}, '📡 Radio positions', helpLink('radio')));
  const r = await api('/api/admin/radio'); const s = r.settings;
  const save = async part => { try { await api('/api/admin/radio', { body: part }); Object.assign(s, part); toast('Saved.', 'ok'); bootRefresh(); } catch (e) { toast(e.message, 'bad'); } };
  b.append(h('div', { class: 'note small' }, 'Shows where your Meshtastic radios last reported. Works with any Meshtastic radio that sends its position on a channel your base radio shares (GPS radios, radios using a phone\'s location, and fixed positions). Positions come through ', h('b', {}, 'Nomad Messages 1.1.2 or newer'), ', which holds the one connection to the base radio. MeshCore radios aren\'t supported.'));
  b.append(check('Show radio positions on the map', s.enabled, x => save({ enabled: x })));
  const url = h('input', { type: 'text', value: s.messages_url, placeholder: 'auto' });
  b.append(field('Nomad Messages address', h('div', { class: 'row' }, url, h('button', { onclick: () => save({ messages_url: url.value.trim() || 'auto' }) }, 'Save'))));
  b.append(h('div', { class: 'tiny muted', style: { marginTop: '-8px', marginBottom: '10px' } }, '“auto” means ' + r.url + ' (Nomad Messages on this same nomad1).'));
  const key = h('input', { type: 'text', value: s.key, placeholder: 'Paste the same key in Nomad Messages' });
  b.append(field('Shared key', h('div', { class: 'row' }, key,
    h('button', { onclick: () => { const a = new Uint8Array(16); crypto.getRandomValues(a); key.value = [...a].map(x => x.toString(16).padStart(2, '0')).join(''); } }, 'Make one'),
    h('button', { onclick: () => { navigator.clipboard?.writeText(key.value).then(() => toast('Copied.')); } }, '📋'),
    h('button', { onclick: () => save({ key: key.value.trim() }) }, 'Save'))));
  const vis = h('select', { style: { width: 'auto' }, onchange: e => { save({ visible_to: e.target.value }); chosenBox.classList.toggle('hidden', e.target.value !== 'chosen'); } },
    ...[['all', 'Everyone'], ['admins', 'Admins only'], ['chosen', 'Chosen people (and Admins)']].map(([v, l]) => h('option', { value: v, selected: s.visible_to === v }, l)));
  const chosenBox = h('div', { class: s.visible_to === 'chosen' ? '' : 'hidden' });
  const chosen = new Set(s.chosen || []);
  for (const p of S.people.filter(p => !p.admin)) chosenBox.append(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: chosen.has(p.id), onchange: e => { e.target.checked ? chosen.add(p.id) : chosen.delete(p.id); save({ chosen: [...chosen] }); } }), personDot(p, 20), h('span', {}, p.name)));
  b.append(field('Who can see radio positions', vis), chosenBox);
  const age = h('input', { type: 'number', min: 1, max: 720, value: s.max_age_hours, style: { width: '100px' }, onchange: e => save({ max_age_hours: +e.target.value }) });
  const trail = h('input', { type: 'number', min: 0, max: 72, value: s.trail_hours, style: { width: '100px' }, onchange: e => save({ trail_hours: +e.target.value }) });
  b.append(h('div', { class: 'row wrap' }, field('Hide positions older than (hours)', age), field('Trail length (hours, 0 = none)', trail)));
  const st = h('div', { class: 'note small' }, statusLine(r.status));
  b.append(h('h3', {}, 'Connection'), st, h('button', { onclick: async () => { st.textContent = 'Testing…'; const t = await api('/api/admin/radio/test', { body: {} }); st.textContent = statusLine(t.status); } }, 'Test connection now'));
  function statusLine(x) { return (x.state === 'ok' ? '✅ ' : x.state === 'off' ? '⏸ ' : '⚠ ') + x.message + (x.checked ? ' (' + ago(x.checked) + ')' : ''); }
}

/* ---------- admin: backups ---------- */
async function secBackups(b) {
  b.append(h('h2', {}, '💾 Backups', helpLink('backups')));
  const r = await api('/api/admin/backups');
  const keep = h('input', { type: 'number', min: 1, max: 60, value: r.keep, style: { width: '90px' } });
  const hour = h('select', { style: { width: 'auto' } }, ...Array.from({ length: 24 }, (_, i) => h('option', { value: i, selected: i === r.hour }, (i % 12 || 12) + (i < 12 ? ' AM' : ' PM'))));
  b.append(h('div', { class: 'row wrap' }, field('Keep this many backups', keep), field('Nightly backup time', hour),
    h('button', { onclick: async () => { await api('/api/admin/settings', { body: { backups_keep: +keep.value, backup_hour: +hour.value, tz_offset_min: -new Date().getTimezoneOffset() } }); toast('Saved.', 'ok'); showSection('backups'); } }, 'Save')));
  b.append(h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: async () => { await api('/api/admin/backups/make', { body: {} }); toast('Backup made.', 'ok'); showSection('backups'); } }, 'Make a backup now'),
    h('button', { onclick: () => openSettings('io') }, 'Full Backup / Restore with a file')));
  const t = h('table', { class: 't' }, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'Kind'), h('th', {}, 'Size'), h('th', {}, '')));
  for (const x of r.backups) {
    const kind = (x.name.match(/-(nightly|manual|before-restore|auto)\.zip$/) || [, ''])[1].replace('-', ' ');
    t.append(h('tr', {}, h('td', {}, fmtDate(x.time)), h('td', {}, kind), h('td', {}, fmtBytes(x.size)), h('td', {},
      h('a', { href: '/api/admin/backups/get?name=' + encodeURIComponent(x.name), class: 'small' }, 'Download'), ' ',
      h('button', { class: 'small', onclick: async () => { if (await confirmBox('Restore backup', 'Replace everything with the backup from ' + esc(fmtDate(x.time)) + '? A backup of the current state is made first.', 'Restore', true)) { await api('/api/admin/backups/restore', { body: { name: x.name } }); toast('Restored.', 'ok'); setTimeout(() => location.reload(), 700); } } }, 'Restore'), ' ',
      h('button', { class: 'small danger', onclick: async () => { if (await confirmBox('Delete backup', 'Delete this backup?', 'Delete', true)) { await api('/api/admin/backups/delete', { body: { name: x.name } }); showSection('backups'); } } }, 'Delete'))));
  }
  if (!r.backups.length) t.append(h('tr', {}, h('td', { colspan: 4, class: 'muted' }, 'No backups yet.')));
  b.append(t);
}

/* ---------- admin: https ---------- */
async function secHttps(b) {
  b.append(h('h2', {}, '🔐 HTTPS', helpLink('https')));
  const r = await api('/api/admin/https');
  b.append(h('div', { class: 'note small' }, r.active ? '✅ https is on: ' : '⚠ https isn\'t working: ', 'https://nomad1:8590 uses nomad1\'s own certificate. Each device trusts it once (see Help). It renews itself; devices never need to trust it again.'));
  const i = r.info;
  b.append(h('table', { class: 't' },
    h('tr', {}, h('td', { class: 'muted' }, 'Names covered'), h('td', {}, (i.names || []).join(', '))),
    h('tr', {}, h('td', { class: 'muted' }, 'Certificate renews before'), h('td', {}, fmtDate(i.expires))),
    h('tr', {}, h('td', { class: 'muted' }, 'nomad1 CA valid until'), h('td', {}, fmtDate(i.ca_expires))),
    h('tr', {}, h('td', { class: 'muted' }, 'CA fingerprint (SHA-256)'), h('td', { class: 'tiny', style: { wordBreak: 'break-all' } }, i.fingerprint))));
  b.append(h('div', { class: 'actions' }, h('a', { href: '/ca.crt' }, h('button', {}, '⬇ nomad1-ca.crt')), h('a', { href: '/ca.cer' }, h('button', {}, '⬇ nomad1-ca.cer (Windows)'))));
  const names = h('textarea', { placeholder: 'One per line, e.g. 192.168.1.50' }, (r.extra || []).join('\n'));
  b.append(h('h3', {}, 'Extra names or IP addresses'), h('div', { class: 'small muted' }, 'nomad1, nomad1.local and localhost are always covered. Add nomad1\'s IP address here if devices open it by number.'), names,
    h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: async () => { const x = await api('/api/admin/https', { body: { names: names.value.split(/\s+/).filter(Boolean) } }); toast('Certificate updated for: ' + x.info.names.join(', '), 'ok', 7000); showSection('https'); } }, 'Save and update the certificate'),
      h('button', { class: 'danger', onclick: async () => { if (await confirmBox('Make a new CA', 'Every device will have to trust the new certificate again. Only do this if the old CA key may have been copied.', 'Make new CA', true)) { await api('/api/admin/https', { body: { names: names.value.split(/\s+/).filter(Boolean), new_ca: true } }); toast('New CA made. Trust it again on each device.', 'ok', 7000); showSection('https'); } } }, 'Make a new CA…')));
}

/* ---------- admin: log ---------- */
async function secLog(b) {
  b.append(h('h2', {}, '🗂 Activity log'));
  const r = await api('/api/admin/settings');
  const t = h('table', { class: 't' });
  for (const x of r.log) t.append(h('tr', {}, h('td', { class: 'small muted', style: { whiteSpace: 'nowrap' } }, fmtDate(x.t)), h('td', {}, x.who), h('td', {}, x.text)));
  if (!r.log.length) t.append(h('tr', {}, h('td', { class: 'muted' }, 'Nothing yet.')));
  b.append(t);
}
