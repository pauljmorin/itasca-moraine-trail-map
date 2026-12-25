#!/usr/bin/env python3
"""Check parcel coverage of the trail — the ITM port of the full
viewer's parcel-gaps work (commit 03058f9, Nov 27, 2026).

The full viewer needed a "Parcel coverage gaps" layer because its
parcels file (Option A — statewide services only) covered 63.7% of
trail miles: 42 counties / 1,729.58 mi had no parcel data at all.
This viewer is different: its parcels files were pulled per county
for the chapter's own trail, and Hubbard County — the one gap the
full viewer's file has in Minnesota — was already closed here at
pull time (Nov 10, 2026) via the county's own service (see
SOURCES.md "Hubbard County parcels — county fallback").

This script re-derives the coverage measurement from source, so the
"no gaps" claim stays checkable instead of going stale:

  * main chapter trail (site/data/trail.geojson, 119.09 mi) vs
    site/data/parcels.geojson (1,038 parcels: Becker, Cass,
    Clearwater, Hubbard)
  * Star of the North trail (26.73 mi) vs parcels-stn.geojson
  * built Driftless trail (6.34 mi) vs parcels-driftless.geojson
  * NCT inside the Arrowhead reroute polygon (93.92 mi) vs
    parcels-arrowhead.geojson (44,649 parcels)

For each area it measures trail miles with no parcel within 10 m
(crossed parcels touch the line at 0–1 m, so 10 m is already
generous) and within 100 m. A real missing-data gap would be
miles long with no parcel within 100 m; what the measurement
actually finds is sub-200-ft slivers (digitising offsets between
the trail line and parcel edges) and, in the Arrowhead polygon,
trail-on-road / right-of-way stretches with parcels metres away.

Thresholds (a failure exits non-zero, loudly):
  * main / STN / Driftless: uncovered@10m <= 0.10 mi AND
    uncovered@100m == 0.00 mi
  * Arrowhead: every uncovered@10m piece's centroid within 50 m of
    a parcel (road/ROW/digitising, not a data hole)

There is deliberately NO gap layer file and NO panel toggle in this
viewer: a layer with zero features would draw nothing when ticked,
which reads as broken, not as "complete". If a future parcels pull
drops a county, this script fails and the gap layer becomes worth
building then — the full viewer's builder
(scripts/build_parcel_gaps.py in the north-country-trail-full-viewer
repo) is the pattern to follow.

County polygons: TIGER 2024 (~/workspace/nct-parcels-scope/
counties_5070.geojson, EPSG:5070) — the same input the full
viewer's builder used. Lengths measured in EPSG:5070.

Requires shapely + pyproj (the dnr-geopdf venv has both):
  ~/workspace/itasca-trail-map/working/dnr-geopdf/.venv/bin/python \\
      scripts/check_parcel_coverage.py

Usage: python3 scripts/check_parcel_coverage.py
  Exit 0: coverage complete within thresholds (PASS).
  Exit 1: a real gap appeared — reconcile before claiming coverage.
"""

import json
import os
import sys

from shapely.geometry import shape
from shapely import transform as shp_transform
from shapely.strtree import STRtree
from shapely.ops import unary_union
from pyproj import Transformer
import numpy as np

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(REPO, "site", "data")
COUNTIES_5070 = "/home/hatch/workspace/nct-parcels-scope/counties_5070.geojson"

M_PER_MILE = 1609.344
TO_5070 = Transformer.from_crs("EPSG:4326", "EPSG:5070", always_xy=True)
TO_4326 = Transformer.from_crs("EPSG:5070", "EPSG:4326", always_xy=True)
PROJECT = lambda c: np.column_stack(  # noqa: E731
    TO_5070.transform(c[:, 0], c[:, 1]))


def load_lines_5070(path):
    with open(path) as fh:
        gj = json.load(fh)
    return [shp_transform(shape(ft["geometry"]), PROJECT)
            for ft in gj["features"]]


def load_parcels_5070(path):
    with open(path) as fh:
        gj = json.load(fh)
    return [shp_transform(shape(ft["geometry"]), PROJECT)
            for ft in gj["features"]], gj


def line_parts(geom):
    """Yield the LineString parts of a (possibly multi) line geometry."""
    if geom.is_empty:
        return
    for part in getattr(geom, "geoms", [geom]):
        if part.geom_type == "LineString" and part.length > 0:
            yield part


def uncovered_miles(lines, parcels, buffer_m):
    """Trail miles with no parcel within buffer_m metres."""
    near = unary_union([p.buffer(buffer_m) for p in parcels])
    total = 0.0
    pieces = []
    for line in lines:
        for part in line_parts(line.difference(near)):
            total += part.length
            pieces.append(part)
    return total / M_PER_MILE, pieces


def check_area(label, lines, parcels, max_uncovered_10m,
               max_uncovered_100m=0.0):
    total = sum(l.length for l in lines) / M_PER_MILE
    unc10, pieces10 = uncovered_miles(lines, parcels, 10)
    unc100, _ = uncovered_miles(lines, parcels, 100)
    ok = unc10 <= max_uncovered_10m and unc100 <= max_uncovered_100m
    print("%s: trail %.2f mi, parcels %d | no parcel within 10 m: "
          "%.2f mi | within 100 m: %.2f mi — %s"
          % (label, total, len(parcels), unc10, unc100,
             "OK" if ok else "FAIL"))
    return ok, pieces10


def main():
    problems = []

    # --- Main chapter trail, per county (TIGER 2024) ---
    trail = load_lines_5070(os.path.join(DATA, "trail.geojson"))
    parcels, parcels_gj = load_parcels_5070(
        os.path.join(DATA, "parcels.geojson"))
    from collections import Counter
    counts = Counter(ft["properties"].get("county")
                     for ft in parcels_gj["features"])
    print("parcels by county: %s"
          % dict(sorted(counts.items(), key=lambda kv: -kv[1])))

    with open(COUNTIES_5070) as fh:
        gj = json.load(fh)
    mn = {p["GEOID"]: (p["NAME"], shape(ft["geometry"]))
          for ft in gj["features"]
          for p in [ft["properties"]] if p.get("STATEFP") == "27"}
    ttree = STRtree(trail)
    ptree = STRtree(parcels)
    print("main trail by county:")
    for geoid, (name, poly) in sorted(mn.items(), key=lambda kv: kv[1][0]):
        pieces = []
        for idx in ttree.query(poly):
            for part in line_parts(trail[int(idx)].intersection(poly)):
                pieces.append(part)
        if not pieces:
            continue
        total = sum(p.length for p in pieces) / M_PER_MILE
        near = unary_union([p.buffer(10) for p in parcels
                            if p.intersects(poly.buffer(100))])
        unc = sum(p.length for piece in pieces
                  for p in line_parts(piece.difference(near))) / M_PER_MILE
        flag = "" if unc <= 0.10 else "  <-- OVER THRESHOLD"
        print("  %-11s %6.2f mi, %4d parcels, uncovered@10m %.2f mi%s"
              % (name, total, counts.get(name, 0), unc, flag))
        if unc > 0.10:
            problems.append("main trail, %s County: %.2f mi uncovered"
                            % (name, unc))
    ok, _ = check_area("main trail vs parcels.geojson",
                       trail, parcels, 0.10, 0.0)
    if not ok:
        problems.append("main trail coverage outside thresholds")

    # --- Star of the North ---
    stn_trail = load_lines_5070(os.path.join(DATA, "trail-stn.geojson"))
    stn_parcels, _ = load_parcels_5070(
        os.path.join(DATA, "parcels-stn.geojson"))
    ok, _ = check_area("STN trail vs parcels-stn.geojson",
                       stn_trail, stn_parcels, 0.10, 0.0)
    if not ok:
        problems.append("STN trail coverage outside thresholds")

    # --- Driftless (built trail) ---
    dr_trail = load_lines_5070(
        os.path.join(DATA, "driftless-trail.geojson"))
    dr_parcels, _ = load_parcels_5070(
        os.path.join(DATA, "parcels-driftless.geojson"))
    ok, _ = check_area("Driftless trail vs parcels-driftless.geojson",
                       dr_trail, dr_parcels, 0.10, 0.0)
    if not ok:
        problems.append("Driftless trail coverage outside thresholds")

    # --- Arrowhead reroute polygon ---
    with open(os.path.join(DATA,
                           "arrowhead-reroute-polygon.geojson")) as fh:
        poly_gj = json.load(fh)
    poly5070 = shp_transform(shape(poly_gj["features"][0]["geometry"]),
                             PROJECT)
    mn_trail = load_lines_5070(
        os.path.join(DATA, "trail-minnesota.geojson"))
    inside = []
    for line in mn_trail:
        for part in line_parts(line.intersection(poly5070)):
            inside.append(part)
    ah_parcels, _ = load_parcels_5070(
        os.path.join(DATA, "parcels-arrowhead.geojson"))
    ah_tree = STRtree(ah_parcels)
    ok, pieces = check_area(
        "NCT inside Arrowhead polygon vs parcels-arrowhead.geojson",
        inside, ah_parcels, 999.0, 999.0)  # reported, not thresholded
    # Arrowhead threshold: every uncovered piece must have a parcel
    # close by (road / right-of-way / digitising), never a data hole.
    worst = 0.0
    worst_at = None
    for piece in pieces:
        c = piece.centroid
        best = min((c.distance(ah_parcels[int(j)])
                    for j in ah_tree.query(c.buffer(2000))),
                   default=float("inf"))
        if best > worst:
            worst, worst_at = best, c
    lon, lat = TO_4326.transform(worst_at.x, worst_at.y)
    print("  Arrowhead: %d uncovered pieces, farthest from any parcel "
          "%.0f m (at %.4f, %.4f) — %s"
          % (len(pieces), worst, lat, lon,
             "OK" if worst <= 50 else "FAIL"))
    if worst > 50:
        problems.append("Arrowhead: trail %.0f m from nearest parcel "
                        "(%.4f, %.4f) — possible data hole"
                        % (worst, lat, lon))

    if problems:
        print("FAIL — real gap(s) appeared:")
        for p in problems:
            print("  " + p)
        return 1
    print("PASS — parcel coverage complete within thresholds; "
          "no gap layer needed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
