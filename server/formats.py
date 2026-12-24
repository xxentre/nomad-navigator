"""Import / export of places and tracks: CSV, GPX, GeoJSON, KML."""
import csv
import io
import json
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

CSV_FIELDS = ["name", "latitude", "longitude", "address", "notes", "icon", "color", "folder"]


def _strip_ns(root):
    for el in root.iter():
        if isinstance(el.tag, str) and "}" in el.tag:
            el.tag = el.tag.split("}", 1)[1]
    return root


def _num(v):
    try:
        return float(str(v).strip())
    except (TypeError, ValueError):
        return None


def _ok(lat, lon):
    return lat is not None and lon is not None and -90 <= lat <= 90 and -180 <= lon <= 180


def parse(data, filename=""):
    """Returns {"places": [...], "tracks": [...], "kind": "..."}"""
    fn = filename.lower()
    text = data.decode("utf-8-sig", errors="replace")
    head = text.lstrip()[:200].lower()
    if fn.endswith(".gpx") or "<gpx" in head:
        return _gpx(text)
    if fn.endswith(".kml") or "<kml" in head:
        return _kml(text)
    if fn.endswith((".geojson", ".json")) or head.startswith("{"):
        return _geojson(text)
    return _csv(text)


def _csv(text):
    rdr = csv.DictReader(io.StringIO(text))
    if not rdr.fieldnames:
        raise ValueError("The file is empty.")
    keys = {k.strip().lower(): k for k in rdr.fieldnames if k}

    def pick(row, *names):
        for n in names:
            if n in keys and row.get(keys[n]) not in (None, ""):
                return row[keys[n]].strip()
        return ""
    places = []
    for row in rdr:
        lat = _num(pick(row, "latitude", "lat", "y"))
        lon = _num(pick(row, "longitude", "lon", "lng", "long", "x"))
        if not _ok(lat, lon):
            continue
        places.append({"name": pick(row, "name", "title", "label") or "Place", "lat": lat, "lon": lon,
                       "address": pick(row, "address"), "notes": pick(row, "notes", "description", "desc", "comment"),
                       "icon": pick(row, "icon") or "📍", "color": pick(row, "color") or "",
                       "folder_name": pick(row, "folder", "group", "category")})
    if not places:
        raise ValueError("No rows with a latitude and longitude were found. The first line must have column names "
                         "such as name, latitude, longitude.")
    return {"places": places, "tracks": [], "kind": "CSV"}


def _gpx(text):
    root = _strip_ns(ET.fromstring(text))
    places, tracks = [], []
    for w in root.iter("wpt"):
        lat, lon = _num(w.get("lat")), _num(w.get("lon"))
        if _ok(lat, lon):
            places.append({"name": (w.findtext("name") or "Waypoint").strip(), "lat": lat, "lon": lon,
                           "notes": (w.findtext("desc") or w.findtext("cmt") or "").strip(), "icon": "📍"})
    for tag, pt in (("trk", "trkpt"), ("rte", "rtept")):
        for t in root.iter(tag):
            pts = []
            for p in t.iter(pt):
                lat, lon = _num(p.get("lat")), _num(p.get("lon"))
                if _ok(lat, lon):
                    pts.append([round(lat, 6), round(lon, 6)])
            if len(pts) >= 2:
                tracks.append({"name": (t.findtext("name") or ("Track" if tag == "trk" else "Route")).strip(),
                               "track": pts})
    if not places and not tracks:
        raise ValueError("No waypoints, routes or tracks were found in the GPX file.")
    return {"places": places, "tracks": tracks, "kind": "GPX"}


def _kml(text):
    root = _strip_ns(ET.fromstring(text))
    places, tracks = [], []
    for pm in root.iter("Placemark"):
        name = (pm.findtext("name") or "Place").strip()
        desc = (pm.findtext("description") or "").strip()
        pt = pm.find(".//Point/coordinates")
        if pt is not None and pt.text:
            c = pt.text.strip().split(",")
            lon, lat = _num(c[0]), _num(c[1]) if len(c) > 1 else None
            if _ok(lat, lon):
                places.append({"name": name, "lat": lat, "lon": lon, "notes": desc, "icon": "📍"})
            continue
        ls = pm.find(".//LineString/coordinates")
        if ls is not None and ls.text:
            pts = []
            for tok in ls.text.split():
                c = tok.split(",")
                if len(c) >= 2:
                    lon, lat = _num(c[0]), _num(c[1])
                    if _ok(lat, lon):
                        pts.append([round(lat, 6), round(lon, 6)])
            if len(pts) >= 2:
                tracks.append({"name": name, "track": pts})
    if not places and not tracks:
        raise ValueError("No placemarks were found in the KML file.")
    return {"places": places, "tracks": tracks, "kind": "KML"}


def _geojson(text):
    g = json.loads(text)
    feats = g.get("features") if g.get("type") == "FeatureCollection" else [g]
    places, tracks = [], []
    for f in feats or []:
        geom = f.get("geometry") or {}
        props = f.get("properties") or {}
        name = str(props.get("name") or props.get("title") or "Place")
        if geom.get("type") == "Point":
            lon, lat = (geom.get("coordinates") or [None, None])[:2]
            lat, lon = _num(lat), _num(lon)
            if _ok(lat, lon):
                places.append({"name": name, "lat": lat, "lon": lon, "notes": str(props.get("notes") or
                                                                                    props.get("description") or ""),
                               "address": str(props.get("address") or ""), "icon": props.get("icon") or "📍",
                               "color": props.get("color") or "", "folder_name": props.get("folder") or ""})
        elif geom.get("type") in ("LineString", "MultiLineString"):
            lines = [geom["coordinates"]] if geom["type"] == "LineString" else geom["coordinates"]
            pts = []
            for line in lines:
                for c in line:
                    lat, lon = _num(c[1]), _num(c[0])
                    if _ok(lat, lon):
                        pts.append([round(lat, 6), round(lon, 6)])
            if len(pts) >= 2:
                tracks.append({"name": name, "track": pts})
    if not places and not tracks:
        raise ValueError("No points or lines were found in the GeoJSON file.")
    return {"places": places, "tracks": tracks, "kind": "GeoJSON"}


# ---------------- export ----------------
def export_places(places, folders, fmt):
    fname = {f["id"]: f["name"] for f in folders}
    if fmt == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(CSV_FIELDS)
        for p in places:
            w.writerow([p["name"], p["lat"], p["lon"], p.get("address", ""), p.get("notes", ""), p.get("icon", ""),
                        p.get("color", ""), fname.get(p.get("folder"), "My places")])
        return buf.getvalue().encode("utf-8-sig"), "text/csv", "csv"
    if fmt == "gpx":
        out = ['<?xml version="1.0" encoding="UTF-8"?>',
               '<gpx version="1.1" creator="Nomad Navigator" xmlns="http://www.topografix.com/GPX/1/1">']
        for p in places:
            out.append('<wpt lat="%.7f" lon="%.7f"><name>%s</name><desc>%s</desc></wpt>' % (
                p["lat"], p["lon"], escape(p["name"]), escape(p.get("notes", ""))))
        out.append("</gpx>")
        return "\n".join(out).encode(), "application/gpx+xml", "gpx"
    if fmt == "geojson":
        fc = {"type": "FeatureCollection", "features": [
            {"type": "Feature", "geometry": {"type": "Point", "coordinates": [p["lon"], p["lat"]]},
             "properties": {"name": p["name"], "address": p.get("address", ""), "notes": p.get("notes", ""),
                            "icon": p.get("icon", ""), "color": p.get("color", ""),
                            "folder": fname.get(p.get("folder"), "My places")}} for p in places]}
        return json.dumps(fc, indent=1).encode(), "application/geo+json", "geojson"
    if fmt == "kml":
        out = ['<?xml version="1.0" encoding="UTF-8"?>', '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>',
               "<name>Nomad Navigator places</name>"]
        for p in places:
            out.append("<Placemark><name>%s</name><description>%s</description><Point><coordinates>%.7f,%.7f"
                       "</coordinates></Point></Placemark>" % (escape(p["name"]), escape(p.get("notes", "")),
                                                               p["lon"], p["lat"]))
        out.append("</Document></kml>")
        return "\n".join(out).encode(), "application/vnd.google-earth.kml+xml", "kml"
    raise ValueError("Unknown format")
