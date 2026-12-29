# Parcel audit — 2026-12-29

Scope: `site/data/parcels*.geojson`, `data/parcels/`, SOURCES.md parcel
sections, `site/data-sources.html`, `scripts/pull_parcels*.py`,
`scripts/build_site_data.py`, parcel popup in `site/app.js`.
No site data or code changed.

## Answers

### 1. Hubbard label on Arrowhead parcels — labeling, not data

The Arrowhead data contains no Hubbard parcels and no Hubbard source:
`site/data/parcels-arrowhead.geojson` = 44,649 parcels — Itasca 24,448,
St. Louis 18,236, Lake 1,457, Cass 428, Aitkin 80. Raw
`data/parcels/parcels-arrowhead-polygon.geojson` (44,708) carries
`source_dataset = "Parcels, Compiled from Opt-In Open Data Counties,
Minnesota (MnGeo)"` throughout. Hubbard enters only the chapter
corridor file (365 of 1,038), because Hubbard has not opted into the
MnGeo compilation, so `pull_parcels_corridor.py` pulls Hubbard County's
own Tax Parcels service as a fallback.

Where the Hubbard label surfaces for an Arrowhead parcel: the popup.
All Minnesota parcel layers (chapter, Arrowhead, Star of the North)
share one `parcelPopup()` in `site/app.js`, whose data link is hardcoded
`popDataLink("parcels")`. That anchor is the single "Parcels" section of
`site/data-sources.html`, written for the chapter corridor: it names
Becker/Cass/Clearwater plus "Hubbard County open data — Hubbard County
Tax Parcels FeatureServer. Pulled November 10, 2026." There are no
`parcels-arrowhead` or `parcels-stn` sections on that page (only
`parcels` and `parcels-driftless`), so clicking any Arrowhead parcel and
following its source link lands on text describing a Hubbard County
dataset. The popup's own Source row is generic ("County parcel records
— public record") and carries no per-parcel source, because
`build_site_data.py` drops `source_dataset`/`source_county` provenance
in `map_parcel()` (keeps only a derived `county`).

### 2. Mount Itasca (Coleraine) owner — dropped taxpayer field

Parcel 88-031-3301, Itasca County, 22.57 ac, land class 776
(municipal public service enterprise), `owner: None` in the site file.
Raw record in `data/parcels/parcels-arrowhead-polygon.geojson`:
`owner_name`, `owner_more`, `own_add_*` all null; `tax_name =
"City of Coleraine"`, tax address PO Box 670, Coleraine MN 55722;
`ctu_name = "Coleraine City"`, legal "W. 750' of Lot 4", S31 T56 R24.
Correct owner per source records on disk: **City of Coleraine** (the
Mount Itasca ski area parcel).

Cause is systematic, not this parcel: Itasca County's records in the
MnGeo compilation publish no `owner_name` at all — 24,448/24,448 site
Arrowhead Itasca parcels (100%) have owner null, and every one of the
24,499 raw Itasca records has a populated `tax_name`. The build's
privacy rule (chapter ruling 2026-11-10) carries owner name/address but
never taxpayer fields, so `map_arrowhead_parcel()` knowingly leaves
owner null for all Itasca parcels. Same pattern in the chapter file:
Clearwater 80/80 owner null, 72 of them with `tax_name` populated in
raw. By contrast Hubbard's own schema puts the name in PINAME1/2, which
the build maps to owner — 0% null. So owner completeness is a
county-schema artifact: Hubbard 0% null, Cass 3–8%, Becker 5%, Lake 1%,
St. Louis <1%, Aitkin 0%, Clearwater 100%, Itasca 100%.

Note the tension: for Itasca/Clearwater, `tax_name` is the only name the
compilation publishes, and for public parcels like Mount Itasca it is
plainly the owner. The current rule makes the map silent exactly where
the "who do I talk to" question matters most (24,569 of 44,649
Arrowhead parcels, 55%, show no owner).

## Systematic findings

### Inventory and vintages (all pulls Nov 2026; today 2026-12-29)

| Layer | Site file | Parcels | Pulled | Source vintage |
|---|---|---:|---|---|
| Chapter | parcels.geojson | 1,038 | 2026-11-10 | MnGeo compiled content dated 2026-08-06; Hubbard county service same day |
| Arrowhead (whole polygon) | parcels-arrowhead.geojson | 44,649 | 2026-11-19 | same MnGeo compilation |
| Star of the North | parcels-stn.geojson | 334 | 2026-11-18 | same MnGeo compilation, Cass only |
| Driftless | parcels-driftless.geojson | 261 | 2026-11-16 | WI Statewide Parcel Map V12 (2026); TAXROLLYEAR 2025 on 258/261 |

Raw working files: corridor 1,041 (3 dropped in build/simplification),
arrowhead corridor 347 (superseded, see below), STN 334,
arrowhead-polygon 44,708 (59 dropped). Nothing is old in pull terms
(6–7 weeks), but the underlying MnGeo compilation content is dated
2026-08-06, and per-county tax years in raw records lag: corridor
tax_year 2026 on 352, 2025 on 204, 2024 on 69, 0/null on 414;
arrowhead-polygon tax_year 2026 on 18,568, 2027 on 1,520, null on
24,499 (all Itasca). `edit_date` is null on effectively everything
(only 1,458/44,708 polygon records, values are epoch-ms misread as
years 1694–1773 in a naive check) — no usable per-parcel freshness
signal is carried to the site. Data-sources page says "Parcel owners
are refreshed about every six months" — no scheduled re-pull was found
in the scripts; that is an intention, not a mechanism.

### Stale documentation (the real staleness)

- SOURCES.md "Arrowhead reroute corridor parcels" still describes the
  superseded 347-parcel corridor clip (2026-11-18) and says "'All
  parcels inside the polygon' is NOT published." The site has published
  the whole-polygon 44,649 set since 2026-11-19
  (`pull_parcels_arrowhead_polygon.py`, noted only in an app.js
  comment). No SOURCES.md section covers the polygon pull.
- `site/data-sources.html` Parcels section likewise describes only the
  chapter corridor + Hubbard fallback; Arrowhead and STN layers have
  no source sections, and the shared popup link points all three
  layers at the chapter text (finding 1).
- SOURCES.md Hubbard subsection says "Working view only" — superseded
  by the 2026-11-10 ruling publishing owner names; the corridor
  section above it says the opposite. One of the two is stale.
- Data-sources footer: "sources as of November 16, 2026" predates the
  Arrowhead polygon layer (Nov 19).

### Fields dropped in build

`map_parcel()` keeps 7 fields (parcel_id, county, land_class, acres,
corridor, owner, owner_address) from ~95 raw GAC fields. Dropped
including: `source_dataset`/`source_county` (provenance — causes
finding 1), `tax_name`/`tax_add_*` (causes finding 2), `ownership`
(populated 44% polygon / 27% corridor — would distinguish public vs
private where owner is null), `landmark`, `homestead`, EMV/tax/sale
fields (deliberate), `abb_legal`, PLSS section/township/range,
`ctu_name`. Acres for Itasca are derived from Shape__Area (validated,
median diff 0.01%) — fine, but not labeled derived in the popup.
18 Arrowhead parcels have null parcel_id and 136 null land_class;
chapter 47 null land_class, 9 null acres. Driftless keeps its native
schema including `source` with pull date — the only layer whose
provenance travels with the data.

### Owner-null rates (site files)

- Chapter 119/1,038 (11%): Clearwater 80/80, Cass 25/305, Becker
  14/288, Hubbard 0/365.
- Arrowhead 24,569/44,649 (55%): Itasca 24,448/24,448, St. Louis
  91/18,236, Lake 18/1,457, Cass 12/428, Aitkin 0/80.
- STN 0/334. Driftless 3/261.

## Recommended fixes (not applied)

1. Add `parcels-arrowhead` and `parcels-stn` sections to
   data-sources.html (MnGeo compilation, counties, pull dates, Itasca
   owner caveat); give each layer its own popup data-link anchor
   instead of shared `"parcels"`. Carry `source_dataset` (or a short
   source code) through `map_parcel()` and show it in the popup Source
   row.
2. Owner fallback decision for Paul/chapter: where `owner_name` is
   null but `tax_name` is populated, either (a) show tax_name labeled
   "Taxpayer of record" — fixes all 24,448 Itasca + 72 Clearwater
   parcels including Mount Itasca = City of Coleraine — or (b) show it
   only for public land classes (7xx/9xx), keeping private taxpayer
   names off. Either beats silent null; (b) is the smaller change to
   the Nov 10 privacy ruling. Also carry `ownership` where present.
3. Rewrite SOURCES.md Arrowhead section for the whole-polygon set
   (44,708 raw / 44,649 published, 2026-11-19); delete or correct
   "NOT published" and Hubbard "Working view only"; update
   data-sources footer date.
4. Schedule the six-month re-pull the sources page promises (MnGeo
   quarterly refresh; next after the Nov 9 2026 flip), and stamp pull
   date + compilation content date into each site parcel file's
   properties or a sidecar manifest, as Driftless already does.
5. Label Shape__Area-derived acres as derived in the popup, or carry
   an `acres_source` flag from the build.
