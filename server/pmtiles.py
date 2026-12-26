"""Read-only PMTiles v3 reader and a router that serves one tile set made of
NOMAD's many regional .pmtiles files (states + world)."""
import gzip
import math
import os
import struct
import threading
from collections import OrderedDict

import states


def _varint(buf, pos):
    shift = 0
    result = 0
    while True:
        b = buf[pos]
        pos += 1
        result |= (b & 0x7F) << shift
        if not b & 0x80:
            return result, pos
        shift += 7


def zxy_to_tileid(z, x, y):
    acc = ((1 << (z * 2)) - 1) // 3
    n = 1 << z
    tx, ty = x, y
    d = 0
    s = n >> 1
    while s > 0:
        rx = 1 if (tx & s) else 0
        ry = 1 if (ty & s) else 0
        d += s * s * ((3 * rx) ^ ry)
        # rotate
        if ry == 0:
            if rx == 1:
                tx = s - 1 - tx
                ty = s - 1 - ty
            tx, ty = ty, tx
        s >>= 1
    return acc + d


def _decompress(data, comp):
    if comp == 2:
        return gzip.decompress(data)
    if comp in (0, 1):
        return data
    raise ValueError("unsupported pmtiles compression %d" % comp)


class PMTiles:
    def __init__(self, path):
        self.path = path
        self.name = os.path.basename(path)
        self.fd = os.open(path, os.O_RDONLY)
        h = os.pread(self.fd, 127, 0)
        if h[:7] != b"PMTiles" or h[7] != 3:
            raise ValueError("not a PMTiles v3 file")
        (self.root_off, self.root_len, self.meta_off, self.meta_len, self.leaf_off, self.leaf_len,
         self.data_off, self.data_len, self.addressed, self.entries, self.contents) = struct.unpack_from(
            "<11Q", h, 8)
        (self.clustered, self.int_comp, self.tile_comp, self.tile_type, self.min_zoom,
         self.max_zoom) = struct.unpack_from("<6B", h, 96)
        mnlon, mnlat, mxlon, mxlat = struct.unpack_from("<4i", h, 102)
        self.bbox = (mnlon / 1e7, mnlat / 1e7, mxlon / 1e7, mxlat / 1e7)
        self.size = os.fstat(self.fd).st_size
        self._cache = OrderedDict()
        self._lock = threading.Lock()
        self.root = self._dir(self.root_off, self.root_len)

    def close(self):
        try:
            os.close(self.fd)
        except OSError:
            pass

    def metadata(self):
        import json
        if not self.meta_len:
            return {}
        try:
            return json.loads(_decompress(os.pread(self.fd, self.meta_len, self.meta_off), self.int_comp))
        except Exception:
            return {}

    def _dir(self, off, length):
        key = (off, length)
        with self._lock:
            if key in self._cache:
                self._cache.move_to_end(key)
                return self._cache[key]
        buf = _decompress(os.pread(self.fd, length, off), self.int_comp)
        n, pos = _varint(buf, 0)
        ids = []
        last = 0
        for _ in range(n):
            v, pos = _varint(buf, pos)
            last += v
            ids.append(last)
        runs = []
        for _ in range(n):
            v, pos = _varint(buf, pos)
            runs.append(v)
        lens = []
        for _ in range(n):
            v, pos = _varint(buf, pos)
            lens.append(v)
        offs = []
        for i in range(n):
            v, pos = _varint(buf, pos)
            if v == 0 and i > 0:
                offs.append(offs[i - 1] + lens[i - 1])
            else:
                offs.append(v - 1)
        d = (ids, runs, lens, offs)
        with self._lock:
            self._cache[key] = d
            if len(self._cache) > 64:
                self._cache.popitem(last=False)
        return d

    @staticmethod
    def _find(d, tid):
        ids, runs, lens, offs = d
        lo, hi = 0, len(ids) - 1
        while lo <= hi:
            mid = (lo + hi) >> 1
            if ids[mid] < tid:
                lo = mid + 1
            elif ids[mid] > tid:
                hi = mid - 1
            else:
                return mid
        if hi >= 0:
            if runs[hi] == 0:
                return hi
            if tid - ids[hi] < runs[hi]:
                return hi
        return None

    def get(self, z, x, y):
        if z < self.min_zoom or z > self.max_zoom:
            return None
        tid = zxy_to_tileid(z, x, y)
        d = self.root
        for _depth in range(4):
            i = self._find(d, tid)
            if i is None:
                return None
            ids, runs, lens, offs = d
            if runs[i] > 0:
                return os.pread(self.fd, lens[i], self.data_off + offs[i])
            d = self._dir(self.leaf_off + offs[i], lens[i])
        return None


def tile_bbox(z, x, y):
    n = 1 << z
    lon0 = x / n * 360 - 180
    lon1 = (x + 1) / n * 360 - 180
    lat1 = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))
    lat0 = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 1) / n))))
    return lon0, lat0, lon1, lat1


class TileRouter:
    """Serves tiles from every .pmtiles in a folder (re-scanned when it changes)."""

    def __init__(self, folder):
        self.folder = folder
        self.files = []
        self.world = None
        self.alias = {}         # 1.2.0: file name -> state/country code, chosen in "This map is for…"
        self._sig = None
        self._lock = threading.Lock()
        self.refresh()

    def _signature(self):
        try:
            names = sorted(n for n in os.listdir(self.folder) if n.endswith(".pmtiles"))
            return tuple((n, os.stat(os.path.join(self.folder, n)).st_mtime) for n in names)
        except OSError:
            return ()

    def refresh(self, force=False):
        sig = self._signature()
        if sig == self._sig and not force:
            return
        with self._lock:
            for f in self.files + ([self.world] if self.world else []):
                f.close()
            files, world = [], None
            for name, _m in sig:
                try:
                    p = PMTiles(os.path.join(self.folder, name))
                except Exception:
                    continue
                if name.lower().startswith("world"):
                    world = p
                else:
                    files.append(p)
            # smaller areas first, so a tile is found in the closest regional file
            files.sort(key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))
            self.files, self.world, self._sig = files, world, sig

    def max_zoom(self):
        zs = [f.max_zoom for f in self.files] + ([self.world.max_zoom] if self.world else [])
        return max(zs) if zs else 15

    def get(self, z, x, y):
        bx0, by0, bx1, by1 = tile_bbox(z, x, y)
        files = self.files
        for f in files:
            fx0, fy0, fx1, fy1 = f.bbox
            if bx1 < fx0 or bx0 > fx1 or by1 < fy0 or by0 > fy1:
                continue
            data = f.get(z, x, y)
            if data is not None:
                return data, f.tile_comp
        if self.world:
            data = self.world.get(z, x, y)
            if data is not None:
                return data, self.world.tile_comp
        return None, 0

    def info(self):
        out = []
        for f in ([self.world] if self.world else []) + self.files:
            out.append({
                "file": f.name, "size": f.size, "min_zoom": f.min_zoom, "max_zoom": f.max_zoom,
                "bbox": f.bbox, "state": self.code_of(f.name),
            })
        return out

    def code_of(self, name):
        c = self.alias.get(name) or states.code_for_pmtiles(name)
        return c if c in states.STATES else None

    def state_codes(self):
        return sorted({c for c in (self.code_of(f.name) for f in self.files) if c})

    def unmatched(self):
        """Map files that don't belong to a known state or country (not world.pmtiles)."""
        return [{"file": f.name, "bbox": f.bbox, "size": f.size} for f in self.files if not self.code_of(f.name)]

    def bbox_of(self, codes=None):
        """The area covered by the map files (of these codes, or all of them), [w, s, e, n]."""
        bbs = [f.bbox for f in self.files if f.bbox and (codes is None or self.code_of(f.name) in codes)]
        if not bbs:
            return None
        return [min(b[0] for b in bbs), min(b[1] for b in bbs), max(b[2] for b in bbs), max(b[3] for b in bbs)]
