# Nomad Navigator

Offline maps, search, routing and turn-by-turn spoken directions for the whole United States, as a custom app for [Project NOMAD](https://www.projectnomad.us/). Everything runs on your own NOMAD server; once the road data is built, no internet is needed.

- Search addresses, businesses, parks, lakes and campgrounds
- Routes for car, truck/RV (size limits), motorcycle, bike, walking and scooter, with live spoken navigation
- Category buttons (gas, food, water, camp, 🏞 parks…) on the map, with filters
- USGS topo maps, contours, shaded relief and 3D terrain for areas you download
- People with PINs, private and shared places, import/export (CSV, GPX, GeoJSON, KML), automatic backups
- Fix wrong or missing places, with Admin approval and optional OpenStreetMap Notes

## Install

1. Download the newest **nomad-navigator-X.Y.Z.zip** from [Releases](https://github.com/xxentre/nomad-navigator/releases). The release zip includes the `wheels/` folder that the Docker build needs; a plain clone of this repository does not (see `wheels/README.md`).
2. Follow **nomad-navigator-build-steps.md** (also inside the zip as **Nomad Navigator - Install Directions.html**, with copy buttons).

Requirements: a 64-bit Intel/AMD (x86_64) computer running Project NOMAD with Docker. See *System requirements* in the directions.

## Versions

Versions follow [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`. Every version has a git tag (`v1.1.0`), a GitHub Release with the zip, and an entry in [CHANGELOG.md](CHANGELOG.md). How a release is made: [RELEASING.md](RELEASING.md).

## Security

Nomad Navigator is made for a home or camp network. **Don't expose port 8590 to the internet.** Report security problems privately: see [SECURITY.md](SECURITY.md).

## Data and credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL); road and search data are built on your own server from OpenStreetMap extracts. USGS topographic maps and elevation are public domain. Libraries and fonts: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## License

[MIT](LICENSE) for Nomad Navigator's own code. Third-party parts keep their own licenses.
