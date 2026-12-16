#!/usr/bin/env python3
"""Arrowhead reroute parcel ownership TEST layer (Paul, Dec 16 2026).

From site/data/parcels-arrowhead.geojson (MnGeo compilation, whole
2004 corridor polygon, 44,649 parcels) keep only parcels the
Arrowhead trail line (NCTA line, chapter ARW east of Hwy 6,
lon > -93.857) actually crosses. Classify ownership into public
classes; owner names/addresses are NEVER written to the output
(private names off public layer). Miles = trail-line length inside
the parcel (approx, degrees scaled at lat 47.5).
Status: crossed parcels = "trail-on-parcel-agreement-unknown"
(hatched in viewer); no easement data joined yet.
Outputs site/data/parcels-arrowhead-ownership.geojson + summary JSON
site/data/parcels-arrowhead-ownership-summary.json (board table +
planner gap list: private crossed parcels ranked by trail miles).
Needs shapely.
"""
import json, math, re, collections
from shapely.geometry import shape, mapping
from shapely.strtree import STRtree
from shapely.ops import unary_union

BASE = "site/data/"
MI_LAT = 69.0
MI_LON = 69.0 * math.cos(math.radians(47.5))

def classify(p):
    o = (p.get("owner") or "").upper()
    lc = (p.get("land_class") or "")
    lcu = lc.upper()
    if "FEDERAL" in lcu or "UNITED STATES" in o or re.search(r"\bU\.?S\.?A\.?\b", o) or "FOREST SERVICE" in o:
        return "federal-usfs" if ("FOREST" in lcu or "FOREST" in o) else "federal-other"
    if "BAND OF" in o or "TRIBE" in o or "RESERVATION" in o or "OJIBWE" in o or "CHIPPEWA" in o and "BAND" in o:
        return "tribal"
    if "TAX FORFEITED" in lcu:
        return "county-tax-forfeited"
    if re.search(r"STATE OF (MN|MINNESOTA)|ST OF MN|MINNESOTA, STATE|STATE OF MINN", o) or lcu.startswith("STATE "):
        return "state"
    if "COUNTY" in o:
        return "county"
    if "CITY OF" in o or "TOWNSHIP" in o or "MUNICIPAL" in lcu or "SCHOOL DISTRICT" in o:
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

trail = json.load(open(BASE + "trail-minnesota.geojson"))
lines = []
for f in trail["features"]:
    if f["properties"].get("chapter") != "ARW":
        continue
    g = shape(f["geometry"])
    # east of Hwy 6 only (Arrowhead proper, matches chapter preset)
    if g.bounds[2] <= -93.857:
        continue
    lines.append((g, f["properties"]))
print("ARW segments east of Hwy6:", len(lines),
      "miles:", round(sum(p.get("len_miles") or 0 for _, p in lines), 1))
line_union = unary_union([g for g, _ in lines])

parcels = json.load(open(BASE + "parcels-arrowhead.geojson"))
geoms, feats = [], []
for f in parcels["features"]:
    try:
        g = shape(f["geometry"])
    except Exception:
        continue
    if g.is_empty:
        continue
    geoms.append(g); feats.append(f)
tree = STRtree(geoms)
idx = tree.query(line_union, predicate="intersects")
print("crossed parcels:", len(idx))

out, board, gaps = [], collections.defaultdict(lambda: [0, 0.0, 0.0]), []
for i in idx:
    f, g = feats[i], geoms[i]
    inter = line_union.intersection(g)
    # length in miles, degree-scaled
    coords_len = 0.0
    parts = getattr(inter, "geoms", [inter])
    for part in parts:
        cs = list(getattr(part, "coords", []))
        for (x1, y1), (x2, y2) in zip(cs, cs[1:]):
            coords_len += math.hypot((x2 - x1) * MI_LON, (y2 - y1) * MI_LAT)
    if coords_len < 0.005:
        continue
    p = f["properties"]
    cls = classify(p)
    acres = p.get("acres") or 0
    board[cls][0] += 1; board[cls][1] += coords_len; board[cls][2] += acres
    props = {
        "parcel_id": p.get("parcel_id"), "county": p.get("county"),
        "ownership_class": cls, "land_class": p.get("land_class"),
        "acres": acres, "trail_miles": round(coords_len, 3),
        "status": "trail-on-parcel-agreement-unknown",
    }
    out.append({"type": "Feature", "properties": props,
                "geometry": mapping(g.simplify(0.00005, preserve_topology=True))})
    if cls.startswith("private") or cls == "unknown":
        gaps.append({**props})

gaps.sort(key=lambda r: -r["trail_miles"])
summary = {
    "test": True, "date": "2026-12-16",
    "source": "MnGeo parcel compilation via parcels-arrowhead.geojson; NCTA trail line ARW east of Hwy 6",
    "note": "Owner names withheld from public layer. Status = trail on parcel, agreement unknown (no easement join yet). Miles approx.",
    "board": [{"ownership_class": k, "parcels": v[0],
               "trail_miles": round(v[1], 2), "acres": round(v[2])}
              for k, v in sorted(board.items(), key=lambda kv: -kv[1][1])],
    "planner_gaps_top25": gaps[:25],
    "totals": {"parcels": len(out),
               "trail_miles": round(sum(v[1] for v in board.values()), 2)},
}
json.dump({"type": "FeatureCollection", "features": out},
          open(BASE + "parcels-arrowhead-ownership.geojson", "w"))
json.dump(summary, open(BASE + "parcels-arrowhead-ownership-summary.json", "w"), indent=1)
print(json.dumps(summary["board"], indent=1)); print(summary["totals"])
