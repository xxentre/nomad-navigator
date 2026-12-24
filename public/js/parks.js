'use strict';
/* 🏞 Parks tab (1.0.4): national and state parks and campgrounds with tick boxes, amenities and activities.
   Also the campground details on the card and the filters on the ⛺ Camp button. */

const PARK_KINDS = [
  ['National', [['np', '🏞', 'National parks'], ['nm', '🗿', 'National monuments'], ['nra', '🚤', 'National recreation areas'], ['nf', '🌲', 'National forests'], ['no', '🏛', 'Other national areas']]],
  ['State', [['sp', '🌳', 'State parks'], ['sra', '🛶', 'State recreation areas'], ['sna', '🌿', 'State natural areas']]],
  ['Campgrounds', [['cpub', '⛺', 'Public campgrounds'], ['cpriv', '🏕', 'Private campgrounds'], ['cunk', '❔', 'Operator unknown']]],
];
const PARK_ICON = { np: '🏞', nm: '🗿', nra: '🚤', nf: '🌲', no: '🏛', sp: '🌳', sra: '🛶', sna: '🌿', cpub: '⛺', cpriv: '🏕', cunk: '⛺' };
const AMEN = [['free', '💲', 'Free'], ['water', '💧', 'Drinking water'], ['toilets', '🚻', 'Toilets'], ['shower', '🚿', 'Showers'], ['rv', '🚐', 'RVs allowed'],
  ['tents', '⛺', 'Tents allowed'], ['power', '🔌', 'Electric hookups'], ['dump', '🚽', 'Dump station'], ['dogs', '🐕', 'Dogs allowed'], ['noresv', '📅', 'No reservation needed']];
const ACTS = [['hike', '🥾', 'Hiking'], ['mtb', '🚵', 'Mountain biking'], ['horse', '🐎', 'Horseback riding'], ['fish', '🎣', 'Fishing'], ['boat', '🚤', 'Boating'],
  ['swim', '🏊', 'Swimming'], ['climb', '🧗', 'Climbing'], ['picnic', '🧺', 'Picnicking'], ['view', '🔭', 'Scenic viewpoints'], ['visitor', '🏛', 'Visitor center'],
  ['play', '🛝', 'Playground'], ['waterfall', '💦', 'Waterfalls'], ['hotspring', '♨', 'Hot springs'], ['cave', '🕳', 'Caves'], ['ohv', '🚙', 'Off-road / OHV']];
const ACT_MAP = Object.fromEntries(ACTS.map(a => [a[0], a]));
const CAMP_CATS = ['tourism=camp_site', 'tourism=caravan_site'];
const isCampKind = t => t === 'cpub' || t === 'cpriv' || t === 'cunk';
const KIND_WORDS = { np: ['national park', 'national parks'], nm: ['national monument', 'national monuments'], nra: ['national recreation area', 'national recreation areas'],
  nf: ['national forest', 'national forests'], no: ['other national area', 'other national areas'], sp: ['state park', 'state parks'], sra: ['state recreation area', 'state recreation areas'],
  sna: ['state natural area', 'state natural areas'], cpub: ['public campground', 'public campgrounds'], cpriv: ['private campground', 'private campgrounds'], cunk: ['campground with no operator recorded', 'campgrounds with no operator recorded'] };
const PK = { data: null, items: [], offset: 0, busy: false, seq: 0, q: '' };

function parkPrefs() { return Object.assign({ types: ['np', 'sp'], need: [], acts: [], unknown: false, unnamed: false, sort: 'near', state: 'here', camp_who: 'all' }, prefs().parks || {}); }
function setParkPrefs(part, reload = true) {
  const p = Object.assign(parkPrefs(), part);
  savePrefs({ parks: p });
  if (S.me) S.me.prefs.parks = p;
  if (reload) { PK.offset = 0; loadParks(); }
  else if (TAB === 'parks') { PK.offset = 0; loadParks(); }   // the 🏞 Parks button changed the shared filters
  if (reload && typeof catOn === 'function' && catOn().has('parks')) refreshCats(true);
}
function toggleIn(list, v) { const s = new Set(list); s.has(v) ? s.delete(v) : s.add(v); return [...s]; }

function chip(on, icon, label, onclick, title) {
  return h('button', { class: 'chip' + (on ? ' on' : ''), title: title || label, onclick }, h('span', { class: 'ck' }, on ? '☑' : '☐'), ' ', icon, ' ', label);
}

function renderParks() {
  const pp = parkPrefs();
  const wrap = h('div', { class: 'parks' });
  if (!S.boot.road.ready) {
    wrap.append(h('div', { class: 'note warn' }, '🗺 The Parks list needs road data. ', S.me?.admin ? h('a', { href: '#', onclick: e => { e.preventDefault(); openSettings('road'); } }, 'Build it now') : 'Ask an Admin to build it in ⚙ › Admin › Road data.'));
    return wrap;
  }
  // kinds (folds away to save room, mostly for phones)
  const nOn = pp.types.length + (pp.unnamed ? 1 : 0);
  const kinds = h('details', { class: 'pk-kinds', open: lsGet('pkKindsOpen', true) || undefined, ontoggle: e => lsSet('pkKindsOpen', e.target.open) },
    h('summary', { class: 'pk-sum' }, '🏞 What to show', h('span', { class: 'tiny muted' }, ` (${nOn} ticked)`)));
  for (const [group, list] of PARK_KINDS) {
    const row = h('div', { class: 'chips' }, h('div', { class: 'pk-g' }, group, group === 'Campgrounds' ? helpLink('campgrounds') : null));
    for (const [code, ic, label] of list) row.append(chip(pp.types.includes(code), ic, label, () => setParkPrefs({ types: toggleIn(pp.types, code) })));
    if (group === 'Campgrounds') row.append(chip(pp.unnamed, '📍', 'Include unnamed campsites', () => setParkPrefs({ unnamed: !pp.unnamed }), 'Dispersed and backcountry sites with no name'));
    kinds.append(row);
  }
  kinds.append(h('div', { class: 'row wrap', style: { gap: '6px', margin: '2px 0 6px' } },
    h('button', { class: 'small', onclick: () => setParkPrefs({ types: PARK_KINDS.flatMap(g => g[1].map(k => k[0])) }) }, 'All'),
    h('button', { class: 'small', onclick: () => setParkPrefs({ types: [] }) }, 'None'), helpLink('parks')));
  wrap.append(kinds);
  // amenities (campgrounds) and activities
  const anyCamp = pp.types.some(isCampKind);
  if (anyCamp) wrap.append(filterBlock('🔧 Amenities (campgrounds)', AMEN, pp.need, v => setParkPrefs({ need: toggleIn(pp.need, v) }), 'amenities'));
  wrap.append(filterBlock('🎯 Activities', ACTS, pp.acts, v => setParkPrefs({ acts: toggleIn(pp.acts, v) }), 'activities'));
  if (pp.need.length || pp.acts.length) wrap.append(h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: pp.unknown, onchange: e => setParkPrefs({ unknown: e.target.checked }) }), h('span', {}, 'Show ones with no details too (marked ❔)')));
  // state, sort, filter
  const stSel = h('select', { onchange: e => setParkPrefs({ state: e.target.value }) },
    h('option', { value: 'here', selected: pp.state === 'here' }, '📍 The state the map is in'),
    h('option', { value: '', selected: pp.state === '' }, 'All states'));
  const rs = (PK.data && PK.data.road_states) || [];
  for (const [c, n] of rs) stSel.append(h('option', { value: c, selected: pp.state === c }, n));
  const sortSel = h('select', { onchange: e => setParkPrefs({ sort: e.target.value }) },
    h('option', { value: 'near', selected: pp.sort === 'near' }, 'Near the map'), h('option', { value: 'az', selected: pp.sort === 'az' }, 'A–Z'));
  const filt = h('input', { type: 'search', placeholder: 'Filter by name', value: PK.q });
  let tmr = null;
  filt.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(() => { PK.q = filt.value; PK.offset = 0; loadParks(); }, 250); });
  wrap.append(h('div', { class: 'pk-row' }, stSel, sortSel), filt);
  wrap.append(h('div', { id: 'pk-list' }, PK.data ? null : h('div', { class: 'muted small', style: { padding: '8px 0' } }, 'Loading…')));
  setTimeout(() => { if (PK.data) drawParkList(); else loadParks(); }, 0);
  return wrap;
}

function filterBlock(title, list, on, toggle, help) {
  const d = h('details', { class: 'pk-f', open: on.length > 0 || undefined },
    h('summary', {}, title, on.length ? h('span', { class: 'tiny muted' }, ` (${on.length} ticked)`) : null, ' ', helpLink(help)));
  const row = h('div', { class: 'chips' });
  for (const [code, ic, label] of list) row.append(chip(on.includes(code), ic, label, () => toggle(code)));
  if (on.length) row.append(h('button', { class: 'small ghost', onclick: () => { for (const c of on) toggle(c); } }, 'Clear'));
  d.append(row);
  return d;
}

async function loadParks(more = false) {
  const pp = parkPrefs();
  const seq = ++PK.seq;
  const ctr = map ? map.getCenter() : { lat: 39.5, lng: -98.4 };
  const qs = new URLSearchParams({ types: pp.types.join(','), need: pp.need.join(','), acts: pp.acts.join(','), unknown: pp.unknown ? '1' : '0', unnamed: pp.unnamed ? '1' : '0', sort: pp.sort, state: pp.state, q: PK.q || '', offset: more ? PK.offset : 0, lat: ctr.lat, lon: ctr.lng });
  try {
    const r = await api('/api/parks?' + qs);
    if (seq !== PK.seq) return;
    if (more) PK.items = PK.items.concat(r.items); else PK.items = r.items;
    PK.offset = PK.items.length;
    PK.data = r;
    if (TAB === 'parks') {
      if (!more && !$('#pk-list')) renderPanel();
      drawParkList();
    }
  } catch (e) { if ($('#pk-list')) $('#pk-list').textContent = '⚠ ' + e.message; }
}

function drawParkList() {
  const box = $('#pk-list'); if (!box || !PK.data) return;
  const r = PK.data, pp = parkPrefs();
  box.innerHTML = '';
  // the state picker learns the road-data states on the first load
  const sel = $('.pk-row select'); if (sel && sel.options.length <= 2 && r.road_states?.length) { for (const [c, n] of r.road_states) sel.append(h('option', { value: c, selected: pp.state === c }, n)); }
  if ((r.version || 0) < 3 && pp.types.some(isCampKind)) box.append(h('div', { class: 'note warn small' }, '⛺ Campgrounds need road data built with 1.0.4 or newer. ', S.me?.admin ? h('a', { href: '#', onclick: e => { e.preventDefault(); openSettings('road'); } }, 'Rebuild it') : 'Ask an Admin to rebuild it.'));
  if ((r.version || 0) < 2) box.append(h('div', { class: 'note warn small' }, '🏞 Parks need road data built with 1.0.3 or newer. ', S.me?.admin ? h('a', { href: '#', onclick: e => { e.preventDefault(); openSettings('road'); } }, 'Rebuild it') : 'Ask an Admin to rebuild it.'));
  if (!pp.types.length) { box.append(h('div', { class: 'muted small', style: { padding: '8px 0' } }, 'Tick at least one kind above.')); return; }
  const parts = Object.entries(r.counts || {}).map(([k, n]) => n + ' ' + (KIND_WORDS[k] ? KIND_WORDS[k][n === 1 ? 0 : 1] : (r.labels[k] || k).toLowerCase()));
  box.append(h('div', { class: 'small', style: { margin: '6px 0 2px', fontWeight: 600 } }, r.total ? parts.join(' · ') : 'Nothing found',
    r.state ? h('span', { class: 'muted', style: { fontWeight: 400 } }, ' in ' + ((r.road_states || []).find(x => x[0] === r.state)?.[1] || r.state)) : (pp.state === 'here' ? h('span', { class: 'muted', style: { fontWeight: 400 } }, ' (the map is outside the road data, so all states are shown)') : null)));
  if (r.hidden) box.append(h('div', { class: 'tiny muted' }, `${r.hidden} more have no details recorded in OpenStreetMap. `, h('a', { href: '#', onclick: e => { e.preventDefault(); setParkPrefs({ unknown: true }); } }, 'Show them too')));
  for (const x of PK.items) {
    const acts = Object.keys(x.acts || {}).filter(a => ACT_MAP[a]).slice(0, 8).map(a => ACT_MAP[a][1]).join(' ');
    let sub = x.type_label + (x.states?.length ? ' · ' + x.states.join(', ') : '');
    if (isCampKind(x.type)) sub = whoText(x.who, x.info) + (x.states?.length ? ' · ' + x.states.join(', ') : '');
    box.append(h('div', { class: 'res pk-item', onclick: () => openParkItem(x) },
      h('div', { class: 'ri' }, PARK_ICON[x.type] || '📍'),
      h('div', { class: 'grow' }, h('div', { class: 'rn' }, x.name, x.unknown ? h('span', { class: 'tiny muted', title: 'No details recorded' }, ' ❔') : null), h('div', { class: 'rl' }, sub), acts ? h('div', { class: 'tiny', style: { letterSpacing: '1px' } }, acts) : null),
      x.km != null ? h('div', { class: 'rd' }, fmtDist(x.km * 1000)) : null));
  }
  if (PK.items.length < r.total) box.append(h('button', { class: 'small', style: { margin: '8px 0' }, onclick: () => loadParks(true) }, `Show more (${r.total - PK.items.length} left)`));
  box.append(h('div', { class: 'tiny muted', style: { margin: '10px 0' } }, 'Only states in the road data are listed. Not listed? Search for it: OpenStreetMap names some parks and campgrounds unevenly.'));
}

function whoText(who, info) {
  if (who === 'pub') return '🏛 Public' + (info?.op ? ' · ' + info.op : '');
  if (who === 'land') return '🏛 On public land' + (info?.land ? ' · ' + info.land : '');
  if (who === 'priv') return '🏕 Private' + (info?.op ? ' · ' + info.op : '');
  return '❔ Operator not recorded';
}

function openParkItem(x) {
  if (!x.area || prefs().list_zoom !== 'zoom') flyTo(x.lat, x.lon, 14);
  showCard(x);
}

/* ---------- campground and activity details on the card ---------- */
const YES = v => v && v !== 'no';
async function loadPlaceIntoCard(card, it) {
  let d;
  try { d = await api('/api/place?id=' + encodeURIComponent(it.id)); } catch { return; }
  if (!card.isConnected) return;
  const box = $('.place-extra', card); if (!box) return;
  box.innerHTML = '';
  const info = d.info || {};
  if (CAMP_CATS.includes(d.cat)) {
    box.append(h('div', { class: 'small', style: { margin: '4px 0' } }, whoText(d.who || info.who, info)));
    const am = [];
    const show = (ok, ic, label) => am.push(h('span', { class: 'amen' + (ok ? '' : ' no') }, (ok ? '✓ ' : '✗ ') + ic + ' ' + label));
    if (info.fee) am.push(h('span', { class: 'amen' }, info.fee === 'no' ? '✓ 💲 Free' : '💲 Fee charged'));
    if (info.water) show(YES(info.water), '💧', 'Water');
    if (info.toilets) show(YES(info.toilets), '🚻', 'Toilets');
    if (info.shower) show(YES(info.shower), '🚿', 'Showers');
    if (info.caravans) show(YES(info.caravans), '🚐', 'RVs');
    if (info.tents) show(YES(info.tents), '⛺', 'Tents');
    if (info.power) show(YES(info.power), '🔌', 'Hookups');
    if (info.dump) show(YES(info.dump), '🚽', 'Dump station');
    if (info.dog) show(['yes', 'leashed', 'unleashed', 'outside'].includes(info.dog), '🐕', 'Dogs');
    if (am.length) box.append(h('div', { class: 'amens' }, am));
    else box.append(h('div', { class: 'tiny muted' }, 'No amenities recorded in OpenStreetMap.'));
    const more = [];
    if (info.capacity) more.push(info.capacity + ' sites');
    if (info.reservation) more.push({ required: 'Reservation required', recommended: 'Reservation recommended', yes: 'Takes reservations', no: 'No reservation needed' }[info.reservation] || 'Reservations: ' + info.reservation);
    if (info.hours) more.push('Open: ' + info.hours);
    if (info.backcountry === 'yes') more.push('Backcountry');
    if (more.length) box.append(h('div', { class: 'tiny muted' }, more.join(' · ')));
    if (info.phone || info.website) box.append(h('div', { class: 'tiny', style: { wordBreak: 'break-all' } }, info.phone ? '📞 ' + info.phone + '  ' : '', info.website ? '🌐 ' + info.website : ''));
  }
  if (info.acts) box.append(actsLine(it, info.acts, CAMP_CATS.includes(d.cat) ? 'Within about 1 km' : 'Activities'));
}

function actsLine(it, acts, title) {
  const keys = Object.keys(acts || {}).filter(a => ACT_MAP[a]);
  if (!keys.length) return h('div');
  const row = h('div', { class: 'acts' }, h('span', { class: 'tiny muted' }, title + ': '));
  for (const a of keys) {
    const [code, ic, label] = ACT_MAP[a];
    const n = acts[a];
    const txt = code === 'hike' && n > 1 ? `${ic} Hiking (${n} trails)` : code === 'ohv' && n > 1 ? `${ic} Off-road (${n})` : n > 1 && ['view', 'picnic', 'boat', 'climb', 'waterfall', 'cave', 'hotspring'].includes(code) ? `${ic} ${n} ${label.toLowerCase()}` : `${ic} ${label}`;
    row.append(h('button', { class: 'chip small', title: 'Show where on the map', onclick: () => showActPoints(it, code) }, txt));
  }
  return row;
}

async function showActPoints(it, act) {
  try {
    const r = await api(`/api/acts?id=${encodeURIComponent(it.id)}&act=${act}`);
    setSource('actpts', { type: 'FeatureCollection', features: r.points.map(p => ({ type: 'Feature', geometry: { type: 'Point', coordinates: p }, properties: {} })) });
    if (r.points.length) fitCoords(r.points.concat([[it.lon, it.lat]]), 80);
    toast(`${ACT_MAP[act][1]} ${r.points.length} spot${r.points.length === 1 ? '' : 's'} shown on the map.`);
  } catch (e) { toast(e.message, 'bad'); }
}

/* ---------- filters on the ⛺ Camp button ---------- */
function campFilterBar(rerun, hidden) {
  const pp = parkPrefs();
  const set = (part) => { setParkPrefs(part, false); setTimeout(rerun, 50); };
  const bar = h('div', { class: 'campbar', onmousedown: e => e.preventDefault() });
  const who = h('div', { class: 'chips' });
  for (const [v, l] of [['all', 'All'], ['public', '🏛 Public'], ['private', '🏕 Private']]) who.append(h('button', { class: 'chip' + (pp.camp_who === v ? ' on' : ''), onclick: () => set({ camp_who: v }) }, l));
  who.append(h('button', { class: 'chip' + (pp.unnamed ? ' on' : ''), onclick: () => set({ unnamed: !pp.unnamed }) }, (pp.unnamed ? '☑' : '☐') + ' Unnamed sites'));
  bar.append(who);
  const more = h('details', { open: (pp.need.length || pp.acts.length) ? true : undefined }, h('summary', { class: 'small' }, '🔧 Amenities and 🎯 activities' + ((pp.need.length + pp.acts.length) ? ` (${pp.need.length + pp.acts.length} ticked)` : '')));
  const r1 = h('div', { class: 'chips' }); for (const [c, ic, l] of AMEN) r1.append(chip(pp.need.includes(c), ic, l, () => set({ need: toggleIn(pp.need, c) })));
  const r2 = h('div', { class: 'chips' }); for (const [c, ic, l] of ACTS) r2.append(chip(pp.acts.includes(c), ic, l, () => set({ acts: toggleIn(pp.acts, c) })));
  more.append(r1, r2);
  if (pp.need.length || pp.acts.length) more.append(h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: pp.unknown, onchange: e => set({ unknown: e.target.checked }) }), h('span', {}, 'Show ones with no details too (❔)')));
  bar.append(more);
  if (hidden) bar.append(h('div', { class: 'tiny muted' }, `${hidden} more nearby have no details recorded.`));
  return bar;
}
function campQuery() {
  const pp = parkPrefs();
  return new URLSearchParams({ who: pp.camp_who || 'all', need: pp.need.join(','), acts: pp.acts.join(','), unknown: pp.unknown ? '1' : '0', unnamed: pp.unnamed ? '1' : '0' }).toString();
}
