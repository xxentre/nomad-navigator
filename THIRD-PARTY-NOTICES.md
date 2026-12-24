# Third-party notices

Nomad Navigator's own code is under the MIT license (see LICENSE). It includes or uses these parts, each under its own license.

## Included in this repository (`public/vendor`, `public/assets`)

| Part | License | Where |
|---|---|---|
| MapLibre GL JS | BSD-3-Clause | `public/vendor/maplibre-gl.js`, license in `public/vendor/maplibre-LICENSE.txt` |
| maplibre-contour | BSD-3-Clause | `public/vendor/maplibre-contour.min.js`, license in `public/vendor/maplibre-contour-LICENSE.txt` |
| Protomaps basemaps (map style) and sprites | See https://github.com/protomaps/basemaps | `public/vendor/basemaps.js`, `public/assets/sprites` |
| Noto Sans fonts | SIL Open Font License 1.1 | `public/assets/fonts`, license in `public/assets/fonts/OFL.txt` |

## Python packages in each release's `wheels/` folder (not in git)

The exact versions are listed in `requirements.txt`.

| Package | License |
|---|---|
| pyvalhalla (Valhalla routing engine) | MIT |
| osmium (pyosmium) | BSD-2-Clause |
| numpy | BSD-3-Clause |
| cryptography | Apache-2.0 or BSD-3-Clause |
| cffi | MIT |
| pycparser | BSD-3-Clause |
| requests | Apache-2.0 |
| urllib3 | MIT |
| idna | BSD-3-Clause |
| charset-normalizer | MIT |
| certifi | MPL-2.0 |

## Data (made or downloaded on your own server, not in this repository)

- **OpenStreetMap** data © OpenStreetMap contributors, under the Open Database License (ODbL): https://www.openstreetmap.org/copyright
- **Map pictures** come from Project NOMAD's own map files (Protomaps, from OpenStreetMap).
- **USGS** topographic maps (The National Map) and 3DEP elevation are public domain.
- **Elevation tiles** (Terrarium format) are made from public elevation data; see the attribution shown on the map.
