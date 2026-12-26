# Nomad Navigator change log

## 1.3.0 — 2026-12-26
- ⚠ Safety notice: each person sees it once and presses I understand (remembered on nomad1 for all their devices; once per device for Just look things up). Later closes it until next time; ▶ Start navigation waits for it. It shows again only if the notice changes.
- Admins see who has accepted it, and when, in ⚙ › Admin › 👥 People; it's in the Activity log too.
- New Help topic Safety and disclaimer; a link in ⚙ › ℹ️ About; a disclaimer line on printed directions; a short reminder at the start of navigation.
- The README has a Safety and disclaimer section.
- No road data rebuild needed.

## 1.2.0 — 2026-12-25
- 🌎 Other countries in ⚙ › Admin › 🗺 Road data: a curated list of 48 countries and territories (US territories, Canada & Mexico, Central America, the Caribbean, South America, Europe, Australia & New Zealand, southern Africa), with ⭐ Popular buttons and the Pan-American, Western Europe and Scandinavia groups.
- Only what's ticked is downloaded and built; a country can be built alone, without US states. States and countries form one network, so routes cross borders.
- Country map files from Project NOMAD (mx_20261225_z15.pmtiles…) are recognized; files with other names can be matched with “This map is for…”.
- Directions language (14 languages) for written and spoken directions, voices and map names.
- Kilometers to start outside the US and UK, a km/h speed-limit sign, and Truck/RV sizes in meters and tonnes.
- Search: house numbers after the street, accents and ß/ø/å ignored, English names found.
- The map opens on the road data's area on a new device; USGS Topo marked US only.
- New Help topics: Road data for other countries, Directions language.
- No road data rebuild needed unless you add countries.

## 1.1.0 — 2026-12-24
- ✏ Suggest a fix on every place card: gone or closed, wrong name or details (address, phone, hours, website, campground details), wrong spot, wrong kind of place. ➕ Add a missing place from a tap on the map.
- Admins approve in ⚙ › Admin › ✏ Place fixes (Approve, Edit then approve, Turn down with a reason), with 🔔 notices both ways and a count on ⚙. An Admin's own fixes can be approved straight away.
- Approved fixes show for everyone: search (by the old or new name), the category buttons and map points, the Parks lists and cards. Kept through road data updates; Undo puts the original back.
- After a road data update, fixes OpenStreetMap now has itself are marked, with Retire; the Road data panel says how many.
- Optional OpenStreetMap Notes for approved fixes (public, no account, no names), queued until nomad1 has internet, with open/resolved status. ✏ Edit on OpenStreetMap and 📤 Export for OpenStreetMap (CSV).
- Export / Import of the fixes; Full Backups include them.
- New Help topics: Fixing wrong or missing places, Approving place fixes, OpenStreetMap Notes.
- No road data rebuild needed.

## 1.0.9 — 2026-12-24
- Road data age shown plainly in the Road data panel and About: "OpenStreetMap from May 2026 (7 months old)"; amber once past the reminder age.
- Reminder for Admins: "Remind me when road data is older than" Off / 3 / 6 / 12 months (6 to start). A 🔔 notice once, then a month later, plus a note in the Road data panel with Remind me later and Don't remind me for this data. Resets after a new build or import.
- 🔎 Check for newer data (needs internet): asks the download server how new each state's file is, without downloading, and says how much newer it is and how big the download would be. Optional weekly automatic check.
- Tapping a road data 🔔 notice opens the Road data panel.
- New Help topic: When to update road data.
- No road data rebuild needed.

## 1.0.8 — 2026-12-23
- 🗺 Map layers says whether there's elevation data where you're looking (✅ / ◐ / ⚠), and why contours and relief may not show.
- ➕ Add a topo area here (Admins): fills in the map view with contours only, so the download is small.
- A small ⚠ on the 🗺 button when contours or relief are on but there's no elevation in view.
- Contours, relief and 3D use Hills data and topo areas together; elevation outside topo areas is no longer cut off.
- New elevation (a Hills build or a finished topo area) shows without a restart.
- Fixed: contours and relief sometimes didn't come back after reloading the page.
- No road data rebuild needed.

## 1.0.7 — 2026-12-23
- Easier-to-read names on the map: white with a dark outline on the dark map, black with a white outline on the light map and USGS Topo, and a little bigger. The category color stays on the icon.
- 🏷 Labels menu in the list bar, and ⚙ › My settings: Label size (Small / Medium / Large) and Label boxes (each name on a small box).
- Fixed: category points disappeared after switching between the light and dark map.
- Fixed: while picking a stop on the map, tapping a category point opened its card instead of setting the stop.
- No road data rebuild needed.

## 1.0.6 — 2026-12-23
- 🏞 Parks button at the end of the category row: brings up the Parks filters (shared with the Parks tab) and puts the matches on the map, with faint outlines of the parks and forests.
- Several categories at once: the buttons switch on and off, each with its own icon and color; the list has a foldable heading for each; the ones you had on come back next time.
- Points load for the part of the map in view and update as you move. Groups show as numbered circles; when none are in view, the nearest few are listed.
- ▾ Hide list folds the list to a slim bar and keeps the points on the map (at the bottom on phones). 🏷 Labels shows the names on the map.
- Picking from a list keeps your zoom and only moves the map if needed; parks no longer zoom to fit by themselves (🔍 Zoom to the whole area is on the card).
- My settings: When I pick from a list (keep my zoom / zoom in), Category lists (show / start folded), and labels.
- No road data rebuild needed.

## 1.0.5 — 2026-12-23
- ⛰ Topo maps (⚙ › Admin): add an area (box, map view, state, park or forest) with the USGS Topo map and/or elevation for contours and shaded relief; download in the background with pause/resume; turn off, update, export/import, rename or remove; overlapping areas share tiles.
- 🗺 Layers button: Standard or USGS Topo, contours (40 or 20 ft, labeled), shaded relief with a strength slider, and 3D terrain; remembered per person.
- Tap the map to see a spot's elevation.
- No road data rebuild needed.

## 1.0.4 — 2026-12-23
- 🏞 Parks tab: tick any mix of national parks, monuments, recreation areas, forests, other national areas, state parks, state recreation and natural areas, and campgrounds; all are listed together, by state, near the map or A–Z.
- Campgrounds labeled Public, On public land, Private or Operator not recorded, with their amenities, sites, reservations, phone and website on the card. Unnamed campsites on request.
- Amenities filter for campgrounds and Activities filter (including off-road / OHV) for parks and campgrounds; tap an activity on a card to see where it is.
- ⛺ Camp button: All / Public / Private, unnamed sites, amenities and activities.
- Rebuild the road data once to get them.

## 1.0.3 — 2026-12-23
- Search finds parks, national forests, protected areas, lakes, reservoirs, rivers, valleys, mountain ranges, islands and attractions (from OpenStreetMap relations and large shapes). Rivers and lakes in several states are listed once. Counties are left out.
- Choosing one draws its outline on the map and zooms to it, with 🔍 Zoom to the whole area.
- Directions to a park or lake go to the nearest road; the card lists visitor centers, viewpoints and parking inside it.
- Tapping the map inside a park or forest shows which one you're in.
- Rebuild the road data once to get them; the Road data panel reminds you.

## 1.0.2 — 2026-12-23
- Road data: the memory box gives the numbers for Nomad's Resource Limits (memory MB and CPU), with copy buttons; docker update stays as a quick way, using the app's name.
- Build speed: Automatic, 🐢 Low-memory or ⚡ Fast. Automatic uses fewer build threads when memory is short. A note says when the CPU limit makes building slow.
- Past builds shows the highest memory use and threads of each build. After a build, a reminder that the limits can go back to 4096 MB / 2 CPU.
- 📦 Export / 📥 Import road data: copy finished road data to another computer (browser download and resumable upload, or scp/USB), with optional hills data. Imports are checked before use.
- System requirements in Help and the directions; This computer box in About.

## 1.0.1 — 2026-12-23
- Road data: shows the app's memory limit and warns before a build that won't fit, with the command to raise it (📋 Copy, Check again). Apply asks before starting anyway.
- A build stopped by Docker for memory now says “ran out of memory” plainly.
- Progress bar follows the routing builder's 12 real steps (1.0.0 could show “cleaning up 65%” at the start), shows the time running, and shows a time left only where it can be measured.
- Build log written line by line; downloads kept when a build fails; search built in its own process; routing service sizes its memory to the limit.
- New help topic: Memory for building road data.

## 1.0.0 — 2026-12-13
- First version: offline search for addresses, businesses and places, built from OpenStreetMap.
- Routes for car, truck/RV (size limits), motorcycle, bike, walking and scooter, with up to 10 stops and up to 3 route choices.
- Live turn-by-turn navigation with spoken directions, tones before turns, automatic rerouting, speed-limit signs and a Practice drive.
- Map pictures come straight from Project NOMAD's own map files (read-only, no copies).
- My location in the browser over https (nomad1's own certificate) or from a USB GPS receiver (Chrome/Edge).
- People with PINs; private places and routes; shared folders (Can edit / Can view); Send to…
- Admin › Road data: pick states one by one or by region, Whole US or Match my installed maps; build in the background; Update road data; optional Hills data.
- Admin › Radio positions: Meshtastic radio positions through Nomad Messages 1.1.2 or newer.
- Import / Export (CSV, GPX, GeoJSON, KML), Full Backup / Restore, nightly backups (5 kept).
- Help with search, About with versions, custom tones.
