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

# Built size compared with the download (routing + search), used for estimates.
ROUTING_FACTOR = 1.3
SEARCH_FACTOR = 0.45
# Elevation: about 9 MB per 1x1 degree land cell (gzip), ~60 % of cells are land.
HILLS_MB_PER_CELL = 9 * 0.6


def url_for(code):
    return GEOFABRIK.format(slug=STATES[code][1])


def code_for_pmtiles(filename):
    """'new_york_2025-12.pmtiles' -> 'NY' (None if not a state file)."""
    base = filename.lower().rsplit(".", 1)[0]
    best = None
    for code, (name, slug, _b, _m) in STATES.items():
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
