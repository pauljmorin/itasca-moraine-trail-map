#!/usr/bin/env python3
"""Statewide ownership parcel layer (Paul, Dec 25 2026).

One layer replacing the five parcel layers: parcels the Minnesota
NCT line crosses (trail_miles > 0) plus the adjoining ring one
parcel deep (crossed = line crosses/touches or within 1 m;
adjoining = boundary within 3 m of a crossed parcel OR within
30 m of the trail line itself -- road right-of-way frontage,
added Dec 25 2026 after Paul spotted parcels missing across the
road at MN miles 101-104; see add_trail_adjoining_parcels.py),
statewide, colored by ownership class
(classify() from build_parcel_ownership_arrowhead.py), PLUS the
full Arrowhead reroute polygon set retained from
parcels-arrowhead-ownership.geojson (planning area), deduped.

Sources: MnGeo "Parcels, Compiled from Opt-In Open Data Counties"
(layer 0) for opt-in counties; Hubbard County Tax Parcels service
(Hubbard is not in the compilation). Owner name/address published
per Paul's Nov 10 2026 ruling, reconfirmed Dec 25 2026.
Needs shapely + requests. Usage:
  python3 scripts/build_parcels_ownership_statewide.py
"""
import json, math, re, collections, sys, time, os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import requests
from shapely.geometry import shape, mapping
from shapely import make_valid
from shapely.strtree import STRtree
from shapely.ops import unary_union
from shapely.affinity import scale

ROOT = Path(__file__).resolve().parent.parent
BASE = ROOT / "site" / "data"
MI_LAT = 69.0
MI_LON = 69.0 * math.cos(math.radians(47.5))
KM_LON = 75.93
# scaled coords: x in km-ish units for distance tests
SX = KM_LON / 111.195

def classify(p):
    o = (p.get("owner") or "").upper()
    lc = (p.get("land_class") or "")
    lcu = lc.upper()
    if "FEDERAL" in lcu or "UNITED STATES" in o or re.search(r"\bU\.?S\.?A\.?\b", o) or "FOREST SERVICE" in o:
        return "federal-usfs" if ("FOREST" in lcu or "FOREST" in o) else "federal-other"
    if "BAND OF" in o or "TRIBE" in o or "RESERVATION" in o or ("OJIBWE" in o) or ("CHIPPEWA" in o and "BAND" in o):
        return "tribal"
    if "TAX FORFEIT" in lcu or "TAX FORFEIT" in o:
        return "county-tax-forfeited"
    if re.search(r"STATE OF (MN|MINNESOTA)|ST OF MN|MINNESOTA, STATE|STATE OF MINN|MINNESOTA STATE|STATE, MINNESOTA|MN STATE|DEPT OF NATURAL|DEPARTMENT OF NATURAL|MINN DEPT|MN DNR", o) or lcu.startswith("STATE "):
        return "state"
    if "COUNTY" in o or re.search(r"\bCO OF\b", o):
        return "county"
    if "CITY OF" in o or "TOWNSHIP" in o or " TWP" in o or "MUNICIPAL" in lcu or "SCHOOL" in o or "ISD" in o:
        return "municipal"
    if re.search(r"RAILROAD|RAILWAY|POWER|ELECTRIC|UTILITY|PIPELINE|TELEPHONE", o):
        return "utility-rail"
    if re.search(r"POTLATCH|WEYERHAEUSER|BOISE|TIMBER|FOREST PRODUCTS|LUMBER|PAPER CO|RAYONIER|MOLPUS|HANCOCK|CAMPBELL GROUP|FORESTAR|PLUM CREEK", o):
        return "private-industrial"
    if re.search(r"CONSERVANCY|LAND TRUST|NATURE|AUDUBON|DUCKS UNLIMITED|PHEASANTS|TROUT UNLIMITED", o):
        return "private-conservation"
    if not o.strip():
        return "unknown"
    return "private-other"

def get_json(url, params=None, retries=4):
    last = None
    for a in range(retries):
        try:
            r = requests.get(url, params=params, timeout=180)
            r.raise_for_status()
            return r.json()
        except Exception as e:
            last = e; time.sleep(2 * (a + 1))
    raise RuntimeError(f"GET {url} failed: {last}")

def fetch_ids(layer_url, envelope):
    params = {"where": "1=1",
              "geometry": json.dumps({**envelope, "spatialReference": {"wkid": 4326}}),
              "geometryType": "esriGeometryEnvelope",
              "spatialRel": "esriSpatialRelIntersects",
              "returnIdsOnly": "true", "f": "json"}
    d = get_json(f"{layer_url}/query", params)
    return d.get("objectIdFieldName", "objectid"), d.get("objectIds") or []

def fetch_chunk(layer_url, oid_field, ids, fields):
    where = f"{oid_field} IN ({','.join(str(i) for i in ids)})"
    params = {"where": where, "outFields": fields, "outSR": "4326",
              "f": "geojson", "returnGeometry": "true"}
    feats = get_json(f"{layer_url}/query", params).get("features", [])
    if len(feats) != len(ids):
        if len(ids) == 1:
            raise RuntimeError(f"feature {ids[0]} unfetchable from {layer_url}")
        mid = len(ids) // 2
        return (fetch_chunk(layer_url, oid_field, ids[:mid], fields)
                + fetch_chunk(layer_url, oid_field, ids[mid:], fields))
    return feats

def pull(layer_url, envelopes, fields, cache_name):
    cache = Path("/tmp") / cache_name
    if cache.exists():
        print(f"  using cached candidates {cache}")
        return json.loads(cache.read_text())
    with ThreadPoolExecutor(max_workers=8) as ex:
        results = list(ex.map(lambda env: fetch_ids(layer_url, env), envelopes))
    oid_field = results[0][0] if results else "objectid"
    id_set = set()
    for _, ids in results:
        id_set.update(ids)
    ids = sorted(id_set)
    print(f"  candidate ids: {len(ids)}", flush=True)
    chunks = [ids[i:i+500] for i in range(0, len(ids), 500)]
    with ThreadPoolExecutor(max_workers=8) as ex:
        parts = list(ex.map(lambda c: fetch_chunk(layer_url, oid_field, c, fields), chunks))
    feats = [f for part in parts for f in part]
    cache.write_text(json.dumps(feats))
    print(f"  fetched {len(feats)}, cached {cache}", flush=True)
    return feats

def clean(v):
    if v is None: return None
    s = str(v).strip()
    return s or None

def join_parts(vals, sep=", "):
    parts = [clean(v) for v in vals]
    parts = [x for x in parts if x]
    return sep.join(parts) or None

def map_mngeo(p):
    acres = p.get("acres_poly") or p.get("acres_deed")
    if not acres and p.get("Shape__Area"):
        acres = round(float(p["Shape__Area"]) / 4046.8564224, 2)
    return {"parcel_id": clean(p.get("county_pin")) or clean(p.get("state_pin")),
            "county": clean(p.get("co_name")),
            "land_class": clean(p.get("useclass1")) or clean(p.get("xuseclass1")) or clean(p.get("ownership")),
            "acres": acres,
            "owner": clean(p.get("owner_name")),
            "owner_address": join_parts([p.get(k) for k in
                ("own_add_l1", "own_add_l2", "own_add_l3", "own_add_l4")])}

def map_hubbard(p):
    city = join_parts([clean(p.get("PICITY")),
                       join_parts([p.get("PISTATE"), p.get("PIZIPCD6") or p.get("PIZIPCD4")], " ")])
    return {"parcel_id": clean(p.get("hubbgis_GIS_Parcels_PIN")),
            "county": "Hubbard",
            "land_class": clean(p.get("Class1")) or clean(p.get("EXCLS1_DSC")),
            "acres": p.get("hubbgis_GIS_Parcels_Acres") or p.get("PYACRES"),
            "owner": join_parts([p.get("PINAME1"), p.get("PINAME2")], " "),
            "owner_address": join_parts([p.get("PIADRLN1"), p.get("PIADRLN2"), city])}

def is_parcel_mngeo(p):
    state_pin = p.get("state_pin") or ""
    pin_body = state_pin.split("-")[-1] if "-" in state_pin else state_pin
    return bool(p.get("county_pin") or pin_body or p.get("owner_name")
                or p.get("useclass1") or p.get("xuseclass1") or p.get("ownership"))

def valid_geom(gj):
    try:
        g = shape(gj)
    except Exception:
        return None
    if g.is_empty:
        return None
    if not g.is_valid:
        g = make_valid(g)
        if g.geom_type == "GeometryCollection":
            parts = [p for p in g.geoms if p.geom_type in ("Polygon", "MultiPolygon")]
            if not parts: return None
            g = unary_union(parts)
    return g

def main():
    trail = json.load(open(BASE / "trail-minnesota.geojson"))
    lines = [shape(f["geometry"]) for f in trail["features"]]
    line_union = unary_union(lines)
    line_scaled = scale(line_union, xfact=SX, yfact=1.0, origin=(0, 0))
    print(f"trail features {len(lines)}")

    # grid cells (0.05 deg) the line passes through, envelope padded
    cells = set()
    for g in lines:
        for part in getattr(g, "geoms", [g]):
            n = max(2, int(part.length / 0.01))
            for i in range(n + 1):
                p = part.interpolate(i / n, normalized=True)
                cells.add((math.floor(p.x / 0.05), math.floor(p.y / 0.05)))
    pad = 0.01
    envelopes = [{"xmin": cx * 0.05 - pad, "ymin": cy * 0.05 - pad,
                  "xmax": (cx + 1) * 0.05 + pad, "ymax": (cy + 1) * 0.05 + pad}
                 for cx, cy in sorted(cells)]
    print(f"query envelopes: {len(envelopes)}")

    config = json.loads((ROOT / "config" / "chapter.json").read_text())
    psrc = config["data_sources"]["parcels_mn"]
    mngeo_url = f"{psrc['service_root'].rstrip('/')}/{psrc['layer_id']}"
    fields = ("county_pin,state_pin,co_name,owner_name,own_add_l1,own_add_l2,"
              "own_add_l3,own_add_l4,acres_poly,acres_deed,useclass1,xuseclass1,"
              "ownership,Shape__Area")
    print("MnGeo pull...")
    raw = pull(mngeo_url, envelopes, fields, "parcels-statewide-mngeo-candidates.json")
    candidates = []
    for f in raw:
        p = f.get("properties") or {}
        if not is_parcel_mngeo(p):
            continue
        g = valid_geom(f.get("geometry"))
        if g is not None:
            candidates.append((map_mngeo(p), g))
    print(f"MnGeo candidates: {len(candidates)}")

    hub = psrc["fallback_county_services"]["hubbard"]
    hub_url = f"{hub['service_root'].rstrip('/')}/{hub['layer_id']}"
    print("Hubbard pull...")
    raw_h = pull(hub_url, envelopes, "*", "parcels-statewide-hubbard-candidates.json")
    nh = 0
    for f in raw_h:
        g = valid_geom(f.get("geometry"))
        if g is not None:
            candidates.append((map_hubbard(f.get("properties") or {}), g)); nh += 1
    print(f"Hubbard candidates: {nh}; total {len(candidates)}")

    # crossed: scaled distance to line <= 1 m (0.001 km / 111.195)
    tol_deg = 0.001 / 111.195
    scaled = [scale(g, xfact=SX, yfact=1.0, origin=(0, 0)) for _, g in candidates]
    tree = STRtree(scaled)
    near = tree.query(line_scaled.buffer(tol_deg), predicate="intersects")
    crossed_idx = set()
    trail_miles = {}
    for i in near:
        i = int(i)
        inter = line_union.intersection(candidates[i][1])
        length = 0.0
        for part in getattr(inter, "geoms", [inter]):
            cs = list(getattr(part, "coords", []))
            for (x1, y1), (x2, y2) in zip(cs, cs[1:]):
                length += math.hypot((x2 - x1) * MI_LON, (y2 - y1) * MI_LAT)
        crossed_idx.add(i)
        trail_miles[i] = round(length, 3)
    print(f"crossed: {len(crossed_idx)}")

    # adjoining: boundary within 3 m of a crossed parcel boundary,
    # OR within 30 m of the trail line itself (parcels fronting the
    # road across the right-of-way from crossed parcels; Dec 25 2026)
    ring_tol = 0.003 / 111.195
    crossed_scaled = [scaled[i] for i in crossed_idx]
    ctree = STRtree(crossed_scaled)
    adjoining_idx = set()
    for i, g in enumerate(scaled):
        if i in crossed_idx:
            continue
        for j in ctree.query(g.buffer(ring_tol), predicate="intersects"):
            if g.distance(crossed_scaled[int(j)]) <= ring_tol:
                adjoining_idx.add(i)
                break
    trail_tol = 0.030 / 111.195
    for i in tree.query(line_scaled.buffer(trail_tol),
                        predicate="intersects"):
        i = int(i)
        if i not in crossed_idx and \
                scaled[i].distance(line_scaled) <= trail_tol:
            adjoining_idx.add(i)
    print(f"adjoining: {len(adjoining_idx)}")

    def rnd(c):
        if isinstance(c, (list, tuple)):
            if c and isinstance(c[0], (int, float)):
                return [round(c[0], 5), round(c[1], 5)]
            return [rnd(x) for x in c]
        return c

    def feature(props, g, status, miles, tol):
        geom = mapping(g.simplify(tol, preserve_topology=True))
        geom["coordinates"] = rnd(geom["coordinates"])
        return {"type": "Feature", "geometry": geom, "properties": {
            "parcel_id": props.get("parcel_id"), "county": props.get("county"),
            "ownership_class": classify(props), "acres": props.get("acres") or 0,
            "owner": props.get("owner"), "owner_address": props.get("owner_address"),
            "trail_miles": miles, "status": status}}

    out = []
    statewide_keys = {}
    for i in sorted(crossed_idx):
        p, g = candidates[i]
        f = feature(p, g, "crossed", trail_miles[i], 0.00005)
        out.append(f)
        statewide_keys[(p.get("county"), p.get("parcel_id"))] = f
    for i in sorted(adjoining_idx):
        p, g = candidates[i]
        # 0.00005 (~5.5 m), not 0.0002: 22 m simplification made
        # adjoining parcels triangular (Dec 25 2026 repair).
        f = feature(p, g, "adjoining", 0, 0.00005)
        out.append(f)
        statewide_keys.setdefault((p.get("county"), p.get("parcel_id")), f)

    # Arrowhead polygon retained, deduped against statewide set.
    # WARNING: retained geometry must be simplified at <=0.00005 deg.
    # The Dec 16 file used 0.001 for non-crossed parcels and 26k
    # reroute parcels rendered as triangles; repaired Dec 25 2026 by
    # scripts/repair_parcel_geometry.py (fresh source geometry).
    arrow = json.load(open(BASE / "parcels-arrowhead-ownership.geojson"))
    n_arrow_added = n_arrow_merged = 0
    for f in arrow["features"]:
        p = f["properties"]
        key = (p.get("county"), p.get("parcel_id"))
        if key in statewide_keys and p.get("parcel_id"):
            # statewide version wins; keep Arrowhead trail_miles if larger
            sw = statewide_keys[key]["properties"]
            if (p.get("trail_miles") or 0) > (sw.get("trail_miles") or 0):
                sw["trail_miles"] = p["trail_miles"]
                if sw["status"] == "adjoining":
                    sw["status"] = "crossed"
            n_arrow_merged += 1
            continue
        props = dict(p)
        props["status"] = ("crossed" if (p.get("trail_miles") or 0) > 0
                           else "in-reroute-polygon")
        out.append({"type": "Feature", "geometry": f["geometry"], "properties": props})
        n_arrow_added += 1
    print(f"arrowhead added {n_arrow_added}, merged/deduped {n_arrow_merged}")

    # dedupe exact county+parcel_id duplicates within statewide pull
    seen, deduped = {}, []
    for f in out:
        p = f["properties"]
        key = (p.get("county"), p.get("parcel_id"))
        if p.get("parcel_id") and key in seen:
            prev = seen[key]["properties"]
            rank = {"crossed": 2, "adjoining": 1, "in-reroute-polygon": 0}
            if rank.get(p["status"], 0) > rank.get(prev["status"], 0):
                prev.update(p)
            continue
        if p.get("parcel_id"):
            seen[key] = f
        deduped.append(f)
    out = deduped
    print(f"total features: {len(out)}")

    by_status = collections.Counter(f["properties"]["status"] for f in out)
    by_class = collections.Counter(f["properties"]["ownership_class"] for f in out)
    by_county = collections.Counter(f["properties"]["county"] for f in out)
    crossed_by_county = collections.Counter(
        f["properties"]["county"] for f in out if f["properties"]["status"] == "crossed")
    summary = {
        "date": time.strftime("%Y-%m-%d", time.gmtime()),
        "source": "MnGeo parcel compilation (opt-in counties) + Hubbard County Tax Parcels; Arrowhead reroute polygon set retained; NCTA Minnesota trail line",
        "note": "Crossed = trail line crosses/touches parcel (<=1 m); adjoining = boundary within 3 m of a crossed parcel OR within 30 m of the trail line (road right-of-way frontage, added Dec 25 2026); in-reroute-polygon = Arrowhead planning polygon only. Owner name/address published per Paul Nov 10 2026 ruling. Trail miles approx.",
        "totals": {"parcels": len(out), "by_status": dict(by_status),
                   "crossed_trail_miles": round(sum(
                       f["properties"].get("trail_miles") or 0 for f in out), 2)},
        "by_class": dict(by_class.most_common()),
        "by_county": dict(by_county.most_common()),
        "crossed_by_county": dict(crossed_by_county.most_common()),
    }
    with open(BASE / "parcels-ownership.geojson", "w") as fh:
        # compact separators keep the single file under 25 MB
        json.dump({"type": "FeatureCollection", "features": out}, fh,
                  separators=(",", ":"))
    with open(BASE / "parcels-ownership-summary.json", "w") as fh:
        json.dump(summary, fh, indent=1)
    print(json.dumps(summary, indent=1))
    return 0

if __name__ == "__main__":
    sys.exit(main())
