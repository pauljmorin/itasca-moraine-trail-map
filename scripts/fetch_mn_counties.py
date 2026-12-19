#!/usr/bin/env python3
"""Fetch Minnesota county boundaries for the timber pull.

pull_timber_sales_statewide.py reads
working/timber-statewide/mn-counties.geojson, which is git-ignored, so
a fresh checkout (the weekly GitHub Actions run) has to make it first.
Source: MnGeo bdry_counties_minnesota (config/chapter.json,
data_sources.county_boundaries_mn). Writes a NAME property, which is
what the timber script reads.

Usage: python3 scripts/fetch_mn_counties.py   (skips if the file exists)
"""
import json
import os
import sys
import urllib.parse

import requests

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(REPO, "working", "timber-statewide", "mn-counties.geojson")
UA = {"User-Agent": "Mozilla/5.0 (itasca-moraine-trail-map county fetch)"}


def main():
    if os.path.exists(OUT) and "--force" not in sys.argv:
        print("exists:", OUT)
        return
    cfg = json.load(open(os.path.join(REPO, "config", "chapter.json")))
    src = cfg["data_sources"]["county_boundaries_mn"]
    url = "%s/%d/query?%s" % (src["service_root"], src["layer_id"],
                              urllib.parse.urlencode({
                                  "where": "1=1", "outFields": "*",
                                  "outSR": 4326, "f": "geojson"}))
    r = requests.get(url, headers=UA, timeout=180)
    r.raise_for_status()
    doc = r.json()
    for f in doc.get("features", []):
        p = f.get("properties") or {}
        name = (p.get("NAME") or p.get("co_name") or p.get("CO_NAME") or
                p.get("CTY_NAME") or p.get("COUNTYNAME") or "")
        p["NAME"] = str(name).replace(" County", "").strip()
        f["properties"] = p
    if len(doc.get("features", [])) != 87:
        print("warning: expected 87 counties, got",
              len(doc.get("features", [])))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as fh:
        json.dump(doc, fh)
    print("wrote %s: %d counties" % (OUT, len(doc["features"])))


if __name__ == "__main__":
    main()
