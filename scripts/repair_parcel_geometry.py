#!/usr/bin/env python3
"""Repair triangular parcels in parcels-ownership.geojson (Dec 25 2026).

Root cause: the retained Arrowhead reroute set was simplified at
0.001 degrees (~111 m) in build_parcel_ownership_arrowhead.py, which
collapsed 26,153 of 39,850 reroute parcels to literal triangles
(fan/spike shapes around Wolf Lake in Paul's screenshot). The
statewide adjoining ring at 0.0002 deg (~22 m) added more.

This script re-pulls fresh source geometry (MnGeo compilation +
Hubbard fallback, same services/fields as
build_parcels_ownership_statewide.py) for the trail corridor and
the Arrowhead reroute polygon, then rewrites ONLY the geometry of
site/data/parcels-ownership.geojson, matched by county+parcel_id.
Properties, status, counts and trail_miles are untouched, so the
county-join owner/classification work in the current file survives.

Simplify tolerance 0.00005 deg (~5.5 m) for every status; coords
rounded to 5 dp; invalid results repaired with make_valid and
reduced to polygonal parts; degenerate results fall back to the
unsimplified source ring. Features with no parcel_id (19) or no
source match keep their current geometry and are reported.

Usage: python3 scripts/repair_parcel_geometry.py [--dry-run]
Needs shapely + requests. Candidate pulls cache in /tmp.
"""
import json, math, sys, collections
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_parcels_ownership_statewide import (
    pull, map_mngeo, map_hubbard, is_parcel_mngeo, valid_geom, ROOT, BASE)
from shapely.geometry import shape, mapping, Polygon, MultiPolygon
from shapely import make_valid
from shapely.ops import unary_union

TOL = 0.00005  # ~5.5 m; 0.001 collapsed parcels to triangles


def envelopes():
    trail = json.load(open(BASE / "trail-minnesota.geojson"))
    cells = set()
    for f in trail["features"]:
        g = shape(f["geometry"])
        for part in getattr(g, "geoms", [g]):
            n = max(2, int(part.length / 0.01))
            for i in range(n + 1):
                p = part.interpolate(i / n, normalized=True)
                cells.add((math.floor(p.x / 0.05), math.floor(p.y / 0.05)))
    # Arrowhead reroute polygon bbox cells near the polygon
    poly = shape(json.load(open(
        ROOT / "site/buildout/data/corridor-2004.geojson")
    )["features"][0]["geometry"])
    near = poly.buffer(0.1)
    minx, miny, maxx, maxy = poly.bounds
    cx = math.floor(minx / 0.05)
    while cx * 0.05 < maxx:
        cy = math.floor(miny / 0.05)
        while cy * 0.05 < maxy:
            from shapely.geometry import Point
            if near.contains(Point(cx * 0.05 + 0.025, cy * 0.05 + 0.025)):
                cells.add((cx, cy))
            cy += 1
        cx += 1
    pad = 0.01
    return [{"xmin": cx * 0.05 - pad, "ymin": cy * 0.05 - pad,
             "xmax": (cx + 1) * 0.05 + pad, "ymax": (cy + 1) * 0.05 + pad}
            for cx, cy in sorted(cells)]


def polygonal(g):
    if g is None or g.is_empty:
        return None
    if not g.is_valid:
        try:
            g = make_valid(g)
        except Exception:
            # mixed-dimension collections: keep polygonal parts only
            parts0 = [p for p in getattr(g, "geoms", [g])
                      if p.geom_type in ("Polygon", "MultiPolygon")]
            if not parts0:
                return None
            g = unary_union(parts0)
            if not g.is_valid:
                g = g.buffer(0)
    parts = []
    geoms = g.geoms if hasattr(g, "geoms") else [g]
    for p in geoms:
        if p.geom_type == "Polygon" and p.area > 0 \
                and len(set(p.exterior.coords)) >= 3:
            parts.append(p)
        elif p.geom_type == "MultiPolygon":
            parts.extend(q for q in p.geoms if q.area > 0
                         and len(set(q.exterior.coords)) >= 3)
    if not parts:
        return None
    g = unary_union(parts)
    return g if g.area > 0 else None


def rnd(c):
    if isinstance(c, (list, tuple)):
        if c and isinstance(c[0], (int, float)):
            return [round(c[0], 5), round(c[1], 5)]
        return [rnd(x) for x in c]
    return c


def process(g, tol=TOL):
    for cand in (g.simplify(tol, preserve_topology=True), g):
        cand = polygonal(cand)
        if cand is None:
            continue
        for _ in range(2):  # round, then repair any rounding damage
            geom = mapping(cand)
            geom["coordinates"] = rnd(geom["coordinates"])
            cand = polygonal(shape(geom))
            if cand is None:
                break
        if cand is not None:
            geom = mapping(cand)
            geom["coordinates"] = rnd(geom["coordinates"])
            if polygonal(shape(geom)) is not None:
                return geom
    return None


def main():
    dry = "--dry-run" in sys.argv
    envs = envelopes()
    print(f"query envelopes: {len(envs)}")
    config = json.loads((ROOT / "config" / "chapter.json").read_text())
    psrc = config["data_sources"]["parcels_mn"]
    mngeo_url = f"{psrc['service_root'].rstrip('/')}/{psrc['layer_id']}"
    fields = ("county_pin,state_pin,co_name,owner_name,own_add_l1,own_add_l2,"
              "own_add_l3,own_add_l4,acres_poly,acres_deed,useclass1,xuseclass1,"
              "ownership,Shape__Area")
    print("MnGeo pull (corridor + reroute polygon)...")
    raw = pull(mngeo_url, envs, fields, "parcels-repair-mngeo-candidates.json")
    by_key = collections.defaultdict(list)
    for f in raw:
        p = f.get("properties") or {}
        if not is_parcel_mngeo(p):
            continue
        g = valid_geom(f.get("geometry"))
        if g is not None:
            m = map_mngeo(p)
            if m["parcel_id"]:
                by_key[(m["county"], m["parcel_id"])].append(g)
    hub = psrc["fallback_county_services"]["hubbard"]
    hub_url = f"{hub['service_root'].rstrip('/')}/{hub['layer_id']}"
    print("Hubbard pull...")
    for f in pull(hub_url, envs, "*", "parcels-repair-hubbard-candidates.json"):
        g = valid_geom(f.get("geometry"))
        if g is not None:
            m = map_hubbard(f.get("properties") or {})
            if m["parcel_id"]:
                by_key[(m["county"], m["parcel_id"])].append(g)
    print(f"source keys: {len(by_key)}")

    path = BASE / "parcels-ownership.geojson"
    data = json.load(open(path))
    matched = unmatched = noid = failed = 0
    unmatched_by = collections.Counter()
    for f in data["features"]:
        p = f["properties"]
        if not p.get("parcel_id"):
            noid += 1
            continue
        cands = by_key.get((p["county"], p["parcel_id"]))
        if not cands:
            unmatched += 1
            unmatched_by[(p["county"], p["status"])] += 1
            print(f"  unmatched kept: {p['county']} {p['parcel_id']} {p['status']}")
            continue
        if len(cands) == 1:
            src = cands[0]
        else:  # duplicate IDs in source: best overlap with current shape
            cur = shape(f["geometry"])
            src = max(cands, key=lambda g: g.intersection(cur).area)
        geom = process(src)
        if geom is None:
            failed += 1
            print(f"  process-failed kept: {p['county']} {p['parcel_id']} {p['status']}")
            continue
        f["geometry"] = geom
        matched += 1
    print(f"matched {matched}, unmatched {unmatched} {dict(unmatched_by)}, "
          f"no-id kept {noid}, process-failed kept {failed}, "
          f"total {len(data['features'])}")
    blob = json.dumps(data)
    print(f"output size {len(blob)/1e6:.1f} MB")
    if dry:
        print("dry run, not written")
        return 0
    path.write_text(blob)
    print(f"wrote {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
