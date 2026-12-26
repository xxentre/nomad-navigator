"""Road data: download state files, build Valhalla routing + search, run the
routing service, and answer route requests."""
import json
import os
import shutil
import signal
import socket
import re
import hashlib
import tarfile
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

import search as searchmod
import states

DATA_ROOT = os.environ.get("NN_DATA", "/app")
ROAD = os.path.join(DATA_ROOT, "roaddata")
DL = os.path.join(ROAD, "downloads")
WORK = os.path.join(ROAD, "work")
BUILDS = os.path.join(ROAD, "builds")
ELEV = os.path.join(ROAD, "elevation")
CURRENT = os.path.join(ROAD, "current.json")
LOGF = os.path.join(ROAD, "build-log.txt")
EXPORTS = os.path.join(ROAD, "exports")
IMPORTS = os.path.join(ROAD, "imports")
EXPORT_FORMAT = "nomad-navigator-roaddata"
APP_VERSION = "?"            # set by app.py
SAFE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._ -]{0,150}\.tar$")
VALHALLA_PORT = int(os.environ.get("NN_VALHALLA_PORT", "8002"))
UA = "NomadNavigator/1.0 (+offline home server)"


def valhalla_bin(name):
    try:
        import valhalla
        p = os.path.join(os.path.dirname(valhalla.__file__), "bin", name)
        if os.path.exists(p):
            return p
    except Exception:
        pass
    return shutil.which(name) or name


def dir_size(path):
    total = 0
    for root, _d, files in os.walk(path):
        for f in files:
            try:
                total += os.path.getsize(os.path.join(root, f))
            except OSError:
                pass
    return total


GiB = 1024 ** 3


def host_mem_total():
    try:
        with open("/proc/meminfo") as f:
            for line in f:
                if line.startswith("MemTotal:"):
                    return int(line.split()[1]) * 1024
    except Exception:
        pass
    return 0


def container_mem_limit():
    """The memory this app's container may use (bytes), or None when there is no limit."""
    host = host_mem_total()
    if os.environ.get("NN_TEST_MEM_LIMIT"):            # only for testing
        return int(os.environ["NN_TEST_MEM_LIMIT"])
    for path in ("/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"):
        try:
            v = open(path).read().strip()
        except OSError:
            continue
        if v == "max":
            return None
        try:
            n = int(v)
        except ValueError:
            continue
        if n >= (1 << 60) or (host and n >= host):
            return None
        return n
    return None


def container_mem_used():
    for path in ("/sys/fs/cgroup/memory.current", "/sys/fs/cgroup/memory/memory.usage_in_bytes"):
        try:
            return int(open(path).read().strip())
        except (OSError, ValueError):
            continue
    return None


def oom_kills():
    try:
        with open("/sys/fs/cgroup/memory.events") as f:
            for line in f:
                if line.startswith("oom_kill "):
                    return int(line.split()[1])
    except Exception:
        pass
    return None


def host_cpus():
    try:
        return len(os.sched_getaffinity(0))
    except Exception:
        return os.cpu_count() or 2


def container_cpu_limit():
    """How many CPUs this app's container may use (Nomad › Edit App › Resource Limits), or None."""
    if os.environ.get("NN_TEST_CPU_LIMIT"):            # only for testing
        return float(os.environ["NN_TEST_CPU_LIMIT"])
    try:
        q, per = open("/sys/fs/cgroup/cpu.max").read().split()[:2]
        if q != "max":
            return int(q) / int(per)
    except Exception:
        pass
    try:
        q = int(open("/sys/fs/cgroup/cpu/cpu.cfs_quota_us").read())
        per = int(open("/sys/fs/cgroup/cpu/cpu.cfs_period_us").read())
        if q > 0:
            return q / per
    except Exception:
        pass
    return None


def usable_cpus():
    lim = container_cpu_limit()
    n = host_cpus()
    if lim:
        n = min(n, max(1, int(lim + 0.5)))
    return max(1, n)


SPEEDS = ("auto", "low", "fast")


def build_mem_needed(download_bytes, threads=5):
    """Rough memory a road-data build needs. The routing builder's peak grows with the size of the
    downloaded files and with the number of build threads (each one holds its own tile data).
    With 5 threads this is the 1.0.1 estimate (download x 1.1 + 2 GB). These are estimates:
    Past builds records the real peak so they can be checked."""
    per = 0.45 + 0.13 * max(1, threads)
    return max(3 * GiB, int(1.5 * GiB + download_bytes * per))


def build_plan(download_bytes, speed="auto"):
    """How many routing build threads to use and how much memory that needs."""
    cpus = usable_cpus()
    lim = container_mem_limit()
    speed = speed if speed in SPEEDS else "auto"
    if speed == "low":
        t = 1
    elif speed == "fast":
        t = cpus
    else:
        t = cpus
        while lim and t > 1 and build_mem_needed(download_bytes, t) > lim:
            t -= 1
    need = build_mem_needed(download_bytes, t)
    return {"speed": speed, "threads": t, "cpus": cpus, "need": need, "limit": lim,
            "fits": not lim or need <= lim,
            "low_memory": t < min(cpus, 2) or (speed == "auto" and t < cpus),
            "need_normal": build_mem_needed(download_bytes, cpus)}


def memory_info():
    host = host_mem_total()
    rec = max(4, min(24, int(host / GiB * 0.65))) if host else 16
    hc = host_cpus()
    return {"limit": container_mem_limit(), "used": container_mem_used(), "host": host,
            "cpu_limit": container_cpu_limit(), "cpus": usable_cpus(), "host_cpus": hc,
            "container": socket.gethostname(), "recommend_gb": rec, "recommend_mb": rec * 1024,
            "recommend_cpu": max(min(2, hc), hc - 2), "everyday_mb": 4096, "everyday_cpu": 2,
            "command": "sudo docker update --memory %dg --memory-swap %dg nomad_custom_nomad_navigator" % (rec, rec + 4)}


def fmt_size(n):
    for unit, d in (("GB", GiB), ("MB", 1024 ** 2), ("KB", 1024)):
        if n >= d:
            return "%.1f %s" % (n / d, unit)
    return "%d bytes" % n


def list_tar_files(folder):
    out = []
    try:
        names = os.listdir(folder)
    except OSError:
        return out
    for n in sorted(names):
        full = os.path.join(folder, n)
        if not os.path.isfile(full):
            continue
        part = n.endswith(".tar.part")
        if not (n.endswith(".tar") or part):
            continue
        st = os.stat(full)
        out.append({"name": n[:-5] if part else n, "size": st.st_size, "mtime": int(st.st_mtime), "partial": part})
    return out


def valhalla_version():
    try:
        from importlib.metadata import version
        return version("pyvalhalla")
    except Exception:
        return "?"


class _HashReader:
    """Reads a file for tarfile while counting bytes and making its sha256."""
    def __init__(self, f, progress):
        self.f, self.h, self.progress = f, hashlib.sha256(), progress

    def read(self, n=-1):
        b = self.f.read(n)
        self.h.update(b)
        self.progress(len(b))
        return b


class Cancelled(Exception):
    pass


class RoadData:
    def __init__(self, search):
        for d in (ROAD, DL, BUILDS, ELEV, EXPORTS, IMPORTS):
            os.makedirs(d, exist_ok=True)
        self.search = search
        self.lock = threading.RLock()
        self.job = None          # dict with status while building
        self.history = self._load_history()
        self.current = self._load_current()
        self.proc = None         # valhalla_service
        self._proc_lock = threading.Lock()
        self._cancel = threading.Event()
        self._sub = None
        self.on_import = None    # set by app.py: saves the road data settings after an import
        self.remote_sizes = {}
        self._sizes_checked = 0
        if self.current:
            self.search.open(os.path.join(BUILDS, self.current["id"], "search.sqlite"))
        threading.Thread(target=self._watchdog, daemon=True).start()

    # ---------------- state ----------------
    def _load_current(self):
        try:
            with open(CURRENT) as f:
                cur = json.load(f)
            if os.path.isdir(os.path.join(BUILDS, cur["id"])):
                return cur
        except Exception:
            pass
        return None

    def _load_history(self):
        try:
            with open(os.path.join(ROAD, "history.json")) as f:
                return json.load(f)
        except Exception:
            return []

    def _save_history(self):
        with open(os.path.join(ROAD, "history.json"), "w") as f:
            json.dump(self.history[-30:], f)

    def status(self):
        with self.lock:
            job = dict(self.job) if self.job else None
        cur = self.current
        return {
            "current": cur,
            "job": job,
            "history": list(reversed(self.history[-15:])),
            "routing_ok": self.routing_ok(),
            "free_bytes": shutil.disk_usage(DATA_ROOT).free,
            "downloads_bytes": dir_size(DL),
            "elevation_bytes": dir_size(ELEV),
            "remote_sizes": self.remote_sizes,
            "memory": memory_info(),
            "exports": list_tar_files(EXPORTS),
            "imports": list_tar_files(IMPORTS),
        }

    # ---------------- remote sizes ----------------
    @staticmethod
    def _head(c, timeout=8):
        """HEAD a state's or country's download (1.2.0: tries Geofabrik's other address form on 404)."""
        last = None
        for url in [states.url_for(c)] + states.url_alternates(c):
            try:
                req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=timeout) as r:
                    return r.headers
            except urllib.error.HTTPError as e:
                last = e
                if e.code != 404:
                    raise
        raise last

    def check_sizes(self, codes):
        """HEAD each state file to learn its real size (background, needs internet)."""
        if time.time() - self._sizes_checked < 3600:
            return
        self._sizes_checked = time.time()

        def run():
            for c in codes:
                try:
                    n = int(self._head(c).get("Content-Length") or 0)
                    if n:
                        self.remote_sizes[c] = n
                except urllib.error.HTTPError:
                    continue        # that one file isn't there; the others may be
                except Exception:
                    break           # no internet
        threading.Thread(target=run, daemon=True).start()

    # ---------------- 1.0.9: is there newer data? ----------------
    def check_newer(self, codes):
        """HEAD each state's file on the download server: its date and size. Downloads nothing."""
        import email.utils
        out = {"checked": int(time.time()), "ok": False, "error": None, "states": []}
        if not codes:
            out["error"] = "No states in the road data yet."
            return out
        for c in codes:
            try:
                hd = self._head(c)
                lm = hd.get("Last-Modified")
                n = int(hd.get("Content-Length") or 0)
                d = ""
                if lm:
                    try:
                        d = time.strftime("%Y-%m-%d", time.gmtime(email.utils.parsedate_to_datetime(lm).timestamp()))
                    except Exception:
                        d = ""
                if n:
                    self.remote_sizes[c] = n
                out["states"].append({"code": c, "date": d, "bytes": n})
            except Exception as e:
                if not out["states"]:
                    out["error"] = "Can't reach download.geofabrik.de (%s). nomad1 may have no internet." % (
                        getattr(e, "reason", None) or e)
                    return out
                out["states"].append({"code": c, "date": "", "bytes": 0, "error": str(e)[:120]})
        cur = (self.current or {}).get("osm_date") or ""
        dates = [s["date"] for s in out["states"] if s["date"]]
        out["ok"] = bool(dates)
        if not dates:
            out["error"] = "The download server didn't say how new its files are."
            return out
        out["newest"] = max(dates)
        out["have"] = cur
        newer = [s for s in out["states"] if s["date"] and cur and s["date"] > cur]
        out["newer_count"] = len(newer)
        out["download_bytes"] = sum(s["bytes"] for s in out["states"])
        try:
            out["days_newer"] = max(0, int((time.mktime(time.strptime(out["newest"], "%Y-%m-%d")) -
                                            time.mktime(time.strptime(cur, "%Y-%m-%d"))) / 86400)) if cur else None
        except Exception:
            out["days_newer"] = None
        return out

    # ---------------- routing service ----------------
    def config_path(self, build_id=None):
        bid = build_id or (self.current or {}).get("id")
        return os.path.join(BUILDS, bid, "valhalla.json") if bid else None

    def make_config(self, build_dir, hills, threads=None):
        from valhalla import get_config
        tiles = os.path.join(build_dir, "tiles")
        os.makedirs(tiles, exist_ok=True)
        c = get_config(tile_dir=tiles, tile_extract="")
        c["mjolnir"]["admin"] = os.path.join(build_dir, "admins.sqlite")
        c["mjolnir"]["timezone"] = ""
        c["mjolnir"]["concurrency"] = max(1, int(threads or usable_cpus()))
        c["mjolnir"]["traffic_extract"] = ""
        c["mjolnir"]["transit_dir"] = ""
        c["mjolnir"]["data_processing"]["use_admin_db"] = True
        c["logging"] = {"type": "std_out", "color": False, "file_name": "valhalla.log"}
        c["httpd"]["service"]["listen"] = "tcp://127.0.0.1:%d" % VALHALLA_PORT
        c["httpd"]["service"]["loopback"] = "ipc:///tmp/valhalla_loopback"
        c["httpd"]["service"]["interrupt"] = "ipc:///tmp/valhalla_interrupt"
        c["additional_data"]["elevation"] = ELEV if hills else ""
        c["service_limits"]["max_exclude_polygons_length"] = 10000
        for k in ("auto", "truck", "motorcycle", "motor_scooter", "bicycle", "pedestrian", "bikeshare", "taxi", "bus"):
            if k in c["service_limits"]:
                c["service_limits"][k]["max_distance"] = max(c["service_limits"][k].get("max_distance", 0), 7000000.0)
                c["service_limits"][k]["max_locations"] = max(c["service_limits"][k].get("max_locations", 0), 25)
        c["service_limits"]["pedestrian"]["max_distance"] = 500000.0
        c["service_limits"]["bicycle"]["max_distance"] = 1500000.0
        path = os.path.join(build_dir, "valhalla.json")
        with open(path, "w") as f:
            json.dump(c, f, indent=1)
        return path

    def start_service(self):
        with self._proc_lock:
            self._stop_service_locked()
            cfg = self.config_path()
            if not cfg or not os.path.exists(cfg):
                return False
            # Keep the routing service small enough for the app's memory limit (Project NOMAD sets one).
            lim = container_mem_limit() or host_mem_total() or 8 * GiB
            workers = 2 if lim < 4 * GiB else min(4, usable_cpus())
            try:
                with open(cfg) as f:
                    c = json.load(f)
                c["mjolnir"]["max_cache_size"] = int(max(64 * 1024 ** 2, min(GiB, lim * 0.12 / workers)))
                c["logging"] = {"type": "std_out", "color": False, "file_name": "valhalla.log"}
                run_cfg = os.path.join(ROAD, "valhalla-run.json")
                with open(run_cfg, "w") as f:
                    json.dump(c, f)
                cfg = run_cfg
            except Exception as e:
                print("couldn't tune the routing service:", e, flush=True)
            logf = open(os.path.join(ROAD, "valhalla-service.log"), "ab")
            self.proc = subprocess.Popen([valhalla_bin("valhalla_service"), cfg, str(workers)],
                                         stdout=logf, stderr=subprocess.STDOUT)
        for _ in range(60):
            if self.routing_ok():
                return True
            time.sleep(0.5)
        return self.routing_ok()

    def _stop_service_locked(self):
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(10)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        self.proc = None

    def stop_service(self):
        with self._proc_lock:
            self._stop_service_locked()

    def _watchdog(self):
        time.sleep(2)
        if self.current:
            self.start_service()
        while True:
            time.sleep(15)
            if self.current and (self.proc is None or self.proc.poll() is not None) and not (
                    self.job and self.job.get("phase") == "swap"):
                self.start_service()

    def valhalla(self, action, body, timeout=60):
        req = urllib.request.Request("http://127.0.0.1:%d/%s" % (VALHALLA_PORT, action),
                                     data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            try:
                return json.loads(e.read())
            except Exception:
                return {"error": "Routing error %d" % e.code}
        except Exception as e:
            return {"error": "The routing service isn't running (%s)." % e.__class__.__name__}

    def routing_ok(self):
        try:
            with urllib.request.urlopen("http://127.0.0.1:%d/status" % VALHALLA_PORT, timeout=2) as r:
                return r.status == 200
        except Exception:
            return False

    # ---------------- build job ----------------
    def start_build(self, codes, hills, keep_downloads, who, fresh=False, threads=None, speed="auto"):
        with self.lock:
            if self.job and self.job.get("state") == "running":
                raise ValueError("A road-data build is already running.")
            codes = [c for c in codes if c in states.STATES]
            if not codes:
                raise ValueError("Tick at least one state.")
            self._cancel.clear()
            self.job = {"state": "running", "phase": "start", "step": "Starting…", "pct": 0.0,
                        "started": int(time.time()), "states": codes, "hills": bool(hills),
                        "who": who, "eta": None, "message": "", "kind": "build",
                        "threads": threads or usable_cpus(), "speed": speed}
        self._threads = threads or usable_cpus()
        threading.Thread(target=self._run, args=(codes, hills, keep_downloads, fresh), daemon=True).start()

    def cancel(self):
        self._cancel.set()
        p = self._sub
        if p and p.poll() is None:
            try:
                p.send_signal(signal.SIGTERM)
            except Exception:
                pass

    def _set(self, **kw):
        with self.lock:
            if not self.job:
                return
            frac = kw.pop("phase_frac", None)
            if "phase" in kw and kw["phase"] != self.job.get("phase"):
                self.job["phase_started"] = time.time()
                self.job["eta_step"] = None
            self.job.update(kw)
            self.job["elapsed"] = int(time.time() - self.job["started"])
            # Only downloads and search move evenly enough to guess the time left.
            if frac is not None and self.job.get("phase") in ("download", "search") and frac > 0.03:
                el = time.time() - self.job.get("phase_started", self.job["started"])
                self.job["eta_step"] = int(el / frac - el)
            elif self.job.get("phase") not in ("download", "search"):
                self.job["eta_step"] = None

    def _log(self, text):
        with open(LOGF, "a") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + text + "\n")

    def _check(self):
        if self._cancel.is_set():
            raise Cancelled()

    def _sample_peak(self):
        """Record the highest memory use while a job runs (shown in Past builds)."""
        self._peak = container_mem_used() or 0
        while self._sampling.is_set():
            u = container_mem_used()
            if u and u > self._peak:
                self._peak = u
            time.sleep(2)

    def _start_peak(self):
        self._sampling = threading.Event()
        self._sampling.set()
        self._peak = 0
        threading.Thread(target=self._sample_peak, daemon=True).start()

    def _stop_peak(self):
        try:
            self._sampling.clear()
        except AttributeError:
            pass
        return getattr(self, "_peak", 0) or None

    def _run(self, codes, hills, keep_downloads, fresh):
        self._start_peak()
        bid = time.strftime("%Y%m%d-%H%M%S")
        bdir = os.path.join(BUILDS, bid)
        ok = False
        msg = ""
        try:
            open(LOGF, "w").close()
            self._log("Build %s: %s, hills=%s, %d build thread(s), memory limit %s" % (
                bid, ",".join(codes), hills, self._threads,
                "%.1f GB" % (container_mem_limit() / GiB) if container_mem_limit() else "none"))
            os.makedirs(bdir, exist_ok=True)
            shutil.rmtree(WORK, ignore_errors=True)
            os.makedirs(WORK, exist_ok=True)
            # weights of the phases in the progress bar
            W_DL, W_ELEV, W_ROUTE, W_SEARCH = 0.25, (0.10 if hills else 0.0), 0.40, 0.25
            base = 0.0
            files = self._download(codes, fresh, base, W_DL)
            base += W_DL
            if hills:
                self._elevation(codes, base, W_ELEV)
                base += W_ELEV
            self._routing(bdir, files, hills, base, W_ROUTE)
            base += W_ROUTE
            self._set(phase="search", step="Search: starting", pct=base)
            count = self._search(bdir, files, base, W_SEARCH)
            self._check()
            # swap in
            self._set(phase="swap", step="Switching to the new road data", pct=0.99)
            osm_date = self._osm_date(files)
            meta = {"id": bid, "states": codes, "hills": bool(hills), "built": int(time.time()),
                    "osm_date": osm_date, "search_count": count,
                    "routing_bytes": dir_size(os.path.join(bdir, "tiles")),
                    "search_bytes": os.path.getsize(os.path.join(bdir, "search.sqlite"))}
            with open(os.path.join(bdir, "meta.json"), "w") as f:
                json.dump(meta, f)
            self._activate(bdir, meta)
            ok = True
            msg = "Done: %d state%s/countr%s, %s search entries." % (len(codes), "" if len(codes) == 1 else "s", "y" if len(codes) == 1 else "ies", f"{count:,}")
        except Cancelled:
            msg = "Cancelled. The road data you had before is still in use."
        except InterruptedError:
            msg = "Cancelled. The road data you had before is still in use."
        except Exception as e:
            msg = "Stopped: %s. The road data you had before is still in use." % e
            if os.path.isdir(DL) and os.listdir(DL):
                msg += " The downloaded files were kept, so trying again won't download them again."
            self._log("ERROR " + repr(e))
        finally:
            self._sub = None
            if not ok:
                shutil.rmtree(bdir, ignore_errors=True)
            shutil.rmtree(WORK, ignore_errors=True)
            if ok and not keep_downloads:
                shutil.rmtree(DL, ignore_errors=True)
                os.makedirs(DL, exist_ok=True)
            elif not ok and os.listdir(DL):
                self._log("The downloaded state files were kept, so trying again doesn't download them again.")
            # clear builds that are not current (left from crashes)
            cur = (self.current or {}).get("id")
            for n in os.listdir(BUILDS):
                if n != cur:
                    shutil.rmtree(os.path.join(BUILDS, n), ignore_errors=True)
            self._log(msg)
            peak = self._stop_peak()
            if peak:
                self._log("Highest memory use during the build: %.1f GB" % (peak / GiB))
            with self.lock:
                job = self.job or {}
                self.history.append({"t": int(time.time()), "ok": ok, "message": msg,
                                     "states": codes, "hills": bool(hills), "who": job.get("who"),
                                     "seconds": int(time.time() - job.get("started", time.time())),
                                     "kind": "build", "peak_mem": peak, "threads": job.get("threads"),
                                     "mem_limit": container_mem_limit()})
                self._save_history()
                self.job = {"state": "done" if ok else "failed", "message": msg, "pct": 1.0 if ok else 0,
                            "step": msg, "phase": "end", "states": codes}

    def _activate(self, bdir, meta):
        """Switch to a finished build or import, and delete the old one."""
        old = self.current
        with open(CURRENT + ".tmp", "w") as f:
            json.dump(meta, f)
        os.replace(CURRENT + ".tmp", CURRENT)
        self.current = meta
        self.search.open(os.path.join(bdir, "search.sqlite"))
        self.start_service()
        if getattr(self, "on_activate", None):
            try:
                self.on_activate(meta)
            except Exception:
                pass
        if old and old["id"] != meta["id"]:
            shutil.rmtree(os.path.join(BUILDS, old["id"]), ignore_errors=True)

    def _osm_date(self, files):
        try:
            import osmium
            ts = osmium.io.Reader(files[0][1], osmium.osm.osm_entity_bits.NOTHING).header().get(
                "osmosis_replication_timestamp")
            if ts:
                return ts[:10]
        except Exception:
            pass
        try:
            return time.strftime("%Y-%m-%d", time.localtime(os.path.getmtime(files[0][1])))
        except Exception:
            return ""

    # ---- downloads ----
    def _download(self, codes, fresh, base, weight):
        files = []
        sizes = {}
        for c in codes:
            sizes[c] = self.remote_sizes.get(c) or states.STATES[c][3] * 1024 * 1024
        total = sum(sizes.values()) or 1
        done = 0
        for i, c in enumerate(codes):
            self._check()
            name, slug = states.STATES[c][0], states.STATES[c][1]
            dest = os.path.join(DL, slug + ".osm.pbf")
            if fresh and os.path.exists(dest):
                os.remove(dest)
            if os.path.exists(dest) and time.time() - os.path.getmtime(dest) < 30 * 86400:
                done += sizes[c]
                files.append((c, dest))
                self._set(phase="download", step="Downloading: %s (%d of %d) — already here" % (name, i + 1, len(codes)),
                          pct=base + weight * done / total)
                continue
            part = dest + ".part"
            urls = [states.url_for(c)] + states.url_alternates(c)
            url = urls[0]
            for attempt in range(5):
                self._check()
                have = os.path.getsize(part) if os.path.exists(part) else 0
                headers = {"User-Agent": UA}
                if have:
                    headers["Range"] = "bytes=%d-" % have
                try:
                    req = urllib.request.Request(url, headers=headers)
                    with urllib.request.urlopen(req, timeout=60) as r:
                        if have and r.status != 206:
                            have = 0
                        clen = int(r.headers.get("Content-Length") or 0)
                        full = have + clen if clen else sizes[c]
                        sizes[c] = full
                        mode = "ab" if have else "wb"
                        got = have
                        last = 0
                        with open(part, mode) as f:
                            while True:
                                if self._cancel.is_set():
                                    raise Cancelled()
                                chunk = r.read(1 << 20)
                                if not chunk:
                                    break
                                f.write(chunk)
                                got += len(chunk)
                                if time.time() - last > 1:
                                    last = time.time()
                                    self._set(phase="download",
                                              step="Downloading: %s (%d of %d) — %.0f of %.0f MB" % (
                                                  name, i + 1, len(codes), got / 1e6, full / 1e6),
                                              pct=base + weight * (done + got) / max(total, done + got),
                                              phase_frac=(done + got) / max(total, done + got))
                        if clen and got < full:
                            raise IOError("download cut short")
                    os.replace(part, dest)
                    break
                except Cancelled:
                    raise
                except Exception as e:
                    self._log("download %s attempt %d failed: %s" % (c, attempt + 1, e))
                    if getattr(e, "code", None) == 404 and url in urls and urls.index(url) + 1 < len(urls):
                        url = urls[urls.index(url) + 1]     # 1.2.0: Geofabrik's other address form
                        self._log("trying %s" % url)
                        continue
                    if attempt == 4:
                        raise RuntimeError("couldn't download %s from download.geofabrik.de (%s). "
                                           "Downloading needs internet" % (name, e))
                    time.sleep(5 * (attempt + 1))
            done += sizes[c]
            files.append((c, dest))
        return files

    # ---- elevation ----
    def _elevation(self, codes, base, weight):
        cells = sorted(states.elevation_cells(codes))
        missing_file = os.path.join(ELEV, "missing.json")
        try:
            missing = set(tuple(x) for x in json.load(open(missing_file)))
        except Exception:
            missing = set()
        n = len(cells)
        for i, (x, y) in enumerate(cells):
            self._check()
            hemi = "S" if y < 0 else "N"
            d = "%s%02d" % (hemi, abs(y))
            name = "%s%02d%s%03d.hgt" % (hemi, abs(y), "W" if x < 0 else "E", abs(x))
            dest = os.path.join(ELEV, d, name + ".gz")
            if (x, y) in missing or os.path.exists(dest):
                continue
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            url = "https://elevation-tiles-prod.s3.us-east-1.amazonaws.com/skadi/%s/%s.gz" % (d, name)
            self._set(phase="hills", step="Hills data: tile %d of %d" % (i + 1, n), pct=base + weight * i / n)
            for attempt in range(3):
                try:
                    req = urllib.request.Request(url, headers={"User-Agent": UA})
                    with urllib.request.urlopen(req, timeout=60) as r, open(dest + ".part", "wb") as f:
                        shutil.copyfileobj(r, f, 1 << 20)
                    os.replace(dest + ".part", dest)
                    break
                except urllib.error.HTTPError as e:
                    if e.code in (403, 404):  # ocean: no tile
                        missing.add((x, y))
                        break
                    if attempt == 2:
                        raise RuntimeError("couldn't download hills data (%s)" % e)
                except Exception as e:
                    if attempt == 2:
                        raise RuntimeError("couldn't download hills data (%s). Downloading needs internet" % e)
                    time.sleep(3)
        with open(missing_file, "w") as f:
            json.dump(sorted(missing), f)

    # ---- routing tiles ----
    # (Valhalla's own step announcement, our step name, share of the routing build's time, words)
    STAGES = [
        ("Parsing ways", "parse_ways", 0.02, "reading roads"),
        ("Parsing relations", "parse_relations", 0.20, "reading turn rules and routes"),
        ("Parsing nodes", "parse_nodes", 0.24, "reading intersections"),
        ("Creating graph edges", "construct_edges", 0.36, "connecting roads"),
        ("Building * tiles with", "build", 0.40, "building the road network"),
        ("Enhancing local graph", "enhance", 0.50, "adding road details"),
        ("GraphFilter", "filter", 0.66, "tidying"),
        ("HierarchyBuilder", "hierarchy", 0.70, "sorting highways from streets"),
        ("Creating shortcuts", "shortcuts", 0.78, "making long-distance shortcuts"),
        ("Adding complex turn restrictions", "restrictions", 0.88, "adding turn restrictions"),
        ("Validating, finishing", "validate", 0.93, "checking and finishing"),
        ("Cleaning up temporary", "cleanup", 0.99, "cleaning up"),
    ]

    def _routing(self, bdir, files, hills, base, weight):
        cfg = self.make_config(bdir, hills, getattr(self, "_threads", None))
        inputs = [p for _c, p in files]
        if len(inputs) > 1 and shutil.which("osmium"):
            merged = os.path.join(WORK, "merged.osm.pbf")
            self._set(phase="routing", step="Routing: joining %d state files" % len(inputs), pct=base)
            try:
                self._sub_run(["osmium", "merge", "-O", "-o", merged] + inputs, "merge")
                inputs = [merged]
            except Cancelled:
                raise
            except Exception as e:
                # The routing builder can also read several files directly (border roads appear twice, which works).
                self._log("merge skipped, using the state files directly: %s" % e)
                if os.path.exists(merged):
                    os.remove(merged)
        self._set(phase="routing", step="Routing: reading state borders", pct=base + weight * 0.02)
        try:
            self._sub_run([valhalla_bin("valhalla_build_admins"), "-c", cfg] + inputs, "admins")
        except Cancelled:
            raise
        except Exception as e:
            self._log("admins step skipped: %s" % e)
        cur = {"i": -1}
        n_st = len(self.STAGES)

        def on_line(line):
            # Only Valhalla's step announcements move the bar: "<time> [INFO] Parsing ways..." and so on.
            k = line.find("[INFO] ")
            if k < 0:
                return
            msg = line[k + 7:].strip()
            for i, (start, _name, frac, words) in enumerate(self.STAGES):
                if "*" in start:
                    a, b = start.split("*", 1)
                    hit = msg.startswith(a) and b.strip() in msg
                else:
                    hit = msg.startswith(start)
                if hit:
                    if i > cur["i"]:
                        cur["i"] = i
                        self._set(step="Routing: %s (step %d of %d)" % (words, i + 1, n_st),
                                  pct=base + weight * (0.05 + 0.95 * frac))
                    return

        self._set(step="Routing: getting ready", pct=base + weight * 0.04)
        self._sub_run([valhalla_bin("valhalla_build_tiles"), "-c", cfg] + inputs, "tiles", on_line)
        if not os.listdir(os.path.join(bdir, "tiles")):
            raise RuntimeError("the routing build made no data")

    def _sub_run(self, cmd, label, on_line=None):
        self._check()
        self._log("run: " + " ".join(cmd))
        kills_before = oom_kills()
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1,
                             errors="replace")
        self._sub = p
        tail, errors = [], []
        with open(LOGF, "a", buffering=1) as lf:           # line by line, so Show log is always current
            for line in p.stdout:
                lf.write(line)
                t = line.strip()
                tail.append(t)
                tail = tail[-5:]
                if ("[ERROR]" in t and "admin_access" not in t) or "what():" in t or "terminate called" in t \
                        or "Traceback" in t or t.startswith(("RuntimeError", "MemoryError", "OSError")):
                    errors.append(t)
                    errors = errors[-3:]
                if on_line:
                    on_line(line)
                if self._cancel.is_set() and p.poll() is None:
                    p.terminate()
        p.wait()
        self._sub = None
        self._check()
        rc = p.returncode
        if rc != 0:
            kills_after = oom_kills()
            oom = rc in (-9, 137) or (kills_before is not None and kills_after is not None and kills_after > kills_before)
            if oom:
                lim = container_mem_limit()
                self._log("OUT OF MEMORY: the %s step was stopped by Docker (memory limit %s)" % (
                    label, "%.1f GB" % (lim / GiB) if lim else "none"))
                raise RuntimeError(
                    "the %s step ran out of memory. This app may use at most %s. Raise the limit with the command "
                    "shown in ⚙ › Admin › Road data, then press Apply changes again" % (
                        label, "%.1f GB" % (lim / GiB) if lim else "the memory nomad1 has free"))
            why = errors[-1] if errors else ("exit code %s" % rc)
            raise RuntimeError("%s step failed (%s)" % (label, why[:300]))

    def _search(self, bdir, files, base, weight):
        """Build the search index in its own process, so running out of memory can't stop the app."""
        out = os.path.join(bdir, "search.sqlite")
        res = {"count": 0}

        def on_line(line):
            if line.startswith("P "):
                try:
                    _p, f, text = line.rstrip("\n").split(" ", 2)
                    f = float(f)
                    self._set(step=text, pct=base + weight * f, phase_frac=f)
                except ValueError:
                    pass
            elif line.startswith("DONE "):
                try:
                    res["count"] = int(line.split()[1])
                except (IndexError, ValueError):
                    pass

        here = os.path.dirname(os.path.abspath(__file__))
        self._sub_run([sys.executable, os.path.join(here, "search.py"), "build", out,
                       json.dumps([[c, p] for c, p in files])], "search", on_line)
        return res["count"]

    # ---------------- export / import (1.0.2) ----------------
    def _start_job(self, kind, who, **extra):
        with self.lock:
            if self.job and self.job.get("state") == "running":
                raise ValueError("Something is already running in Road data (%s). Wait for it to finish." %
                                 (self.job.get("kind") or "build"))
            self._cancel.clear()
            self.job = {"state": "running", "phase": kind, "step": "Starting…", "pct": 0.0, "kind": kind,
                        "started": int(time.time()), "who": who, "eta_step": None, "message": "",
                        "states": (self.current or {}).get("states", [])}
            self.job.update(extra)

    def _end_job(self, kind, ok, msg, states_=None, hills=False, extra=None):
        self._log(msg)
        with self.lock:
            job = self.job or {}
            h = {"t": int(time.time()), "ok": ok, "message": msg, "kind": kind,
                 "states": states_ or [], "hills": bool(hills), "who": job.get("who"),
                 "seconds": int(time.time() - job.get("started", time.time()))}
            h.update(extra or {})
            self.history.append(h)
            self._save_history()
            self.job = {"state": "done" if ok else "failed", "message": msg, "pct": 1.0 if ok else 0,
                        "step": msg, "phase": "end", "kind": kind, "states": states_ or []}

    def export_estimate(self, hills):
        cur = self.current
        if not cur:
            return 0
        n = dir_size(os.path.join(BUILDS, cur["id"]))
        return n + (dir_size(ELEV) if hills else 0)

    def start_export(self, who, hills):
        if not self.current:
            raise ValueError("There's no road data to export yet. Build it first.")
        need_b = self.export_estimate(hills)
        free = shutil.disk_usage(DATA_ROOT).free
        if need_b * 1.03 + 512 * 1024 ** 2 > free:
            raise ValueError("Not enough free space: the export needs about %.1f GB and %.1f GB is free." % (
                need_b / GiB, free / GiB))
        self._start_job("export", who, hills=bool(hills))
        threading.Thread(target=self._export, args=(bool(hills),), daemon=True).start()

    def export_name(self, hills):
        cur = self.current
        codes = cur.get("states") or []
        label = "US" if set(codes) >= set(states.US_CODES) and len(codes) == len(states.US_CODES) else (
            "-".join(codes) if len(codes) <= 6 else "%d-states" % len(codes))
        return "nomad-navigator-roaddata-%s%s-%s.tar" % (label, "-hills" if hills else "",
                                                        time.strftime("%Y-%m-%d"))

    def _export(self, hills):
        cur = dict(self.current)
        bdir = os.path.join(BUILDS, cur["id"])
        name = self.export_name(hills)
        out = os.path.join(EXPORTS, name)
        part = out + ".part"
        ok, msg = False, ""
        try:
            open(LOGF, "w").close()
            self._log("Export %s (hills=%s)" % (name, hills))
            items = []
            for root, _d, files in os.walk(bdir):
                for fn in sorted(files):
                    if fn in ("valhalla.json",):
                        continue
                    full = os.path.join(root, fn)
                    items.append((full, "build/" + os.path.relpath(full, bdir).replace(os.sep, "/")))
            if hills:
                for root, _d, files in os.walk(ELEV):
                    for fn in sorted(files):
                        if fn.endswith(".hgt.gz") or fn.endswith(".hgt"):
                            full = os.path.join(root, fn)
                            items.append((full, "elevation/" + os.path.relpath(full, ELEV).replace(os.sep, "/")))
            total = sum(os.path.getsize(f) for f, _a in items) or 1
            done = {"n": 0, "last": 0}

            def prog(n):
                done["n"] += n
                if done["n"] - done["last"] > 32 * 1024 ** 2:
                    done["last"] = done["n"]
                    self._check()
                    fr = done["n"] / total
                    self._set(step="Exporting: %.1f of %.1f GB" % (done["n"] / GiB, total / GiB),
                              pct=0.98 * fr, phase_frac=fr)
            manifest = {"format": EXPORT_FORMAT, "format_version": 1, "app_version": APP_VERSION,
                        "valhalla": valhalla_version(), "created": int(time.time()), "meta": cur,
                        "hills": hills, "files": {}}
            with tarfile.open(part, "w", format=tarfile.PAX_FORMAT) as tf:
                for full, arc in items:
                    ti = tf.gettarinfo(full, arc)
                    ti.uid = ti.gid = 0
                    ti.uname = ti.gname = ""
                    with open(full, "rb") as f:
                        r = _HashReader(f, prog)
                        tf.addfile(ti, r)
                    manifest["files"][arc] = [ti.size, r.h.hexdigest()]
                data = json.dumps(manifest, indent=1).encode()
                ti = tarfile.TarInfo("manifest.json")
                ti.size = len(data)
                ti.mtime = int(time.time())
                import io
                tf.addfile(ti, io.BytesIO(data))
            os.replace(part, out)
            ok = True
            msg = "Exported: %s (%s)." % (name, fmt_size(os.path.getsize(out)))
        except Cancelled:
            msg = "Export cancelled."
        except Exception as e:
            msg = "Export stopped: %s." % e
            self._log("ERROR " + repr(e))
        finally:
            if not ok and os.path.exists(part):
                os.remove(part)
            self._end_job("export", ok, msg, cur.get("states"), hills, {"file": name if ok else None})

    def start_import(self, name, who, delete_after=True):
        if not SAFE_NAME.match(name or ""):
            raise ValueError("That file name isn't allowed.")
        path = os.path.join(IMPORTS, name)
        if not os.path.isfile(path):
            raise ValueError("The file isn't in the imports folder.")
        size = os.path.getsize(path)
        free = shutil.disk_usage(DATA_ROOT).free
        if size * 1.03 + 512 * 1024 ** 2 > free:
            raise ValueError("Not enough free space: importing needs about %.1f GB and %.1f GB is free. "
                             "Remove kept downloads or old export files first." % (size / GiB, free / GiB))
        self._start_job("import", who, file=name)
        threading.Thread(target=self._import, args=(path, bool(delete_after)), daemon=True).start()

    def _import(self, path, delete_after):
        bid = time.strftime("%Y%m%d-%H%M%S") + "-import"
        bdir = os.path.join(BUILDS, bid)
        etmp = os.path.join(ROAD, "elevation-import")
        ok, msg, meta, hills = False, "", {}, False
        self._start_peak()
        try:
            open(LOGF, "w").close()
            self._log("Import %s" % os.path.basename(path))
            shutil.rmtree(bdir, ignore_errors=True)
            shutil.rmtree(etmp, ignore_errors=True)
            os.makedirs(bdir)
            total = os.path.getsize(path) or 1
            got = {}
            manifest = None
            done = {"n": 0, "last": 0}
            with open(path, "rb") as raw:
                try:
                    tf = tarfile.open(fileobj=raw, mode="r|")
                except tarfile.TarError:
                    raise ValueError("this isn't a Nomad Navigator road data file")
                for m in tf:
                    self._check()
                    nm = m.name
                    if nm == "manifest.json" and m.isfile():
                        manifest = json.loads(tf.extractfile(m).read())
                        continue
                    if m.isdir():
                        continue
                    parts = nm.split("/")
                    if (not m.isfile() or nm.startswith("/") or ".." in parts or len(parts) < 2
                            or parts[0] not in ("build", "elevation") or "\\" in nm):
                        raise ValueError("the file has an unexpected entry (%s)" % nm[:80])
                    dest = os.path.join(bdir if parts[0] == "build" else etmp, *parts[1:])
                    os.makedirs(os.path.dirname(dest), exist_ok=True)
                    h = hashlib.sha256()
                    src = tf.extractfile(m)
                    with open(dest, "wb") as f:
                        while True:
                            b = src.read(1024 * 1024)
                            if not b:
                                break
                            h.update(b)
                            f.write(b)
                            done["n"] += len(b)
                            if done["n"] - done["last"] > 32 * 1024 ** 2:
                                done["last"] = done["n"]
                                self._check()
                                fr = done["n"] / total
                                self._set(step="Importing: unpacking %.1f of %.1f GB" % (done["n"] / GiB, total / GiB),
                                          pct=0.85 * fr, phase_frac=fr)
                    got[nm] = [m.size, h.hexdigest()]
            # ---- checks ----
            self._set(step="Importing: checking the files", pct=0.86)
            if not manifest or manifest.get("format") != EXPORT_FORMAT:
                raise ValueError("this isn't a Nomad Navigator road data file (no manifest)")
            want = manifest.get("files") or {}
            bad = [k for k, v in want.items() if got.get(k) != v]
            extra = [k for k in got if k not in want]
            if bad or extra:
                nb = len(bad) + len(extra)
                raise ValueError("the file is damaged or incomplete (%d file%s %s match). Copy it again"
                                 % (nb, "" if nb == 1 else "s", "doesn't" if nb == 1 else "don't"))
            theirs, ours = str(manifest.get("valhalla", "?")), valhalla_version()
            if theirs.split(".")[0] != ours.split(".")[0]:
                raise ValueError("it was made with routing engine Valhalla %s, and this app has %s. "
                                 "Export it again from an up-to-date Nomad Navigator, or build here" % (theirs, ours))
            if theirs.split(".")[:2] != ours.split(".")[:2]:
                self._log("Note: made with Valhalla %s, this app has %s; testing it." % (theirs, ours))
            for need_f in ("search.sqlite", "tiles"):
                if not os.path.exists(os.path.join(bdir, need_f)):
                    raise ValueError("the file has no %s" % need_f)
            src_meta = manifest.get("meta") or {}
            hills = bool(manifest.get("hills")) and os.path.isdir(etmp)
            # hills files: add the ones we don't have
            if os.path.isdir(etmp):
                for root, _d, files in os.walk(etmp):
                    for fn in files:
                        s_ = os.path.join(root, fn)
                        d_ = os.path.join(ELEV, os.path.relpath(s_, etmp))
                        os.makedirs(os.path.dirname(d_), exist_ok=True)
                        if not os.path.exists(d_):
                            shutil.move(s_, d_)
            hills = hills or (bool(src_meta.get("hills")) and os.listdir(ELEV) != [])
            cfg = self.make_config(bdir, hills)
            # test search
            self._set(step="Importing: testing search", pct=0.9)
            con = sqlite3.connect(os.path.join(bdir, "search.sqlite"))
            try:
                count = con.execute("SELECT COUNT(*) FROM places").fetchone()[0]
                pts = con.execute("SELECT lat, lon FROM places WHERE lat IS NOT NULL ORDER BY rowid LIMIT 40").fetchall()
            finally:
                con.close()
            if not count:
                raise ValueError("its search data is empty")
            # test a route with the new data, in its own process
            self._set(step="Importing: testing a route", pct=0.93)
            self._test_route(cfg, pts)
            self._set(phase="swap", step="Switching to the imported road data", pct=0.98)
            meta = {"id": bid, "states": src_meta.get("states") or [], "hills": bool(hills),
                    "built": src_meta.get("built") or int(time.time()), "osm_date": src_meta.get("osm_date"),
                    "search_count": count, "routing_bytes": dir_size(os.path.join(bdir, "tiles")),
                    "search_bytes": os.path.getsize(os.path.join(bdir, "search.sqlite")),
                    "imported": int(time.time()), "imported_file": os.path.basename(path)}
            with open(os.path.join(bdir, "meta.json"), "w") as f:
                json.dump(meta, f)
            self._activate(bdir, meta)
            if self.on_import:
                try:
                    self.on_import(meta)
                except Exception as e:
                    self._log("couldn't save the road data settings: %s" % e)
            ok = True
            msg = "Imported: %d states, %s search entries." % (len(meta["states"]), f"{count:,}")
            if delete_after:
                os.remove(path)
                msg += " The import file was deleted to save space."
        except Cancelled:
            msg = "Import cancelled. The road data you had before is still in use."
        except Exception as e:
            msg = "Import stopped: %s. The road data you had before is still in use." % e
            self._log("ERROR " + repr(e))
        finally:
            shutil.rmtree(etmp, ignore_errors=True)
            if not ok:
                shutil.rmtree(bdir, ignore_errors=True)
            peak = self._stop_peak()
            self._end_job("import", ok, msg, meta.get("states"), meta.get("hills"), {"peak_mem": peak})

    def _test_route(self, cfg, pts):
        """Route between a few pairs of search places with the imported data."""
        code = r"""
import json, sys
from valhalla import Actor
a = Actor(sys.argv[1])
pts = json.loads(sys.argv[2])
for i in range(0, len(pts) - 1, 2):
    (la1, lo1), (la2, lo2) = pts[i], pts[i + 1]
    try:
        r = json.loads(a.route(json.dumps({"locations": [{"lat": la1, "lon": lo1}, {"lat": la2, "lon": lo2}],
                                           "costing": "auto"})))
        if r.get("trip"):
            print("OK"); sys.exit(0)
    except Exception as e:
        print("try:", e)
print("FAIL"); sys.exit(3)
"""
        # pairs of nearby places (sorted by position so pairs are close together)
        p = sorted(pts, key=lambda x: (round(x[0], 1), x[1]))[:20]
        r = subprocess.run([sys.executable, "-c", code, cfg, json.dumps(p)], capture_output=True, text=True,
                           timeout=300)
        self._log("route test: " + (r.stdout.strip().splitlines() or ["?"])[-1])
        if r.returncode != 0:
            raise ValueError("a test route with the imported data didn't work (%s)" %
                             ((r.stdout + r.stderr).strip().splitlines() or ["?"])[-1][:160])

    def remove_downloads(self):
        if self.job and self.job.get("state") == "running":
            raise ValueError("Wait for the build to finish.")
        shutil.rmtree(DL, ignore_errors=True)
        os.makedirs(DL, exist_ok=True)

    def remove_hills_files(self):
        if self.job and self.job.get("state") == "running":
            raise ValueError("Wait for the build to finish.")
        shutil.rmtree(ELEV, ignore_errors=True)
        os.makedirs(ELEV, exist_ok=True)


# ---------------- route requests ----------------
COSTING = {"car": "auto", "truck": "truck", "motorcycle": "motorcycle", "bike": "bicycle",
           "walk": "pedestrian", "scooter": "motor_scooter"}


# 1.2.0: languages for spoken and written directions (Valhalla's own translations)
DIR_LANGS = ("en-US", "en-GB", "es-ES", "fr-FR", "de-DE", "it-IT", "pt-PT", "pt-BR", "nl-NL", "sv-SE", "nb-NO", "da-DK",
             "fi-FI", "pl-PL", "cs-CZ", "el-GR")


def build_route_request(body, prefs_units="mi", hills_data=False):
    mode = body.get("mode", "car")
    costing = COSTING.get(mode, "auto")
    avoid = body.get("avoid") or {}
    opts = {}
    if costing in ("auto", "truck", "motorcycle", "motor_scooter"):
        if avoid.get("highways"):
            opts["use_highways"] = 0.0
        if avoid.get("tolls"):
            opts["use_tolls"] = 0.0
        if avoid.get("unpaved"):
            opts["exclude_unpaved"] = True
    if avoid.get("ferries"):
        opts["use_ferry"] = 0.0
    if costing == "truck":
        v = body.get("vehicle") or {}
        ft = 0.3048
        opts["height"] = round(float(v.get("height_ft", 11.5)) * ft, 2)
        opts["width"] = round(float(v.get("width_ft", 8.5)) * ft, 2)
        opts["length"] = round(float(v.get("length_ft", 40)) * ft, 2)
        opts["weight"] = round(float(v.get("weight_lb", 26000)) * 0.000453592, 2)  # metric tons
    if costing in ("bicycle", "pedestrian", "motor_scooter") and hills_data:
        opts["use_hills"] = max(0.0, min(1.0, float(body.get("hills", 0.5))))
    if costing == "bicycle":
        opts["bicycle_type"] = "Hybrid"
    if costing == "pedestrian" and avoid.get("trails_only"):
        opts["walkway_factor"] = 1.0
    locs = []
    stops = body.get("stops") or []
    for i, s in enumerate(stops):
        loc = {"lat": float(s["lat"]), "lon": float(s["lon"])}
        if s.get("area"):
            # the middle of a park or lake can be far from any road: look up to 60 km for one
            loc["search_cutoff"] = 60000
        if i not in (0, len(stops) - 1):
            loc["type"] = "break"
        if s.get("heading") is not None and i == 0:
            loc["heading"] = int(s["heading"]) % 360
            loc["heading_tolerance"] = 60
        locs.append(loc)
    req = {"locations": locs, "costing": costing, "costing_options": {costing: opts},
           "directions_options": {"units": "miles" if prefs_units == "mi" else "kilometers",
                                  "language": body.get("language") if body.get("language") in DIR_LANGS else "en-US"},
           "id": "nn"}
    if body.get("alternates") and len(locs) == 2:
        req["alternates"] = 2
    if hills_data and costing in ("bicycle", "pedestrian"):
        req["elevation_interval"] = 30
    return req


def trim_trip(trip):
    legs = []
    for leg in trip.get("legs", []):
        mans = []
        for m in leg.get("maneuvers", []):
            mans.append({k: m.get(k) for k in (
                "type", "instruction", "verbal_transition_alert_instruction", "verbal_pre_transition_instruction",
                "verbal_post_transition_instruction", "verbal_succinct_transition_instruction",
                "street_names", "begin_street_names", "length", "time", "begin_shape_index", "end_shape_index",
                "toll", "highway", "rough", "gate", "ferry", "roundabout_exit_count", "sign",
                "travel_mode", "travel_type") if m.get(k) is not None})
        legs.append({"shape": leg.get("shape"), "maneuvers": mans, "summary": leg.get("summary", {}),
                     "elevation": leg.get("elevation")})
    s = trip.get("summary", {})
    return {"legs": legs, "summary": {k: s.get(k) for k in ("length", "time", "has_toll", "has_highway",
                                                              "has_ferry", "min_lat", "min_lon", "max_lat",
                                                              "max_lon")},
            "units": trip.get("units")}
