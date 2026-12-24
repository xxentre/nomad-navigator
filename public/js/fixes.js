/* Nomad Navigator 1.1.0 — fixing wrong or missing places.
   Anyone signed in suggests a fix; an Admin approves it. Approved fixes are applied by the server on top of
   OpenStreetMap (search, category buttons, parks, cards) and can be sent to OpenStreetMap as public Notes. */

const FIX_CATS = [['gas', '⛽ Gas'], ['food', '🍔 Food'], ['grocery', '🛒 Grocery'], ['hospital', '🏥 Hospital or clinic'],
  ['pharmacy', '💊 Pharmacy'], ['lodging', '🛏 Lodging'], ['camp', '⛺ Campground'], ['water', '💧 Water'],
  ['parking', '🅿 Parking'], ['rest', '🚻 Rest area'], ['other', '📍 Something else']];
const FIX_KIND_LABEL = { hide: '🚫 Gone or closed', edit: '✏ Wrong details', move: '📍 Wrong position', recat: '🏷 Wrong category', add: '➕ Missing place' };
const FIX_TAG_CAT = { 'amenity=fuel': 'gas', 'amenity=restaurant': 'food', 'amenity=fast_food': 'food', 'amenity=cafe': 'food', 'amenity=food_court': 'food',
  'shop=supermarket': 'grocery', 'shop=convenience': 'grocery', 'shop=grocery': 'grocery', 'shop=greengrocer': 'grocery',
  'amenity=hospital': 'hospital', 'healthcare=hospital': 'hospital', 'amenity=clinic': 'hospital', 'healthcare=clinic': 'hospital', 'healthcare=urgent_care': 'hospital',
  'amenity=pharmacy': 'pharmacy', 'shop=chemist': 'pharmacy', 'healthcare=pharmacy': 'pharmacy',
  'tourism=hotel': 'lodging', 'tourism=motel': 'lodging', 'tourism=guest_house': 'lodging', 'tourism=hostel': 'lodging',
  'tourism=camp_site': 'camp', 'tourism=caravan_site': 'camp', 'tourism=camp_pitch': 'camp',
  'amenity=drinking_water': 'water', 'amenity=water_point': 'water', 'natural=spring': 'water', 'man_made=water_tap': 'water',
  'amenity=parking': 'parking', 'highway=rest_area': 'rest', 'highway=services': 'rest' };
const fixCatOf = tag => FIX_TAG_CAT[tag] || 'other';
const fixMonth = t => t ? new Date(t * 1000).toLocaleDateString([], { month: 'short', year: 'numeric' }) : '';

/* ---------- on the place card ---------- */
function fixCardExtras(card, it) {
  if (!card || !card.isConnected) return;
  const extra = [];
  if (it.fix) {
    extra.push(h('div', { class: 'tiny', style: { color: '#b06a00', marginTop: '4px' } },
      it.hidden ? `🚫 Marked gone or closed by ${it.fix.by || 'an Admin'} · ${fixMonth(it.fix.t)}` :
        it.added ? `➕ Added by ${it.fix.by || 'an Admin'} · ${fixMonth(it.fix.t)} (not in OpenStreetMap)` :
          `✏ Fixed by ${it.fix.by || 'an Admin'} · ${fixMonth(it.fix.t)}`));
  }
  const fi = it.fixinfo || {};
  if (fi.phone) extra.push(h('div', { class: 'small' }, '📞 ', h('a', { href: 'tel:' + fi.phone.replace(/[^0-9+]/g, '') }, fi.phone)));
  if (fi.hours) extra.push(h('div', { class: 'small' }, '🕘 ' + fi.hours));
  if (fi.website) extra.push(h('div', { class: 'small' }, '🌐 ', h('a', { href: /^https?:/.test(fi.website) ? fi.website : 'https://' + fi.website, target: '_blank', rel: 'noopener' }, fi.website)));
  const mine = (S.data?.fixes_mine || []).filter(f => f.target && it.id && f.target.id === it.id);
  if (mine.length) extra.push(h('div', { class: 'tiny', style: { color: '#1f6feb', marginTop: '4px' } }, '⏳ Your fix is waiting for an Admin to approve it.'));
  const anchor = $('.actions', card);
  for (const e of extra) anchor.before(e);
  if (!S.me) return;
  const acts = $('.actions', card);
  const isOsm = it.id > 0 && !it.place && it.kind !== 9;
  if (isOsm || (it.id < 0 && S.me.admin)) {
    acts.append(h('button', { title: 'Something wrong with this place? Tell the Admins (or fix it, if you are one).', onclick: () => it.id < 0 ? openSettings('fixes') : openFixDialog(it) }, S.me.admin ? '✏ Fix' : '✏ Suggest a fix'));
  } else if (!it.id && !it.place && it.name !== undefined) {
    acts.append(h('button', { title: 'Something missing from the map here?', onclick: () => openAddDialog(it.lat, it.lon) }, '➕ Add a missing place'));
  }
}

/* ---------- pick a spot on the map ---------- */
function fixPickOnMap(prompt, done) {
  const ov = $$('.overlay').pop();
  if (ov) ov.style.display = 'none';
  const bar = h('div', { class: 'pickbar' }, '📍 ' + prompt + ' ', h('button', { class: 'small', onclick: () => finish(null) }, 'Cancel'));
  document.body.append(bar);
  let mk = null;
  const finish = ll => { window.FIX_PICK = null; bar.remove(); mk?.remove(); if (ov) ov.style.display = ''; done(ll); };
  window.FIX_PICK = ll => {
    mk?.remove();
    mk = new maplibregl.Marker({ color: '#d9480f' }).setLngLat(ll).addTo(map);
    setTimeout(() => finish(ll), 350);
  };
}

/* ---------- the fix dialog ---------- */
function campFields(cur) {
  const box = h('div', { class: 'note', style: { marginTop: '6px' } }, h('div', { class: 'small', style: { fontWeight: '600', marginBottom: '4px' } }, '⛺ Campground details'));
  const sel = (k, label, opts) => {
    const s = h('select', { 'data-camp': k });
    for (const [v, t] of opts) s.append(h('option', { value: v, selected: (cur[k] || '') === v }, t));
    return field(label, s);
  };
  const yn = [['', 'Leave as it is'], ['yes', 'Yes'], ['no', 'No']];
  box.append(sel('who', 'Run by', [['', 'Leave as it is'], ['pub', 'Public (park service, forest, BLM, state…)'], ['priv', 'Private'], ['unk', "Don't know"]]),
    sel('fee', 'Fee', [['', 'Leave as it is'], ['yes', 'There is a fee'], ['no', 'Free']]),
    sel('water', 'Drinking water', yn), sel('toilets', 'Toilets', yn), sel('shower', 'Showers', yn), sel('power', 'Electric hookups', yn), sel('dump', 'Dump station', yn));
  return box;
}
function readCamp(mb) {
  const c = {};
  for (const s of $$('[data-camp]', mb)) if (s.value) c[s.dataset.camp] = s.value;
  return c;
}

async function fixNoteDefault() {
  if (!S.me?.admin) return false;
  try { return !!(await api('/api/admin/fixes')).settings.send_notes; } catch { return false; }
}

/* it = the place as shown; opts.fix = an existing fix (Admin: 'approve' or 'edit' mode) */
async function openFixDialog(it, opts = {}) {
  const ex = opts.fix;
  let kind = ex ? ex.kind : 'hide';
  const ch0 = (ex && ex.changes) || {};
  const isCamp = CAMP_CATS.includes(it.cat) || fixCatOf(it.cat) === 'camp';
  let pos = ch0.lat != null ? { lat: ch0.lat, lon: ch0.lon } : null;
  const body = h('div');
  body.append(h('div', { style: { fontWeight: '600' } }, it.name || 'This place'), h('div', { class: 'small muted', style: { marginBottom: '8px' } }, it.line2 || ''));
  const kinds = h('div', { class: 'fixkinds' });
  const panels = {};
  const show = () => {
    $$('input[name=fixkind]', kinds).forEach(r => { r.checked = r.value === kind; });
    for (const [k, p] of Object.entries(panels)) p.style.display = k === kind ? '' : 'none';
  };
  for (const k of ['hide', 'edit', 'move', 'recat']) {
    kinds.append(h('label', { class: 'check' }, h('input', { type: 'radio', name: 'fixkind', value: k, checked: k === kind, disabled: !!ex, onchange: () => { kind = k; show(); } }),
      h('span', {}, { hide: "🚫 It's gone or closed", edit: '✏ The name or details are wrong', move: "📍 It's in the wrong spot", recat: "🏷 It's the wrong kind of place" }[k])));
  }
  body.append(kinds);
  panels.hide = h('div', { class: 'small muted' }, 'It will be hidden from search, the category buttons and the map points once an Admin approves.');
  const inp = (k, ph, v) => h('input', { 'data-k': k, placeholder: ph, value: v || '' });
  const fi = it.fixinfo || it.info || {};
  panels.edit = h('div', {},
    field('Name', inp('name', it.name || '', ch0.name || '')),
    field('Address', inp('address', 'e.g. 1200 Main St, Parker AZ', ch0.address)),
    field('Phone', inp('phone', 'e.g. 928-555-0100', ch0.phone || '')),
    field('Opening hours', inp('hours', 'e.g. Mon–Sat 7am–9pm, or 24/7', ch0.hours || '')),
    field('Website', inp('website', 'e.g. example.com', ch0.website || '')),
    h('div', { class: 'tiny muted' }, 'Fill in only what is wrong or missing; the rest stays as it is.'),
    isCamp ? campFields(ch0.camp || {}) : '');
  const posTxt = h('div', { class: 'small', style: { margin: '6px 0' } });
  const showPos = () => { posTxt.textContent = pos ? `New spot: ${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)} (${fmtDist(haversineM(it.lat, it.lon, pos.lat, pos.lon))} from where the map has it)` : 'Not picked yet.'; };
  panels.move = h('div', {}, posTxt, h('button', { class: 'small', onclick: () => fixPickOnMap('Tap where it really is.', ll => { if (ll) { pos = { lat: ll.lat, lon: ll.lng }; } showPos(); }) }, '📍 Pick the right spot on the map'));
  showPos();
  const catSel = h('select', { 'data-k': 'cat' });
  for (const [v, t] of FIX_CATS) catSel.append(h('option', { value: v, selected: (ch0.cat || fixCatOf(it.cat)) === v }, t));
  panels.recat = h('div', {}, field('It is really a', catSel), h('div', { class: 'tiny muted' }, 'It moves to that category button.'));
  for (const p of Object.values(panels)) body.append(p);
  const note = h('textarea', { rows: 2, placeholder: 'What did you see? e.g. “Closed since summer 2026”, “Entrance is on the north side”', value: ex ? ex.note || '' : '' });
  body.append(field('Note (optional)', note));
  let approveNow = null, sendNote = null;
  if (S.me?.admin && !ex) {
    approveNow = h('input', { type: 'checkbox', checked: true });
    sendNote = h('input', { type: 'checkbox', checked: await fixNoteDefault() });
    body.append(h('label', { class: 'check' }, approveNow, h('span', {}, 'Approve it now (you are an Admin)')),
      h('label', { class: 'check' }, sendNote, h('span', {}, 'Also tell OpenStreetMap (a public Note)', helpLink('osmnotes'),
        h('div', { class: 'tiny muted' }, 'Sends only the place, the fix and your note: never names. Waits for internet if there is none.'))));
  }
  show();
  const collect = mb => {
    const changes = {};
    if (kind === 'edit') {
      for (const i of $$('[data-k]', panels.edit)) if (i.value.trim() && !(i.dataset.k === 'name' && i.value.trim() === it.name && !ch0.name)) changes[i.dataset.k] = i.value.trim();
      const c = readCamp(panels.edit); if (Object.keys(c).length) changes.camp = c;
      if (!Object.keys(changes).length) throw new Error('Change at least one detail.');
    }
    if (kind === 'move') { if (!pos) throw new Error('Pick the right spot on the map first.'); changes.lat = pos.lat; changes.lon = pos.lon; }
    if (kind === 'recat') changes.cat = catSel.value;
    return changes;
  };
  const title = ex ? (opts.mode === 'approve' ? '✏ Edit, then approve' : '✏ Edit this fix') : (S.me?.admin ? '✏ Fix this place' : '✏ Suggest a fix');
  modal({ title, body, help: 'placefixes', buttons: [{ label: 'Cancel' }, {
    label: ex ? (opts.mode === 'approve' ? 'Approve' : 'Save') : (S.me?.admin ? 'Save' : 'Send to the Admins'), cls: 'primary', onClick: async mb => {
      const changes = collect(mb);
      if (ex && opts.mode === 'approve') {
        await api('/api/admin/fixes/approve', { body: { id: ex.id, changes, send_note: opts.sendNote } });
        toast('✅ Approved', 'ok');
      } else if (ex) {
        await api('/api/admin/fixes/edit', { body: { id: ex.id, changes, note: note.value } });
        toast('Saved', 'ok');
      } else {
        const r = await api('/api/fixes', { body: { kind, target: { id: it.id, name: it.name, line2: it.line2, lat: it.lat, lon: it.lon, cat: it.cat }, changes, note: note.value,
          approve_now: approveNow ? approveNow.checked : false, send_note: sendNote ? sendNote.checked : false } });
        toast(r.fix.state === 'approved' ? '✅ Fixed. Everyone sees it now.' : '📨 Sent to the Admins for approval. You’ll get a 🔔 when they decide.', 'ok', 5000);
      }
      afterFixChange();
      opts.done && opts.done();
    } }] });
}

async function openAddDialog(lat, lon, opts = {}) {
  const ex = opts.fix;
  const ch0 = (ex && ex.changes) || {};
  let pos = { lat: ch0.lat ?? lat, lon: ch0.lon ?? lon };
  const body = h('div');
  const inp = (k, ph, v) => h('input', { 'data-k': k, placeholder: ph, value: v || '' });
  const catSel = h('select', { 'data-k': 'cat' });
  for (const [v, t] of FIX_CATS) catSel.append(h('option', { value: v, selected: (ch0.cat || 'gas') === v }, t));
  const campBox = h('div');
  const syncCamp = () => { campBox.innerHTML = ''; if (catSel.value === 'camp') campBox.append(campFields(ch0.camp || {})); };
  catSel.onchange = syncCamp;
  const posTxt = h('div', { class: 'small' });
  const showPos = () => { posTxt.textContent = `Spot: ${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)}`; };
  showPos();
  body.append(field('Name', inp('name', 'e.g. Quartzsite Water Fill', ch0.name)), field('Kind of place', catSel),
    h('div', { class: 'row', style: { gap: '8px', alignItems: 'center', margin: '4px 0 8px' } }, posTxt,
      h('button', { class: 'small', onclick: () => fixPickOnMap('Tap exactly where it is.', ll => { if (ll) pos = { lat: ll.lat, lon: ll.lng }; showPos(); }) }, '📍 Move the pin')),
    field('Address', inp('address', 'optional', ch0.address)), field('Phone', inp('phone', 'optional', ch0.phone)),
    field('Opening hours', inp('hours', 'optional, e.g. 24/7', ch0.hours)), field('Website', inp('website', 'optional', ch0.website)), campBox);
  syncCamp();
  const note = h('textarea', { rows: 2, placeholder: 'Anything else? e.g. “Free potable water, coin-op showers”', value: ex ? ex.note || '' : '' });
  body.append(field('Note (optional)', note));
  let approveNow = null, sendNote = null;
  if (S.me?.admin && !ex) {
    approveNow = h('input', { type: 'checkbox', checked: true });
    sendNote = h('input', { type: 'checkbox', checked: await fixNoteDefault() });
    body.append(h('label', { class: 'check' }, approveNow, h('span', {}, 'Approve it now (you are an Admin)')),
      h('label', { class: 'check' }, sendNote, h('span', {}, 'Also tell OpenStreetMap (a public Note)', helpLink('osmnotes'))));
  }
  const title = ex ? (opts.mode === 'approve' ? '✏ Edit, then approve' : '✏ Edit this place') : '➕ Add a missing place';
  modal({ title, body, help: 'placefixes', buttons: [{ label: 'Cancel' }, {
    label: ex ? (opts.mode === 'approve' ? 'Approve' : 'Save') : (S.me?.admin ? 'Add it' : 'Send to the Admins'), cls: 'primary', onClick: async mb => {
      const changes = { lat: pos.lat, lon: pos.lon, cat: catSel.value };
      for (const i of $$('input[data-k]', body)) if (i.value.trim()) changes[i.dataset.k] = i.value.trim();
      if (!changes.name) throw new Error("Type the place's name.");
      const c = readCamp(campBox); if (Object.keys(c).length) changes.camp = c;
      if (ex && opts.mode === 'approve') await api('/api/admin/fixes/approve', { body: { id: ex.id, changes, send_note: opts.sendNote } });
      else if (ex) await api('/api/admin/fixes/edit', { body: { id: ex.id, changes, note: note.value } });
      else {
        const r = await api('/api/fixes', { body: { kind: 'add', changes, note: note.value, approve_now: approveNow ? approveNow.checked : false, send_note: sendNote ? sendNote.checked : false } });
        toast(r.fix.state === 'approved' ? '✅ Added. Everyone sees it now.' : '📨 Sent to the Admins for approval. You’ll get a 🔔 when they decide.', 'ok', 5000);
      }
      afterFixChange();
      opts.done && opts.done();
    } }] });
}

function afterFixChange() {
  closeCard();
  loadState();
  if (typeof refreshCats === 'function' && catOn().size) refreshCats(true);
  if (TAB === 'parks' && typeof loadParks === 'function') { PK.offset = 0; loadParks(); }
}

function haversineM(a, b, c, d) {
  const R = 6371000, r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/* ---------- ⚙ badge for Admins ---------- */
function refreshFixBadge() {
  const b = $('.topbtn[title="Settings"]'); if (!b) return;
  b.querySelector('.badge')?.remove();
  const n = S.me?.admin ? (S.data?.fixes_pending || 0) : 0;
  if (n) b.append(h('span', { class: 'badge', title: n + ' place fix' + (n === 1 ? '' : 'es') + ' waiting' }, n));
  b.title = 'Settings';
}

/* ---------- ⚙ › Admin › ✏ Place fixes ---------- */
function fixSummary(f) {
  const t = f.target || {}, ch = f.changes || {};
  const nm = f.kind === 'add' ? ch.name : (t.name || 'a place');
  const rows = [];
  const cat = c => (FIX_CATS.find(x => x[0] === c) || [, c])[1];
  if (f.kind === 'edit') {
    if (ch.name) rows.push(['Name', t.name || '', ch.name]);
    for (const [k, lab] of [['address', 'Address'], ['phone', 'Phone'], ['hours', 'Hours'], ['website', 'Website']]) if (ch[k]) rows.push([lab, (t.info || {})[k] || '', ch[k]]);
    const cc = ch.camp || {};
    const W = { pub: 'Public', priv: 'Private', unk: "Don't know" };
    if (cc.who) rows.push(['Run by', W[(t.info || {}).who] || '', W[cc.who]]);
    for (const k of ['fee', 'water', 'toilets', 'shower', 'power', 'dump']) if (cc[k]) rows.push([{ fee: 'Fee', water: 'Drinking water', toilets: 'Toilets', shower: 'Showers', power: 'Hookups', dump: 'Dump station' }[k], (t.info || {})[k] || '', cc[k]]);
  } else if (f.kind === 'move') rows.push(['Spot', t.lat != null ? `${(+t.lat).toFixed(5)}, ${(+t.lon).toFixed(5)}` : '', `${ch.lat.toFixed(5)}, ${ch.lon.toFixed(5)} (${fmtDist(haversineM(t.lat, t.lon, ch.lat, ch.lon))} away)`]);
  else if (f.kind === 'recat') rows.push(['Kind', cat(fixCatOf(t.cat)), cat(ch.cat)]);
  else if (f.kind === 'add') {
    rows.push(['Kind', '', cat(ch.cat)]);
    for (const [k, lab] of [['address', 'Address'], ['phone', 'Phone'], ['hours', 'Hours'], ['website', 'Website']]) if (ch[k]) rows.push([lab, '', ch[k]]);
  }
  const tb = h('table', { class: 't small' });
  if (rows.length) {
    tb.append(h('tr', {}, h('th', {}, ''), h('th', {}, 'OpenStreetMap has'), h('th', {}, f.kind === 'add' ? 'Added' : 'The fix')));
    for (const [a, b2, c] of rows) tb.append(h('tr', {}, h('td', { class: 'muted' }, a), h('td', { style: { textDecoration: b2 ? 'line-through' : '' } }, b2 || '—'), h('td', { style: { fontWeight: '600' } }, c)));
  }
  return { title: FIX_KIND_LABEL[f.kind] + ': ' + nm, line2: t.line2 || '', table: rows.length ? tb : '' };
}
function fixShowOnMap(f) {
  const t = f.target || {}, ch = f.changes || {};
  const la = ch.lat ?? t.lat, lo = ch.lon ?? t.lon;
  if (la == null) return;
  if (SET?.m?.close) SET.m.close(); else $$('.overlay').forEach(o => o.remove());
  map.easeTo({ center: [lo, la], zoom: Math.max(map.getZoom(), 15), duration: 600 });
  const mk = new maplibregl.Marker({ color: '#d9480f' }).setLngLat([lo, la]).addTo(map);
  setTimeout(() => mk.remove(), 8000);
  if (t.lat != null && ch.lat != null && (t.lat !== ch.lat || t.lon !== ch.lon)) {
    const old = new maplibregl.Marker({ color: '#888' }).setLngLat([t.lon, t.lat]).addTo(map);
    setTimeout(() => old.remove(), 8000);
  }
}
function noteChip(f) {
  const n = f.osm_note;
  if (!n) return '';
  if (n.state === 'sent') return h('span', { class: 'tiny', style: { marginLeft: '6px' } }, '🗒 Note ', n.url ? h('a', { href: n.url, target: '_blank', rel: 'noopener' }, '#' + n.id) : '', n.status === 'closed' ? ' · ✅ resolved' : ' · open');
  return h('span', { class: 'tiny', style: { marginLeft: '6px', color: '#b06a00' } }, n.error ? '📤 Note waiting for internet' : '📤 Note waiting to send');
}

let FX_TAB = 'pending';
async function secFixes(b) {
  b.append(h('h2', {}, '✏ Place fixes', helpLink('placefixesadmin')));
  let F;
  try { F = await api('/api/admin/fixes'); } catch (e) { b.append(h('div', { class: 'note warn' }, e.message)); return; }
  const redraw = () => { b.innerHTML = ''; secFixes(b); };
  // settings
  const st = h('div', { class: 'note' });
  st.append(check('Send approved fixes to OpenStreetMap as Notes', F.settings.send_notes, async x => { await api('/api/admin/fixes/settings', { body: { send_notes: x } }); },
    'A Note is a public message on the map that volunteer mappers read and fix for everyone. Only the place, the fix and the note are sent, never names. You can still choose for each fix.'),
  h('span', {}, helpLink('osmnotes')));
  if (F.queue) st.append(h('div', { class: 'row', style: { gap: '8px', alignItems: 'center', marginTop: '6px' } },
    h('span', { class: 'small' }, `📤 Waiting for internet: ${F.queue} Note${F.queue === 1 ? '' : 's'}.`),
    h('button', { class: 'small', onclick: async e => { e.target.disabled = true; const r = await api('/api/admin/fixes/send', { body: {} }); toast(r.error ? "Couldn't send: " + r.error : `Sent ${r.sent} Note${r.sent === 1 ? '' : 's'}.`, r.error ? 'bad' : 'ok'); redraw(); } }, 'Send now')));
  b.append(st);
  // tabs
  const ret = F.approved.filter(f => f.retire);
  const tabs = h('div', { class: 'row', style: { gap: '6px', margin: '8px 0' } });
  for (const [id, label] of [['pending', `⏳ Waiting (${F.pending.length})`], ['approved', `✅ Approved (${F.approved.length})`], ['rejected', `✖ Turned down (${F.rejected.length})`]])
    tabs.append(h('button', { class: 'small' + (FX_TAB === id ? ' primary' : ''), onclick: () => { FX_TAB = id; redraw(); } }, label));
  b.append(tabs);
  const list = h('div');
  b.append(list);
  const card = (f, actions, extra) => {
    const s = fixSummary(f);
    const by = h('div', { class: 'tiny muted' }, `Suggested by ${f.by?.name || '?'} · ${ago(f.t)}` + (f.approved_by ? ` · approved by ${f.approved_by.name} ${ago(f.approved_t)}` : '') + (f.rejected_by ? ` · turned down by ${f.rejected_by.name}` : '') + (f.imported ? ' · imported' : ''));
    return h('div', { class: 'note fixrow', style: { marginBottom: '8px' } },
      h('div', {}, h('b', {}, s.title), noteChip(f)), s.line2 ? h('div', { class: 'tiny muted' }, s.line2) : '', by,
      f.note ? h('div', { class: 'small', style: { marginTop: '4px' } }, '💬 ' + f.note) : '',
      f.reason ? h('div', { class: 'small', style: { marginTop: '4px' } }, 'Reason: ' + f.reason) : '',
      s.table, extra || '',
      h('div', { class: 'row', style: { gap: '6px', marginTop: '6px', flexWrap: 'wrap' } }, ...actions));
  };
  const placeOf = f => { const t = f.target || {}; return { id: t.id, name: t.name, line2: t.line2, lat: t.lat, lon: t.lon, cat: t.cat, info: t.info }; };
  if (FX_TAB === 'pending') {
    if (!F.pending.length) list.append(h('div', { class: 'empty' }, 'Nothing waiting. Suggestions from everyone show up here, with a 🔔 for each one.'));
    for (const f of F.pending) {
      const sendBox = h('input', { type: 'checkbox', checked: F.settings.send_notes });
      const extra = h('label', { class: 'check', style: { marginTop: '6px' } }, sendBox, h('span', { class: 'small' }, 'Also tell OpenStreetMap (a public Note) ',
        h('a', { href: '#', onclick: async e => { e.preventDefault(); const r = await api('/api/admin/fixes/note_text?id=' + f.id); modal({ title: '🗒 The Note that would be sent', body: h('div', {}, h('pre', { style: { whiteSpace: 'pre-wrap' } }, r.text), h('div', { class: 'tiny muted' }, 'You can change the text after approving, before it is sent, with “Send a Note” in the Approved list.')) }); } }, 'see the text')));
      list.append(card(f, [
        h('button', { class: 'small primary', onclick: async () => { await api('/api/admin/fixes/approve', { body: { id: f.id, send_note: sendBox.checked } }); toast('✅ Approved', 'ok'); afterFixChange(); redraw(); } }, 'Approve'),
        f.kind !== 'hide' ? h('button', { class: 'small', onclick: () => (f.kind === 'add' ? openAddDialog(null, null, { fix: f, mode: 'approve', sendNote: sendBox.checked, done: redraw }) : openFixDialog(placeOf(f), { fix: f, mode: 'approve', sendNote: sendBox.checked, done: redraw })) }, 'Edit, then approve') : '',
        h('button', { class: 'small', onclick: async () => { const r = await promptBox('Turn down this fix', 'Reason (optional; the person who suggested it sees it):', ''); if (r === null) return; await api('/api/admin/fixes/reject', { body: { id: f.id, reason: r } }); toast('Turned down', 'ok'); loadState(); redraw(); } }, 'Turn down'),
        h('button', { class: 'small ghost', onclick: () => fixShowOnMap(f) }, '📍 Show on map'),
      ], extra));
    }
  } else if (FX_TAB === 'approved') {
    const q = h('input', { placeholder: 'Search the approved fixes…', style: { marginBottom: '8px' } });
    list.append(q);
    if (ret.length) list.append(h('div', { class: 'note warn', style: { marginBottom: '8px' } },
      h('b', {}, `OpenStreetMap has caught up with ${ret.length} fix${ret.length === 1 ? '' : 'es'}. `), 'They are marked below; retire them so the list stays short. ',
      h('button', { class: 'small', onclick: async () => { const r = await api('/api/admin/fixes/retire', { body: { ids: ret.map(f => f.id) } }); toast(`Retired ${r.retired}.`, 'ok'); afterFixChange(); redraw(); } }, `Retire all ${ret.length}`)));
    const rows = h('div');
    list.append(rows);
    const draw = () => {
      rows.innerHTML = '';
      const fq = q.value.trim().toLowerCase();
      const items = F.approved.filter(f => !fq || JSON.stringify([f.target?.name, f.changes?.name, f.note, f.by?.name]).toLowerCase().includes(fq));
      if (!items.length) rows.append(h('div', { class: 'empty' }, F.approved.length ? 'No match.' : 'No approved fixes yet.'));
      for (const f of items) {
        rows.append(card(f, [
          h('button', { class: 'small ghost', onclick: () => fixShowOnMap(f) }, '📍 Show on map'),
          f.kind !== 'hide' ? h('button', { class: 'small', onclick: () => (f.kind === 'add' ? openAddDialog(null, null, { fix: f, mode: 'edit', done: redraw }) : openFixDialog(placeOf(f), { fix: f, mode: 'edit', done: redraw })) }, '✏ Edit') : '',
          h('button', { class: 'small', onclick: async () => { if (!await confirmBox('Undo this fix?', 'The place goes back to how OpenStreetMap has it.')) return; await api('/api/admin/fixes/undo', { body: { id: f.id } }); toast('Undone', 'ok'); afterFixChange(); redraw(); } }, '↩ Undo'),
          (!f.osm_note || f.osm_note.state !== 'sent') ? h('button', { class: 'small', onclick: async () => {
            const r0 = await api('/api/admin/fixes/note_text?id=' + f.id);
            const txt = await noteTextBox((f.osm_note && f.osm_note.text) || r0.text);
            if (txt === null) return;
            const r = await api('/api/admin/fixes/note', { body: { id: f.id, text: txt } });
            toast(r.send.sent ? '🗒 Note sent' : '📤 Queued: it goes out when nomad1 has internet.', 'ok', 5000); redraw();
          } }, '🗒 Send a Note') : '',
          f.edit_url ? h('a', { class: 'small', href: f.edit_url, target: '_blank', rel: 'noopener', title: 'Needs internet and a free OpenStreetMap account' }, '✏ Edit on OpenStreetMap') : '',
        ], f.retire ? h('div', { class: 'small', style: { color: '#b06a00', marginTop: '4px' } }, '✅ ' + f.retire + ' ',
          h('button', { class: 'small', onclick: async () => { await api('/api/admin/fixes/retire', { body: { ids: [f.id] } }); toast('Retired', 'ok'); afterFixChange(); redraw(); } }, 'Retire')) : ''));
      }
    };
    q.oninput = draw;
    draw();
  } else {
    if (!F.rejected.length) list.append(h('div', { class: 'empty' }, 'None.'));
    for (const f of F.rejected) list.append(card(f, []));
  }
  // export / import
  const io = h('div', { class: 'note', style: { marginTop: '10px' } }, h('b', {}, 'Export / Import'),
    h('div', { class: 'tiny muted' }, 'Copy the approved fixes to another Nomad Navigator. Full Backups include them too.'),
    h('div', { class: 'row', style: { gap: '6px', marginTop: '6px', flexWrap: 'wrap' } },
      h('a', { class: 'btn small', href: '/api/admin/fixes/export', download: '' }, '⬇ Export fixes (.json)'),
      h('button', { class: 'small', onclick: () => {
        const fi = h('input', { type: 'file', accept: '.json,application/json' });
        fi.onchange = async () => {
          try { const data = JSON.parse(await fi.files[0].text()); const r = await api('/api/admin/fixes/import', { body: { data } }); toast(`Imported ${r.added}` + (r.skipped ? `, skipped ${r.skipped} already here` : ''), 'ok'); afterFixChange(); redraw(); }
          catch (e) { toast(e.message || 'Not a fixes file', 'bad'); }
        };
        fi.click();
      } }, '⬆ Import fixes…'),
      h('a', { class: 'btn small', href: '#', onclick: e => { e.preventDefault(); fixExportOsm(F.approved); } }, '📤 Export for OpenStreetMap (.csv)')));
  b.append(io);
}

function noteTextBox(text) {
  return new Promise(res => {
    let done = false;
    const ta = h('textarea', { rows: 7, style: { width: '100%' } });
    ta.value = text;
    modal({ title: '🗒 Send a Note to OpenStreetMap', help: 'osmnotes',
      body: h('div', {}, h('div', { class: 'small', style: { marginBottom: '6px' } }, 'This public text is pinned to the spot for volunteer mappers. Edit it if you like; keep names of people out. It waits for internet if there is none.'), ta),
      buttons: [{ label: 'Cancel' }, { label: 'Send', cls: 'primary', onClick: () => { done = true; res(ta.value.trim()); } }],
      onClose: () => { if (!done) res(null); } });
  });
}

function fixExportOsm(list) {
  const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [['what', 'name', 'lat', 'lon', 'fix', 'note', 'edit_on_openstreetmap'].join(',')];
  for (const f of list) {
    const t = f.target || {}, ch = f.changes || {};
    const fix = Object.entries(ch).filter(([k]) => !['lat', 'lon'].includes(k) || f.kind === 'move').map(([k, v]) => k + '=' + (typeof v === 'object' ? JSON.stringify(v) : v)).join('; ');
    lines.push([f.kind, f.kind === 'add' ? ch.name : t.name, ch.lat ?? t.lat, ch.lon ?? t.lon, fix, f.note, f.edit_url].map(esc).join(','));
  }
  const a = h('a', { href: URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })), download: 'place-fixes-for-openstreetmap.csv' });
  document.body.append(a); a.click(); a.remove();
}
