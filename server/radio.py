"""Meshtastic radio positions, read from Nomad Messages (1.1.2 or newer).

Nomad Messages holds the one connection to the base radio, collects position
reports, and shares them at GET /api/mesh/positions (header X-Nomad-Key)."""
import json
import socket
import struct
import threading
import time
import urllib.error
import urllib.request


def default_gateway():
    try:
        with open("/proc/net/route") as f:
            for line in f.readlines()[1:]:
                p = line.split()
                if p[1] == "00000000" and int(p[3], 16) & 2:
                    return socket.inet_ntoa(struct.pack("<L", int(p[2], 16)))
    except Exception:
        pass
    return "172.17.0.1"


class Radio:
    def __init__(self, store):
        self.store = store
        self.positions = []
        self.trails = {}          # node -> [[t, lat, lon], ...]
        self.status = {"state": "off", "message": "Turned off", "checked": 0}
        threading.Thread(target=self._loop, daemon=True).start()

    def base_url(self):
        s = self.store.settings["radio"]
        u = (s.get("messages_url") or "auto").strip()
        if u == "auto":
            return "http://%s:8580" % default_gateway()
        return u.rstrip("/")

    def fetch_once(self):
        s = self.store.settings["radio"]
        url = self.base_url() + "/api/mesh/positions"
        req = urllib.request.Request(url, headers={"X-Nomad-Key": s.get("key", ""), "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=8) as r:
                data = json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 404:
                msg = "Nomad Messages answered but doesn't share radio positions yet (needs version 1.1.2 or newer)."
            elif e.code in (401, 403):
                msg = "Nomad Messages refused the key. Paste the same key in both Admin panels."
            else:
                msg = "Nomad Messages answered with error %d." % e.code
            self.status = {"state": "error", "message": msg, "checked": int(time.time())}
            return False
        except Exception as e:
            self.status = {"state": "error", "message": "Can't reach Nomad Messages at %s (%s)." % (
                self.base_url(), e.__class__.__name__), "checked": int(time.time())}
            return False
        now = time.time()
        th = float(s.get("trail_hours") or 3) * 3600
        out = []
        for p in data.get("positions", []):
            try:
                lat, lon = float(p["lat"]), float(p["lon"])
            except (KeyError, TypeError, ValueError):
                continue
            node = str(p.get("node") or p.get("id") or "")
            tr = self.trails.setdefault(node, [])
            for t, la, lo in (p.get("trail") or []):
                if not tr or t > tr[-1][0]:
                    tr.append([t, la, lo])
            t0 = int(p.get("time") or now)
            if not tr or t0 > tr[-1][0]:
                tr.append([t0, lat, lon])
            self.trails[node] = [x for x in tr if now - x[0] <= th][-500:]
            out.append({"node": node, "short": p.get("short") or "", "long": p.get("long") or node,
                        "person": p.get("person") or "", "color": p.get("color") or "#00a3a3",
                        "lat": lat, "lon": lon, "alt": p.get("alt"), "battery": p.get("battery"),
                        "time": t0})
        self.positions = out
        self.status = {"state": "ok", "message": "Connected — %d radio%s reporting." % (
            len(out), "" if len(out) == 1 else "s"), "checked": int(now)}
        return True

    def _loop(self):
        while True:
            s = self.store.settings["radio"]
            if s.get("enabled"):
                self.fetch_once()
                time.sleep(20)
            else:
                self.status = {"state": "off", "message": "Turned off", "checked": 0}
                time.sleep(5)

    def can_see(self, person):
        s = self.store.settings["radio"]
        if not s.get("enabled") or not person:
            return False
        vt = s.get("visible_to", "all")
        if vt == "all":
            return True
        if vt == "admins":
            return bool(person.get("admin"))
        return person["id"] in (s.get("chosen") or []) or bool(person.get("admin"))

    def visible(self, person):
        if not self.can_see(person):
            return []
        s = self.store.settings["radio"]
        max_age = float(s.get("max_age_hours") or 24) * 3600
        hidden = {p["name"].lower() for p in self.store.d["people"].values()
                  if p.get("prefs", {}).get("hide_my_radio") and p["id"] != person["id"]}
        now = time.time()
        out = []
        for p in self.positions:
            if now - p["time"] > max_age:
                continue
            if p["person"] and p["person"].lower() in hidden:
                continue
            q = dict(p)
            q["trail"] = [[x[1], x[2]] for x in self.trails.get(p["node"], [])]
            out.append(q)
        return out
