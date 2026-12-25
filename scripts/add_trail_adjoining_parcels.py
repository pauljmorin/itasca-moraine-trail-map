#!/usr/bin/env python3
"""Add trail-adjoining parcels missed by the crossed-parcel ring.

Root cause (Paul's Dec 25 2026 screenshot, MN miles 101-104,
Pearce Lake / Otter Tail River): where the trail runs on a road,
parcels across the right-of-way front the trail but neither touch
the line (crossed = <=1 m) nor touch a crossed parcel (adjoining
ring = boundary <=3 m of a crossed parcel) -- the ROW gap is
typically 9-22 m, and the parcel opposite is often not the crossed
one. 11 such parcels sat within 30 m of the line in that bbox;
statewide 779 source parcels within 30 m of the line were excluded
(St. Louis 391, Itasca 305, Becker 62, Otter Tail 19, Wilkin 2).

Fix: adjoining also includes any source parcel whose boundary is
within 30 m of the trail line itself (highway ROW half-width plus
line offset). This script appends those parcels, status
"adjoining", to site/data/parcels-ownership.geojson, matched/
deduped by county+parcel_id against the existing file, so it is
idempotent. Existing features' properties and geometry are
untouched. New geometry uses the Dec 25 repair processing
(simplify 0.00005 deg ~5.5 m, coords 5 dp, make_valid) -- never
the 111 m tolerance that made triangles. Output JSON is compact
(separators) to keep the single file under 25 MB.

Usage: python3 scripts/add_trail_adjoining_parcels.py [--dry-run]
Needs shapely + requests. Candidate pulls cache in /tmp.
"""
import json, math, sys, collections
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_parcels_ownership_statewide import (
    pull, map_mngeo, map_hubbard, is_parcel_mngeo, valid_geom,
    classify, ROOT, BASE, SX)
from repair_parcel_geometry import process
from shapely.geometry import shape
from shapely.ops import unary_union
from shapely.affinity import scale
from shapely.strtree import STRtree

TRAIL_ADJOIN_M = 30.0


def main():
    dry = "--dry-run" in sys.argv
    trail = json.load(open(BASE / "trail-minnesota.geojson"))
    lines = [shape(f["geometry"]) for f in trail["features"]]
    line_scaled = scale(unary_union(lines), xfact=SX, yfact=1.0,
                        origin=(0, 0))
    cells = set()
    for g in lines:
        for part in getattr(g, "geoms", [g]):
            n = max(2, int(part.length / 0.01))
            for i in range(n + 1):
                p = part.interpolate(i / n, normalized=True)
                cells.add((math.floor(p.x / 0.05),
                           math.floor(p.y / 0.05)))
    pad = 0.01
    envs = [{"xmin": cx * 0.05 - pad, "ymin": cy * 0.05 - pad,
             "xmax": (cx + 1) * 0.05 + pad,
             "ymax": (cy + 1) * 0.05 + pad}
            for cx, cy in sorted(cells)]
    config = json.loads((ROOT / "config" / "chapter.json").read_text())
    psrc = config["data_sources"]["parcels_mn"]
    mngeo_url = f"{psrc['service_root'].rstrip('/')}/{psrc['layer_id']}"
    fields = ("county_pin,state_pin,co_name,owner_name,own_add_l1,"
              "own_add_l2,own_add_l3,own_add_l4,acres_poly,acres_deed,"
              "useclass1,xuseclass1,ownership,Shape__Area")
    print("MnGeo pull...")
    raw = pull(mngeo_url, envs, fields,
               "parcels-statewide-mngeo-candidates.json")
    cands = []
    for f in raw:
        p = f.get("properties") or {}
        if not is_parcel_mngeo(p):
            continue
        g = valid_geom(f.get("geometry"))
        if g is not None:
            cands.append((map_mngeo(p), g))
    hub = psrc["fallback_county_services"]["hubbard"]
    hub_url = f"{hub['service_root'].rstrip('/')}/{hub['layer_id']}"
    print("Hubbard pull...")
    for f in pull(hub_url, envs, "*",
                  "parcels-statewide-hubbard-candidates.json"):
        g = valid_geom(f.get("geometry"))
        if g is not None:
            cands.append((map_hubbard(f.get("properties") or {}), g))
    print(f"candidates {len(cands)}")

    # group duplicate county+parcel_id parts (source splits some
    # parcels into multiple features)
    grouped = {}
    for m, g in cands:
        key = (m["county"], m["parcel_id"])
        if m["parcel_id"] and key in grouped:
            grouped[key][1].append(g)
        elif m["parcel_id"]:
            grouped[key] = (m, [g])
        else:
            grouped[(m["county"], None, id(g))] = (m, [g])
    items = [(m, unary_union(gs) if len(gs) > 1 else gs[0])
             for m, gs in grouped.values()]
    print(f"grouped {len(items)}")

    path = BASE / "parcels-ownership.geojson"
    data = json.load(open(path))
    exist_keys = {(f["properties"]["county"],
                   f["properties"]["parcel_id"])
                  for f in data["features"]
                  if f["properties"].get("parcel_id")}
    print(f"existing {len(data['features'])} features, "
          f"{len(exist_keys)} keys")

    scaled = [scale(g, xfact=SX, yfact=1.0, origin=(0, 0))
              for _, g in items]
    tree = STRtree(scaled)
    buf = line_scaled.buffer(TRAIL_ADJOIN_M / 1000.0 / 111.195)
    added, failed = [], 0
    for i in tree.query(buf, predicate="intersects"):
        i = int(i)
        m, g = items[i]
        if m["parcel_id"] and (m["county"], m["parcel_id"]) in exist_keys:
            continue
        d_m = scaled[i].distance(line_scaled) * 111195
        if d_m > TRAIL_ADJOIN_M:
            continue
        geom = process(g)
        if geom is None:
            failed += 1
            print(f"  process-failed skipped: {m['county']} "
                  f"{m['parcel_id']} d={d_m:.1f}m")
            continue
        added.append({"type": "Feature", "geometry": geom,
                      "properties": {
                          "parcel_id": m.get("parcel_id"),
                          "county": m.get("county"),
                          "ownership_class": classify(m),
                          "acres": m.get("acres") or 0,
                          "owner": m.get("owner"),
                          "owner_address": m.get("owner_address"),
                          "trail_miles": 0, "status": "adjoining"}})
    print(f"to add {len(added)} "
          f"{dict(collections.Counter(f['properties']['county'] for f in added))} "
          f"process-failed {failed}")
    if dry:
        print("dry run, not written")
        return 0

    data["features"].extend(added)
    blob = json.dumps(data, separators=(",", ":"))
    path.write_text(blob)
    print(f"wrote {path}: {len(data['features'])} features, "
          f"{len(blob)/1e6:.2f} MB")

    # refresh summary counts from the file just written
    spath = BASE / "parcels-ownership-summary.json"
    summary = json.load(open(spath))
    feats = data["features"]
    summary["note"] = (
        "Crossed = trail line crosses/touches parcel (<=1 m); "
        "adjoining = boundary within 3 m of a crossed parcel OR "
        "within 30 m of the trail line (road right-of-way frontage, "
        "added Dec 25 2026); in-reroute-polygon = Arrowhead planning "
        "polygon only. Owner name/address published per Paul Nov 10 "
        "2026 ruling. Trail miles approx.")
    summary["totals"] = {
        "parcels": len(feats),
        "by_status": dict(collections.Counter(
            f["properties"]["status"] for f in feats)),
        "crossed_trail_miles": round(sum(
            f["properties"].get("trail_miles") or 0 for f in feats), 2)}
    summary["by_class"] = dict(collections.Counter(
        f["properties"]["ownership_class"] for f in feats).most_common())
    summary["by_county"] = dict(collections.Counter(
        f["properties"]["county"] for f in feats).most_common())
    summary["crossed_by_county"] = dict(collections.Counter(
        f["properties"]["county"] for f in feats
        if f["properties"]["status"] == "crossed").most_common())
    spath.write_text(json.dumps(summary, indent=1))
    print(json.dumps(summary["totals"], indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
