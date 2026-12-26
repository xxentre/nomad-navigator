'use strict';
/* Start-up, sign-in, live updates */
async function bootRefresh() {
  try {
    const b = await api('/api/boot', { quiet401: true });
    const radioWas = S.boot?.radio;
    S.boot = b;
    if (b.radio !== radioWas) { startRadio(); }
    renderPanel();
  } catch { /* offline */ }
}

async function loadState() {
  if (!S.me) return;
  try {
    const st = await api('/api/state');
    const oldUnread = S.data.notices.filter(n => !n.read).length;
    S.data = { places: st.places, routes: st.routes, folders: st.folders, recents: st.recents, notices: st.notices, tones: st.tones, fixes_pending: st.fixes_pending || 0, fixes_mine: st.fixes_mine || [] };
    S.people = st.people; S.rev = st.rev;
    if (st.me) { const keepPrefs = S.me.prefs; S.me = st.me; S.me.prefs = st.me.prefs || keepPrefs; }
    const unread = S.data.notices.filter(n => !n.read).length;
    if (unread > oldUnread && S.started) { Sound.event('notice'); toast('🔔 ' + S.data.notices[0].text, 'ok', 6000); }
    refreshBell(); refreshFixBadge(); drawPlaces(); if (TAB !== 'dir') renderPanel();
  } catch { /* ignore */ }
}

async function pollLoop() {
  let fails = 0;
  for (;;) {
    try {
      const r = await api('/api/poll?rev=' + S.rev, { quiet401: true });
      fails = 0;
      if (r.rev !== S.rev) { S.rev = r.rev; await loadState(); }
      if (S.boot && r.build !== (S.lastBuild || null)) {
        if (S.lastBuild === 'running' && r.build === 'done') toast('✅ Road data is ready.', 'ok', 6000);
        S.lastBuild = r.build; bootRefresh();
      }
    } catch { fails++; await sleep(Math.min(30000, 2000 * fails)); }
  }
}

let radioTimer = null;
function startRadio() {
  clearInterval(radioTimer);
  loadRadio();
  if (S.boot?.radio) radioTimer = setInterval(loadRadio, 20000);
}

/* ---------- sign-in ---------- */
function showSignin(switching) {
  $('.signin')?.remove();
  const box = h('div', { class: 'box' });
  const scr = h('div', { class: 'signin' }, box);
  document.body.append(scr);
  if (S.boot.setup_needed) return setupScreen(box);
  box.append(h('h1', {}, h('img', { src: '/favicon.svg', style: { width: '34px' } }), 'Nomad Navigator'), h('div', { class: 'muted' }, 'Who\'s using this device?'));
  const ppl = h('div', { class: 'people' });
  for (const p of S.boot.people) {
    ppl.append(h('button', { onclick: () => pickPerson(box, p) }, personDot(p), h('span', {}, p.name), p.admin ? h('span', { class: 'tiny muted' }, '⭐ Admin') : null));
  }
  box.append(ppl);
  const row = h('div', { class: 'row wrap' });
  if (S.boot.guest_allowed) row.append(h('button', { onclick: () => { lsSet('guestOk', true); scr.remove(); if (!S.started) startApp(); else if (S.me) api('/api/signout', { body: {} }).catch(() => {}).finally(() => location.reload()); } }, '🔍 Just look things up (nothing is saved)'));
  if (switching && S.me) row.append(h('button', { class: 'ghost', onclick: () => scr.remove() }, 'Cancel'));
  row.append(h('span', { class: 'grow' }), helpLink('people'));
  box.append(row);
}

function pickPerson(box, p) {
  box.innerHTML = '';
  box.append(h('h1', {}, personDot(p, 40), p.name));
  if (!p.needs_pin) return doSignin(p, {});
  const first = !p.has_pin;
  let pin = '', pin1 = null;
  const dots = h('div', { class: 'pindots' });
  const msg = h('div', { class: 'small muted', style: { textAlign: 'center' } }, first ? 'Choose your PIN (4 to 8 digits).' : 'Type your PIN.');
  const upd = () => { dots.textContent = '●'.repeat(pin.length) || ' '; };
  const go = async () => {
    if (pin.length < 4) { msg.textContent = 'A PIN is 4 to 8 digits.'; return; }
    if (first) {
      if (pin1 == null) { pin1 = pin; pin = ''; upd(); msg.textContent = 'Type the same PIN again.'; return; }
      if (pin1 !== pin) { pin1 = null; pin = ''; upd(); msg.textContent = 'They didn\'t match. Choose your PIN again.'; return; }
      return doSignin(p, { new_pin: pin }, msg);
    }
    const ok = await doSignin(p, { pin }, msg);
    if (!ok) { pin = ''; upd(); }
  };
  const pad = h('div', { class: 'pinpad' });
  for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'OK']) {
    pad.append(h('button', { class: k === 'OK' ? 'primary' : '', onclick: () => { if (k === '⌫') pin = pin.slice(0, -1); else if (k === 'OK') return go(); else if (pin.length < 8) pin += k; upd(); } }, k));
  }
  const keys = e => { if (!box.isConnected) { document.removeEventListener('keydown', keys); return; } if (/^\d$/.test(e.key) && pin.length < 8) { pin += e.key; upd(); } else if (e.key === 'Backspace') { pin = pin.slice(0, -1); upd(); } else if (e.key === 'Enter') go(); };
  document.addEventListener('keydown', keys);
  box.append(dots, msg, pad, h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: () => { document.removeEventListener('keydown', keys); showSignin(true); } }, '← Back')));
  upd();
}

async function doSignin(p, extra, msg) {
  try {
    const r = await api('/api/signin', { body: Object.assign({ pid: p.id }, extra) });
    S.me = r.me;
    if (r.me.must_change) {
      toast('Please choose your own PIN now.', '', 6000);
    }
    location.hash = location.hash; // keep shared-route links
    if (S.started) location.reload(); else { $('.signin')?.remove(); startApp(); }
    if (r.me.must_change) { if (r.me.safety_ok) setTimeout(() => openSettings('pin'), 1500); else S.afterSafety = () => openSettings('pin'); }
    return true;
  } catch (e) { if (msg) msg.textContent = e.message; else toast(e.message, 'bad'); return false; }
}

function setupScreen(box) {
  box.append(h('h1', {}, h('img', { src: '/favicon.svg', style: { width: '34px' } }), 'Set up Nomad Navigator'),
    h('p', { class: 'muted' }, 'You will be the first person and the Admin (⭐). You can add everyone else afterwards in ⚙ › Admin › People.'));
  const name = h('input', { type: 'text', placeholder: 'Your name' });
  let color = PLACE_COLORS[1];
  const colors = h('div', { class: 'colors' });
  PLACE_COLORS.forEach(c => colors.append(h('button', { class: c === color ? 'on' : '', style: { background: c }, onclick: e => { color = c; $$('button', colors).forEach(x => x.classList.toggle('on', x === e.currentTarget)); } })));
  const p1 = h('input', { type: 'password', inputmode: 'numeric', maxlength: 8, placeholder: 'PIN, 4 to 8 digits' });
  const p2 = h('input', { type: 'password', inputmode: 'numeric', maxlength: 8, placeholder: 'PIN again' });
  box.append(h('label', { class: 'field' }, h('span', {}, 'Name'), name), h('div', { class: 'field' }, h('span', {}, 'Color'), colors),
    h('label', { class: 'field' }, h('span', {}, 'PIN'), p1), h('label', { class: 'field' }, h('span', {}, 'PIN again'), p2),
    h('button', { class: 'primary', onclick: async () => {
      if (p1.value !== p2.value) { toast('The PINs are different.', 'bad'); return; }
      try { const r = await api('/api/setup', { body: { name: name.value, color, pin: p1.value, tz_offset_min: -new Date().getTimezoneOffset() } }); S.me = r.me; S.boot.setup_needed = false; $('.signin')?.remove(); startApp(); setTimeout(() => openSettings('road'), 800); }
      catch (e) { toast(e.message, 'bad'); }
    } }, 'Create and sign in'));
}

/* ---------- start ---------- */
function startApp() {
  if (S.started) return;
  S.started = true;
  document.title = 'Nomad Navigator';
  setTimeout(() => safetyCheck(), 900);   // 1.3.0
  const p = prefs();
  D.mode = p.mode || 'car'; D.avoid = Object.assign({}, p.avoid); D.hills = p.hills ?? 0.5;
  applyTheme();
  document.body.append(h('div', { id: 'map' }));
  buildTop(); buildPanel(); buildMapBtns();
  initMap();
  renderPanel();
  map.once('load', () => { drawPlaces(); openLinkFromHash(); initCats(); });
  loadState().then(() => drawPlaces());
  pollLoop();
  startRadio();
  if (!S.boot.road.ready && S.me?.admin && !S.boot.road.building) toast('Directions need road data. Open ⚙ › Admin › Road data to build it.', '', 8000);
  if ((p.location_source === 'usb')) Loc.reopenUsb();
  // warm up location quietly if allowed already
  if (window.isSecureContext && navigator.permissions && p.location_source === 'browser') {
    navigator.permissions.query({ name: 'geolocation' }).then(s => { if (s.state === 'granted') Loc.start(); }).catch(() => {});
  }
  if (!Sound.unlock()) setTimeout(() => { if (!Sound.ok) soundBlocked(); }, 1500);
}

(async function boot() {
  try { S.boot = await api('/api/boot', { quiet401: true }); if (S.boot && S.boot.default_units) GUEST_PREFS.units = S.boot.default_units; }
  catch (e) { document.body.append(h('div', { class: 'signin' }, h('div', { class: 'box' }, h('h1', {}, 'Nomad Navigator'), h('p', {}, e.message), h('button', { class: 'primary', onclick: () => location.reload() }, 'Try again')))); return; }
  S.me = S.boot.me;
  S.lastBuild = S.boot.road.building ? 'running' : null;
  applyTheme();
  if (S.boot.setup_needed || (!S.me && !(S.boot.guest_allowed && lsGet('guestOk', false)))) {
    showSignin();
    return;
  }
  startApp();
})();
