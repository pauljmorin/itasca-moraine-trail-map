#!/usr/bin/env python3
"""Weekly timber-watch digest (roadmap Dec 19, 2026).

Compares last week's site/data/timber-sales-minnesota.geojson with the
fresh pull and writes a short Markdown digest of what changed near the
trail: new tracts, tracts whose dates or status changed, and tracts
that left the list. Optionally emails it through Resend.

Usage:
  python3 scripts/timber_digest.py --old OLD.geojson --new NEW.geojson \
      [--buffer-m 400] [--out digest.md] [--pull-log pull.log] \
      [--pull-failed] [--send]

--send reads RESEND_API_KEY, DIGEST_TO and DIGEST_FROM from the
environment (GitHub Actions secrets). Nothing is sent when nothing
near the trail changed and the pull succeeded.

"Near the trail" = within --buffer-m metres of the Minnesota NCT line
(site/data/trail-minnesota.geojson) or flagged in_reroute_polygon by
the pull (inside the Arrowhead reroute corridor).
"""
import argparse
import hashlib
import json
import os
import sys

from pyproj import Transformer
from shapely.geometry import shape
import numpy as np
import shapely
from shapely.ops import unary_union

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAP_URL = "https://pauljmorin.github.io/itasca-moraine-trail-map/site/"
_UTM = Transformer.from_crs(4326, 26915, always_xy=True)  # UTM 15N, metres


def to_utm(geom):
    return shapely.transform(
        geom, lambda xy: np.column_stack(_UTM.transform(xy[:, 0], xy[:, 1])))
WATCH_FIELDS = ["timing", "status", "rev_date", "plan_year", "se_year",
                "deferred_year", "acres", "sale_category", "closed"]
ID_FIELDS = ["program", "permit", "gis_id", "poly_num", "name",
             "plan_year", "se_year", "year"]


def load(path):
    with open(path) as fh:
        return json.load(fh)


def feature_key(f):
    """Stable id across pulls. Sources carry no common id, so combine
    the identifying attributes with a rounded centroid."""
    p = f.get("properties") or {}
    try:
        c = shape(f["geometry"]).representative_point()
        where = "%.4f,%.4f" % (c.x, c.y)
    except Exception:  # noqa: BLE001
        where = "nogeom"
    raw = "|".join(str(p.get(k, "")) for k in ID_FIELDS) + "|" + where
    return hashlib.sha1(raw.encode()).hexdigest()[:16]


def trail_index():
    trail = load(os.path.join(REPO, "site", "data",
                              "trail-minnesota.geojson"))
    geoms = [to_utm(shape(f["geometry"]))
             for f in trail["features"] if f.get("geometry")]
    return unary_union(geoms)


def describe(f, dist_m):
    p = f["properties"]
    g = shape(f["geometry"]).representative_point()
    who = p.get("manager") or p.get("admin") or p.get("program", "")
    name = p.get("name") or p.get("prescrip_desc") or p.get("area") or ""
    when = (p.get("rev_date") or p.get("plan_year") or p.get("se_year") or
            p.get("year") or "")
    where = "inside reroute corridor" if p.get("in_reroute_polygon") \
        and dist_m is None else ("crosses the trail" if dist_m == 0
                                 else "%d m from trail" % dist_m)
    link = "%s#view=%.5f,%.5f,15&layers=logplanned,logpast,logjanuary" % (
        MAP_URL, g.y, g.x)
    acres = p.get("acres")
    acres = ("%.0f ac" % acres) if isinstance(acres, (int, float)) else ""
    county = p.get("county") or ""
    bits = [b for b in [who, str(name).strip(), county, str(when),
                        p.get("timing") or "", acres, where] if b]
    return "- " + " · ".join(bits) + " — [map](%s)" % link


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--old", required=True)
    ap.add_argument("--new", required=True)
    ap.add_argument("--buffer-m", type=float, default=400.0)
    ap.add_argument("--out", default="timber-digest.md")
    ap.add_argument("--pull-log")
    ap.add_argument("--pull-failed", action="store_true")
    ap.add_argument("--send", action="store_true")
    a = ap.parse_args()

    old = load(a.old) if os.path.exists(a.old) else {"features": []}
    new = load(a.new)
    trail = trail_index()

    def near(f):
        """Distance in metres if within the buffer, None if only in the
        reroute corridor, False if not near at all."""
        try:
            g = to_utm(shape(f["geometry"]))
        except Exception:  # noqa: BLE001
            return False
        d = g.distance(trail)
        if d <= a.buffer_m:
            return int(round(d))
        if (f.get("properties") or {}).get("in_reroute_polygon"):
            return None
        return False

    old_by = {feature_key(f): f for f in old.get("features", [])}
    new_by = {feature_key(f): f for f in new.get("features", [])}

    added, changed, removed = [], [], []
    for k, f in new_by.items():
        d = near(f)
        if d is False:
            continue
        if k not in old_by:
            added.append((d, f))
            continue
        po, pn = old_by[k]["properties"], f["properties"]
        diffs = ["%s %s → %s" % (fld, po.get(fld), pn.get(fld))
                 for fld in WATCH_FIELDS if po.get(fld) != pn.get(fld)]
        if diffs:
            changed.append((d, f, diffs))
    for k, f in old_by.items():
        if k not in new_by and near(f) is not False:
            removed.append((near(f), f))

    def sort_key(t):
        return 10 ** 9 if t[0] is None else t[0]

    added.sort(key=sort_key)
    changed.sort(key=sort_key)
    removed.sort(key=sort_key)

    meta = new.get("metadata") or {}
    lines = ["# Timber watch — week of %s" % meta.get("pulled_utc_date", "?"),
             "",
             "Tracts within %d m of the trail or inside the Arrowhead "
             "reroute corridor. %d tracts on the statewide list in total."
             % (a.buffer_m, len(new.get("features", []))), ""]
    if a.pull_failed:
        lines += ["## The pull did not finish",
                  "",
                  "At least one source failed, so this list may be "
                  "missing sales. Last lines of the pull log:", "", "```"]
        if a.pull_log and os.path.exists(a.pull_log):
            lines += open(a.pull_log).read().splitlines()[-15:]
        lines += ["```", ""]
    lines += ["## New near the trail (%d)" % len(added), ""]
    lines += [describe(f, d) for d, f in added] or ["None."]
    lines += ["", "## Changed (%d)" % len(changed), ""]
    for d, f, diffs in changed:
        lines.append(describe(f, d) + "  \n  Changed: " + "; ".join(diffs))
    if not changed:
        lines.append("None.")
    lines += ["", "## No longer listed (%d)" % len(removed), ""]
    lines += [describe(f, d) for d, f in removed] or ["None."]
    lines += ["", "## Check by hand", "",
              "No public GIS service for St. Louis (token required), "
              "Itasca, Lake, Cook, Wilkin or Otter Tail county sales, and "
              "no DNR sold-sale polygons: check their auction notices.", ""]
    text = "\n".join(lines)
    with open(a.out, "w") as fh:
        fh.write(text)
    print(text)

    worth_sending = a.pull_failed or added or changed or removed
    if a.send and worth_sending:
        send(text, len(added), len(changed), a.pull_failed)
    elif a.send:
        print("Nothing changed near the trail; no email sent.")


def send(text, n_new, n_changed, failed):
    import requests  # only needed when sending
    key = os.environ.get("RESEND_API_KEY")
    to = os.environ.get("DIGEST_TO")
    sender = os.environ.get("DIGEST_FROM")
    if not (key and to and sender):
        print("RESEND_API_KEY, DIGEST_TO or DIGEST_FROM not set; not sent.")
        return
    subject = "Timber watch: %d new, %d changed near the trail%s" % (
        n_new, n_changed, " (pull incomplete)" if failed else "")
    r = requests.post("https://api.resend.com/emails",
                      headers={"Authorization": "Bearer " + key},
                      json={"from": sender,
                            "to": [t.strip() for t in to.split(",")],
                            "subject": subject, "text": text},
                      timeout=60)
    print("Resend:", r.status_code)
    if r.status_code >= 300:
        sys.exit("Email failed: %s" % r.text[:300])


if __name__ == "__main__":
    main()
