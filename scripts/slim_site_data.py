#!/usr/bin/env python3
"""Slim the map's GeoJSON layers without changing what anyone sees
(roadmap Dec 19, 2026).

Many pulls write coordinates with 14-18 decimal places, which is far
finer than a map can draw (6 decimals is about 0.1 m). The extra
digits barely compress, so they dominate download size: rounding the
36 affected layers to 6 decimals roughly halves what browsers
download for them (measured 43 MB -> 19 MB gzipped).

Two operations, both deterministic and re-runnable:

1. Round every coordinate in site/data/*.geojson and
   site/buildout/data/*.geojson to --decimals (default 6).
2. For the statewide display-only line layers listed in SIMPLIFY,
   also simplify by --tolerance-m metres (default 3 m), which takes
   statewide snowmobile trails from 13 MB to under 2 MB gzipped.
   Inventory, parcel, trail and timber layers are never simplified.

Properties and feature order are untouched. Files are rewritten only
when the result is smaller.

Usage:
  python3 scripts/slim_site_data.py            # report only
  python3 scripts/slim_site_data.py --write    # rewrite files
"""
import argparse
import glob
import gzip
import json
import os

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATTERNS = ["site/data/*.geojson", "site/buildout/data/*.geojson"]
# Display-only statewide line layers: safe to simplify a few metres.
SIMPLIFY = {
    "site/data/motorized-snow.geojson",
    "site/data/motorized-snow-1.geojson",
    "site/data/motorized-snow-2.geojson",
    "site/data/motorized-atv.geojson",
    "site/data/motorized-ohm.geojson",
    "site/buildout/data/motorized-snow.geojson",
    "site/buildout/data/motorized-atv.geojson",
    "site/buildout/data/motorized-atv-bc.geojson",
}
DEG_PER_M = 1 / 111320.0  # latitude degrees per metre (good enough here)


def round_coords(obj, nd):
    if isinstance(obj, list):
        if obj and isinstance(obj[0], (int, float)):
            return [round(v, nd) for v in obj]
        return [round_coords(v, nd) for v in obj]
    return obj


def slim(doc, nd, tol_deg):
    if tol_deg:
        from shapely.geometry import mapping, shape
    for f in doc.get("features", []):
        g = f.get("geometry")
        if not g:
            continue
        if tol_deg and g["type"] in ("LineString", "MultiLineString"):
            g = mapping(shape(g).simplify(tol_deg, preserve_topology=True))
            g = json.loads(json.dumps(g))  # tuples -> lists
        if "coordinates" in g:
            g["coordinates"] = round_coords(g["coordinates"], nd)
        f["geometry"] = g
    return doc


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--decimals", type=int, default=6)
    ap.add_argument("--tolerance-m", type=float, default=3.0)
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()

    tot = [0, 0, 0, 0]  # raw before/after, gzip before/after
    for pat in PATTERNS:
        for path in sorted(glob.glob(os.path.join(REPO, pat))):
            rel = os.path.relpath(path, REPO)
            before = open(path, "rb").read()
            doc = json.loads(before)
            tol = a.tolerance_m * DEG_PER_M if rel in SIMPLIFY else 0
            # Keep the files' existing style: compact if they were compact.
            compact = b'": ' not in before[:2000]
            seps = (",", ":") if compact else (", ", ": ")
            after = json.dumps(slim(doc, a.decimals, tol),
                               separators=seps, ensure_ascii=False).encode()
            if len(after) >= len(before):
                continue
            gb, ga = len(gzip.compress(before, 6)), len(gzip.compress(after, 6))
            tot[0] += len(before); tot[1] += len(after)
            tot[2] += gb; tot[3] += ga
            print("%-55s %6.1f -> %6.1f MB  (gzip %5.1f -> %5.1f)%s" % (
                rel, len(before) / 1e6, len(after) / 1e6, gb / 1e6, ga / 1e6,
                "  simplified" if tol else ""))
            if a.write:
                with open(path, "wb") as fh:
                    fh.write(after)
    print("TOTAL raw %.1f -> %.1f MB, gzip %.1f -> %.1f MB%s" % (
        tot[0] / 1e6, tot[1] / 1e6, tot[2] / 1e6, tot[3] / 1e6,
        "" if a.write else "  (report only; --write to apply)"))


if __name__ == "__main__":
    main()
