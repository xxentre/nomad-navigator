"""1.1.0: place fixes — suggestions from anyone signed in, approved by an Admin, applied on top of
OpenStreetMap everywhere (search, categories, parks, cards), kept through road data updates.
Optionally sent to OpenStreetMap as public Notes.

Fixes are kept in the main data file (STORE.d["fixes"]), so Full Backup / Restore includes them.
A fix is tied to the OpenStreetMap object (the search db's `osm` column, stable across builds), with
its name and position kept as a fallback and for "retire" checks.
"""
import json
import math
import os
import threading
import time
import urllib.parse
import urllib.request

import search as searchmod

OSM_API = os.environ.get("NN_OSM_API") or "https://api.openstreetmap.org"
UA = "NomadNavigator/1.1 (+offline home server)"

KINDS = ("hide", "edit", "move", "recat", "add")
DETAIL_KEYS = ("name", "address", "phone", "hours", "website")
CAMP_WHO = ("pub", "priv", "unk")
# what an added or re-categorised place is filed as (the first tag of each category)
CAT_TAG = {c: tags[0] for c, tags in searchmod.CATEGORIES.items()}
CAT_TAG["other"] = "other=place"
CAT_NAME = {"gas": "gas station", "food": "restaurant", "grocery": "grocery store", "hospital": "hospital or clinic",
            "pharmacy": "pharmacy", "lodging": "hotel or motel", "camp": "campground", "water": "drinking water",
            "parking": "parking", "rest": "rest area", "other": "place"}


def tag_to_cat(tag):
    for c, tags in searchmod.CATEGORIES.items():
        if tag in tags:
            return c
    return "other"


def km(a_lat, a_lon, b_lat, b_lon):
    return searchmod.haversine_km(a_lat, a_lon, b_lat, b_lon)


def _clean(s, n=200):
    s = "" if s is None else str(s)
    s = "".join(ch for ch in s if ch >= " " or ch == "\n").strip()
    return s[:n]


class Fixes:
    def __init__(self, store, search):
        self.store = store
        self.search = search
        self.lock = threading.RLock()
        self._idx = None
        self._idx_rev = None
        self.sending = False

    # ---------------- data ----------------
    @property
    def d(self):
        f = self.store.d.setdefault("fixes", {})
        f.setdefault("seq", 0)
        f.setdefault("pending", [])
        f.setdefault("approved", [])
        f.setdefault("rejected", [])
        f.setdefault("settings", {"send_notes": False})
        f["settings"].setdefault("send_notes", False)
        return f

    def _next_id(self):
        self.d["seq"] += 1
        return "fx%d" % self.d["seq"]

    def _changed(self):
        self._idx = None
        self.store.save()

    def find(self, fid, lists=("pending", "approved")):
        for ln in lists:
            for f in self.d[ln]:
                if f["id"] == fid:
                    return ln, f
        return None, None

    # ---------------- index of approved fixes ----------------
    def index(self):
        src = (id(self.d["approved"]), len(self.d["approved"]))
        if self._idx_rev != src:      # e.g. after a Full Restore swapped the data in
            self._idx = None
        if self._idx is None:
            self._idx_rev = src
            by_osm, adds, recat = {}, [], []
            for f in self.d["approved"]:
                if f["kind"] == "add":
                    adds.append(f)
                    continue
                o = (f.get("target") or {}).get("osm")
                if o is not None:
                    by_osm[int(o)] = f
                if f["kind"] in ("recat", "edit") and ((f.get("changes") or {}).get("cat") or (f.get("changes") or {}).get("name")):
                    recat.append(f)         # moved to another category, or renamed: may join other lists
            self._idx = {"osm": by_osm, "adds": adds, "recat": recat}
        return self._idx

    def _osm_of(self, ids):
        """search db row id -> osm id, for one batch of results."""
        ids = [int(i) for i in ids if isinstance(i, int) and i > 0]
        if not ids:
            return {}
        db = self.search._db()
        if not db:
            return {}
        out = {}
        for i in range(0, len(ids), 900):
            chunk = ids[i:i + 900]
            for rid, osm in db.execute("SELECT id, osm FROM places WHERE id IN (%s)" % ",".join("?" * len(chunk)), chunk):
                out[rid] = osm
        return out

    def osm_for_id(self, pid):
        return self._osm_of([pid]).get(pid)

    # ---------------- applying fixes ----------------
    @staticmethod
    def _mark(f):
        return {"id": f["id"], "by": (f.get("approved_by") or f.get("by") or {}).get("name"),
                "t": f.get("approved_t") or f.get("t"), "kind": f["kind"]}

    def _patch(self, d, f):
        """Apply one approved fix to a result dict (returns None when the fix hides it)."""
        if f["kind"] == "hide":
            return None
        ch = f.get("changes") or {}
        d = dict(d)
        if ch.get("name"):
            d["name"] = ch["name"]
        if ch.get("address"):
            d["line2"] = ch["address"]
        if ch.get("lat") is not None and ch.get("lon") is not None:
            d["lat"], d["lon"] = ch["lat"], ch["lon"]
        if ch.get("cat"):
            d["cat"] = CAT_TAG.get(ch["cat"], d.get("cat"))
        extra = {k: ch[k] for k in ("phone", "hours", "website") if ch.get(k)}
        camp = ch.get("camp") or {}
        if extra or camp:
            info = dict(d.get("info") or {})
            info.update(extra)
            if camp.get("who") in CAMP_WHO:
                info["who"] = camp["who"]
                d["who"] = camp["who"]
            if camp.get("fee") in ("yes", "no"):
                info["fee"] = camp["fee"]
            for a in ("water", "toilets", "shower", "power", "dump"):
                if camp.get(a) in ("yes", "no"):
                    info[a] = camp[a]
            d["info"] = info
            d["fixinfo"] = extra
        d["fix"] = self._mark(f)
        return d

    def _added_item(self, f, clat=None, clon=None):
        ch = f.get("changes") or {}
        d = {"id": -int(f["id"][2:]), "kind": searchmod.KIND_POI, "cat": CAT_TAG.get(ch.get("cat") or "other"),
             "name": ch.get("name") or "Place", "line2": ch.get("address") or "",
             "lat": ch["lat"], "lon": ch["lon"], "added": True}
        if clat is not None:
            d["km"] = round(km(clat, clon, d["lat"], d["lon"]), 2)
        extra = {k: ch[k] for k in ("phone", "hours", "website") if ch.get(k)}
        camp = ch.get("camp") or {}
        if extra or camp:
            info = dict(extra)
            if camp.get("who") in CAMP_WHO:
                info["who"] = d["who"] = camp["who"]
            for a in ("fee", "water", "toilets", "shower", "power", "dump"):
                if camp.get(a) in ("yes", "no"):
                    info[a] = camp[a]
            d["info"] = info
            d["fixinfo"] = extra
        d["fix"] = self._mark(f)
        return d

    def apply(self, items, clat=None, clon=None, cat=None, bbox=None, q=None, limit=None, parks=False):
        """Hide / patch / add on one list of results. `cat` (a category button), `bbox` (w,s,e,n) and `q`
        (search text) decide which added places join the list."""
        if not self.d["approved"] or items is None:
            return items
        idx = self.index()
        osm = self._osm_of([d.get("id") for d in items])
        tags = searchmod.CATEGORIES.get(cat) if cat else None
        out, seen = [], set()
        for d in items:
            o = osm.get(d.get("id"))
            f = idx["osm"].get(o) if o is not None else None
            if f:
                d = self._patch(d, f)
                if d is None:
                    continue
                seen.add(f["id"])
                if tags and d.get("cat") not in tags and not parks:
                    continue        # moved to another category
            if d.get("lat") is not None and clat is not None and "km" in d:
                d["km"] = round(km(clat, clon, d["lat"], d["lon"]), 2)
            out.append(d)
        if parks:
            return out
        # added places, and places moved into this category from another one
        extra = []
        cand = list(idx["adds"]) + [f for f in idx["recat"] if f["id"] not in seen]
        for f in cand:
            ch = f.get("changes") or {}
            if f["kind"] == "add":
                it = self._added_item(f, clat, clon)
            else:
                t = f.get("target") or {}
                if t.get("lat") is None or (tags is not None and not ch.get("cat")) or (q and not ch.get("name")):
                    continue
                base = {"id": t.get("id") or 0, "kind": searchmod.KIND_POI, "cat": t.get("cat"),
                        "name": t.get("name") or "", "line2": t.get("line2") or "", "lat": t["lat"], "lon": t["lon"]}
                it = self._patch(base, f)
                if clat is not None:
                    it["km"] = round(km(clat, clon, it["lat"], it["lon"]), 2)
            if tags is not None:
                if it.get("cat") not in tags:
                    continue
            elif q:
                fq = searchmod.fold(q)
                if fq not in searchmod.fold(it["name"]) and fq not in searchmod.fold(it.get("line2") or ""):
                    continue
            else:
                continue
            if bbox:
                if not (bbox[1] <= it["lat"] <= bbox[3] and bbox[0] <= it["lon"] <= bbox[2]):
                    continue
            elif clat is not None and it.get("km", 0) > (150 if tags else 400):
                continue
            extra.append(it)
        if extra:
            out = out + extra
            if clat is not None and all("km" in d for d in out) and (tags is not None):
                out.sort(key=lambda d: d["km"])
        if limit:
            out = out[:limit]
        return out

    def apply_one(self, d):
        """A single place (the card)."""
        if not d:
            return d
        r = self.apply([d], parks=True)
        if r:
            return r[0]
        h = dict(d)
        f = self.index()["osm"].get(self.osm_for_id(d.get("id")))
        h["hidden"] = True
        if f:
            h["fix"] = self._mark(f)
        return h

    def added_place(self, neg_id):
        fid = "fx%d" % (-neg_id)
        ln, f = self.find(fid, ("approved",))
        return self._added_item(f) if f and f["kind"] == "add" else None

    # ---------------- suggesting ----------------
    def clean_changes(self, kind, ch):
        ch = ch or {}
        out = {}
        for k in DETAIL_KEYS:
            if ch.get(k):
                out[k] = _clean(ch[k], 300 if k == "website" else 160)
        if kind in ("move", "add") or ch.get("lat") is not None:
            try:
                la, lo = float(ch["lat"]), float(ch["lon"])
                if -90 <= la <= 90 and -180 <= lo <= 180:
                    out["lat"], out["lon"] = round(la, 6), round(lo, 6)
            except (KeyError, TypeError, ValueError):
                pass
        if ch.get("cat") in CAT_TAG:
            out["cat"] = ch["cat"]
        camp = ch.get("camp") or {}
        cc = {}
        if camp.get("who") in CAMP_WHO:
            cc["who"] = camp["who"]
        for a in ("fee", "water", "toilets", "shower", "power", "dump"):
            if camp.get(a) in ("yes", "no"):
                cc[a] = camp[a]
        if cc:
            out["camp"] = cc
        return out

    def suggest(self, person, body):
        kind = body.get("kind")
        if kind not in KINDS:
            raise ValueError("Choose what's wrong.")
        ch = self.clean_changes(kind, body.get("changes"))
        t = body.get("target") or {}
        target = None
        if kind != "add":
            try:
                pid = int(t.get("id") or 0)
            except (TypeError, ValueError):
                pid = 0
            if pid > 0:
                osm = self.osm_for_id(pid)
                row = self.search.place(pid) or {}
            else:
                osm, row = None, {}
            if osm is None and not (t.get("lat") is not None and t.get("name")):
                raise ValueError("This place can't be fixed here. Save it as your own place instead.")
            target = {"osm": osm, "id": pid or None, "name": _clean(row.get("name") or t.get("name"), 160),
                      "line2": _clean(row.get("line2") or t.get("line2"), 200), "cat": row.get("cat") or t.get("cat"),
                      "lat": row.get("lat", t.get("lat")), "lon": row.get("lon", t.get("lon"))}
            if row.get("info"):
                target["info"] = {k: v for k, v in row["info"].items() if k in ("who", "fee", "phone", "hours", "website")}
        if kind == "edit" and not any(k in ch for k in DETAIL_KEYS + ("camp",)):
            raise ValueError("Change at least one detail.")
        if kind == "move" and "lat" not in ch:
            raise ValueError("Drag the pin to where it really is.")
        if kind == "recat" and "cat" not in ch:
            raise ValueError("Choose the right category.")
        if kind == "add":
            if not ch.get("name"):
                raise ValueError("Type the place's name.")
            if "lat" not in ch:
                raise ValueError("The place needs a position.")
            ch.setdefault("cat", "other")
        f = {"id": self._next_id(), "kind": kind, "target": target, "changes": ch,
             "note": _clean(body.get("note"), 500), "by": {"id": person["id"], "name": person["name"]},
             "t": int(time.time()), "state": "pending"}
        with self.lock:
            if person.get("admin") and body.get("approve_now"):
                self._approve(f, person, send_note=body.get("send_note"))
                self.d["approved"].append(f)
            else:
                self.d["pending"].append(f)
            self._changed()
        return f

    # ---------------- Admin decisions ----------------
    def _approve(self, f, admin, send_note=None, note_text=None):
        f["state"] = "approved"
        f["approved_by"] = {"id": admin["id"], "name": admin["name"]}
        f["approved_t"] = int(time.time())
        want = self.d["settings"]["send_notes"] if send_note is None else bool(send_note)
        if want:
            f["osm_note"] = {"state": "queued", "text": _clean(note_text, 1800) or self.note_text(f), "t": int(time.time())}

    def approve(self, fid, admin, changes=None, send_note=None, note_text=None):
        with self.lock:
            ln, f = self.find(fid, ("pending",))
            if not f:
                raise KeyError(fid)
            if changes is not None:
                f["changes"] = self.clean_changes(f["kind"], changes)
            self.d["pending"].remove(f)
            # one approved fix per place: a newer one replaces the older
            o = (f.get("target") or {}).get("osm")
            if o is not None:
                self.d["approved"] = [x for x in self.d["approved"] if (x.get("target") or {}).get("osm") != o]
            self._approve(f, admin, send_note, note_text)
            self.d["approved"].append(f)
            self._changed()
            return f

    def reject(self, fid, admin, reason=""):
        with self.lock:
            ln, f = self.find(fid, ("pending",))
            if not f:
                raise KeyError(fid)
            self.d["pending"].remove(f)
            f["state"] = "rejected"
            f["rejected_by"] = {"id": admin["id"], "name": admin["name"]}
            f["rejected_t"] = int(time.time())
            f["reason"] = _clean(reason, 300)
            self.d["rejected"].insert(0, f)
            del self.d["rejected"][50:]
            self._changed()
            return f

    def undo(self, fid):
        with self.lock:
            ln, f = self.find(fid, ("approved",))
            if not f:
                raise KeyError(fid)
            self.d["approved"].remove(f)
            self._changed()
            return f

    def edit_approved(self, fid, changes, note=None):
        with self.lock:
            ln, f = self.find(fid, ("approved",))
            if not f:
                raise KeyError(fid)
            f["changes"] = self.clean_changes(f["kind"], changes)
            if note is not None:
                f["note"] = _clean(note, 500)
            f["edited_t"] = int(time.time())
            self._changed()
            return f

    def retire(self, ids):
        with self.lock:
            n = len(self.d["approved"])
            self.d["approved"] = [f for f in self.d["approved"] if f["id"] not in ids]
            self._changed()
            return n - len(self.d["approved"])

    # ---------------- has OpenStreetMap caught up? ----------------
    def retire_check(self, f):
        """Why this fix may no longer be needed after a road data update (or None)."""
        db = self.search._db()
        if not db:
            return None
        ch = f.get("changes") or {}
        t = f.get("target") or {}
        o = t.get("osm")
        if f["kind"] == "add":
            if ch.get("lat") is None:
                return None
            cy, cx = math.floor(ch["lat"] * 50), math.floor(ch["lon"] * 50)
            cells = [(cy + dy + 5000) * 20000 + (cx + dx + 10000) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
            nm = searchmod.fold(ch.get("name") or "")
            for name, la, lo in db.execute("SELECT name, lat, lon FROM places WHERE cell IN (%s)" % ",".join("?" * 9), cells):
                if name and km(la, lo, ch["lat"], ch["lon"]) < 0.15 and (nm in searchmod.fold(name) or searchmod.fold(name) in nm):
                    return "OpenStreetMap now has “%s” here." % name
            return None
        if o is None:
            return None
        r = db.execute("SELECT name, cat, lat, lon FROM places WHERE osm=?", (o,)).fetchone()
        if not r:
            return "OpenStreetMap no longer has this place." if f["kind"] == "hide" else \
                "OpenStreetMap no longer has this place, so the fix has nothing to change."
        name, cat, la, lo = r
        if f["kind"] == "edit" and ch.get("name") and searchmod.fold(name or "") == searchmod.fold(ch["name"]) \
                and not any(ch.get(k) for k in ("address", "phone", "hours", "website", "camp")):
            return "OpenStreetMap now has the same name."
        if f["kind"] == "move" and ch.get("lat") is not None and km(la, lo, ch["lat"], ch["lon"]) < 0.03:
            return "OpenStreetMap now has it in the same spot."
        if f["kind"] == "recat" and ch.get("cat") and cat in searchmod.CATEGORIES.get(ch["cat"], []):
            return "OpenStreetMap now has the same category."
        return None

    # ---------------- OpenStreetMap Notes ----------------
    def note_text(self, f):
        t = f.get("target") or {}
        ch = f.get("changes") or {}
        what = CAT_NAME.get(tag_to_cat(t.get("cat") or ""), "place") if t else ""
        nm = t.get("name") or "This " + (what or "place")
        if f["kind"] == "hide":
            s = "“%s” (%s) here seems to be gone or closed." % (nm, what)
        elif f["kind"] == "edit":
            parts = []
            if ch.get("name"):
                parts.append("the name should be “%s”" % ch["name"])
            for k, lab in (("address", "address"), ("phone", "phone"), ("hours", "opening hours"), ("website", "website")):
                if ch.get(k):
                    parts.append("%s: %s" % (lab, ch[k]))
            camp = ch.get("camp") or {}
            if camp.get("who"):
                parts.append({"pub": "it's a public campground", "priv": "it's a private campground", "unk": ""}[camp["who"]])
            if camp.get("fee"):
                parts.append("fee: " + camp["fee"])
            for a in ("water", "toilets", "shower", "power", "dump"):
                if camp.get(a):
                    parts.append("%s: %s" % ({"dump": "dump station"}.get(a, a), camp[a]))
            s = "“%s”: %s." % (nm, "; ".join(p for p in parts if p))
        elif f["kind"] == "move":
            s = "“%s” is really at %.6f, %.6f, not where the map shows it." % (nm, ch.get("lat", 0), ch.get("lon", 0))
        elif f["kind"] == "recat":
            s = "“%s” is a %s, not a %s." % (nm, CAT_NAME.get(ch.get("cat"), "place"), what)
        else:
            s = "Missing from the map: “%s” (%s) is here." % (ch.get("name"), CAT_NAME.get(ch.get("cat"), "place"))
            extra = [("address", ch.get("address")), ("phone", ch.get("phone")), ("opening hours", ch.get("hours"))]
            extra = ["%s: %s" % (k, v) for k, v in extra if v]
            if extra:
                s += " " + "; ".join(extra) + "."
        if f.get("note"):
            n = f["note"].strip()
            n = n[:1].upper() + n[1:]
            s += " " + n + ("" if n[-1:] in ".!?" else ".")
        return s + "\n\n(Reported with Nomad Navigator, an offline map app.)"

    def note_point(self, f):
        ch = f.get("changes") or {}
        t = f.get("target") or {}
        if f["kind"] in ("add", "move") and ch.get("lat") is not None:
            return ch["lat"], ch["lon"]
        return t.get("lat"), t.get("lon")

    def queue_count(self):
        return sum(1 for f in self.d["approved"] if (f.get("osm_note") or {}).get("state") in ("queued", "failed"))

    def send_queued(self):
        """Send waiting Notes (stops at the first network problem: no internet, try again later)."""
        if self.sending:
            return {"sent": 0, "error": "busy"}
        self.sending = True
        sent, err = 0, None
        try:
            for f in list(self.d["approved"]):
                n = f.get("osm_note") or {}
                if n.get("state") not in ("queued", "failed"):
                    continue
                la, lo = self.note_point(f)
                if la is None:
                    n.update(state="failed", error="no position")
                    continue
                data = urllib.parse.urlencode({"lat": "%.6f" % la, "lon": "%.6f" % lo, "text": n["text"]}).encode()
                try:
                    req = urllib.request.Request(OSM_API + "/api/0.6/notes.json", data=data, method="POST",
                                                 headers={"User-Agent": UA})
                    with urllib.request.urlopen(req, timeout=15) as r:
                        j = json.loads(r.read().decode("utf-8"))
                    nid = (j.get("properties") or {}).get("id")
                    with self.lock:
                        n.update(state="sent", id=nid, status="open", sent_t=int(time.time()), error=None)
                        f["osm_note"] = n
                    sent += 1
                except Exception as e:
                    err = str(getattr(e, "reason", None) or e)[:160]
                    with self.lock:
                        n["last_try"] = int(time.time())
                        n["error"] = err
                        f["osm_note"] = n
                    break
            with self.lock:
                self.store.save()
        finally:
            self.sending = False
        return {"sent": sent, "error": err}

    def refresh_note_status(self):
        """Ask OpenStreetMap whether sent Notes were resolved (once a day at most per Note)."""
        changed = 0
        for f in list(self.d["approved"]):
            n = f.get("osm_note") or {}
            if n.get("state") != "sent" or not n.get("id") or n.get("status") == "closed":
                continue
            if time.time() - (n.get("checked_t") or 0) < 86400:
                continue
            try:
                req = urllib.request.Request(OSM_API + "/api/0.6/notes/%d.json" % int(n["id"]), headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=10) as r:
                    j = json.loads(r.read().decode("utf-8"))
                st = (j.get("properties") or {}).get("status")
                with self.lock:
                    n["status"] = st or n.get("status")
                    n["checked_t"] = int(time.time())
                changed += 1
            except Exception:
                break
        if changed:
            with self.lock:
                self.store.save()
        return changed

    @staticmethod
    def note_url(n):
        return "https://www.openstreetmap.org/note/%s" % n["id"] if n and n.get("id") else None

    @staticmethod
    def edit_url(f):
        ch = f.get("changes") or {}
        t = f.get("target") or {}
        la = ch.get("lat", t.get("lat"))
        lo = ch.get("lon", t.get("lon"))
        if la is None:
            return None
        return "https://www.openstreetmap.org/edit#map=19/%.6f/%.6f" % (la, lo)

    # ---------------- lists for the page ----------------
    def public(self, f, with_retire=False):
        g = dict(f)
        n = g.get("osm_note")
        if n:
            g["osm_note"] = dict(n, url=self.note_url(n))
        g["edit_url"] = self.edit_url(f)
        if with_retire:
            g["retire"] = self.retire_check(f)
        return g

    def admin_view(self):
        d = self.d
        return {"pending": [self.public(f) for f in d["pending"]],
                "approved": [self.public(f, True) for f in reversed(d["approved"])],
                "rejected": [self.public(f) for f in d["rejected"][:20]],
                "settings": dict(d["settings"]), "queue": self.queue_count()}

    def mine(self, pid):
        d = self.d
        return {"pending": [self.public(f) for f in d["pending"] if f["by"]["id"] == pid],
                "recent": [self.public(f) for f in (d["approved"][-30:] + d["rejected"][:20]) if f["by"]["id"] == pid][-10:]}

    # ---------------- export / import ----------------
    def export(self):
        return {"format": "nomad-navigator-place-fixes", "version": 1, "exported": int(time.time()),
                "approved": self.d["approved"]}

    def import_(self, data, admin):
        if not isinstance(data, dict) or data.get("format") != "nomad-navigator-place-fixes":
            raise ValueError("This isn't a Nomad Navigator place fixes file.")
        added = skipped = 0
        with self.lock:
            have_osm = {(f.get("target") or {}).get("osm") for f in self.d["approved"] if f["kind"] != "add"}
            have_add = {(round((f["changes"] or {}).get("lat", 0), 5), round((f["changes"] or {}).get("lon", 0), 5),
                         (f["changes"] or {}).get("name")) for f in self.d["approved"] if f["kind"] == "add"}
            for f in data.get("approved") or []:
                if not isinstance(f, dict) or f.get("kind") not in KINDS:
                    skipped += 1
                    continue
                ch = self.clean_changes(f["kind"], f.get("changes"))
                if f["kind"] == "add":
                    key = (round(ch.get("lat", 0), 5), round(ch.get("lon", 0), 5), ch.get("name"))
                    if key in have_add or "lat" not in ch:
                        skipped += 1
                        continue
                    have_add.add(key)
                else:
                    o = (f.get("target") or {}).get("osm")
                    if o is None or o in have_osm:
                        skipped += 1
                        continue
                    have_osm.add(o)
                g = {"id": self._next_id(), "kind": f["kind"], "target": f.get("target"), "changes": ch,
                     "note": _clean(f.get("note"), 500), "by": f.get("by") or {"id": admin["id"], "name": admin["name"]},
                     "t": int(f.get("t") or time.time()), "state": "approved",
                     "approved_by": {"id": admin["id"], "name": admin["name"]}, "approved_t": int(time.time()),
                     "imported": True}
                if f.get("osm_note", {}).get("state") == "sent":
                    g["osm_note"] = {k: f["osm_note"].get(k) for k in ("state", "id", "status", "text", "sent_t")}
                self.d["approved"].append(g)
                added += 1
            self._changed()
        return {"added": added, "skipped": skipped}
