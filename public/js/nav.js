/* 1.2.0: the few phrases the app adds around the routing engine's own (translated) directions */
function plural3(n, one, few, many) { const a = Math.abs(n) % 100, b = a % 10; return n === 1 ? one : (b >= 2 && b <= 4 && (a < 10 || a >= 20)) ? few : many; }
function navNum(x, lang) { return Number.isInteger(x) ? String(x) : x.toLocaleString(lang); }
function mkUnits(lang, w) {
  // w: [mile, miles, feet, km1, kms, meters]; returns (meters, imperial) -> spoken distance
  return (m, mi) => {
    if (mi) { const v = m / 1609.344; if (v >= 0.4) { const x = Math.round(v * 2) / 2 || 0.5; return navNum(x, lang) + ' ' + (x === 1 ? w[0] : w[1]); } return Math.round(m * 3.28084 / 100) * 100 + ' ' + w[2]; }
    if (m >= 1000) { const x = Math.round(m / 500) / 2; return navNum(x, lang) + ' ' + (typeof w[3] === 'function' ? w[3](x) : (x === 1 ? w[3] : w[4])); }
    const x = Math.round(m / 50) * 50; return x + ' ' + (typeof w[5] === 'function' ? w[5](x) : w[5]);
  };
}
const NAV_TXT = {
  en: { arrived: 'You have arrived at your destination.', reroute: 'Rerouting.', then: 'Then', inx: (d, t) => 'In ' + d + ', ' + t },
  es: { arrived: 'Ha llegado a su destino.', reroute: 'Recalculando la ruta.', then: 'Luego', inx: (d, t) => 'En ' + d + ', ' + t, u: mkUnits('es', ['milla', 'millas', 'pies', 'kilómetro', 'kilómetros', 'metros']) },
  fr: { arrived: 'Vous êtes arrivé à destination.', reroute: 'Recalcul de l\'itinéraire.', then: 'Puis', inx: (d, t) => 'Dans ' + d + ', ' + t, u: mkUnits('fr', ['mile', 'miles', 'pieds', 'kilomètre', 'kilomètres', 'mètres']) },
  de: { arrived: 'Sie haben Ihr Ziel erreicht.', reroute: 'Route wird neu berechnet.', then: 'Dann', keepCase: true, inx: (d, t) => 'In ' + d + ' ' + t.charAt(0).toLowerCase() + t.slice(1), u: mkUnits('de', ['Meile', 'Meilen', 'Fuß', 'Kilometer', 'Kilometern', 'Metern']) },
  it: { arrived: 'Sei arrivato a destinazione.', reroute: 'Ricalcolo del percorso.', then: 'Poi', inx: (d, t) => 'Tra ' + d + ', ' + t, u: mkUnits('it', ['miglio', 'miglia', 'piedi', 'chilometro', 'chilometri', 'metri']) },
  pt: { arrived: 'Chegou ao seu destino.', reroute: 'A recalcular a rota.', then: 'Depois', inx: (d, t) => 'Daqui a ' + d + ', ' + t, u: mkUnits('pt', ['milha', 'milhas', 'pés', 'quilómetro', 'quilómetros', 'metros']) },
  'pt-br': { arrived: 'Você chegou ao seu destino.', reroute: 'Recalculando a rota.', then: 'Depois', inx: (d, t) => 'Em ' + d + ', ' + t, u: mkUnits('pt-BR', ['milha', 'milhas', 'pés', 'quilômetro', 'quilômetros', 'metros']) },
  nl: { arrived: 'U bent op uw bestemming aangekomen.', reroute: 'Route wordt opnieuw berekend.', then: 'Daarna', inx: (d, t) => 'Over ' + d + ', ' + t, u: mkUnits('nl', ['mijl', 'mijl', 'voet', 'kilometer', 'kilometer', 'meter']) },
  sv: { arrived: 'Du har nått ditt mål.', reroute: 'Beräknar ny rutt.', then: 'Sedan', inx: (d, t) => 'Om ' + d + ', ' + t, u: mkUnits('sv', ['mile', 'miles', 'fot', 'kilometer', 'kilometer', 'meter']) },
  nb: { arrived: 'Du har kommet frem til målet.', reroute: 'Beregner ny rute.', then: 'Deretter', inx: (d, t) => 'Om ' + d + ', ' + t, u: mkUnits('nb', ['mile', 'miles', 'fot', 'kilometer', 'kilometer', 'meter']) },
  da: { arrived: 'Du er ankommet til din destination.', reroute: 'Beregner ny rute.', then: 'Derefter', inx: (d, t) => 'Om ' + d + ', ' + t, u: mkUnits('da', ['mile', 'miles', 'fod', 'kilometer', 'kilometer', 'meter']) },
  fi: { arrived: 'Olet saapunut määränpäähän.', reroute: 'Lasketaan reittiä uudelleen.', then: 'Sitten', inx: (d, t) => d + ' päästä ' + t, u: mkUnits('fi', ['mailin', 'mailin', 'jalan', 'kilometrin', 'kilometrin', 'metrin']) },
  pl: { arrived: 'Dotarłeś do celu.', reroute: 'Wyznaczanie nowej trasy.', then: 'Potem', inx: (d, t) => 'Za ' + d + ' ' + t, u: mkUnits('pl', ['milę', 'mil', 'stóp', x => Number.isInteger(x) ? plural3(x, 'kilometr', 'kilometry', 'kilometrów') : 'kilometra', 'kilometrów', x => plural3(x, 'metr', 'metry', 'metrów')]) },
  cs: { arrived: 'Dorazili jste do cíle.', reroute: 'Přepočítávám trasu.', then: 'Potom', inx: (d, t) => 'Za ' + d + ' ' + t, u: mkUnits('cs', ['míli', 'mil', 'stop', x => Number.isInteger(x) ? plural3(x, 'kilometr', 'kilometry', 'kilometrů') : 'kilometru', 'kilometrů', x => plural3(x, 'metr', 'metry', 'metrů')]) },
  el: { arrived: 'Φτάσατε στον προορισμό σας.', reroute: 'Επανυπολογισμός διαδρομής.', then: 'Μετά', inx: (d, t) => 'Σε ' + d + ', ' + t, u: mkUnits('el', ['μίλι', 'μίλια', 'πόδια', 'χιλιόμετρο', 'χιλιόμετρα', 'μέτρα']) },
};
function navT() {
  const l = (prefs().dir_lang || 'en-US').toLowerCase();
  return NAV_TXT[l] || NAV_TXT[l.slice(0, 2)] || NAV_TXT.en;
}

'use strict';
/* Location sources (browser GPS, USB GPS via Web Serial, Android app bridge) and live navigation */
const Loc = {
  last: null, follow: false, watchId: null, running: false, usbPort: null, usbReader: null, waiters: [],

  source() { return prefs().location_source || 'browser'; },

  start() {
    if (this.running) return;
    const src = this.source();
    if (window.NNavigatorNative && window.NNavigatorNative.startLocation) { this.running = true; window.NNavigatorNative.startLocation(); return; }
    if (src === 'off') return;
    if (src === 'usb') { this.running = true; this.reopenUsb(); return; }
    if (!('geolocation' in navigator)) { toast('This browser has no location service.', 'bad'); return; }
    if (!window.isSecureContext) { this.needHttps(); return; }
    this.running = true;
    this.watchId = navigator.geolocation.watchPosition(p => this.onFix({
      lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, speed: p.coords.speed,
      heading: (p.coords.heading != null && !isNaN(p.coords.heading) && p.coords.speed > 0.8) ? p.coords.heading : null, t: Date.now(),
    }), e => this.onError(e), { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  },

  stop() {
    if (this.watchId != null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null; this.running = false;
    if (window.NNavigatorNative?.stopLocation) window.NNavigatorNative.stopLocation();
  },

  restart() { this.stop(); this.start(); },

  onError(e) {
    if (e.code === 1) { toast('Location is blocked for this page. Allow it in the browser\'s site settings.', 'bad', 7000); this.stop(); }
    else if (e.code === 3) { /* timeout: keep waiting */ if (Nav.active) Nav.msg('Waiting for GPS…'); }
    else toast('Location: ' + e.message, 'bad');
  },

  needHttps() {
    const url = 'https://' + location.hostname + ':' + (location.port || 8590) + '/';
    modal({
      title: '📍 Location needs https', help: 'https',
      body: `<p>Browsers only share your location with pages opened with <b>https://</b>.</p>
<p>Open <a href="${url}">${esc(url)}</a> instead. The first time, trust nomad1's certificate on this device (see Help › Trusting the certificate).</p>
<p class="small muted">You can still plan routes here; only “My location” and live navigation need it.</p>`,
      buttons: [{ label: 'Close' }, { label: 'Open the https page', cls: 'primary', onClick: () => { location.href = url + location.hash; } }],
    });
  },

  onFix(f) {
    if (!isFinite(f.lat) || !isFinite(f.lon)) return;
    if (f.heading == null && this.last && haversine([this.last.lon, this.last.lat], [f.lon, f.lat]) > 4) {
      f.heading = bearing([this.last.lon, this.last.lat], [f.lon, f.lat]);
    }
    if (f.speed == null && this.last) {
      const dt = (f.t - this.last.t) / 1000;
      if (dt > 0.3 && dt < 10) f.speed = haversine([this.last.lon, this.last.lat], [f.lon, f.lat]) / dt;
    }
    this.last = f;
    drawMe(f);
    this.waiters.splice(0).forEach(w => w(f));
    if (Nav.active) Nav.onFix(f);
    else if (this.follow) map.easeTo({ center: [f.lon, f.lat], duration: 600 });
  },

  once(timeout = 15000) {
    if (this.source() === 'off' && !window.NNavigatorNative) { toast('Location is turned off in ⚙ › Location.', 'bad'); return Promise.resolve(null); }
    if (this.source() === 'browser' && !window.isSecureContext && !window.NNavigatorNative) { this.needHttps(); return Promise.resolve(null); }
    this.start();
    return new Promise(res => {
      const t = setTimeout(() => { const i = this.waiters.indexOf(done); if (i >= 0) this.waiters.splice(i, 1); toast('No location yet. Check that location is allowed' + (this.source() === 'usb' ? ' and the USB GPS has a fix (outdoors, a minute or two).' : '.'), 'bad'); res(null); }, timeout);
      const done = f => { clearTimeout(t); res(f); };
      this.waiters.push(done);
    });
  },

  async toggleFollow() {
    if (!this.follow) {
      const f = this.last && Date.now() - this.last.t < 30000 ? this.last : await this.once();
      if (!f) return;
      this.follow = true;
      map.flyTo({ center: [f.lon, f.lat], zoom: Math.max(map.getZoom(), 15), duration: 800 });
    } else this.follow = false;
    updateMapBtns();
  },

  /* ----- USB GPS (Chrome / Edge, https) ----- */
  usbSupported() { return 'serial' in navigator; },
  async connectUsb() {
    if (!this.usbSupported()) {
      modal({ title: 'USB GPS', help: 'location', body: `<p>USB GPS needs <b>Chrome or Edge</b> on a computer, opened with <b>https://</b>.</p><p class="small muted">${window.isSecureContext ? 'This browser can\'t read USB serial devices.' : 'This page isn\'t opened with https.'}</p>` });
      return false;
    }
    try {
      const port = await navigator.serial.requestPort();
      await this.openUsb(port);
      toast('USB GPS connected. Waiting for a fix (outdoors, it can take a minute).', 'ok', 6000);
      return true;
    } catch (e) { if (e.name !== 'NotFoundError') toast('USB GPS: ' + e.message, 'bad'); return false; }
  },
  async reopenUsb() {
    if (!this.usbSupported()) return;
    if (this.usbPort) return;
    try { const ports = await navigator.serial.getPorts(); if (ports[0]) await this.openUsb(ports[0]); else toast('Connect your USB GPS in ⚙ › Location.', '', 6000); } catch { /* ignore */ }
  },
  async openUsb(port) {
    await this.closeUsb();
    await port.open({ baudRate: +prefs().usb_baud || 9600 });
    this.usbPort = port; this.running = true;
    (async () => {
      const dec = new TextDecoderStream();
      port.readable.pipeTo(dec.writable).catch(() => {});
      const reader = dec.readable.getReader(); this.usbReader = reader;
      let buf = '';
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value;
          let i;
          while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); this.nmea(line); }
          if (buf.length > 4000) buf = '';
        }
      } catch { /* unplugged */ }
      this.usbPort = null;
      if (this.source() === 'usb') toast('USB GPS disconnected.', 'bad');
    })();
  },
  async closeUsb() {
    try { await this.usbReader?.cancel(); } catch { /* ignore */ }
    try { await this.usbPort?.close(); } catch { /* ignore */ }
    this.usbPort = null; this.usbReader = null;
  },
  nmeaState: {},
  nmea(line) {
    if (!line.startsWith('$')) return;
    const star = line.indexOf('*');
    if (star > 0) {
      let cs = 0; for (let i = 1; i < star; i++) cs ^= line.charCodeAt(i);
      if (cs !== parseInt(line.slice(star + 1, star + 3), 16)) return;
    }
    const f = line.slice(1, star > 0 ? star : undefined).split(',');
    const type = f[0].slice(2);
    const dm = (v, hemi) => { if (!v) return NaN; const d = Math.floor(parseFloat(v) / 100); const m = parseFloat(v) - d * 100; const x = d + m / 60; return /[SW]/.test(hemi) ? -x : x; };
    if (type === 'GGA') { this.nmeaState.hdop = parseFloat(f[8]); this.nmeaState.alt = parseFloat(f[9]); this.nmeaState.q = +f[6]; }
    if (type === 'RMC' && f[2] === 'A') {
      const lat = dm(f[3], f[4]), lon = dm(f[5], f[6]);
      const kn = parseFloat(f[7]); const crs = parseFloat(f[8]);
      const speed = isNaN(kn) ? null : kn * 0.514444;
      this.onFix({ lat, lon, acc: this.nmeaState.hdop ? this.nmeaState.hdop * 5 : 10, speed, heading: speed > 0.8 && !isNaN(crs) ? crs : null, t: Date.now() });
    }
  },
};
// The Android app (N-Navigator) can feed positions straight in:
window.nnNativeFix = (lat, lon, acc, speed, heading) => Loc.onFix({ lat, lon, acc, speed, heading: heading >= 0 ? heading : null, t: Date.now() });

/* ---------------- navigation ---------------- */
const Nav = {
  active: false, sim: false, route: null, idx: 0, prog: 0, said: {}, off: 0, lastReroute: 0, wake: null,
  simTimer: null, limits: [], overview: false, arrived: false, lastFixT: 0, gpsTimer: null,

  async start(sim) {
    const r = D.routes[D.sel];
    if (!r) return;
    if (!sim && !safetyOk() && !(await safetyCheck())) { toast('Press I understand on the safety notice to start navigating.', '', 5000); return; }   // 1.3.0
    this.safeUntil = Date.now() + 10000;
    if (!sim && !window.NNavigatorNative) {
      if (Loc.source() === 'off') { toast('Location is turned off. Turn it on in ⚙ › Location, or use ▶ Practice.', 'bad', 6000); return; }
      if (Loc.source() === 'browser' && !window.isSecureContext) { Loc.needHttps(); return; }
    }
    Sound.unlock();
    this.active = true; this.sim = sim; this.route = r; this.idx = 0; this.prog = 0; this.said = {}; this.off = 0;
    this.overview = false; this.arrived = false; this.limits = []; this.muted = !prefs().voice;
    closeCard();
    if (!$('#panel').classList.contains('collapsed')) { togglePanel(); this._reopen = true; } else this._reopen = false;
    $('#cats').classList.add('hidden');
    this.buildUi();
    drawStops();
    this.fetchLimits();
    this.keepAwake();
    if (sim) this.startSim();
    else { Loc.start(); if (Loc.last && Date.now() - Loc.last.t < 10000) this.onFix(Loc.last); else this.msg('Waiting for GPS…'); }
    this.gpsTimer = setInterval(() => { if (!this.sim && Date.now() - this.lastFixT > 12000) this.msg('GPS signal lost — waiting…'); }, 4000);
    const first = r.mans[0];
    if (first) this.say(first.verbal_pre_transition_instruction || first.instruction);
  },

  stop() {
    this.active = false;
    clearInterval(this.simTimer); clearInterval(this.gpsTimer);
    $('#nav')?.remove();
    $('#cats')?.classList.remove('hidden');
    try { this.wake?.release(); } catch { /* ignore */ } this.wake = null;
    setSource('done', { type: 'FeatureCollection', features: [] });
    map.easeTo({ pitch: 0, bearing: 0, duration: 600, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    if (this._reopen && $('#panel').classList.contains('collapsed')) togglePanel();
    if (this.sim) { drawMe(Loc.last && !this.simFix ? Loc.last : null); }
    this.simFix = false;
    drawStops(); renderPanel();
    speechSynthesis?.cancel?.();
  },

  async keepAwake() {
    if (!prefs().keep_screen_on || !('wakeLock' in navigator)) return;
    try { this.wake = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ }
  },

  async fetchLimits() {
    const r = this.route; const out = [];
    try {
      let off = 0;
      for (const leg of r.legs) {
        const pts = decodePolyline(leg.shape);
        const res = await api('/api/speedlimits', { body: { shape: leg.shape, mode: D.mode } });
        for (const [b, e, kmh] of res.edges) out.push([b + off, e + off, kmh]);
        off += pts.length;
      }
    } catch { /* optional */ }
    if (this.route === r) this.limits = out;
  },

  buildUi() {
    $('#nav')?.remove();
    const ui = h('div', { id: 'nav' },
      h('div', { id: 'navtop' }, h('div', { class: 'arrow', id: 'n-arrow' }, '⬆'), h('div', { class: 'grow' }, h('div', { class: 'dist', id: 'n-dist' }, ''), h('div', { class: 'instr', id: 'n-instr' }, 'Starting…'), h('div', { class: 'then', id: 'n-then' }))),
      h('div', { id: 'navmsg', class: 'hidden' }),
      h('div', { id: 'navbot' },
        h('div', { class: 'grow' }, h('div', { class: 'eta', id: 'n-eta' }, ''), h('div', { class: 'small muted', id: 'n-rem' }, '')),
        h('div', { class: 'speed' }, h('div', { class: 'v', id: 'n-speed' }, '–'), h('div', { class: 'tiny muted' }, prefs().units === 'mi' ? 'mph' : 'km/h')),
        h('div', { class: 'limit hidden', id: 'n-limit' }, 'LIMIT', h('b', {}, '')),
        h('button', { title: 'Voice on/off', id: 'n-mute', onclick: () => { this.muted = !this.muted; $('#n-mute').textContent = this.muted ? '🔇' : '🔊'; if (this.muted) speechSynthesis?.cancel?.(); } }, this.muted ? '🔇' : '🔊'),
        h('button', { title: 'Show the whole route', onclick: () => { this.overview = !this.overview; if (this.overview) fitCoords(this.route.coords); } }, '🗺'),
        h('button', { class: 'danger', onclick: () => this.stop() }, 'End')));
    document.body.append(ui);
  },

  msg(text, ms = 0) {
    const el = $('#navmsg'); if (!el) return;
    if (!text) { el.classList.add('hidden'); return; }
    el.textContent = text; el.classList.remove('hidden');
    clearTimeout(this._msgT);
    if (ms) this._msgT = setTimeout(() => el.classList.add('hidden'), ms);
  },

  say(text) { if (!this.muted && text) Voice.say(text, true); },

  project(f) {
    const c = this.route.coords, n = c.length;
    const lat0 = f.lat * Math.PI / 180, kx = Math.cos(lat0) * 111320, ky = 110540;
    const px = f.lon * kx, py = f.lat * ky;
    const scan = (a, b) => {
      let best = { d: Infinity };
      for (let i = Math.max(0, a); i < Math.min(n - 1, b); i++) {
        const ax = c[i][0] * kx, ay = c[i][1] * ky, bx = c[i + 1][0] * kx, by = c[i + 1][1] * ky;
        const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
        let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
        const qx = ax + t * dx, qy = ay + t * dy;
        const d = Math.hypot(px - qx, py - qy);
        if (d < best.d) best = { d, i, t, x: qx / kx, y: qy / ky };
      }
      return best;
    };
    let b = scan(this.idx - 3, this.idx + 300);
    if (b.d > 60) { const full = scan(0, n); if (full.d < b.d - 5) b = full; }
    return b;
  },

  onFix(f) {
    if (!this.active || !this.route) return;
    this.lastFixT = Date.now();
    if (!this.rerouting) this.msg('');
    const r = this.route;
    const p = this.project(f);
    if (p.i == null) return;
    // don't jump backwards along the route
    const prog = r.cum[p.i] + p.t * (r.cum[p.i + 1] - r.cum[p.i]);
    if (prog >= this.prog - 30 || p.d < 15) { this.idx = p.i; this.prog = prog; }
    const mode = D.mode;
    const walkish = mode === 'walk' || mode === 'bike';
    const thr = (walkish ? 25 : 45) + Math.min(f.acc || 0, 50);
    if (p.d > thr && !this.arrived) this.off++; else this.off = 0;
    if (this.off >= 3 && Date.now() - this.lastReroute > 10000) { this.reroute(f); }

    // traveled part
    const done = r.coords.slice(0, this.idx + 1).concat([[p.x, p.y]]);
    setSource('done', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: done } }] });

    // next maneuver
    const mans = r.mans;
    let k = mans.findIndex(m => r.cum[m.b] > this.prog + 3);
    const total = r.length;
    const remain = Math.max(0, total - this.prog);
    if (k < 0 || remain < (walkish ? 12 : 25)) {
      if (!this.arrived) {
        this.arrived = true;
        Sound.event('arrive');
        this.say(navT().arrived);
        $('#n-instr').textContent = 'You have arrived 🏁'; $('#n-dist').textContent = ''; $('#n-arrow').textContent = '🏁'; $('#n-then').textContent = '';
        setTimeout(() => { if (this.active && this.arrived) this.stop(); }, 8000);
      }
      return;
    }
    const m = mans[k];
    const dist = r.cum[m.b] - this.prog;
    $('#n-arrow').textContent = manIcon(m.type);
    $('#n-dist').textContent = fmtDist(dist);
    $('#n-instr').textContent = m.instruction;
    const nx = mans[k + 1];
    $('#n-then').textContent = nx && (r.cum[nx.b] - r.cum[m.b]) < 400 ? navT().then + ' ' + manIcon(nx.type) + ' ' + nx.instruction : '';
    if (this.safeUntil && Date.now() < this.safeUntil && !$('#n-then').textContent) $('#n-then').textContent = '🚦 Follow road signs. Don\'t use the phone while driving.';   // 1.3.0

    // time remaining
    const prev = mans[k - 1];
    let tleft = 0;
    if (prev) { const seg = r.cum[m.b] - r.cum[prev.b]; tleft += seg > 0 ? (prev.time || 0) * dist / seg : 0; }
    for (let j = k; j < mans.length; j++) tleft += mans[j].time || 0;
    $('#n-eta').textContent = fmtClock(Date.now() + tleft * 1000) + ' arrival';
    $('#n-rem').textContent = fmtDist(remain) + ' · ' + fmtTime(tleft);

    // speed + limit
    const kmh = (f.speed || 0) * 3.6;
    const shown = prefs().units === 'mi' ? kmh / 1.609344 : kmh;
    $('#n-speed').textContent = f.speed != null ? Math.round(shown) : '–';
    const lim = this.limits.find(x => this.idx >= x[0] && this.idx < x[1]);
    const le = $('#n-limit');
    if (le) le.classList.toggle('round', prefs().units === 'km');
    if (lim && !walkish) {
      const lv = prefs().units === 'mi' ? Math.round(lim[2] / 1.609344 / 5) * 5 : lim[2];
      le.classList.remove('hidden'); $('b', le).textContent = lv; le.classList.toggle('over', shown > lv + 4);
    } else le.classList.add('hidden');

    // announcements
    const v = Math.max(f.speed || 0, walkish ? 1.4 : 10);
    const far = walkish ? (mode === 'walk' ? 200 : 400) : (v > 22 ? 1600 : 800);
    const near = walkish ? (mode === 'walk' ? 30 : 60) : Math.max(150, v * 9);
    const st = this.said[k] || (this.said[k] = {});
    const segLen = prev ? r.cum[m.b] - r.cum[prev.b] : dist;
    const destination = [4, 5, 6].includes(m.type);
    if (!st.far && dist <= far && dist > near * 1.6 && segLen > far * 1.2) {
      st.far = true;
      const txt = m.verbal_transition_alert_instruction || m.verbal_pre_transition_instruction;
      if (txt) this.say(navT().inx(this.spoken(dist), navT().keepCase ? txt : txt.charAt(0).toLowerCase() + txt.slice(1)));
    }
    if (!st.near && dist <= near) {
      st.near = true;
      Sound.event(destination ? 'arrive' : 'turn');
      setTimeout(() => this.say(m.verbal_pre_transition_instruction || m.instruction), 450);
    }
    if (prev && !this.said['post' + (k - 1)] && (this.prog - r.cum[prev.b]) > 40 && (this.prog - r.cum[prev.b]) < 300 && segLen > 3000 && prev.verbal_post_transition_instruction) {
      this.said['post' + (k - 1)] = true;
      this.say(prev.verbal_post_transition_instruction);
    }

    // camera
    if (!this.overview) {
      const z = walkish ? 18 : (v > 25 ? 15.5 : v > 15 ? 16.3 : 17);
      map.easeTo({ center: [f.lon, f.lat], bearing: f.heading != null ? f.heading : map.getBearing(), pitch: 55, zoom: z, duration: this.sim ? 450 : 900, padding: { top: 120, bottom: innerHeight * 0.3, left: 0, right: 0 } });
    }
  },

  spoken(m) {
    const T = navT();
    if (T.u) return T.u(m, prefs().units === 'mi');
    if (prefs().units === 'mi') {
      const mi = m / 1609.344;
      if (mi >= 0.9) return (mi < 1.5 ? 'one' : Math.round(mi * 2) / 2) + (mi < 1.5 ? ' mile' : ' miles');
      if (mi >= 0.4) return mi >= 0.65 ? 'three quarters of a mile' : 'half a mile';
      return Math.round(m * 3.28084 / 100) * 100 + ' feet';
    }
    if (m >= 1000) return (Math.round(m / 500) / 2) + ' kilometers';
    return Math.round(m / 50) * 50 + ' meters';
  },

  async reroute(f) {
    if (this.sim || this.rerouting) return;
    this.rerouting = true; this.lastReroute = Date.now(); this.off = 0;
    this.msg('Rerouting…');
    Sound.event('reroute');
    const stops = D.stops.filter(Boolean);
    const leg = (this.route.mans.find(m => this.route.cum[m.b] > this.prog) || this.route.mans[this.route.mans.length - 1]).leg;
    const rest = stops.slice(leg + 1);
    const p = prefs();
    try {
      const res = await api('/api/route', { body: { stops: [{ lat: f.lat, lon: f.lon, heading: f.heading }].concat(rest), mode: D.mode, avoid: D.avoid, vehicle: p.vehicle, hills: D.hills, language: p.dir_lang || 'en-US' } });
      const r = processRoute(res.routes[0]);
      D.stops = [{ name: 'My location', lat: f.lat, lon: f.lon, me: true }].concat(rest);
      D.routes = [r]; D.sel = 0; this.route = r; this.idx = 0; this.prog = 0; this.said = {};
      drawRoutes(); drawStops(); this.fetchLimits();
      this.say(navT().reroute + ' ' + (r.mans[0]?.verbal_pre_transition_instruction || ''));
      this.msg('New route', 2500);
    } catch (e) { this.msg('Couldn\'t reroute: ' + e.message, 5000); }
    this.rerouting = false;
  },

  startSim() {
    const r = this.route;
    const speedOf = () => {
      const m = r.mans.slice().reverse().find(m => r.cum[m.b] <= this.simDist) || r.mans[0];
      const mult = prefs().units === 'mi' ? 1609.344 : 1000;
      const sp = m && m.time > 0 ? (m.length * mult) / m.time : 12;
      return Math.max(1.4, Math.min(sp, 34));
    };
    this.simDist = 0; this.simFix = true;
    const fac = ['walk', 'bike'].includes(D.mode) ? 4 : 2;
    this.simTimer = setInterval(() => {
      if (!this.active) return;
      const sp = speedOf();
      this.simDist = Math.min(r.length, this.simDist + sp * 0.5 * fac);
      let i = 0; while (i < r.cum.length - 2 && r.cum[i + 1] < this.simDist) i++;
      const seg = r.cum[i + 1] - r.cum[i] || 1;
      const t = (this.simDist - r.cum[i]) / seg;
      const a = r.coords[i], b = r.coords[i + 1] || a;
      const lon = a[0] + (b[0] - a[0]) * t, lat = a[1] + (b[1] - a[1]) * t;
      const fix = { lat, lon, acc: 5, speed: sp, heading: bearing(a, b), t: Date.now() };
      drawMe(fix);
      this.onFix(fix);
      if (this.simDist >= r.length) clearInterval(this.simTimer);
    }, 500);
    this.msg('Practice drive', 2500);
  },
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Nav.active && !Nav.wake) Nav.keepAwake(); });
