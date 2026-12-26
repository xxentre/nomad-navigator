'use strict';
/* Help topics — work offline, searchable. */
const HELP = [
  { id: 'start', title: 'Getting started', body: `
<p>Nomad Navigator finds addresses, businesses and places, plans routes and gives turn-by-turn directions — all on nomad1, with no internet.</p>
<ol>
<li><b>Search</b> in the box at the top: an address (<i>123 Main St Phoenix</i>), a business (<i>Walmart</i>), a town, or coordinates (<i>33.45, -112.07</i>).</li>
<li>Tap a result, or tap anywhere on the map, to open its card. Choose <b>🧭 Directions here</b>.</li>
<li>Pick a travel mode (car, truck/RV, motorcycle, bike, walk, scooter). Routes appear with time and distance.</li>
<li>Press <b>▶ Start</b> to navigate with spoken directions (needs your location — see <a href="#" data-help="location">Your location</a>).</li>
</ol>
<p>The first time Nomad Navigator is set up, an Admin must build the road data in ⚙ › 🛠 Admin › 🗺 Road data. Until then the map works but search and directions don't.</p>` },
  { id: 'search', title: 'Searching', body: `
<ul>
<li>Type at least 2 letters. Results nearest the middle of the map come first.</li>
<li>You can shorten words: <i>st</i> = street, <i>ave</i> = avenue, <i>n</i> = north and so on.</li>
<li>Add a town or state to narrow it down: <i>Main St Prescott</i>, <i>Springfield IL</i>.</li>
<li><b>Parks, forests, lakes and rivers</b> are found by name (<i>Grand Canyon</i>, <i>Lake Powell</i>, <i>Colorado River</i>). Choosing one draws its outline on the map and zooms to it; ✕ on the card clears it. The card lists a few visitor centers, viewpoints or parking areas inside it.</li>
<li><b>Directions to a park or lake</b> go to the nearest road, since its middle may be far from any. For a particular entrance or visitor center, pick it from the card or search for it.</li>
<li><b>Tap the map</b> inside a park or forest and the card says which one you're in.</li>
<li>Coordinates work in decimal (<i>33.4484, -112.0740</i>) or degrees/minutes/seconds (<i>33°26'54"N 112°04'26"W</i>).</li>
<li>Use ↑ ↓ and Enter to pick a result with the keyboard.</li>
</ul>
<p><b>Missing an address?</b> Search uses OpenStreetMap. Addresses are very complete in most towns and cities but some rural addresses are missing. If the house number isn't found, search for the street and tap the spot on the map.</p>` },
  { id: 'parks', title: 'Parks tab', body: `
<p><b>🏞 Parks</b> (in the side panel) lists parks and campgrounds. Tick the kinds you want under <b>What to show</b>; everything ticked is shown together in one list:</p>
<ul><li><b>National:</b> national parks, national monuments, national recreation areas, national forests, other national areas (preserves, seashores, historical parks, wildlife refuges…).</li>
<li><b>State:</b> state parks (with state historic parks and beaches), state recreation areas, state natural areas.</li>
<li><b>Campgrounds:</b> public, private, operator unknown, and (if ticked) unnamed campsites.</li></ul>
<p><b>All</b> / <b>None</b> tick or clear them all. Choose the state (it starts at the state the map is in), sort <b>Near the map</b> or <b>A–Z</b>, and filter by name. Tap a row for its card: outline, directions, the places inside it and its activities.</p>
<p>Only states in the road data are listed. The kinds come from how parks are named in OpenStreetMap, which is uneven; if one is missing, search for it.</p>
<p><b>On the map:</b> the <b>🏞 Parks</b> button at the end of the category row (next to 🚻 Rest area) shows the same filters and puts the matching parks and campgrounds on the map, with faint outlines of the parks and forests. The filters are shared: change them in either place and both follow. See <b>Nearby: gas, food, water…</b>.</p>` },
  { id: 'campgrounds', title: 'Campgrounds: public or private', body: `
<p>Each campground is labeled from OpenStreetMap:</p>
<ul><li><b>🏛 Public:</b> run by the Forest Service, BLM, National Park Service, Army Corps, a state, county or city (from its operator).</li>
<li><b>🏛 On public land:</b> no operator recorded, but it's inside a national park, forest, monument or state park.</li>
<li><b>🏕 Private:</b> KOA, Thousand Trails, RV resorts and other businesses.</li>
<li><b>❔ Operator not recorded:</b> OpenStreetMap doesn't say. That's common.</li></ul>
<p>The card shows what's recorded: fee or free, water, toilets, showers, RVs, tents, hookups, dump station, dogs, number of sites, reservations, open months, phone and website. Check with the campground for anything important; OpenStreetMap can be out of date.</p>
<p><b>Unnamed campsites</b> (dispersed and backcountry) are shown only when you tick <i>Include unnamed campsites</i> (Parks tab) or <i>Unnamed sites</i> (⛺ Camp button). They don't appear in search.</p>
<p>The <b>⛺ Camp</b> button has the same filters: All / Public / Private, amenities and activities.</p>` },
  { id: 'amenities', title: 'Filter by amenities', body: `
<p>Tick amenities (free, water, toilets, showers, RVs, tents, hookups, dump station, dogs, no reservation) to show only campgrounds that have <b>all</b> of them.</p>
<p>Many campgrounds have no amenities recorded in OpenStreetMap. When a filter is on, those are hidden and the list says how many; tick <b>Show ones with no details too</b> to include them, marked ❔.</p>` },
  { id: 'activities', title: 'Filter by activities', body: `
<p>Tick activities to show only parks and campgrounds where they're found: hiking, mountain biking, horseback riding, fishing, boating, swimming, climbing, picnicking, viewpoints, visitor center, playground, waterfalls, hot springs, caves and off-road / OHV.</p>
<p>Activities are worked out from what is mapped: things inside a park's outline (trails, boat ramps, picnic sites, viewpoints, climbing areas…), or within about 1 km of a campground. On the card, tap an activity to see where those spots are.</p>
<p>It's only as good as OpenStreetMap's mapping there: good in popular parks, thinner in remote ones. <b>Off-road / OHV</b> is a hint, not a list of legal routes; for where riding is allowed, check the Forest Service Motor Vehicle Use Map or local rules.</p>` },
  { id: 'layers', title: 'Map layers: USGS Topo, contours, relief, 3D', body: `
<p>The <b>🗺</b> button on the map opens <b>Map layers</b>:</p>
<ul><li><b>Map: Standard</b> (Project NOMAD's map) or <b>USGS Topo</b>, the USGS topographic map. USGS Topo covers <b>the US only</b>, and shows only inside topo areas an Admin has downloaded; elsewhere the standard map shows, and a dashed line marks each area's edge.</li>
<li><b>Contours</b> and <b>Shaded relief</b> are drawn over either map, with a <b>Strength</b> slider. <b>Contour spacing</b> 40 ft (heavier, labeled lines every 200 ft) or 20 ft, which shows more in flat desert; in meters if your units are metric.</li>
<li><b>3D terrain</b> tilts the land up. Tilt with two fingers, right-drag, or the ⛰ button.</li></ul>
<p><b>Contours, relief and 3D need elevation data</b> for the part of the map you're looking at. It comes from either of these:</p>
<ul><li><b>⛰ Hills data</b> in ⚙ › Admin › Road data: elevation for every state in the road data (about 1.9 GB for 8 states). It also gives bike and walk routes their climb.</li>
<li>A <b>topo area</b> with “Contours + shaded relief” ticked (⚙ › Admin › ⛰ Topo maps). An area with only elevation, and no USGS map, is small.</li></ul>
<p>The Map layers box says whether there's elevation data here: ✅ (all of the view), ◐ (part of it) or ⚠ (none). With ⚠, Admins can press <b>➕ Add a topo area here</b>; it fills in the map view with contours only. A small ⚠ on the 🗺 button means contours or relief are on, but there's no elevation where you're looking. Tap the map to see the <b>elevation</b> of a spot.</p>
<p>Elevation comes from about 30 m data, so small cliffs and narrow washes can be missed; the USGS Topo map is the better guide there. Choices are remembered for you.</p>` },
  { id: 'topo', title: 'Topo maps (Admins)', body: `
<p><b>⚙ › Admin › ⛰ Topo maps</b> keeps topo areas on nomad1: add one before a trip, remove it afterward to get the space back. No terminal commands.</p>
<p><b>Add area:</b> name it, then choose the box: <b>Use what the map shows</b>, <b>Draw a box on the map</b> (click two corners), <b>Southwest Arizona</b>, a <b>state</b>, or a <b>park or forest</b> from search. (Counties aren't in search; draw a box instead.) Choose the layers and the detail (zoom 15 to start; 16 is about 4× the size), check the size and free space, and press <b>Download</b>. It runs in the background; <b>Pause</b> and <b>Resume</b> carry on where it stopped, even after a restart.</p>
<p>Each area can be shown on the map, turned off (files kept), <b>Updated</b> (USGS refreshes its map about once a year; you can switch to zoom 16 here), <b>Exported</b> to a file (download it, or copy it from …/topo/exports/ with scp or a USB drive) and <b>Imported</b> elsewhere without internet, or <b>Removed</b>. Overlapping areas share their map tiles: removing one deletes only what no other area needs. Places, routes, road data and the regular map aren't touched.</p>
<p><b>Download before you leave</b>: adding or updating needs internet. <b>nomad1 must be reachable</b> to see the maps. <b>Boundaries aren't permission</b>: areas like the Barry M. Goldwater Range and Yuma Proving Ground need permits or are closed; check before going.</p>
<p>Backups keep the list of areas, not the map files; after a restore, each area offers <b>Download again</b>. USGS Topo: USGS The National Map. Elevation: 3DEP and SRTM data courtesy of the U.S. Geological Survey.</p>` },
  { id: 'categories', title: 'Nearby: gas, food, water… and 🏞 Parks on the map', body: `
<p>The buttons under the search box (⛽ Gas, 🍔 Food, 🛒 Grocery, 🏥 Hospital, 💊 Pharmacy, 🛏 Lodging, ⛺ Camp, 💧 Water, 🅿 Parking, 🚻 Rest area, 🏞 Parks) put those places on the map for the part of the map you are looking at. When you move or zoom the map, the points update.</p>
<ul><li><b>Several at once:</b> the buttons switch on and off. Turn on as many as you like; each has its own icon and color. The ones you had on come back next time.</li>
<li><b>The list:</b> a heading for each category, nearest the middle of the map first. Tap a heading to fold it; its ✕ turns that one off. If none are in view, it shows the few nearest outside it.</li>
<li><b>▾ Hide list</b> folds the list to a slim bar so it doesn't cover the map; the points stay. <b>▸ Show list</b> opens it again. On a phone the bar is at the bottom. <b>✕</b> on the bar turns them all off.</li>
<li><b>🏷 Labels ▾</b> shows each place's name beside its icon: white on the dark map, black on the light map and on USGS Topo. The menu turns names on or off, sets the size (<b>Small</b>, <b>Medium</b>, <b>Large</b>) and turns on <b>Label boxes</b>, which put each name on a small box: easiest to read, but they cover more of the map. Names that would overlap are left out until you zoom in.</li>
<li><b>Numbered circles</b> are groups of places close together. Tap one to zoom in to them.</li>
<li><b>Tapping a place</b> in the list or on the map opens its card. The map keeps your zoom and only moves if the place is off screen (change this in ⚙ › My settings › <b>When I pick from a list</b>). For a park, tap <b>🔍 Zoom to the whole area</b> on its card to see all of it.</li>
<li><b>🏞 Parks</b> shows the Parks filters (kinds, amenities, activities) and the faint outlines of the listed parks and forests. ⛺ Camp has its own Public / Private chips.</li></ul>
<p>In ⚙ › My settings: <b>Category lists</b> (show, or start folded), labels on or off, <b>Label size</b>, <b>Label boxes</b>, and <b>When I pick from a list</b> (keep my zoom, or zoom in).</p>` },
  { id: 'directions', title: 'Directions and stops', body: `
<ul>
<li>Up to <b>10 stops</b>. Use <b>+ Add stop</b>, drag the ⋮⋮ handle to change the order, or ⇅ to reverse.</li>
<li>Each stop box searches as you type. <b>📍</b> uses your location. <b>🗺</b> lets you click the map to set that stop.</li>
<li>Up to 3 different routes are shown for a trip with 2 stops. Click one to choose it.</li>
<li><b>💾 Save</b> keeps the route in your places. <b>🔗 Link</b> copies a link that opens the same route on another device on your network. <b>🖨 Print</b> makes a directions sheet. <b>⬇ GPX</b> saves it for a GPS unit.</li>
</ul>` },
  { id: 'modes', title: 'Travel modes', body: `
<ul>
<li>🚗 <b>Car</b> — normal driving.</li>
<li>🚚 <b>Truck / RV</b> — avoids roads with height, weight, width or length limits lower than your vehicle (set them in ⚙ › My settings).</li>
<li>🏍 <b>Motorcycle</b>, 🛵 <b>Scooter</b> — like a car, but scooters avoid freeways.</li>
<li>🚲 <b>Bike</b> — prefers bike lanes and quiet roads.</li>
<li>🚶 <b>Walk</b> — uses sidewalks, paths and hiking trails.</li>
</ul>
<p>Public transit can't be routed offline because it needs bus and train schedules.</p>` },
  { id: 'truck', title: 'Truck / RV size', body: `
<p>In ⚙ › My settings › Truck / RV, enter your vehicle's height, width, length and weight (with the trailer if towing). Truck/RV routes then avoid low bridges, weight-limited bridges and narrow roads <b>where OpenStreetMap has those limits</b>. Always watch the signs — not every limit is mapped.</p>` },
  { id: 'avoid', title: 'Avoid highways, tolls, ferries, dirt roads', body: `
<p>Under <b>Route options</b> in Directions you can avoid highways, toll roads, ferries and unpaved roads. Your choices are remembered as your defaults. If there's no other way, the route may still use them.</p>` },
  { id: 'hills', title: 'Hills (climb and steepness)', body: `
<p>If an Admin has added <b>Hills data</b> (⚙ › Admin › Road data), bike and walking routes show the total climb, and a slider lets you choose between <i>flattest</i> and <i>don't care</i>. Without hills data the slider is hidden.</p>` },
  { id: 'navigate', title: 'Live navigation', body: `
<ul>
<li>Press <b>▶ Start</b> in Directions. The map follows you and turns with you; the green bar shows the next turn.</li>
<li>Spoken directions and a tone before each turn (choose sounds in ⚙ › Voice &amp; tones).</li>
<li>If you leave the route, a new route is made automatically.</li>
<li>🔇 mutes the voice; 🗺 shows the whole route; <b>End</b> stops.</li>
<li>The speed-limit sign shows where OpenStreetMap has the limit.</li>
<li>▶ <b>Practice</b> drives the route by itself so you can try it out indoors.</li>
</ul>
<p>Keep the screen on while navigating: the page asks the device to keep the screen awake. On a phone, the Android app N-Navigator can keep navigating with the screen off.</p>` },
  { id: 'voice', title: 'Voice and tones', body: `
<ul>
<li>⚙ › Voice &amp; tones: turn spoken directions on or off, pick a voice and its speed, and press ▶ Test.</li>
<li>Choose a tone for: <b>before a turn</b>, <b>arriving</b>, <b>notices</b> and <b>rerouting</b>.</li>
<li><b>Custom tones:</b> press <i>Upload a sound</i> and choose an mp3, wav, ogg or m4a file (up to 3 MB). It appears in every tone list. Only you can use your custom tones.</li>
<li>Voices come from your device, so they work offline. The voices you can choose depend on the device. The list shows the voices for your <b>Directions language</b> (⚙ › My settings).</li>
</ul>
<p>If you see the yellow “Click anywhere…” bar, the browser is blocking sound until you click or tap the page once.</p>` },
  { id: 'location', title: 'Your location (GPS)', body: `
<p>Browsers only share your location with pages opened with <b>https://</b>. Open <b>https://nomad1:8590</b> (after trusting nomad1's certificate once — see <a href="#" data-help="https">Trusting the certificate</a>).</p>
<p>⚙ › Location chooses where your position comes from:</p>
<ul>
<li><b>This device's location</b> — phones and tablets use their GPS (works offline). Computers without GPS (Macs included) only get a rough Wi-Fi location, which needs internet.</li>
<li><b>USB GPS receiver</b> — plug an inexpensive USB GPS puck into a computer and press <i>Connect USB GPS</i>. Works fully offline in <b>Chrome or Edge</b> over https. Safari and Firefox can't do this. Most pucks use 9600 or 4800 baud.</li>
<li><b>Off</b>.</li>
</ul>` },
  { id: 'https', title: 'Trusting the certificate (https)', body: `
<p>nomad1 makes its own security certificate. Each device must trust it <b>once</b>. After that https://nomad1:8590 opens without warnings.</p>
<p><b>Download it:</b> open <b>http://nomad1:8590/ca.crt</b> on the device (also in ⚙ › Admin › HTTPS and in About).</p>
<h4>iPhone / iPad</h4><ol><li>Open http://nomad1:8590/ca.crt in <b>Safari</b> and tap <b>Allow</b>.</li><li>Settings › General › <b>VPN &amp; Device Management</b> › <i>Nomad Navigator nomad1 CA</i> › <b>Install</b>.</li><li>Settings › General › About › <b>Certificate Trust Settings</b> › turn on <i>Nomad Navigator nomad1 CA</i>.</li></ol>
<h4>Android</h4><ol><li>Open http://nomad1:8590/ca.crt in Chrome; it downloads.</li><li>Settings › Security (or Security &amp; privacy) › More security › <b>Encryption &amp; credentials</b> › <b>Install a certificate</b> › <b>CA certificate</b> › Install anyway › pick the downloaded file.</li></ol>
<h4>Mac</h4><ol><li>Download http://nomad1:8590/ca.crt and double-click it. It opens Keychain Access (System keychain).</li><li>Double-click <i>Nomad Navigator nomad1 CA</i> › Trust › <b>When using this certificate: Always Trust</b>. Close and enter your password.</li><li>Firefox: Settings › Privacy &amp; Security › Certificates › View Certificates › Authorities › Import.</li></ol>
<h4>Windows</h4><ol><li>Download http://nomad1:8590/ca.crt and double-click it › Install Certificate › Local Machine › <b>Place all certificates in: Trusted Root Certification Authorities</b> › Finish.</li></ol>
<p>Using nomad1's IP address instead of its name? An Admin adds it in ⚙ › Admin › HTTPS, then the certificate covers it too (no need to trust again).</p>` },
  { id: 'places', title: 'Saved places, folders and sharing', body: `
<ul>
<li><b>⭐ Save</b> on a card saves a place with a name, icon, color and notes. It's private to you, in <b>My places</b>.</li>
<li><b>Folders</b>: ⭐ Places › + Folder. Move places and routes into it.</li>
<li><b>Share a folder</b> (e.g. “Family places”): open the folder's ⋯ menu › Share. Give each person <b>Can edit</b> or <b>Can view</b>. Changes show up for everyone right away.</li>
<li>The folder's owner can rename it, change who it's shared with, make someone else the owner, or delete it. Others can leave it.</li>
<li><b>Send to…</b> copies one place or route to someone else; they get a 🔔 notice.</li>
<li>Admins can't see your private places.</li>
</ul>` },
  { id: 'import', title: 'Import and export', body: `
<p>⚙ › 📥 Import / Export:</p>
<ul>
<li><b>Import places</b> from CSV, GPX (waypoints), GeoJSON or KML. A CSV needs a first line with column names; at least <i>name, latitude, longitude</i>. Optional: <i>address, notes, icon, color, folder</i>.</li>
<li><b>Import tracks / routes</b> from GPX, KML or GeoJSON lines. They are saved under your routes and drawn on the map.</li>
<li><b>Export places</b> as CSV, GPX, GeoJSON or KML — all you can see, only My places, or one folder.</li>
<li>A route can be exported as GPX from the Directions tab.</li>
<li><b>Full Backup / Full Restore</b> (Admins) save or bring back everything except the road data.</li>
</ul>` },
  { id: 'backups', title: 'Backups', body: `
<p>nomad1 makes a backup every night (Admins choose the hour) and keeps the newest <b>5</b> (you can change the number). Admins find them in ⚙ › Admin › 💾 Backups to download, restore or delete. Before any restore, a backup of the current state is made first.</p>
<p>Backups hold people, places, routes, folders, settings and custom tones. Road data isn't backed up because it can be rebuilt.</p>` },
  { id: 'people', title: 'People and PINs', body: `
<ul>
<li>The first person is the Admin (⭐). Admins add people in ⚙ › Admin › 👥 People.</li>
<li>A new person can be given a starting PIN (they must change it at first sign-in) or none (they choose their own the first time).</li>
<li>Tick <b>No PIN</b> for someone who should sign in just by tapping their name.</li>
<li>Five wrong PINs pause sign-in for 1 minute.</li>
<li>Your name button (top right) › <b>Switch person</b> or <b>Sign out</b>.</li>
<li>Admins can let people use search and directions without signing in (nothing is saved then).</li>
</ul>` },
  { id: 'road', title: 'Road data (Admins)', body: `
<p>Search and directions need road data built on nomad1 from OpenStreetMap. ⚙ › Admin › 🗺 Road data:</p>
<ul>
<li>Tick states one by one, a whole region, <b>Whole US</b>, or <b>Match my installed maps</b> (the states Project NOMAD has map pictures for).</li>
<li>Sizes are shown per state, with totals and free disk space.</li>
<li><b>Apply changes</b> downloads the state files from download.geofabrik.de (needs internet <b>only while downloading</b>), then builds routing and search. A whole-US build takes a few hours. You can keep using the old data while it builds; you can cancel.</li>
<li><b>Update road data</b> downloads fresh files and rebuilds (for new roads and businesses — once or twice a year is plenty).</li>
<li><b>Keep downloads</b> keeps the state files so later changes rebuild faster (uses about 11 GB more for the whole US).</li>
<li><b>Build speed</b> and the memory box: see “Memory and CPU for building road data” and “Build speed”.</li>
<li><b>📦 Export / 📥 Import</b> copies finished road data to another computer: see “Copy road data to another computer”.</li>
</ul>` },
  { id: 'memory', title: 'Memory and CPU for building road data (Admins)', body: `
<p>Project NOMAD gives each app limits, set in <b>http://nomad1:8080 › Nomad Navigator › Edit › Resource Limits</b>: memory in MB and CPUs. Left blank, an app gets 1024 MB and 1 CPU.</p>
<p><b>Building</b> road data needs much more than <b>using</b> it. ⚙ › Admin › 🗺 Road data works out what the states you ticked need. If the limit is too small, a red box gives the numbers to type in Resource Limits. Then press <b>Save & Restart</b> in Nomad, come back and press <b>Check again</b>. Saving restarts the app for a moment, which would stop a build that is running.</p>
<p>Rough needs (estimates; Past builds shows the real highest memory use of each build):</p>
<table class="t"><tr><td>Everyday use, whole US</td><td>4096 MB, 2 CPU</td></tr><tr><td>Building one state</td><td>4096 MB</td></tr><tr><td>A region</td><td>about 6144 MB</td></tr><tr><td>Whole US, normal speed</td><td>about 14–16 GB (24576 MB is safe on a 32 GB+ computer)</td></tr><tr><td>Whole US, low-memory build</td><td>less, but slower</td></tr></table>
<p>After a build is done, you can lower the limits back to 4096 MB and 2 CPU. Raise them again before the next build; the panel tells you.</p>
<p><b>Quick way without restarting</b> (SSH tab): <code>sudo docker update --memory 24g --memory-swap 28g nomad_custom_nomad_navigator</code>. It lasts only until Nomad restarts the app.</p>
<p>If a build stops for memory, the downloaded state files are kept, so trying again doesn't download them again.</p>` },
  { id: 'buildspeed', title: 'Build speed (Admins)', body: `
<p>The routing build works on several pieces at once (“threads”). Each one holds its own data in memory, so more threads are faster but need more memory.</p>
<ul><li><b>Automatic</b> (recommended): as many threads as the CPUs allow, but fewer when the memory limit is small. When it uses fewer, the panel says “🐢 Low-memory build”.</li>
<li><b>🐢 Low-memory:</b> always 1 thread. The slowest, using the least memory. For small computers.</li>
<li><b>⚡ Fast:</b> all allowed CPUs, even if the estimate says it may not fit.</li></ul>
<p>Search and downloading aren't affected. The memory numbers are estimates: if a build still runs out, the panel says so and you can choose fewer states or import road data instead.</p>` },
  { id: 'copyroad', title: 'Copy road data to another computer (Admins)', body: `
<p>Build road data once on a computer with enough memory (like nomad1), then copy it to another Nomad Navigator. The other computer needs no build, no big memory limit and no 11 GB download.</p>
<p><b>On the computer that has the road data:</b> ⚙ › Admin › 🗺 Road data › <b>📦 Export road data</b>. Tick <b>⛰ Include hills data</b> if you want it too. It makes one <code>.tar</code> file, about the size of the road data, in <code>/opt/project-nomad/storage/nomad-navigator/roaddata/exports/</code>. Directions keep working while it runs. Then either:</p>
<ul><li>press <b>⬇ Download</b> next to it (a big download; it can continue if it stops), or</li>
<li>copy it with scp or a USB drive (the directions show the commands).</li></ul>
<p><b>On the other computer:</b> either put the file in <code>/opt/project-nomad/storage/nomad-navigator/roaddata/imports/</code> and press <b>Check again</b>, or use <b>📥 Upload a file…</b>. The upload continues by itself if the connection drops; if you close the page, choose the same file again to continue. Then press <b>Import</b>.</p>
<p>Before it is used, the import is checked: every file's checksum, the routing engine version, a test search and a test route. If anything is wrong, the road data in use stays as it was. Afterwards, Road data remembers the imported states, so <b>Update road data</b> on that computer rebuilds the same ones (that needs the build memory).</p>
<p>Both computers need Nomad Navigator 1.0.2 or newer.</p>` },
  { id: 'smallcomputers', title: 'Small computers (16 GB or less)', body: `
<p>Everyday use (search, directions, navigation) needs only about 4 GB for the whole US. Only <b>building</b> needs a lot. On a computer with 16 GB:</p>
<ul><li>Build only the states or regions you travel in. A region needs about 5–6 GB.</li>
<li>Leave Build speed on <b>Automatic</b>: it uses a low-memory build when needed.</li>
<li>Set Resource Limits to about 12288 MB while building, then back to 4096 MB.</li>
<li>For the whole US, the surest way is to <b>import road data</b> built on a bigger computer (see “Copy road data to another computer”).</li></ul>
<p>Building one state at a time doesn't help routing: all the roads must be built together as one network, or routes would stop at state lines.</p>` },
  { id: 'requirements', title: 'System requirements', body: `
<p><b>Computer running Project NOMAD</b></p>
<ul><li><b>Processor:</b> 64-bit Intel/AMD (x86_64). ARM computers (Raspberry Pi, Apple Silicon) aren't supported yet.</li>
<li><b>Memory:</b> 8 GB minimum (states or regions, or import), 16 GB for big regions, 32 GB+ to build the whole US comfortably. This app's limit is set in Project NOMAD › Edit App › Resource Limits: 4096 MB and 2 CPU for everyday use; more while building (Road data tells you).</li>
<li><b>Disk:</b> the app about 660 MB; whole-US road data 15–25 GB, with about 40 GB free while building. Kept downloads +11 GB, hills data +5–15 GB, an export file about the size of the road data. One state: about 1–2 GB.</li>
<li><b>Internet:</b> only for the first install and for downloading road data or hills data.</li>
<li><b>Map pictures:</b> the states downloaded in Project NOMAD's Maps Manager.</li></ul>
<p><b>Devices using it</b></p>
<ul><li>A recent Chrome, Edge, Firefox or Safari (with WebGL for the map); Safari on iPhone/iPad, Chrome on Android.</li>
<li>My Location needs https://nomad1:8590 and trusting nomad1's certificate once. Computers without GPS give only a rough Wi-Fi position, and only with internet.</li>
<li>USB GPS receivers: Chrome or Edge on a computer.</li>
<li>Spoken directions use the browser's voices (some have fewer voices offline).</li>
<li>Live navigation in a browser needs the screen on and the page open.</li></ul>
<p><b>Optional:</b> Nomad Messages 1.1.2 or newer, for radio positions.</p>
<p>⚙ › ℹ️ About › <b>This computer</b> shows how this computer compares.</p>` },
  { id: 'placefixes', title: 'Fixing wrong or missing places', body: `
<p>Businesses, campgrounds, parks and addresses come from <b>OpenStreetMap</b>, a free map anyone can edit. When something is wrong or missing, anyone signed in can suggest a fix, and an Admin approves it.</p>
<ul><li><b>Something wrong:</b> open the place's card and press <b>✏ Suggest a fix</b>. Choose <b>It's gone or closed</b>, <b>The name or details are wrong</b> (name, address, phone, hours, website, campground details), <b>It's in the wrong spot</b> (then tap the right spot on the map) or <b>It's the wrong kind of place</b>. Add a note about what you saw.</li>
<li><b>Something missing:</b> tap the spot on the map, then <b>➕ Add a missing place</b>. Give it a name and a kind (gas, water, campground…); it then shows on that category button like the rest.</li></ul>
<p>Your suggestion goes to the Admins; the card shows <b>⏳ waiting</b>, and you get a 🔔 when it's approved or turned down. Once approved, <b>everyone</b> sees it: hidden places disappear from search, the category buttons and the map; fixed ones show the new details with “✏ Fixed by …”.</p>
<p>Fixes are kept through every road data update. When OpenStreetMap catches up, the Admins are offered to retire them.</p>
<p>For a place only you care about (a favorite campsite, a gate code), use <b>⭐ Save</b> instead: saved places are yours, or your shared folder's.</p>
<p><b>Map pictures</b> come from Project NOMAD's map files and aren't changed by fixes, so a hidden place's name can still be printed on the map picture until NOMAD's maps are updated.</p>` },
  { id: 'placefixesadmin', title: 'Approving place fixes (Admins)', body: `
<p><b>⚙ › Admin › ✏ Place fixes</b> lists the suggestions. Each new one also sends you a 🔔, and the ⚙ button shows how many are waiting.</p>
<ul><li><b>Approve</b>: everyone sees the fix right away. <b>Edit, then approve</b> lets you correct it first. <b>Turn down</b> asks for an optional reason, which the person who suggested it sees. <b>📍 Show on map</b> shows the spot (and the old one, for a moved place).</li>
<li>Your own fixes can be approved straight away: <b>Approve it now</b> is ticked in the fix box.</li>
<li><b>✅ Approved</b>: search them, <b>✏ Edit</b>, <b>↩ Undo</b> (back to how OpenStreetMap has it), <b>🗒 Send a Note</b>, and <b>✏ Edit on OpenStreetMap</b> (needs internet and a free OpenStreetMap account).</li>
<li>After a road data update, fixes that OpenStreetMap now has itself are marked, with <b>Retire</b> (or <b>Retire all</b>). The Road data panel says how many.</li>
<li><b>Export / Import</b> copies the approved fixes to another Nomad Navigator; <b>📤 Export for OpenStreetMap</b> gives a list (CSV) to work through later. Full Backups include all fixes.</li></ul>` },
  { id: 'osmnotes', title: 'OpenStreetMap Notes', body: `
<p>Nomad Navigator never changes OpenStreetMap by itself. Instead it can leave a <b>Note</b>: a public message pinned to the map, such as “This gas station has closed”. Volunteer mappers nearby read Notes and fix the map for everyone; your next road data update then brings the fix in.</p>
<ul><li>Turn it on in <b>⚙ › Admin › ✏ Place fixes › Send approved fixes to OpenStreetMap as Notes</b>, or choose for each fix when approving.</li>
<li>Notes need no account. They are <b>public</b>, so only the place, the fix and the note are sent, never names of people, folders or anything private. <b>see the text</b> shows exactly what would be sent, and you can edit it.</li>
<li>Without internet the Notes wait (“📤 Waiting for internet”) and go out the next time nomad1 is online, or press <b>Send now</b>.</li>
<li>Each fix shows its Note: open, or ✅ resolved once a mapper has dealt with it, with a link to it on openstreetmap.org.</li></ul>` },
  { id: 'countries', title: 'Road data for other countries (Admins)', body: `
<p>Nomad Navigator can route, search and navigate outside the US. In <b>⚙ › Admin › 🗺 Road data</b>, open <b>🌎 Other countries</b> and tick the ones you want, or press a <b>⭐ Popular</b> button (Canada, Mexico, United Kingdom, Germany, France, Australia…) or a group (<b>Pan-American</b>, <b>Western Europe</b>, <b>Scandinavia</b>). Then Apply changes.</p>
<ul><li><b>Only what you tick is used.</b> Countries you don't choose take no disk, memory or download. You don't need any US states: a server in Germany can have Germany alone.</li>
<li>States and countries are built into <b>one</b> network, so a route can cross a border (for example Arizona and Mexico).</li>
<li><b>Big countries need big computers.</b> Each one shows its download size. Canada, France and Germany are several GB to download and need lots of memory to build, like the whole US. Build speed and the memory limits in the panel work the same way.</li>
<li><b>Map pictures</b> come from Project NOMAD. Install the country's map in Project NOMAD's Maps page; it shows here with 🖼, and <b>Match my installed maps</b> picks it. If NOMAD named a map file in a way Nomad Navigator doesn't recognize, it is listed under <b>🖼 Map files not matched</b>: choose <b>This map is for…</b> once.</li>
<li><b>Miles or km:</b> after the build, everyone who hasn't chosen their own units gets km, unless the road data is the US or the UK (miles). Each person can change it in ⚙ › My settings.</li>
<li><b>Addresses</b> are searched the local way too: “Hauptstraße 12” and “12 Main St” both work, and accents don't matter (“Bogota” finds Bogotá, “Strasse” finds Straße).</li>
<li><b>The map opens</b> on the road data's area for anyone using this device for the first time.</li>
<li>USGS Topo maps and the Parks tab's US park lists are for the US. Contours, shaded relief, 3D and Hills data work everywhere.</li>
<li>Updating, reminders and 🔎 Check for newer data work the same way for countries.</li></ul>` },
  { id: 'dirlang', title: 'Directions language', body: `
<p><b>⚙ › My settings › Directions language</b> sets the language of written turn-by-turn directions and of spoken directions, and the language of place names on the map where the map has them.</p>
<ul><li>English, Español, Français, Deutsch, Italiano, Português, Nederlands, Svenska, Norsk, Dansk, Suomi, Polski, Čeština and Ελληνικά.</li>
<li>Spoken directions need a voice in that language on your device. If your device has none, it uses the closest it has. ⚙ › Voice &amp; tones shows the voices for the chosen language.</li>
<li>The rest of Nomad Navigator's buttons and Help stay in English.</li>
<li>Each person chooses their own; it follows them to every device.</li></ul>` },
  { id: 'roadupdate', title: 'When to update road data (Admins)', body: `
<p>Streets don't change much. New and closed businesses, new subdivisions and new roads are what slowly go out of date. Update the road data:</p>
<ul><li><b>once or twice a year;</b></li>
<li><b>before a big trip,</b> if it's more than about 6 months old;</li>
<li><b>when something is missing:</b> a new road, an address, or a business that opened or closed.</li></ul>
<p>To update: <b>⚙ › Admin › 🗺 Road data › 🔄 Update road data</b>. It needs internet and the same memory limits as the first build; directions keep working on the old data until the new build finishes.</p>
<p><b>How old is it?</b> The Road data panel and ⚙ › ℹ️ About show “OpenStreetMap from June 2026 (6 months old)”. It turns amber once it's past the reminder age.</p>
<p><b>Reminder:</b> <b>Remind me when road data is older than</b> Off, 3, 6 (to start) or 12 months. Admins then get a 🔔 notice once, and again a month later if it still hasn't been updated, and a note at the top of the Road data panel. <b>Remind me later</b> waits a month; <b>Don't remind me for this data</b> stops it until the next build or import.</p>
<p><b>🔎 Check for newer data</b> (needs internet) asks the download server how new each state's file is, without downloading anything, and tells you how much newer it is and how big the download would be. <b>Check automatically once a week</b> does this by itself when nomad1 has internet and sends a 🔔 notice when newer data is found.</p>
<p>Hills data doesn't need updating: the land doesn't change.</p>` },
  { id: 'hillsdata', title: 'Hills data (Admins)', body: `
<p>Tick <b>Hills data</b> in Road data and Apply. nomad1 downloads elevation for the chosen states (free NASA SRTM data from Amazon's open-data service) and rebuilds. Bike and walking routes then show the climb and can avoid hills. Contours, shaded relief, 3D terrain and tap-for-elevation also work everywhere in those states.</p>
<p>To remove it later: untick Hills data, Apply (rebuild), then <i>Remove hills files</i>.</p>` },
  { id: 'mapsmissing', title: 'Blank areas on the map', body: `
<p>Map pictures come from Project NOMAD's own maps (its Maps Manager), shared read-only. States you haven't downloaded there show only a rough world map, but search and directions still work there if the Road data includes them. Download more states in Project NOMAD's Maps Manager and they appear here automatically.</p>` },
  { id: 'radio', title: 'Radio positions (Meshtastic)', body: `
<p>When an Admin turns it on (⚙ › Admin › 📡 Radio positions), the map shows where your Meshtastic radios last reported, with the person's name and color, how long ago, battery, and an optional trail. Tap a dot for <b>Directions to here</b>.</p>
<ul>
<li>Positions come through <b>Nomad Messages 1.1.2 or newer</b>, which holds the one connection to the base radio. Paste the same key in both apps' Admin panels.</li>
<li>Works with <b>any Meshtastic radio</b> that sends its position on a channel your base radio shares: GPS models, radios using a phone's location through the Meshtastic app, and radios with a fixed position. MeshCore radios don't appear.</li>
<li>Dots move as often as each radio sends its position (set in the Meshtastic app).</li>
<li>⚙ › My settings › <b>Hide my radio's position</b> hides yours from others (matched by your name in Nomad Messages).</li>
</ul>` },
  { id: 'android', title: 'N-Navigator for Android', body: `
<p>An Android app, N-Navigator, is planned as the next step. It will use the phone's GPS directly (works with no internet), keep navigating with the screen off, and include its own download link here once it's built.</p>` },
  { id: 'trouble', title: 'Troubleshooting', body: `
<ul>
<li><b>“Road data hasn't been built yet”</b> — an Admin needs to build it (⚙ › Admin › Road data).</li>
<li><b>“Isn't near any road”</b> — the point is outside the states in the road data, or far from a road. Move the point onto a road.</li>
<li><b>No location</b> — open the https:// address, allow location when asked, and check ⚙ › Location.</li>
<li><b>No sound</b> — click the page once; check ⚙ › Voice &amp; tones; check the device volume.</li>
<li><b>Page looks old after an update</b> — press Ctrl+Shift+R (Cmd+Shift+R on a Mac) once.</li>
<li><b>Certificate warning</b> — trust nomad1's certificate (see <a href="#" data-help="https">Trusting the certificate</a>).</li>
</ul>` },
  { id: 'safety', title: 'Safety and disclaimer', body: `
<p>Nomad Navigator is a navigation aid, not a replacement for your own judgment.</p>
<ul><li><b>Always obey road signs, closures and local laws.</b> They come before the app's directions.</li>
<li><b>Map data can be wrong or out of date.</b> Roads, addresses, businesses, speed limits and turn rules come from OpenStreetMap volunteers, and offline data gets older over time. Wrong places can be fixed with ✏ Suggest a fix.</li>
<li><b>Truck and RV limits aren't guaranteed.</b> Height, width and weight limits are only as complete as the map data. Check clearances yourself.</li>
<li><b>A road or trail on the map isn't permission to use it.</b> It may be closed, private, seasonal, or unsafe for your vehicle. Check access and permit rules before you go.</li>
<li><b>Don't use the device while driving.</b> Set your route before you leave, or let a passenger do it.</li>
<li><b>Don't rely on it alone in remote areas or emergencies.</b> Carry paper maps, and tell someone your plans.</li></ul>
<p>Nomad Navigator is provided “as is”, without warranty of any kind, as stated in its MIT License. You use it at your own risk.</p>
<p><b>The notice:</b> each person sees it once and presses <b>I understand</b>; it's remembered on nomad1 for all their devices. <b>Later</b> closes it until the next time, and ▶ Start navigation waits until it's been accepted. With 🔍 Just look things up it's remembered on that device. It only shows again if the notice changes. Admins can see who has accepted it in ⚙ › Admin › 👥 People. You can read it any time in ⚙ › ℹ️ About.</p>` },
  { id: 'privacy', title: 'Where the data comes from', body: `
<ul>
<li>Roads, addresses and businesses: <b>OpenStreetMap</b> (© OpenStreetMap contributors, ODbL), downloaded as state files from Geofabrik.</li>
<li>Routing: built on nomad1 by the open-source Valhalla engine.</li>
<li>Map pictures: Project NOMAD's Protomaps files. Map drawing: MapLibre.</li>
<li>Hills: NASA SRTM elevation, if added.</li>
</ul>
<p>nomad1 only downloads; nothing about you, your places or your trips is sent anywhere. After the road data is built, no internet is needed.</p>` },
  { id: 'keys', title: 'Keyboard shortcuts', body: `
<ul><li><span class="kbd">/</span> search</li><li><span class="kbd">Esc</span> close a box</li><li><span class="kbd">↑</span> <span class="kbd">↓</span> <span class="kbd">Enter</span> pick a search result</li><li><span class="kbd">?</span> help</li></ul>` },
];

function openHelp(topicId) {
  const list = h('div', { style: { width: '240px', flex: 'none', borderRight: '1px solid var(--line)', overflow: 'auto', padding: '8px' } });
  const body = h('div', { class: 'help-body', style: { flex: 1, overflow: 'auto', padding: '4px 18px' } });
  const q = h('input', { type: 'search', placeholder: '🔍 Search help', style: { marginBottom: '8px' } });
  const show = id => {
    const t = HELP.find(x => x.id === id) || HELP[0];
    body.innerHTML = `<h3>${esc(t.title)}</h3>` + t.body;
    $$('a[data-help]', body).forEach(a => a.onclick = e => { e.preventDefault(); show(a.dataset.help); });
    $$('.help-topic', list).forEach(el => el.style.fontWeight = el.dataset.id === t.id ? '700' : '');
  };
  const render = () => {
    const term = q.value.trim().toLowerCase();
    $$('.help-topic', list).forEach(el => el.remove());
    const hits = HELP.filter(t => !term || (t.title + ' ' + t.body.replace(/<[^>]+>/g, ' ')).toLowerCase().includes(term));
    for (const t of hits) list.append(h('div', { class: 'help-topic', 'data-id': t.id, onclick: () => show(t.id) }, t.title));
    if (!hits.length) list.append(h('div', { class: 'help-topic muted' }, 'Nothing found.'));
    else if (term) show(hits[0].id);
  };
  q.oninput = render;
  list.append(q);
  const wrap = h('div', { style: { display: 'flex', height: '100%', minHeight: '0' } }, list, body);
  const m = modal({ title: '❓ Help', body: wrap, wide: true, buttons: [] });
  m.body.style.padding = '0';
  render(); show(topicId || 'start');
  if (innerWidth < 760) { wrap.style.flexDirection = 'column'; list.style.width = 'auto'; list.style.maxHeight = '35%'; list.style.borderRight = '0'; }
}
