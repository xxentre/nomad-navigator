"""Nomad Navigator server — offline search, routing and navigation for Project NOMAD.

One port (8590) answers both http:// and https:// ."""
import gzip
import json
import mimetypes
import os
import platform
import re
import shutil
import socket
import ssl
import sys
import threading
import time
import traceback
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import certs as certsmod  # noqa: E402
import formats  # noqa: E402
import radio as radiomod  # noqa: E402
import roaddata  # noqa: E402
import search as searchmod  # noqa: E402
import states  # noqa: E402
import store as storemod  # noqa: E402
import topo as topomod  # noqa: E402
from pmtiles import TileRouter  # noqa: E402

APP_VERSION = "1.3.0"
SAFETY_VERSION = 1   # 1.3.0: raise this when the safety notice text changes; everyone sees it again
APP_NAME = "Nomad Navigator"
PORT = int(os.environ.get("NN_PORT", "8590"))
DATA_ROOT = os.environ.get("NN_DATA", "/app")
HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.normpath(os.path.join(HERE, "..", "public"))
MAPS_DIR = os.environ.get("NN_MAPS", os.path.join(DATA_ROOT, "maps-ro", "pmtiles"))
CHANGELOG = os.path.normpath(os.path.join(HERE, "..", "CHANGELOG.md"))

def cli():
    """docker exec … python3 /srv/nomad-navigator/server/app.py list-people | reset-pin "Name" 2468"""
    import urllib.request
    base = "http://127.0.0.1:%d/api/local/" % PORT
    try:
        if sys.argv[1] == "list-people":
            with urllib.request.urlopen(base + "people", timeout=10) as r:
                for p in json.loads(r.read())["people"]:
                    print("%s%s%s" % (p["name"], "  (Admin)" if p["admin"] else "", "  (no PIN)" if p["no_pin"] else ""))
        elif sys.argv[1] == "reset-pin" and len(sys.argv) == 4:
            req = urllib.request.Request(base + "reset-pin", data=json.dumps({"name": sys.argv[2], "pin": sys.argv[3]}).encode(),
                                         headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=10) as r:
                print(json.loads(r.read()).get("message"))
        else:
            print('Use: list-people   or   reset-pin "Name" 2468')
    except urllib.error.HTTPError as e:
        print("Error:", json.loads(e.read()).get("error"))
    except Exception as e:
        print("Nomad Navigator isn't running here (%s)." % e)


if __name__ == "__main__" and len(sys.argv) > 1:
    import urllib.error  # noqa: F401
    cli()
    sys.exit(0)

STORE = storemod.Store()
SEARCH = searchmod.Search()
ROAD = roaddata.RoadData(SEARCH)
roaddata.APP_VERSION = APP_VERSION


def _after_import(meta):
    """After importing road data, remember its states so Update road data rebuilds the same ones."""
    with STORE.lock:
        r = dict(STORE.settings.get("road") or {})
        r["states"] = list(meta.get("states") or [])
        r["hills"] = bool(meta.get("hills"))
        STORE.settings["road"] = r
        STORE.save()


ROAD.on_import = _after_import
TOPO = topomod.Topo(STORE)
import fixes as fixesmod  # noqa: E402
FIXES = fixesmod.Fixes(STORE, SEARCH)
TOPO.hills_in_use = lambda: bool((ROAD.current or {}).get("hills")) or bool((STORE.settings.get("road") or {}).get("hills"))
TOPO.check_files()
DEM_CACHE = {}          # rendered elevation tiles (z, x, y) -> png bytes (a few hundred kept)
TILES = TileRouter(MAPS_DIR)
TILES.alias = STORE.settings["road"].setdefault("map_alias", {})
RADIO = radiomod.Radio(STORE)
CERTS = certsmod.Certs(os.path.join(DATA_ROOT, "https"))
SSL_CTX = None


def load_ssl():
    global SSL_CTX
    try:
        CERTS.ensure(STORE.settings.get("https_names") or [])
        SSL_CTX = CERTS.context()
    except Exception as e:
        print("HTTPS not available:", e, flush=True)
        SSL_CTX = None


def versions():
    out = {"server": APP_VERSION, "python": sys.version.split()[0]}
    try:
        from importlib.metadata import version
        out["routing_engine"] = "Valhalla " + version("pyvalhalla")
        out["osmium"] = version("osmium")
    except Exception:
        pass
    return out


class ApiError(Exception):
    def __init__(self, code, msg):
        super().__init__(msg)
        self.code = code
        self.msg = msg


def need(cond, msg="Not allowed.", code=403):
    if not cond:
        raise ApiError(code, msg)


def clean_text(v, n=200):
    return str(v or "").strip()[:n]


def person_public(p):
    if not p:
        return None
    return {"id": p["id"], "name": p["name"], "color": p["color"], "admin": p["admin"], "prefs": p["prefs"],
            "no_pin": p.get("no_pin", False), "has_pin": bool(p.get("pin_hash")),
            "must_change": p.get("must_change", False),
            "safety_ok": (p.get("safety_ack") or {}).get("v", 0) >= SAFETY_VERSION}


class Handler(BaseHTTPRequestHandler):
    server_version = "NomadNavigator/" + APP_VERSION
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass

    # ---------- helpers ----------
    @property
    def https(self):
        return isinstance(self.connection, ssl.SSLSocket)

    def cookie(self, name):
        raw = self.headers.get("Cookie") or ""
        for part in raw.split(";"):
            if "=" in part:
                k, v = part.strip().split("=", 1)
                if k == name:
                    return v
        return None

    def me(self):
        return STORE.session_person(self.cookie("nn_s"))

    def body(self, limit=2 * 1024 * 1024):
        n = int(self.headers.get("Content-Length") or 0)
        need(n <= limit, "That file is too big.", 413)
        data = b""
        while len(data) < n:
            chunk = self.rfile.read(min(1 << 20, n - len(data)))
            if not chunk:
                break
            data += chunk
        return data

    def jbody(self):
        b = self.body()
        if not b:
            return {}
        try:
            return json.loads(b)
        except Exception:
            raise ApiError(400, "Bad request.")

    def send(self, code, data, ctype="application/json", headers=None, gz=False):
        if isinstance(data, (dict, list)):
            data = json.dumps(data).encode()
        elif isinstance(data, str):
            data = data.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if gz:
            self.send_header("Content-Encoding", "gzip")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        if "Cache-Control" not in (headers or {}):
            self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def send_file(self, path, filename):
        size = os.path.getsize(path)
        start, end = 0, size - 1
        rng = self.headers.get("Range") or ""
        m = re.match(r"bytes=(\d*)-(\d*)$", rng.strip())
        code = 200
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                start = int(m.group(1))
                end = int(m.group(2)) if m.group(2) else size - 1
            else:
                start = max(0, size - int(m.group(2)))
            end = min(end, size - 1)
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", "bytes */%d" % size)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            code = 206
        self.send_response(code)
        self.send_header("Content-Type", "application/x-tar")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Disposition", 'attachment; filename="%s"' % filename.replace('"', ""))
        self.send_header("Cache-Control", "no-store")
        if code == 206:
            self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
        self.end_headers()
        if self.command == "HEAD":
            return
        with open(path, "rb") as f:
            f.seek(start)
            left = end - start + 1
            while left > 0:
                b = f.read(min(1024 * 1024, left))
                if not b:
                    break
                self.wfile.write(b)
                left -= len(b)

    def ok(self, data=None):
        self.send(200, data if data is not None else {"ok": True})

    def set_cookie_headers(self, tok):
        return {"Set-Cookie": "nn_s=%s; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax" % tok}

    # ---------- routing ----------
    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def _dispatch(self, method):
        u = urllib.parse.urlsplit(self.path)
        path = u.path
        q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        try:
            if path.startswith("/api/"):
                fn = API.get((method, path))
                if not fn:
                    raise ApiError(404, "Not found.")
                return fn(self, q)
            if method != "GET":
                raise ApiError(405, "Not allowed.")
            if path.startswith("/tiles/"):
                return self.tile(path)
            if path.startswith("/topo/"):
                return self.topo_tile(path)
            if path.startswith("/tones/"):
                return self.tone(path)
            if path in ("/ca.crt", "/nomad1-ca.crt", "/ca.pem"):
                return self.send(200, CERTS.ca_pem(), "application/x-x509-ca-cert",
                                 {"Content-Disposition": 'attachment; filename="nomad1-ca.crt"'})
            if path in ("/ca.cer", "/ca.der"):
                return self.send(200, CERTS.ca_der(), "application/x-x509-ca-cert",
                                 {"Content-Disposition": 'attachment; filename="nomad1-ca.cer"'})
            return self.static(urllib.parse.unquote(path))
        except ApiError as e:
            self.send(e.code, {"error": e.msg})
        except (BrokenPipeError, ConnectionResetError, ssl.SSLError):
            pass
        except Exception as e:
            traceback.print_exc()
            try:
                self.send(500, {"error": "Something went wrong: %s" % e})
            except Exception:
                pass

    def static(self, path):
        if path == "/":
            path = "/index.html"
        full = os.path.normpath(os.path.join(PUBLIC, path.lstrip("/")))
        if not full.startswith(PUBLIC) or not os.path.isfile(full):
            raise ApiError(404, "Not found.")
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if full.endswith(".pbf"):
            ctype = "application/x-protobuf"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        with open(full, "rb") as f:
            data = f.read()
        cache = "public, max-age=604800" if ("/vendor/" in path or "/assets/" in path) else "no-cache"
        gz = False
        if len(data) > 2048 and "gzip" in (self.headers.get("Accept-Encoding") or "") and not full.endswith(
                (".png", ".pbf")):
            data = gzip.compress(data, 6)
            gz = True
        self.send(200, data, ctype, {"Cache-Control": cache}, gz=gz)

    def tile(self, path):
        m = re.match(r"^/tiles/(\d+)/(\d+)/(\d+)\.mvt$", path)
        need(m, "Not found.", 404)
        z, x, y = (int(v) for v in m.groups())
        data, comp = TILES.get(z, x, y)
        if data is None:
            self.send(204, b"", "application/x-protobuf", {"Cache-Control": "public, max-age=3600"})
            return
        self.send(200, data, "application/x-protobuf", {"Cache-Control": "public, max-age=86400"}, gz=(comp == 2))

    def topo_tile(self, path):
        m = re.match(r"^/topo/(usgs|dem)/(\d+)/(\d+)/(\d+)(\.png|\.jpg)?$", path)
        need(m, "Not found.", 404)
        kind, z, x, y = m.group(1), int(m.group(2)), int(m.group(3)), int(m.group(4))
        if kind == "usgs":
            data = TOPO.usgs_tile(z, x, y)
            if not data:
                return self.send(204, b"", "image/png", {"Cache-Control": "public, max-age=600"})
            ctype = "image/jpeg" if data[:2] == b"\xff\xd8" else "image/png"
            return self.send(200, data, ctype, {"Cache-Control": "public, max-age=86400"})
        need(z <= 14, "Not found.", 404)
        key = (z, x, y)
        data = DEM_CACHE.get(key)
        if data is None:
            data = TOPO.elev.dem_tile(z, x, y) or b""
            if len(DEM_CACHE) > 600:
                DEM_CACHE.clear()
            DEM_CACHE[key] = data
        if not data:
            raise ApiError(404, "No elevation here.")
        self.send(200, data, "image/png", {"Cache-Control": "public, max-age=3600"})

    def tone(self, path):
        tid = path.rsplit("/", 1)[-1]
        t = STORE.d["tones"].get(tid)
        need(t, "Not found.", 404)
        p = os.path.join(storemod.TONE_DIR, t["file"])
        need(os.path.exists(p), "Not found.", 404)
        with open(p, "rb") as f:
            self.send(200, f.read(), t.get("mime") or "audio/mpeg", {"Cache-Control": "private, max-age=86400"})


API = {}


def api(method, path):
    def deco(fn):
        API[(method, path)] = fn
        return fn
    return deco


def require_me(h):
    p = h.me()
    need(p, "Please sign in first.", 401)
    return p


def require_admin(h):
    p = require_me(h)
    need(p["admin"], "Only an Admin can do that.")
    return p


def allow_guest(h):
    p = h.me()
    if not p:
        need(STORE.settings.get("guest_allowed", True), "Please sign in first.", 401)
    return p


# ---------------- boot / sign-in ----------------
def home_bbox():
    """1.2.0: where the map opens for someone new: the road data's area, else the installed maps' area."""
    codes = [c for c in ((ROAD.current or {}).get("states") or []) if c in states.STATES]
    if codes:
        bbs = [states.STATES[c][2] for c in codes]
        return [min(b[0] for b in bbs), min(b[1] for b in bbs), max(b[2] for b in bbs), max(b[3] for b in bbs)]
    return TILES.bbox_of()


def _road_activated(meta):
    """1.2.0: after a build or import, km or miles to start, from where the road data is."""
    codes = [c for c in (meta.get("states") or []) if c in states.STATES]
    if not codes:
        return
    units = "mi" if states.uses_miles(codes) else "km"
    with STORE.lock:
        old = STORE.settings.get("default_units") or "mi"
        STORE.settings["default_units"] = units
        for p in STORE.d["people"].values():
            # only people who never chose (still on the old default); anyone who picked km or miles keeps it
            if not p["prefs"].get("units_set") and p["prefs"].get("units", old) == old:
                p["prefs"]["units"] = units
        STORE.save()


ROAD.on_activate = _road_activated


@api("GET", "/api/boot")
def a_boot(h, q):
    me = h.me()
    cur = ROAD.current
    return h.ok({
        "app": APP_NAME, "version": APP_VERSION, "https": h.https, "setup_needed": not STORE.d["people"],
        "people": STORE.people_public(), "me": person_public(me),
        "guest_allowed": STORE.settings.get("guest_allowed", True), "safety_version": SAFETY_VERSION,
        "road": {"ready": bool(cur) and ROAD.routing_ok(), "current": cur,
                 "building": bool(ROAD.job and ROAD.job.get("state") == "running"),
                 "search": bool(SEARCH.path)},
        "maps": {"maxzoom": TILES.max_zoom(), "count": len(TILES.files) + (1 if TILES.world else 0),
                 "states": TILES.state_codes()},
        "home": home_bbox(), "default_units": STORE.settings.get("default_units") or "mi",
        "radio": bool(STORE.settings["radio"].get("enabled")) and RADIO.can_see(me),
        "rev": STORE.d["rev"],
    })


@api("POST", "/api/setup")
def a_setup(h, q):
    b = h.jbody()
    with STORE.lock:
        need(not STORE.d["people"], "Setup is already done.")
        pin = clean_text(b.get("pin"), 8)
        need(pin.isdigit() and 4 <= len(pin) <= 8, "A PIN is 4 to 8 digits.", 400)
        try:
            p = STORE.add_person(b.get("name", ""), b.get("color"), admin=True, pin=pin)
            if b.get("tz_offset_min") is not None:
                STORE.settings["tz_offset_min"] = max(-840, min(840, int(b["tz_offset_min"])))
                STORE.save()
        except ValueError as e:
            raise ApiError(400, str(e))
    STORE.log(p["name"], "set up Nomad Navigator")
    tok = STORE.new_session(p["id"])
    h.send(200, {"ok": True, "me": person_public(p)}, headers=h.set_cookie_headers(tok))


@api("POST", "/api/signin")
def a_signin(h, q):
    b = h.jbody()
    p = STORE.d["people"].get(b.get("pid"))
    need(p, "That person isn't here any more.", 404)
    pin = clean_text(b.get("pin"), 8)
    newpin = clean_text(b.get("new_pin"), 8)
    if STORE.needs_pin(p):
        if not p.get("pin_hash"):
            # first sign-in: they choose their own PIN
            need(newpin, "Choose a PIN.", 400)
            try:
                STORE.set_pin(p["id"], newpin)
            except ValueError as e:
                raise ApiError(400, str(e))
        else:
            res, n = STORE.try_pin(p["id"], pin)
            if res == "wait":
                raise ApiError(429, "Too many wrong PINs. Try again in %d seconds." % n)
            if res == "bad":
                raise ApiError(403, "Wrong PIN. %d tr%s left before a 1-minute pause." % (n, "y" if n == 1 else "ies"))
    tok = STORE.new_session(p["id"])
    h.send(200, {"ok": True, "me": person_public(p)}, headers=h.set_cookie_headers(tok))


@api("POST", "/api/signout")
def a_signout(h, q):
    STORE.end_session(h.cookie("nn_s"))
    h.send(200, {"ok": True}, headers={"Set-Cookie": "nn_s=; Path=/; Max-Age=0; SameSite=Lax"})


@api("POST", "/api/me/safety")
def a_safety(h, q):
    """1.3.0: the person pressed I understand on the safety notice. Only they can do this for themselves."""
    p = require_me(h)
    with STORE.lock:
        p["safety_ack"] = {"v": SAFETY_VERSION, "at": int(time.time())}
        STORE.save()
    STORE.log(p["name"], "read the safety notice (I understand)")
    h.ok({"me": person_public(p)})


@api("POST", "/api/me/prefs")
def a_prefs(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        upd = {k: v for k, v in b.items() if k in storemod.DEFAULT_PREFS}
        if "dir_lang" in upd and upd["dir_lang"] not in roaddata.DIR_LANGS:
            upd.pop("dir_lang")
        p["prefs"] = storemod.deep_merge(p["prefs"], upd)
        STORE.save()
    h.ok({"prefs": p["prefs"]})


@api("POST", "/api/me/pin")
def a_mypin(h, q):
    p = require_me(h)
    b = h.jbody()
    if p.get("pin_hash") and not p.get("must_change_skip_old"):
        need(storemod.check_pin(p, clean_text(b.get("old"), 8)), "Your current PIN isn't right.", 400)
    try:
        STORE.set_pin(p["id"], clean_text(b.get("new"), 8))
    except ValueError as e:
        raise ApiError(400, str(e))
    with STORE.lock:
        if "no_pin" in b and not b.get("no_pin"):
            p["no_pin"] = False
        STORE.save()
    h.ok()


@api("POST", "/api/me/nopin")
def a_nopin(h, q):
    p = require_me(h)
    b = h.jbody()
    if b.get("no_pin"):
        need(not p.get("pin_hash") or storemod.check_pin(p, clean_text(b.get("pin"), 8)),
             "Your current PIN isn't right.", 400)
        with STORE.lock:
            p["no_pin"] = True
            STORE.save()
    h.ok()


# ---------------- state / poll ----------------
@api("GET", "/api/state")
def a_state(h, q):
    p = require_me(h)
    v = STORE.view_for(p["id"])
    v["rev"] = STORE.d["rev"]
    v["people"] = STORE.people_public()
    if p["admin"]:   # 1.3.0: who has read the safety notice (Admins only)
        for x in v["people"]:
            ack = STORE.d["people"].get(x["id"], {}).get("safety_ack") or {}
            x["safety_at"] = ack.get("at") if ack.get("v", 0) >= SAFETY_VERSION else None
    v["me"] = person_public(p)
    if p["admin"]:
        v["fixes_pending"] = len(FIXES.d["pending"])
    v["fixes_mine"] = [{"id": f["id"], "target": f.get("target"), "kind": f["kind"]} for f in FIXES.d["pending"]
                       if f["by"]["id"] == p["id"]]
    h.ok(v)


@api("GET", "/api/poll")
def a_poll(h, q):
    rev = int(q.get("rev") or 0)
    r = STORE.wait(rev, 25)
    job = ROAD.job or {}
    h.ok({"rev": r, "build": job.get("state"), "build_pct": job.get("pct")})


# ---------------- places / routes / folders ----------------
def _get_item(coll, iid, p, edit=True):
    it = STORE.d[coll].get(iid)
    need(it, "That item isn't here any more.", 404)
    need(STORE.can_view(p["id"], it), "That item isn't yours.")
    if edit:
        need(STORE.can_edit(p["id"], it), "You can only view that item.")
    return it


def _check_folder(p, fid):
    if not fid:
        return None
    need(STORE.folder_role(p["id"], fid) in ("owner", "edit"), "You can't add things to that folder.")
    return fid


@api("POST", "/api/places")
def a_place(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        if b.get("id"):
            it = _get_item("places", b["id"], p)
        else:
            it = {"id": storemod.new_id("pl"), "owner": p["id"], "created": storemod.now(), "folder": None}
            STORE.d["places"][it["id"]] = it
        for k, n in (("name", 80), ("icon", 8), ("color", 12), ("notes", 2000), ("address", 200)):
            if k in b:
                it[k] = clean_text(b[k], n)
        it.setdefault("name", "Place")
        it["name"] = it["name"] or "Place"
        if "lat" in b:
            it["lat"], it["lon"] = round(float(b["lat"]), 7), round(float(b["lon"]), 7)
        if "folder" in b:
            newf = b["folder"] or None
            if newf != it.get("folder"):
                if newf:
                    _check_folder(p, newf)
                    it["owner"] = STORE.d["folders"][newf]["owner"]
                else:
                    it["owner"] = p["id"]
                it["folder"] = newf
        it["updated"] = storemod.now()
        it["by"] = p["id"]
        STORE.save()
    h.ok({"place": it})


@api("POST", "/api/places/delete")
def a_place_del(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        for iid in b.get("ids") or [b.get("id")]:
            if iid in STORE.d["places"]:
                _get_item("places", iid, p)
                del STORE.d["places"][iid]
        STORE.save()
    h.ok()


@api("POST", "/api/routes")
def a_route_save(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        if b.get("id"):
            it = _get_item("routes", b["id"], p)
        else:
            it = {"id": storemod.new_id("rt"), "owner": p["id"], "created": storemod.now(), "folder": None}
            STORE.d["routes"][it["id"]] = it
        it["name"] = clean_text(b.get("name") or it.get("name") or "Route", 80)
        if "stops" in b:
            it["stops"] = [{"name": clean_text(s.get("name"), 120), "lat": float(s["lat"]), "lon": float(s["lon"])}
                           for s in b["stops"]][:12]
        for k in ("mode", "notes"):
            if k in b:
                it[k] = clean_text(b[k], 2000)
        if "avoid" in b:
            it["avoid"] = {k: bool(v) for k, v in (b["avoid"] or {}).items()}
        if "track" in b:
            it["track"] = [[round(float(a), 6), round(float(c), 6)] for a, c in b["track"][:20000]]
        for k in ("distance", "time"):
            if k in b:
                it[k] = b[k]
        if "folder" in b:
            newf = b["folder"] or None
            if newf != it.get("folder"):
                if newf:
                    _check_folder(p, newf)
                    it["owner"] = STORE.d["folders"][newf]["owner"]
                else:
                    it["owner"] = p["id"]
                it["folder"] = newf
        it["updated"] = storemod.now()
        it["by"] = p["id"]
        STORE.save()
    h.ok({"route": it})


@api("POST", "/api/routes/delete")
def a_route_del(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        _get_item("routes", b.get("id"), p)
        del STORE.d["routes"][b["id"]]
        STORE.save()
    h.ok()


@api("POST", "/api/folders")
def a_folder(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        if b.get("id"):
            f = STORE.d["folders"].get(b["id"])
            need(f, "That folder isn't here any more.", 404)
            need(STORE.folder_role(p["id"], f["id"]) in ("owner", "edit"), "Only editors can rename the folder.")
        else:
            f = {"id": storemod.new_id("f"), "owner": p["id"], "members": {}, "created": storemod.now()}
            STORE.d["folders"][f["id"]] = f
        f["name"] = clean_text(b.get("name") or f.get("name") or "Folder", 60)
        f["color"] = clean_text(b.get("color") or f.get("color") or "#2f80ed", 12)
        f["icon"] = clean_text(b.get("icon") or f.get("icon") or "📁", 8)
        STORE.save()
    h.ok({"folder": f})


@api("POST", "/api/folders/share")
def a_folder_share(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        f = STORE.d["folders"].get(b.get("id"))
        need(f and f["owner"] == p["id"], "Only the folder's owner can change who it's shared with.")
        old = dict(f["members"])
        mem = {}
        for pid, role in (b.get("members") or {}).items():
            if pid in STORE.d["people"] and pid != p["id"] and role in ("edit", "view"):
                mem[pid] = role
        f["members"] = mem
        for pid in mem:
            if pid not in old:
                STORE.notify(pid, "%s shared the folder “%s” with you (%s)." % (
                    p["name"], f["name"], "can edit" if mem[pid] == "edit" else "can view"), "share", f["id"])
        STORE.save()
    h.ok({"folder": f})


@api("POST", "/api/folders/delete")
def a_folder_del(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        f = STORE.d["folders"].get(b.get("id"))
        need(f and f["owner"] == p["id"], "Only the folder's owner can delete it.")
        keep = bool(b.get("keep_items"))
        for coll in ("places", "routes"):
            for k, v in list(STORE.d[coll].items()):
                if v.get("folder") == f["id"]:
                    if keep:
                        v["folder"] = None
                        v["owner"] = p["id"]
                    else:
                        del STORE.d[coll][k]
        del STORE.d["folders"][f["id"]]
        STORE.save()
    h.ok()


@api("POST", "/api/folders/transfer")
def a_folder_transfer(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        f = STORE.d["folders"].get(b.get("id"))
        need(f and f["owner"] == p["id"], "Only the folder's owner can do that.")
        to = b.get("to")
        need(to in STORE.d["people"] and to != p["id"], "Pick someone.", 400)
        f["members"].pop(to, None)
        f["members"][p["id"]] = "edit"
        f["owner"] = to
        for coll in ("places", "routes"):
            for v in STORE.d[coll].values():
                if v.get("folder") == f["id"]:
                    v["owner"] = to
        STORE.notify(to, "%s made you the owner of the folder “%s”." % (p["name"], f["name"]), "share", f["id"])
        STORE.save()
    h.ok()


@api("POST", "/api/folders/leave")
def a_folder_leave(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        f = STORE.d["folders"].get(b.get("id"))
        need(f and p["id"] in f["members"], "You're not in that folder.")
        f["members"].pop(p["id"], None)
        STORE.save()
    h.ok()


@api("POST", "/api/send")
def a_send(h, q):
    p = require_me(h)
    b = h.jbody()
    coll = "places" if b.get("type") == "place" else "routes"
    with STORE.lock:
        it = _get_item(coll, b.get("id"), p, edit=False)
        n = 0
        for to in b.get("to") or []:
            if to in STORE.d["people"] and to != p["id"]:
                c = json.loads(json.dumps(it))
                c["id"] = storemod.new_id("pl" if coll == "places" else "rt")
                c["owner"] = to
                c["folder"] = None
                c["created"] = c["updated"] = storemod.now()
                c["from"] = p["name"]
                STORE.d[coll][c["id"]] = c
                STORE.notify(to, "%s sent you the %s “%s”." % (p["name"], "place" if coll == "places" else "route",
                                                              it.get("name", "")), "send", c["id"])
                n += 1
        STORE.save()
    h.ok({"sent": n})


@api("POST", "/api/recents")
def a_recent(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        lst = STORE.d["recents"].setdefault(p["id"], [])
        item = {"type": clean_text(b.get("type"), 10), "label": clean_text(b.get("label"), 160),
                "line2": clean_text(b.get("line2"), 160), "data": b.get("data"), "t": storemod.now()}
        lst[:] = [x for x in lst if x.get("label") != item["label"] or x.get("type") != item["type"]]
        lst.insert(0, item)
        del lst[30:]
        STORE.save()
    h.ok()


@api("POST", "/api/recents/clear")
def a_recent_clear(h, q):
    p = require_me(h)
    with STORE.lock:
        STORE.d["recents"][p["id"]] = []
        STORE.save()
    h.ok()


@api("POST", "/api/notices/read")
def a_notices_read(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        lst = STORE.d["notices"].get(p["id"], [])
        if b.get("clear"):
            STORE.d["notices"][p["id"]] = []
        else:
            for n in lst:
                n["read"] = True
        STORE.save()
    h.ok()


# ---------------- tones ----------------
@api("POST", "/api/tones/upload")
def a_tone_up(h, q):
    p = require_me(h)
    data = h.body(3 * 1024 * 1024)
    need(len(data) > 100, "That file is empty.", 400)
    name = clean_text(q.get("name") or "My tone", 40)
    mime = clean_text(h.headers.get("Content-Type") or "audio/mpeg", 40)
    need(mime.startswith("audio/") or mime == "application/octet-stream", "Choose a sound file (mp3, wav, ogg, m4a).",
         400)
    with STORE.lock:
        mine = [t for t in STORE.d["tones"].values() if t["owner"] == p["id"]]
        need(len(mine) < 20, "You can keep up to 20 custom tones. Delete one first.", 400)
        tid = storemod.new_id("t")
        ext = {"audio/mpeg": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/ogg": ".ogg",
               "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/aac": ".aac"}.get(mime, ".snd")
        fn = tid + ext
        with open(os.path.join(storemod.TONE_DIR, fn), "wb") as f:
            f.write(data)
        STORE.d["tones"][tid] = {"id": tid, "owner": p["id"], "name": name, "file": fn, "mime": mime,
                                 "size": len(data), "created": storemod.now()}
        STORE.save()
    h.ok({"id": tid})


@api("POST", "/api/tones/delete")
def a_tone_del(h, q):
    p = require_me(h)
    b = h.jbody()
    with STORE.lock:
        t = STORE.d["tones"].get(b.get("id"))
        need(t and t["owner"] == p["id"], "Not your tone.")
        STORE._remove_tone_file(t)
        del STORE.d["tones"][t["id"]]
        for ev, val in list(p["prefs"]["tones"].items()):
            if val == "custom:" + t["id"]:
                p["prefs"]["tones"][ev] = "chime"
        STORE.save()
    h.ok()


# ---------------- search / routing ----------------
def _f(q, k):
    try:
        return float(q[k]) if q.get(k) not in (None, "") else None
    except ValueError:
        return None


@api("GET", "/api/search")
def a_search(h, q):
    allow_guest(h)
    text = clean_text(q.get("q"), 200)
    lat, lon = _f(q, "lat"), _f(q, "lon")
    h.ok({"results": FIXES.apply(SEARCH.query(text, lat, lon), lat, lon, q=text, limit=14) if text else [],
          "ready": bool(SEARCH.path),
          "search_version": SEARCH.version()})


@api("GET", "/api/category")
def a_category(h, q):
    allow_guest(h)
    lat, lon = _f(q, "lat"), _f(q, "lon")
    need(lat is not None, "Missing position.", 400)
    filters = {"who": q.get("who") or "all", "need": _list(q, "need"), "acts": _list(q, "acts"),
               "unnamed": q.get("unnamed") == "1", "unknown": q.get("unknown") == "1"}
    bb = _bbox(q)
    r = SEARCH.category(q.get("c", ""), lat, lon, filters=filters, bbox=bb)
    res, hidden = (r["results"], r["hidden"]) if isinstance(r, dict) else (r, None)
    nearest = False
    if bb and not res:
        # 1.0.6: nothing in the map view, so give the few nearest outside it
        r2 = SEARCH.category(q.get("c", ""), lat, lon, limit=5, filters=filters)
        res = r2["results"] if isinstance(r2, dict) else r2
        nearest = bool(res)
    res = FIXES.apply(res, lat, lon, cat=q.get("c", ""), bbox=None if nearest else bb)
    out = {"results": res, "ready": bool(SEARCH.path), "details": SEARCH.version() >= 3, "nearest": nearest}
    if hidden is not None:
        out["hidden"] = hidden
    h.ok(out)


def _bbox(q):
    try:
        bb = [float(v) for v in (q.get("bbox") or "").split(",")]
        if len(bb) == 4 and bb[0] < bb[2] and bb[1] < bb[3]:
            return bb
    except ValueError:
        pass
    return None


@api("GET", "/api/parks/map")
def a_parks_map(h, q):
    """1.0.6: the 🏞 Parks button: matches inside the map view, with faint outlines."""
    allow_guest(h)
    bb = _bbox(q)
    need(bb, "Missing map view.", 400)
    types = [t for t in _list(q, "types") if t in ("np", "nm", "nra", "nf", "no", "sp", "sra", "sna",
                                                    "cpub", "cpriv", "cunk")]
    f = {"need": _list(q, "need"), "acts": _list(q, "acts"), "unnamed": q.get("unnamed") == "1",
         "unknown": q.get("unknown") == "1"}
    try:
        z = float(q.get("z") or 8)
    except ValueError:
        z = 8
    r = SEARCH.parks_map(types, bb, z, f, q.get("outlines") != "0")
    if FIXES.d["approved"]:
        before = {p.get("id") for p in r["points"]}
        r["points"] = FIXES.apply(r["points"], parks=True)
        gone = before - {p.get("id") for p in r["points"]}
        if gone:
            r["outlines"] = [o for o in r["outlines"] if o.get("id") not in gone]
    h.ok(r)


def _list(q, k):
    return [x for x in (q.get(k) or "").split(",") if re.match(r"^[a-z]{2,12}$", x)][:20]


@api("GET", "/api/parks")
def a_parks(h, q):
    """The Parks tab: parks and campgrounds of the ticked kinds, filtered and sorted (1.0.4)."""
    allow_guest(h)
    types = [t for t in _list(q, "types") if t in ("np", "nm", "nra", "nf", "no", "sp", "sra", "sna",
                                                    "cpub", "cpriv", "cunk")]
    st = (q.get("state") or "").upper()
    here = None
    if st == "HERE":
        lat0, lon0 = _f(q, "lat"), _f(q, "lon")
        here = SEARCH.state_at(lat0, lon0) if lat0 is not None else None
        st = here
    st = st if st in states.STATES else None
    try:
        offset = max(0, int(q.get("offset", "0")))
    except ValueError:
        offset = 0
    f = {"need": _list(q, "need"), "acts": _list(q, "acts"), "unnamed": q.get("unnamed") == "1",
         "unknown": q.get("unknown") == "1"}
    out = SEARCH.parks(types, st, clean_text(q.get("q"), 80), q.get("sort") or "near", _f(q, "lat"), _f(q, "lon"),
                       offset, 100, f)
    out["items"] = FIXES.apply(out.get("items"), parks=True)
    out["state"] = st
    out["here"] = here
    out["road_states"] = [[c, states.STATES[c][0]] for c in ((ROAD.current or {}).get("states") or [])
                          if c in states.STATES]
    h.ok(out)


@api("GET", "/api/place")
def a_place(h, q):
    allow_guest(h)
    try:
        pid = int(q.get("id", "0"))
    except ValueError:
        raise ApiError(400, "Bad request.")
    d = FIXES.added_place(pid) if pid < 0 else FIXES.apply_one(SEARCH.place(pid))
    need(d, "Not found.", 404)
    h.ok(d)


@api("GET", "/api/acts")
def a_acts(h, q):
    """Where an activity is in a park, or near a campground (for the card)."""
    allow_guest(h)
    try:
        pid = int(q.get("id", "0"))
    except ValueError:
        raise ApiError(400, "Bad request.")
    act = q.get("act") or ""
    need(act in searchmod.ACT_NAMES, "Not found.", 404)
    h.ok({"points": SEARCH.act_points(pid, act)})


@api("GET", "/api/reverse")
def a_reverse(h, q):
    allow_guest(h)
    lat, lon = _f(q, "lat"), _f(q, "lon")
    need(lat is not None, "Missing position.", 400)
    h.ok({"result": SEARCH.reverse(lat, lon), "inside": SEARCH.inside(lat, lon)})


# ---------- topo maps (1.0.5) ----------
@api("GET", "/api/topo/areas")
def a_topo_areas(h, q):
    allow_guest(h)
    cells = TOPO.elev_cells()
    global _ELEV_SEEN
    if len(cells) != _ELEV_SEEN:
        # new elevation (a Hills build or a topo area finished): forget remembered "no elevation" tiles
        _ELEV_SEEN = len(cells)
        DEM_CACHE.clear()
        TOPO.elev.forget()
    h.ok({"areas": TOPO.public_areas(), "elev_cells": cells})


_ELEV_SEEN = -1


@api("GET", "/api/elevation")
def a_elevation(h, q):
    allow_guest(h)
    lat, lon = _f(q, "lat"), _f(q, "lon")
    need(lat is not None and lon is not None, "Missing position.", 400)
    e = TOPO.elev.at(lat, lon)
    h.ok({"m": round(e, 1) if e is not None else None})


@api("GET", "/api/admin/topo")
def a_topo(h, q):
    require_admin(h)
    st = TOPO.status()
    st["last"] = getattr(TOPO, "last", None)
    st["states"] = [[c, states.STATES[c][0], states.STATE_BBOX[c]] for c in states.STATES]
    h.ok(st)


def _topo_box(b):
    try:
        bb = [float(x) for x in b.get("bbox")]
        assert len(bb) == 4
        return bb
    except Exception:
        raise ApiError(400, "Give the box as west, south, east, north.")


@api("POST", "/api/admin/topo/estimate")
def a_topo_estimate(h, q):
    require_admin(h)
    b = h.jbody()
    h.ok(TOPO.estimate(_topo_box(b), int(b.get("maxz") or 15), b.get("layers") or {}))


@api("POST", "/api/admin/topo/add")
def a_topo_add(h, q):
    a = require_admin(h)
    b = h.jbody()
    try:
        ar = TOPO.add(clean_text(b.get("name"), 60), _topo_box(b), b.get("maxz") or 15, b.get("layers") or {}, a["name"])
    except ValueError as e:
        raise ApiError(400, str(e))
    STORE.log(a["name"], "added topo area %s" % ar["name"])
    h.ok({"area": ar})


@api("POST", "/api/admin/topo/control")
def a_topo_control(h, q):
    a = require_admin(h)
    b = h.jbody()
    aid, act = b.get("id"), b.get("action")
    try:
        if act in ("pause", "resume"):
            TOPO.set_status(aid, "paused" if act == "pause" else "resume")
        elif act == "update":
            TOPO.update(aid, b.get("maxz"))
        elif act in ("on", "off"):
            TOPO.toggle(aid, act == "on")
        elif act == "rename":
            TOPO.rename(aid, clean_text(b.get("name"), 60))
        elif act == "remove":
            freed = TOPO.remove(aid)
            STORE.log(a["name"], "removed a topo area")
            return h.ok({"freed": freed})
        elif act == "export":
            return h.ok({"file": TOPO.export(aid)})
        else:
            raise ApiError(400, "Bad request.")
    except ValueError as e:
        raise ApiError(400, str(e))
    h.ok()


@api("POST", "/api/admin/topo/import")
def a_topo_import(h, q):
    a = require_admin(h)
    b = h.jbody()
    try:
        TOPO.import_file(str(b.get("name") or ""), b.get("delete_after", True) is not False)
    except ValueError as e:
        raise ApiError(400, str(e))
    STORE.log(a["name"], "imported a topo area file")
    h.ok()


@api("GET", "/api/area")
def a_area(h, q):
    """A park, forest, lake or river: its outline and a few places inside it (1.0.3)."""
    allow_guest(h)
    try:
        pid = int(q.get("id", "0"))
    except ValueError:
        raise ApiError(400, "Bad request.")
    a = SEARCH.area(pid)
    need(a, "Not found.", 404)
    if FIXES.d["approved"] and a.get("lat") is not None:
        b = FIXES.apply_one(a)
        a.update({k: b[k] for k in ("name", "line2", "fix", "hidden", "info", "fixinfo") if k in b})
    h.ok(a)


# ---------------- 1.1.0: place fixes ----------------
def _admins():
    return [p for p in STORE.d["people"].values() if p.get("admin")]


def _fix_label(f):
    t = f.get("target") or {}
    ch = f.get("changes") or {}
    nm = ch.get("name") if f["kind"] == "add" else (t.get("name") or "a place")
    return {"hide": "hide “%s” (gone or closed)", "edit": "fix the details of “%s”", "move": "move “%s”",
            "recat": "change the category of “%s”", "add": "add “%s”"}[f["kind"]] % nm


@api("POST", "/api/fixes")
def a_fix_suggest(h, q):
    p = require_me(h)
    b = h.jbody()
    try:
        f = FIXES.suggest(p, b)
    except ValueError as e:
        raise ApiError(400, str(e))
    if f["state"] == "pending":
        for a in _admins():
            if a["id"] != p["id"]:
                STORE.notify(a["id"], "✏ %s suggests: %s. See ⚙ › Admin › ✏ Place fixes." % (p["name"], _fix_label(f)), "fix", "fixes")
        STORE.save()
    else:
        _maybe_send_notes()
    STORE.log(p["name"], "suggested a place fix" if f["state"] == "pending" else "fixed a place")
    h.ok({"fix": FIXES.public(f)})


@api("GET", "/api/fixes/mine")
def a_fix_mine(h, q):
    p = require_me(h)
    h.ok(FIXES.mine(p["id"]))


@api("GET", "/api/admin/fixes")
def a_fix_list(h, q):
    require_admin(h)
    h.ok(FIXES.admin_view())


def _fix_body(h):
    b = h.jbody()
    need(isinstance(b.get("id"), str), "Bad request.", 400)
    return b


@api("POST", "/api/admin/fixes/approve")
def a_fix_approve(h, q):
    a = require_admin(h)
    b = _fix_body(h)
    try:
        f = FIXES.approve(b["id"], a, b.get("changes"), b.get("send_note"), b.get("note_text"))
    except KeyError:
        raise ApiError(404, "That suggestion is gone (another Admin may have decided it).")
    if f["by"]["id"] != a["id"] and f["by"]["id"] in STORE.d["people"]:
        STORE.notify(f["by"]["id"], "✅ %s approved your fix: %s." % (a["name"], _fix_label(f)), "fix")
        STORE.save()
    STORE.log(a["name"], "approved a place fix")
    _maybe_send_notes()
    h.ok({"fix": FIXES.public(f)})


@api("POST", "/api/admin/fixes/reject")
def a_fix_reject(h, q):
    a = require_admin(h)
    b = _fix_body(h)
    try:
        f = FIXES.reject(b["id"], a, b.get("reason") or "")
    except KeyError:
        raise ApiError(404, "That suggestion is gone (another Admin may have decided it).")
    if f["by"]["id"] != a["id"] and f["by"]["id"] in STORE.d["people"]:
        STORE.notify(f["by"]["id"], "✖ %s turned down your fix: %s.%s" % (
            a["name"], _fix_label(f), (" Reason: " + f["reason"]) if f.get("reason") else ""), "fix")
        STORE.save()
    STORE.log(a["name"], "turned down a place fix")
    h.ok()


@api("POST", "/api/admin/fixes/undo")
def a_fix_undo(h, q):
    a = require_admin(h)
    b = _fix_body(h)
    try:
        FIXES.undo(b["id"])
    except KeyError:
        raise ApiError(404, "Not found.")
    STORE.log(a["name"], "undid a place fix")
    h.ok()


@api("POST", "/api/admin/fixes/edit")
def a_fix_edit(h, q):
    a = require_admin(h)
    b = _fix_body(h)
    try:
        f = FIXES.edit_approved(b["id"], b.get("changes"), b.get("note"))
    except KeyError:
        raise ApiError(404, "Not found.")
    STORE.log(a["name"], "edited a place fix")
    h.ok({"fix": FIXES.public(f)})


@api("POST", "/api/admin/fixes/retire")
def a_fix_retire(h, q):
    a = require_admin(h)
    ids = [i for i in (h.jbody().get("ids") or []) if isinstance(i, str)]
    n = FIXES.retire(set(ids))
    STORE.log(a["name"], "retired %d place fix%s" % (n, "" if n == 1 else "es"))
    h.ok({"retired": n})


@api("POST", "/api/admin/fixes/settings")
def a_fix_settings(h, q):
    a = require_admin(h)
    b = h.jbody()
    with STORE.lock:
        if "send_notes" in b:
            FIXES.d["settings"]["send_notes"] = bool(b["send_notes"])
        STORE.save()
    STORE.log(a["name"], "changed place fix settings")
    h.ok({"settings": FIXES.d["settings"]})


@api("POST", "/api/admin/fixes/note")
def a_fix_note(h, q):
    """Queue (or re-queue, with edited text) an OpenStreetMap Note for one approved fix, then try to send."""
    a = require_admin(h)
    b = _fix_body(h)
    ln, f = FIXES.find(b["id"], ("approved",))
    need(f, "Not found.", 404)
    n = f.get("osm_note") or {}
    need(n.get("state") != "sent", "That Note was already sent.", 400)
    with STORE.lock:
        f["osm_note"] = {"state": "queued", "text": fixesmod._clean(b.get("text"), 1800) or FIXES.note_text(f),
                         "t": int(time.time())}
        STORE.save()
    STORE.log(a["name"], "queued an OpenStreetMap Note")
    res = FIXES.send_queued()
    h.ok({"fix": FIXES.public(f), "send": res})


@api("GET", "/api/admin/fixes/note_text")
def a_fix_note_text(h, q):
    require_admin(h)
    ln, f = FIXES.find(q.get("id") or "", ("pending", "approved"))
    need(f, "Not found.", 404)
    h.ok({"text": FIXES.note_text(f)})


@api("POST", "/api/admin/fixes/send")
def a_fix_send(h, q):
    require_admin(h)
    h.ok(FIXES.send_queued())


@api("GET", "/api/admin/fixes/export")
def a_fix_export(h, q):
    require_admin(h)
    data = json.dumps(FIXES.export(), indent=1).encode("utf-8")
    fn = "nomad-navigator-place-fixes-%s.json" % time.strftime("%Y-%m-%d")
    h.send(200, data, "application/json", {"Content-Disposition": 'attachment; filename="%s"' % fn})


@api("POST", "/api/admin/fixes/import")
def a_fix_import(h, q):
    a = require_admin(h)
    try:
        r = FIXES.import_(h.jbody().get("data"), a)
    except ValueError as e:
        raise ApiError(400, str(e))
    STORE.log(a["name"], "imported %d place fixes" % r["added"])
    h.ok(r)


def _maybe_send_notes():
    if FIXES.queue_count():
        threading.Thread(target=FIXES.send_queued, daemon=True).start()


@api("POST", "/api/route")
def a_route(h, q):
    p = allow_guest(h)
    b = h.jbody()
    need(ROAD.current, "Road data hasn't been built yet. An Admin can build it in ⚙ › Admin › Road data.", 503)
    stops = b.get("stops") or []
    need(len(stops) >= 2, "Add a start and a destination.", 400)
    units = (p or {}).get("prefs", {}).get("units", b.get("units", STORE.settings.get("default_units") or "mi"))
    if not b.get("language"):
        b["language"] = (p or {}).get("prefs", {}).get("dir_lang") or "en-US"
    req = roaddata.build_route_request(b, units, bool(ROAD.current.get("hills")))
    res = ROAD.valhalla("route", req)
    if "trip" not in res:
        msg = res.get("error") or "No route found."
        code = res.get("error_code")
        if "No path could be found" in msg or code in (442, 443):
            msg = "No route could be found between those points with this travel mode."
        elif code == 171 or "No suitable edges" in msg:
            msg = ("One of the points isn't near a road this travel mode can use. It may be outside the states "
                   "in the road data, or far from any road.")
        elif "exceeds the max distance" in msg or res.get("error_code") == 154:
            msg = "That trip is longer than this travel mode allows."
        raise ApiError(422, msg)
    out = {"routes": [roaddata.trim_trip(res["trip"])]}
    for alt in res.get("alternates") or []:
        if "trip" in alt:
            out["routes"].append(roaddata.trim_trip(alt["trip"]))
    h.ok(out)


@api("POST", "/api/speedlimits")
def a_speed(h, q):
    allow_guest(h)
    b = h.jbody()
    if not ROAD.current or not b.get("shape"):
        return h.ok({"edges": []})
    req = {"encoded_polyline": b["shape"], "costing": roaddata.COSTING.get(b.get("mode", "car"), "auto"),
           "shape_match": "edge_walk",
           "filters": {"attributes": ["edge.speed_limit", "edge.begin_shape_index", "edge.end_shape_index"],
                       "action": "include"}}
    res = ROAD.valhalla("trace_attributes", req)
    edges = [[e.get("begin_shape_index"), e.get("end_shape_index"), e.get("speed_limit")]
             for e in res.get("edges", []) if e.get("speed_limit")]
    h.ok({"edges": edges})


# ---------------- import / export ----------------
@api("POST", "/api/import")
def a_import(h, q):
    p = require_me(h)
    data = h.body(30 * 1024 * 1024)
    try:
        parsed = formats.parse(data, q.get("filename", ""))
    except ValueError as e:
        raise ApiError(400, str(e))
    except Exception:
        raise ApiError(400, "That file couldn't be read. Use CSV, GPX, GeoJSON or KML.")
    folder = q.get("folder") or None
    with STORE.lock:
        if folder:
            _check_folder(p, folder)
        fmap = {f["name"].lower(): f["id"] for f in STORE.d["folders"].values()
                if STORE.folder_role(p["id"], f["id"]) in ("owner", "edit")}
        n_places = n_tracks = 0
        for pl in parsed["places"]:
            fid = folder
            fname = (pl.pop("folder_name", "") or "").strip()
            if not fid and fname and fname.lower() not in ("my places", ""):
                if fname.lower() not in fmap:
                    f = {"id": storemod.new_id("f"), "owner": p["id"], "members": {}, "created": storemod.now(),
                         "name": fname[:60], "color": "#2f80ed", "icon": "📁"}
                    STORE.d["folders"][f["id"]] = f
                    fmap[fname.lower()] = f["id"]
                fid = fmap[fname.lower()]
            owner = STORE.d["folders"][fid]["owner"] if fid else p["id"]
            it = {"id": storemod.new_id("pl"), "owner": owner, "folder": fid, "created": storemod.now(),
                  "updated": storemod.now(), "name": clean_text(pl.get("name"), 80) or "Place",
                  "lat": round(pl["lat"], 7), "lon": round(pl["lon"], 7), "icon": clean_text(pl.get("icon"), 8) or "📍",
                  "color": clean_text(pl.get("color"), 12), "notes": clean_text(pl.get("notes"), 2000),
                  "address": clean_text(pl.get("address"), 200), "by": p["id"]}
            STORE.d["places"][it["id"]] = it
            n_places += 1
        for tr in parsed["tracks"]:
            owner = STORE.d["folders"][folder]["owner"] if folder else p["id"]
            it = {"id": storemod.new_id("rt"), "owner": owner, "folder": folder, "created": storemod.now(),
                  "updated": storemod.now(), "name": clean_text(tr["name"], 80) or "Track", "mode": "track",
                  "track": tr["track"][:20000],
                  "stops": [{"name": "Start", "lat": tr["track"][0][0], "lon": tr["track"][0][1]},
                            {"name": "End", "lat": tr["track"][-1][0], "lon": tr["track"][-1][1]}], "by": p["id"]}
            STORE.d["routes"][it["id"]] = it
            n_tracks += 1
        STORE.save()
    h.ok({"places": n_places, "tracks": n_tracks, "kind": parsed["kind"]})


@api("GET", "/api/export/places")
def a_export(h, q):
    p = require_me(h)
    fmt = q.get("fmt", "csv")
    which = q.get("folder", "all")
    v = STORE.view_for(p["id"])
    places = v["places"]
    if which == "mine":
        places = [x for x in places if not x.get("folder")]
    elif which != "all":
        places = [x for x in places if x.get("folder") == which]
    try:
        data, ctype, ext = formats.export_places(places, v["folders"], fmt)
    except ValueError as e:
        raise ApiError(400, str(e))
    fn = "nomad-navigator-places-%s.%s" % (time.strftime("%Y-%m-%d"), ext)
    h.send(200, data, ctype, {"Content-Disposition": 'attachment; filename="%s"' % fn})


@api("GET", "/api/backup/download")
def a_backup_dl(h, q):
    require_admin(h)
    data = STORE.backup_bytes()
    fn = "nomad-navigator-full-backup-%s.zip" % time.strftime("%Y-%m-%d-%H%M")
    h.send(200, data, "application/zip", {"Content-Disposition": 'attachment; filename="%s"' % fn})


@api("POST", "/api/backup/restore")
def a_backup_restore(h, q):
    p = require_admin(h)
    data = h.body(500 * 1024 * 1024)
    try:
        STORE.restore_bytes(data)
        TOPO.check_files()
    except ValueError as e:
        raise ApiError(400, str(e))
    except Exception:
        raise ApiError(400, "That file couldn't be read as a Nomad Navigator backup.")
    STORE.log(p["name"], "restored a full backup from a file")
    h.ok()


# ---------------- admin ----------------
@api("GET", "/api/admin/backups")
def a_backups(h, q):
    require_admin(h)
    h.ok({"backups": STORE.list_backups(), "keep": STORE.settings["backups_keep"],
          "hour": STORE.settings["backup_hour"]})


@api("POST", "/api/admin/backups/make")
def a_backup_make(h, q):
    p = require_admin(h)
    n = STORE.make_backup("manual")
    STORE.log(p["name"], "made a backup")
    h.ok({"name": n})


@api("GET", "/api/admin/backups/get")
def a_backup_get(h, q):
    require_admin(h)
    name = os.path.basename(q.get("name", ""))
    path = os.path.join(storemod.BACKUP_DIR, name)
    need(name.endswith(".zip") and os.path.exists(path), "Not found.", 404)
    with open(path, "rb") as f:
        h.send(200, f.read(), "application/zip", {"Content-Disposition": 'attachment; filename="%s"' % name})


@api("POST", "/api/admin/backups/restore")
def a_backup_rest2(h, q):
    p = require_admin(h)
    name = os.path.basename(h.jbody().get("name", ""))
    path = os.path.join(storemod.BACKUP_DIR, name)
    need(os.path.exists(path), "Not found.", 404)
    with open(path, "rb") as f:
        STORE.restore_bytes(f.read())
        TOPO.check_files()
    STORE.log(p["name"], "restored backup " + name)
    h.ok()


@api("POST", "/api/admin/backups/delete")
def a_backup_del(h, q):
    require_admin(h)
    name = os.path.basename(h.jbody().get("name", ""))
    path = os.path.join(storemod.BACKUP_DIR, name)
    if name.endswith(".zip") and os.path.exists(path):
        os.remove(path)
    h.ok()


@api("POST", "/api/admin/people/add")
def a_padd(h, q):
    a = require_admin(h)
    b = h.jbody()
    pin = clean_text(b.get("pin"), 8)
    if pin:
        need(pin.isdigit() and 4 <= len(pin) <= 8, "A PIN is 4 to 8 digits.", 400)
    try:
        p = STORE.add_person(b.get("name", ""), b.get("color"), admin=b.get("admin"), pin=pin or None,
                             no_pin=b.get("no_pin"), must_change=bool(pin))
    except ValueError as e:
        raise ApiError(400, str(e))
    STORE.log(a["name"], "added " + p["name"])
    h.ok()


@api("POST", "/api/admin/people/update")
def a_pupd(h, q):
    a = require_admin(h)
    b = h.jbody()
    with STORE.lock:
        p = STORE.d["people"].get(b.get("id"))
        need(p, "Not found.", 404)
        if "name" in b:
            nm = clean_text(b["name"], 40)
            need(nm, "Type a name.", 400)
            need(not any(x["name"].lower() == nm.lower() and x["id"] != p["id"] for x in STORE.d["people"].values()),
                 "Someone already has that name.", 400)
            p["name"] = nm
        if "color" in b:
            p["color"] = clean_text(b["color"], 12)
        if "admin" in b:
            if not b["admin"]:
                need(sum(1 for x in STORE.d["people"].values() if x["admin"] and x["id"] != p["id"]) > 0,
                     "There must always be at least one Admin.", 400)
            p["admin"] = bool(b["admin"])
        if "no_pin" in b:
            p["no_pin"] = bool(b["no_pin"])
        STORE.save()
    STORE.log(a["name"], "changed " + p["name"])
    h.ok()


@api("POST", "/api/admin/people/resetpin")
def a_preset(h, q):
    a = require_admin(h)
    b = h.jbody()
    with STORE.lock:
        p = STORE.d["people"].get(b.get("id"))
        need(p, "Not found.", 404)
        pin = clean_text(b.get("pin"), 8)
        if pin:
            try:
                STORE.set_pin(p["id"], pin, must_change=True)
            except ValueError as e:
                raise ApiError(400, str(e))
        else:
            p["pin_hash"] = ""
            p["salt"] = ""
            p["must_change"] = False
            STORE.save()
        STORE.fail.pop(p["id"], None)
    STORE.log(a["name"], "reset the PIN of " + p["name"])
    h.ok()


@api("POST", "/api/admin/people/delete")
def a_pdel(h, q):
    a = require_admin(h)
    b = h.jbody()
    p = STORE.d["people"].get(b.get("id"))
    need(p, "Not found.", 404)
    need(p["id"] != a["id"], "You can't remove yourself.", 400)
    need(not p["admin"] or sum(1 for x in STORE.d["people"].values() if x["admin"]) > 1,
         "There must always be at least one Admin.", 400)
    STORE.delete_person(p["id"])
    STORE.log(a["name"], "removed " + p["name"])
    h.ok()


@api("GET", "/api/admin/settings")
def a_sget(h, q):
    require_admin(h)
    s = dict(STORE.settings)
    h.ok({"settings": s, "log": list(reversed(STORE.d["log"][-100:]))})


@api("POST", "/api/admin/settings")
def a_sset(h, q):
    a = require_admin(h)
    b = h.jbody()
    with STORE.lock:
        s = STORE.settings
        if "pins_off_all" in b and bool(b["pins_off_all"]) != s["pins_off_all"]:
            need(storemod.check_pin(a, clean_text(b.get("admin_pin"), 8)), "Type your Admin PIN to change this.", 400)
            s["pins_off_all"] = bool(b["pins_off_all"])
        if "keep_admin_pin" in b:
            s["keep_admin_pin"] = bool(b["keep_admin_pin"])
        if "guest_allowed" in b:
            s["guest_allowed"] = bool(b["guest_allowed"])
        if "auto_signout_min" in b:
            s["auto_signout_min"] = max(0, min(1440, int(b["auto_signout_min"] or 0)))
        if "backups_keep" in b:
            s["backups_keep"] = max(1, min(60, int(b["backups_keep"] or 5)))
        if "backup_hour" in b:
            s["backup_hour"] = max(0, min(23, int(b["backup_hour"])))
        if "tz_offset_min" in b:
            s["tz_offset_min"] = max(-840, min(840, int(b["tz_offset_min"])))
        STORE.save()
    STORE.prune_backups()
    STORE.log(a["name"], "changed settings")
    h.ok()


@api("GET", "/api/admin/road")
def a_road(h, q):
    require_admin(h)
    st = ROAD.status()
    codes = list(states.STATES.keys())
    ROAD.check_sizes(codes)
    st["states"] = [{"code": c, "name": v[0], "est_mb": v[3], "bytes": ROAD.remote_sizes.get(c),
                     "hills_mb": states.hills_estimate_mb([c])} for c, v in states.STATES.items()]
    st["regions"] = [{"id": r[0], "name": r[1], "states": r[2]} for r in states.REGIONS]
    # 1.2.0: other countries
    for d in st["states"]:
        d["country"] = states.is_country(d["code"])
    st["country_regions"] = [{"id": r[0], "name": r[1], "states": r[2]} for r in states.COUNTRY_REGIONS]
    st["popular"] = states.POPULAR
    st["shortcuts"] = [{"id": r[0], "name": r[1], "states": r[2]} for r in states.SHORTCUTS]
    st["us_codes"] = states.US_CODES
    st["unmatched_maps"] = TILES.unmatched()
    st["map_alias"] = dict(TILES.alias)
    st["installed_maps"] = TILES.state_codes()
    st["settings"] = STORE.settings["road"]
    st["factors"] = {"routing": states.ROUTING_FACTOR, "search": states.SEARCH_FACTOR}
    st["search_version"] = SEARCH.version()
    st["search_version_now"] = searchmod.SEARCH_VERSION
    st["remind"] = remind_info()
    st["fixes_retire"] = sum(1 for f in FIXES.d["approved"] if FIXES.retire_check(f))   # 1.1.0
    h.ok(st)


@api("POST", "/api/admin/road/map_alias")
def a_road_alias(h, q):
    """1.2.0: "This map is for…": tie a map file NOMAD named in an unknown way to a state or country."""
    a = require_admin(h)
    b = h.jbody()
    f = clean_text(b.get("file"), 200)
    need(f and any(x.name == f for x in TILES.files), "That map file isn't there.", 404)
    code = b.get("code")
    with STORE.lock:
        if code in states.STATES:
            TILES.alias[f] = code
        else:
            TILES.alias.pop(f, None)
        STORE.save()
    STORE.log(a["name"], "matched map file %s" % f)
    h.ok({"installed_maps": TILES.state_codes(), "unmatched_maps": TILES.unmatched(), "map_alias": dict(TILES.alias)})


@api("POST", "/api/admin/road/check")
def a_road_check(h, q):
    a = require_admin(h)
    codes = list((ROAD.current or {}).get("states") or STORE.settings["road"].get("states") or [])
    res = ROAD.check_newer(codes)
    with STORE.lock:
        if res.get("ok"):
            _remind_state()["check"] = res
            STORE.save()
    STORE.log(a["name"], "checked for newer road data")
    h.ok({"check": res, "remind": remind_info()})


@api("POST", "/api/admin/road/remind")
def a_road_remind(h, q):
    a = require_admin(h)
    b = h.jbody()
    with STORE.lock:
        r = _remind_state()
        act = b.get("action")
        if act == "later":
            r["snooze_until"] = int(time.time() + MONTH)
        elif act == "dismiss":
            r["dismissed_for"] = r.get("for_id")
        elif act == "undismiss":
            r["dismissed_for"] = None
            r["snooze_until"] = 0
        rs = STORE.settings["road"]
        if "remind_months" in b:
            m = int(b["remind_months"] or 0)
            rs["remind_months"] = m if m in (0, 3, 6, 12) else 6
            r["last_notice"] = 0
        if "auto_check" in b:
            rs["auto_check"] = bool(b["auto_check"])
        STORE.save()
    STORE.log(a["name"], "changed the road data reminder")
    h.ok({"remind": remind_info()})


@api("POST", "/api/admin/road/apply")
def a_road_apply(h, q):
    a = require_admin(h)
    b = h.jbody()
    codes = [c for c in (b.get("states") or []) if c in states.STATES]
    speed = b.get("speed") if b.get("speed") in roaddata.SPEEDS else "auto"
    # Project NOMAD gives apps a memory limit (Edit App › Resource Limits). A build that doesn't fit is
    # stopped by Docker part way.
    dl = sum(ROAD.remote_sizes.get(c) or states.STATES[c][3] * 1024 * 1024 for c in codes)
    plan = roaddata.build_plan(dl, speed)
    if not plan["fits"] and not b.get("force"):
        mi = roaddata.memory_info()
        raise ApiError(409, "This app may use at most %.1f GB of memory, and building road data for these states "
                            "needs about %.0f GB. In Nomad, edit Nomad Navigator and set Resource Limits to %d MB "
                            "memory and %d CPUs, then Save & Restart (or run: %s)." % (
                                plan["limit"] / roaddata.GiB, plan["need"] / roaddata.GiB, mi["recommend_mb"],
                                mi["recommend_cpu"], mi["command"]))
    with STORE.lock:
        STORE.settings["road"] = {"states": codes, "hills": bool(b.get("hills")),
                                  "keep_downloads": bool(b.get("keep_downloads")), "speed": speed}
        STORE.save()
    try:
        ROAD.start_build(codes, bool(b.get("hills")), bool(b.get("keep_downloads")), a["name"],
                         fresh=bool(b.get("fresh")), threads=plan["threads"], speed=speed)
    except ValueError as e:
        raise ApiError(400, str(e))
    STORE.log(a["name"], "started a road-data build (%d states%s)" % (len(codes), ", hills" if b.get("hills") else ""))
    h.ok()


@api("POST", "/api/admin/road/plan")
def a_road_plan(h, q):
    """Memory and threads for the chosen states and build speed (the panel asks while you tick)."""
    require_admin(h)
    b = h.jbody()
    codes = [c for c in (b.get("states") or []) if c in states.STATES]
    dl = sum(ROAD.remote_sizes.get(c) or states.STATES[c][3] * 1024 * 1024 for c in codes)
    plan = roaddata.build_plan(dl, b.get("speed") or "auto")
    plan["download"] = dl
    h.ok(plan)


# ---------- export / import road data (1.0.2) ----------
@api("POST", "/api/admin/road/export")
def a_road_export(h, q):
    a = require_admin(h)
    b = h.jbody()
    try:
        ROAD.start_export(a["name"], bool(b.get("hills")))
    except ValueError as e:
        raise ApiError(400, str(e))
    STORE.log(a["name"], "started a road-data export")
    h.ok()


@api("POST", "/api/admin/road/import")
def a_road_import(h, q):
    a = require_admin(h)
    b = h.jbody()
    try:
        ROAD.start_import(str(b.get("name") or ""), a["name"], b.get("delete_after", True) is not False)
    except ValueError as e:
        raise ApiError(400, str(e))
    STORE.log(a["name"], "started a road-data import (%s)" % clean_text(b.get("name"), 160))
    h.ok()


def _road_file(where, name, kind="road"):
    need(where in ("exports", "imports"), "Not found.", 404)
    need(roaddata.SAFE_NAME.match(name or ""), "That file name isn't allowed. Use letters, numbers, "
                                               "dots, dashes and spaces, ending in .tar.", 400)
    if kind == "topo":
        return os.path.join(topomod.EXPORTS if where == "exports" else topomod.IMPORTS, name)
    return os.path.join(roaddata.EXPORTS if where == "exports" else roaddata.IMPORTS, name)


def _kind(q):
    return "topo" if q.get("kind") == "topo" else "road"


@api("POST", "/api/admin/road/file-delete")
def a_road_file_delete(h, q):
    a = require_admin(h)
    b = h.jbody()
    p = _road_file(b.get("where"), b.get("name"), "topo" if b.get("kind") == "topo" else "road")
    job = ROAD.job or {}
    need(not (job.get("state") == "running" and job.get("file") == b.get("name")),
         "That file is being imported right now.", 409)
    for f in (p, p + ".part"):
        if os.path.exists(f):
            os.remove(f)
    STORE.log(a["name"], "deleted road-data file %s" % b.get("name"))
    h.ok()


@api("GET", "/api/admin/road/export-file")
def a_road_export_file(h, q):
    """Download an export file. Supports Range so a stopped download can continue."""
    require_admin(h)
    p = _road_file("exports", q.get("name"), _kind(q))
    need(os.path.isfile(p), "Not found.", 404)
    h.send_file(p, os.path.basename(p))


UPLOAD_CHUNK = 16 * 1024 * 1024


@api("GET", "/api/admin/road/upload")
def a_road_upload_status(h, q):
    require_admin(h)
    p = _road_file("imports", q.get("name"), _kind(q))
    if os.path.exists(p):
        return h.ok({"size": os.path.getsize(p), "complete": True})
    h.ok({"size": os.path.getsize(p + ".part") if os.path.exists(p + ".part") else 0, "complete": False})


@api("POST", "/api/admin/road/upload")
def a_road_upload(h, q):
    """Resumable upload: the page sends pieces of up to 16 MB with the byte offset they start at."""
    require_admin(h)
    p = _road_file("imports", q.get("name"), _kind(q))
    need(not os.path.exists(p), "A file with this name is already in the imports folder. Delete it first.", 409)
    part = p + ".part"
    have = os.path.getsize(part) if os.path.exists(part) else 0
    try:
        off = int(q.get("offset", "-1"))
        total = int(q.get("total", "0"))
    except ValueError:
        raise ApiError(400, "Bad request.")
    if off != have:
        return h.send(409, {"error": "Out of step.", "size": have})
    if off == 0:
        free = shutil.disk_usage(roaddata.DATA_ROOT).free
        need(total * 1.03 + 512 * 1024 ** 2 < free, "Not enough free space on nomad1 for this file "
             "(%.1f GB needed, %.1f GB free)." % (total / roaddata.GiB, free / roaddata.GiB), 507)
    data = h.body(limit=UPLOAD_CHUNK + 1024)
    with open(part, "ab") as f:
        f.write(data)
    size = have + len(data)
    if total and size >= total:
        need(size == total, "The upload is longer than the file. Delete it and try again.", 400)
        os.replace(part, p)
        return h.ok({"size": size, "complete": True})
    h.ok({"size": size, "complete": False})


@api("POST", "/api/admin/road/cancel")
def a_road_cancel(h, q):
    a = require_admin(h)
    ROAD.cancel()
    STORE.log(a["name"], "cancelled the road-data build")
    h.ok()


@api("POST", "/api/admin/road/remove")
def a_road_remove(h, q):
    require_admin(h)
    b = h.jbody()
    try:
        if b.get("what") == "downloads":
            ROAD.remove_downloads()
        elif b.get("what") == "hills":
            need(not (ROAD.current or {}).get("hills"), "Rebuild without hills first (untick Hills data and "
                                                        "Apply), then remove the hills files.", 400)
            ROAD.remove_hills_files()
    except ValueError as e:
        raise ApiError(400, str(e))
    h.ok()


@api("GET", "/api/admin/road/log")
def a_road_log(h, q):
    require_admin(h)
    try:
        with open(roaddata.LOGF, errors="replace") as f:
            lines = f.readlines()[-300:]
    except OSError:
        lines = []
    h.send(200, "".join(lines), "text/plain; charset=utf-8")


@api("GET", "/api/radio")
def a_radio(h, q):
    p = require_me(h)
    h.ok({"positions": RADIO.visible(p), "status": RADIO.status if p["admin"] else None})


@api("GET", "/api/admin/radio")
def a_radio_get(h, q):
    require_admin(h)
    h.ok({"settings": STORE.settings["radio"], "status": RADIO.status, "url": RADIO.base_url(),
          "count": len(RADIO.positions)})


@api("POST", "/api/admin/radio")
def a_radio_set(h, q):
    a = require_admin(h)
    b = h.jbody()
    with STORE.lock:
        s = STORE.settings["radio"]
        for k in ("enabled",):
            if k in b:
                s[k] = bool(b[k])
        for k, n in (("messages_url", 200), ("key", 200)):
            if k in b:
                s[k] = clean_text(b[k], n)
        if b.get("visible_to") in ("all", "admins", "chosen"):
            s["visible_to"] = b["visible_to"]
        if "chosen" in b:
            s["chosen"] = [x for x in b["chosen"] if x in STORE.d["people"]]
        for k, lo, hi in (("max_age_hours", 1, 720), ("trail_hours", 0, 72)):
            if k in b:
                s[k] = max(lo, min(hi, float(b[k])))
        STORE.save()
    STORE.log(a["name"], "changed radio position settings")
    h.ok()


@api("POST", "/api/admin/radio/test")
def a_radio_test(h, q):
    require_admin(h)
    RADIO.fetch_once()
    h.ok({"status": RADIO.status, "count": len(RADIO.positions)})


@api("GET", "/api/admin/https")
def a_https(h, q):
    require_admin(h)
    h.ok({"info": CERTS.info(), "extra": STORE.settings.get("https_names") or [], "active": SSL_CTX is not None})


@api("POST", "/api/admin/https")
def a_https_set(h, q):
    a = require_admin(h)
    b = h.jbody()
    names = [clean_text(x, 100) for x in (b.get("names") or []) if clean_text(x, 100)]
    for n in names:
        need(re.match(r"^[A-Za-z0-9.\-:]+$", n), "“%s” isn't a valid name or address." % n, 400)
    with STORE.lock:
        STORE.settings["https_names"] = names[:20]
        STORE.save()
    if b.get("new_ca"):
        CERTS.new_ca(names)
    load_ssl()
    STORE.log(a["name"], "changed the HTTPS certificate" + (" (new CA)" if b.get("new_ca") else ""))
    h.ok({"info": CERTS.info()})


@api("GET", "/api/about")
def a_about(h, q):
    p = h.me()
    try:
        with open(CHANGELOG, encoding="utf-8") as f:
            changelog = f.read()
    except OSError:
        changelog = ""
    TILES.refresh()
    h.ok({"versions": versions(), "road": ROAD.current, "search_count": SEARCH.count(),
          "maps": TILES.info(), "changelog": changelog, "https_info": CERTS.info(),
          "admin": bool(p and p["admin"]), "system": system_info()})


def system_info():
    """'This computer' in About: what the app can see, to compare with the System requirements."""
    mi = roaddata.memory_info()
    return {"arch": platform.machine(), "mem_limit": mi["limit"], "host_mem": mi["host"],
            "cpu_limit": mi["cpu_limit"], "cpus": mi["cpus"], "host_cpus": mi["host_cpus"],
            "free_bytes": shutil.disk_usage(roaddata.DATA_ROOT).free}


@api("GET", "/api/local/people")
def a_local_people(h, q):
    need(h.client_address[0] == "127.0.0.1", "Not allowed.")
    h.ok({"people": STORE.people_public()})


@api("POST", "/api/local/reset-pin")
def a_local_reset(h, q):
    need(h.client_address[0] == "127.0.0.1", "Not allowed.")
    b = h.jbody()
    name = clean_text(b.get("name"), 40).lower()
    p = next((x for x in STORE.d["people"].values() if x["name"].lower() == name), None)
    need(p, "Nobody is called that. Use list-people to see the names.", 404)
    try:
        STORE.set_pin(p["id"], clean_text(b.get("pin"), 8), must_change=True)
    except ValueError as e:
        raise ApiError(400, str(e))
    with STORE.lock:
        p["no_pin"] = False
        STORE.fail.pop(p["id"], None)
        STORE.save()
    STORE.log("nomad1 terminal", "reset the PIN of " + p["name"])
    h.ok({"message": "%s's PIN is now the temporary one. They choose a new PIN after signing in." % p["name"]})


# ---------------- background jobs ----------------
# ---------------- 1.0.9: road data age reminder ----------------
MONTH = 30.44 * 86400


def road_age_days():
    cur = ROAD.current or {}
    d = cur.get("osm_date") or ""
    try:
        t = time.mktime(time.strptime(d[:10], "%Y-%m-%d"))
    except Exception:
        t = cur.get("built")
        if not t:
            return None
    return max(0, int((time.time() - t) / 86400))


def _remind_state():
    """The reminder state, reset when new road data is in use (a build or import)."""
    r = STORE.settings["road_remind"]
    cid = (ROAD.current or {}).get("id")
    if r.get("for_id") != cid:
        r.update({"for_id": cid, "snooze_until": 0, "dismissed_for": None, "last_notice": 0, "check_noticed": None})
        if r.get("check") and r["check"].get("have") != (ROAD.current or {}).get("osm_date"):
            r["check"] = None
    return r


def remind_info():
    with STORE.lock:
        r = _remind_state()
        months = int(STORE.settings["road"].get("remind_months", 6) or 0)
        age = road_age_days()
        cid = (ROAD.current or {}).get("id")
        due = bool(cid and months and age is not None and age > months * 30.44)
        return {"months": months, "auto_check": bool(STORE.settings["road"].get("auto_check")), "age_days": age,
                "due": due, "show": due and r.get("dismissed_for") != cid and time.time() >= (r.get("snooze_until") or 0),
                "dismissed": r.get("dismissed_for") == cid, "snooze_until": r.get("snooze_until") or 0,
                "check": r.get("check")}


def _age_text(days):
    if days is None:
        return "of unknown age"
    m = int(days / 30.44)
    return "%d month%s old" % (m, "" if m == 1 else "s") if m >= 1 else "%d day%s old" % (days, "" if days == 1 else "s")


def road_reminder():
    """Hourly: tell the Admins once (then a month later) when the road data is past the reminder age,
    and when an automatic check found newer data."""
    if not ROAD.current or (ROAD.job and ROAD.job.get("state") == "running"):
        return
    info = remind_info()
    with STORE.lock:
        r = _remind_state()
        admins = [p["id"] for p in STORE.d["people"].values() if p.get("admin")]
        changed = False
        if info["show"] and time.time() - (r.get("last_notice") or 0) > MONTH:
            for pid in admins:
                STORE.notify(pid, "🗺 Road data is %s. Consider 🔄 Update road data (⚙ › Admin › Road data)." %
                             _age_text(info["age_days"]), "road", "road")
            r["last_notice"] = int(time.time())
            changed = True
        ck = r.get("check")
        if ck and ck.get("ok") and ck.get("newer_count") and r.get("check_noticed") != ck.get("newest") \
                and r.get("dismissed_for") != r.get("for_id") and time.time() >= (r.get("snooze_until") or 0):
            for pid in admins:
                STORE.notify(pid, "🗺 Newer road data is available: about %s newer for %d state%s. See ⚙ › Admin › Road data." % (
                    _age_text(ck.get("days_newer")).replace(" old", ""), ck["newer_count"], "" if ck["newer_count"] == 1 else "s"),
                    "road", "road")
            r["check_noticed"] = ck.get("newest")
            changed = True
        if changed:
            STORE.save()


def auto_check():
    """Weekly, when turned on: check for newer data (quietly does nothing without internet)."""
    if not STORE.settings["road"].get("auto_check") or not ROAD.current:
        return
    r = STORE.settings["road_remind"]
    if time.time() - (r.get("last_auto_check") or 0) < 7 * 86400:
        return
    r["last_auto_check"] = int(time.time())
    res = ROAD.check_newer(list(ROAD.current.get("states") or []))
    with STORE.lock:
        if res.get("ok"):
            _remind_state()["check"] = res
        else:
            r["last_auto_check"] = int(time.time()) - 6 * 86400   # no internet: try again in a day
        STORE.save()


def nightly():
    last_day = None
    last_hour = None
    while True:
        try:
            off = STORE.settings.get("tz_offset_min")
            lt = time.gmtime(time.time() + off * 60) if off is not None else time.localtime()
            hour = int(STORE.settings.get("backup_hour", 2))
            today = time.strftime("%Y-%m-%d", lt)
            if lt.tm_hour == hour and last_day != today:
                last_day = today
                if STORE.d["people"]:
                    STORE.make_backup("nightly")
                if CERTS.ensure(STORE.settings.get("https_names") or []):
                    load_ssl()
            TILES.refresh()
            hr = int(time.time() // 3600)
            if hr != last_hour:
                last_hour = hr
                auto_check()
                road_reminder()
                if FIXES.queue_count():
                    FIXES.send_queued()
                FIXES.refresh_note_status()
        except Exception:
            traceback.print_exc()
        time.sleep(60)


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 64

    def finish_request(self, request, client_address):
        # Same port for http and https: peek at the first byte (0x16 = TLS handshake).
        try:
            request.settimeout(30)
            first = request.recv(1, socket.MSG_PEEK)
        except Exception:
            return
        if first == b"\x16":
            if not SSL_CTX:
                return
            try:
                request = SSL_CTX.wrap_socket(request, server_side=True)
            except Exception:
                return
        request.settimeout(120)
        try:
            super().finish_request(request, client_address)
        finally:
            try:
                request.close()
            except Exception:
                pass

    def handle_error(self, request, client_address):
        pass


def main():
    load_ssl()
    threading.Thread(target=nightly, daemon=True).start()
    srv = Server(("", PORT), Handler)
    print("%s %s listening on port %d (http and https; data in %s; maps in %s)" % (
        APP_NAME, APP_VERSION, PORT, DATA_ROOT, MAPS_DIR), flush=True)
    if not os.path.isdir(MAPS_DIR):
        print("Note: the maps folder %s isn't there. See the directions (Step 4)." % MAPS_DIR, flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
