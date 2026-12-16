#!/usr/bin/env python3
"""Arrowhead reroute parcel ownership PRODUCTION layer (Paul, Dec 16 2026).

From site/data/parcels-arrowhead.geojson (MnGeo compilation, whole
2004 corridor polygon, 44,649 parcels) publish ALL parcels
intersecting the reroute polygon, classified. Parcels the trail
line crosses carry trail_miles + dashed status. Classify ownership into public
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

crossed=set(int(i) for i in idx)
out, board, gaps = [], collections.defaultdict(lambda: [0,0.0,0.0,0,0.0]), []
for i,(f,g) in enumerate(zip(feats,geoms)):
    p=f["properties"]; cls=classify(p); acres=p.get("acres") or 0
    coords_len=0.0
    if i in crossed:
        inter=line_union.intersection(g)
        for part in getattr(inter,"geoms",[inter]):
            cs=list(getattr(part,"coords",[]))
            for (x1,y1),(x2,y2) in zip(cs,cs[1:]):
                coords_len+=math.hypot((x2-x1)*MI_LON,(y2-y1)*MI_LAT)
    is_crossed = coords_len>=0.005
    b=board[cls]; b[0]+=1; b[2]+=acres
    if is_crossed: b[1]+=coords_len; b[3]+=1; b[4]+=acres
    props={"parcel_id":p.get("parcel_id"),"county":p.get("county"),
      "ownership_class":cls,"acres":acres,
      "trail_miles":round(coords_len,3) if is_crossed else 0,
      "status":"trail-on-parcel-agreement-unknown" if is_crossed else "in-reroute-polygon"}
    geom=mapping(g.simplify(0.00005 if is_crossed else 0.001,preserve_topology=True))
    def rnd(c):
        if isinstance(c,(list,tuple)):
            if c and isinstance(c[0],(int,float)): return [round(c[0],5),round(c[1],5)]
            return [rnd(x) for x in c]
        return c
    geom["coordinates"]=rnd(geom["coordinates"])
    out.append({"type":"Feature","properties":props,"geometry":geom})
    if is_crossed and (cls.startswith("private") or cls=="unknown"):
        gaps.append({**props})
gaps.sort(key=lambda r: -r["trail_miles"])
summary = {
    "test": False, "date": "2026-12-16",
    "source": "MnGeo parcel compilation via parcels-arrowhead.geojson; NCTA trail line ARW east of Hwy 6",
    "note": "Owner names withheld from public layer. Status = trail on parcel, agreement unknown (no easement join yet). Miles approx.",
    "board": [{"ownership_class": k, "parcels": v[0],
               "trail_miles": round(v[1], 2), "acres": round(v[2]),
               "crossed_parcels": v[3], "crossed_acres": round(v[4])}
              for k, v in sorted(board.items(), key=lambda kv: -kv[1][2])],
    "planner_gaps_top25": gaps[:25],
    "totals": {"parcels": len(out),
               "acres": round(sum(v[2] for v in board.values())),
               "crossed_parcels": sum(v[3] for v in board.values()),
               "trail_miles": round(sum(v[1] for v in board.values()), 2)},
}
json.dump({"type": "FeatureCollection", "features": out},
          open(BASE + "parcels-arrowhead-ownership.geojson", "w"))
json.dump(summary, open(BASE + "parcels-arrowhead-ownership-summary.json", "w"), indent=1)
print(json.dumps(summary["board"], indent=1)); print(summary["totals"])
