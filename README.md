# Nomad Navigator

Offline maps, search, routing and turn-by-turn spoken directions for the whole United States and 48 other countries and territories, as a custom app for [Project NOMAD](https://www.projectnomad.us/). Everything runs on your own NOMAD server; once the road data is built, no internet is needed.

## Features

**Maps and search**
- Find addresses, businesses, towns, coordinates, and parks, forests, lakes and rivers (with their outlines)
- Category buttons on the map (⛽ Gas, 🍔 Food, 🛒 Grocery, 🏥 Hospital, 💊 Pharmacy, 🛏 Lodging, ⛺ Camp, 💧 Water, 🅿 Parking, 🚻 Rest area, 🏞 Parks): several at once, each with its own icon and color, readable labels, and a list that folds away
- 🏞 Parks: national and state parks, forests, recreation areas and public/private campgrounds, with amenity and activity filters (water, showers, hookups, hiking, fishing, OHV…)
- ⛰ USGS topo maps, contours, shaded relief, 3D terrain and tap-for-elevation for areas you download

**Directions and navigation**
- Car, truck/RV (height, width, length and weight limits), motorcycle, bike, walking/hiking trails and scooter
- Up to 10 stops, route choices, avoid highways, tolls, ferries or unpaved roads
- Live turn-by-turn navigation with spoken directions, custom tones, automatic rerouting and speed-limit signs
- Print, GPX export, and route links to open on another device
- My Location in the browser over https, or from a USB GPS receiver; optional Meshtastic radio positions (with Nomad Messages)

**People and places**
- People with PINs, Admins, and a "just look things up" mode
- Private places and shared folders (Can edit / Can view), Send to…
- Import and export places as CSV, GPX, GeoJSON and KML
- ✏ Suggest a fix for wrong or missing places, approved by an Admin, with optional OpenStreetMap Notes

**Looking after it**
- Directions in 14 languages, kilometers or miles
- Road data built on your own server, for one state, a region, the whole US, or other countries (Canada, Mexico, Central and South America, Europe, Australia and New Zealand, southern Africa), with or without the US, with a reminder when it gets old and a check for newer data
- Export road data to set up another computer without a big build
- Full Backup / Restore and automatic nightly backups (newest 5 kept)
- Built-in Help with search (works offline), and About with every version

## Quick install (ready-made image)

Each release is also published as a ready-made Docker image, `ghcr.io/xxentre/nomad-navigator`, so you don't need to build anything.

1. **On the Project NOMAD computer** (over SSH), run the one-time setup. It shows NOMAD's maps to Nomad Navigator **read-only**, downloads the image, and prints what to type in Project NOMAD:
   ```bash
   curl -fsSLO https://raw.githubusercontent.com/xxentre/nomad-navigator/main/scripts/install.sh
   less install.sh        # read it first (q to quit)
   sudo bash install.sh
   ```
2. **In Project NOMAD** (port 8080) › Add App, enter what it printed: Docker Image `ghcr.io/xxentre/nomad-navigator:X.Y.Z`, port `8590 > 8590`, volume `/opt/project-nomad/storage/nomad-navigator : /app`, and Resource Limits. Press Save & Restart.
3. **Open** `http://<your-nomad-computer>:8590`. The first person becomes the Admin, and the Road data panel opens.

**To update:** edit Nomad Navigator in Project NOMAD, change the version at the end of the Docker Image, and press Save & Restart. Your data stays.

Prefer to build it yourself? Each release's zip has the full source and step-by-step directions (**Nomad Navigator - Install Directions.html**).

## What it needs

- **Project NOMAD** on a 64-bit Intel/AMD (x86_64) computer, with Docker.
- **The map pictures come from Project NOMAD's own maps.** Nomad Navigator reads the states you've already downloaded in NOMAD's Maps Manager (`/opt/project-nomad/storage/maps`), shared read-only, so nothing is copied or downloaded twice. States without NOMAD maps still get search and routing, on a rough world map.
- **Road data for search and routing is Nomad Navigator's own.** An Admin builds it once in ⚙ › Admin › 🗺 Road data, for one state, a region, the whole US or other countries. That needs internet while downloading (about 11 GB for the whole US); after that, everything works offline.
- Memory: 4 GB for everyday use; more while building road data (see System requirements in the directions).

## Install

1. Download the newest **nomad-navigator-X.Y.Z.zip** from [Releases](https://github.com/xxentre/nomad-navigator/releases). The release zip includes the `wheels/` folder that the Docker build needs; a plain clone of this repository does not (see `wheels/README.md`).
2. Follow **nomad-navigator-build-steps.md** (also inside the zip as **Nomad Navigator - Install Directions.html**, with copy buttons).

## Versions

Versions follow [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`. Every version has a git tag (`v1.1.0`), a GitHub Release with the zip, and an entry in [CHANGELOG.md](CHANGELOG.md). How a release is made: [RELEASING.md](RELEASING.md).

## Security

Nomad Navigator is made for a home or camp network. **Don't expose port 8590 to the internet.** Report security problems privately: see [SECURITY.md](SECURITY.md).

## Data and credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL); road and search data are built on your own server from OpenStreetMap extracts. USGS topographic maps and elevation are public domain. Libraries and fonts: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## License

[MIT](LICENSE) for Nomad Navigator's own code. Third-party parts keep their own licenses.

## Safety and disclaimer

Nomad Navigator is a navigation aid, not a replacement for your own judgment.

- **Always obey road signs, closures and local laws.** They take priority over the app's directions.
- **Map data can be wrong or out of date.** Roads, addresses, businesses, speed limits and turn rules come from OpenStreetMap volunteers, and offline data gets older over time.
- **Truck and RV limits are not guaranteed.** Height, width and weight restrictions are only as complete as the map data. Check clearances yourself.
- **A road or trail on the map is not permission to use it.** It may be closed, private, seasonal, or unsafe for your vehicle. Check access and permit rules before you go.
- **Don't use the device while driving.** Set your route before you leave, or have a passenger do it.
- **Don't rely on it alone in remote areas or emergencies.** Carry paper maps, and tell someone your plans.

This software is provided "as is", without warranty of any kind, as stated in the [LICENSE](LICENSE). You use it at your own risk.
