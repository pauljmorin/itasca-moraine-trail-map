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
import json, math, re, collections, os, urllib.request, urllib.parse
from shapely.geometry import shape, mapping
from shapely import make_valid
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
    if "TAX FORFEIT" in lcu or "TAX FORFEIT" in o:
        return "county-tax-forfeited"
    if re.search(r"STATE OF (MN|MINNESOTA)|ST OF MN|MINNESOTA, STATE|STATE OF MINN|MINNESOTA STATE|STATE, MINNESOTA|MN STATE|DEPT OF NATURAL|DEPARTMENT OF NATURAL|MINN DEPT|MN DNR", o) or lcu.startswith("STATE "):
        return "state"
    if "COUNTY" in o or "CO OF ITASCA" in o or o.startswith("ITASCA CO"):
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

# County joins (Paul Dec 16: solve Unknown). Names used ONLY to classify;
# cached in /tmp, never written to public outputs.
def county_join(url, ids, fields):
    cache = "/tmp/arrowhead-county-join-" + re.sub(r"[^a-z0-9]+","-",url.lower())[-60:] + ".json"
    if os.path.exists(cache):
        return json.load(open(cache))
    out = {}
    ids = sorted(set(i for i in ids if i and i != "Unsurveyed-Land"))
    for k in range(0, len(ids), 400):
        chunk = ids[k:k+400]
        where = "PRCL_NBR IN (%s)" % ",".join("'%s'" % i.replace("'","''") for i in chunk)
        data = urllib.parse.urlencode({"where": where, "outFields": fields,
            "returnGeometry": "false", "f": "json"}).encode()
        req = urllib.request.Request(url, data=data,
            headers={"User-Agent": "itasca-trail-map parcel classification (public data)"})
        r = json.load(urllib.request.urlopen(req, timeout=120))
        for f in r.get("features", []):
            a = f["attributes"]; out[a["PRCL_NBR"]] = a
        print("join", url.split("/")[2], k+len(chunk), "/", len(ids), "matched", len(out))
    json.dump(out, open(cache, "w"))
    return out

itasca_ids = [f["properties"].get("parcel_id") for f in parcels["features"]
              if f["properties"].get("county") == "Itasca"]
itasca_join = county_join(
    "https://maps-test.co.itasca.mn.us/ArcGIS/rest/services/WAB_Maps/PublicOperationLayers/MapServer/30/query",
    itasca_ids, "PRCL_NBR,TAO_NAME,CLASS_CODE")
sl_ids = [f["properties"].get("parcel_id") for f in parcels["features"]
          if f["properties"].get("county") == "St. Louis"
          and not (f["properties"].get("owner") or "").strip()]
sl_join = county_join(
    "https://gis.stlouiscountymn.gov/server2/rest/services/GeneralUse/Open_Data/MapServer/7/query",
    sl_ids, "PRCL_NBR,OWNAME,Ownership")
print("county joins: Itasca matched", len(itasca_join), "of", len(set(itasca_ids)),
      "; St Louis unknown matched", len(sl_join), "of", len(set(sl_ids)))
SL_OWNERSHIP = {"Federal": "federal-other", "State": "state", "County Fee": "county",
    "Tax Forfeit": "county-tax-forfeited", "Municipal": "municipal",
    "Tribal": "tribal", "Regional": "municipal", "Port Authority": "municipal",
    "Private": "private-other"}

geoms, feats = [], []
for f in parcels["features"]:
    try:
        g = shape(f["geometry"])
    except Exception:
        continue
    if g.is_empty:
        continue
    if not g.is_valid:
        # 21 source rings self-intersect; unrepaired, intersection()
        # returns line pieces outside the parcel and inflates
        # trail_miles (05-020-4100: 0.584 mi in a 0.68-acre parcel).
        g = make_valid(g)
        if g.geom_type == "GeometryCollection":
            parts = [p for p in g.geoms
                     if p.geom_type in ("Polygon", "MultiPolygon")]
            g = unary_union(parts)
    geoms.append(g); feats.append(f)
tree = STRtree(geoms)
idx = tree.query(line_union, predicate="intersects")
print("crossed parcels:", len(idx))

crossed=set(int(i) for i in idx)
out, board, gaps = [], collections.defaultdict(lambda: [0,0.0,0.0,0,0.0]), []
for i,(f,g) in enumerate(zip(feats,geoms)):
    p=dict(f["properties"])
    if p.get("county")=="Itasca" and p.get("parcel_id") in itasca_join:
        a=itasca_join[p["parcel_id"]]
        if not (p.get("owner") or "").strip(): p["owner"]=a.get("TAO_NAME") or ""
        if str(a.get("CLASS_CODE"))=="670": p["land_class"]="Tax Forfeited"
    cls=classify(p)
    if p.get("county")=="St. Louis" and cls=="unknown" and p.get("parcel_id") in sl_join:
        a=sl_join[p["parcel_id"]]
        cls=SL_OWNERSHIP.get(a.get("Ownership") or "", "unknown")
        if cls=="private-other" and (a.get("OWNAME") or "").strip():
            cls=classify({**p,"owner":a["OWNAME"]})
    acres=p.get("acres") or 0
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
    # 0.00005 deg (~5.5 m) for ALL parcels: the old 0.001 (~111 m)
    # non-crossed tolerance collapsed 26k reroute parcels to literal
    # triangles (Paul's Wolf Lake screenshot, Dec 25 2026).
    geom=mapping(g.simplify(0.00005,preserve_topology=True))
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
    "source": "MnGeo parcel compilation + Itasca County tax-parcel service (TAO_NAME join on PRCL_NBR, classification only) + St. Louis County Open Data parcels (Ownership/OWNAME join); NCTA trail line ARW east of Hwy 6",
    "note": "Owner names withheld from public layer; county names used only to classify (Itasca name is taxpayer of record, best-effort). Residual Unknown = unsurveyed/no-ID parcels and county-confirmed Unknown. Status = trail on parcel, agreement unknown (no easement join yet). Miles approx.",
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
