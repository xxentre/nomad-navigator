# Nomad Navigator 1.3.0: Build and Install on nomad1

Nomad Navigator finds **addresses, businesses and places**, plans **routes** and gives **turn-by-turn spoken directions** for the whole United States, and for **48 other countries and territories** (Canada, Mexico, Central and South America, Europe, Australia and New Zealand, southern Africa), all on nomad1 with **no internet** once the road data is built. It works in a browser on computers, phones and tablets.

- **Map pictures** come straight from Project NOMAD's own map files (the states you downloaded in NOMAD's Maps Manager). They're shared read-only and never copied.
- **Routing and search data** are Nomad Navigator's own. An Admin builds them once in **⚙ › Admin › 🗺 Road data**, choosing states one by one, by region, the whole US, or other countries (with or without any US states). Downloading them needs internet; nothing else does.
- **Directions in 14 languages** (English, Español, Français, Deutsch, Italiano, Português, Nederlands, Svenska, Norsk, Dansk, Suomi, Polski, Čeština, Ελληνικά), chosen by each person.
- **Travel modes:** car, truck/RV (height, width, length and weight limits), motorcycle, bike, walking/hiking trails and scooter.
- **People with PINs**, private places, **shared folders** (Can edit / Can view) and **Send to…**.
- **My Location** in the browser over **https://nomad1:8590** (nomad1's own certificate), or from a **USB GPS receiver** on a computer. An Android app, N-Navigator, comes next.
- **Radio positions:** your Meshtastic radios on the map, through Nomad Messages (needs Nomad Messages 1.1.2, which is a separate update).

## App info for Nomad
| Field | Value |
|---|---|
| Docker Image | `local/nomad-navigator:1.3.0` |
| Display name | `Nomad Navigator` |
| Category | `Productivity` |
| Icon | `Notes` |
| Port Mapping | `8590 > 8590` |
| Volume Mount | `/opt/project-nomad/storage/nomad-navigator : /app` |
| Resource Limits | `24576` MB memory and `6` CPU while building the whole US; `4096` / `2` for everyday use (see System requirements) |

The one port, 8590, answers both **http://nomad1:8590** and **https://nomad1:8590**.

**What's in the zip** (folder `nomad-navigator`):
- `Dockerfile` (10 lines).
- `server/`: the server (Python), in 11 files.
- `public/`: the web page: `index.html`, `app.css`, `favicon.svg`, `js/` (12 files), `vendor/` (the map drawing library and the contour library) and `assets/` (map fonts and icons).
- `wheels/`: the routing engine (Valhalla), the OpenStreetMap reader and the certificate maker, as ready-made Python packages, so the build doesn't download them.
- `CHANGELOG.md`, and the GitHub files: `README.md`, `LICENSE`, `SECURITY.md`, `THIRD-PARTY-NOTICES.md`, `RELEASING.md`, `requirements.txt`, `.gitignore`, `.gitattributes`, `scripts/check-version.sh`, `scripts/install.sh` (the quick-install setup), `wheels/SHA256SUMS` and `.github/` (they don't affect the app).
- These directions twice: as `nomad-navigator-build-steps.md`, and as **Nomad Navigator - Install Directions.html**. Double-click the HTML file, then use the Copy buttons.

**Disk space:** the app itself is about 660 MB once built. Road data for the whole US uses about **15–25 GB** (with about 0.3–1 GB of park outlines and some 20–60 MB of campground and activity details), and about **40 GB must be free while it builds**. nomad1 has plenty.

**Internet:** the Docker build (Step 5) uses the `python:3.12-slim` image, which is already on nomad1 from Nomad Messages, and tries to add one small tool (`osmium-tool`, about 2 MB). Building the road data (Step 9) downloads the state files (about 11 GB for the whole US). After that, no internet is needed.

You need two Terminal tabs on the Mac:
- **Mac tab:** a normal Terminal tab (**Cmd+T**).
- **SSH tab:** a tab logged in to nomad1 (`ssh admin1@nomad1`).

**Already have 1.2.0?** Skip to **Updating from 1.2.0** just below; you don't need Steps 1–13.

**Other people installing it** (not nomad1) can use the **Quick install** on the GitHub page instead: one setup command, then the ready-made image `ghcr.io/xxentre/nomad-navigator:1.3.0` in Project NOMAD's Add App form. The steps here build the image from this zip, as before. See also **Switching nomad1 to the ready-made image** under Updating later.

---

## System requirements
**Computer running Project NOMAD**
- **Processor:** 64-bit Intel/AMD (**x86_64**). The routing engine in the zip is built for x86_64, so ARM computers (Raspberry Pi, Apple Silicon Macs running NOMAD directly) aren't supported yet. Step 3's `uname -m` checks this.
- **Project NOMAD** with Docker, and the `python:3.12-slim` image (already on nomad1 from Nomad Messages; otherwise the first build downloads it, about 50 MB).
- **Memory (RAM):** at least **8 GB** (building states or regions, or importing road data), **16 GB** for big regions, **32 GB or more** to build the whole US comfortably. nomad1 has 37 GB.
- **This app's limits**, set in Nomad › Edit App › **Resource Limits** (memory in MB and CPU). Left blank, an app gets only 1024 MB and 1 CPU:

| What you're doing | Memory (MB) | CPU |
|---|---|---|
| Everyday use (search, directions, navigation), whole US | `4096` | `2` |
| Building one state | `4096` | 2 or more |
| Building a region (e.g. the West) | `6144` | `4` |
| Building half the country | `8192` | `4` |
| Building the whole US, normal speed (about 14–16 GB needed) | `24576` on nomad1 | `6` |
| Building the whole US, low-memory build | less, but slower | 2 or more |
| Importing road data built on another computer | `4096` | `2` |
| Building a small country (Costa Rica, Ireland, New Zealand…) | `4096` | 2 or more |
| Building Mexico, the UK, Spain or Italy | `8192` | `4` |
| Building Germany, France or Canada (like the whole US) | `24576` | `6` |

  The building numbers are estimates. **Past builds** in the Road data panel shows the real highest memory use of every build, and the panel tells you before a build whether the limit is enough.
- **Disk space:**
  - the app itself, about **660 MB**;
  - road data for the whole US, **15–25 GB**, plus about **0.3–1 GB** for park and lake outlines, with about **40 GB free while building**;
  - kept downloads, +11 GB;
  - hills data, +5–15 GB;
  - an export file, about the size of the road data.
  - One state needs about 1–2 GB.
  - Topo areas: Southwest Arizona at zoom 15 is about 2 GB plus about 270 MB of elevation (zoom 16 is about 4× the tiles).
  - **Other countries:** a country's road data is roughly 2–3 times its download (shown beside each country). For example Costa Rica about 40 MB to download, Mexico about 620 MB, the United Kingdom about 1.9 GB, Germany about 4.3 GB, Canada about 5.9 GB. Countries you don't tick use nothing.
- **Internet:** only for the Docker build (if `python:3.12-slim` isn't there yet) and for downloading road data or hills data. Everyday use needs none.
- **Map pictures:** the states and countries downloaded in NOMAD's Maps Manager.

**Devices using it**
- A recent **Chrome, Edge, Firefox or Safari** with WebGL (for the map). Phones: Safari on iPhone/iPad, Chrome on Android.
- **My Location** needs https://nomad1:8590 and trusting nomad1's certificate once (Step 10). Computers without GPS give only a rough Wi-Fi position, and only with internet.
- **USB GPS receivers:** Chrome or Edge on a computer only.
- **Spoken directions** use the browser's own voices; some browsers have fewer voices offline.
- **Live navigation** in a browser needs the screen on and the page open.

**Optional:** Nomad Messages 1.1.2 or newer, for radio positions.

In the app, **⚙ › ℹ️ About › This computer** shows how the computer compares (✅ / ⚠), and **❓ Help › System requirements** has this list.

## Changes in 1.3.0
- **⚠ Safety notice.** Each person sees it once, at their first sign-in after the update (or their very first sign-in), and presses **I understand**:
  - always obey road signs, closures and local laws;
  - map data can be wrong or out of date;
  - truck and RV limits aren't guaranteed;
  - a road or trail on the map isn't permission to use it;
  - don't use the device while driving;
  - don't rely on it alone in remote areas or emergencies;
  - provided "as is", without warranty (MIT License).
- It's remembered on nomad1, so it doesn't come back on that person's other devices. With **🔍 Just look things up** it's remembered on that device. **Later** closes it until next time; search and the map still work, but **▶ Start** navigation waits for it (▶ Practice doesn't). It shows again only if the notice text changes.
- **Admins** see who has accepted it, and when, in **⚙ › Admin › 👥 People** (the **⚠ Safety** column), and in the Activity log. Nobody can accept it for someone else.
- **Always there:** a new Help topic **Safety and disclaimer**, a link in **⚙ › ℹ️ About**, a disclaimer line on **🖨 Printed directions**, and a short reminder for the first seconds of navigation.
- The README has a **Safety and disclaimer** section.
- **No road data rebuild** is needed for 1.3.0.

1.2.0 added road data for 48 other countries and territories, Directions language (14 languages), kilometers outside the US and UK, and local-style addresses. 1.1.0 added ✏ place fixes with Admin approval and optional OpenStreetMap Notes. 1.0.9 added the road data age, reminder and 🔎 Check for newer data. 1.0.8 added the elevation status in 🗺 Map layers and ➕ Add a topo area here. 1.0.7 made the names on the map easier to read (sizes and label boxes). 1.0.6 added the 🏞 Parks button on the map, several categories at once with labels, ▾ Hide list, and keeping your zoom. 1.0.5 added ⛰ Topo maps and the 🗺 Layers button. 1.0.4 added the 🏞 Parks tab, public/private campgrounds, and amenity and activity filters. 1.0.3 added parks, lakes and rivers to search. 1.0.2 added Resource Limits guidance, Build speed, Export / Import and System requirements.

## Updating from 1.2.0 (you already have Nomad Navigator 1.2.0)
Your road data, topo areas, places, place fixes, people and certificates carry over. **If a road data build or a topo download is running, let it finish or pause it first** (U3 restarts the app).

**U1. Mac tab:** download **nomad-navigator-1.3.0.zip** into Downloads, then:
```bash
cd ~/Downloads
rm -rf nn130
unzip -q nomad-navigator-1.3.0.zip -d nn130
scp -r nn130/nomad-navigator admin1@nomad1:~/
```
**U2. SSH tab** (log in with `ssh admin1@nomad1` if needed):
```bash
cd ~/nomad-navigator
grep -o 'APP_VERSION = "1.3.0"' server/app.py
sudo docker build -t local/nomad-navigator:1.3.0 .
```
The grep should print `APP_VERSION = "1.3.0"`. Wait for `naming to docker.io/local/nomad-navigator:1.3.0`.

**U3. Nomad (Firefox, http://nomad1:8080):** edit **Nomad Navigator**:
1. Change the **Docker Image** to:
   ```
   local/nomad-navigator:1.3.0
   ```
2. Keep the Resource Limits you have (the everyday `4096` / `2` is fine).
3. Press **Save & Restart**.

**U4. Firefox:** open http://nomad1:8590 and press **Cmd+Shift+R**.
1. About a second after the page opens, **⚠ Before you use Nomad Navigator** appears. Read it and press **I understand**.
2. **⚙ › ℹ️ About** should say **1.3.0** for both the server and this page, and has a **⚠ Safety and disclaimer** link.
3. **⚙ › Admin › 👥 People** shows ✅ and the time beside your name in the **⚠ Safety** column; everyone else shows **Not yet** until they sign in and accept it.
4. Tell the family: the notice shows once for each person the next time they open Nomad Navigator.

If you're still on 1.1.0 or older, do these same steps. To add other countries (new in 1.2.0), see Step 9 point 2.

Then clean up 1.2.0 (see **Cleaning up old versions**).

---

## Step 1: Unzip and copy to nomad1 (Mac tab)
Download **nomad-navigator-1.3.0.zip** from the chat into Downloads. Then run these in the Mac tab, and enter the admin1 password when asked:
```bash
cd ~/Downloads
rm -rf nn130
unzip -q nomad-navigator-1.3.0.zip -d nn130
scp -r nn130/nomad-navigator admin1@nomad1:~/
```
Every file should reach **100%** (there are a few hundred small font files; that's normal).

## Step 2: Log in to nomad1 (SSH tab)
```bash
ssh admin1@nomad1
```

## Step 3: Check the files (SSH tab)
```bash
cd ~/nomad-navigator
uname -m
wc -c Dockerfile server/app.py public/js/panel.js public/vendor/maplibre-gl.js wheels/pyvalhalla-3.9.3-cp312-abi3-manylinux_2_28_x86_64.whl
grep -o 'APP_VERSION = "1.3.0"' server/app.py
ls public/assets/fonts
```
- The first line should say **x86_64**.
- You should see these sizes:

| File | Bytes |
|---|---|
| `Dockerfile` | 594 |
| `server/app.py` | 79142 |
| `public/js/panel.js` | 45998 |
| `public/vendor/maplibre-gl.js` | 1058059 |
| `wheels/pyvalhalla-3.9.3-…whl` | 37703043 |

- Next it should say `APP_VERSION = "1.3.0"`, and the last line should list `Noto Sans Italic  Noto Sans Medium  Noto Sans Regular  OFL.txt`.

If anything is different, run Step 1 again.

## Step 4: Make the data folder and share Nomad's maps with it (SSH tab, new install only)
Nomad Navigator reads the map files Project NOMAD already has, in `/opt/project-nomad/storage/maps`. Nomad's app form allows only one volume, so this step makes the maps folder **also appear inside** Nomad Navigator's own folder, **read-only**. Nothing is copied, and the maps can't be changed from Nomad Navigator.

Make the folders:
```bash
sudo mkdir -p /opt/project-nomad/storage/nomad-navigator/maps-ro
```
Add the read-only link to the list of things nomad1 sets up at every start (`/etc/fstab`):
```bash
echo '/opt/project-nomad/storage/maps /opt/project-nomad/storage/nomad-navigator/maps-ro none bind,ro 0 0' | sudo tee -a /etc/fstab
sudo systemctl daemon-reload
sudo mount /opt/project-nomad/storage/nomad-navigator/maps-ro
```
Check it:
```bash
findmnt /opt/project-nomad/storage/nomad-navigator/maps-ro
ls /opt/project-nomad/storage/nomad-navigator/maps-ro/pmtiles | head
```
- `findmnt` should show a line ending in **ro,…** (read-only).
- `ls` should list your state map files (`alabama_2025-12.pmtiles` and so on).

If you ever download more states in NOMAD's Maps Manager, they show up here (and in Nomad Navigator) by themselves.

## Step 5: Build the image (SSH tab)
```bash
cd ~/nomad-navigator
sudo docker build -t local/nomad-navigator:1.3.0 .
```
Wait for `naming to docker.io/local/nomad-navigator:1.3.0` (or `Successfully tagged local/nomad-navigator:1.3.0`). It takes a minute or two.

If nomad1 has no internet just then, you'll see `osmium-tool skipped`. That's fine: the build still works. Road data then reads the state files one by one instead of joining them first, which works the same.

## Step 6 (optional): Quick test (SSH tab)
```bash
sudo docker run --rm -p 8590:8590 -v /opt/project-nomad/storage/nomad-navigator:/app local/nomad-navigator:1.3.0
```
You should see `Nomad Navigator 1.3.0 listening on port 8590 (http and https; data in /app; maps in /app/maps-ro/pmtiles)`. If it also says `Note: the maps folder … isn't there`, do Step 4 again.

Open **http://nomad1:8590** in Firefox. The tab should say **Nomad Navigator**. Press **Ctrl+C** in the SSH tab to stop the test.

## Step 7: Add the app in Project NOMAD (Firefox)
1. Open **http://nomad1:8080**.
2. Open the custom app / Add App form.
3. Enter the values below. Each one can be copied.

**Docker Image:**
```
local/nomad-navigator:1.3.0
```
**Display name:**
```
Nomad Navigator
```
**Category:**
```
Productivity
```
**Icon:** Notes

**Port Mapping:** the host and container port are both
```
8590
```
**Volume Mount**, host path:
```
/opt/project-nomad/storage/nomad-navigator
```
container path:
```
/app
```
**Resource Limits** (optional fields near the bottom). You'll build the road data next (Step 9), so give it room: memory in MB
```
24576
```
and CPU
```
6
```
On a computer with less memory, see **System requirements** and **Small computers** below. Left blank, Nomad gives the app only 1024 MB and 1 CPU, which isn't enough to build road data.

4. Press **Save & Restart** (or Save, then start the app). The Nomad tab shows **Nomad Navigator**. Nomad names its container `nomad_custom_nomad_navigator`; the troubleshooting commands use that name.

## Step 8: First start, which makes you the Admin (Firefox)
1. Open **http://nomad1:8590**. The first visit shows **Set up Nomad Navigator**.
2. Type your name, pick a color, and type a PIN of 4 to 8 digits twice. Then click **Create and sign in**. **This first person is the Admin (⭐).** The Road data panel opens next.
3. Add everyone else in **⚙ › 👥 People › + Add person**: a name and color, and either a **starting PIN** (they must change it at first sign-in) or none (**they choose their own PIN the first time they sign in**). Tick **⭐ Admin** for another adult who should manage things, or **No PIN** for someone who should sign in by just tapping their name.

## Step 9: Build the road data (Firefox, needs internet while downloading)
1. **⚙ › 🛠 Admin › 🗺 Road data.** At first, the states that NOMAD has map pictures for are ticked (your 44 states).
2. For the **whole US**, click **🇺🇸 Whole US**. (Or tick states one by one, or a whole region with the box beside its name.) **Other countries:** open **▸ 🌎 Other countries** and tick them, or press a **⭐ Popular** button or a group (**Pan-American route**, **Western Europe**, **Scandinavia**). Countries can be built alone, without any US states.
3. The panel shows the download size (about **11 GB** for the whole US), the road data kept afterwards (about **15–25 GB**), the free space, and the room needed while building.
4. **⛰ Hills data** gives contours, shaded relief and 3D everywhere in the chosen states, and the climb for bike and walk routes. It's about 5–15 GB more for the whole US, or about 1.9 GB for 8 Western states. You can add it now or later.
5. Tick **Keep downloads** (recommended), so that a later retry or change doesn't download everything again.
6. **Build speed and memory check.** Leave **Build speed** on **Automatic**. Below it, the panel says one of these:
   - *🧠 Memory: … enough for these states*. Go on.
   - A yellow **🐢 Low-memory build** note: it fits by using fewer build threads. That's slower, but fine. For a faster build, raise the memory as the note says.
   - A **red box: “Not enough memory for this build.”** It gives the two numbers to type. In Nomad (http://nomad1:8080), edit **Nomad Navigator**, set **Resource Limits** to those numbers (for the whole US on nomad1: `24576` and `6`), and press **Save & Restart**. Then come back here and press **Check again**: the red box should go away.
     - The quick way, without a restart, is under *Or, without restarting*: copy the command into the SSH tab. It looks like `sudo docker update --memory 24g --memory-swap 28g nomad_custom_nomad_navigator`. That one lasts only until Nomad restarts the app.
   - A yellow **⚙ CPU** note means building will be slow; set CPU in Resource Limits as it says.
7. Click **Apply changes**, then **Start**.
8. A progress bar shows each step. **Downloading** shows a time left. **Routing** goes through 12 steps (“Routing: reading roads (step 1 of 12)” … “cleaning up (step 12 of 12)”). It can't tell its time left; for the whole US it usually takes about 45–90 minutes after the state borders step. Then **Search** shows a time left. **The whole US takes a few hours in all** (roughly 3–6, most of it downloading); one state takes minutes. The panel shows how long it has been running. You can close the page; it keeps going on nomad1. **Cancel build** stops it.
9. When it says **✅ Done**, search and directions work. Everyone with the page open sees “✅ Road data is ready.” **Past builds** shows the highest memory use of the build.
10. **Optional: lower the limits for everyday use.** In Nomad, edit Nomad Navigator, set Resource Limits to `4096` and `2`, and press Save & Restart. Raise them again before a later **Update road data**, new states or **Hills data**; the Road data panel tells you when.

Directions keep using the old road data while a new build runs, so later changes never interrupt anyone.

### Copy road data to another computer (optional)
Road data built on nomad1 can be copied to another Nomad Navigator (1.0.2 or newer). Road data built before 1.0.4 is missing campground details and activities (and before 1.0.3, parks, lakes and rivers); rebuild it, or export it again after a build on 1.0.4 or newer. That computer then needs no build, no big memory limit and no 11 GB download.

**On nomad1 (Firefox):**
1. **⚙ › Admin › 🗺 Road data › 📦 Export road data.**
2. Tick **⛰ Include hills data** if you want it too.
3. Press **Export**. It makes one file of about the road data's size, for example `nomad-navigator-roaddata-US-2026-12-24.tar`, in `/opt/project-nomad/storage/nomad-navigator/roaddata/exports/`. Directions keep working while it runs.

**Move the file, one of three ways:**
- **Browser:** press **⬇ Download** next to it on nomad1. Then, on the other computer's Road data panel, press **📥 Upload a file…** and choose it. The upload continues by itself if the connection drops. If the page was closed, choose the same file again to continue.
- **scp (Mac tab):** replace `FILE` with the file's name, and `user@othercomputer` with the other computer's login:
  ```bash
  scp admin1@nomad1:/opt/project-nomad/storage/nomad-navigator/roaddata/exports/FILE ~/Downloads/
  scp ~/Downloads/FILE user@othercomputer:~/
  ```
  Then, logged in to the other computer:
  ```bash
  sudo mkdir -p /opt/project-nomad/storage/nomad-navigator/roaddata/imports
  sudo mv ~/FILE /opt/project-nomad/storage/nomad-navigator/roaddata/imports/
  ```
- **USB drive:** copy the file from nomad1's exports folder to the drive. On the other computer, copy it from the drive into `/opt/project-nomad/storage/nomad-navigator/roaddata/imports/` with `sudo cp`.

**On the other computer (Firefox):**
1. **⚙ › Admin › 🗺 Road data › Check again.** The file shows under **📥 Import road data**.
2. Press **Import**. Leave **Delete the import file afterwards** ticked to save space.
3. It checks every file, the routing engine version, a test search and a test route before it replaces anything. If something is wrong, the road data in use stays as it was.

When it's done, Road data remembers the imported states, so **Update road data** there rebuilds the same ones (that needs the build memory). Delete old export files on nomad1 with **Delete** in the list.

### Small computers (16 GB of memory or less)
Everyday use needs only about 4 GB, even for the whole US. Only building needs a lot.
- **Choose only the states or regions you travel in.** A region needs about 5–6 GB.
- Set Resource Limits to about `12288` MB (on 16 GB) while building, and leave **Build speed** on Automatic. It uses a low-memory build when needed.
- **For the whole US, import road data** built on a bigger computer (see above). That's the surest way.
- Building one state at a time doesn't help routing: all the roads are built together as one network, or routes would stop at state lines.

## Step 10: My Location: trust nomad1's certificate on each device (once)
Browsers only share your location with **https://** pages. Nomad Navigator makes its own certificate; each device trusts it **once**.

1. On the device, open **http://nomad1:8590/ca.crt** to download it (also in ⚙ › About).
2. Trust it:
   - **iPhone / iPad:** open the link in **Safari**, tap **Allow**. Then **Settings › General › VPN & Device Management › Nomad Navigator nomad1 CA › Install**. Then **Settings › General › About › Certificate Trust Settings** and turn on **Nomad Navigator nomad1 CA**.
   - **Android:** **Settings › Security** (or Security & privacy) **› More security › Encryption & credentials › Install a certificate › CA certificate › Install anyway**, and pick the downloaded `nomad1-ca.crt`.
   - **Mac:** double-click the downloaded `nomad1-ca.crt` (Keychain Access opens; choose the **System** keychain). Double-click **Nomad Navigator nomad1 CA › Trust › When using this certificate: Always Trust**, close it and type your Mac password. **Firefox** has its own list: **Settings › Privacy & Security › Certificates › View Certificates › Authorities › Import**, pick the file and tick **Trust this CA to identify websites**.
   - **Windows:** double-click `nomad1-ca.crt` › **Install Certificate › Local Machine › Place all certificates in the following store › Trusted Root Certification Authorities** › Finish.
3. From then on, open **https://nomad1:8590** and bookmark it. Allow location when the browser asks.

**Using nomad1's IP address instead of its name?** nomad1's address changes when you change routers, so the name is best. If you do want to use a number, add it in **⚙ › Admin › 🔐 HTTPS › Extra names or IP addresses**. The certificate is updated for it, with no need to trust anything again.

**Computers:** Macs have no GPS, so “This device's location” on a Mac gives only a rough Wi-Fi position, and only with internet. For real GPS on a computer, plug in a **USB GPS receiver** (a GPS “puck”), then in **Chrome or Edge** at https://nomad1:8590 choose **⚙ › 📍 Location › USB GPS receiver › 🔌 Connect USB GPS**. It works fully offline. Safari and Firefox can't read USB GPS receivers.

## Step 11 (later): Radio positions
**⚙ › Admin › 📡 Radio positions** shows your Meshtastic radios on the map. Nomad Messages holds the one connection to the base radio, so it shares the positions with Nomad Navigator. That needs **Nomad Messages 1.1.2**, which is a separate update. Until then, **Test connection** says Nomad Messages doesn't share positions yet. Everything else works without it.

When Nomad Messages 1.1.2 is installed:
1. In Nomad Navigator, **⚙ › Admin › 📡 Radio positions › Make one** (next to Shared key), then **📋** to copy it and **Save**.
2. Paste the same key in Nomad Messages' Admin panel.
3. Leave the address as **auto** (Nomad Messages on this same nomad1), tick **Show radio positions on the map**, and press **Test connection now**. It should say **✅ Connected — 4 radios reporting**.
4. Choose who can see positions (Everyone, Admins only, or chosen people), how old a position can be before it's hidden (24 hours to start), and the trail length (3 hours to start).

Any Meshtastic radio works if it sends its position on a channel your base radio shares (GPS radios, radios using a phone's location through the Meshtastic app, or a fixed position). Set **position precision** to full on your private channel. MeshCore radios aren't supported.

## Step 12: Each device
1. Open **https://nomad1:8590** (after Step 10) or **http://nomad1:8590**, and bookmark it. After an update, press **Cmd+Shift+R** (Mac) or **Ctrl+Shift+R** (Windows) once. **⚙ › ℹ️ About** should say **Nomad Navigator 1.3.0** for both the server and this page.
2. **Who's using this device?** Tap your name and type your PIN. The first time, read the **⚠ safety notice** and press **I understand**. The browser stays signed in until **Switch person** or **Sign out** (your name button, top right). **🔍 Just look things up** lets anyone search and get directions without signing in (nothing is saved). An Admin can turn that off.
3. Click anywhere on the page once so the browser allows sounds and spoken directions. If you see the yellow **“Click anywhere…”** bar, click it.

---

## Step 13 (optional): Topo maps (Firefox, needs internet while downloading)
Add a topo area before a trip. It's kept on nomad1, so it works without internet afterward, and you remove it when you're back to get the space back.

1. **⚙ › Admin › ⛰ Topo maps › ➕ Add area.**
2. Name it, for example **Southwest Arizona**.
3. Choose the area:
   - **Southwest Arizona** fills in the box from about 31.9° N to 34.3° N and 114.8° W to 112.0° W (Yuma, Quartzsite, Parker, Gila Bend, Ajo, Organ Pipe, Wickenburg);
   - or **Use what the map shows**;
   - or **Draw a box on the map** (click two corners);
   - or **Pick a state**, or a **park or forest** from search. Counties aren't in search, so draw a box instead.
   - The West, South, East and North numbers can be changed by hand.
4. Leave both layers ticked: **🗺 USGS Topo map** and **⛰ Contours + shaded relief**. **Detail:** start with **zoom 15**. Zoom 16 has more detail and is about 4× the size; you can switch later with 🔄 Update.
5. Check the estimate. For Southwest Arizona at zoom 15 it's about 90,000 tiles and **about 2 GB**, plus about 270 MB of elevation, and **about 2 hours** to download. Check the free space too.
6. Press **⬇ Download**. It runs in the background; you can close the page.
   - **⏸ Pause** and **▶ Resume** carry on where it stopped, even after a restart.
   - If the internet drops, it pauses by itself; press Resume when it's back.
   - The download time depends on the internet and on how fast the USGS server answers.
7. When it says **✅ Ready**, open the **🗺** button on the map. Choose **USGS Topo**, and tick **Contours** and **Shaded relief**. Tap the map to see a spot's elevation. Tick **3D terrain** and tilt the map to see the land in 3D.

**Each area** in the list has these buttons:
- **Show on map**
- **⏸ Pause / ▶ Resume**
- **Turn off / on:** hides the area and keeps its files.
- **🔄 Update:** downloads the USGS tiles again (USGS refreshes about once a year); it can switch to zoom 16.
- **📦 Export:** one file, to download or to copy from `/opt/project-nomad/storage/nomad-navigator/topo/exports/` with scp or a USB drive.
- **✏ Rename**
- **Remove:** deletes its map files and frees the space. Tiles another area also covers are kept. Places, routes, road data and the regular map aren't touched.

**Import** an exported area on another Nomad Navigator 1.0.5 or newer (no internet needed): upload it with **📥 Upload a file…**, or copy it into `/opt/project-nomad/storage/nomad-navigator/topo/imports/`, press **Check again**, then **Import**.

**Things to know:**
- Download before you leave.
- nomad1 must be reachable to see the maps.
- **Boundaries aren't permission:** Southwest Arizona includes the Barry M. Goldwater Range and Yuma Proving Ground. Check current access and permit rules before going.
- Backups keep the list of areas but not the map files. After a restore, each area offers **⬇ Download again**.
- The 30 m elevation data can miss small cliffs and narrow washes; the USGS Topo map is the better guide there.

---

## How to use it

### Map layers (🗺 button on the map)
- **Map:** Standard, or **USGS Topo** inside downloaded topo areas (Step 13).
- **Contours** and **Shaded relief** over either map, with a **Strength** slider and **Contour spacing** (40 or 20 ft).
- **3D terrain:** tilt with two fingers or the ⛰ button.
- Tap the map to see a spot's **elevation** wherever elevation files exist.
- **Elevation data** for contours, relief and 3D comes from **⛰ Hills data** (all your road data states) or **topo areas**. The box shows ✅ / ◐ / ⚠ for the view; with ⚠, Admins can press **➕ Add a topo area here**. A small ⚠ on the 🗺 button means there's no elevation where you're looking.

### Parks (🏞 tab)
- Under **What to show**, tick any mix of national, state and campground kinds; they're listed together. **All** / **None** tick or clear them.
- **🔧 Amenities** (campgrounds) and **🎯 Activities** narrow the list; places with nothing recorded can be shown too, marked ❔.
- Pick the state (it starts at the state the map is in), sort **Near the map** or **A–Z**, and filter by name. Tap a row for its card.
- The **⛺ Camp** button has the same campground filters: All / Public / Private, unnamed sites, amenities and activities.
- The **🏞 Parks** button (end of the category row) uses the same filters and shows the matches on the map.

### Nearby and 🏞 Parks on the map (buttons under the search box)
- ⛽ Gas, 🍔 Food, 🛒 Grocery, 🏥 Hospital, 💊 Pharmacy, 🛏 Lodging, ⛺ Camp, 💧 Water, 🅿 Parking, 🚻 Rest area and **🏞 Parks** switch on and off; several can be on at once, each with its own icon and color.
- They show the places in the map view and update as you move. Numbered circles are groups (tap to zoom in).
- The list has a heading per category (tap to fold; ✕ turns one off). **▾ Hide list** folds it to a slim bar; the points stay. **🏷 Labels** shows names on the map. ✕ on the bar turns them all off.
- **🏞 Parks** shows the Parks filters and faint outlines of the parks and forests.
- **🏷 Labels ▾**: names on or off, Small / Medium / Large, and Label boxes.
- Picking a place keeps your zoom; the map moves only if needed.

### Search
- **Parks, forests, lakes and rivers** are found by name. Choosing one draws its outline and zooms to it; the card lists visitor centers, viewpoints and parking inside it, and directions go to the nearest road. Tap the map inside a park or forest to see which one you're in.
- Type in the box at the top: an address (*123 Main St Prescott*), a business (*Walmart*), a town, or coordinates (*33.45, -112.07* or *33°26'54"N 112°04'26"W*). Results nearest the middle of the map come first. Shortened words work: *st*, *ave*, *rd*, *n*, *hwy*…
- **↑ ↓ Enter** pick a result. **/** jumps to the search box.
- **Nearby buttons** under the search box: ⛽ Gas, 🍔 Food, 🛒 Grocery, 🏥 Hospital, 💊 Pharmacy, 🛏 Lodging, ⛺ Camp, 💧 Water, 🅿 Parking, 🚻 Rest area. They show the nearest ones around the middle of the map.
- **Tap anywhere on the map** to see the address there.
- **Other countries:** addresses work the local way (*Hauptstraße 12 Berlin*, *Calle 5 de Mayo 20*), accents don't matter (*Bogota* finds *Bogotá*, *Strasse* finds *Straße*), and English names find places too.

### The card
Tapping a result, a saved place, a radio dot or the map opens a card: **🧭 Directions here**, **↗ From here**, **➕ Add stop**, **⭐ Save** (or ✏ Edit), **📤 Send to…**, **📋** copy coordinates.

### Directions (🧭 tab)
- Pick the travel mode: 🚗 Car, 🚚 Truck/RV, 🏍 Moto, 🚲 Bike, 🚶 Walk, 🛵 Scooter.
- Up to **10 stops**. Each box searches as you type and lists your saved places. **📍** uses your location; **🗺** lets you click the map; **⋮⋮** drag to reorder; **⇅ Reverse**; **✕** remove a stop. You can also drag the A/B markers on the map.
- **Route options:** avoid highways, toll roads, ferries, unpaved roads (remembered as your defaults). Truck/RV shows your vehicle size (change it in ⚙ › My settings). With hills data, bike/walk routes get a **Hills** slider and show the total climb.
- Up to **3 route choices** (time, distance, main roads, arrival time). Click one, or click a grey route on the map.
- **▶ Start** navigates. **▶ Practice** drives the route by itself so you can try navigation indoors. **💾 Save**, **🔗 Link** (opens the same route on another device), **🖨 Print** (directions sheet with a map), **⬇ GPX** (for GPS units).
- The turn list: click a step to zoom to it.

### Live navigation
- A green bar shows the next turn and its distance; the map follows and turns with you; the route behind you turns grey.
- **Spoken directions** and a **tone before each turn** (choose sounds in ⚙ › Voice & tones). It warns early on highways (“In 1 mile, …”) and again just before the turn.
- **Off the route?** It makes a new route by itself and says “Rerouting.”
- Bottom bar: arrival time, distance and time left, your speed, and the **speed-limit sign** where OpenStreetMap has the limit (it turns red if you're 5 over). **🔊/🔇** voice, **🗺** whole route, **End**.
- The page asks the device to **keep the screen on** while navigating (⚙ › My settings).

### Wrong or missing places (✏ on the card)
- Places come from **OpenStreetMap**. If one is wrong, open its card and press **✏ Suggest a fix** (Admins: **✏ Fix**). You can say:
  - it's gone or closed;
  - the details are wrong;
  - it's in the wrong spot;
  - it's the wrong kind of place.
- If one is missing, tap the spot and press **➕ Add a missing place**.
- An Admin approves it in **⚙ › Admin › ✏ Place fixes**. Then everyone sees it, and it stays through road data updates. The card says **⏳ waiting** until then, and you get a 🔔 when it's decided.
- Optionally the fix is also sent to OpenStreetMap as a public **Note**, so volunteer mappers can fix the map for everyone.
- Map pictures come from Project NOMAD's map files, so a hidden place's name can still be printed on the map picture until NOMAD's maps are updated.
- For places only you care about, use **⭐ Save** instead.

### Places (⭐ tab)
- **🔒 My places** are only yours. **+ Folder** makes a folder (name, icon, color).
- Folder **⋯ › 👥 Share…**: give each person **Can edit** or **Can view**. Everyone in the folder sees changes right away and gets a 🔔 notice when it's shared with them. The owner can also **make someone else the owner** or **delete** it (optionally keeping its places in My places). Others can **leave** it.
- Item **⋯**: Directions, Edit, Move to folder, **📤 Send to…** (each person gets their own copy and a 🔔), Delete.
- **👁 / 🙈** shows or hides a folder's places on the map (this device only).
- Saved routes open in Directions. Imported tracks (〰) are drawn on the map; their ⋯ menu has **Directions to the start**.

### Recent (🕘 tab)
Your recent searches and routes. **Clear the list** empties it.

### ⚙ Settings (everyone)
| Section | What's in it |
|---|---|
| 👤 My settings | Miles or kilometers; **Directions language**; map colors (light, dark, or same as the device); usual travel mode; **Truck/RV height, width, length, weight**; **When I pick from a list** (keep my zoom / zoom in); **Category lists** (show / start folded); names on the map, **Label size** and **Label boxes**; keep the screen on; hide my radio's position |
| 🔊 Voice & tones | Spoken directions on/off, voice, speed, ▶ Test; tones for **before a turn, arriving, notices, rerouting**; tone volume; **🎵 My custom tones**: ⬆ Upload a sound (mp3, wav, ogg, m4a, up to 3 MB), ▶ play, Delete |
| 📍 Location | This device's location, **USB GPS receiver** (🔌 Connect, baud rate), or Off; **Find me now** test |
| 🔒 My PIN | Change PIN; turn my PIN off |
| 📥 Import / Export | See below |
| ℹ️ About | **⚠ Safety and disclaimer**; versions (server, this page, routing engine, road data, map files), **What's new** (3 newest open, older folded), the nomad1 certificate, credits |

### ⚙ › Admin (Admins only)
| Section | What's in it |
|---|---|
| 👥 People | Add, edit (name, color, Admin, No PIN), reset or clear a PIN, remove; **⚠ Safety** column (who has accepted the safety notice, and when). There's always at least one Admin |
| 🔑 Sign-in | Allow searching without signing in; auto sign-out (Never, 15 min, 1 h, 4 h, 1 day); **Turn off PINs for everyone** (needs your PIN) with **Keep the Admin PIN on** |
| ✏ Place fixes | Suggestions waiting (Approve, Edit then approve, Turn down, Show on map), approved fixes (search, Edit, Undo, 🗒 Send a Note, Edit on OpenStreetMap, Retire), turned down; **Send approved fixes to OpenStreetMap as Notes**; Notes waiting for internet with **Send now**; Export / Import; Export for OpenStreetMap (CSV) |
| 🗺 Road data | States by region with sizes, Whole US, Match my installed maps, Clear; **⭐ Popular** and **🌎 Other countries**; **🖼 Map files not matched** (This map is for…); Hills data; Keep downloads; totals and free space; **Build speed** and the memory/CPU check; **Apply changes**; **🔄 Update road data**; progress, Cancel, Show log; remove kept downloads or hills files; past builds with peak memory; **📦 Export / 📥 Import road data**; how old it is, **Remind me when road data is older than**, **🔎 Check for newer data** (optional weekly) |
| 📡 Radio positions | See Step 11 |
| 💾 Backups | Keep this many (5 to start), nightly time, **Make a backup now**, Download / Restore / Delete each |
| 🔐 HTTPS | Names covered, expiry, fingerprint, ⬇ certificate, **Extra names or IP addresses**, Make a new CA |
| ⛰ Topo maps | Add area (box, map view, state, park or forest; layers; zoom 15/16; size estimate), download with pause/resume, Turn off/on, Update, Export/Import, Rename, Remove (see Step 13) |
| 🗂 Activity log | Who changed what |

### Help
**❓** (top bar) opens Help with a search box; it works offline. Small **?** buttons beside trickier settings open the right topic.

---

## Import / Export / Backup / Restore
All in **⚙ › 📥 Import / Export**. Each button first shows a box explaining what it does.

**Import** (choose which folder they go into):
- **Places (CSV):** the first line must have column names: at least `name, latitude, longitude`; optional `address, notes, icon, color, folder` (a folder column puts places into folders with that name, making them if needed).
- **GPX:** waypoints become places; tracks and routes become tracks.
- **GeoJSON:** points become places; lines become tracks.
- **KML** (Google Earth): placemarks become places; paths become tracks. Unzip a KMZ first.

**Export places** as **CSV, GPX, GeoJSON or KML**: everything you can see, My places only, or one folder. A route is exported as **GPX** from the Directions tab.

**Full Backup / Full Restore** (Admins): one .zip with everything (people, scrambled PINs, places, routes, folders, sharing, settings, custom tones, place fixes). Road data isn't included; it can be rebuilt. A restore makes a backup of the current state first.

**Automatic backups:** every night (2 AM your time to start; the time zone is taken from the Admin's browser), keeping the newest **5**. **⚙ › Admin › 💾 Backups** lists them, with Download, Restore and Delete.

---

## Your data is safe on rebuild
Everything is stored in `/opt/project-nomad/storage/nomad-navigator`:
```
data/navigator.json     people (scrambled PINs), places, routes, folders, sharing, notices, settings, place fixes
tones/                  custom tones
backups/                automatic and manual backups (.zip)
https/                  nomad1's certificate authority and certificate
roaddata/builds/        the routing and search data in use (one folder)
roaddata/elevation/     hills data, if added
roaddata/downloads/     kept state files (only with Keep downloads)
roaddata/build-log.txt  the log of the last road-data build
maps-ro/                NOMAD's maps, read-only (Step 4)
```
The program lives inside the image (`/srv/nomad-navigator`), never in this folder. Rebuilding or installing a new version never touches your data. Saves go to a temporary file first and are then swapped in, so a power cut can't leave a half-written file.

## Limits to know
- **Safety:** always obey road signs, closures and local laws; they come before the app's directions. Don't use the device while driving, and don't rely on it alone in remote areas or emergencies. Nomad Navigator is provided “as is”, without warranty (MIT License). See ❓ Help › Safety and disclaimer.
- Road data comes from OpenStreetMap. Most town and city addresses are there; some rural addresses are missing (search then finds the street). Truck limits, speed limits and turn rules are only as complete as OpenStreetMap. **Always follow road signs.** Wrong or missing places can be fixed with **✏ Suggest a fix** (see How to use it).
- Public transit routes aren't possible offline (they need schedules).
- Map pictures only exist for states and countries downloaded in NOMAD's Maps Manager (yours: everything except CT, ME, MA, NH, RI and VT, plus Mexico). Routing and search work in every state and country in the road data; elsewhere the map shows only a rough world view.
- Outside the US: **USGS Topo maps** and the **Parks tab's** US park lists are for the US only. Nomad Navigator's own buttons and Help are in English; only directions follow the Directions language.
- Live navigation in a browser needs the screen on and the page open. N-Navigator for Android (next) will keep going with the screen off.
- The https certificate is nomad1's own, so each device must trust it once (Step 10).

---

## Updating later (when a new version comes)
Don't run these now. They show the pattern: replace **X.Y.Z** with the new version number. The new version's own directions will have the exact commands.

Mac tab:
```
cd ~/Downloads && rm -rf nn-new && unzip -q nomad-navigator-X.Y.Z.zip -d nn-new
scp -r nn-new/nomad-navigator admin1@nomad1:~/
```
SSH tab:
```
cd ~/nomad-navigator && sudo docker build -t local/nomad-navigator:X.Y.Z .
```
Then edit **Nomad Navigator** in Nomad, change the Docker Image to `local/nomad-navigator:X.Y.Z`, and press Save & Restart. The **Resource Limits** you set there stay the same. Press **Cmd+Shift+R** in the browser. Road data, places, people and certificates all carry over; you don't need to rebuild the road data or trust the certificate again.

### Switching nomad1 to the ready-made image (optional)
Once the image is on GitHub, nomad1 can use it instead of building from the zip. Your data stays, because the volume is the same.
1. SSH tab:
   ```bash
   sudo docker pull ghcr.io/xxentre/nomad-navigator:1.3.0
   ```
2. In Nomad, edit **Nomad Navigator**, change the **Docker Image** to `ghcr.io/xxentre/nomad-navigator:1.3.0`, and press **Save & Restart**.
3. From then on, an update is: `sudo docker pull ghcr.io/xxentre/nomad-navigator:X.Y.Z`, then change the version in the Docker Image and Save & Restart. No zip, scp or docker build.
4. Clean up the old `local/nomad-navigator` images with `sudo docker rmi local/nomad-navigator:1.3.0` (and older), and old ready-made ones with `sudo docker rmi ghcr.io/xxentre/nomad-navigator:X.Y.Z`.

**Updating the roads themselves** (new roads and businesses) doesn't need a new version: **⚙ › Admin › 🗺 Road data › 🔄 Update road data**.

**When to update the road data:**
- once or twice a year;
- before a big trip, if it's more than about 6 months old;
- when something is missing: a new road, an address, or a business that opened or closed.

You don't have to keep track yourself:
- The Road data panel and About show how old it is.
- Admins get a 🔔 reminder once it's older than the reminder age (6 months to start).
- **🔎 Check for newer data** tells you how much newer the download server's files are, when nomad1 has internet.

The update needs internet and the same Resource Limits as the first build (Step 9 point 6); directions keep working on the old data until it finishes. Hills data doesn't need updating.

## Cleaning up old versions
Each update leaves the old image behind (about 660 MB). After a new version works (SSH tab):
```bash
sudo docker images local/nomad-navigator
```
Remove each **older** version, for example:
```bash
sudo docker rmi local/nomad-navigator:1.2.0
```
(`image is being used` means Nomad still runs that version: switch Nomad to the new one first.) Then remove leftovers from rebuilding and the copied folder:
```bash
sudo docker image prune -f
rm -rf ~/nomad-navigator-old
```
On the Mac, move older `nomad-navigator-*.zip` files and `nn105`-style folders from Downloads to the Trash:
```bash
rm -rf ~/Downloads/nn100 ~/Downloads/nn101 ~/Downloads/nn102 ~/Downloads/nn103 ~/Downloads/nn104 ~/Downloads/nn105 ~/Downloads/nn106 ~/Downloads/nn107 ~/Downloads/nn108 ~/Downloads/nn109 ~/Downloads/nn110 ~/Downloads/nn120 ~/Downloads/nn130 ~/Downloads/nn-new
ls ~/Downloads/nomad-navigator-*.zip
```
**Nomad Cleanup** does the image part for all your apps at once; it already removes older `local/…` images of any app (Nomad Navigator included) and keeps the one Nomad is using.

**Road-data leftovers:** old road data is deleted by itself after each successful build. Kept downloads and hills files can be removed in **⚙ › Admin › 🗺 Road data › Disk**.

### Removing Nomad Navigator completely (only if you stop using it)
1. In Nomad (http://nomad1:8080), stop and remove **Nomad Navigator**.
2. SSH tab: take away the maps link first (so the delete can never touch NOMAD's maps), then the data and image:
```bash
sudo umount /opt/project-nomad/storage/nomad-navigator/maps-ro
sudo sed -i '\#/opt/project-nomad/storage/nomad-navigator/maps-ro#d' /etc/fstab
sudo systemctl daemon-reload
sudo rm -rf /opt/project-nomad/storage/nomad-navigator
sudo docker rmi local/nomad-navigator:1.3.0
rm -rf ~/nomad-navigator
```
NOMAD's own maps in `/opt/project-nomad/storage/maps` are not affected. On each device you can also remove the trusted **Nomad Navigator nomad1 CA** certificate.

---

## Troubleshooting (SSH tab)
Check that the app is running:
```bash
sudo docker ps --filter name=nomad_custom_nomad_navigator
```
Read its log. A good start shows `Nomad Navigator 1.3.0 listening on port 8590 …`:
```bash
sudo docker logs nomad_custom_nomad_navigator
```
Read the road-data build log (also in ⚙ › Admin › Road data › Show log):
```bash
sudo tail -50 /opt/project-nomad/storage/nomad-navigator/roaddata/build-log.txt
```
- **List the people:**
  ```bash
  sudo docker exec nomad_custom_nomad_navigator python3 /srv/nomad-navigator/server/app.py list-people
  ```
- **Every Admin forgot their PIN:** set a temporary PIN while the app is running. Put the person's name in the quotes and the temporary PIN after it. They choose a new PIN after signing in.
  ```bash
  sudo docker exec nomad_custom_nomad_navigator python3 /srv/nomad-navigator/server/app.py reset-pin "Dad" 2468
  ```
- **The map is blank (no streets anywhere):** the maps link from Step 4 is missing. Check `findmnt /opt/project-nomad/storage/nomad-navigator/maps-ro`; if it shows nothing, run `sudo mount -a`, then restart Nomad Navigator in Nomad.
- **“Road data hasn't been built yet”:** do Step 9.
- **A build stopped with “couldn't download … needs internet”:** nomad1 had no internet. Connect it and press **Apply changes** again; files that finished downloading are reused only with **Keep downloads**.
- **A build stopped with “ran out of memory”** (or, in 1.0.0, “tiles step failed”): the app's memory limit is too small. Raise **Resource Limits** in Nomad as the red box says (Step 9 point 6), or choose **🐢 Low-memory** as the Build speed, or fewer states. The quick way without a restart (SSH tab):
  ```bash
  sudo docker update --memory 24g --memory-swap 28g nomad_custom_nomad_navigator
  ```
  Then press **Apply changes** again. Downloaded files were kept, so it goes straight to building. To see whether Docker stopped it for memory: `sudo dmesg -T | grep -i "out of memory" | tail -3`.
- **The container name is different** (a command says `No such container`): list the names with `sudo docker ps --format '{{.Names}}' | grep -i navigator` and use the one shown.
- **An import stopped:** the message says why. *Damaged or incomplete* means copy the file again (an upload continues where it stopped). *Made with routing engine Valhalla …* means export it again from an up-to-date Nomad Navigator. The road data in use isn't changed.
- **The progress bar seems stuck in Routing:** some routing steps take 10–30 minutes each for the whole US. Click **Show log**: if new lines keep appearing, it's working. `top` in the SSH tab should show `valhalla_build_tiles` busy.
- **A build stopped for lack of space:** free some space (`df -h /opt/project-nomad`), choose fewer states, or untick Keep downloads.
- **“One of the points isn't near a road…”:** the point is outside the states in the road data, or far from any road.
- **No location / “Location needs https”:** open https://nomad1:8590 and trust the certificate (Step 10). On iPhone, check Settings › Privacy & Security › Location Services › Safari Websites › While Using.
- **Certificate warning on https:** the device doesn't trust nomad1's certificate yet (Step 10), or you opened an address not covered (add it in ⚙ › Admin › HTTPS).
- **No sound:** click the page once; check ⚙ › Voice & tones and the device volume.
- **Page looks old after an update:** press **Cmd+Shift+R** (Mac) or **Ctrl+Shift+R** (Windows).
- **Port already in use:** another app is on 8590. Stop it, or use another port in the Nomad form and change `NN_PORT=8590` in the Dockerfile, then rebuild.
