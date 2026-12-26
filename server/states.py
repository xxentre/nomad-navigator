"""US states and regions for the road-data picker.

bbox = (min_lon, min_lat, max_lon, max_lat). est_mb = approximate size of the
Geofabrik .osm.pbf download (the panel replaces it with the real size when online).
"""

import os as _os
GEOFABRIK = _os.environ.get("NN_GEOFABRIK") or "https://download.geofabrik.de/north-america/us/{slug}-latest.osm.pbf"

REGIONS = [
    ("northeast", "Northeast (New England)", ["CT", "ME", "MA", "NH", "RI", "VT"]),
    ("midatlantic", "Mid-Atlantic", ["DE", "DC", "MD", "NJ", "NY", "PA"]),
    ("southeast", "Southeast", ["AL", "FL", "GA", "KY", "MS", "NC", "SC", "TN", "VA", "WV"]),
    ("midwest", "Midwest", ["IL", "IN", "IA", "KS", "MI", "MN", "MO", "NE", "ND", "OH", "SD", "WI"]),
    ("southcentral", "South Central", ["AR", "LA", "OK", "TX"]),
    ("mountain", "Mountain", ["AZ", "CO", "ID", "MT", "NV", "NM", "UT", "WY"]),
    ("pacific", "Pacific", ["CA", "OR", "WA"]),
    ("akhi", "Alaska & Hawaii", ["AK", "HI"]),
]

# code: (name, geofabrik slug, bbox, est_mb)
STATES = {
    "AL": ("Alabama", "alabama", (-88.48, 30.14, -84.89, 35.01), 150),
    "AK": ("Alaska", "alaska", (-179.15, 51.21, -129.98, 71.39), 140),
    "AZ": ("Arizona", "arizona", (-114.82, 31.33, -109.04, 37.00), 300),
    "AR": ("Arkansas", "arkansas", (-94.62, 33.00, -89.64, 36.50), 110),
    "CA": ("California", "california", (-124.41, 32.53, -114.13, 42.01), 1300),
    "CO": ("Colorado", "colorado", (-109.06, 36.99, -102.04, 41.00), 280),
    "CT": ("Connecticut", "connecticut", (-73.73, 40.98, -71.79, 42.05), 90),
    "DE": ("Delaware", "delaware", (-75.79, 38.45, -75.05, 39.84), 30),
    "DC": ("District of Columbia", "district-of-columbia", (-77.12, 38.79, -76.91, 38.99), 30),
    "FL": ("Florida", "florida", (-87.63, 24.40, -80.03, 31.00), 650),
    "GA": ("Georgia", "georgia", (-85.61, 30.36, -80.84, 35.00), 330),
    "HI": ("Hawaii", "hawaii", (-160.25, 18.91, -154.81, 22.24), 40),
    "ID": ("Idaho", "idaho", (-117.24, 41.99, -111.04, 49.00), 110),
    "IL": ("Illinois", "illinois", (-91.51, 36.97, -87.49, 42.51), 330),
    "IN": ("Indiana", "indiana", (-88.10, 37.77, -84.78, 41.76), 200),
    "IA": ("Iowa", "iowa", (-96.64, 40.38, -90.14, 43.50), 180),
    "KS": ("Kansas", "kansas", (-102.05, 36.99, -94.59, 40.00), 120),
    "KY": ("Kentucky", "kentucky", (-89.57, 36.50, -81.96, 39.15), 140),
    "LA": ("Louisiana", "louisiana", (-94.04, 28.93, -88.82, 33.02), 150),
    "ME": ("Maine", "maine", (-71.08, 43.06, -66.95, 47.46), 110),
    "MD": ("Maryland", "maryland", (-79.49, 37.91, -75.05, 39.72), 170),
    "MA": ("Massachusetts", "massachusetts", (-73.51, 41.24, -69.93, 42.89), 230),
    "MI": ("Michigan", "michigan", (-90.42, 41.70, -82.41, 48.31), 320),
    "MN": ("Minnesota", "minnesota", (-97.24, 43.50, -89.49, 49.38), 280),
    "MS": ("Mississippi", "mississippi", (-91.66, 30.17, -88.10, 35.00), 100),
    "MO": ("Missouri", "missouri", (-95.77, 35.99, -89.10, 40.61), 230),
    "MT": ("Montana", "montana", (-116.05, 44.36, -104.04, 49.00), 140),
    "NE": ("Nebraska", "nebraska", (-104.05, 40.00, -95.31, 43.00), 100),
    "NV": ("Nevada", "nevada", (-120.01, 35.00, -114.04, 42.00), 120),
    "NH": ("New Hampshire", "new-hampshire", (-72.56, 42.70, -70.61, 45.31), 70),
    "NJ": ("New Jersey", "new-jersey", (-75.56, 38.93, -73.89, 41.36), 220),
    "NM": ("New Mexico", "new-mexico", (-109.05, 31.33, -103.00, 37.00), 150),
    "NY": ("New York", "new-york", (-79.76, 40.50, -71.86, 45.02), 500),
    "NC": ("North Carolina", "north-carolina", (-84.32, 33.84, -75.46, 36.59), 380),
    "ND": ("North Dakota", "north-dakota", (-104.05, 45.94, -96.55, 49.00), 80),
    "OH": ("Ohio", "ohio", (-84.82, 38.40, -80.52, 42.33), 330),
    "OK": ("Oklahoma", "oklahoma", (-103.00, 33.62, -94.43, 37.00), 180),
    "OR": ("Oregon", "oregon", (-124.57, 41.99, -116.46, 46.29), 260),
    "PA": ("Pennsylvania", "pennsylvania", (-80.52, 39.72, -74.69, 42.27), 400),
    "RI": ("Rhode Island", "rhode-island", (-71.86, 41.15, -71.12, 42.02), 25),
    "SC": ("South Carolina", "south-carolina", (-83.35, 32.03, -78.54, 35.22), 180),
    "SD": ("South Dakota", "south-dakota", (-104.06, 42.48, -96.44, 45.95), 60),
    "TN": ("Tennessee", "tennessee", (-90.31, 34.98, -81.65, 36.68), 220),
    "TX": ("Texas", "texas", (-106.65, 25.84, -93.51, 36.50), 800),
    "UT": ("Utah", "utah", (-114.05, 37.00, -109.04, 42.00), 170),
    "VT": ("Vermont", "vermont", (-73.44, 42.73, -71.46, 45.02), 50),
    "VA": ("Virginia", "virginia", (-83.68, 36.54, -75.24, 39.47), 330),
    "WA": ("Washington", "washington", (-124.85, 45.54, -116.92, 49.00), 300),
    "WV": ("West Virginia", "west-virginia", (-82.64, 37.20, -77.72, 40.64), 90),
    "WI": ("Wisconsin", "wisconsin", (-92.89, 42.49, -86.25, 47.31), 300),
    "WY": ("Wyoming", "wyoming", (-111.06, 40.99, -104.05, 45.01), 70),
}

# ---------------- 1.2.0: other countries (a curated list) ----------------
# Geofabrik paths outside the US: {path}-latest.osm.pbf under the download root.
GEOFABRIK_ROOT = _os.environ.get("NN_GEOFABRIK_ROOT") or "https://download.geofabrik.de/{path}-latest.osm.pbf"

# code: (name, geofabrik path, bbox, est_mb, iso codes NOMAD uses in its map file names, house number after the street,
#        miles?)
COUNTRIES = {
    # US territories
    "C-PR": ("Puerto Rico", "north-america/us/puerto-rico", (-67.95, 17.88, -65.22, 18.53), 71, ["pr"], False, True),
    "C-VI": ("US Virgin Islands", "north-america/us/us-virgin-islands", (-65.09, 17.67, -64.56, 18.42), 3, ["vi"], False, True),
    "C-AO": ("Guam, N. Mariana Is. & American Samoa", "australia-oceania/american-oceania", (144.6, 13.2, 146.1, 20.6), 5,
             ["gu", "mp", "as"], False, True),
    # North America
    "C-CA": ("Canada", "north-america/canada", (-141.0, 41.7, -52.6, 83.1), 6000, ["ca"], False, False),
    "C-MX": ("Mexico", "north-america/mexico", (-118.4, 14.5, -86.7, 32.7), 622, ["mx"], True, False),
    # Central America & the Caribbean
    "C-BZ": ("Belize", "central-america/belize", (-89.23, 15.89, -87.49, 18.50), 18, ["bz"], False, False),
    "C-GT": ("Guatemala", "central-america/guatemala", (-92.23, 13.74, -88.22, 17.82), 125, ["gt"], True, False),
    "C-SV": ("El Salvador", "central-america/el-salvador", (-90.13, 13.15, -87.69, 14.45), 34, ["sv"], True, False),
    "C-HN": ("Honduras", "central-america/honduras", (-89.36, 12.98, -83.13, 16.51), 71, ["hn"], True, False),
    "C-NI": ("Nicaragua", "central-america/nicaragua", (-87.69, 10.71, -82.73, 15.03), 60, ["ni"], True, False),
    "C-CR": ("Costa Rica", "central-america/costa-rica", (-85.95, 8.03, -82.55, 11.22), 38, ["cr"], True, False),
    "C-PA": ("Panama", "central-america/panama", (-83.05, 7.20, -77.17, 9.65), 36, ["pa"], True, False),
    "C-BS": ("Bahamas", "central-america/bahamas", (-79.6, 20.9, -72.7, 27.3), 14, ["bs"], False, False),
    "C-JM": ("Jamaica", "central-america/jamaica", (-78.37, 17.70, -76.18, 18.53), 37, ["jm"], False, False),
    "C-DO": ("Dominican Republic & Haiti", "central-america/haiti-and-domrep", (-74.48, 17.47, -68.32, 19.93), 85,
             ["do", "ht"], True, False),
    # South America
    "C-CO": ("Colombia", "south-america/colombia", (-79.0, -4.23, -66.85, 12.46), 321, ["co"], True, False),
    "C-EC": ("Ecuador", "south-america/ecuador", (-92.0, -5.02, -75.19, 1.68), 120, ["ec"], True, False),
    "C-PE": ("Peru", "south-america/peru", (-81.33, -18.35, -68.65, -0.04), 248, ["pe"], True, False),
    "C-BO": ("Bolivia", "south-america/bolivia", (-69.65, -22.90, -57.45, -9.68), 168, ["bo"], True, False),
    "C-CL": ("Chile", "south-america/chile", (-75.7, -55.98, -66.4, -17.5), 338, ["cl"], True, False),
    "C-AR": ("Argentina", "south-america/argentina", (-73.6, -55.1, -53.6, -21.8), 420, ["ar"], True, False),
    "C-BR": ("Brazil", "south-america/brazil", (-74.0, -33.75, -34.8, 5.27), 2000, ["br"], True, False),
    "C-UY": ("Uruguay", "south-america/uruguay", (-58.44, -34.97, -53.07, -30.08), 55, ["uy"], True, False),
    "C-PY": ("Paraguay", "south-america/paraguay", (-62.65, -27.6, -54.26, -19.29), 148, ["py"], True, False),
    # Europe
    "C-GB": ("United Kingdom", "europe/united-kingdom", (-8.65, 49.86, 1.77, 60.86), 2100, ["gb", "uk"], False, True),
    "C-IE": ("Ireland (with Northern Ireland)", "europe/ireland-and-northern-ireland", (-10.48, 51.42, -5.99, 55.39), 402,
             ["ie"], False, False),
    "C-FR": ("France", "europe/france", (-5.14, 41.33, 9.56, 51.09), 4800, ["fr"], False, False),
    "C-ES": ("Spain", "europe/spain", (-9.3, 35.9, 4.33, 43.79), 1400, ["es"], True, False),
    "C-PT": ("Portugal", "europe/portugal", (-9.52, 36.96, -6.19, 42.15), 412, ["pt"], True, False),
    "C-IT": ("Italy", "europe/italy", (6.63, 35.49, 18.52, 47.09), 2100, ["it"], True, False),
    "C-DE": ("Germany", "europe/germany", (5.87, 47.27, 15.04, 55.06), 4600, ["de"], True, False),
    "C-CH": ("Switzerland", "europe/switzerland", (5.96, 45.82, 10.49, 47.81), 528, ["ch"], True, False),
    "C-AT": ("Austria", "europe/austria", (9.53, 46.37, 17.16, 49.02), 781, ["at"], True, False),
    "C-NL": ("Netherlands", "europe/netherlands", (3.36, 50.75, 7.23, 53.55), 1300, ["nl"], True, False),
    "C-BE": ("Belgium", "europe/belgium", (2.54, 49.50, 6.41, 51.51), 670, ["be"], True, False),
    "C-NO": ("Norway", "europe/norway", (4.65, 57.98, 31.08, 71.19), 1300, ["no"], True, False),
    "C-SE": ("Sweden", "europe/sweden", (11.03, 55.34, 24.17, 69.06), 1000, ["se"], True, False),
    "C-FI": ("Finland", "europe/finland", (20.55, 59.81, 31.59, 70.09), 746, ["fi"], True, False),
    "C-DK": ("Denmark", "europe/denmark", (8.07, 54.56, 15.2, 57.75), 477, ["dk"], True, False),
    "C-PL": ("Poland", "europe/poland", (14.12, 49.0, 24.15, 54.84), 2000, ["pl"], True, False),
    "C-CZ": ("Czech Republic", "europe/czech-republic", (12.09, 48.55, 18.86, 51.06), 913, ["cz"], True, False),
    "C-HR": ("Croatia", "europe/croatia", (13.49, 42.39, 19.45, 46.55), 194, ["hr"], True, False),
    "C-GR": ("Greece", "europe/greece", (19.37, 34.8, 29.65, 41.75), 328, ["gr"], True, False),
    # Oceania
    "C-AU": ("Australia", "australia-oceania/australia", (112.9, -43.65, 153.64, -10.06), 939, ["au"], False, False),
    "C-NZ": ("New Zealand", "australia-oceania/new-zealand", (166.43, -47.29, 178.55, -34.39), 390, ["nz"], False, False),
    # Southern Africa
    "C-ZA": ("South Africa (with Lesotho)", "africa/south-africa-and-lesotho", (16.45, -34.84, 32.89, -22.13), 527,
             ["za", "ls"], False, False),
    "C-NA": ("Namibia", "africa/namibia", (11.73, -28.97, 25.26, -16.96), 53, ["na"], False, False),
    "C-BW": ("Botswana", "africa/botswana", (19.99, -26.91, 29.37, -17.78), 84, ["bw"], False, False),
}

US_CODES = list(STATES.keys())

# Groups shown in the Road data panel after the US regions (id, name, codes).
COUNTRY_REGIONS = [
    ("w-usterr", "US territories", ["C-PR", "C-VI", "C-AO"]),
    ("w-na", "Canada & Mexico", ["C-CA", "C-MX"]),
    ("w-cam", "Central America", ["C-BZ", "C-GT", "C-SV", "C-HN", "C-NI", "C-CR", "C-PA"]),
    ("w-car", "Caribbean", ["C-BS", "C-JM", "C-DO"]),
    ("w-sam", "South America", ["C-CO", "C-EC", "C-PE", "C-BO", "C-CL", "C-AR", "C-BR", "C-UY", "C-PY"]),
    ("w-eu-bi", "Europe: British Isles", ["C-GB", "C-IE"]),
    ("w-eu-w", "Europe: Western", ["C-FR", "C-ES", "C-PT", "C-IT"]),
    ("w-eu-c", "Europe: Central", ["C-DE", "C-CH", "C-AT", "C-NL", "C-BE", "C-PL", "C-CZ"]),
    ("w-eu-n", "Europe: Scandinavia & Finland", ["C-NO", "C-SE", "C-FI", "C-DK"]),
    ("w-eu-s", "Europe: Southeast", ["C-HR", "C-GR"]),
    ("w-oc", "Australia & New Zealand", ["C-AU", "C-NZ"]),
    ("w-af", "Southern Africa", ["C-ZA", "C-NA", "C-BW"]),
]
POPULAR = ["C-CA", "C-MX", "C-PR", "C-GB", "C-DE", "C-AU", "C-NZ"]
SHORTCUTS = [
    ("panam", "🛣 Pan-American route (Mexico to Argentina)",
     ["C-MX", "C-GT", "C-SV", "C-HN", "C-NI", "C-CR", "C-PA", "C-CO", "C-EC", "C-PE", "C-CL", "C-AR"]),
    ("weu", "🇪🇺 Western Europe", ["C-FR", "C-ES", "C-PT", "C-IT", "C-DE", "C-CH", "C-AT", "C-NL", "C-BE"]),
    ("scan", "Scandinavia", ["C-NO", "C-SE", "C-FI", "C-DK"]),
]

for _c, _v in COUNTRIES.items():
    # the builder only needs (name, file name, bbox, size) like the states; the file name can't clash with a state's
    STATES[_c] = (_v[0], "country-" + _v[1].rsplit("/", 1)[1], _v[2], _v[3])


def is_country(code):
    return code in COUNTRIES


def short(code):
    """How a place line ends: 'AZ' for a state, 'Mexico' for a country."""
    return COUNTRIES[code][0].split(" (")[0] if code in COUNTRIES else code


def uses_miles(codes):
    """Road data counts as miles when most of the download is in the US, its territories or the UK."""
    mi = km = 0
    for c in codes:
        mb = STATES[c][3]
        if c in COUNTRIES and not COUNTRIES[c][6]:
            km += mb
        else:
            mi += mb
    return mi >= km


def number_after_street(code):
    return bool(code in COUNTRIES and COUNTRIES[code][5])


# Built size compared with the download (routing + search), used for estimates.
ROUTING_FACTOR = 1.3
SEARCH_FACTOR = 0.45
# Elevation: about 9 MB per 1x1 degree land cell (gzip), ~60 % of cells are land.
HILLS_MB_PER_CELL = 9 * 0.6


def url_for(code):
    if code in COUNTRIES:
        return GEOFABRIK_ROOT.format(path=COUNTRIES[code][1])
    return GEOFABRIK.format(slug=STATES[code][1])


def url_alternates(code):
    """Other address forms to try if the first gives 404 (Geofabrik has used both)."""
    if code not in COUNTRIES:
        return []
    path = COUNTRIES[code][1]
    leaf = path.rsplit("/", 1)[1]
    root = GEOFABRIK_ROOT.replace("{path}-latest.osm.pbf", "")
    return [root + path + "/" + leaf + "-latest.osm.pbf"]


_ISO = {}
for _c, _v in COUNTRIES.items():
    for _i in _v[4]:
        _ISO[_i] = _c
_COUNTRY_FILE = __import__("re").compile(r"^([a-z]{2})_(\d{8})(?:_z\d+)?$")


def code_for_pmtiles(filename):
    """'new_york_2025-12.pmtiles' -> 'NY'; 'mx_20261225_z15.pmtiles' -> 'C-MX' (None if neither)."""
    base = filename.lower().rsplit(".", 1)[0]
    m = _COUNTRY_FILE.match(base)
    if m:
        return _ISO.get(m.group(1))
    best = None
    for code, (name, slug, _b, _m) in STATES.items():
        if code in COUNTRIES:
            continue
        key = slug.replace("-", "_")
        if base == key or base.startswith(key + "_"):
            if best is None or len(key) > len(STATES[best][1]):
                best = code
    return best


def elevation_cells(codes):
    """1x1 degree cells (lon, lat) covering the bboxes of the given states."""
    import math
    cells = set()
    for c in codes:
        x0, y0, x1, y1 = STATES[c][2]
        for x in range(math.floor(x0), math.ceil(x1)):
            for y in range(math.floor(y0), math.ceil(y1)):
                cells.add((x, y))
    return cells


def hills_estimate_mb(codes):
    return round(len(elevation_cells(codes)) * HILLS_MB_PER_CELL)


# Approximate bounding boxes [west, south, east, north], for "pick a state" in Topo maps (1.0.5)
STATE_BBOX = {
    "AL": [-88.47, 30.22, -84.89, 35.01], "AK": [-179.15, 51.21, -129.98, 71.39], "AZ": [-114.82, 31.33, -109.05, 37.0],
    "AR": [-94.62, 33.0, -89.64, 36.5], "CA": [-124.41, 32.53, -114.13, 42.01], "CO": [-109.06, 36.99, -102.04, 41.0],
    "CT": [-73.73, 40.98, -71.79, 42.05], "DE": [-75.79, 38.45, -75.05, 39.84], "DC": [-77.12, 38.79, -76.91, 38.99],
    "FL": [-87.63, 24.52, -80.03, 31.0], "GA": [-85.61, 30.36, -80.84, 35.0], "HI": [-160.25, 18.91, -154.81, 22.24],
    "ID": [-117.24, 41.99, -111.04, 49.0], "IL": [-91.51, 36.97, -87.5, 42.51], "IN": [-88.1, 37.77, -84.78, 41.76],
    "IA": [-96.64, 40.38, -90.14, 43.5], "KS": [-102.05, 36.99, -94.59, 40.0], "KY": [-89.57, 36.5, -81.96, 39.15],
    "LA": [-94.04, 28.93, -88.82, 33.02], "ME": [-71.08, 42.98, -66.95, 47.46], "MD": [-79.49, 37.91, -75.05, 39.72],
    "MA": [-73.51, 41.24, -69.93, 42.89], "MI": [-90.42, 41.7, -82.41, 48.31], "MN": [-97.24, 43.5, -89.49, 49.38],
    "MS": [-91.66, 30.17, -88.1, 35.0], "MO": [-95.77, 35.99, -89.1, 40.61], "MT": [-116.05, 44.36, -104.04, 49.0],
    "NE": [-104.05, 40.0, -95.31, 43.0], "NV": [-120.01, 35.0, -114.04, 42.0], "NH": [-72.56, 42.7, -70.7, 45.31],
    "NJ": [-75.56, 38.93, -73.89, 41.36], "NM": [-109.05, 31.33, -103.0, 37.0], "NY": [-79.76, 40.5, -71.86, 45.02],
    "NC": [-84.32, 33.84, -75.46, 36.59], "ND": [-104.05, 45.94, -96.55, 49.0], "OH": [-84.82, 38.4, -80.52, 41.98],
    "OK": [-103.0, 33.62, -94.43, 37.0], "OR": [-124.57, 41.99, -116.46, 46.29], "PA": [-80.52, 39.72, -74.69, 42.27],
    "RI": [-71.86, 41.15, -71.12, 42.02], "SC": [-83.35, 32.03, -78.54, 35.22], "SD": [-104.06, 42.48, -96.44, 45.95],
    "TN": [-90.31, 34.98, -81.65, 36.68], "TX": [-106.65, 25.84, -93.51, 36.5], "UT": [-114.05, 37.0, -109.04, 42.0],
    "VT": [-73.44, 42.73, -71.46, 45.02], "VA": [-83.68, 36.54, -75.24, 39.47], "WA": [-124.85, 45.54, -116.92, 49.0],
    "WV": [-82.64, 37.2, -77.72, 40.64], "WI": [-92.89, 42.49, -86.25, 47.08], "WY": [-111.06, 40.99, -104.05, 45.01],
}

for _c, _v in COUNTRIES.items():
    STATE_BBOX[_c] = list(_v[2])
