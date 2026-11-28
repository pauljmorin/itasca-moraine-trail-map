# 404 layers + parcel coverage gaps — fix note, 2026-11-28

Branch: `fix-404-layers-parcel-gaps` (fast-forwarded to main `c565522`
before work — the old tip `484fbe3` was already an ancestor of main).
Port of the trail-wide viewer's commit `03058f9` ("Parcel coverage
gaps layer + 404 verification", Nov 27–28, 2026), review items 2–3,
§3 of `docs/strategy-review-itm-anthropic-2026-11-27.md`.
Nothing merged, deployed to the live site, or pushed to GitHub.

## Item 2 — the 404 layers: VERIFIED, nothing to split

**Nothing is missing and nothing is oversized.** The full viewer
needed a split because two layers were over GitHub's 100 MiB cap
(NWI wetlands 182 MB, OSM roads 114 MB). This viewer has no such
layer: the largest file is `site/data/wetlands-nwi-minnesota.geojson`
at 50,468,829 bytes; next is `site/data/motorized-snow.geojson` at
36,135,915 bytes. Both are under the 100 MB cap — and both are over
Cloudflare's 25 MB direct-upload limit, so the preview skips them
(paths fall back to index.html on the preview, exactly as before;
the live GitHub Pages site serves them normally).

**Verification on this branch, Nov 28 (all commands re-runnable):**
- Every `file:` reference in `site/app.js` exists under `site/`:
  **98 of 98 present, 0 missing** (extracted with
  `re.findall(r'file:\s*"([^"]+)"', app.js)` and checked against
  disk). No `files:` (multi-file) defs exist in this viewer.
- `site/index.html`: 14 local `src`/`href` refs, 0 missing.
  `site/data-sources.html`: 1 local ref, 0 missing.
- Live services the viewer loads (curl, one clean pass Nov 28):
  **11 of 11 answer HTTP 200** — WFIGS perimeters, NASA GIBS WMS,
  Esri World Imagery, Sentinel-2 ImageServer, MnGeo
  `plan_parcels_open`, Hubbard County Tax Parcels, Cass County
  ArcGIS, Becker County ArcGIS, Clearwater County ArcGIS, NCTA
  `nct_public`, FIRMS WMS. (Hubbard returned curl `000` once on
  the first pass — a transient egress failure — then HTTP 200 on
  retry and on the clean re-run. The service is live.)
- Headless load test: NOT re-run here — the full viewer's CDP test
  already proved the pattern, and nothing in this branch changes a
  layer def; the preview deploy below is the visual check.

## Item 3 — parcel coverage gaps: MEASURED, none found

**The premise did not survive measurement.** The port was briefed
as "the gap layer there is mainly Hubbard County" — that is the
full viewer's gap, not this viewer's. The full viewer's parcels
file is Option A (statewide services only): Hubbard opted out of
the MnGeo compilation, so its file has zero Hubbard parcels and a
40.16 mi gap. This viewer closed Hubbard at pull time (Nov 10,
2026) via the county's own service — see SOURCES.md, "Hubbard
County parcels — county fallback" — and the merged file covers all
four counties the chapter trail crosses.

**Measurement** (`scripts/check_parcel_coverage.py`, shapely/pyproj,
EPSG:5070, TIGER 2024 county polygons — same inputs as the full
viewer's builder; run Nov 28, exit 0, PASS):

| trail vs parcels file | trail mi | parcels | no parcel ≤10 m | no parcel ≤100 m |
|---|---|---|---|---|
| main chapter trail (`trail.geojson`) vs `parcels.geojson` | 119.09 | 1,038 | 0.05 mi | 0.00 mi |
| Star of the North trail vs `parcels-stn.geojson` | 26.73 | 334 | 0.00 mi | 0.00 mi |
| built Driftless trail vs `parcels-driftless.geojson` | 6.34 | 261 | 0.00 mi | 0.00 mi |
| NCT inside Arrowhead polygon vs `parcels-arrowhead.geojson` | 93.92 | 44,649 | 5.16 mi | 0.00 mi |

Main trail by county (trail mi / parcels / uncovered ≤10 m):
Becker 30.74 / 288 / 0.00; Cass 32.52 / 305 / 0.00; Clearwater
14.88 / 80 / 0.00; Hubbard 40.95 / 365 / 0.05.

**Reading the residuals:**
- The 0.05 mi in Hubbard is two sub-200-ft slivers (47.0686,
  −94.7329 and 47.0688, −94.7325, east of Lake Itasca) with
  parcels within 100 m throughout — digitising offsets between
  the trail line and parcel edges, not missing data.
- The Arrowhead 5.16 mi is 79 pieces whose nearest parcel is
  0–32 m away (farthest 32 m, at 47.9096, −91.8207, Lake County)
  — trail-on-road / right-of-way stretches with parcels metres
  away, not a hole in the file. The Arrowhead file is the
  whole-polygon set by construction (every parcel inside the
  reroute polygon), so a data hole would show as hundreds of
  metres to the nearest parcel; none does.

**Decision: NO gap layer file, NO panel toggle.** The full
viewer's layer exists because its file was 63.7% covered; here
coverage is effectively 100% on every parcels layer the viewer
carries. A `parcel-coverage-gaps.geojson` with zero features and
a toggle that draws nothing when ticked would read as broken,
not as "complete". The check script is the regression guard
instead: if a future parcels pull drops a county, it fails loudly
(main/STN/Driftless uncovered ≤10 m must stay ≤ 0.10 mi with
0.00 mi at 100 m; every Arrowhead uncovered piece must stay
within 50 m of a parcel) and the gap layer becomes worth building
then — the full viewer's `scripts/build_parcel_gaps.py` is the
pattern (per-county MultiLineStrings, dashed amber #d97706, OFF
by default, parcels title pointing at it).

## Observation (not a defect)

While probing, a shapely intersection against
`site/data/wetlands-nwi-minnesota.geojson` raised a GEOS
TopologyException; a validity pass found **3,064 invalid
geometries out of 91,479 (3.3%)** in that file. The viewer
renders it fine (Leaflet does not validate), so nothing is
broken and nothing in this branch touches it — but a
validity/repair pass on the wetlands file is owed someday.

## What needs Paul's review

- **The no-toggle decision** — if he wants a "Parcel coverage
  gaps" toggle anyway for symmetry with the full viewer (an
  empty layer file + def, drawing nothing until a gap appears),
  that is a small add; the default is not to ship a dead toggle.
- **Merge/deploy:** branch only; nothing pushed, nothing live.
  Preview redeploy is via `scripts/deploy-preview.py` (see below).
