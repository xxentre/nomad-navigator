"""Topo maps (1.0.5): USGS Topo map tiles for chosen areas, and elevation tiles for contours,
shaded relief, 3D terrain and "tap for elevation".

- USGS Topo tiles come from The National Map's tile cache (public domain) and are stored once in
  topo/usgs.sqlite, even when areas overlap.
- Elevation comes from the same free 1-degree files as the Hills add-on (roaddata ELEV, .hgt.gz).
  For each area they are also unpacked to topo/dem/*.hgt so they can be read quickly.
- The list of areas lives in the app settings (so backups keep it); map files are not in backups.
"""
import gzip
import hashlib
import io
import json
import re
import math
import os
import shutil
import sqlite3
import tarfile
import threading
import time
import urllib.error
import urllib.request
import zlib
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor

import roaddata

TOPO = os.path.join(roaddata.DATA_ROOT, "topo")
DEM = os.path.join(TOPO, "dem")
EXPORTS = os.path.join(TOPO, "exports")
IMPORTS = os.path.join(TOPO, "imports")
USGS_DB = os.path.join(TOPO, "usgs.sqlite")
USGS_URL = os.environ.get("NN_USGS_URL",
                          "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}")
ELEV_URL = os.environ.get("NN_ELEV_URL", "https://elevation-tiles-prod.s3.us-east-1.amazonaws.com/skadi/{d}/{name}.gz")
UA = "NomadNavigator/1.0.5 (+offline home server; topo areas)"
MIN_Z = 5
AVG_TILE = 22 * 1024           # bytes, for estimates (desert tiles are usually smaller)
TILES_PER_SEC = 12             # for estimates
DEM_RAW = 3601 * 3601 * 2      # an unpacked 1-arc-second file
WORKERS = 4                    # polite to the USGS server
EXPORT_FORMAT = "nomad-navigator-topo"


# ---------------- tile maths ----------------
def lonlat_to_tile(lon, lat, z):
    lat = max(-85.05, min(85.05, lat))
    n = 2 ** z
    x = int((lon + 180.0) / 360.0 * n)
    y = int((1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * n)
    return max(0, min(n - 1, x)), max(0, min(n - 1, y))


def tile_ranges(bbox, maxz):
    """bbox = [west, south, east, north] -> {z: (x0, x1, y0, y1)}"""
    w, s, e, n = bbox
    out = {}
    for z in range(MIN_Z, maxz + 1):
        x0, y0 = lonlat_to_tile(w, n, z)
        x1, y1 = lonlat_to_tile(e, s, z)
        out[z] = (x0, x1, y0, y1)
    return out


def count_tiles(bbox, maxz):
    return sum((x1 - x0 + 1) * (y1 - y0 + 1) for x0, x1, y0, y1 in tile_ranges(bbox, maxz).values())


def dem_cells(bbox):
    w, s, e, n = bbox
    return [(x, y) for y in range(math.floor(s), math.floor(n - 1e-9) + 1)
            for x in range(math.floor(w), math.floor(e - 1e-9) + 1)]


def cell_name(x, y):
    hemi = "S" if y < 0 else "N"
    return "%s%02d" % (hemi, abs(y)), "%s%02d%s%03d.hgt" % (hemi, abs(y), "W" if x < 0 else "E", abs(x))


def gz_path(x, y):
    d, name = cell_name(x, y)
    return os.path.join(roaddata.ELEV, d, name + ".gz")


def raw_path(x, y):
    return os.path.join(DEM, cell_name(x, y)[1])


# ---------------- elevation reading ----------------
class Elevation:
    """Reads elevation from unpacked topo files (memory-mapped) or, failing that, from the Hills .gz files
    (a few kept unpacked in memory)."""

    def __init__(self):
        self.lock = threading.Lock()
        self.cache = OrderedDict()      # (x, y) -> numpy array or None
        self.max_cached = 6

    def grid(self, x, y):
        import numpy as np
        key = (x, y)
        with self.lock:
            if key in self.cache:
                self.cache.move_to_end(key)
                return self.cache[key]
        arr = None
        rp = raw_path(x, y)
        if os.path.exists(rp):
            sz = os.path.getsize(rp)
            side = int(round(math.sqrt(sz / 2)))
            if side * side * 2 == sz:
                arr = np.memmap(rp, dtype=">i2", mode="r", shape=(side, side))
        if arr is None:
            gp = gz_path(x, y)
            if os.path.exists(gp):
                try:
                    with gzip.open(gp, "rb") as f:
                        b = f.read()
                    side = int(round(math.sqrt(len(b) / 2)))
                    arr = np.frombuffer(b, dtype=">i2").reshape(side, side)
                except Exception:
                    arr = None
        with self.lock:
            self.cache[key] = arr
            while len(self.cache) > self.max_cached:
                self.cache.popitem(last=False)
        return arr

    def forget(self):
        with self.lock:
            self.cache.clear()

    def at(self, lat, lon):
        """Elevation in meters (bilinear), or None."""
        x, y = math.floor(lon), math.floor(lat)
        g = self.grid(x, y)
        if g is None:
            return None
        side = g.shape[0]
        fx = (lon - x) * (side - 1)
        fy = (y + 1 - lat) * (side - 1)
        c0, r0 = int(fx), int(fy)
        c1, r1 = min(c0 + 1, side - 1), min(r0 + 1, side - 1)
        tx, ty = fx - c0, fy - r0
        vals = [int(g[r0, c0]), int(g[r0, c1]), int(g[r1, c0]), int(g[r1, c1])]
        if any(v <= -32000 for v in vals):
            good = [v for v in vals if v > -32000]
            return float(sum(good) / len(good)) if good else None
        top = vals[0] * (1 - tx) + vals[1] * tx
        bot = vals[2] * (1 - tx) + vals[3] * tx
        return top * (1 - ty) + bot * ty

    def available(self, x, y):
        return os.path.exists(raw_path(x, y)) or os.path.exists(gz_path(x, y))

    def dem_tile(self, z, tx, ty):
        """A 256-px Terrarium-encoded PNG for MapLibre (contours, relief, 3D), or None when no
        elevation file covers any of it. Pixels outside the files take the nearest edge value, so
        there are no false cliffs at the edge of an area."""
        import numpy as np
        n = 2 ** z
        px = (np.arange(256) + 0.5) / 256.0
        lons = (tx + px) / n * 360.0 - 180.0
        lats = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (ty + px) / n))))
        cx = np.floor(lons).astype(int)
        cy = np.floor(lats).astype(int)
        have = {}
        for x in set(cx.tolist()):
            for y in set(cy.tolist()):
                g = self.grid(x, y)
                if g is not None:
                    have[(x, y)] = g
        if not have:
            return None
        out = np.full((256, 256), np.nan, dtype=np.float32)
        for (x, y), g in have.items():
            side = g.shape[0]
            cols = np.where(cx == x)[0]
            rows = np.where(cy == y)[0]
            if not len(cols) or not len(rows):
                continue
            fc = np.clip(np.rint((lons[cols] - x) * (side - 1)).astype(int), 0, side - 1)
            fr = np.clip(np.rint((y + 1 - lats[rows]) * (side - 1)).astype(int), 0, side - 1)
            vals = np.asarray(g[np.ix_(fr, fc)], dtype=np.float32)
            vals[vals <= -32000] = np.nan
            out[np.ix_(rows, cols)] = vals
        mask = np.isnan(out)
        if mask.all():
            return None
        if mask.any():
            # fill gaps with the nearest value along each row, then each column
            for arr in (out, out.T):
                for r in range(arr.shape[0]):
                    row = arr[r]
                    m = np.isnan(row)
                    if m.all() or not m.any():
                        continue
                    idx = np.where(~m, np.arange(len(row)), 0)
                    np.maximum.accumulate(idx, out=idx)
                    first = np.argmax(~m)
                    idx[:first] = first
                    row[:] = row[idx]
            out[np.isnan(out)] = float(np.nanmean(out)) if not np.isnan(out).all() else 0.0
        v = out.astype(np.float64) + 32768.0
        r = np.floor(v / 256.0)
        g = np.floor(v - r * 256.0)
        b = np.floor((v - r * 256.0 - g) * 256.0)
        img = np.dstack([r, g, b]).clip(0, 255).astype(np.uint8)
        return png_rgb(img)


def png_rgb(img):
    """Minimal PNG writer for an (h, w, 3) uint8 array."""
    import struct
    h, w, _ = img.shape
    raw = b"".join(b"\x00" + img[r].tobytes() for r in range(h))

    def chunk(t, data):
        c = struct.pack(">I", len(data)) + t + data
        return c + struct.pack(">I", zlib.crc32(t + data) & 0xffffffff)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) +
            chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


# ---------------- areas, downloads ----------------
class Topo:
    def __init__(self, store):
        for d in (TOPO, DEM, EXPORTS, IMPORTS, roaddata.ELEV):
            os.makedirs(d, exist_ok=True)
        self.store = store
        self.elev = Elevation()
        self.lock = threading.RLock()
        self.job = None            # current download / export / import
        self._stop = threading.Event()
        self._local = threading.local()
        self._wake = threading.Event()
        self.hills_in_use = lambda: False      # set by app.py
        db = self._db()
        db.execute("PRAGMA auto_vacuum=INCREMENTAL")
        db.execute("CREATE TABLE IF NOT EXISTS tiles(z INTEGER, x INTEGER, y INTEGER, data BLOB, "
                   "PRIMARY KEY(z, x, y)) WITHOUT ROWID")
        db.commit()
        # an area that was downloading when the app stopped carries on
        for a in self.areas():
            if a.get("status") == "downloading":
                a["status"] = "queued"
        threading.Thread(target=self._worker, daemon=True).start()

    # ---- storage ----
    def _db(self):
        db = getattr(self._local, "db", None)
        if db is None:
            db = sqlite3.connect(USGS_DB, timeout=30, check_same_thread=False)
            db.execute("PRAGMA journal_mode=WAL")
            self._local.db = db
        return db

    def areas(self):
        s = self.store.settings.setdefault("topo", {})
        return s.setdefault("areas", [])

    def area(self, aid):
        return next((a for a in self.areas() if a["id"] == aid), None)

    def save(self):
        with self.store.lock:
            self.store.save()

    # ---- serving ----
    def enabled_usgs(self):
        return [a for a in self.areas() if a.get("enabled", True) and a["layers"].get("usgs")]

    def usgs_tile(self, z, x, y):
        """The tile, if an area that is turned on covers it."""
        ok = False
        for a in self.enabled_usgs():
            r = tile_ranges(a["bbox"], a["maxz"]).get(z)
            if r and r[0] <= x <= r[1] and r[2] <= y <= r[3]:
                ok = True
                break
        if not ok:
            return None
        row = self._db().execute("SELECT data FROM tiles WHERE z=? AND x=? AND y=?", (z, x, y)).fetchone()
        return row[0] if row and row[0] else None

    def elev_cells(self):
        """1.0.8: the 1° cells that have elevation (topo areas' unpacked files and Hills files), cached briefly."""
        now = time.time()
        c = getattr(self, "_cells_cache", None)
        if c and now - c[0] < 20:
            return c[1]
        cells = set()
        pat = re.compile(r"^([NS])(\d\d)([EW])(\d\d\d)\.hgt(\.gz)?$")
        def add(name):
            m = pat.match(name)
            if m:
                y = int(m.group(2)) * (-1 if m.group(1) == "S" else 1)
                x = int(m.group(4)) * (-1 if m.group(3) == "W" else 1)
                cells.add((x, y))
        try:
            for n in os.listdir(DEM):
                add(n)
        except OSError:
            pass
        try:
            for d in os.listdir(roaddata.ELEV):
                p = os.path.join(roaddata.ELEV, d)
                if os.path.isdir(p):
                    for n in os.listdir(p):
                        add(n)
        except OSError:
            pass
        out = sorted([list(c) for c in cells])
        self._cells_cache = (now, out)
        return out

    def public_areas(self):
        return [{"id": a["id"], "name": a["name"], "bbox": a["bbox"], "layers": a["layers"], "maxz": a["maxz"],
                 "status": a.get("status")} for a in self.areas() if a.get("enabled", True)]

    # ---- estimates ----
    def estimate(self, bbox, maxz, layers):
        out = {"tiles": 0, "bytes": 0, "seconds": 0, "dem_cells": 0, "dem_have": 0, "dem_bytes": 0,
               "free_bytes": shutil.disk_usage(roaddata.DATA_ROOT).free}
        if layers.get("usgs"):
            n = count_tiles(bbox, maxz)
            out.update({"tiles": n, "bytes": n * AVG_TILE, "seconds": int(n / TILES_PER_SEC)})
        if layers.get("dem"):
            cells = dem_cells(bbox)
            have = sum(1 for c in cells if os.path.exists(raw_path(*c)))
            out.update({"dem_cells": len(cells), "dem_have": have, "dem_bytes": (len(cells) - have) * DEM_RAW})
            out["seconds"] += (len(cells) - have) * 20
        out["km2"] = int(abs(bbox[2] - bbox[0]) * 111.32 * math.cos(math.radians((bbox[1] + bbox[3]) / 2)) *
                         abs(bbox[3] - bbox[1]) * 110.57)
        return out

    # ---- add / control ----
    def add(self, name, bbox, maxz, layers, who):
        w, s, e, n = [float(v) for v in bbox]
        if not (-180 <= w < e <= 180 and -85 <= s < n <= 85):
            raise ValueError("That box isn't valid. Check north, south, east and west.")
        if (e - w) * (n - s) > 400:
            raise ValueError("That area is too big for topo maps (more than about 20° × 20°). Use a smaller box.")
        maxz = 16 if int(maxz) >= 16 else 15
        layers = {"usgs": bool(layers.get("usgs")), "dem": bool(layers.get("dem"))}
        if not (layers["usgs"] or layers["dem"]):
            raise ValueError("Tick at least one layer.")
        a = {"id": "ta" + hashlib.sha1(("%s%f" % (name, time.time())).encode()).hexdigest()[:10],
             "name": (name or "Topo area").strip()[:60], "bbox": [w, s, e, n], "maxz": maxz, "layers": layers,
             "enabled": True, "status": "queued", "created": int(time.time()), "who": who,
             "tiles_total": count_tiles([w, s, e, n], maxz) if layers["usgs"] else 0, "tiles_done": 0,
             "bytes": 0, "missing": 0, "dem_cells": [list(c) for c in dem_cells([w, s, e, n])] if layers["dem"] else [],
             "dem_added": [], "downloaded": None, "error": ""}
        with self.store.lock:
            self.areas().append(a)
            self.store.save()
        self._wake.set()
        return a

    def set_status(self, aid, status):
        a = self.area(aid)
        if not a:
            raise ValueError("No such area.")
        if status == "paused":
            if a["status"] in ("queued", "downloading"):
                a["status"] = "paused"
                if self.job and self.job.get("area") == aid:
                    self._stop.set()
        elif status == "resume":
            if a["status"] in ("paused", "partial", "error", "missing"):
                a["status"] = "queued"
                a["error"] = ""
                self._wake.set()
        self.save()

    def update(self, aid, maxz=None):
        """Download the USGS tiles again (yearly refresh), optionally at a new detail level."""
        a = self.area(aid)
        if not a:
            raise ValueError("No such area.")
        if maxz:
            a["maxz"] = 16 if int(maxz) >= 16 else 15
        a["refresh"] = True
        a["tiles_done"] = 0
        a["tiles_total"] = count_tiles(a["bbox"], a["maxz"]) if a["layers"].get("usgs") else 0
        a["status"] = "queued"
        self.save()
        self._wake.set()

    def toggle(self, aid, enabled):
        a = self.area(aid)
        if not a:
            raise ValueError("No such area.")
        a["enabled"] = bool(enabled)
        self.save()

    def rename(self, aid, name):
        a = self.area(aid)
        if not a:
            raise ValueError("No such area.")
        a["name"] = (name or a["name"]).strip()[:60]
        self.save()

    def _others(self, aid):
        return [a for a in self.areas() if a["id"] != aid]

    def remove(self, aid):
        """Delete an area and the map files no other area needs."""
        a = self.area(aid)
        if not a:
            raise ValueError("No such area.")
        if self.job and self.job.get("area") == aid:
            self._stop.set()
            for _ in range(50):
                if not self.job or self.job.get("area") != aid:
                    break
                time.sleep(0.2)
        freed = 0
        others = self._others(aid)
        if a["layers"].get("usgs"):
            other_r = [tile_ranges(o["bbox"], o["maxz"]) for o in others if o["layers"].get("usgs")]
            db = self._db()
            for z, (x0, x1, y0, y1) in tile_ranges(a["bbox"], a["maxz"]).items():
                rows = db.execute("SELECT x, y, length(data) FROM tiles WHERE z=? AND x BETWEEN ? AND ? AND "
                                  "y BETWEEN ? AND ?", (z, x0, x1, y0, y1)).fetchall()
                dele = []
                for x, y, ln in rows:
                    if any(r.get(z) and r[z][0] <= x <= r[z][1] and r[z][2] <= y <= r[z][3] for r in other_r):
                        continue
                    dele.append((z, x, y))
                    freed += ln or 0
                db.executemany("DELETE FROM tiles WHERE z=? AND x=? AND y=?", dele)
                db.commit()
            db.execute("PRAGMA incremental_vacuum")
            db.commit()
        need = {tuple(c) for o in others for c in o.get("dem_cells", [])}
        hills = self.hills_in_use()
        for c in a.get("dem_cells", []):
            c = tuple(c)
            if c in need:
                continue
            rp = raw_path(*c)
            if os.path.exists(rp):
                freed += os.path.getsize(rp)
                os.remove(rp)
            if list(c) in a.get("dem_added", []) and not hills:
                gp = gz_path(*c)
                if os.path.exists(gp):
                    freed += os.path.getsize(gp)
                    os.remove(gp)
        self.elev.forget()
        with self.store.lock:
            s = self.store.settings.setdefault("topo", {})
            s["areas"] = [x for x in self.areas() if x["id"] != aid]
            self.store.save()
        return freed

    def sizes(self):
        """Disk used: the USGS tile file and the unpacked elevation files."""
        u = os.path.getsize(USGS_DB) if os.path.exists(USGS_DB) else 0
        for ext in ("-wal",):
            if os.path.exists(USGS_DB + ext):
                u += os.path.getsize(USGS_DB + ext)
        d = roaddata.dir_size(DEM)
        return {"usgs_bytes": u, "dem_bytes": d}

    def area_bytes(self, a):
        n = 0
        if a["layers"].get("usgs"):
            db = self._db()
            for z, (x0, x1, y0, y1) in tile_ranges(a["bbox"], a["maxz"]).items():
                r = db.execute("SELECT COALESCE(SUM(length(data)),0) FROM tiles WHERE z=? AND x BETWEEN ? AND ? "
                               "AND y BETWEEN ? AND ?", (z, x0, x1, y0, y1)).fetchone()
                n += r[0] or 0
        for c in a.get("dem_cells", []):
            rp = raw_path(*c)
            if os.path.exists(rp):
                n += os.path.getsize(rp)
        return n

    def check_files(self):
        """After a backup restore: areas whose map files are gone are marked so they can be downloaded again."""
        changed = False
        for a in self.areas():
            if a.get("status") != "ready":
                continue
            gone = False
            if a["layers"].get("usgs"):
                z = max(MIN_Z, a["maxz"] - 4)
                x0, x1, y0, y1 = tile_ranges(a["bbox"], a["maxz"])[z]
                r = self._db().execute("SELECT COUNT(*) FROM tiles WHERE z=? AND x BETWEEN ? AND ? AND y BETWEEN ? "
                                       "AND ?", (z, x0, x1, y0, y1)).fetchone()[0]
                gone = r == 0
            if a["layers"].get("dem") and any(not os.path.exists(raw_path(*c)) for c in a.get("dem_cells", [])):
                gone = True
            if gone:
                a["status"] = "missing"
                a["tiles_done"] = 0
                changed = True
        if changed:
            self.save()

    # ---- the download worker ----
    def _worker(self):
        time.sleep(3)
        while True:
            self._wake.wait(10)
            self._wake.clear()
            nxt = next((a for a in self.areas() if a.get("status") == "queued"), None)
            if nxt and not self.job:
                self._run_area(nxt)

    def _run_area(self, a):
        self._stop.clear()
        a["status"] = "downloading"
        self.save()
        self.job = {"kind": "download", "area": a["id"], "step": "Starting…", "pct": 0.0, "started": time.time(),
                    "done": a.get("tiles_done", 0), "total": a.get("tiles_total", 0), "rate": 0.0}
        last_save = time.time()
        try:
            if a["layers"].get("dem"):
                self._dem(a)
            if a["layers"].get("usgs") and not self._stop.is_set():
                self._usgs(a)
            if self._stop.is_set():
                if a.get("status") == "downloading":
                    a["status"] = "paused"
            else:
                a["status"] = "partial" if a.get("missing", 0) > a.get("tiles_total", 1) * 0.02 else "ready"
                a["downloaded"] = int(time.time())
                a.pop("refresh", None)
        except Exception as e:
            a["status"] = "error"
            a["error"] = str(e)[:300]
        finally:
            a["bytes"] = self.area_bytes(a)
            self.job = None
            self.save()
            self._wake.set()
        del last_save

    def _dem(self, a):
        import numpy as np  # noqa: F401  (checks numpy is there before downloading)
        cells = [tuple(c) for c in a.get("dem_cells", [])]
        for i, (x, y) in enumerate(cells):
            if self._stop.is_set():
                return
            self.job.update(step="Elevation: file %d of %d" % (i + 1, len(cells)), pct=0.02 + 0.08 * i / max(1, len(cells)))
            rp = raw_path(x, y)
            if os.path.exists(rp):
                continue
            gp = gz_path(x, y)
            if not os.path.exists(gp):
                d, name = cell_name(x, y)
                os.makedirs(os.path.dirname(gp), exist_ok=True)
                url = ELEV_URL.format(d=d, name=name)
                ok = False
                for attempt in range(3):
                    try:
                        req = urllib.request.Request(url, headers={"User-Agent": UA})
                        with urllib.request.urlopen(req, timeout=60) as r, open(gp + ".part", "wb") as f:
                            shutil.copyfileobj(r, f, 1 << 20)
                        os.replace(gp + ".part", gp)
                        ok = True
                        if [x, y] not in a["dem_added"]:
                            a["dem_added"].append([x, y])
                        break
                    except urllib.error.HTTPError as e:
                        if e.code in (403, 404):     # ocean or outside the data
                            break
                        if attempt == 2:
                            raise RuntimeError("couldn't download elevation (%s)" % e)
                    except Exception as e:
                        if attempt == 2:
                            raise RuntimeError("couldn't download elevation (%s). Downloading needs internet" % e)
                        time.sleep(3)
                if not ok:
                    continue
            with gzip.open(gp, "rb") as f, open(rp + ".part", "wb") as o:
                shutil.copyfileobj(f, o, 1 << 20)
            os.replace(rp + ".part", rp)
        self.elev.forget()

    def _usgs(self, a):
        db = self._db()
        refresh = bool(a.get("refresh"))
        todo = []
        for z, (x0, x1, y0, y1) in tile_ranges(a["bbox"], a["maxz"]).items():
            have = set() if refresh else {(x, y) for x, y in db.execute(
                "SELECT x, y FROM tiles WHERE z=? AND x BETWEEN ? AND ? AND y BETWEEN ? AND ?", (z, x0, x1, y0, y1))}
            for x in range(x0, x1 + 1):
                for y in range(y0, y1 + 1):
                    if (x, y) not in have:
                        todo.append((z, x, y))
        total = a["tiles_total"] = count_tiles(a["bbox"], a["maxz"])
        done = total - len(todo)
        a["tiles_done"] = done
        a["missing"] = 0
        t0 = time.time()
        got = 0
        backoff = {"until": 0.0}

        def fetch(t):
            z, x, y = t
            if self._stop.is_set():
                return t, None, "stop"
            url = USGS_URL.format(z=z, x=x, y=y)
            for attempt in range(4):
                if self._stop.is_set():
                    return t, None, "stop"
                wait = backoff["until"] - time.time()
                if wait > 0:
                    time.sleep(min(wait, 30))
                try:
                    req = urllib.request.Request(url, headers={"User-Agent": UA})
                    with urllib.request.urlopen(req, timeout=40) as r:
                        return t, r.read(), "ok"
                except urllib.error.HTTPError as e:
                    if e.code == 404:
                        return t, b"", "none"
                    if e.code in (429, 503):
                        backoff["until"] = time.time() + 20 * (attempt + 1)   # the server asked us to slow down
                    elif attempt == 3:
                        return t, None, "fail"
                except Exception:
                    if attempt == 3:
                        return t, None, "neterr"
                    time.sleep(2 * (attempt + 1))
            return t, None, "fail"

        neterr = 0
        batch = []

        def results():
            # in pieces, so a big area doesn't queue hundreds of thousands of requests at once
            with ThreadPoolExecutor(WORKERS) as ex:
                for i in range(0, len(todo), 2000):
                    if self._stop.is_set():
                        return
                    for r in ex.map(fetch, todo[i:i + 2000]):
                        yield r
        if True:
            for t, data, how in results():
                if how == "stop":
                    continue
                if how in ("ok", "none"):
                    batch.append((t[0], t[1], t[2], data))
                    done += 1
                    got += 1
                    if how == "none":
                        a["missing"] = a.get("missing", 0) + 1
                    neterr = 0
                else:
                    a["missing"] = a.get("missing", 0) + 1
                    if how == "neterr":
                        neterr += 1
                        if neterr >= 40:
                            self._stop.set()
                            a["status"] = "paused"
                            a["error"] = "The internet connection seems to be down. Press Resume when it's back."
                if len(batch) >= 200:
                    db.executemany("INSERT OR REPLACE INTO tiles VALUES(?,?,?,?)", batch)
                    db.commit()
                    batch = []
                    a["tiles_done"] = done
                    el = time.time() - t0
                    rate = got / el if el > 0 else 0
                    self.job.update(done=done, total=total, rate=round(rate, 1), pct=0.1 + 0.9 * done / max(1, total),
                                    step="USGS Topo: %s of %s tiles" % (f"{done:,}", f"{total:,}"),
                                    eta=int((total - done) / rate) if rate > 0 else None)
        if batch:
            db.executemany("INSERT OR REPLACE INTO tiles VALUES(?,?,?,?)", batch)
            db.commit()
        a["tiles_done"] = done

    def status(self):
        out = []
        for a in self.areas():
            d = dict(a)
            out.append(d)
        return {"areas": out, "job": dict(self.job) if self.job else None, "sizes": self.sizes(),
                "free_bytes": shutil.disk_usage(roaddata.DATA_ROOT).free,
                "exports": roaddata.list_tar_files(EXPORTS), "imports": roaddata.list_tar_files(IMPORTS)}

    # ---- export / import ----
    def export(self, aid):
        a = self.area(aid)
        if not a:
            raise ValueError("No such area.")
        if self.job:
            raise ValueError("Something is already running in Topo maps. Wait for it to finish.")
        safe = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in a["name"]).strip("-")[:40] or "area"
        name = "nomad-navigator-topo-%s-%s.tar" % (safe, time.strftime("%Y-%m-%d"))
        self.job = {"kind": "export", "area": aid, "step": "Exporting…", "pct": 0.0, "started": time.time()}
        threading.Thread(target=self._export, args=(a, name), daemon=True).start()
        return name

    def _export(self, a, name):
        out = os.path.join(EXPORTS, name)
        part = out + ".part"
        tmp = os.path.join(TOPO, "export-tiles.sqlite")
        try:
            if os.path.exists(tmp):
                os.remove(tmp)
            if a["layers"].get("usgs"):
                db = self._db()
                t = sqlite3.connect(tmp)
                t.execute("CREATE TABLE tiles(z INTEGER, x INTEGER, y INTEGER, data BLOB, PRIMARY KEY(z,x,y)) WITHOUT ROWID")
                rs = tile_ranges(a["bbox"], a["maxz"])
                for i, (z, (x0, x1, y0, y1)) in enumerate(rs.items()):
                    rows = db.execute("SELECT z,x,y,data FROM tiles WHERE z=? AND x BETWEEN ? AND ? AND y BETWEEN ? AND ?",
                                      (z, x0, x1, y0, y1)).fetchall()
                    t.executemany("INSERT INTO tiles VALUES(?,?,?,?)", rows)
                    t.commit()
                    self.job.update(step="Exporting: USGS tiles, zoom %d" % z, pct=0.8 * (i + 1) / len(rs))
                t.close()
            meta = {k: a[k] for k in ("name", "bbox", "maxz", "layers", "dem_cells", "downloaded")}
            manifest = {"format": EXPORT_FORMAT, "format_version": 1, "created": int(time.time()), "area": meta}
            with tarfile.open(part, "w", format=tarfile.PAX_FORMAT) as tf:
                data = json.dumps(manifest, indent=1).encode()
                ti = tarfile.TarInfo("manifest.json")
                ti.size = len(data)
                ti.mtime = int(time.time())
                tf.addfile(ti, io.BytesIO(data))
                if os.path.exists(tmp):
                    tf.add(tmp, "usgs-tiles.sqlite")
                for c in a.get("dem_cells", []):
                    gp = gz_path(*c)
                    if os.path.exists(gp):
                        tf.add(gp, "elevation/" + os.path.basename(gp))
                    elif os.path.exists(raw_path(*c)):
                        buf = io.BytesIO()
                        with open(raw_path(*c), "rb") as f, gzip.GzipFile(fileobj=buf, mode="wb") as g:
                            shutil.copyfileobj(f, g, 1 << 20)
                        ti = tarfile.TarInfo("elevation/" + cell_name(*c)[1] + ".gz")
                        ti.size = buf.tell()
                        buf.seek(0)
                        tf.addfile(ti, buf)
            os.replace(part, out)
            self.last = {"ok": True, "message": "Exported %s (%s)." % (name, roaddata.fmt_size(os.path.getsize(out)))}
        except Exception as e:
            self.last = {"ok": False, "message": "Export stopped: %s." % e}
            if os.path.exists(part):
                os.remove(part)
        finally:
            if os.path.exists(tmp):
                os.remove(tmp)
            self.job = None

    def import_file(self, fname, delete_after=True):
        if not roaddata.SAFE_NAME.match(fname or ""):
            raise ValueError("That file name isn't allowed.")
        path = os.path.join(IMPORTS, fname)
        if not os.path.isfile(path):
            raise ValueError("The file isn't in the imports folder.")
        if self.job:
            raise ValueError("Something is already running in Topo maps. Wait for it to finish.")
        size = os.path.getsize(path)
        if size * 1.5 + 512 * 1024 ** 2 > shutil.disk_usage(roaddata.DATA_ROOT).free:
            raise ValueError("Not enough free space to import this file.")
        self.job = {"kind": "import", "step": "Importing…", "pct": 0.0, "started": time.time(), "file": fname}
        threading.Thread(target=self._import, args=(path, delete_after), daemon=True).start()

    def _import(self, path, delete_after):
        tmp = os.path.join(TOPO, "import-tiles.sqlite")
        try:
            manifest = None
            with tarfile.open(path, "r") as tf:
                for m in tf.getmembers():
                    nm = m.name
                    if nm.startswith("/") or ".." in nm.split("/") or not (m.isfile() or m.isdir()):
                        raise ValueError("the file has an unexpected entry (%s)" % nm[:80])
                    if nm == "manifest.json":
                        manifest = json.loads(tf.extractfile(m).read())
                if not manifest or manifest.get("format") != EXPORT_FORMAT:
                    raise ValueError("this isn't a Nomad Navigator topo area file")
                meta = manifest["area"]
                for m in tf.getmembers():
                    if m.name == "usgs-tiles.sqlite":
                        self.job.update(step="Importing: USGS tiles", pct=0.2)
                        with tf.extractfile(m) as src, open(tmp, "wb") as dst:
                            shutil.copyfileobj(src, dst, 1 << 20)
                    elif m.name.startswith("elevation/") and m.name.endswith(".hgt.gz") and m.isfile():
                        base = os.path.basename(m.name)
                        lat = (1 if base[0] == "N" else -1) * int(base[1:3])
                        lon = (1 if base[3] == "E" else -1) * int(base[4:7])
                        gp = gz_path(lon, lat)
                        os.makedirs(os.path.dirname(gp), exist_ok=True)
                        if not os.path.exists(gp):
                            with tf.extractfile(m) as src, open(gp + ".part", "wb") as dst:
                                shutil.copyfileobj(src, dst, 1 << 20)
                            os.replace(gp + ".part", gp)
            if os.path.exists(tmp):
                db = self._db()
                db.execute("ATTACH DATABASE ? AS imp", (tmp,))
                db.execute("INSERT OR REPLACE INTO tiles SELECT z,x,y,data FROM imp.tiles")
                db.commit()
                db.execute("DETACH DATABASE imp")
            self.job.update(step="Importing: elevation", pct=0.8)
            for c in meta.get("dem_cells", []):
                gp, rp = gz_path(*c), raw_path(*c)
                if os.path.exists(gp) and not os.path.exists(rp):
                    with gzip.open(gp, "rb") as f, open(rp + ".part", "wb") as o:
                        shutil.copyfileobj(f, o, 1 << 20)
                    os.replace(rp + ".part", rp)
            self.elev.forget()
            a = {"id": "ta" + hashlib.sha1(("%s%f" % (meta["name"], time.time())).encode()).hexdigest()[:10],
                 "name": meta["name"], "bbox": meta["bbox"], "maxz": meta["maxz"], "layers": meta["layers"],
                 "enabled": True, "status": "ready", "created": int(time.time()), "who": "import",
                 "tiles_total": count_tiles(meta["bbox"], meta["maxz"]) if meta["layers"].get("usgs") else 0,
                 "missing": 0, "dem_cells": meta.get("dem_cells", []), "dem_added": [],
                 "downloaded": meta.get("downloaded"), "error": "", "imported": int(time.time())}
            a["tiles_done"] = a["tiles_total"]
            a["bytes"] = self.area_bytes(a)
            with self.store.lock:
                self.areas().append(a)
                self.store.save()
            if delete_after:
                os.remove(path)
            self.last = {"ok": True, "message": "Imported the area “%s”." % a["name"]}
        except Exception as e:
            self.last = {"ok": False, "message": "Import stopped: %s." % e}
        finally:
            if os.path.exists(tmp):
                os.remove(tmp)
            self.job = None
