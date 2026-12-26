"""Offline address / business / place search built from OpenStreetMap state files.

One SQLite file: table `places` + FTS5 index `fts` (name, line2, loc) + grid cells
for "near me" category and reverse (tap on map) lookups."""
import json
import math
import os
from array import array
import re
import sqlite3
import threading
import time
import unicodedata

import states

KIND_PLACE, KIND_POI, KIND_STREET, KIND_ADDR, KIND_FEATURE, KIND_AREA, KIND_CAMP0 = 0, 1, 2, 3, 4, 5, 6
SEARCH_VERSION = 3      # 2 = 1.0.3: big named areas with outlines; 3 = 1.0.4: campground details, activities

CAMP_CATS = ("tourism=camp_site", "tourism=caravan_site")
# Who runs a campground, from its operator name (checked in this order)
PUBLIC_OP = re.compile(r"forest service|usfs|national forest|\bblm\b|bureau of land management|national park service|"
                       r"\bnps\b|army corps|corps of engineers|bureau of reclamation|fish (and|&) wildlife|state park|"
                       r"state of |department of|\bdept\b|county|city of|town of|parks (and|&) rec|recreation district|"
                       r"\btribe\b|\bnation\b|national recreation|wildlife area|\bdnr\b|state forest", re.I)
PRIVATE_OP = re.compile(r"\bkoa\b|kampgrounds of america|thousand trails|sun outdoors|encore|good sam|jellystone|"
                        r"rv resort|\binc\b|\bllc\b|\bcorp", re.I)
# campground tags kept for the card and the amenity filter
CAMP_INFO_TAGS = {"fee": "fee", "tents": "tents", "caravans": "caravans", "capacity": "capacity",
                  "drinking_water": "water", "toilets": "toilets", "shower": "shower",
                  "sanitary_dump_station": "dump", "power_supply": "power", "dog": "dog",
                  "reservation": "reservation", "opening_hours": "hours", "phone": "phone",
                  "contact:phone": "phone", "website": "website", "contact:website": "website",
                  "swimming_pool": "pool", "playground": "playground", "backcountry": "backcountry"}
# Activity points: (key, value) -> activity codes
ACT_TAGS = {
    ("highway", "trailhead"): ["hike"], ("leisure", "slipway"): ["boat"], ("leisure", "marina"): ["boat"],
    ("tourism", "picnic_site"): ["picnic"], ("leisure", "picnic_table"): ["picnic"],
    ("tourism", "viewpoint"): ["view"], ("sport", "climbing"): ["climb"], ("leisure", "fishing"): ["fish"],
    ("fishing", "yes"): ["fish"], ("leisure", "swimming_area"): ["swim"], ("natural", "beach"): ["swim"],
    ("leisure", "playground"): ["play"], ("waterway", "waterfall"): ["waterfall"],
    ("natural", "hot_spring"): ["hotspring"], ("natural", "cave_entrance"): ["cave"],
    ("information", "office"): ["visitor"], ("tourism", "visitor_centre"): ["visitor"],
    ("highway", "bridleway"): ["horse"], ("horse", "designated"): ["horse"],
    ("sport", "motocross"): ["ohv"], ("atv", "designated"): ["ohv"], ("atv", "yes"): ["ohv"],
    ("ohv", "designated"): ["ohv"], ("ohv", "yes"): ["ohv"], ("motorcycle", "designated"): ["ohv"],
    ("4wd_only", "yes"): ["ohv"], ("smoothness", "very_bad"): ["ohv"], ("smoothness", "horrible"): ["ohv"],
    ("smoothness", "very_horrible"): ["ohv"], ("smoothness", "impassable"): ["ohv"],
}
for _v in ("0", "0+", "0-", "1", "1+", "1-", "2", "2+", "2-", "3", "3+", "3-", "4", "5", "6"):
    ACT_TAGS[("mtb:scale", _v)] = ["mtb"]
ACT_NAMES = {"hike": "Hiking", "mtb": "Mountain biking", "horse": "Horseback riding", "fish": "Fishing",
             "boat": "Boating", "swim": "Swimming", "climb": "Climbing", "picnic": "Picnicking",
             "view": "Scenic viewpoints", "visitor": "Visitor center", "play": "Playground",
             "waterfall": "Waterfalls", "hotspring": "Hot springs", "cave": "Caves", "ohv": "Off-road / OHV"}
OHV_NAME = re.compile(r"\bohv\b|off[- ]highway|off[- ]road", re.I)
# areas whose activities are counted (and which make a campground "on public land")
PARKISH = ("boundary=national_park", "boundary=protected_area", "leisure=nature_reserve", "leisure=park",
           "landuse=forest")
PUBLIC_LAND = ("boundary=national_park", "boundary=protected_area", "leisure=nature_reserve")

# Big named areas: read from relations, and from large closed ways. (key, value) -> label
AREA_TAGS = {
    ("boundary", "national_park"): "National park", ("boundary", "protected_area"): "Protected area",
    ("leisure", "nature_reserve"): "Nature reserve", ("leisure", "park"): "Park",
    ("natural", "water"): "Lake", ("water", "lake"): "Lake", ("water", "reservoir"): "Reservoir",
    ("landuse", "reservoir"): "Reservoir", ("natural", "bay"): "Bay", ("natural", "valley"): "Valley",
    ("natural", "mountain_range"): "Mountain range", ("natural", "ridge"): "Ridge",
    ("waterway", "river"): "River", ("landuse", "forest"): "Forest", ("place", "island"): "Island",
    ("tourism", "attraction"): "Attraction", ("tourism", "theme_park"): "Theme park", ("tourism", "zoo"): "Zoo",
}
AREA_ORDER = ("boundary", "leisure", "water", "natural", "landuse", "waterway", "place", "tourism")
LINE_AREAS = {("waterway", "river"), ("natural", "valley"), ("natural", "ridge"), ("natural", "mountain_range")}
REL_TYPES = {"multipolygon", "boundary", "waterway", "route", None}
MIN_WAY_AREA_M = 400          # closed ways smaller than this (bounding-box diagonal) stay ordinary features

PLACE_RANK = {"city": 0, "town": 1, "village": 2, "suburb": 3, "borough": 3, "hamlet": 4, "quarter": 4,
              "neighbourhood": 5, "locality": 6, "isolated_dwelling": 7}
ROADS = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential",
         "living_street", "road", "motorway_link", "trunk_link", "primary_link", "secondary_link",
         "tertiary_link", "service", "track"}
TRAILS = {"path", "footway", "cycleway", "bridleway", "steps"}
POI_KEYS = ("amenity", "shop", "tourism", "leisure", "office", "craft", "healthcare", "historic",
            "emergency", "aeroway", "railway", "public_transport", "man_made", "natural", "highway",
            "waterway", "landuse", "boundary", "building")
POI_SKIP = {("amenity", "parking_space"), ("amenity", "bench"), ("amenity", "waste_basket"),
            ("highway", "crossing"), ("highway", "stop"), ("highway", "traffic_signals"),
            ("highway", "street_lamp"), ("highway", "give_way"), ("highway", "turning_circle"),
            ("highway", "milestone"), ("man_made", "pipeline"), ("man_made", "survey_point"),
            ("natural", "tree"), ("natural", "wood"), ("natural", "scrub"), ("landuse", "residential"),
            ("landuse", "farmland"), ("landuse", "grass"), ("building", "yes"), ("building", "house"),
            ("building", "residential"), ("building", "garage"), ("building", "shed"),
            ("building", "detached"), ("building", "apartments")}
FEATURE_VALUES = {"natural": {"peak", "spring", "water", "bay", "beach", "cave_entrance", "volcano",
                              "saddle", "cliff", "glacier", "arch", "hot_spring", "ridge", "valley"},
                  "waterway": {"river", "waterfall", "dam", "stream", "canal"},
                  "boundary": {"national_park", "protected_area"},
                  "landuse": {"forest", "reservoir", "military", "cemetery"}}

# Category buttons -> OSM tags
CATEGORIES = {
    "gas": ["amenity=fuel"],
    "food": ["amenity=restaurant", "amenity=fast_food", "amenity=cafe", "amenity=food_court"],
    "grocery": ["shop=supermarket", "shop=convenience", "shop=grocery", "shop=greengrocer"],
    "hospital": ["amenity=hospital", "healthcare=hospital", "amenity=clinic", "healthcare=clinic",
                 "healthcare=urgent_care"],
    "pharmacy": ["amenity=pharmacy", "shop=chemist", "healthcare=pharmacy"],
    "lodging": ["tourism=hotel", "tourism=motel", "tourism=guest_house", "tourism=hostel"],
    "camp": ["tourism=camp_site", "tourism=caravan_site", "tourism=camp_pitch"],
    "water": ["amenity=drinking_water", "amenity=water_point", "natural=spring", "man_made=water_tap"],
    "parking": ["amenity=parking"],
    "rest": ["highway=rest_area", "highway=services"],
}

CAT_LABEL = {
    "amenity=fuel": "Gas station", "amenity=restaurant": "Restaurant", "amenity=fast_food": "Fast food",
    "amenity=cafe": "Café", "shop=supermarket": "Supermarket", "shop=convenience": "Convenience store",
    "amenity=hospital": "Hospital", "healthcare=hospital": "Hospital", "amenity=clinic": "Clinic",
    "amenity=pharmacy": "Pharmacy", "tourism=hotel": "Hotel", "tourism=motel": "Motel",
    "tourism=camp_site": "Campground", "tourism=caravan_site": "RV park", "amenity=drinking_water": "Drinking water",
    "amenity=water_point": "Water fill", "natural=spring": "Spring", "amenity=parking": "Parking",
    "highway=rest_area": "Rest area", "highway=services": "Service plaza", "highway=trailhead": "Trailhead",
    "natural=peak": "Peak", "leisure=park": "Park", "amenity=school": "School", "amenity=police": "Police",
    "amenity=fire_station": "Fire station", "amenity=post_office": "Post office", "amenity=bank": "Bank",
    "amenity=place_of_worship": "Place of worship", "shop=hardware": "Hardware store",
    "shop=doityourself": "Home improvement", "amenity=library": "Library", "tourism=museum": "Museum",
    "aeroway=aerodrome": "Airport", "amenity=townhall": "Town hall", "amenity=veterinary": "Vet",
    "shop=car_repair": "Auto repair", "amenity=charging_station": "EV charging",
}

ABBR = [("street", "st"), ("avenue", "ave"), ("road", "rd"), ("drive", "dr"), ("lane", "ln"),
        ("boulevard", "blvd"), ("court", "ct"), ("place", "pl"), ("highway", "hwy"), ("parkway", "pkwy"),
        ("circle", "cir"), ("terrace", "ter"), ("trail", "trl"), ("square", "sq"), ("mount", "mt"),
        ("saint", "st"), ("fort", "ft"), ("north", "n"), ("south", "s"), ("east", "e"), ("west", "w"),
        ("northeast", "ne"), ("northwest", "nw"), ("southeast", "se"), ("southwest", "sw"),
        ("expressway", "expy"), ("freeway", "fwy"), ("route", "rte"), ("county", "co"), ("center", "ctr"),
        ("junction", "jct"), ("heights", "hts"), ("point", "pt"), ("creek", "crk"), ("mountain", "mtn"),
        ("national", "natl"), ("hospital", "hosp"), ("first", "1st"), ("second", "2nd"), ("third", "3rd")]
_EXP = {}
for a, b in ABBR:
    _EXP.setdefault(a, set()).add(b)
    _EXP.setdefault(b, set()).add(a)


# ---------------- shapes for big areas (1.0.3) ----------------
def area_tag(t):
    for k in AREA_ORDER:
        v = t.get(k)
        if v and (k, v) in AREA_TAGS:
            return (k, v)
    return None


def area_label(t, kv):
    pt = (t.get("protection_title") or "").strip()
    if kv[0] == "boundary" and pt and len(pt) <= 40:
        return pt[:1].upper() + pt[1:]
    return AREA_TAGS[kv]


def _proj(lat0):
    kx = 111320.0 * math.cos(math.radians(lat0))
    return kx, 110540.0


def decimate(pts, tol_m):
    """Drop points closer than tol_m to the last kept one (keeps the ends). pts: list of (lat, lon)."""
    if len(pts) <= 2:
        return pts
    kx, ky = _proj(pts[0][0])
    out = [pts[0]]
    la, lo = pts[0]
    t2 = tol_m * tol_m
    for p in pts[1:-1]:
        dx, dy = (p[1] - lo) * kx, (p[0] - la) * ky
        if dx * dx + dy * dy >= t2:
            out.append(p)
            la, lo = p
    out.append(pts[-1])
    return out


def simplify(pts, tol_m):
    """Douglas-Peucker in meters. pts: list of (lat, lon)."""
    n = len(pts)
    if n <= 3:
        return pts
    kx, ky = _proj(sum(p[0] for p in pts[:: max(1, n // 50)]) / len(pts[:: max(1, n // 50)]))
    xs = [p[1] * kx for p in pts]
    ys = [p[0] * ky for p in pts]
    keep = bytearray(n)
    keep[0] = keep[-1] = 1
    stack = [(0, n - 1)]
    t2 = tol_m * tol_m
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        ax, ay, bx, by = xs[a], ys[a], xs[b], ys[b]
        dx, dy = bx - ax, by - ay
        L = dx * dx + dy * dy
        best, bi = -1.0, -1
        for i in range(a + 1, b):
            px, py = xs[i] - ax, ys[i] - ay
            if L > 0:
                u = (px * dx + py * dy) / L
                u = 0.0 if u < 0 else 1.0 if u > 1 else u
                ex, ey = px - u * dx, py - u * dy
            else:
                ex, ey = px, py
            d = ex * ex + ey * ey
            if d > best:
                best, bi = d, i
        if best > t2:
            keep[bi] = 1
            stack.append((a, bi))
            stack.append((bi, b))
    return [pts[i] for i in range(n) if keep[i]]


def encode_line(pts):
    """Google polyline encoding, 5 decimals (about 1 m)."""
    out = []
    plat = plon = 0
    for la, lo in pts:
        ila, ilo = int(round(la * 1e5)), int(round(lo * 1e5))
        for v in (ila - plat, ilo - plon):
            v = ~(v << 1) if v < 0 else v << 1
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1f)) + 63))
                v >>= 5
            out.append(chr(v + 63))
        plat, plon = ila, ilo
    return "".join(out)


def decode_line(s):
    pts, i, la, lo = [], 0, 0, 0
    n = len(s)
    while i < n:
        vals = []
        for _ in range(2):
            shift = res = 0
            while True:
                b = ord(s[i]) - 63
                i += 1
                res |= (b & 0x1f) << shift
                shift += 5
                if b < 0x20:
                    break
            vals.append(~(res >> 1) if res & 1 else res >> 1)
        la += vals[0]
        lo += vals[1]
        pts.append((la / 1e5, lo / 1e5))
    return pts


def join_segments(segs):
    """Join way pieces end to end. segs: list of (first_node, last_node, [(lat, lon)...]).
    Returns (closed rings, open lines)."""
    ends = {}
    for i, (a, b, _c) in enumerate(segs):
        ends.setdefault(a, []).append(i)
        ends.setdefault(b, []).append(i)
    used = bytearray(len(segs))
    rings, lines = [], []
    for i, (a, b, c) in enumerate(segs):
        if used[i] or len(c) < 2:
            continue
        used[i] = 1
        chain, start, end = list(c), a, b
        while start != end:
            nxt = None
            for j in ends.get(end, ()):
                if not used[j]:
                    nxt = j
                    break
            if nxt is None:
                break
            used[nxt] = 1
            ja, jb, jc = segs[nxt]
            if ja == end:
                chain.extend(jc[1:])
                end = jb
            else:
                chain.extend(list(reversed(jc))[1:])
                end = ja
        if start == end and len(chain) >= 4:
            rings.append(chain)
        else:
            lines.append(chain)
    return rings, lines


def ring_area_centroid(ring):
    kx, ky = _proj(ring[0][0])
    a = cx = cy = 0.0
    x0, y0 = ring[0][1] * kx, ring[0][0] * ky
    for i in range(len(ring) - 1):
        x1, y1 = ring[i][1] * kx - x0, ring[i][0] * ky - y0
        x2, y2 = ring[i + 1][1] * kx - x0, ring[i + 1][0] * ky - y0
        cr = x1 * y2 - x2 * y1
        a += cr
        cx += (x1 + x2) * cr
        cy += (y1 + y2) * cr
    a *= 0.5
    if abs(a) < 1e-6:
        return 0.0, ring[0]
    cx, cy = cx / (6 * a) + x0, cy / (6 * a) + y0
    return abs(a), (cy / ky, cx / kx)


def point_in_ring(lat, lon, ring):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        yi, xi = ring[i]
        yj, xj = ring[j]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def label_point(ring):
    """A point inside the ring: its centroid if that is inside, else the middle of the widest
    stretch inside along the centroid's latitude."""
    _a, (clat, clon) = ring_area_centroid(ring)
    if point_in_ring(clat, clon, ring):
        return clat, clon
    xs = []
    for i in range(len(ring) - 1):
        (y1, x1), (y2, x2) = ring[i], ring[i + 1]
        if (y1 > clat) != (y2 > clat):
            xs.append(x1 + (clat - y1) * (x2 - x1) / (y2 - y1))
    xs.sort()
    best = None
    for i in range(0, len(xs) - 1, 2):
        if best is None or xs[i + 1] - xs[i] > best[1] - best[0]:
            best = (xs[i], xs[i + 1])
    if best:
        return clat, (best[0] + best[1]) / 2
    return ring[len(ring) // 2]


def bbox_of(groups):
    mnla = mnlo = 1e9
    mxla = mxlo = -1e9
    for g in groups:
        for la, lo in g:
            if la < mnla: mnla = la
            if la > mxla: mxla = la
            if lo < mnlo: mnlo = lo
            if lo > mxlo: mxlo = lo
    return mnla, mnlo, mxla, mxlo


def bbox_diag_m(bb):
    kx, ky = _proj((bb[0] + bb[2]) / 2)
    return math.hypot((bb[3] - bb[1]) * kx, (bb[2] - bb[0]) * ky)


def shape_for_store(outer, inner, lines):
    """Simplify by size (20-50 m, at most 4000 points) and encode. Returns (t, geom json, bbox) or None."""
    allp = outer + inner + lines
    if not allp:
        return None
    bb = bbox_of(allp)
    diag = bbox_diag_m(bb)
    tol = max(20.0, min(50.0, diag / 2500.0))
    for _ in range(6):
        so = [r for r in (simplify(r, tol) for r in outer) if len(r) >= 4]
        si = [r for r in (simplify(r, tol) for r in inner) if len(r) >= 4]
        sl = [l for l in (simplify(l, tol) for l in lines) if len(l) >= 2]
        if sum(map(len, so + si + sl)) <= 4000:
            break
        tol *= 1.6
    if lines and not so:
        return "l", json.dumps({"l": [encode_line(l) for l in sl]}), bb
    if not so:
        return None
    return "p", json.dumps({"o": [encode_line(r) for r in so], "i": [encode_line(r) for r in si]}), bb


def size_rank(t, outer, lines):
    if t == "p":
        a = sum(ring_area_centroid(r)[0] for r in outer) / 1e6
    else:
        a = 0.0
        for l in lines:
            kx, ky = _proj(l[0][0])
            a += sum(math.hypot((l[i + 1][1] - l[i][1]) * kx, (l[i + 1][0] - l[i][0]) * ky)
                     for i in range(len(l) - 1)) / 1000
    return int(round(math.log10(a + 1) * 10))


def camp_info(t):
    """Details of a campground from its OpenStreetMap tags, and who runs it."""
    info = {}
    for k, short in CAMP_INFO_TAGS.items():
        v = t.get(k)
        if v and short not in info:
            info[short] = v[:120]
    op = (t.get("operator") or t.get("brand") or "").strip()
    if op:
        info["op"] = op[:80]
    ot = (t.get("operator:type") or "").lower()
    if ot in ("public", "government", "state", "federal", "municipal", "community"):
        who = "pub"
    elif ot in ("private", "commercial", "business"):
        who = "priv"
    elif op and PUBLIC_OP.search(op):
        who = "pub"
    elif op and PRIVATE_OP.search(op):
        who = "priv"
    else:
        who = "unk"
    info["who"] = who
    return info


def tag_acts(t):
    out = set()
    for tg in t:
        a = ACT_TAGS.get((tg.k, tg.v))
        if a:
            out.update(a)
    nm = t.get("name") or ""
    if nm and OHV_NAME.search(nm) and (t.get("highway") or t.get("leisure") or t.get("landuse") or t.get("boundary")):
        out.add("ohv")
    if t.get("highway") == "track" and "ohv" in out and t.get("smoothness") and not (
            t.get("motor_vehicle") in ("yes", "designated", "permissive") or t.get("4wd_only") == "yes"):
        # rough tracks count as off-road only when motor vehicles may use them
        if t.get("motor_vehicle") in ("no", "private") or t.get("access") in ("no", "private"):
            out.discard("ohv")
    return out


def fold(s):
    s = unicodedata.normalize("NFKD", s)
    return "".join(c for c in s if not unicodedata.combining(c)).lower()


# 1.2.0: words in any alphabet (ß, ø, ł, Greek…), not only a-z
_WORD_RE = re.compile(r"[^\W_]+")
_TRANSLIT = {"ß": "ss", "ø": "o", "æ": "ae", "œ": "oe", "ł": "l", "đ": "d", "ð": "d", "þ": "th", "ı": "i"}


def _letter_forms(tk):
    """Other spellings of a typed word: 'strasse' also finds 'straße', 'straße' also 'strasse'."""
    out = set()
    t2 = "".join(_TRANSLIT.get(ch, ch) for ch in tk)
    if t2 != tk:
        out.add(t2)
    if "ss" in tk:
        out.add(tk.replace("ss", "ß"))
    return out


def cell_of(lat, lon):
    return (math.floor(lat * 50) + 5000) * 20000 + (math.floor(lon * 50) + 10000)


def deg_token(lat, lon):
    la, lo = math.floor(lat), math.floor(lon)
    return "g%d%s%d%s" % (abs(la), "n" if la >= 0 else "s", abs(lo), "e" if lo >= 0 else "w")


def haversine_km(a_lat, a_lon, b_lat, b_lon):
    p = math.pi / 180
    d = 0.5 - math.cos((b_lat - a_lat) * p) / 2 + math.cos(a_lat * p) * math.cos(b_lat * p) * (
        1 - math.cos((b_lon - a_lon) * p)) / 2
    return 12742 * math.asin(math.sqrt(max(0.0, d)))


SCHEMA = """
PRAGMA journal_mode=OFF;
PRAGMA synchronous=OFF;
PRAGMA temp_store=FILE;
CREATE TABLE places(id INTEGER PRIMARY KEY, osm INTEGER UNIQUE, kind INTEGER, cat TEXT, name TEXT,
                    line2 TEXT, loc TEXT, lat REAL, lon REAL, rank INTEGER, cell INTEGER, info TEXT);
CREATE TABLE meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE outlines(osm INTEGER, part TEXT, t TEXT, minlat REAL, minlon REAL, maxlat REAL, maxlon REAL,
                      geom TEXT, PRIMARY KEY(osm, part));
CREATE TABLE acts(osm INTEGER, act TEXT, lat REAL, lon REAL, cell INTEGER, PRIMARY KEY(osm, act));
"""


class Builder:
    """Builds search.sqlite from a list of (state_code, pbf_path)."""

    def __init__(self, out_path, progress=None, cancelled=None):
        self.out = out_path
        self.progress = progress or (lambda *a: None)
        self.cancelled = cancelled or (lambda: False)
        self.area_states = {}

    def run(self, files):
        import osmium
        if os.path.exists(self.out):
            os.remove(self.out)
        db = sqlite3.connect(self.out)
        db.executescript(SCHEMA)
        total = 0
        for i, (code, path) in enumerate(files):
            if self.cancelled():
                raise InterruptedError()
            sname = states.STATES[code][0]
            self.progress("Search: %s (%d of %d) — finding towns" % (sname, i + 1, len(files)), i / len(files))
            towns = self._towns(osmium, path)
            self.progress("Search: %s (%d of %d) — finding parks, lakes and rivers" % (sname, i + 1, len(files)),
                          (i + 0.1) / len(files))
            rels = self._relations(osmium, path)
            member_name = {}
            for r in rels.values():
                for wid, _role in r["members"]:
                    member_name[wid] = r["name"]
            self.progress("Search: %s (%d of %d) — reading addresses and businesses" % (sname, i + 1, len(files)),
                          (i + 0.2) / len(files))
            total += self._state(osmium, db, code, path, towns, i, len(files), member_name)
            db.commit()
            if rels:
                self.progress("Search: %s (%d of %d) — outlines of %s parks, lakes and rivers" % (
                    sname, i + 1, len(files), f"{len(rels):,}"), (i + 0.8) / len(files))
                total += self._areas(osmium, db, code, path, rels)
                db.commit()
            self.progress("Search: %s (%d of %d) — trails, boat ramps, viewpoints and other activities" % (
                sname, i + 1, len(files)), (i + 0.9) / len(files))
            self._acts(osmium, db, code, path)
            db.commit()
        if self.cancelled():
            raise InterruptedError()
        # an area in several states (a river, a lake on a border) is listed once, with all its states
        for key, (label, names) in self.area_states.items():
            if len(names) > 1:
                db.execute("UPDATE places SET line2=? WHERE osm=?", ("%s · %s" % (label, ", ".join(names)), key))
        self._summaries(db)
        db.commit()
        self.progress("Search: making the index (this takes a while)", 0.97)
        total = db.execute("SELECT COUNT(*) FROM places").fetchone()[0]
        db.execute("CREATE VIRTUAL TABLE fts USING fts5(name, line2, loc, content='places', content_rowid='id', "
                   "tokenize='unicode61 remove_diacritics 2', prefix='2 3')")
        db.execute("INSERT INTO fts(fts) VALUES('rebuild')")
        db.execute("CREATE INDEX idx_cell ON places(cell)")
        db.execute("CREATE INDEX idx_cat ON places(cat, cell) WHERE cat IS NOT NULL")
        db.execute("CREATE INDEX IF NOT EXISTS idx_out_lat ON outlines(minlat, maxlat)")
        db.execute("INSERT INTO meta VALUES('count', ?)", (str(total),))
        db.execute("INSERT INTO meta VALUES('search_version', ?)", (str(SEARCH_VERSION),))
        db.execute("INSERT INTO meta VALUES('built', ?)", (str(int(time.time())),))
        db.commit()
        db.execute("PRAGMA optimize")
        db.close()
        return total

    @staticmethod
    def _towns(osmium, path):
        grid = {}
        fp = osmium.FileProcessor(path, osmium.osm.NODE).with_filter(osmium.filter.KeyFilter("place"))
        for n in fp:
            t = n.tags
            pl = t.get("place")
            name = t.get("name")
            if not name or pl not in ("city", "town", "village", "hamlet", "suburb"):
                continue
            lat, lon = n.location.lat, n.location.lon
            grid.setdefault((math.floor(lat * 10), math.floor(lon * 10)), []).append(
                (lat, lon, name, PLACE_RANK.get(pl, 9)))
        return grid

    @staticmethod
    def _nearest_town(grid, lat, lon):
        gy, gx = math.floor(lat * 10), math.floor(lon * 10)
        best, bd = None, 1e9
        for r in (1, 2):
            for dy in range(-r, r + 1):
                for dx in range(-r, r + 1):
                    if r == 2 and abs(dy) < 2 and abs(dx) < 2:
                        continue
                    for (tlat, tlon, name, rank) in grid.get((gy + dy, gx + dx), ()):
                        d = (tlat - lat) ** 2 + ((tlon - lon) * math.cos(lat * 0.01745)) ** 2
                        d *= (1 + rank * 0.35)  # prefer bigger places a little
                        if d < bd:
                            bd, best = d, name
            if best:
                return best
        return ""

    @staticmethod
    def _relations(osmium, path):
        """Named relations for big areas: parks, forests, lakes, rivers... (members only, no shapes yet)."""
        rels = {}
        fp = osmium.FileProcessor(path, osmium.osm.RELATION).with_filter(osmium.filter.KeyFilter("name"))
        for r in fp:
            t = r.tags
            kv = area_tag(t)
            if not kv or t.get("type") not in REL_TYPES or t.get("boundary") == "administrative":
                continue
            members = [(m.ref, m.role) for m in r.members if m.type == "w"]
            if not members:
                continue
            rels[r.id] = {"name": t.get("name"), "kv": kv, "label": area_label(t, kv), "members": members}
        return rels

    def _store_area(self, db, key, code, kv, label, name, outer, inner, lines, part=""):
        """One big area: its outline (simplified) and its search entry. Returns 1 if a new entry was added."""
        if kv in LINE_AREAS:
            lines = lines + outer
            outer, inner = [], []
        shp = shape_for_store(outer, inner, lines)
        if not shp:
            return 0
        t, geom, bb = shp
        sname = states.STATES[code][0]
        if t == "p":
            big = max(outer, key=lambda r: ring_area_centroid(r)[0])
            lat, lon = label_point(big)
        else:
            lng = max(lines, key=len)
            lat, lon = lng[len(lng) // 2]
        rank = size_rank(t, outer, lines)
        db.execute("INSERT OR IGNORE INTO outlines VALUES(?,?,?,?,?,?,?,?)",
                   (key, part if t == "l" else "", t, bb[0], bb[1], bb[2], bb[3], geom))
        loc = "%s %s %s" % (deg_token(lat, lon), code.lower(), sname.lower())
        cur = db.execute("INSERT OR IGNORE INTO places(osm,kind,cat,name,line2,loc,lat,lon,rank,cell) "
                         "VALUES(?,?,?,?,?,?,?,?,?,?)",
                         (key, KIND_AREA, kv[0] + "=" + kv[1], name, "%s · %s" % (label, sname), loc, lat, lon,
                          rank, cell_of(lat, lon)))
        ent = self.area_states.setdefault(key, (label, []))
        if sname not in ent[1]:
            ent[1].append(sname)
        if cur.rowcount == 0:
            # already added from another state: add this state's place token so it's found from here too
            db.execute("UPDATE places SET loc = loc || ? WHERE osm=? AND instr(loc, ?) = 0",
                       (" " + code.lower(), key, " " + code.lower()))
        return 1 if cur.rowcount else 0

    def _areas(self, osmium, db, code, path, rels):
        """Second look at the state file: the member ways of the big areas, then their outlines."""
        want = set()
        for r in rels.values():
            for wid, _role in r["members"]:
                want.add(wid)
        ways = {}
        fp = (osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY)
              .with_locations("flex_mem")
              .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
              .with_filter(osmium.filter.IdFilter(want)))
        n = 0
        for w in fp:
            if not w.is_way() or w.id not in want:
                continue
            nodes = w.nodes
            pts = [(nd.location.lat, nd.location.lon) for nd in nodes if nd.location.valid()]
            if len(pts) >= 2:
                ways[w.id] = (nodes[0].ref, nodes[len(nodes) - 1].ref, decimate(pts, 8.0))
            n += 1
            if n % 20000 == 0 and self.cancelled():
                raise InterruptedError()
        added = 0
        for i, (rid, r) in enumerate(rels.items()):
            if i % 500 == 0 and self.cancelled():
                raise InterruptedError()
            outer_s, inner_s = [], []
            for wid, role in r["members"]:
                wv = ways.get(wid)
                if wv:
                    (inner_s if role == "inner" else outer_s).append(wv)
            if not outer_s and not inner_s:
                continue
            o_r, o_l = join_segments(outer_s)
            i_r, _i_l = join_segments(inner_s)
            added += self._store_area(db, rid * 4 + 2, code, r["kv"], r["label"], r["name"], o_r, i_r, o_l, code)
        return added

    def _state(self, osmium, db, code, path, towns, idx, nfiles, member_name=None):
        member_name = member_name or {}
        sname = states.STATES[code][0]
        num_after = states.number_after_street(code)     # 1.2.0: "Hauptstraße 12" in much of the world

        def addr_name(hn, street):
            return "%s %s" % (street, hn) if num_after else "%s %s" % (hn, street)
        keys = ["name", "addr:housenumber", "place", "tourism"]
        camp_upd = []      # (info json, osm key) for campgrounds
        act_rows = []      # activity points from named trails
        fp = (osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY)
              .with_locations("flex_mem")
              .with_filter(osmium.filter.KeyFilter(*keys)))
        rows = []
        seen_streets = set()
        count = 0
        last_report = time.time()
        ins = ("INSERT OR IGNORE INTO places(osm,kind,cat,name,line2,loc,lat,lon,rank,cell) "
               "VALUES(?,?,?,?,?,?,?,?,?,?)")

        for o in fp:
            t = o.tags
            if o.is_node():
                if not o.location.valid():
                    continue
                lat, lon = o.location.lat, o.location.lon
                key = o.id * 4
            else:
                nm = t.get("name")
                if nm and member_name.get(o.id) == nm:
                    continue      # part of a big area that is listed once (e.g. a piece of the Colorado River)
                kv = area_tag(t) if nm else None
                if kv and kv != ("waterway", "river"):
                    nodes = o.nodes
                    pts = [(nd.location.lat, nd.location.lon) for nd in nodes if nd.location.valid()]
                    if len(pts) >= 2:
                        bb = bbox_of([pts])
                        if bbox_diag_m(bb) >= MIN_WAY_AREA_M:
                            closed = nodes[0].ref == nodes[len(nodes) - 1].ref
                            if kv in LINE_AREAS or closed:
                                pts = decimate(pts, 8.0)
                                count += self._store_area(db, o.id * 4 + 1, code, kv, area_label(t, kv), nm,
                                                          [pts] if closed else [], [], [] if closed else [pts])
                                continue
                lats = lons = 0.0
                n = 0
                nodes = o.nodes
                step = max(1, len(nodes) // 50)
                for k in range(0, len(nodes), step):
                    loc = nodes[k].location
                    if loc.valid():
                        lats += loc.lat
                        lons += loc.lon
                        n += 1
                if not n:
                    continue
                if t.get("highway") in ROADS or t.get("highway") in TRAILS:
                    mid = nodes[len(nodes) // 2].location
                    if mid.valid():
                        lat, lon = mid.lat, mid.lon
                    else:
                        lat, lon = lats / n, lons / n
                else:
                    lat, lon = lats / n, lons / n
                key = o.id * 4 + 1

            loc = "%s %s %s" % (deg_token(lat, lon), code.lower(), sname.lower())
            cell = cell_of(lat, lon)
            name = t.get("name")
            en = t.get("name:en")
            if en and name and en != name:
                loc += " " + " ".join(_WORD_RE.findall(fold(en)))   # 1.2.0: found by the English name too
            hn = t.get("addr:housenumber")
            street = t.get("addr:street")
            city = t.get("addr:city") or ""
            pc = (t.get("addr:postcode") or "")[:10]

            def place_line():
                c = city or self._nearest_town(towns, lat, lon)
                s = (c + ", " if c else "") + states.short(code)
                return s + (" " + pc if pc else "")

            tour = t.get("tourism")
            if tour in ("camp_site", "caravan_site"):
                camp_upd.append((json.dumps(camp_info(t), separators=(",", ":")), key))
                if not name:
                    # dispersed / backcountry sites: only for the Camp button and the Parks tab, not text search
                    rows.append((key, KIND_CAMP0, "tourism=" + tour, "", "Campsite (no name) · " + place_line(),
                                 loc, lat, lon, 90, cell))
                    continue
            elif not name and not hn and not t.get("place"):
                continue
            pl = t.get("place")
            if pl and name and pl in PLACE_RANK:
                rows.append((key, KIND_PLACE, "place=" + pl, name, pl.replace("_", " ").title() + " · " + sname,
                             loc, lat, lon, PLACE_RANK[pl], cell))
            elif name:
                hw = t.get("highway")
                if o.is_way() and (hw in ROADS or hw in TRAILS):
                    sk = (name.lower(), math.floor(lat * 20), math.floor(lon * 20))
                    if sk not in seen_streets:
                        seen_streets.add(sk)
                        kind = KIND_FEATURE if hw in TRAILS else KIND_STREET
                        rows.append((key, kind, "highway=trail" if hw in TRAILS else None, name,
                                     ("Trail · " if hw in TRAILS else "") + place_line(), loc, lat, lon, 50, cell))
                    if hw in TRAILS or (hw == "track" and t.get("foot") == "designated"):
                        acts_here = {"hike"} | tag_acts(t)
                        if t.get("bicycle") == "designated" and hw in ("path", "track"):
                            acts_here.add("mtb")
                        for a in acts_here:
                            act_rows.append((key, a, lat, lon, cell))
                else:
                    cat = None
                    feature = False
                    for k in POI_KEYS:
                        v = t.get(k)
                        if not v or (k, v) in POI_SKIP or k == "building":
                            continue
                        if k in FEATURE_VALUES:
                            if v not in FEATURE_VALUES[k]:
                                continue
                            feature = True
                        elif k == "highway" and v not in ("trailhead", "rest_area", "services", "bus_stop"):
                            continue
                        elif k == "man_made" and v not in ("water_tower", "lighthouse", "water_tap", "tower",
                                                           "water_well"):
                            continue
                        cat = k + "=" + v
                        break
                    if cat:
                        label = CAT_LABEL.get(cat) or cat.split("=", 1)[1].replace("_", " ").capitalize()
                        if hn and street:
                            l2 = "%s · %s, %s" % (label, addr_name(hn, street), place_line())
                        else:
                            l2 = "%s · %s" % (label, place_line())
                        rows.append((key, KIND_FEATURE if feature else KIND_POI, cat, name, l2, loc, lat, lon,
                                     30 if feature else 20, cell))
                    elif hn and street:
                        rows.append((key, KIND_ADDR, None, addr_name(hn, street), place_line(), loc, lat, lon,
                                     60, cell))
            elif hn and street:
                rows.append((key, KIND_ADDR, None, addr_name(hn, street), place_line(), loc, lat, lon, 60, cell))

            if len(rows) >= 50000:
                db.executemany(ins, rows)
                count += len(rows)
                rows = []
                if self.cancelled():
                    raise InterruptedError()
                if time.time() - last_report > 3:
                    last_report = time.time()
                    self.progress("Search: %s (%d of %d) — %s entries" % (sname, idx + 1, nfiles, f"{count:,}"),
                                  (idx + 0.5) / nfiles)
        if rows:
            db.executemany(ins, rows)
            count += len(rows)
        if camp_upd:
            db.executemany("UPDATE places SET info=? WHERE osm=?", camp_upd)
        if act_rows:
            db.executemany("INSERT OR IGNORE INTO acts VALUES(?,?,?,?,?)", act_rows)
        return count

    def _acts(self, osmium, db, code, path):
        """Activity points: boat ramps, picnic sites, viewpoints, climbing, trailheads, off-road tracks…
        (named or not). Used to say what you can do in a park or near a campground."""
        fp = (osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY)
              .with_locations("flex_mem")
              .with_filter(osmium.filter.TagFilter(*ACT_TAGS.keys())))
        rows = []
        n = 0
        for o in fp:
            acts = tag_acts(o.tags)
            if not acts:
                continue
            if o.is_node():
                if not o.location.valid():
                    continue
                lat, lon = o.location.lat, o.location.lon
                key = o.id * 4
            else:
                nodes = o.nodes
                mid = nodes[len(nodes) // 2].location
                if not mid.valid():
                    continue
                lat, lon = mid.lat, mid.lon
                key = o.id * 4 + 1
            c = cell_of(lat, lon)
            for a in acts:
                rows.append((key, a, lat, lon, c))
            n += 1
            if len(rows) >= 50000:
                db.executemany("INSERT OR IGNORE INTO acts VALUES(?,?,?,?,?)", rows)
                rows = []
                if self.cancelled():
                    raise InterruptedError()
        if rows:
            db.executemany("INSERT OR IGNORE INTO acts VALUES(?,?,?,?,?)", rows)
        return n

    @staticmethod
    def _cells_for_bbox(bb, limit=40000):
        cy0, cy1 = math.floor(bb[0] * 50), math.floor(bb[2] * 50)
        cx0, cx1 = math.floor(bb[1] * 50), math.floor(bb[3] * 50)
        if (cy1 - cy0 + 1) * (cx1 - cx0 + 1) > limit:
            return None
        return [(cy + 5000) * 20000 + (cx + 10000) for cy in range(cy0, cy1 + 1) for cx in range(cx0, cx1 + 1)]

    @staticmethod
    def _acts_in_cells(db, cells):
        out = []
        for i in range(0, len(cells), 900):
            chunk = cells[i:i + 900]
            out.extend(db.execute("SELECT act, lat, lon FROM acts WHERE cell IN (%s)" % ",".join("?" * len(chunk)),
                                  chunk).fetchall())
        return out

    def _summaries(self, db):
        """After all states: what you can do in each park, and near each campground; and whether a
        campground with no operator is on public land."""
        db.execute("CREATE INDEX IF NOT EXISTS idx_acts_cell ON acts(cell)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_out_lat ON outlines(minlat, maxlat)")
        parks = db.execute("SELECT p.osm, p.info FROM places p WHERE p.kind=? AND p.cat IN (%s)" %
                           ",".join("?" * len(PARKISH)), (KIND_AREA,) + PARKISH).fetchall()
        upd = []
        for i, (osm, info) in enumerate(parks):
            if i % 2000 == 0:
                if self.cancelled():
                    raise InterruptedError()
                self.progress("Search: activities in parks (%s of %s)" % (f"{i:,}", f"{len(parks):,}"), 0.95)
            rows = db.execute("SELECT minlat,minlon,maxlat,maxlon,geom FROM outlines WHERE osm=? AND t='p'",
                              (osm,)).fetchall()
            counts = {}
            for mnla, mnlo, mxla, mxlo, g in rows:
                cells = self._cells_for_bbox((mnla, mnlo, mxla, mxlo))
                if not cells:
                    continue
                pts = self._acts_in_cells(db, cells)
                if not pts:
                    continue
                d = json.loads(g)
                outer = [decode_line(x) for x in d.get("o", [])]
                inner = [decode_line(x) for x in d.get("i", [])]
                for a, la, lo in pts:
                    if mnla <= la <= mxla and mnlo <= lo <= mxlo and any(point_in_ring(la, lo, o) for o in outer) \
                            and not any(point_in_ring(la, lo, r) for r in inner):
                        counts[a] = counts.get(a, 0) + 1
            if counts:
                inf = json.loads(info) if info else {}
                inf["acts"] = counts
                upd.append((json.dumps(inf, separators=(",", ":")), osm))
        db.executemany("UPDATE places SET info=? WHERE osm=?", upd)
        # campgrounds: activities within about 1 km, their own pool/playground, and public land
        camps = db.execute("SELECT osm, lat, lon, cell, info FROM places WHERE cat IN (?,?)", CAMP_CATS).fetchall()
        upd = []
        for i, (osm, lat, lon, cell, info) in enumerate(camps):
            if i % 5000 == 0:
                if self.cancelled():
                    raise InterruptedError()
                self.progress("Search: campgrounds (%s of %s)" % (f"{i:,}", f"{len(camps):,}"), 0.96)
            inf = json.loads(info) if info else {"who": "unk"}
            cy, cx = math.floor(lat * 50), math.floor(lon * 50)
            cells = [(cy + dy + 5000) * 20000 + (cx + dx + 10000) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
            counts = {}
            for a, la, lo in self._acts_in_cells(db, cells):
                if haversine_km(lat, lon, la, lo) <= 1.0:
                    counts[a] = counts.get(a, 0) + 1
            if inf.get("pool") not in (None, "no"):
                counts["swim"] = counts.get("swim", 0) + 1
            if inf.get("playground") not in (None, "no"):
                counts["play"] = counts.get("play", 0) + 1
            if counts:
                inf["acts"] = counts
            if inf.get("who") == "unk":
                rows = db.execute(
                    "SELECT o.geom, p.name FROM outlines o JOIN places p ON p.osm=o.osm WHERE o.t='p' AND "
                    "? BETWEEN o.minlat AND o.maxlat AND ? BETWEEN o.minlon AND o.maxlon AND p.cat IN (%s) "
                    "ORDER BY (o.maxlat-o.minlat)*(o.maxlon-o.minlon) LIMIT 15" % ",".join("?" * len(PUBLIC_LAND)),
                    (lat, lon) + PUBLIC_LAND).fetchall()
                for g, pname in rows:
                    d = json.loads(g)
                    if any(point_in_ring(lat, lon, decode_line(x)) for x in d.get("o", [])) and not any(
                            point_in_ring(lat, lon, decode_line(x)) for x in d.get("i", [])):
                        inf["who"] = "land"
                        inf["land"] = pname
                        break
            upd.append((json.dumps(inf, separators=(",", ":")), osm))
        db.executemany("UPDATE places SET info=? WHERE osm=?", upd)


class Search:
    def __init__(self):
        self.path = None
        self._local = threading.local()
        self.gen = 0

    def open(self, path):
        self.path = path if path and os.path.exists(path) else None
        self.gen += 1

    def _db(self):
        if not self.path:
            return None
        loc = self._local
        if getattr(loc, "gen", -1) != self.gen:
            if getattr(loc, "db", None):
                loc.db.close()
            loc.db = sqlite3.connect("file:%s?mode=ro" % self.path, uri=True, check_same_thread=False)
            loc.gen = self.gen
        return loc.db

    def count(self):
        db = self._db()
        if not db:
            return 0
        try:
            return int(db.execute("SELECT v FROM meta WHERE k='count'").fetchone()[0])
        except Exception:
            return 0

    @staticmethod
    def _fts_expr(q):
        toks = _WORD_RE.findall(fold(q))
        if not toks:
            return None, toks
        parts = []
        for i, tk in enumerate(toks):
            forms = {tk} | _EXP.get(tk, set()) | _letter_forms(tk)
            last = i == len(toks) - 1
            fs = []
            for f in sorted(forms):
                if last or (len(f) >= 3 and not f.isdigit()):
                    fs.append('"%s"*' % f)
                else:
                    fs.append('"%s"' % f)
            parts.append("(" + " OR ".join(fs) + ")" if len(fs) > 1 else fs[0])
        return " AND ".join(parts), toks

    @staticmethod
    def _row(r, clat=None, clon=None):
        d = {"id": r[0], "kind": r[1], "cat": r[2], "name": r[3], "line2": r[4], "lat": r[5], "lon": r[6]}
        if r[1] == KIND_AREA:
            d["area"] = True
        if clat is not None:
            d["km"] = round(haversine_km(clat, clon, r[5], r[6]), 2)
        return d

    def query(self, q, lat=None, lon=None, limit=12):
        db = self._db()
        out = []
        coords = parse_coords(q)
        if coords:
            out.append({"id": 0, "kind": 9, "cat": None, "name": "%.6f, %.6f" % coords,
                        "line2": "Coordinates", "lat": coords[0], "lon": coords[1]})
        if not db:
            return out
        expr, toks = self._fts_expr(q)
        if not expr:
            return out
        sql = ("SELECT p.id,p.kind,p.cat,p.name,p.line2,p.lat,p.lon,p.rank FROM fts JOIN places p "
               "ON p.id=fts.rowid WHERE fts MATCH ? LIMIT ?")
        rows = []
        seen = set()
        if lat is not None:
            la, lo = math.floor(lat), math.floor(lon)
            cells = " OR ".join(deg_token(la + dy + 0.5, lo + dx + 0.5) for dy in (-1, 0, 1) for dx in (-1, 0, 1))
            try:
                for r in db.execute(sql, ("(%s) AND loc:(%s)" % (expr, cells), 400)):
                    rows.append(r)
                    seen.add(r[0])
            except sqlite3.OperationalError:
                pass
        if len(rows) < 30:
            try:
                for r in db.execute(sql, (expr, 400)):
                    if r[0] not in seen:
                        rows.append(r)
            except sqlite3.OperationalError:
                pass
        qf = fold(q).strip()
        starts_num = bool(toks and (toks[0].isdigit() or toks[-1].isdigit()))
        scored = []
        for r in rows:
            if r[1] == KIND_CAMP0:
                continue        # unnamed campsites are only for the Camp button and the Parks tab
            name = fold(r[3] or "")
            s = 0.0
            if name == qf:
                s += 6
            elif name.startswith(qf):
                s += 4
            elif qf in name:
                s += 2
            kind = r[1]
            if kind == KIND_PLACE:
                s += 5 - r[7] * 0.6
            elif kind == KIND_ADDR:
                s += 3 if starts_num else -1
            elif kind == KIND_STREET:
                s += 1.5
            elif kind == KIND_POI:
                s += 2
            elif kind == KIND_AREA:
                s += 2 + min(4.5, (r[7] or 0) / 9.0)     # big parks and lakes before small things of that name
            else:
                s += 1.5
            if lat is not None:
                s -= math.log1p(haversine_km(lat, lon, r[5], r[6])) * 0.9
            scored.append((s, r))
        scored.sort(key=lambda x: -x[0])
        for s, r in scored[:limit]:
            out.append(self._row(r, lat, lon))
        return out

    def category(self, cat, lat, lon, limit=30, filters=None, bbox=None):
        db = self._db()
        if not db or cat not in CATEGORIES:
            return []
        tags = CATEGORIES[cat]
        cells = Builder._cells_for_bbox((bbox[1], bbox[0], bbox[3], bbox[2]), 6000) if bbox else None
        if cat == "camp" and self.version() >= 3:
            return self._camp_category(db, tags, lat, lon, 500 if cells else limit, filters or {}, cells)
        if cells:
            # 1.0.6: everything in the part of the map in view (up to 500, nearest the middle first)
            found = []
            for i in range(0, len(cells), 900):
                chunk = cells[i:i + 900]
                found.extend(db.execute("SELECT id,kind,cat,name,line2,lat,lon FROM places WHERE cat IN (%s) AND "
                                        "cell IN (%s)" % (",".join("?" * len(tags)), ",".join("?" * len(chunk))),
                                        list(tags) + chunk).fetchall())
            res = [self._row(r, lat, lon) for r in found
                   if bbox[1] <= r[5] <= bbox[3] and bbox[0] <= r[6] <= bbox[2]]
            res.sort(key=lambda d: d["km"])
            return res[:500]
        found = []
        for radius in (6, 15, 40, 100):  # grid cells of 0.02 deg (~2 km)
            if radius > 15:
                step = radius // 15
            else:
                step = 1
            cy, cx = math.floor(lat * 50), math.floor(lon * 50)
            cells = [(cy + dy + 5000) * 20000 + (cx + dx + 10000)
                     for dy in range(-radius, radius + 1) for dx in range(-radius, radius + 1)]
            found = []
            for i in range(0, len(cells), 900):
                chunk = cells[i:i + 900]
                sql = ("SELECT id,kind,cat,name,line2,lat,lon FROM places WHERE cat IN (%s) AND cell IN (%s)" %
                       (",".join("?" * len(tags)), ",".join("?" * len(chunk))))
                found.extend(db.execute(sql, tags + chunk).fetchall())
            if len(found) >= 8 or step > 1 and radius == 100:
                break
        res = [self._row(r, lat, lon) for r in found]
        res.sort(key=lambda d: d["km"])
        return res[:limit]

    def _camp_category(self, db, tags, lat, lon, limit, f, view_cells=None):
        """The Camp button with filters: who runs it, amenities, activities, unnamed sites."""
        hidden = 0
        out = []
        for radius in ((0,) if view_cells else (6, 15, 40, 100)):
            cy, cx = math.floor(lat * 50), math.floor(lon * 50)
            cells = view_cells or [(cy + dy + 5000) * 20000 + (cx + dx + 10000)
                                   for dy in range(-radius, radius + 1) for dx in range(-radius, radius + 1)]
            found = []
            for i in range(0, len(cells), 900):
                chunk = cells[i:i + 900]
                found.extend(db.execute(
                    "SELECT id,kind,cat,name,line2,lat,lon,info FROM places WHERE cat IN (%s) AND cell IN (%s)" % (
                        ",".join("?" * len(tags)), ",".join("?" * len(chunk))), list(tags) + chunk).fetchall())
            out, hidden = [], 0
            for r in found:
                d = self._camp_item(r, lat, lon)
                ok = self._passes(d, f, camp=True)
                if ok is None:
                    hidden += 1
                elif ok:
                    out.append(d)
            if view_cells or len(out) >= 8 or radius == 100:
                break
        out.sort(key=lambda d: d["km"])
        return {"results": out[:limit], "hidden": hidden}

    def _camp_item(self, r, clat=None, clon=None):
        d = self._row(r[:7], clat, clon)
        info = json.loads(r[7]) if r[7] else {}
        d["info"] = info
        d["who"] = info.get("who", "unk")
        if r[1] == KIND_CAMP0:
            d["name"] = "Campsite (no name)"
            d["unnamed"] = True
        return d

    AMEN_KEY = {"free": "fee", "water": "water", "toilets": "toilets", "shower": "shower", "rv": "caravans",
                "tents": "tents", "power": "power", "dump": "dump", "dogs": "dog", "noresv": "reservation"}

    @classmethod
    def _amen_yes(cls, info, a):
        v = (info.get(cls.AMEN_KEY[a]) or "").lower()
        if a == "free":
            return v == "no"
        if a == "noresv":
            return v == "no"
        if a == "dogs":
            return v in ("yes", "leashed", "unleashed", "outside")
        return bool(v) and v != "no"

    def _passes(self, d, f, camp):
        """True = show, False = hide, None = hidden because nothing is recorded (shown with 'unknown')."""
        info = d.get("info") or {}
        if camp:
            who = f.get("who")
            if who and who != "all":
                w = d.get("who", "unk")
                if who == "public" and w not in ("pub", "land"):
                    return False
                if who == "private" and w != "priv":
                    return False
            if d.get("unnamed") and not f.get("unnamed"):
                return False
        unknown = False
        for a in f.get("need") or ():
            if a not in self.AMEN_KEY or not camp:
                continue
            if self.AMEN_KEY[a] not in info:
                unknown = True
            elif not self._amen_yes(info, a):
                return False
        acts = info.get("acts") or {}
        for a in f.get("acts") or ():
            if not acts:
                unknown = True
            elif not acts.get(a):
                return False
        if unknown:
            if f.get("unknown"):
                d["unknown"] = True
                return True
            return None
        return True

    # ---------- the Parks tab (1.0.4) ----------
    PARK_TYPES = [
        ("np", "National park", re.compile(r"\bNational Park\b(?!\s+Service)", re.I)),
        ("nm", "National monument", re.compile(r"\bNational Monument\b", re.I)),
        ("nra", "National recreation area", re.compile(r"\bNational Recreation Area\b", re.I)),
        ("nf", "National forest", re.compile(r"\bNational Forests?\b", re.I)),
        ("no", "National area", re.compile(r"\bNational (Preserve|Seashore|Lakeshore|Historical Park|Historic(al)? Site|"
                                           r"Wildlife Refuge|Grasslands?|Conservation Area|Memorial|Battlefield|"
                                           r"Military Park|Scenic Area|Scenic River|Wild and Scenic River|Reserve|"
                                           r"Volcanic Monument)\b", re.I)),
        ("sra", "State recreation area", re.compile(r"\bState Recreation Area\b", re.I)),
        ("sna", "State natural area", re.compile(r"\bState (Natural Area|Nature Preserve)\b", re.I)),
        ("sp", "State park", re.compile(r"\bState (Park|Historic(al)? Park|Historic(al)? Site|Beach)\b", re.I)),
    ]
    CAMP_TYPES = {"pub": "cpub", "land": "cpub", "priv": "cpriv", "unk": "cunk"}
    TYPE_LABEL = dict([(c, l) for c, l, _r in PARK_TYPES] +
                      [("cpub", "Public campground"), ("cpriv", "Private campground"), ("cunk", "Campground")])

    def _park_list(self):
        db = self._db()
        if not db:
            return []
        cache = getattr(self, "_parks", None)
        if cache and cache[0] == (self.path, self.gen):
            return cache[1]
        codes = {c.lower() for c in states.STATES}
        items = {}
        has_info = self.version() >= 3
        cols = "id,kind,cat,name,line2,lat,lon,rank,loc" + (",info" if has_info else ",NULL")
        for r in db.execute("SELECT %s FROM places WHERE kind=? AND cat IN (%s)" % (cols, ",".join("?" * len(PARKISH))),
                            (KIND_AREA,) + PARKISH):
            label = (r[4] or "").split(" · ")[0]
            text = "%s | %s" % (r[3], label)
            typ = next((c for c, _l, rx in self.PARK_TYPES if rx.search(text)), None)
            if not typ:
                continue
            sts = sorted({t.upper() for t in (r[8] or "").split()[1:] if t in codes})
            d = {"id": r[0], "kind": r[1], "cat": r[2], "name": r[3], "line2": r[4], "lat": r[5], "lon": r[6],
                 "area": True, "type": typ, "states": sts, "info": json.loads(r[9]) if r[9] else {}, "_rank": r[7] or 0}
            k = (fold(r[3]), typ)
            old = items.get(k)
            if old and set(old["states"]) & set(sts) or (old and not sts):
                if d["_rank"] > old["_rank"]:
                    d["states"] = sorted(set(old["states"]) | set(sts))
                    items[k] = d
                else:
                    old["states"] = sorted(set(old["states"]) | set(sts))
                continue
            if old:
                k = (fold(r[3]), typ, tuple(sts))
            items[k] = d
        if has_info:
            for r in db.execute("SELECT id,kind,cat,name,line2,lat,lon,info,loc FROM places WHERE cat IN (?,?)",
                                CAMP_CATS):
                d = self._camp_item(r)
                d["type"] = self.CAMP_TYPES.get(d["who"], "cunk")
                d["states"] = sorted({t.upper() for t in (r[8] or "").split()[1:] if t in codes})
                items[("camp", r[0])] = d
        lst = list(items.values())
        for d in lst:
            d["type_label"] = self.TYPE_LABEL.get(d["type"], "")
            d.pop("_rank", None)
        self._parks = ((self.path, self.gen), lst)
        return lst

    def parks(self, types, state=None, q="", sort="near", lat=None, lon=None, offset=0, limit=100, f=None):
        f = f or {}
        types = set(types)
        qf = fold(q).strip()
        out, hidden, counts = [], 0, {}
        for d in self._park_list():
            if d["type"] not in types:
                continue
            if state and state.upper() not in d["states"]:
                continue
            if qf and qf not in fold(d["name"]):
                continue
            e = dict(d)
            e.pop("unknown", None)
            camp = d["type"] in ("cpub", "cpriv", "cunk")
            ok = self._passes(e, f, camp=camp)
            if ok is None:
                hidden += 1
                continue
            if not ok:
                continue
            if lat is not None:
                e["km"] = round(haversine_km(lat, lon, d["lat"], d["lon"]), 1)
            counts[d["type"]] = counts.get(d["type"], 0) + 1
            out.append(e)
        if sort == "az" or lat is None:
            out.sort(key=lambda e: (e.get("unnamed", False), fold(e["name"])))
        else:
            out.sort(key=lambda e: e["km"])
        total = len(out)
        page = out[offset:offset + limit]
        for e in page:          # keep the list light: details come with the card
            inf = e.get("info") or {}
            e["acts"] = inf.get("acts") or {}
            e.pop("info", None)
        return {"total": total, "counts": counts, "hidden": hidden, "items": page,
                "labels": self.TYPE_LABEL, "ready": bool(self.path), "version": self.version()}

    def state_at(self, lat, lon):
        """The state code of the nearest search entries to a point (for "the state the map is in")."""
        db = self._db()
        if not db:
            return None
        codes = {c.lower() for c in states.STATES}
        for r in (1, 5, 15):
            cy, cx = math.floor(lat * 50), math.floor(lon * 50)
            cells = [(cy + dy + 5000) * 20000 + (cx + dx + 10000) for dy in range(-r, r + 1, max(1, r // 3))
                     for dx in range(-r, r + 1, max(1, r // 3))]
            rows = db.execute("SELECT loc FROM places WHERE cell IN (%s) AND kind IN (0,1,2,3) LIMIT 40" %
                              ",".join("?" * len(cells)), cells).fetchall()
            votes = {}
            for (loc,) in rows:
                t = (loc or "").split()
                if len(t) > 1 and t[1] in codes:
                    votes[t[1]] = votes.get(t[1], 0) + 1
            if votes:
                return max(votes, key=votes.get).upper()
        return None

    def parks_map(self, types, bbox, zoom, f=None, outlines=True):
        """1.0.6: the Parks matches inside the map view (points), and simplified outlines of the areas."""
        f = f or {}
        types = set(types)
        w, s_, e, n = bbox
        pts, hidden = [], 0
        for d in self._park_list():
            if d["type"] not in types or not (s_ <= d["lat"] <= n and w <= d["lon"] <= e):
                continue
            x = dict(d)
            ok = self._passes(x, f, camp=d["type"] in ("cpub", "cpriv", "cunk"))
            if ok is None:
                hidden += 1
                continue
            if not ok:
                continue
            pts.append(x)
        clat, clon = (s_ + n) / 2, (w + e) / 2
        for x in pts:
            x["km"] = round(haversine_km(clat, clon, x["lat"], x["lon"]), 1)
            inf = x.get("info") or {}
            x["acts"] = inf.get("acts") or {}
            if inf.get("op"):
                x["op"] = inf["op"]
            if inf.get("land"):
                x["land"] = inf["land"]
            x.pop("info", None)
        pts.sort(key=lambda x: x["km"])
        pts = pts[:5000]
        shapes = []
        if outlines and zoom >= 6:
            db = self._db()
            ids = [x["id"] for x in pts if x.get("area")][:300]
            # about 2 screen pixels at this zoom, in meters
            tol = max(15.0, 156543.0 * math.cos(math.radians(clat)) / (2 ** zoom) * 2)
            cache = getattr(self, "_shape_cache", None)
            if cache is None or cache[0] != (self.path, self.gen):
                cache = self._shape_cache = ((self.path, self.gen), {})
            for i in range(0, len(ids), 500):
                chunk = ids[i:i + 500]
                for pid, osm in db.execute("SELECT id, osm FROM places WHERE id IN (%s)" % ",".join("?" * len(chunk)),
                                           chunk).fetchall():
                    key = (osm, int(tol))
                    g = cache[1].get(key)
                    if g is None:
                        rows = db.execute("SELECT t,minlat,minlon,maxlat,maxlon,geom FROM outlines WHERE osm=? AND t='p'",
                                          (osm,)).fetchall()
                        polys = []
                        for _t, a1, b1, a2, b2, gj in rows:
                            if a2 < s_ or a1 > n or b2 < w or b1 > e:
                                continue
                            dd = json.loads(gj)
                            for o in dd.get("o", []):
                                ring = simplify(decode_line(o), tol)
                                if len(ring) >= 4:
                                    polys.append([[[round(lo, 5), round(la, 5)] for la, lo in ring]])
                        g = {"type": "MultiPolygon", "coordinates": polys} if polys else False
                        if len(cache[1]) > 3000:
                            cache[1].clear()
                        cache[1][key] = g
                    if g:
                        shapes.append({"id": pid, "geometry": g})
        return {"points": pts, "outlines": shapes, "hidden": hidden, "version": self.version()}

    def place(self, pid):
        """One entry with its details (campground amenities, activities)."""
        db = self._db()
        if not db:
            return None
        has_info = self.version() >= 3
        r = db.execute("SELECT id,kind,cat,name,line2,lat,lon,%s FROM places WHERE id=?" %
                       ("info" if has_info else "NULL"), (pid,)).fetchone()
        if not r:
            return None
        if r[2] in CAMP_CATS:
            return self._camp_item(r)
        d = self._row(r[:7])
        d["info"] = json.loads(r[7]) if r[7] else {}
        return d

    def act_points(self, pid, act):
        """Where an activity is: inside a park's outline, or within 1 km of a campground."""
        db = self._db()
        if not db or self.version() < 3:
            return []
        r = db.execute("SELECT osm,cat,lat,lon FROM places WHERE id=?", (pid,)).fetchone()
        if not r:
            return []
        out = []
        if r[1] in CAMP_CATS:
            cy, cx = math.floor(r[2] * 50), math.floor(r[3] * 50)
            cells = [(cy + dy + 5000) * 20000 + (cx + dx + 10000) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
            for a, la, lo in Builder._acts_in_cells(db, cells):
                if a == act and haversine_km(r[2], r[3], la, lo) <= 1.0:
                    out.append([lo, la])
            return out[:300]
        rows = db.execute("SELECT minlat,minlon,maxlat,maxlon,geom FROM outlines WHERE osm=? AND t='p'", (r[0],)).fetchall()
        for mnla, mnlo, mxla, mxlo, g in rows:
            cells = Builder._cells_for_bbox((mnla, mnlo, mxla, mxlo))
            if not cells:
                continue
            d = json.loads(g)
            outer = [decode_line(x) for x in d.get("o", [])]
            inner = [decode_line(x) for x in d.get("i", [])]
            for a, la, lo in Builder._acts_in_cells(db, cells):
                if a == act and any(point_in_ring(la, lo, o) for o in outer) and not any(
                        point_in_ring(la, lo, i) for i in inner):
                    out.append([lo, la])
        return out[:300]

    def version(self):
        db = self._db()
        if not db:
            return 0
        try:
            return int(db.execute("SELECT v FROM meta WHERE k='search_version'").fetchone()[0])
        except Exception:
            return 1

    INSIDE_CATS = ("boundary=national_park", "boundary=protected_area", "leisure=nature_reserve", "landuse=forest",
                   "leisure=park")
    POI_IN_AREA = ("tourism=information", "amenity=ranger_station", "tourism=viewpoint", "highway=trailhead",
                   "tourism=camp_site", "amenity=parking")

    @staticmethod
    def _geom(rows):
        """Outline rows -> GeoJSON geometry, bbox, and rings for inside tests."""
        polys, lines, rings = [], [], []
        bb = [1e9, 1e9, -1e9, -1e9]
        for t, mnla, mnlo, mxla, mxlo, g in rows:
            bb = [min(bb[0], mnlo), min(bb[1], mnla), max(bb[2], mxlo), max(bb[3], mxla)]
            d = json.loads(g)
            if t == "p":
                outer = [decode_line(x) for x in d.get("o", [])]
                inner = [decode_line(x) for x in d.get("i", [])]
                rings.append((outer, inner))
                for o in outer:
                    polys.append([[[lo, la] for la, lo in o]] +
                                 [[[lo, la] for la, lo in r] for r in inner if point_in_ring(r[0][0], r[0][1], o)])
            else:
                for x in d.get("l", []):
                    lines.append([[lo, la] for la, lo in decode_line(x)])
        if polys:
            geom = {"type": "MultiPolygon", "coordinates": polys}
        elif lines:
            geom = {"type": "MultiLineString", "coordinates": lines}
        else:
            geom = None
        return geom, bb, rings

    @staticmethod
    def _in_rings(lat, lon, rings):
        for outer, inner in rings:
            if any(point_in_ring(lat, lon, o) for o in outer) and not any(point_in_ring(lat, lon, r) for r in inner):
                return True
        return False

    def area(self, pid):
        """A big area for the card: outline, bounding box, and a few useful places inside it."""
        db = self._db()
        if not db:
            return None
        r = db.execute("SELECT id,kind,cat,name,line2,lat,lon,rank,osm FROM places WHERE id=?", (pid,)).fetchone()
        if not r:
            return None
        rows = db.execute("SELECT t,minlat,minlon,maxlat,maxlon,geom FROM outlines WHERE osm=?", (r[8],)).fetchall()
        out = self._row(r)
        if self.version() >= 3:
            info = db.execute("SELECT info FROM places WHERE id=?", (pid,)).fetchone()
            if info and info[0]:
                out["acts"] = (json.loads(info[0]).get("acts") or {})
        if not rows:
            return out
        geom, bb, rings = self._geom(rows)
        out.update({"geometry": geom, "bbox": bb})
        inside = []
        if rings:
            cy0, cy1 = math.floor(bb[1] * 50), math.floor(bb[3] * 50)
            cx0, cx1 = math.floor(bb[0] * 50), math.floor(bb[2] * 50)
            if (cy1 - cy0 + 1) * (cx1 - cx0 + 1) <= 40000:
                cells = [(cy + 5000) * 20000 + (cx + 10000) for cy in range(cy0, cy1 + 1) for cx in range(cx0, cx1 + 1)]
                tags = list(self.POI_IN_AREA)
                found = []
                for i in range(0, len(cells), 900):
                    chunk = cells[i:i + 900]
                    found.extend(db.execute(
                        "SELECT id,kind,cat,name,line2,lat,lon FROM places WHERE cat IN (%s) AND cell IN (%s)" % (
                            ",".join("?" * len(tags)), ",".join("?" * len(chunk))), tags + chunk).fetchall())
                found = [f for f in found if self._in_rings(f[5], f[6], rings)]

                def order(f):
                    nm = (f[3] or "").lower()
                    pri = 0 if "visitor" in nm else 1 if f[2] == "amenity=ranger_station" or "entrance" in nm else \
                        2 if f[2] in ("tourism=information", "tourism=viewpoint") else 3 if f[2] != "amenity=parking" else 4
                    return (pri, haversine_km(r[5], r[6], f[5], f[6]))
                found.sort(key=order)
                inside = [self._row(f) for f in found[:5]]
        out["inside"] = inside
        return out

    def inside(self, lat, lon):
        """The smallest park, forest or protected area that this point is in (for map taps)."""
        db = self._db()
        if not db:
            return None
        try:
            rows = db.execute(
                "SELECT o.geom, p.name, p.cat, (o.maxlat-o.minlat)*(o.maxlon-o.minlon) AS a FROM outlines o "
                "JOIN places p ON p.osm=o.osm WHERE o.t='p' AND ? BETWEEN o.minlat AND o.maxlat AND "
                "? BETWEEN o.minlon AND o.maxlon AND p.cat IN (%s) ORDER BY a LIMIT 25" %
                ",".join("?" * len(self.INSIDE_CATS)), (lat, lon) + self.INSIDE_CATS).fetchall()
        except sqlite3.OperationalError:
            return None     # search data from before 1.0.3
        for g, name, cat, _a in rows:
            d = json.loads(g)
            rings = [([decode_line(x) for x in d.get("o", [])], [decode_line(x) for x in d.get("i", [])])]
            if self._in_rings(lat, lon, rings):
                return {"name": name, "cat": cat}
        return None

    def reverse(self, lat, lon):
        db = self._db()
        if not db:
            return None
        cy, cx = math.floor(lat * 50), math.floor(lon * 50)
        cells = [(cy + dy + 5000) * 20000 + (cx + dx + 10000) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
        rows = db.execute("SELECT id,kind,cat,name,line2,lat,lon FROM places WHERE cell IN (%s) AND kind IN (1,2,3,4)"
                          % ",".join("?" * 9), cells).fetchall()
        best = {}
        for r in rows:
            d = haversine_km(lat, lon, r[5], r[6]) * 1000
            k = r[1]
            if k not in best or d < best[k][0]:
                best[k] = (d, r)
        for k, lim in ((KIND_ADDR, 60), (KIND_POI, 40), (KIND_STREET, 250), (KIND_FEATURE, 150)):
            if k in best and best[k][0] <= lim:
                return self._row(best[k][1])
        return None


_COORD_RE = re.compile(r"^\s*([-+]?\d{1,2}(?:\.\d+)?)\s*[, ]\s*([-+]?\d{1,3}(?:\.\d+)?)\s*$")
_DMS_RE = re.compile(r"(\d{1,3})[°\s]+(\d{1,2})['′\s]+(\d{1,2}(?:\.\d+)?)[\"″\s]*([NSEW])", re.I)


def parse_coords(q):
    m = _COORD_RE.match(q)
    if m:
        a, b = float(m.group(1)), float(m.group(2))
        if -90 <= a <= 90 and -180 <= b <= 180:
            return a, b
    parts = _DMS_RE.findall(q)
    if len(parts) == 2:
        vals = []
        for d, mnt, s, h in parts:
            v = int(d) + int(mnt) / 60 + float(s) / 3600
            if h.upper() in "SW":
                v = -v
            vals.append((h.upper(), v))
        lat = next((v for h, v in vals if h in "NS"), None)
        lon = next((v for h, v in vals if h in "EW"), None)
        if lat is not None and lon is not None:
            return lat, lon
    return None


if __name__ == "__main__":
    # Run by the road-data build in its own process:  search.py build OUT_FILE '[["AZ", "/app/.../arizona.osm.pbf"], ...]'
    import json
    import sys
    if len(sys.argv) == 4 and sys.argv[1] == "build":
        def _progress(text, frac):
            print("P %.4f %s" % (frac, text), flush=True)
        n = Builder(sys.argv[2], progress=_progress).run([tuple(x) for x in json.loads(sys.argv[3])])
        print("DONE %d" % n, flush=True)
    else:
        print("Use: search.py build OUT_FILE FILES_JSON")
        sys.exit(2)
