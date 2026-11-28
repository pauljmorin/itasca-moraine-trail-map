# Wildfire real-time feeds — verification record

Nov 28, 2026. Branch `fire-layers` (from `compact-basemap-controls`).
Preview: https://itm-compact-basemap-preview.pages.dev (direct-upload only —
see `scripts/deploy-preview.py`; pushing does NOT redeploy).

## What landed

Three toggles in a new "Real-time feeds" subgroup under "The land" — first
subgroup in the group, above Management / Timber sales. All off by default,
all lazy (nothing fetches until the box is first checked).

1. **Wildfire incidents (live)** (`fireincidents`) — NIFC WFIGS current
   perimeters (polygons) + incident points for incidents with no perimeter
   (matched on the IRWIN id, so a fire never draws twice). Re-fetched
   every time the box is checked. Popup: name, type (wildfire /
   prescribed fire), acres, % contained, discovery date, perimeter
   currency, county/state, source link + data-sources anchor.
2. **Fire hotspots — VIIRS (375 m)** (`firehotspots-viirs`) — NASA GIBS
   WMS, layer `VIIRS_NOAA20_Thermal_Anomalies_375m_All`, latest day.
3. **Fire hotspots — MODIS (1 km)** (`firehotspots-modis`) — NASA GIBS
   WMS, layer `MODIS_Combined_Thermal_Anomalies_All`, latest day.

Hotspot toggles are labelled by sensor + resolution; titles and the
data-sources page say heat detections are not confirmed fires and a pixel
is not a fire of that size.

## Corner chip (date/season by the source)

`showImageryDate` now lists one line per active time-stamped source instead
of the single "Imagery: <date>" line:

- imagery base: "Sentinel-2: to 9 Nov 2026" / "Aerial: Jun–Sep 2025"
  (source label + the existing measured date);
- Wildfire incidents on: "Wildfire incidents: none in corridor · live
  28 Nov 2026" (count + fetch date, both measured) or "N fires in corridor";
- a hotspot toggle on: "Fire hotspots (VIIRS, 375 m): latest day" — no
  date invented (GIBS WMS carries no per-tile date; "latest day" is the
  service's stated behaviour).

## Services verified before wiring (Nov 28, 2026)

- **WFIGS perimeters** — `.../WFIGS_Interagency_Perimeters_Current/
  FeatureServer/0/query?where=1=1&returnCountOnly=true` → `{"count":28}`.
- **WFIGS incidents** — same query on
  `WFIGS_Incident_Locations_Current` → `{"count":265}`.
- **Corridor clip** (lon −95.9 to −93.9, lat 46.7 to 47.5) → 0 perimeters,
  0 incidents. Expected for late November in Minnesota; the layer's
  honest empty state is "none in corridor" in the corner chip.
- **GeoJSON contract** — `f=geojson` over the Aspen Acres fire (CO,
  102,003 ac, 96% contained): 1 perimeter + 1 incident, all popup fields
  present (`poly_IncidentName`, `poly_GISAcres`, `poly_DateCurrent`,
  `attr_PercentContained`, `attr_FireDiscoveryDateTime`,
  `attr_IncidentTypeCategory`; `IncidentName`, `IncidentSize`,
  `PercentContained`, `FireDiscoveryDateTime`, `IncidentTypeCategory`,
  `POOState`, `POOCounty`). IRWIN-id dedup verified: perimeter
  `poly_IRWINID` == incident `IrwinID` ==
  `{1CDF5E5A-F22E-4352-A582-C2A47663B93D}`.
- **GIBS WMS** — `GetMap` for both hotspot layers returns HTTP 200
  `image/png` (valid RGBA tiles). WMTS capabilities, fetched Nov 28:
  MODIS Combined / Terra / Aqua and VIIRS NOAA-20 / NOAA-21 all carry
  Default **2026-11-28** (today) — current.
- **VIIRS SNPP is stale — NOT used.** `VIIRS_SNPP_Thermal_Anomalies_375m_All`
  caps Default is **2026-11-02**, last range ends 2026-11-02; TIME probes
  for 2026-11-03 and later fail server-side ("msShapefileOpen(): The
  requested shapefile cannot be found"), while 2026-11-02 returns a valid
  tile. The VIIRS toggle therefore uses NOAA-20. If NOAA-20 goes the same
  way, NOAA-21 is the fallback (also current to Nov 28).
- **Live dots NOT observed today.** WMS tiles over yesterday's Little
  Ridge fire (VA, current Nov 27) and over Oregon fire country (Grasshopper
  / Hagen / Upper Days Creek) came back fully transparent, and GIBS vector
  (MVT) probes 404 — consistent with no detectable heat in those places
  today (late November, small/prescribed fires, morning overpass timing),
  not with a broken endpoint: the endpoints answer 200, the capabilities
  are current, and the tile bytes are valid. The hotspot layers will show
  dots when heat is detected; no live-dot sighting is claimed for Nov 28.

## FIRMS upgrade path (Paul's hand)

A free FIRMS MAP_KEY (register at
https://firms.modaps.eosdis.nasa.gov/mapserver/wms-info/#firms-mapkey —
do NOT register an Earthdata account for Paul) swaps both hotspot toggles
to FIRMS WMS (`fires_viirs_24` / `fires_modis_24`, live 24-hour). Set
`FIRMS_MAP_KEY` in `site/app.js` (top of the wildfire block, before
`var LAYERS`). That path is **untested** — no key on file.

## Scope fence

Only these three toggles + the corner-chip extension. No fire-danger
status chip (separate, already-decided item). No other branches touched.
Preview-only; never merge to main without Paul's review.
