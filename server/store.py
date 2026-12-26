"""Data store for people, sessions, places, routes, folders, notices and settings.

Everything lives in /app/data/navigator.json, saved atomically (temp file + rename).
A revision counter + condition variable lets pages long-poll for changes."""
import copy
import hashlib
import hmac
import io
import json
import os
import secrets
import shutil
import threading
import time
import zipfile

DATA_ROOT = os.environ.get("NN_DATA", "/app")
DATA_DIR = os.path.join(DATA_ROOT, "data")
DATA_FILE = os.path.join(DATA_DIR, "navigator.json")
BACKUP_DIR = os.path.join(DATA_ROOT, "backups")
TONE_DIR = os.path.join(DATA_ROOT, "tones")

COLORS = ["#2f80ed", "#eb5757", "#27ae60", "#f2994a", "#9b51e0", "#00a3a3", "#e84393", "#795548"]

DEFAULT_SETTINGS = {
    "guest_allowed": True,
    "auto_signout_min": 0,
    "pins_off_all": False,
    "keep_admin_pin": True,
    "backups_keep": 5,
    "backup_hour": 2,
    "tz_offset_min": None,
    "radio": {
        "enabled": False,
        "messages_url": "auto",
        "key": "",
        "visible_to": "all",       # all | admins | chosen
        "chosen": [],
        "max_age_hours": 24,
        "trail_hours": 3,
    },
    "road": {
        "states": [],
        "hills": False,
        "keep_downloads": False,
        "map_alias": {},
        "remind_months": 6,
        "auto_check": False,
    },
    # 1.0.9: road data age reminder and "check for newer data" (kept in backups)
    "road_remind": {"snooze_until": 0, "dismissed_for": None, "last_notice": 0, "last_auto_check": 0,
                    "check": None, "check_noticed": None},
    "https_names": [],
}

DEFAULT_PREFS = {
    "units": "mi",
    "units_set": False,        # 1.2.0: True once the person chose miles or km themselves
    "dir_lang": "en-US",       # 1.2.0: language of written and spoken directions
    "map_style": "auto",
    "voice": True,
    "voice_name": "",
    "voice_rate": 1.0,
    "tones": {"turn": "chime", "arrive": "bell", "notice": "ping", "reroute": "double"},
    "tone_volume": 0.8,
    "location_source": "browser",
    "usb_baud": 9600,
    "mode": "car",
    "cats_on": [], "cat_folded": False, "labels": True, "list_zoom": "keep", "label_size": "m", "label_box": False,
    "layers": {"base": "std", "contours": False, "relief": False, "strength": 0.6, "spacing": 40,
               "terrain": False},
    "parks": {"types": ["np", "sp"], "need": [], "acts": [], "unknown": False, "unnamed": False,
              "sort": "near", "state": "here", "camp_who": "all"},
    "avoid": {"highways": False, "tolls": False, "ferries": False, "unpaved": False},
    "vehicle": {"height_ft": 11.5, "width_ft": 8.5, "length_ft": 40, "weight_lb": 26000},
    "hills": 0.5,
    "hide_my_radio": False,
    "keep_screen_on": True,
}


def now():
    return int(time.time())


def new_id(prefix=""):
    return prefix + secrets.token_hex(6)


def hash_pin(pin, salt=None):
    salt = salt or secrets.token_hex(8)
    h = hashlib.pbkdf2_hmac("sha256", pin.encode(), salt.encode(), 120000).hex()
    return h, salt


def check_pin(person, pin):
    if not person.get("pin_hash"):
        return False
    h, _ = hash_pin(pin, person["salt"])
    return hmac.compare_digest(h, person["pin_hash"])


def deep_merge(base, extra):
    out = copy.deepcopy(base)
    for k, v in (extra or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


class Store:
    def __init__(self):
        os.makedirs(DATA_DIR, exist_ok=True)
        os.makedirs(BACKUP_DIR, exist_ok=True)
        os.makedirs(TONE_DIR, exist_ok=True)
        self.lock = threading.RLock()
        self.cond = threading.Condition(self.lock)
        self.d = self._load()
        self.fail = {}  # pid -> (count, until)

    # ---------- load / save ----------
    def _empty(self):
        return {"format": 1, "rev": 1, "settings": copy.deepcopy(DEFAULT_SETTINGS), "people": {},
                "sessions": {}, "folders": {}, "places": {}, "routes": {}, "recents": {},
                "notices": {}, "tones": {}, "log": []}

    def _load(self):
        if os.path.exists(DATA_FILE):
            try:
                with open(DATA_FILE, encoding="utf-8") as f:
                    d = json.load(f)
            except Exception:
                broken = DATA_FILE + ".broken-" + time.strftime("%Y%m%d-%H%M%S")
                shutil.copy(DATA_FILE, broken)
                d = self._empty()
        else:
            d = self._empty()
        base = self._empty()
        for k, v in base.items():
            d.setdefault(k, v)
        d["settings"] = deep_merge(DEFAULT_SETTINGS, d.get("settings"))
        for p in d["people"].values():
            p["prefs"] = deep_merge(DEFAULT_PREFS, p.get("prefs"))
        return d

    def save(self, bump=True):
        with self.lock:
            if bump:
                self.d["rev"] += 1
            tmp = DATA_FILE + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(self.d, f, separators=(",", ":"))
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp, DATA_FILE)
            self.cond.notify_all()

    def wait(self, rev, timeout=25):
        with self.cond:
            if self.d["rev"] > rev:
                return self.d["rev"]
            self.cond.wait(timeout)
            return self.d["rev"]

    def log(self, who, text):
        with self.lock:
            self.d["log"].append({"t": now(), "who": who, "text": text})
            self.d["log"] = self.d["log"][-300:]

    # ---------- people ----------
    @property
    def settings(self):
        return self.d["settings"]

    def people_public(self):
        out = []
        for p in sorted(self.d["people"].values(), key=lambda p: p["name"].lower()):
            out.append({"id": p["id"], "name": p["name"], "color": p["color"], "admin": p["admin"],
                        "no_pin": p.get("no_pin", False), "needs_pin": self.needs_pin(p),
                        "has_pin": bool(p.get("pin_hash")), "must_change": p.get("must_change", False)})
        return out

    def needs_pin(self, p):
        if p.get("no_pin"):
            return False
        s = self.settings
        if s["pins_off_all"]:
            return bool(p["admin"] and s["keep_admin_pin"])
        return True

    def add_person(self, name, color=None, admin=False, pin=None, no_pin=False, must_change=False):
        with self.lock:
            name = name.strip()[:40]
            if not name:
                raise ValueError("Type a name.")
            if any(p["name"].lower() == name.lower() for p in self.d["people"].values()):
                raise ValueError("Someone already has that name.")
            pid = new_id("p")
            p = {"id": pid, "name": name, "color": color or COLORS[len(self.d["people"]) % len(COLORS)],
                 "admin": bool(admin), "no_pin": bool(no_pin), "created": now(),
                 "prefs": dict(copy.deepcopy(DEFAULT_PREFS), units=self.settings.get("default_units") or "mi"),
                 "pin_hash": "", "salt": "",
                 "must_change": bool(must_change)}
            if pin:
                p["pin_hash"], p["salt"] = hash_pin(pin)
            self.d["people"][pid] = p
            self.save()
            return p

    def set_pin(self, pid, pin, must_change=False):
        if not (pin.isdigit() and 4 <= len(pin) <= 8):
            raise ValueError("A PIN is 4 to 8 digits.")
        with self.lock:
            p = self.d["people"][pid]
            p["pin_hash"], p["salt"] = hash_pin(pin)
            p["must_change"] = must_change
            self.save()

    def try_pin(self, pid, pin):
        cnt, until = self.fail.get(pid, (0, 0))
        if until > time.time():
            return "wait", int(until - time.time()) + 1
        p = self.d["people"].get(pid)
        if p and check_pin(p, pin):
            self.fail.pop(pid, None)
            return "ok", 0
        cnt += 1
        if cnt >= 5:
            self.fail[pid] = (0, time.time() + 60)
            return "wait", 60
        self.fail[pid] = (cnt, 0)
        return "bad", 5 - cnt

    def delete_person(self, pid):
        with self.lock:
            p = self.d["people"].pop(pid, None)
            if not p:
                return
            for t, s in list(self.d["sessions"].items()):
                if s["pid"] == pid:
                    del self.d["sessions"][t]
            for coll in ("places", "routes"):
                for k, v in list(self.d[coll].items()):
                    if v["owner"] == pid:
                        del self.d[coll][k]
            for k, f in list(self.d["folders"].items()):
                if f["owner"] == pid:
                    # hand shared folders to the first editor, otherwise remove
                    editors = [m for m, r in f["members"].items() if r == "edit" and m in self.d["people"]]
                    if editors:
                        f["owner"] = editors[0]
                        f["members"].pop(editors[0], None)
                        for coll in ("places", "routes"):
                            for v in self.d[coll].values():
                                if v.get("folder") == k:
                                    v["owner"] = f["owner"]
                    else:
                        del self.d["folders"][k]
                        for coll in ("places", "routes"):
                            for kk, v in list(self.d[coll].items()):
                                if v.get("folder") == k:
                                    del self.d[coll][kk]
                f2 = self.d["folders"].get(k)
                if f2:
                    f2["members"].pop(pid, None)
            for tid, t in list(self.d["tones"].items()):
                if t["owner"] == pid:
                    self._remove_tone_file(t)
                    del self.d["tones"][tid]
            self.d["recents"].pop(pid, None)
            self.d["notices"].pop(pid, None)
            self.save()

    # ---------- sessions ----------
    def new_session(self, pid):
        with self.lock:
            tok = secrets.token_urlsafe(24)
            self.d["sessions"][tok] = {"pid": pid, "created": now(), "seen": now()}
            # keep at most 200 sessions
            if len(self.d["sessions"]) > 200:
                for k, _ in sorted(self.d["sessions"].items(), key=lambda kv: kv[1]["seen"])[:50]:
                    del self.d["sessions"][k]
            self.save(bump=False)
            return tok

    def session_person(self, tok):
        if not tok:
            return None
        s = self.d["sessions"].get(tok)
        if not s:
            return None
        lim = self.settings.get("auto_signout_min") or 0
        if lim and now() - s["seen"] > lim * 60:
            with self.lock:
                self.d["sessions"].pop(tok, None)
                self.save(bump=False)
            return None
        p = self.d["people"].get(s["pid"])
        if not p:
            return None
        if now() - s["seen"] > 60:
            s["seen"] = now()
        return p

    def end_session(self, tok):
        with self.lock:
            if self.d["sessions"].pop(tok, None):
                self.save(bump=False)

    # ---------- access ----------
    def folder_role(self, pid, fid):
        if not fid:
            return None
        f = self.d["folders"].get(fid)
        if not f:
            return None
        if f["owner"] == pid:
            return "owner"
        return f["members"].get(pid)

    def can_view(self, pid, item):
        if item["owner"] == pid and not item.get("folder"):
            return True
        if item.get("folder"):
            return self.folder_role(pid, item["folder"]) is not None
        return False

    def can_edit(self, pid, item):
        if item.get("folder"):
            return self.folder_role(pid, item["folder"]) in ("owner", "edit")
        return item["owner"] == pid

    def view_for(self, pid):
        folders = []
        for f in self.d["folders"].values():
            role = self.folder_role(pid, f["id"])
            if role:
                ff = dict(f)
                ff["role"] = role
                ff["owner_name"] = self.d["people"].get(f["owner"], {}).get("name", "?")
                folders.append(ff)
        places = [x for x in self.d["places"].values() if self.can_view(pid, x)]
        routes = [x for x in self.d["routes"].values() if self.can_view(pid, x)]
        tones = [{"id": t["id"], "name": t["name"], "size": t["size"]}
                 for t in self.d["tones"].values() if t["owner"] == pid]
        return {"folders": folders, "places": places, "routes": routes,
                "recents": self.d["recents"].get(pid, []), "notices": self.d["notices"].get(pid, []),
                "tones": tones}

    def notify(self, pid, text, kind="info", ref=None):
        with self.lock:
            lst = self.d["notices"].setdefault(pid, [])
            lst.insert(0, {"id": new_id("n"), "t": now(), "text": text, "kind": kind, "ref": ref, "read": False})
            del lst[50:]

    # ---------- tones ----------
    def _remove_tone_file(self, t):
        try:
            os.remove(os.path.join(TONE_DIR, t["file"]))
        except OSError:
            pass

    # ---------- backups ----------
    def backup_bytes(self, include_sessions=False):
        with self.lock:
            d = copy.deepcopy(self.d)
        if not include_sessions:
            d["sessions"] = {}
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("navigator.json", json.dumps(d))
            z.writestr("README.txt", "Nomad Navigator full backup. Restore it in Settings > Admin > Backups.\n")
            for t in d["tones"].values():
                p = os.path.join(TONE_DIR, t["file"])
                if os.path.exists(p):
                    z.write(p, "tones/" + t["file"])
        return buf.getvalue()

    def make_backup(self, reason="auto"):
        name = "navigator-%s-%s.zip" % (time.strftime("%Y%m%d-%H%M%S"), reason)
        data = self.backup_bytes()
        with open(os.path.join(BACKUP_DIR, name), "wb") as f:
            f.write(data)
        self.prune_backups()
        return name

    def list_backups(self):
        out = []
        for n in sorted(os.listdir(BACKUP_DIR), reverse=True):
            if n.endswith(".zip"):
                st = os.stat(os.path.join(BACKUP_DIR, n))
                out.append({"name": n, "size": st.st_size, "time": int(st.st_mtime)})
        return out

    def prune_backups(self):
        keep = max(1, int(self.settings.get("backups_keep") or 5))
        for b in self.list_backups()[keep:]:
            try:
                os.remove(os.path.join(BACKUP_DIR, b["name"]))
            except OSError:
                pass

    def restore_bytes(self, data):
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            if "navigator.json" not in z.namelist():
                raise ValueError("That file isn't a Nomad Navigator backup.")
            d = json.loads(z.read("navigator.json"))
            if "people" not in d or "places" not in d:
                raise ValueError("That file isn't a Nomad Navigator backup.")
            self.make_backup("before-restore")
            with self.lock:
                keep_sessions = self.d["sessions"]
                for n in os.listdir(TONE_DIR):
                    try:
                        os.remove(os.path.join(TONE_DIR, n))
                    except OSError:
                        pass
                for n in z.namelist():
                    if n.startswith("tones/") and not n.endswith("/"):
                        base = os.path.basename(n)
                        with open(os.path.join(TONE_DIR, base), "wb") as f:
                            f.write(z.read(n))
                rev = self.d["rev"]
                self.d = d
                base = self._empty()
                for k, v in base.items():
                    self.d.setdefault(k, v)
                self.d["settings"] = deep_merge(DEFAULT_SETTINGS, self.d.get("settings"))
                for p in self.d["people"].values():
                    p["prefs"] = deep_merge(DEFAULT_PREFS, p.get("prefs"))
                self.d["sessions"] = {t: s for t, s in keep_sessions.items() if s["pid"] in self.d["people"]}
                self.d["rev"] = max(rev, self.d.get("rev", 1)) + 1
                self.save()
