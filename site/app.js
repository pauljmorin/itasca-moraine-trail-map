/* NCTA Minnesota Map, v7.
 *
 * Single-page Leaflet map. Plain script, no build step, no API keys.
 * Data: simplified site copies under data/ (built by
 * scripts/build_site_data.py from the working data in ../data/).
 *
 * v7 (Nov 10, 2026 — the full cartography build from
 * docs/cartography-notes-2026-11-10.md): corridor-clipped context
 * layers (roads in four classes incl. the moved state forest
 * roads; non-road access with the OHV/hunter colour fixes),
 * zoom-band-stepped weights and kind gates, the unified annotation
 * pass (terminus > gap > section > mile/chainage, with the v6
 * never-touch placement preserved), state mile markers (M2), the
 * chainage measured spine (S1), the marching gap + Carsonite sign
 * chip (S2), base-map casing registers (S3), the Places layer
 * (S4), and Winter/print behaviour (S5).
 *
 * v4 (Nov 10, 2026 — Paul approved the full redesign from
 * docs/design-review/UX-REVIEW.md + DESIGN-REVIEW.md): the section
 * record lives in a persistent INSPECTOR in the left panel, fed by
 * one selection model (click / tap / Find / prev-next / arrow keys).
 * Hover is demoted to a small dwell chip that only advertises the
 * click. The v3 cursor-following full-record hover card and the
 * stretch click popup are deleted.
 *
 * PRIVACY: the parcel layer shows parcel ID, county, land class,
 * acres, and the OWNER name + mailing address exactly as published
 * in the county parcel records — public record, shown per the
 * chapter's 2026-11-10 ruling (see scripts/build_site_data.py); the
 * layer is currently UI-disabled. Maintainer contact fields in the
 * access source data are stripped and never displayed. Adopter
 * names follow the opposite rule: the site copies of the stretches
 * carry PLACEHOLDER names only ("Test adopter 1", "Test adopter 2",
 * ...) assigned by the build script; the real adopter names exist
 * only in the working data and are never copied into any site file.
 *
 * STRUCTURE: layers load lazily the first time their toggle is
 * switched on; each is just an entry in LAYERS below.
 */
"use strict";

/* ------------------------------------------------------- tokens
   Design tokens (DESIGN-REVIEW §1): style.css carries the same
   values as CSS variables; keep the two in step. */
var COLORS = {
  trail: "#1a9850",        /* Itasca Moraine green */
  trailDeep: "#14532d",
  neighbour: "#7e6a9e",    /* Laurentian Lakes, demoted (D2) */
  adopted: "#e08214",
  adoptedDeep: "#6e4400",
  adoptedHover: "#b45f06",
  gap: "#d7301f",
  gapDeep: "#b2182b",
  tick: "#37474f",
  casing: "#ffffff",
  roads: "#616161",
  assetPin: "#e6550d",
};
var CHAPTER_COLORS = { ITM: COLORS.trail, LLC: COLORS.neighbour };
var CHAPTER_NAMES = {
  ITM: "Itasca Moraine Chapter",
  LLC: "Laurentian Lakes Chapter",
  /* Added Nov 13, 2026 (NCT — all Minnesota): the other Minnesota
     chapters, west to east, as the NCTA codes them in the official
     line. BRT is the Border Route Trail (Border Route Trail
     Association). BSC is left unmapped — 2 short features near
     Duluth, code meaning unknown; the popup falls back to "BSC". */
  MWP: "Minnesota Waters and Prairie Chapter",
  STN: "Star of the North Chapter",
  ARW: "Arrowhead Chapter",
  ELY: "Ely Northwoods Chapter",
  KEK: "Kekekabic Trail Chapter",
  BRT: "Border Route Trail",
};


/* Chapter board presets (Paul, Dec 15, 2026): one click (or a
   #chapter=<code> link) frames a Minnesota chapter and turns on
   the board layers, with their toggles revealed in the panel —
   the Dec 14 failure mode was a link whose layers were on but
   whose toggles were hidden in collapsed groups. Bounds are
   measured from the chapter-tagged features in
   data/trail-minnesota.geojson (NCTA official line), except
   Star of the North (data/trail-stn.geojson, MN-84 to Hwy 6 —
   the service tags most of that trail ARW) and Arrowhead
   (framed east of Hwy 6 for the same reason). Border Route
   bounds are its NCT-tagged extent; Superior Hiking bounds are
   the DNR state-park file's extent, which is partial (see note).
   Parcels stay OFF in every preset (owner-name policy layer,
   opt-in); past timber sales stay OFF (board view, Dec 14);
   red = to be auctioned, amber = assessed for future sale,
   dashed gray = already auctioned. NCTA mile markers are the
   authoritative mileage; chainage is derived and ITM-only. */
var CHAPTER_PRESETS = [
  { code: "mwp", name: "Minnesota Waters and Prairie",
    bounds: [[46.2534, -96.7163], [46.7184, -95.7103]] },
  { code: "llc", name: "Laurentian Lakes",
    bounds: [[46.7184, -95.7191], [47.1743, -94.8770]] },
  { code: "itm", name: "Itasca Moraine",
    bounds: [[46.9913, -95.2191], [47.1815, -94.2502]],
    on: ["stretches", "gaps", "boundaries", "loops", "chainage",
         "chapterplaces"] },
  { code: "stn", name: "Star of the North",
    bounds: [[47.0388, -94.2100], [47.1359, -93.8465]],
    on: ["trail-stn", "campsites-stn"],
    note: "Framed MN-84 to Highway 6 from the Star of the North " +
      "selection line; the NCTA service tags most of this trail " +
      "as Arrowhead, so the chapter attribute alone would " +
      "misframe it." },
  { code: "arw", name: "Arrowhead",
    bounds: [[47.0987, -93.8570], [47.8485, -92.0933]],
    on: ["reroute-arrowhead", "campsites-arrowhead", "parcels-ownership"],
    off: ["gov-owned", "logjanuary", "logplanned"],
    note: "Framed east of Highway 6 (Arrowhead proper). West of " +
      "there the same tread is the Star of the North chapter, " +
      "though the NCTA service tags it Arrowhead." },
  { code: "ely", name: "Ely Northwoods",
    bounds: [[47.8304, -92.0941], [47.9318, -91.7555]] },
  { code: "kek", name: "Kekekabic Trail",
    bounds: [[47.9295, -91.7555], [48.0917, -90.8247]],
    on: ["bwca-portages"] },
  { code: "brt", name: "Border Route Trail",
    bounds: [[47.9865, -90.8254], [48.1022, -89.9335]],
    on: ["brt"] },
  { code: "sht", name: "Superior Hiking Trail",
    bounds: [[46.6660, -92.3077], [47.9991, -89.8974]],
    on: ["sht"],
    note: "Partner trail, partial line: the file is the DNR " +
      "state-park portions only (about 146 of 310 published " +
      "miles), so gaps in the line are gaps in the source, " +
      "not in the trail." },
];
var BOARD_LAYERS_ON = ["trail-minnesota", "trail", "termini",
  "milemarkers", "alerts", "alerts-mn-lines", "logjanuary",
  "logplanned", "gov-owned", "places"];
var BOARD_LAYERS_OFF = ["logpast", "parcels-ownership", "assets", "treeheight"];
/* Itasca Moraine inventory layers: on only in the ITM preset,
   off elsewhere so another chapter's board is not shown ITM
   adoption data as if it were theirs. */
var ITM_ONLY_LAYERS = ["stretches", "gaps", "boundaries", "loops",
  "chainage", "chapterplaces"];
var currentChapter = null;
function chapterPreset(code) {
  for (var i = 0; i < CHAPTER_PRESETS.length; i++) {
    if (CHAPTER_PRESETS[i].code === code) return CHAPTER_PRESETS[i];
  }
  return null;
}

/* ------------------------------------------------------------- map */

/* Shareable view (Paul, Nov 12, 2026): a #view=lat,lng,zoom link
   opens on that view. Parsed here, before the map exists, so the
   first paint is already the shared view — no flash of the
   default and then a jump. Invalid values fall back to the
   default centre/zoom below. */
var initialView = (function () {
  var m = /view=([-\d.]+),([-\d.]+),(\d+(?:\.\d+)?)/
    .exec(location.hash || "");
  if (!m) return null;
  var lat = parseFloat(m[1]), lng = parseFloat(m[2]),
      z = parseFloat(m[3]);
  if (!isFinite(lat) || !isFinite(lng) || !isFinite(z)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (z < 0 || z > 19) return null;
  return { center: [lat, lng], zoom: z };
})();

var map = L.map("map", initialView ?
  { center: initialView.center, zoom: initialView.zoom } :
  { center: [47.02, -94.95], zoom: 10 });
/* A #chapter= link frames that chapter on first paint (the
   layer side of the preset is applied in applyHash, once the
   toggles exist). An explicit #view= still wins the framing. */
(function frameInitialChapter() {
  if (initialView) return;
  var m = /chapter=([a-z]+)/.exec(location.hash || "");
  var preset = m ? chapterPreset(m[1]) : null;
  if (!preset) return;
  currentChapter = preset.code;
  try {
    map.fitBounds(preset.bounds, { padding: [24, 24] });
  } catch (e) {}
})();

/* Zoom ceiling (Paul, Nov 11, 2026 — "one more notch"): each base
   goes one level past its server's native max and upscales the
   native tiles there (maxNativeZoom), same pattern as the LiDAR
   canopy pair — so the map tops out at z18 on the default Topo. */
var topo = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
  maxZoom: 18, maxNativeZoom: 17,
  attribution: "Map data: © OpenStreetMap contributors, SRTM | " +
    "map style: © OpenTopoMap (CC-BY-SA)",
}).addTo(map);

var osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "© OpenStreetMap contributors",
});

/* White — no basemap (Paul, Nov 17, 2026): an empty layer group, so
   choosing it removes the tiles and the map background goes white
   (body.base-white in style.css). First button in the Basemap list,
   for the board member's black-and-white line drawing. */
var whiteBase = L.layerGroup([]);

/* Base layers. v2 added the MnGeo LiDAR hillshade + aerials; v3 cut
   the USGS shaded relief and the MnGeo spring aerial and added the
   USGS Topo (1:24,000 quadrangle series); v4 makes OpenTopoMap the
   default (DESIGN-REVIEW §2: it flatters the moraine and nothing in
   it mimics the adopted amber), OSM second, and shortens the names
   (UX P5). Endpoints verified live 2026-11-10 — see SOURCES.md. */
var MN_WMS = "https://imageserver.gisdata.mn.gov/cgi-bin/wmswm?";
var mnHillshade = L.tileLayer.wms(MN_WMS, {
  layers: "hillshd", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Shaded relief (LiDAR hillshade): MnGeo / Minnesota DNR",
});
var usgsTopo = L.tileLayer(
  "https://basemap.nationalmap.gov/arcgis/rest/services/" +
    "USGSTopo/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 17, maxNativeZoom: 16,
    attribution: "Topo: USGS, The National Map",
  });
var usgsImagery = L.tileLayer(
  "https://basemap.nationalmap.gov/arcgis/rest/services/" +
    "USGSImageryOnly/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 17, maxNativeZoom: 16,
    attribution: "Aerial imagery: USGS, The National Map (NAIP)",
  });
var esriImagery = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/" +
    "World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Aerial imagery: Esri, Maxar, Earthstar Geographics",
  });

/* The rest of the nine surviving bases (Nov 11, 2026 prune):
   Paul reviewed the sixteen candidates wired Nov 10 and cut seven
   (Esri World Topo, Stamen Terrain, both CARTO bases,
   Thunderforest Outdoors, Esri World Hillshade, OSM Humanitarian)
   -- the two key-gated definitions and their placeholder keys went
   with them; the map needs no API key for any base. The chooser
   order below is task order, not vendor order: Topographic (the
   working maps) / Relief / Aerial (ground truth) / Streets &
   trails (orientation). See SOURCES.md. Nov 16, 2026 (Paul):
   the no-key rule is lifted for Mapbox Outdoors — see the
   Mapbox note below; MapTiler Outdoor + Stadia Outdoors are
   the same idea, wired when their keys arrive. */
var usgsImageryTopo = L.tileLayer(
  "https://basemap.nationalmap.gov/arcgis/rest/services/" +
    "USGSImageryTopo/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 17, maxNativeZoom: 16,
    attribution: "Imagery + topo: USGS, The National Map (NAIP)",
  });
var esriNatGeo = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/" +
    "NatGeo_World_Map/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 17, maxNativeZoom: 16,
    attribution: "National Geographic, Esri, DeLorme, HERE, " +
      "UNEP-WCMC, USGS",
  });
var cyclosm = L.tileLayer(
  "https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/" +
    "{z}/{x}/{y}.png", {
    subdomains: "abc", maxZoom: 20,
    attribution: "© OpenStreetMap contributors, CyclOSM",
  });

/* Added Nov 16, 2026 (Paul: the AllTrails look — "it is really
   good"): Mapbox Outdoors, the style AllTrails builds on. Needs
   the chapter's Mapbox public token (pk.*) below — a public key
   by design, visible in the page source; free tier 50,000 map
   loads/month. The token was verified live over the chapter
   Nov 16 (HTTP 200, 512 px PNG). Mapbox serves 512 px tiles,
   hence tileSize 512 + zoomOffset -1. Mapbox asked for a
   payment method at signup; Paul added one. The Nov 11
   "no API key for any base" rule is superseded for this base
   by Paul's Nov 16 choice. Stadia Outdoors is the same idea
   from another vendor — wired when its key arrives. */
var MAPBOX_TOKEN = "pk.eyJ1IjoicGF1bGptb3JpbiIsImEiOiJjbXdqYzg2djEwMXF5MnhxMTA2YTQ3Nm1kIn0.eH8KH7srHEdkoALWHYVvVQ";
var mapboxOutdoors = L.tileLayer(
  "https://api.mapbox.com/styles/v1/mapbox/outdoors-v12/tiles/" +
    "{z}/{x}/{y}?access_token=" + MAPBOX_TOKEN, {
    tileSize: 512, zoomOffset: -1, maxZoom: 22, maxNativeZoom: 22,
    attribution: "© Mapbox, © OpenStreetMap contributors",
  });

/* Added Nov 16, 2026 (Paul): MapTiler Outdoor — the same
   AllTrails-style outdoors base from MapTiler. Key verified live
   Nov 16 (HTTP 200 tile with the site's Origin; 403 without it —
   the key is origin-restricted to pauljmorin.github.io, which is
   exactly right: only the map site can use it). Free plan,
   100,000 map loads/mo, stops rather than bills. Raster tiles are
   512 px like Mapbox's. */
var MAPTILER_KEY = "guMWwDin1DDGgTJSmAvP";
var maptilerOutdoor = L.tileLayer(
  "https://api.maptiler.com/maps/outdoor/{z}/{x}/{y}.png?key=" +
    MAPTILER_KEY, {
    tileSize: 512, zoomOffset: -1, maxZoom: 22, maxNativeZoom: 20,
    attribution: "© MapTiler, © OpenStreetMap contributors",
  });

/* Added Nov 16, 2026 (Paul): Stadia Outdoors — the same
   AllTrails-style outdoors base from Stadia Maps. Key verified live
   Nov 16 (HTTP 200 tile). Quirk worth knowing: a bare curl with no
   Referer got 401, and with the site's Referer it works — the
   property uses domain auth, and the browser sends a Referer from
   the live site, so the map page is fine. Free plan, 200,000
   credits/month, no card, non-commercial. Raster tiles are 256 px. */
var STADIA_KEY = "3835d885-64ac-4e35-a98c-c401e23ed7a7";
var stadiaOutdoors = L.tileLayer(
  "https://tiles.stadiamaps.com/tiles/outdoors/{z}/{x}/{y}.png" +
    "?api_key=" + STADIA_KEY, {
    maxZoom: 20, maxNativeZoom: 20,
    attribution: "© Stadia Maps, © OpenMapTiles, © OpenStreetMap " +
      "contributors",
  });

/* Added Nov 16, 2026 (Paul): Waymarked Trails hiking routes.
   This is an OVERLAY, not a base — transparent tiles carrying
   only the waymarked hiking routes (osmc:symbol), drawn over
   any base. Keyless, free, no API key; community infrastructure
   with a fair-use policy. Tiles are empty (near-blank) where
   no waymarked route crosses — that is correct behaviour, not
   a missing tile. Verified live Nov 16: z10/z12 tiles over the
   chapter return HTTP 200 (blank where no route crosses). */
var waymarkedHiking = L.tileLayer(
  "https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png", {
    maxZoom: 18, opacity: 0.75,
    attribution: "Hiking routes: © Waymarked Trails (Sarah " +
      "Hoffmann), © OpenStreetMap contributors",
  });

/* Added Nov 11, 2026 (Paul approved the pair): two bases that
   fill the chooser's real gaps -- a winter view and time depth.
   Neither needs a key; both endpoints verified live over the
   chapter the day they landed (see SOURCES.md). */
var esriWayback2014 = L.tileLayer(
  "https://wayback.maptiles.arcgis.com/arcgis/rest/services/" +
    "World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/5844/" +
    "{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Aerial imagery (2014): Esri World Imagery " +
      "Wayback, release of 2014-12-30",
  });

/* Added Nov 13, 2026 (Paul: year-by-year aerials, labelled by year
   and season): Esri Wayback year-end releases 2018–2025. Same
   rule as the 2014 entry — the release closest to (and on/before)
   Dec 31 of each year, from the Wayback config (198 releases,
   2014-02-20 → 2026-10-29, fetched 2026-11-13). Verified live
   over the chapter: z12 tiles at 5 points, HTTP 200 JPEG, each
   year byte-distinct. 2015–2017 are NOT added: at all 5 points
   they 301-redirect to release 31144 (2014-06-11) and return
   byte-identical tiles to the 2014 base. 2026 is NOT added: the
   current Aerial (Esri) base already serves the newest imagery.
   Tiles 301-redirect to the release that published that tile, so
   a year entry shows imagery "of that year or earlier". RELABELLED
   Nov 13, 2026 (Paul): the menu labels are the year the photo was
   actually taken (capture year, from Esri's per-release metadata
   SRC_DATE), not the release date — the release date is when Esri
   published the snapshot, and the photos inside it are older.
   Measured Nov 13 at 3 corridor points: 2025 release = 2024,
   2023 = 2019, 2022 = 2021, 2021 = 2017–19, 2019 = 2017,
   2014 = 1999. The 2018, 2020 and 2024 releases are UNMEASURED
   (metadata service timed out) — their labels still show the
   release year until they are measured. */
var esriWayback2018 = L.tileLayer(
  "https://wayback.maptiles.arcgis.com/arcgis/rest/services/" +
    "World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/23448/" +
    "{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Aerial imagery (2018): Esri World Imagery " +
      "Wayback, release of 2018-12-14",
  });
var esriWayback2019 = L.tileLayer(
  "https://wayback.maptiles.arcgis.com/arcgis/rest/services/" +
    "World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/4756/" +
    "{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Aerial imagery (2019): Esri World Imagery " +
      "Wayback, release of 2019-12-12",
  });
var esriWayback2020 = L.tileLayer(
  "https://wayback.maptiles.arcgis.com/arcgis/rest/services/" +
    "World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/29260/" +
    "{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Aerial imagery (2020): Esri World Imagery " +
      "Wayback, release of 2020-12-16",
  });
var esriWayback2021 = L.tileLayer(
  "https://wayback.maptiles.arcgis.com/arcgis/rest/services/" +
    "World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/26120/" +
    "{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Aerial imagery (2021): Esri World Imagery " +
      "Wayback, release of 2021-12-21",
  });
var esriWayback2022 = L.tileLayer(
  "https://wayback.maptiles.arcgis.com/arcgis/rest/services/" +
    "World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/45134/" +
    "{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Aerial imagery (2022): Esri World Imagery " +
      "Wayback, release of 2022-12-14",
  });
var esriWayback2023 = L.tileLayer(
  "https://wayback.maptiles.arcgis.com/arcgis/rest/services/" +
    "World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/56102/" +
    "{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Aerial imagery (2023): Esri World Imagery " +
      "Wayback, release of 2023-12-07",
  });
var esriWayback2024 = L.tileLayer(
  "https://wayback.maptiles.arcgis.com/arcgis/rest/services/" +
    "World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/16453/" +
    "{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Aerial imagery (2024): Esri World Imagery " +
      "Wayback, release of 2024-12-12",
  });
var esriWayback2025 = L.tileLayer(
  "https://wayback.maptiles.arcgis.com/arcgis/rest/services/" +
    "World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/13192/" +
    "{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Aerial imagery (2025): Esri World Imagery " +
      "Wayback, release of 2025-12-18",
  });

/* Added Nov 13, 2026 (Paul: year-by-year aerials): MnGeo
   Geospatial Image Service layers, same WMS endpoint and pattern
   as the hillshade (L.tileLayer.wms, MN_WMS). All verified live
   over the chapter with GetMap requests (2 km box around lat
   47.05, lon -95.0, 512x512 JPEG). nc13hm is the Spring Aerial
   Imagery Program leaf-off layer (spring 2013, 50 cm; covers the
   whole corridor, unlike nw14, which is blank over most of it).
   fall12 is the 2012 fall Central layer. The fsa* layers are the
   per-vintage NAIP mosaics (summer leaf-on); fsa2023/fsa2025 are
   in the menu as the 2023/2025 summer entries, beside the Dec
   Wayback entries for those years. usgs2006, fsa (2003) and doq (1991) are the older
   statewide layers. */
var mnAerial2013Spring = L.tileLayer.wms(MN_WMS, {
  layers: "nc13hm", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2013, spring leaf-off): MnGeo / " +
    "Minnesota DNR (Spring Aerial Imagery Program)",
});
var mnAerial2012Fall = L.tileLayer.wms(MN_WMS, {
  layers: "fall12", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2012, fall): MnGeo",
});
var mnAerial2025 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2025", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2025 NAIP): USDA / MnGeo",
});
var mnAerial2023 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2023", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2023 NAIP): USDA / MnGeo",
});
var mnAerial2021 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2021", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2021 NAIP): USDA / MnGeo",
});
var mnAerial2019 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2019", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2019 NAIP): USDA / MnGeo",
});
var mnAerial2017 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2017", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2017 NAIP): USDA / MnGeo",
});
var mnAerial2015 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2015", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2015 NAIP): USDA / MnGeo",
});
var mnAerial2013 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2013", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2013 NAIP): USDA / MnGeo",
});
var mnAerial2010 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2010", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2010 NAIP): USDA / MnGeo",
});
var mnAerial2009 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2009", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2009 NAIP): USDA / MnGeo",
});
var mnAerial2008 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2008", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2008 NAIP): USDA / MnGeo",
});
var mnAerial2006 = L.tileLayer.wms(MN_WMS, {
  layers: "usgs2006", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2006): USGS / MnGeo",
});
var mnAerial2003 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (2003): USDA FSA / MnGeo",
});
var mnAerial1991 = L.tileLayer.wms(MN_WMS, {
  layers: "doq", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Aerial imagery (1991, black-and-white): USGS / MnGeo",
});

/* Added Nov 25, 2026 (Paul, voice: "does infrared exist for
   the air photography — if so, put it into the viewer"): the
   color-infrared (CIR) twins of the year aerials, same WMS
   endpoint and pattern as the RGB entries above. MnGeo serves
   a CIR rendering for most NAIP vintages (4-band RGBI) plus
   the county/project CIR flights. Every layer below was verified
   live Nov 25 with GetMap requests at corridor points (2 km
   box, 256x256 JPEG) — see docs/infrared-bands-2026-11-25.md.
   Coverage notes, from the same check: the statewide FSA CIR
   layers cover the whole corridor; nc13hmcir matches its RGB
   twin exactly (real at Itasca State Park, Akeley, Nevis and
   Lake George; blank at Park Rapids, as the RGB layer is
   there); itas18cir is Itasca County only (blank at Park
   Rapids, real at Grand Rapids); nc13ftcir is northern MN
   (real at Grand Rapids, blank at Ely). NOT added: ncir09
   (2009, Big Fork/Little Fork watersheds only — no corridor
   coverage) and nw14cir (2014 NW, blank over most of the
   corridor — same verdict as its RGB twin Nov 13). The Nov 13
   note's blanket "the *cir renderings were not added" is
   superseded by this entry: Paul asked for CIR explicitly. */
var mnCir2025 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2025cir", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2025 NAIP CIR): USDA / MnGeo",
});
var mnCir2023 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2023cir", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2023 NAIP CIR): USDA / MnGeo",
});
var mnCir2021 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2021cir", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2021 NAIP CIR): USDA / MnGeo",
});
var mnCir2019 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2019cir", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2019 NAIP CIR): USDA / MnGeo",
});
var mnCir2017 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2017cir", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2017 NAIP CIR): USDA / MnGeo",
});
var mnCir2015 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2015cir", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2015 NAIP CIR): USDA / MnGeo",
});
var mnCir2013 = L.tileLayer.wms(MN_WMS, {
  layers: "fsa2013cir", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2013 NAIP CIR): USDA / MnGeo",
});
var mnCir2013Spring = L.tileLayer.wms(MN_WMS, {
  layers: "nc13hmcir", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2013, spring leaf-off CIR): " +
    "MnGeo / Minnesota DNR (Spring Aerial Imagery Program)",
});
var mnCir2013North = L.tileLayer.wms(MN_WMS, {
  layers: "nc13ftcir", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2013, North CIR): MnGeo",
});
var mnCir2012Fall = L.tileLayer.wms(MN_WMS, {
  layers: "fallcir12", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2012, fall CIR): MnGeo",
});
var mnCir2008 = L.tileLayer.wms(MN_WMS, {
  layers: "cir2008", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2008 NAIP CIR): USDA / MnGeo",
});
var mnCir2018Itasca = L.tileLayer.wms(MN_WMS, {
  layers: "itas18cir", format: "image/jpeg", transparent: false,
  version: "1.1.1",
  attribution: "Infrared imagery (2018, Itasca County CIR): MnGeo",
});

/* ArcGIS ImageServer as a tile layer (Paul, Nov 25, 2026 —
   the nonstandard band combinations): the Sentinel-2 service
   has no cached tile endpoint, so each tile is a live
   exportImage render of that tile's bbox, with the rendering
   rule (band combination or index) named in the request. The
   plain (non-DRA) rules are used on purpose: DRA re-stretches
   every tile to its own contents, so neighbouring tiles would
   not match; the fixed-stretch rules render every tile the
   same way. Leaflet hands getTileUrl the tile coords at the
   clamped native zoom (_tileZoom), so coords.z is the zoom the
   bbox is computed at — no rescaling is needed. Verified live
   Nov 25: exportImage requests at a Park Rapids bbox returned
   HTTP 200 JPEGs for every rule below (see
   docs/infrared-bands-2026-11-25.md). */
var S2_IMAGE = "https://sentinel.arcgis.com/arcgis/rest/services/Sentinel2/ImageServer";
/* Sentinel-2 scene-date selector (Paul, Nov 25, 2026): the
   selected day's time window, shared by all ten renders. null
   means the service default — the latest scene. The window is
   SEVEN UTC days ending on the picked day, "startMs,endMs",
   appended to exportImage as &time=. A single-day window
   leaves tiles blank: the corridor spans five Sentinel-2
   tiles on different orbits, and a day the date list offers
   (any tile has a scene that day) may have no scene at all
   over part of the corridor — the service then returns a
   near-black tile (measured Nov 28: 9 Nov 2026 rendered a
   2 KB, mean-1.0 tile over the west end, real imagery over
   the middle and east; a 7-day window ending 9 Nov rendered
   real imagery everywhere). The window keeps every tile's
   latest scene on or before the picked date, so a picked
   date never shows grey. s2DateValue holds the picked day
   itself (the date-picker option value); the window is
   derived from it in setS2Date. The window alone does NOT
   fix coarse zooms: with a window the service returns a
   blank tile when the requested pixels are coarser than
   ~50 m (measured Nov 28 — z=10 blank at 256 px, real at
   512 px), so getTileUrl also steps the output size up at
   z<11 while a window is set (see there). */
var s2TimeWindow = null;
var ImageServerLayer = L.TileLayer.extend({
  options: { serviceUrl: null, renderingRule: null },
  getTileUrl: function (coords) {
    var z = coords.z, n = Math.pow(2, z), R = 20037508.34;
    var minx = (coords.x / n * 2 - 1) * R;
    var maxx = ((coords.x + 1) / n * 2 - 1) * R;
    var maxy = (1 - coords.y / n * 2) * R;
    var miny = (1 - (coords.y + 1) / n * 2) * R;
    /* Output size (Nov 28, 2026): with a date window the service
       returns a BLANK tile when the requested pixels are coarser
       than ~50 m — measured: z=10 at 256 px (95 m/px) blank, at
       512 px (47 m/px) real imagery; z=9 blank at 512 px, real
       at 1024 px; z=8 blank at 1024 px, real at 2048 px; z=11+
       fine at 256 px. So with a window, keep the output at
       ~47 m/px: 256 px at z>=11, doubling per level below,
       capped at 2048 px. Without a window (latest scene) the
       service renders fine at 256 px at every zoom, so the
       ladder applies only with a window. Leaflet sizes the tile
       element at 256 px and the browser downscales the larger
       image — the same pattern as retina tiles. Residual: at
       z<=7 even 2048 px is coarser than ~50 m/px, so a dated
       scene may still come back blank that far out. */
    var px = 256;
    if (s2TimeWindow && z < 11) {
      px = Math.min(2048, 256 * Math.pow(2, 11 - z));
    }
    return this.options.serviceUrl + "/exportImage?bbox=" +
      [minx.toFixed(1), miny.toFixed(1),
       maxx.toFixed(1), maxy.toFixed(1)].join(",") +
      "&bboxSR=3857&imageSR=3857&size=" + px + "," + px +
      "&format=jpgpng" +
      "&renderingRule=" + encodeURIComponent(JSON.stringify(
        { rasterFunction: this.options.renderingRule })) +
      (s2TimeWindow ? "&time=" + s2TimeWindow : "") +
      "&f=image";
  }
});
/* Sentinel-2 band combinations (10 m, latest-scene mosaic).
   Order is Paul's priority order, CIR first; the rest is a
   best-guess usefulness order, PROVISIONAL until Paul ranks
   them — reorder the entries below to re-rank (the BASES
   entries below follow this same order). Band combinations
   and formulas are Esri's own rendering-rule descriptions,
   fetched from the service Nov 25 — see SOURCES.md. */
var s2Cir = new ImageServerLayer("", {
  serviceUrl: S2_IMAGE, renderingRule: "Color Infrared",
  maxZoom: 17, maxNativeZoom: 16,
  attribution: "Sentinel-2: ESA / Esri",
});
var s2Agriculture = new ImageServerLayer("", {
  serviceUrl: S2_IMAGE, renderingRule: "Agriculture",
  maxZoom: 17, maxNativeZoom: 16,
  attribution: "Sentinel-2: ESA / Esri",
});
var s2Ndvi = new ImageServerLayer("", {
  serviceUrl: S2_IMAGE, renderingRule: "NDVI Colormap",
  maxZoom: 17, maxNativeZoom: 16,
  attribution: "Sentinel-2: ESA / Esri",
});
var s2Ndmi = new ImageServerLayer("", {
  serviceUrl: S2_IMAGE, renderingRule: "NDMI Colorized",
  maxZoom: 17, maxNativeZoom: 16,
  attribution: "Sentinel-2: ESA / Esri",
});
var s2Geology = new ImageServerLayer("", {
  serviceUrl: S2_IMAGE, renderingRule: "Geology",
  maxZoom: 17, maxNativeZoom: 16,
  attribution: "Sentinel-2: ESA / Esri",
});
var s2Swir = new ImageServerLayer("", {
  serviceUrl: S2_IMAGE, renderingRule: "Short-wave Infrared",
  maxZoom: 17, maxNativeZoom: 16,
  attribution: "Sentinel-2: ESA / Esri",
});
var s2Bathymetric = new ImageServerLayer("", {
  serviceUrl: S2_IMAGE, renderingRule: "Bathymetric",
  maxZoom: 17, maxNativeZoom: 16,
  attribution: "Sentinel-2: ESA / Esri",
});
var s2Nbr = new ImageServerLayer("", {
  serviceUrl: S2_IMAGE, renderingRule: "Normalized Burn Ratio",
  maxZoom: 17, maxNativeZoom: 16,
  attribution: "Sentinel-2: ESA / Esri",
});
var s2Ndbi = new ImageServerLayer("", {
  serviceUrl: S2_IMAGE,
  renderingRule: "Normalized Difference Built-Up Index (NDBI)",
  maxZoom: 17, maxNativeZoom: 16,
  attribution: "Sentinel-2: ESA / Esri",
});
var s2Ndwi = new ImageServerLayer("", {
  serviceUrl: S2_IMAGE, renderingRule: "NDWI Raw",
  maxZoom: 17, maxNativeZoom: 16,
  attribution: "Sentinel-2: ESA / Esri",
});

/* LiDAR Shaded is a COMPOSED base: OpenSnowMap's pistes are a
   transparent overlay tile set with no cartography of their own
   (OpenSnowMap's own base snow map stays unused -- its author
   discourages outside use), so this entry stacks the
   pistes over the MN LiDAR Hillshade, the site's relief
   register. The hillshade layer object is shared: Leaflet moves
   a layer between parents, never duplicates it. Verified over
   the chapter: OSM pistes (nordic ski trails) are drawn around
   Itasca State Park and the Leech Lake shore; much of the
   corridor has none mapped, and there the base reads as plain
   hillshade. */
var snowPistes = L.tileLayer(
  "https://tiles.opensnowmap.org/pistes/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: "Snow trails: OpenSnowMap, " +
      "© OpenStreetMap contributors",
  });
var winterBase = L.layerGroup([mnHillshade, snowPistes]);

/* Added Nov 11, 2026 (Paul's LiDAR trio): the 2022
   second-generation LiDAR surfaces, built by
   scripts/build_lidar_trio.py from the state's 2022
   point clouds (first returns) and the seamless 0.5 m DEM,
   clipped to a ~100 m corridor either side of the trail --
   so these two tile sets exist ONLY along the corridor; beyond
   it the tiles simply end (ragged edges are by design).
   Canopy is a grey hillshade of the first-return surface --
   the bare-earth hillshade's sibling, same register.
   Canopy height is canopy-minus-ground in six flat 5 m bands
   (viridis: purple ground/low brush to yellow 25+ m — Nov 13,
   2026 redesign; the smooth green ramp was too subtle to read).
   Both credit the
   second-generation collection (2021-2024 statewide; the
   corridor blocks were flown spring 2022, leaf-off -- see
   SOURCES.md). Tiles are this repo's own files (site/tiles/),
   z9-15; past z15 the z15 tiles upscale. (z16 was rendered
   and measured -- 152.5 MB for 1,466 tiles -- then dropped:
   the shipped range stays in the tens-of-MB class.)
   Nov 11, 2026 redesign (design review §7): the canopy-height
   colour is ONE overlay ("Tree height") over the base layers,
   not a base — a corridor-only base blanks the world outside
   a 100 m strip and reads as a broken map. The tile layer
   object below serves the overlay; see TREE_HEIGHT below. The
   NW hillshade companion (treeShade) was removed Nov 12, 2026
   (Paul) — the colour alone carries the height. */
var mnCanopyHeight = L.tileLayer(
  "tiles/canopy-height/{z}/{x}/{y}.png", {
    maxZoom: 18, maxNativeZoom: 15,
    bounds: [[46.927759, -95.614014], [47.189712, -94.284668]],
    attribution: "Canopy height (LiDAR, 2022): MnGeo / " +
      "Minnesota DNR",
  });

/* ------------------------------------------------------- Basemap
   (design review R2): the base-map chooser lives in the panel,
   not in a floating box over the map. The working maps first —
   OpenTopoMap, with OpenStreetMap and Trails as sub-choices
   under it — then Bare Earth MN LiDAR (the merged
   Terrain/Winter hillshade), then the aerials (one menu, by
   year), then USGS Topo and National Geographic. Every base is
   listed (Paul, Nov 13, 2026): the old "More backgrounds"
   disclosure is gone. The two canopy radios are retired (see
   the note above): once Tree height exists as an overlay, a
   corridor-only base is a trap.
   setBase() is the only way the base changes; it keeps the
   imagery label flip, the casing register, and the Winter
   snowmobile emphasis in step (the old Leaflet layers control
   and its baselayerchange handler are gone). */
var BASES = [
  { name: "Topo (OpenTopoMap)", code: "topo", label: "Topo (OpenTopoMap)",
    layer: topo },
  /* Streets and Trails sit under Topo (Paul, Nov 13, 2026):
     they are the street-level working maps, so they read as
     sub-choices of Topo (indented, subChoice) rather than
     separate top-level bases. */
  { name: "Streets (OSM)", code: "streets", label: "Streets (OSM)",
    layer: osm, subChoice: true },
  { name: "Trails (CyclOSM)", code: "trails", label: "Trails (CyclOSM)",
    sub: "CyclOSM", layer: cyclosm, subChoice: true },
  { name: "Outdoors (Mapbox)", code: "mapbox", label: "Mapbox Outdoors",
    sub: "Mapbox", layer: mapboxOutdoors, subChoice: true },
  { name: "Outdoors (MapTiler)", code: "maptiler", label: "MapTiler Outdoor",
    sub: "MapTiler", layer: maptilerOutdoor, subChoice: true },
  { name: "Outdoors (Stadia)", code: "stadia", label: "Stadia Outdoors",
    sub: "Stadia", layer: stadiaOutdoors, subChoice: true },
  /* LiDAR Shaded (Paul, Nov 13, 2026): Terrain and Winter were
     the same LiDAR hillshade — Winter was the hillshade plus the
     snow pistes — so they are one button now. It uses winterBase
     (hillshade + snow trails), so the snow trails are kept, and
     winter: true keeps the snowmobile emphasis. The generic
     Aerial (NAIP 2023/25) is gone the same day: the year menu
     below carries recent aerial photography (2025 Dec newest),
     so a separate undated Aerial was redundant. */
  { name: "LiDAR Shaded", code: "lidar", label: "Bare Earth MN LiDAR",
    layer: winterBase, winter: true },
  /* Added Nov 13, 2026 (Paul: year-by-year aerials, labelled by
     year and season): newest first, Wayback above NAIP within a
     year. All verified live over the corridor — see the tile-layer
     definitions above and the research note in SOURCES.md. The
     2014 entry sits in its chronological slot, not at the head.
     Leaf state is labelled on every entry (Paul, Nov 26):
     leaf-on / leaf-off / fall / mixed / season unknown — see
     AERIAL_LEAF for the status of each entry and its evidence.
     RELABELLED Nov 13, 2026 (Paul): the Wayback entries are
     labelled by the year the photo was taken (capture year),
     not the release date — see the Wayback comment above. The
     2018, 2020 and 2024 releases are unmeasured, so those three
     labels still show the release year. */
  { name: "Aerial 2025 (Dec)", code: "aerial-2025", label: "Aerial 2024 photos (Dec 2025 release)",
    sub: "Esri Wayback snapshot", layer: esriWayback2025,
    meta: "Esri Wayback release 2025-12-18 · photos taken 2024 · sub-metre, varies by source tile · December snapshot · worldwide · natural colour (RGB)" },
  { name: "Aerial 2025 (summer)", code: "aerial-2025-naip", label: "Aerial 2025 (summer)",
    sub: "NAIP", layer: mnAerial2025,
    meta: "USDA NAIP via MnGeo · summer 2025 · 60 cm · statewide · natural colour (RGB)" },
  { name: "Aerial 2025 (summer, infrared)", code: "aerial-2025-summer-cir", label: "Aerial 2025 (summer, infrared)",
    sub: "NAIP · CIR", layer: mnCir2025,
    meta: "USDA NAIP via MnGeo · summer 2025 · 60 cm · statewide · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2024 (Dec)", code: "aerial-2024", label: "Aerial 2024 (Dec 2024 release)",
    sub: "Esri Wayback snapshot", layer: esriWayback2024,
    meta: "Esri Wayback release 2024-12-12 · capture year unmeasured — label shows release year · sub-metre, varies by source tile · December snapshot · worldwide · natural colour (RGB)" },
  { name: "Aerial 2023 (Dec)", code: "aerial-2023", label: "Aerial 2019 (Dec)",
    sub: "Esri Wayback snapshot", layer: esriWayback2023,
    meta: "Esri Wayback release 2023-12-07 · photos taken 2019 · sub-metre, varies by source tile · December snapshot · worldwide · natural colour (RGB)" },
  { name: "Aerial 2023 (summer)", code: "aerial-2023-naip", label: "Aerial 2023 (summer)",
    sub: "NAIP", layer: mnAerial2023,
    meta: "USDA NAIP via MnGeo · summer 2023 · 30 cm · statewide · natural colour (RGB)" },
  { name: "Aerial 2023 (summer, infrared)", code: "aerial-2023-summer-cir", label: "Aerial 2023 (summer, infrared)",
    sub: "NAIP · CIR", layer: mnCir2023,
    meta: "USDA NAIP via MnGeo · summer 2023 · 30 cm · statewide · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2022 (Dec)", code: "aerial-2022", label: "Aerial 2021 (Dec)",
    sub: "Esri Wayback snapshot", layer: esriWayback2022,
    meta: "Esri Wayback release 2022-12-14 · photos taken 2021 · sub-metre, varies by source tile · December snapshot · worldwide · natural colour (RGB)" },
  { name: "Aerial 2021 (Dec)", code: "aerial-2021", label: "Aerial 2017–19 (Dec)",
    sub: "Esri Wayback snapshot", layer: esriWayback2021,
    meta: "Esri Wayback release 2021-12-21 · photos taken 2017–19 · sub-metre, varies by source tile · December snapshot · worldwide · natural colour (RGB)" },
  { name: "Aerial 2021 (summer)", code: "aerial-2021-naip", label: "Aerial 2021 (summer)",
    sub: "NAIP", layer: mnAerial2021,
    meta: "USDA NAIP via MnGeo · summer–fall 2021 · 60 cm · statewide · natural colour (RGB)" },
  { name: "Aerial 2021 (summer, infrared)", code: "aerial-2021-summer-cir", label: "Aerial 2021 (summer, infrared)",
    sub: "NAIP · CIR", layer: mnCir2021,
    meta: "USDA NAIP via MnGeo · summer–fall 2021 · 60 cm · statewide · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2020 (Dec)", code: "aerial-2020", label: "Aerial 2020 (Dec)",
    sub: "Esri Wayback snapshot", layer: esriWayback2020,
    meta: "Esri Wayback release 2020-12-16 · capture year unmeasured — label shows release year · sub-metre, varies by source tile · December snapshot · worldwide · natural colour (RGB)" },
  { name: "Aerial 2019 (Dec)", code: "aerial-2019", label: "Aerial 2017 (Dec)",
    sub: "Esri Wayback snapshot", layer: esriWayback2019,
    meta: "Esri Wayback release 2019-12-12 · photos taken 2017 · sub-metre, varies by source tile · December snapshot · worldwide · natural colour (RGB)" },
  { name: "Aerial 2019 (summer)", code: "aerial-2019-naip", label: "Aerial 2019 (summer)",
    sub: "NAIP", layer: mnAerial2019,
    meta: "USDA NAIP via MnGeo · summer 2019 · 60 cm · statewide · natural colour (RGB)" },
  { name: "Aerial 2019 (summer, infrared)", code: "aerial-2019-summer-cir", label: "Aerial 2019 (summer, infrared)",
    sub: "NAIP · CIR", layer: mnCir2019,
    meta: "USDA NAIP via MnGeo · summer 2019 · 60 cm · statewide · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2018 (Dec)", code: "aerial-2018", label: "Aerial 2018 (Dec)",
    sub: "Esri Wayback snapshot", layer: esriWayback2018,
    meta: "Esri Wayback release 2018-12-14 · capture year unmeasured — label shows release year · sub-metre, varies by source tile · December snapshot · worldwide · natural colour (RGB)" },
  { name: "Aerial 2018 (Itasca Co., infrared)", code: "aerial-2018-itasca-cir", label: "Aerial 2018 (Itasca Co., infrared)",
    sub: "Itasca Co. · 30 cm · CIR", layer: mnCir2018Itasca,
    meta: "Itasca County via MnGeo · 2018 · 30 cm (1 ft) · Itasca County only · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2017 (summer)", code: "aerial-2017-naip", label: "Aerial 2017 (summer)",
    sub: "NAIP", layer: mnAerial2017,
    meta: "USDA NAIP via MnGeo · summer 2017 · 1 m · statewide · natural colour (RGB)" },
  { name: "Aerial 2017 (summer, infrared)", code: "aerial-2017-summer-cir", label: "Aerial 2017 (summer, infrared)",
    sub: "NAIP · CIR", layer: mnCir2017,
    meta: "USDA NAIP via MnGeo · summer 2017 · 1 m · statewide · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2015 (summer)", code: "aerial-2015-naip", label: "Aerial 2015 (summer)",
    sub: "NAIP", layer: mnAerial2015,
    meta: "USDA NAIP via MnGeo · summer 2015 · 1 m · statewide · natural colour (RGB)" },
  { name: "Aerial 2015 (summer, infrared)", code: "aerial-2015-summer-cir", label: "Aerial 2015 (summer, infrared)",
    sub: "NAIP · CIR", layer: mnCir2015,
    meta: "USDA NAIP via MnGeo · summer 2015 · 1 m · statewide · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2014 (Dec)", code: "aerial-2014", label: "Aerial 1999 (Dec)",
    sub: "Esri Wayback snapshot", layer: esriWayback2014,
    meta: "Esri Wayback release 2014-12-30 · photos taken 1999 · sub-metre, varies by source tile · December snapshot · worldwide · natural colour (RGB)" },
  { name: "Aerial 2013 (spring, leaf-off)", code: "aerial-2013-spring", label: "Aerial 2013 (spring, leaf-off)",
    sub: "MnGeo NW 50 cm · SAIP", layer: mnAerial2013Spring,
    meta: "MnGeo SAIP · spring 2013, leaf-off · 50 cm · NW Minnesota, patchy over the corridor · natural colour (RGB)" },
  { name: "Aerial 2013 (spring, leaf-off, infrared)", code: "aerial-2013-spring-cir", label: "Aerial 2013 (spring, leaf-off, infrared)",
    sub: "SAIP · 50 cm · CIR", layer: mnCir2013Spring,
    meta: "MnGeo SAIP · spring 2013, leaf-off · 50 cm · NW Minnesota, patchy over the corridor · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2013 (summer)", code: "aerial-2013-naip", label: "Aerial 2013 (summer)",
    sub: "NAIP", layer: mnAerial2013,
    meta: "USDA NAIP via MnGeo · summer 2013 · 1 m · statewide · natural colour (RGB)" },
  { name: "Aerial 2013 (summer, infrared)", code: "aerial-2013-summer-cir", label: "Aerial 2013 (summer, infrared)",
    sub: "NAIP · CIR", layer: mnCir2013,
    meta: "USDA NAIP via MnGeo · summer 2013 · 1 m · statewide · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2013 (north, infrared)", code: "aerial-2013-north-cir", label: "Aerial 2013 (north, infrared)",
    sub: "MnGeo North · 30 cm · CIR", layer: mnCir2013North,
    meta: "MnGeo · 2013 · 30 cm (1 ft) · northern Minnesota, incl. Grand Rapids · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2012 (fall)", code: "aerial-2012-fall", label: "Aerial 2012 (fall)",
    sub: "MnGeo Central", layer: mnAerial2012Fall,
    meta: "MnGeo · fall 2012 · 50 cm · Central Minnesota · natural colour (RGB)" },
  { name: "Aerial 2012 (fall, infrared)", code: "aerial-2012-fall-cir", label: "Aerial 2012 (fall, infrared)",
    sub: "MnGeo Central · 50 cm · CIR", layer: mnCir2012Fall,
    meta: "MnGeo · fall 2012 · 50 cm · Central Minnesota · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2010 (summer)", code: "aerial-2010-naip", label: "Aerial 2010 (summer)",
    sub: "NAIP", layer: mnAerial2010,
    meta: "USDA NAIP via MnGeo · summer 2010 · 1 m · statewide · natural colour (RGB)" },
  { name: "Aerial 2009 (summer)", code: "aerial-2009-naip", label: "Aerial 2009 (summer)",
    sub: "NAIP", layer: mnAerial2009,
    meta: "USDA NAIP via MnGeo · summer 2009 · 1 m · statewide · natural colour (RGB)" },
  { name: "Aerial 2008 (summer)", code: "aerial-2008-naip", label: "Aerial 2008 (summer)",
    sub: "NAIP", layer: mnAerial2008,
    meta: "USDA NAIP via MnGeo · summer 2008 · 1 m · statewide · natural colour (RGB)" },
  { name: "Aerial 2008 (summer, infrared)", code: "aerial-2008-summer-cir", label: "Aerial 2008 (summer, infrared)",
    sub: "NAIP · CIR", layer: mnCir2008,
    meta: "USDA NAIP via MnGeo · summer 2008 · 1 m · statewide · false-colour infrared (NIR–red–green)" },
  { name: "Aerial 2006 (summer/fall)", code: "aerial-2006", label: "Aerial 2006 (summer/fall)",
    sub: "USGS 40-county · 1 m", layer: mnAerial2006,
    meta: "USGS via MnGeo · summer/fall 2006 · 1 m · 40 counties · natural colour (RGB)" },
  { name: "Aerial 2003 (summer)", code: "aerial-2003", label: "Aerial 2003 (summer)",
    sub: "FSA", layer: mnAerial2003,
    meta: "USDA FSA via MnGeo · summer 2003 · 1 m · statewide · natural colour (RGB)" },
  { name: "Aerial 1991 (black-and-white)", code: "aerial-1991", label: "Aerial 1991 (black-and-white)",
    sub: "USGS DOQ · 1 m", layer: mnAerial1991,
    meta: "USGS via MnGeo · 1991 · 1 m · statewide · black-and-white" },
  { name: "Aerial (Esri)", code: "esri-aerial", label: "ESRI World Imagery",
    layer: esriImagery,
    /* Date measured Nov 25, 2026, at 3 corridor points via the
       service's identify (SRC_DATE): 4 Jul 2025 west, 2 Jun
       2025 middle, 26 Sep 2025 east — all summer 2025, so the
       corner readout says Jun–Sep 2025. The mosaic is living:
       the date varies by location, and newer imagery may
       arrive. */
    date: "Jun–Sep 2025",
    meta: "Esri World Imagery (Maxar et al.) · captured Jun–Sep 2025 along the corridor (measured Nov 25 at 3 points; varies by location) · 0.31–0.5 m · worldwide · natural colour (RGB)" },
  { name: "Aerial + Topo (NAIP 2023/25)", code: "aerial-topo", label: "Aerial + Topo (NAIP 2023/25)",
    sub: "NAIP with topo labels", layer: usgsImageryTopo,
    date: "NAIP 2023/25",
    meta: "USGS The National Map (NAIP 2023/25) · 30–60 cm · statewide · natural colour (RGB) + topo labels" },
  /* Sentinel-2 band combinations (Paul, Nov 25, 2026): the
     nonstandard renders, in the Sentinel menu
     below the aerial menu — each is one current mosaic, not a
     year aerial, so they do not belong in the year menu. ORDER
     is provisional (CIR first, the rest best-guess usefulness)
     until Paul ranks them — reorder this block to re-rank.
     imagery: true keeps the label treatment setBase gives the
     "Aerial" bases. */
  { name: "Sentinel-2 — Color Infrared", code: "s2-cir", label: "Sentinel-2 Color Infrared",
    sub: "10 m · latest scene", layer: s2Cir, imagery: true,
    meta: "Sentinel-2 (ESA) via Esri · latest scene (mosaic; vintage varies by tile) · 10 m · NIR–red–green false colour · healthy vegetation bright red" },
  { name: "Sentinel-2 — Agriculture", code: "s2-agriculture", label: "Sentinel-2 Agriculture",
    sub: "10 m · latest scene", layer: s2Agriculture, imagery: true,
    meta: "Sentinel-2 (ESA) via Esri · latest scene (mosaic; vintage varies by tile) · 10 m · SWIR-1–NIR–blue · vigorous crops bright green, stressed dull green, bare ground brown" },
  { name: "Sentinel-2 — NDVI", code: "s2-ndvi", label: "Sentinel-2 NDVI",
    sub: "10 m · latest scene", layer: s2Ndvi, imagery: true,
    meta: "Sentinel-2 (ESA) via Esri · latest scene (mosaic; vintage varies by tile) · 10 m · NDVI (NIR−red)/(NIR+red), colour-mapped · dark green vigorous vegetation, brown sparse" },
  { name: "Sentinel-2 — NDMI", code: "s2-ndmi", label: "Sentinel-2 NDMI",
    sub: "10 m · latest scene", layer: s2Ndmi, imagery: true,
    meta: "Sentinel-2 (ESA) via Esri · latest scene (mosaic; vintage varies by tile) · 10 m · NDMI (NIR−SWIR-1)/(NIR+SWIR-1), colour-mapped · moist ground blue, dry ground yellow-brown" },
  { name: "Sentinel-2 — Geology", code: "s2-geology", label: "Sentinel-2 Geology",
    sub: "10 m · latest scene", layer: s2Geology, imagery: true,
    meta: "Sentinel-2 (ESA) via Esri · latest scene (mosaic; vintage varies by tile) · 10 m · SWIR-2–SWIR-1–blue · rock and soil types" },
  { name: "Sentinel-2 — Short-wave Infrared", code: "s2-swir", label: "Sentinel-2 Short-wave Infrared",
    sub: "10 m · latest scene", layer: s2Swir, imagery: true,
    meta: "Sentinel-2 (ESA) via Esri · latest scene (mosaic; vintage varies by tile) · 10 m · SWIR-2–SWIR-1–red · moisture and burn scars" },
  { name: "Sentinel-2 — Bathymetric", code: "s2-bathymetric", label: "Sentinel-2 Bathymetric",
    sub: "10 m · latest scene", layer: s2Bathymetric, imagery: true,
    meta: "Sentinel-2 (ESA) via Esri · latest scene (mosaic; vintage varies by tile) · 10 m · red–green–coastal blue · shallow water" },
  { name: "Sentinel-2 — Burn Ratio", code: "s2-nbr", label: "Sentinel-2 Burn Ratio",
    sub: "10 m · latest scene", layer: s2Nbr, imagery: true,
    meta: "Sentinel-2 (ESA) via Esri · latest scene (mosaic; vintage varies by tile) · 10 m · NBR (NIR−SWIR-2)/(NIR+SWIR-2) · burned ground highlighted" },
  { name: "Sentinel-2 — Built-up Index", code: "s2-ndbi", label: "Sentinel-2 Built-up Index",
    sub: "10 m · latest scene", layer: s2Ndbi, imagery: true,
    meta: "Sentinel-2 (ESA) via Esri · latest scene (mosaic; vintage varies by tile) · 10 m · NDBI (SWIR-1−NIR)/(SWIR-1+NIR) · built-up ground highlighted" },
  { name: "Sentinel-2 — Water Index", code: "s2-ndwi", label: "Sentinel-2 Water Index",
    sub: "10 m · latest scene", layer: s2Ndwi, imagery: true,
    meta: "Sentinel-2 (ESA) via Esri · latest scene (mosaic; vintage varies by tile) · 10 m · NDWI (green−NIR)/(green+NIR), greyscale · open water bright" },
  { name: "USGS Topo 1:24k", code: "usgs", label: "USGS Topo 1:24k",
    sub: "1:24k quadrangles", layer: usgsTopo },
  { name: "National Geographic (Esri)", code: "natgeo", label: "National Geographic (Esri)",
    layer: esriNatGeo },
  /* White — no basemap (Paul, Nov 17, 2026; moved to the END of
     the list Nov 18, 2026, Paul): last in the list, so one tap
     clears the tiles for a white page. It is NOT the default —
     Topo stays the default (see currentBase below). The label is
     two lines like the other entries: "White" with the smaller
     unbolded sub "no base map", no hyphen. */
  { name: "White — no basemap", code: "white", label: "White — no basemap",
    sub: "no base map", layer: whiteBase, white: true },
  /* Retired Nov 11, 2026 (design review §7): the two canopy
     bases are the Tree height overlay's source now, not
     choices. They stay defined above and are NOT listed here. */
];
/* Topo stays the default even though White is last in the list
   (baseByName is a hoisted function declaration, so this call
   works here). */
var currentBase = baseByName("Topo (OpenTopoMap)");

function setBase(name) {
  var def = null;
  BASES.forEach(function (b) { if (b.name === name) def = b; });
  if (!def || def === currentBase) return;
  map.removeLayer(currentBase.layer);
  map.addLayer(def.layer);
  currentBase = def;
  document.body.classList.toggle("base-imagery",
    /^Aerial/.test(name) || !!def.imagery);
  /* White — no basemap (Paul, Nov 17, 2026): with no tile layer
     the map pane shows the container background — body.base-white
     in style.css makes it white, not Leaflet's grey. */
  document.body.classList.toggle("base-white", !!def.white);
  /* S3 (cartography notes): casing registers — the casing colour
     and register follow the base-map family. LLC never gets a
     casing in any register. Bases not listed default to paper. */
  casingRegister = CASING_BY_BASE[name] || "paper";
  applyCasings();
  /* Winter is a composed base AND a mode: choosing it turns the
     snowmobile emphasis on (heavier snowmobile lines, and they
     survive the print collapse); any other base turns it off.
     (The old standalone Winter checkbox is gone — R7.) */
  winterMode = !!def.winter;
  document.body.classList.toggle("winter", winterMode);
  if (accessLayerRef) accessLayerRef.setStyle(accessStyle);
  markActiveBase(name);
  showImageryDate();
  showS2Date();
  writeShareHash(); /* a base change is a new shareable view */
}
/* Basemap menus (Paul, Nov 27, 2026; Landsat menu removed
   Nov 28, 2026, Paul): one compact row, three pull-downs —
   Basemap, Aerial Photography, Sentinel — plus an info
   button. There is no Landsat data, so there is no Landsat
   menu; the slot returns if the renders are ever built. A
   base is a year aerial when its name starts with
   "Aerial " + a 4-digit year; the aerial menu also holds the
   two non-year aerials ("Aerial (Esri)" and "Aerial +
   Topo"). */
var baseSelect = null, yearSelect = null, satelliteSelect = null;
function isAerialYear(def) {
  return /^Aerial \d{4}/.test(def.name);
}
function isAerialMenu(def) {
  return isAerialYear(def) || def.code === "esri-aerial" ||
    def.code === "aerial-topo";
}
/* Landsat (Paul, Nov 27, 2026; menu removed Nov 28, 2026,
   Paul — there is no Landsat data): no Landsat renders exist
   yet — the layer is designed
   (docs/landsat-date-picker-2026-11-26.md) but not built —
   so isLandsat matches nothing today. The predicate stays
   so the menu can return if the renders land. */
function isLandsat(def) {
  return !!def && /^Landsat/.test(def.name);
}
function isSatellite(def) {
  return isSentinel2(def) || isLandsat(def);
}
function isPlainBase(def) {
  return !isAerialMenu(def) && !isSatellite(def);
}
/* Aerial leaf status (Paul, Nov 26, 2026): every aerial menu
   entry shows whether its imagery is leaf-on or leaf-off, so
   the choice is visible without opening the layer. Status by
   code — "on" leaf-on, "off" leaf-off, "fall" leaves on in
   autumn colour, "mixed" a flight spanning seasons, "unknown"
   where no season is recorded. Evidence: NAIP summer flights
   are leaf-on; the 2013 spring SAIP flight is leaf-off; the
   2012 fall flight is fall colour; 2006 is summer/fall, mixed
   leaf-on/off (SOURCES.md); Wayback imagery is summer leaf-on
   (visually confirmed on z14 tiles for 2018 and 2025,
   SOURCES.md); the 2013 north CIR, 2018 Itasca CIR and 1991
   DOQ carry no season in the service title, meta or SOURCES,
   so they are "unknown" rather than guessed. Any aerial code
   missing from this table shows "season unknown" — a new
   entry must add its row here. */
var AERIAL_LEAF = {
  "aerial-2025": "on", "aerial-2024": "on", "aerial-2023": "on",
  "aerial-2022": "on", "aerial-2021": "on", "aerial-2020": "on",
  "aerial-2019": "on", "aerial-2018": "on", "aerial-2014": "on",
  "aerial-2025-naip": "on", "aerial-2025-summer-cir": "on",
  "aerial-2023-naip": "on", "aerial-2023-summer-cir": "on",
  "aerial-2021-naip": "on", "aerial-2021-summer-cir": "on",
  "aerial-2019-naip": "on", "aerial-2019-summer-cir": "on",
  "aerial-2017-naip": "on", "aerial-2017-summer-cir": "on",
  "aerial-2015-naip": "on", "aerial-2015-summer-cir": "on",
  "aerial-2013-naip": "on", "aerial-2013-summer-cir": "on",
  "aerial-2010-naip": "on", "aerial-2009-naip": "on",
  "aerial-2008-naip": "on", "aerial-2008-summer-cir": "on",
  "aerial-2003": "on",
  "esri-aerial": "on", "aerial-topo": "on",
  "aerial-2013-spring": "off", "aerial-2013-spring-cir": "off",
  "aerial-2012-fall": "fall", "aerial-2012-fall-cir": "fall",
  "aerial-2006": "mixed",
  "aerial-2013-north-cir": "unknown", "aerial-2018-itasca-cir": "unknown",
  "aerial-1991": "unknown"
};
function aerialLeafText(def) {
  var s = AERIAL_LEAF[def.code];
  if (s === "on") return "leaf-on";
  if (s === "off") return "leaf-off";
  if (s === "fall") return "fall";
  if (s === "mixed") return "mixed";
  return "season unknown";
}
function aerialLeafColor(def) {
  /* Infrared (CIR) entries are red; leaf-on entries are green;
     leaf-off entries are the theme's text colour — CanvasText
     is black in a light theme and light in a dark theme, so the
     black leaf-off text (Paul, Nov 26) stays readable when the
     OS/browser is in dark mode, where a literal #000 would
     vanish. The viewer page itself has no dark mode (no
     prefers-color-scheme in style.css); the native select
     dropdown follows the OS theme, which is what CanvasText
     tracks. Fall, mixed and unknown keep the default text.
     The colour is an accent only — the suffix carries the
     status in every browser (option colours are ignored by
     some browsers). */
  if (def.name.indexOf("infrared") !== -1) return "#b91c1c";
  if (AERIAL_LEAF[def.code] === "on") return "#15803d";
  if (AERIAL_LEAF[def.code] === "off") return "CanvasText";
  return "";
}
function markActiveBase(name) {
  /* Each menu shows the current base only when it belongs to
     that menu; the others fall back to their placeholder — one
     basemap on screen at a time, and the menus never claim
     otherwise. */
  var def = baseByName(name);
  if (baseSelect) {
    baseSelect.value = (def && isPlainBase(def)) ? name : "";
  }
  if (yearSelect) {
    yearSelect.value = (def && isAerialMenu(def)) ? name : "";
    /* The closed menu shows the current aerial's status colour
       (green leaf-on, red infrared, default otherwise). */
    yearSelect.style.color = (def && isAerialMenu(def)) ?
      aerialLeafColor(def) : "";
  }
  if (satelliteSelect) {
    satelliteSelect.value = (def && isSentinel2(def)) ? name : "";
  }
}
function isSentinel2(def) {
  return !!def && /^Sentinel-2/.test(def.name);
}
/* Imagery date readout (Paul, Nov 25, 2026): the short date of
   the imagery on screen, shown in the map's bottom-right
   corner (see showImageryDate) and ONLY while an imagery base
   is active. The date comes from the base's `meta` string —
   the documented "source · vintage · resolution · season ·
   coverage · bands" shape — second segment, capitalised; a
   base may override it with an explicit `date`. Sentinel-2
   shows the chosen scene date as "to <date>" (each tile's
   latest scene on or before it), or "Latest scene" by
   default.
   Two entries break the meta shape and carry explicit dates:
   "Aerial (Esri)" (measured, see below) and "Aerial + Topo"
   (vintage sits in its first segment). */
var imageryDateEl = null;
function imageryDateFor(def) {
  if (!def || !def.meta) return null;
  if (isSentinel2(def)) return s2Date ? "to " + s2Date.label : "Latest scene";
  if (def.date) return def.date;
  var parts = def.meta.split(" · ");
  if (parts.length < 2) return null;
  var v = parts[1];
  /* Wayback entries phrase the vintage as "photos taken YYYY"
     (or "photos taken YYYY–YY"); the corner shows just the
     year(s) — "2024", "2017–19" — not the whole phrase. */
  var taken = v.match(/^photos taken (\d{4}(?:–\d{2})?)/);
  if (taken) return taken[1];
  /* Unmeasured Wayback entries say so in the vintage slot;
     the corner shows the release month instead, which is the
     honest dated fact about that snapshot. */
  if (v.indexOf("capture year unmeasured") === 0) {
    var m = parts[0].match(/(\d{4})-(\d{2})-\d{2}/);
    if (m) {
      var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      return months[parseInt(m[2], 10) - 1] + " " + m[1] + " release";
    }
    return null;
  }
  return v.charAt(0).toUpperCase() + v.slice(1);
}
/* Corner date readout (Paul, Nov 25, 2026; extended Nov 28,
   2026 — date/season by the source): one line per active
   time-stamped source in the map's bottom-right corner. The
   imagery base names its source ("Sentinel-2: to 9 Nov 2026",
   "Aerial: Jun–Sep 2025"); the live fire layers add their own
   lines while they are on. Every date is measured — the
   imagery date from the base's metadata or the chosen scene,
   the fire count and as-of from the live fetch — never
   invented. */
function showImageryDate() {
  if (!imageryDateEl) return;
  var lines = [];
  var d = currentBase && imageryDateFor(currentBase);
  if (d) {
    var src = isSentinel2(currentBase) ? "Sentinel-2" :
      (isAerialMenu(currentBase) ? "Aerial" : "Imagery");
    lines.push(src + ": " + d);
  }
  if (typeof LAYERS !== "undefined") {
    var fd = layerById("fireincidents");
    if (fd && fd.box && fd.box.checked) {
      var count = fireCount === null ? "loading…" :
        (fireCount === 0 ? "none in corridor" :
          fireCount + (fireCount === 1 ? " fire" : " fires") +
          " in corridor");
      lines.push("Wildfire incidents: " + count +
        (fireAsOfMs ? " · live " + s2DateLabel(fireAsOfMs) : ""));
    }
    var nn = layerById("nisar-gcov-rgb");
    if (nn && nn.box && nn.box.checked) {
      lines.push(nisarDateSet === "20261120" ?
        "NISAR GCOV RGB: 20261120 (Border Route Trail, single frame 041_D_064)" :
        "NISAR GCOV RGB: 20261122 to 20261127 (frames on different dates)");
    }
    var fv = layerById("firehotspots-viirs");
    if (fv && fv.box && fv.box.checked) {
      lines.push("Fire hotspots (VIIRS, 375 m): latest day");
    }
    var fm = layerById("firehotspots-modis");
    if (fm && fm.box && fm.box.checked) {
      lines.push("Fire hotspots (MODIS, 1 km): latest day");
    }
  }
  if (!lines.length) {
    imageryDateEl.textContent = "";
    imageryDateEl.style.display = "none";
    return;
  }
  imageryDateEl.innerHTML = "";
  lines.forEach(function (t) {
    var div = document.createElement("div");
    div.textContent = t;
    imageryDateEl.appendChild(div);
  });
  imageryDateEl.style.display = "";
}
/* Sentinel-2 scene-date selector (Paul, Nov 25, 2026): the
   selector lives below the satellite render menu and shows
   ONLY while a Sentinel-2 base is active. s2Date is the chosen
   day ({label, startMs, endMs}) or null for the latest scene.
   The tile requests use a 7-day window ending on the chosen
   day (see s2TimeWindow above), so the corner chip says
   "to <date>" — each tile shows its latest scene on or
   before the picked date, not a scene from that date itself. */
/* NISAR date set (added by build_nisar_corridor.py --stage wire): the <date-set> segment of the nisar-gcov-rgb tile URL. */
var nisarDateSet = "20261122-20261127";
/* Layer titles per date set — the toggle row's tooltip is the def's
   title, so the selector keeps it in step with the set on screen. */
var NISAR_GCOV_TITLES = {
  "20261122-20261127": "NASA-ISRO NISAR L-band GCOV backscatter, RGB (HH, HV, HH/HV) — corridor only, 250 m either side of the trail + the Arrowhead reroute + the Star of the North trail. Scenes 20261122 to 20261127 (frames on different dates). Full native resolution. Blend with the basemap (multiply) is a checkbox under the layer in the panel, on by default.",
  "20261120": "NASA-ISRO NISAR L-band GCOV backscatter, RGB (HH, HV, HH/HV) — Border Route Trail only, 250 m either side of the filed line (74 km), single frame 041_D_064 on 20 Nov 2026, 53 tiles. Full native resolution. Blend with the basemap (multiply) is a checkbox under the layer in the panel, on by default.",
};
/* NISAR date-set helpers: rebuildNisarLayer drops the old tile layer
   and builds a fresh one from the current date-set var, but only if
   the toggle is on; nisarDateSelectRow adds the <select> under the
   GCOV layer's toggle that drives it. The selector is always visible
   (like the blend checkbox), not only while the layer is on — the
   choice is remembered and applies when the layer is next switched
   on. Not persisted in the share hash — the hash only tracks layer ids. */
function rebuildNisarLayer(def) {
  if (def.layer) { map.removeLayer(def.layer); def.layer = null; }
  if (def.box && def.box.checked) ensureLayer(def, false);
  showImageryDate();
}
function nisarDateSelectRow(label, afterEl, def, choices, current, titles, setVar) {
  var row = document.createElement("label");
  row.style.paddingLeft = "24px";
  var sel = document.createElement("select");
  sel.setAttribute("aria-label", def.label + " date set");
  choices.forEach(function (c) {
    var opt = document.createElement("option");
    opt.value = c[0];
    opt.textContent = c[1];
    if (c[0] === current) opt.selected = true;
    sel.appendChild(opt);
  });
  row.appendChild(sel);
  row.title = "Switch the date set for this layer. The layer re-renders; the corner chip and the layer title update to match.";
  sel.addEventListener("change", function () {
    setVar(sel.value);
    if (titles && titles[sel.value]) {
      def.title = titles[sel.value];
      if (def._label) def._label.title = def.title;
    }
    rebuildNisarLayer(def);
  });
  label.parentNode.insertBefore(row, afterEl ? afterEl.nextSibling : label.nextSibling);
  return row;
}
var s2DateWrapEl = null, s2DateSelectEl = null;
var s2Date = null, s2DatesLoaded = false, s2DateValue = "";
var S2_QUERY_BBOX = { xmin: -95.62, ymin: 46.93, xmax: -94.28, ymax: 47.19 };
function showS2Date() {
  if (!s2DateWrapEl) return;
  if (currentBase && isSentinel2(currentBase)) {
    s2DateWrapEl.style.display = "";
    if (!s2DatesLoaded) loadS2Dates();
  } else {
    s2DateWrapEl.style.display = "none";
  }
}
function s2DateLabel(ms) {
  var d = new Date(ms);
  var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return d.getUTCDate() + " " + months[d.getUTCMonth()] + " " +
    d.getUTCFullYear();
}
function loadS2Dates() {
  s2DatesLoaded = true;
  if (!s2DateSelectEl) return;
  s2DateSelectEl.innerHTML = "";
  var loading = document.createElement("option");
  loading.value = "";
  loading.textContent = "Loading scene dates…";
  s2DateSelectEl.appendChild(loading);
  /* Scenes over the trail, cloud < 30%, newest first — the
     service is keyless and CORS-enabled, so the list is fetched
     live and never goes stale. Cloud is the worst tile in the
     scene: the corridor spans five Sentinel-2 tiles, so a date
     is only as clear as its cloudiest tile. */
  var q = S2_IMAGE + "/query?where=" +
    encodeURIComponent("cloudcover<0.3") +
    "&geometry=" + encodeURIComponent(JSON.stringify({
      xmin: S2_QUERY_BBOX.xmin, ymin: S2_QUERY_BBOX.ymin,
      xmax: S2_QUERY_BBOX.xmax, ymax: S2_QUERY_BBOX.ymax,
      spatialReference: { wkid: 4326 } })) +
    "&geometryType=esriGeometryEnvelope" +
    "&spatialRel=esriSpatialRelIntersects" +
    "&outFields=acquisitiondate,cloudcover" +
    "&orderByFields=acquisitiondate%20DESC" +
    "&resultRecordCount=60&f=json";
  fetch(q).then(function (r) { return r.json(); }).then(function (d) {
    var byDay = {};
    (d.features || []).forEach(function (f) {
      var a = f.attributes;
      var day = new Date(a.acquisitiondate);
      day.setUTCHours(0, 0, 0, 0);
      var key = day.getTime();
      if (!byDay[key] || a.cloudcover > byDay[key]) {
        byDay[key] = a.cloudcover;
      }
    });
    var days = Object.keys(byDay).map(Number).sort(function (a, b) {
      return b - a;
    }).slice(0, 12);
    s2DateSelectEl.innerHTML = "";
    var latest = document.createElement("option");
    latest.value = "";
    latest.textContent = "Latest scene";
    s2DateSelectEl.appendChild(latest);
    days.forEach(function (startMs) {
      var opt = document.createElement("option");
      opt.value = startMs + "," + (startMs + 86399000);
      opt.textContent = s2DateLabel(startMs) + " · max " +
        Math.round(byDay[startMs] * 100) + "% cloud";
      s2DateSelectEl.appendChild(opt);
    });
    /* Keep the current selection if the list reloaded. */
    s2DateSelectEl.value = s2DateValue || "";
  }).catch(function () {
    s2DateSelectEl.innerHTML = "";
    var opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "Scene dates unavailable — showing latest";
    s2DateSelectEl.appendChild(opt);
  });
}
function setS2Date(value) {
  s2DateValue = value || "";
  if (!value) {
    s2Date = null;
    s2TimeWindow = null;
  } else {
    var parts = value.split(",");
    var startMs = parseInt(parts[0], 10);
    s2Date = { label: s2DateLabel(startMs),
      startMs: startMs, endMs: parseInt(parts[1], 10) };
    /* Seven-day window ending on the picked day (see
       s2TimeWindow above): the picked day alone can leave
       tiles with no scene that day blank. */
    s2TimeWindow = (startMs - 6 * 86400000) + "," + s2Date.endMs;
  }
  /* Re-render the active Sentinel-2 layer for the chosen day;
     the other nine renders share the same window and pick it up
     when they are next chosen. */
  if (currentBase && isSentinel2(currentBase) &&
      currentBase.layer && currentBase.layer.redraw) {
    currentBase.layer.redraw();
  }
  updateS2Subs();
  showImageryDate();
}
/* The satellite menu's Sentinel-2 options say "10 m · latest
   scene"; when a date is chosen they say which date, so the
   option never claims "latest" while a dated scene is on
   screen. */
function s2OptionLabel(def) {
  return def.label + " · 10 m · " +
    (s2Date ? s2Date.label : "latest scene");
}
function updateS2Subs() {
  if (!satelliteSelect) return;
  for (var i = 0; i < satelliteSelect.options.length; i++) {
    var opt = satelliteSelect.options[i];
    var def = opt.value ? baseByName(opt.value) : null;
    if (!def || !isSentinel2(def)) continue;
    opt.textContent = s2OptionLabel(def);
  }
}
/* Shareable view: look a base up by its short hash code. */
function baseByName(name) {
  for (var i = 0; i < BASES.length; i++) {
    if (BASES[i].name === name) return BASES[i];
  }
  return null;
}
function baseByCode(code) {
  for (var i = 0; i < BASES.length; i++) {
    if (BASES[i].code === code) return BASES[i];
  }
  /* Retired codes (Paul, Nov 13, 2026): Terrain + Winter merged
     into LiDAR Shaded, and the generic Aerial is the year menu's
     newest aerial now — old shared links keep working. */
  if (code === "terrain" || code === "winter") {
    return baseByName("LiDAR Shaded");
  }
  if (code === "aerial") return baseByName("Aerial 2025 (Dec)");
  return null;
}
(function buildBackground() {
  var main = document.getElementById("background-choices");
  if (!main) return;
  /* Compact basemap row (Paul, Nov 27, 2026; three menus
     from Nov 28, 2026, Paul): one row, three labelled
     selects side by side — Basemap, Aerial Photography,
     Sentinel — plus a small info button. No other text in
     the row: the source notes live in the info panel. One
     basemap on screen at a time — setBase swaps the layer,
     and markActiveBase keeps each select showing the current
     base only when it belongs to that select. */
  function cell(labelText, selectId, extraClass) {
    var wrap = document.createElement("div");
    wrap.className = "bg-cell" + (extraClass ? " " + extraClass : "");
    var label = document.createElement("label");
    label.className = "bg-year-label";
    label.setAttribute("for", selectId);
    label.textContent = labelText;
    var sel = document.createElement("select");
    sel.id = selectId;
    sel.className = "bg-year-select";
    var ph = document.createElement("option");
    ph.value = "";
    ph.textContent = "—";
    sel.appendChild(ph);
    sel.addEventListener("change", function () {
      if (sel.value) setBase(sel.value);
    });
    wrap.appendChild(label);
    wrap.appendChild(sel);
    return { wrap: wrap, sel: sel };
  }
  /* Info button + panel (Paul, Nov 27, 2026): one small
     button at the row's end; it opens a short panel on where
     each source comes from, what to expect, and how good the
     dates are — text drawn from SOURCES.md and the
     aerial-year / Landsat verification docs, not new
     research. */
  function infoPanel() {
    var panel = document.createElement("div");
    panel.id = "bg-info-panel";
    panel.className = "bg-info-panel";
    panel.hidden = true;
    panel.innerHTML =
      "<h3>Where the imagery comes from</h3>" +
      "<p><strong>Basemap</strong> — map styles, not photos. " +
      "Topo (OpenTopoMap, the default) draws OpenStreetMap " +
      "data with contours and hillshading; Streets is the " +
      "plain OSM rendering; Trails (CyclOSM) emphasises " +
      "paths; LiDAR Shaded is MnGeo 1 m LiDAR hillshade; USGS " +
      "Topo 1:24k is the quadrangle series; National " +
      "Geographic is Esri's; White is no base at all.</p>" +
      "<p><strong>Aerial Photography</strong> — year-by-year " +
      "aerial photos, newest first. MnGeo NAIP flights " +
      "(2003–2025, summer leaf-on unless noted) carry the " +
      "year in MnGeo's own layer title — high confidence. " +
      "Esri Wayback releases are labelled by the year the " +
      "photos were taken, measured from Esri's per-tile " +
      "dates at three corridor points — medium-high " +
      "confidence; the 2018, 2020 and 2024 releases are " +
      "unmeasured, so their labels show the release year, " +
      "not the capture year. Menu colours: green leaf-on, " +
      "black leaf-off, red infrared (CIR). Current Esri " +
      "imagery is Jun–Sep 2025, measured.</p>" +
      "<p><strong>Landsat</strong> — not built yet; this menu " +
      "is ready for the renders when they land. Landsat is " +
      "30 m, coarser than Sentinel-2's 10 m; its one thing " +
      "Sentinel-2 lacks is thermal (surface temperature). " +
      "Date picking needs the lockRaster mechanism — the " +
      "Esri Landsat service ignores date requests. Verified " +
      "Nov 26, 2026.</p>" +
      "<p><strong>Sentinel</strong> — Sentinel-2, ESA via " +
      "Esri, 10 m. Ten renders — infrared, agriculture, " +
      "NDVI, NDMI, geology, water and more. Latest scene by " +
      "default; the scene-date picker lists the 12 newest " +
      "clear days over the trail (cloud under 30%) — cloud " +
      "is the worst tile in the scene. Picking a date shows " +
      "each tile's latest scene on or before that date (a " +
      "7-day window), so no part of the corridor comes back " +
      "blank — the corridor spans five tiles on different " +
      "orbits, and a single day rarely covers all five. " +
      "Verified Nov 25–28, 2026.</p>" +
      "<p>Full detail: <a href=\"data-sources.html\" " +
      "target=\"_blank\" rel=\"noopener\">Data sources</a>.</p>";
    return panel;
  }
  function infoButton() {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bg-info-btn";
    btn.id = "bg-info-btn";
    btn.textContent = "ⓘ";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", "bg-info-panel");
    btn.setAttribute("aria-label", "About the imagery sources");
    btn.title = "About the imagery sources";
    btn.addEventListener("click", function () {
      var panel = document.getElementById("bg-info-panel");
      var open = panel.hidden;
      panel.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    return btn;
  }
  function baseMenu() {
    /* The plain bases — the map-style choices. The
       sub-choices (Streets, Trails, Outdoors under Topo) sit
       right after Topo in the order, which is what marks them
       as belonging to Topo. Options show the label only (Paul,
       Nov 28, 2026): the label + sub form ("Mapbox Outdoors
       Mapbox") repeats the provider and truncates the closed
       menu to a stub — "Topo" reads where "OpenTopoMap"
       showed as "Op…". The provider stays credited in the
       attribution line and the info panel. Labels lengthened
       Nov 29, 2026 (Paul): infrared entries carry
       ", infrared", the two 2024 Wayback Dec entries are
       spelled out, base labels carry the provider — the year
       numbers are unchanged (measured photo years; see the
       aerial-year doc). */
    var c = cell("Basemap", "bg-base-select", "bg-cell-base");
    BASES.forEach(function (def) {
      if (!isPlainBase(def)) return;
      var opt = document.createElement("option");
      opt.value = def.name;
      opt.textContent = def.label;
      c.sel.appendChild(opt);
    });
    baseSelect = c.sel;
    return c.wrap;
  }
  function yearMenu() {
    /* The aerials, newest first (BASES order). The two
       non-year aerials ("Aerial (Esri)", "Aerial + Topo") sit
       at the end of the same menu — they are aerial
       photography, just not year-dated. Leaf status rides on
       each option (green leaf-on, black leaf-off, red
       infrared); the explanation lives in the info panel. */
    var c = cell("Aerial Photography", "bg-year-select", "bg-cell-aerial");
    BASES.forEach(function (def) {
      if (!isAerialMenu(def)) return;
      var opt = document.createElement("option");
      opt.value = def.name;
      opt.textContent = def.label + " · " + aerialLeafText(def) +
        (def.sub ? " · " + def.sub : "");
      var leafColor = aerialLeafColor(def);
      if (leafColor) opt.style.color = leafColor;
      c.sel.appendChild(opt);
    });
    yearSelect = c.sel;
    return c.wrap;
  }
  function sentinelMenu() {
    /* The ten Sentinel-2 renders. */
    var c = cell("Sentinel", "bg-satellite-select");
    BASES.forEach(function (def) {
      if (!isSentinel2(def)) return;
      var opt = document.createElement("option");
      opt.value = def.name;
      opt.textContent = s2OptionLabel(def);
      c.sel.appendChild(opt);
    });
    satelliteSelect = c.sel;
    return c.wrap;
  }
  /* The row: the three selects side by side, info button at
     the end. Below it, the info panel (hidden until the
     button opens it) and the Sentinel-2 scene-date picker
     (only while a Sentinel-2 base is active) — the date
     list is fetched live from the service on first use, so it
     never goes stale. */
  var row = document.createElement("div");
  row.className = "bg-row";
  row.appendChild(baseMenu());
  row.appendChild(yearMenu());
  row.appendChild(sentinelMenu());
  row.appendChild(infoButton());
  main.appendChild(row);
  main.appendChild(infoPanel());
  /* Sentinel-2 scene-date selector (Paul, Nov 25, 2026):
     below the row, shown only while a Sentinel-2 base is
     active (see showS2Date). */
  var s2Wrap = document.createElement("div");
  s2Wrap.id = "bg-s2-date-wrap";
  s2Wrap.className = "bg-s2-date-wrap";
  s2Wrap.style.display = "none";
  var s2Label = document.createElement("label");
  s2Label.className = "bg-year-label";
  s2Label.setAttribute("for", "bg-s2-date-select");
  s2Label.textContent = "Sentinel-2 scene date";
  var s2Sel = document.createElement("select");
  s2Sel.id = "bg-s2-date-select";
  s2Sel.className = "bg-year-select";
  s2Sel.addEventListener("change", function () {
    setS2Date(s2Sel.value);
  });
  s2Wrap.appendChild(s2Label);
  s2Wrap.appendChild(s2Sel);
  main.appendChild(s2Wrap);
  s2DateWrapEl = s2Wrap;
  s2DateSelectEl = s2Sel;
  markActiveBase(currentBase.name);
  /* Basemap is a pull-down (Paul, Nov 13, 2026): the menus
     start hidden behind a disclosure on the Basemap heading;
     the button opens them. Same pattern as the layer
     sub-toggles. */
  var bgHead = document.getElementById("basemap-head");
  if (bgHead) wireSubToggleExpand(bgHead, main, "basemap choices", true);
})();
L.control.scale({ imperial: true, metric: true }).addTo(map);
/* Imagery date readout (Paul, Nov 25, 2026): a small chip in
   the map's bottom-right corner, above nothing and below the
   attribution — it reads "Imagery: <date>" and shows ONLY
   while an imagery base is active (see showImageryDate).
   The chip is created here, after the scale control, so it
   stacks below the attribution in the same corner. */
var imageryDateControl = L.control({ position: "bottomright" });
imageryDateControl.onAdd = function () {
  var el = L.DomUtil.create("div", "imagery-date leaflet-control");
  el.id = "imagery-date";
  el.style.display = "none";
  imageryDateEl = el;
  return el;
};
imageryDateControl.addTo(map);
showImageryDate();

/* ------------------------------------------------ v7 cartography
   Zoom bands (cartography notes §2): Z1 ≤ 10 (chapter), Z2 11–12
   (district), Z3 13–14 (section), Z4 ≥ 15 (ground). Weights, kind
   visibility and label classes step at these bands. */
var currentBand = 1;
function zoomBand() {
  var z = map.getZoom();
  return z <= 10 ? 1 : z <= 12 ? 2 : z <= 14 ? 3 : 4;
}

/* S3 casing registers, exactly the spec table. `bump` is the
   relief register's +0.5 weight lift on cased layers. */
var CASING_REGISTERS = {
  paper:  { color: "#f7f5ee", trail: 0.45, amber: 0.4,  gap: 0.4,  bump: 0 },
  photo:  { color: "#ffffff", trail: 0.85, amber: 0.75, gap: 0.55, bump: 0 },
  relief: { color: "#f7f5ee", trail: 0.6,  amber: 0.5,  gap: 0.5,  bump: 0.5 },
};
var CASING_BY_BASE = {
  "Topo (OpenTopoMap)": "paper",
  "Streets (OSM)": "paper",
  "Trails (CyclOSM)": "paper",
  "Aerial (Esri)": "photo",
  "Aerial + Topo (NAIP 2023/25)": "photo",
  "Aerial 2014 (Dec)": "photo",
  /* Added Nov 13, 2026 (year-by-year aerials): every new aerial
     base is imagery, so all take the photo register. */
  "Aerial 2025 (Dec)": "photo",
  "Aerial 2025 (summer)": "photo",
  "Aerial 2024 (Dec)": "photo",
  "Aerial 2023 (Dec)": "photo",
  "Aerial 2023 (summer)": "photo",
  "Aerial 2022 (Dec)": "photo",
  "Aerial 2021 (Dec)": "photo",
  "Aerial 2021 (summer)": "photo",
  "Aerial 2020 (Dec)": "photo",
  "Aerial 2019 (Dec)": "photo",
  "Aerial 2019 (summer)": "photo",
  "Aerial 2018 (Dec)": "photo",
  "Aerial 2017 (summer)": "photo",
  "Aerial 2015 (summer)": "photo",
  "Aerial 2013 (spring, leaf-off)": "photo",
  "Aerial 2013 (summer)": "photo",
  "Aerial 2012 (fall)": "photo",
  "Aerial 2010 (summer)": "photo",
  "Aerial 2009 (summer)": "photo",
  "Aerial 2008 (summer)": "photo",
  "Aerial 2006 (summer/fall)": "photo",
  "Aerial 2003 (summer)": "photo",
  "Aerial 1991 (black-and-white)": "photo",
  /* Infrared + Sentinel-2 (Nov 25, 2026): every new imagery
     base takes the photo register, like the other aerials. */
  "Aerial 2025 (summer, infrared)": "photo",
  "Aerial 2023 (summer, infrared)": "photo",
  "Aerial 2021 (summer, infrared)": "photo",
  "Aerial 2019 (summer, infrared)": "photo",
  "Aerial 2017 (summer, infrared)": "photo",
  "Aerial 2015 (summer, infrared)": "photo",
  "Aerial 2013 (summer, infrared)": "photo",
  "Aerial 2013 (spring, leaf-off, infrared)": "photo",
  "Aerial 2013 (north, infrared)": "photo",
  "Aerial 2012 (fall, infrared)": "photo",
  "Aerial 2008 (summer, infrared)": "photo",
  "Aerial 2018 (Itasca Co., infrared)": "photo",
  "Sentinel-2 — Color Infrared": "photo",
  "Sentinel-2 — Agriculture": "photo",
  "Sentinel-2 — NDVI": "photo",
  "Sentinel-2 — NDMI": "photo",
  "Sentinel-2 — Geology": "photo",
  "Sentinel-2 — Short-wave Infrared": "photo",
  "Sentinel-2 — Bathymetric": "photo",
  "Sentinel-2 — Burn Ratio": "photo",
  "Sentinel-2 — Built-up Index": "photo",
  "Sentinel-2 — Water Index": "photo",
  /* LiDAR Shaded (Paul, Nov 13, 2026) replaces Terrain + Winter:
     one button, same relief register. */
  "LiDAR Shaded": "relief",
  /* The two canopy bases are retired (design review §7): their
     tile sets are the Tree height overlay's source now, not
     bases, so they have no casing register entry. */
  "USGS Topo 1:24k": "relief",
  "National Geographic (Esri)": "relief",
};
var casingRegister = "paper";

/* Layer internals the zoom/print/casing machinery restyles. */
var trailCasingLayer = null, trailCoreLayer = null;
var stretchCasingLayer = null, stretchLinesLayer = null;
var gapCasingLayer = null, gapCoreLayer = null, gapsGroupRef = null;
var accessLayerRef = null, roadsGroupRef = null, ownershipLayerRef = null;
var ownershipDotsRef = null; /* low-zoom centroid dots, ownership */
var timberLayerRefs = []; /* restyled on zoom: outline weight scales (Paul, Dec 14) */
var printMode = false;
var winterMode = false;

function applyCasings() {
  if (trailCasingLayer) trailCasingLayer.setStyle(trailCasingStyle);
  if (stretchCasingLayer) {
    stretchCasingLayer.setStyle(stretchCasingStyle);
  }
  if (gapCasingLayer) gapCasingLayer.setStyle(gapCasingStyle);
}

/* Zoom-stepped restyles (§2.1–2.3 weights, §2.5 tick fade, §2.8
   parcel gate via ownershipStyle, §2.9/§2.10 band gates via the style
   functions) plus the Places Z3 gate and the annotation pass. */
function applyZoomStyles() {
  currentBand = zoomBand();
  var z = map.getZoom();
  if (trailCoreLayer) trailCoreLayer.setStyle(trailStyle);
  if (trailCasingLayer) trailCasingLayer.setStyle(trailCasingStyle);
  if (stretchLinesLayer) stretchLinesLayer.setStyle(stretchStyle);
  if (accessLayerRef) accessLayerRef.setStyle(accessStyle);
  if (roadsGroupRef) {
    roadsGroupRef.eachLayer(function (l) { l.setStyle(roadStyle); });
  }
  if (ownershipLayerRef) ownershipLayerRef.setStyle(ownershipStyle);
  if (ownershipDotsRef) {
    var dr = z <= 9 ? 6 : (z === 10 ? 4 : 0);
    ownershipDotsRef.eachLayer(function (l) {
      l.setRadius(dr);
      l.setStyle({ opacity: dr ? 1 : 0, fillOpacity: dr ? 0.95 : 0 });
    });
  }
  timberLayerRefs.forEach(function (l) {
    l.setStyle(l._timberStyleFn);
  });
  /* §2.5: section ticks fade to 0.55 in band Z1 and are not
     rendered at z ≤ 8; termini ticks are unchanged. */
  var tickOp = z <= 8 ? 0 : (currentBand === 1 ? 0.55 : 1);
  boundaryTickItems.forEach(function (it) {
    it.core.setStyle({ opacity: tickOp });
    it.casing.setStyle({ opacity: tickOp === 0 ? 0 : 0.85 });
  });
  applyPlacesGate();
  applyContoursGate();
}
map.on("zoomend", applyZoomStyles);

/* S4: Places draw at Z3+ only — the gate swaps the marker group
   in and out of its layer as the zoom crosses 13. */
var placesInnerRef = null, placesOuterRef = null;
function applyPlacesGate() {
  if (!placesInnerRef || !placesOuterRef) return;
  var show = map.getZoom() >= 13;
  if (show && !placesOuterRef.hasLayer(placesInnerRef)) {
    placesOuterRef.addLayer(placesInnerRef);
  }
  if (!show && placesOuterRef.hasLayer(placesInnerRef)) {
    placesOuterRef.removeLayer(placesInnerRef);
  }
}

/* Rotated image overlays — vendored from IvanSanchez /
   Leaflet.ImageOverlay.Rotated (Beerware license, Ivan Sanchez
   Ortega <ivan@sanchezortega.es>), pasted verbatim in logic and
   re-indented to this file's style. Stock L.imageOverlay can only
   draw an axis-aligned rectangle; this subclass places an image by
   three corners (top-left, top-right, bottom-left) and lets the
   browser apply the affine transform, so a sheet image lands on
   its true leaning UTM frame instead of the frame's axis-aligned
   box. Added Nov 11, 2026 for the NCTA map sheets (docs/
   research-sheets-alignment-2026-11-11.md): the old axis-aligned
   placement sheared printed content 80-150 m, 103-256 m at
   corners; the affine placement leaves <= ~9 m residual. */
L.ImageOverlay.Rotated = L.ImageOverlay.extend({
  initialize: function (image, topleft, topright, bottomleft, options) {
    if (typeof (image) === "string") {
      this._url = image;
    } else {
      /* Assume that the first parameter is an instance of
         HTMLImage or HTMLCanvas. */
      this._rawImage = image;
    }
    this._topLeft = L.latLng(topleft);
    this._topRight = L.latLng(topright);
    this._bottomLeft = L.latLng(bottomleft);
    L.setOptions(this, options);
  },

  onAdd: function (map) {
    if (!this._image) {
      this._initImage();
      if (this.options.opacity < 1) {
        this._updateOpacity();
      }
    }
    if (this.options.interactive) {
      L.DomUtil.addClass(this._rawImage, "leaflet-interactive");
      this.addInteractiveTarget(this._rawImage);
    }
    map.on("zoomend resetview", this._reset, this);
    this.getPane().appendChild(this._image);
    this._reset();
  },

  onRemove: function (map) {
    map.off("zoomend resetview", this._reset, this);
    L.ImageOverlay.prototype.onRemove.call(this, map);
  },

  _initImage: function () {
    var img = this._rawImage;
    if (this._url) {
      img = L.DomUtil.create("img");
      /* Hide while the first transform (zero or one frames) is
         being done. */
      img.style.display = "none";
      if (this.options.crossOrigin) {
        img.crossOrigin = "";
      }
      img.src = this._url;
      this._rawImage = img;
    }
    L.DomUtil.addClass(img, "leaflet-image-layer");
    /* this._image is reused by some of the methods of the parent
       class and must keep the name, even if it is
       counter-intuitive. */
    var div = this._image = L.DomUtil.create("div",
      "leaflet-image-layer " +
      (this._zoomAnimated ? "leaflet-zoom-animated" : ""));
    this._updateZIndex(); /* apply z-index style setting to the div
                             (if defined) */
    div.appendChild(img);
    div.onselectstart = L.Util.falseFn;
    div.onmousemove = L.Util.falseFn;
    img.onload = function () {
      this._reset();
      img.style.display = "block";
      this.fire("load");
    }.bind(this);
    img.alt = this.options.alt;
  },

  _reset: function () {
    var div = this._image;
    /* Project control points to container-pixel coordinates. */
    var pxTopLeft = this._map.latLngToLayerPoint(this._topLeft);
    var pxTopRight = this._map.latLngToLayerPoint(this._topRight);
    var pxBottomLeft = this._map.latLngToLayerPoint(this._bottomLeft);
    /* Infer coordinate of bottom right. */
    var pxBottomRight = pxTopRight.subtract(pxTopLeft).add(pxBottomLeft);
    /* pxBounds is mostly for positioning the <div> container. */
    var pxBounds = L.bounds([pxTopLeft, pxTopRight, pxBottomLeft,
      pxBottomRight]);
    var size = pxBounds.getSize();
    var pxTopLeftInDiv = pxTopLeft.subtract(pxBounds.min);
    /* Calculate the skew angles, both in X and Y. */
    var vectorX = pxTopRight.subtract(pxTopLeft);
    var vectorY = pxBottomLeft.subtract(pxTopLeft);
    var skewX = Math.atan2(vectorX.y, vectorX.x);
    var skewY = Math.atan2(vectorY.x, vectorY.y);
    /* LatLngBounds used for animations. */
    this._bounds = L.latLngBounds(
      this._map.layerPointToLatLng(pxBounds.min),
      this._map.layerPointToLatLng(pxBounds.max));
    L.DomUtil.setPosition(div, pxBounds.min);
    div.style.width = size.x + "px";
    div.style.height = size.y + "px";
    var imgW = this._rawImage.width;
    var imgH = this._rawImage.height;
    if (!imgW || !imgH) {
      return; /* Probably because the image hasn't loaded yet. */
    }
    var scaleX = pxTopLeft.distanceTo(pxTopRight) / imgW *
      Math.cos(skewX);
    var scaleY = pxTopLeft.distanceTo(pxBottomLeft) / imgH *
      Math.cos(skewY);
    this._rawImage.style.transformOrigin = "0 0";
    this._rawImage.style.transform =
      "translate(" + pxTopLeftInDiv.x + "px, " +
      pxTopLeftInDiv.y + "px)" +
      "skew(" + skewY + "rad, " + skewX + "rad) " +
      "scale(" + scaleX + ", " + scaleY + ") ";
  },

  reposition: function (topleft, topright, bottomleft) {
    this._topLeft = L.latLng(topleft);
    this._topRight = L.latLng(topright);
    this._bottomLeft = L.latLng(bottomleft);
    this._reset();
  },

  setUrl: function (url) {
    this._url = url;
    if (this._rawImage) {
      this._rawImage.src = url;
    }
    return this;
  },
});

L.imageOverlay.rotated = function (imgSrc, topleft, topright,
  bottomleft, options) {
  return new L.ImageOverlay.Rotated(imgSrc, topleft, topright,
    bottomleft, options);
};

/* NCTA map sheets: the 22 sheet IMAGES draw at zoom 11+ only —
   below that the toggle shows just the sheet outlines (a
   locator), so the chapter view is never buried under a
   near-white blanket. Leaflet loads an image overlay's <img>
   only while the layer is on the map, so gating here also keeps
   the 13 MB of sheet JPEGs off the wire until they can be read.
   The NCTA sheet NUMBER LABELS ride the same zoom >= 11 gate
   (Nov 24, 2026 — Paul: hide the names when zoomed out, so 104
   "MN-042" labels don't blanket the map); the labels live in
   sheetLabels, parallel to sheetImages, and only the NCTA
   sheets' labels are gated — the DNR / Forest Service labels
   stay visible at every zoom, as before. */
var sheetImages = [];
var sheetLabels = [];
function applySheetImageGate() {
  var show = map.getZoom() >= 11;
  sheetImages.forEach(function (img) {
    var onMap = img._map != null;
    if (show && !onMap && img._sheetGroup &&
        map.hasLayer(img._sheetGroup)) {
      img._sheetGroup.addLayer(img);
    }
    if (!show && onMap) img._sheetGroup.removeLayer(img);
  });
  sheetLabels.forEach(function (lab) {
    var onMap = lab._map != null;
    if (show && !onMap && lab._sheetGroup &&
        map.hasLayer(lab._sheetGroup)) {
      lab._sheetGroup.addLayer(lab);
    }
    if (!show && onMap) lab._sheetGroup.removeLayer(lab);
  });
}
map.on("zoomend", applySheetImageGate);

/* Matt's sheets blend (Paul, Dec 25, 2026 — "blend the lidar
   with Matts map"): the sheet images live in their own pane
   (nctaSheetsPane, z 260: above the basemap tiles at 200 and
   the NISAR strip at 250, below every vector overlay at 400),
   so the pane can carry a CSS mix-blend-mode without touching
   the trail lines, parcels or labels above it. Two controls
   under the layer toggle (panelExtra on the nctasheets def,
   shown only while the layer is on): an opacity slider and a
   Multiply checkbox. Multiply is the lidar blend proper — the
   sheets' near-white paper drops out and the printed linework
   darkens over the hillshade; opacity alone fades the whole
   sheet, paper included, over any basemap. Defaults are the
   pre-existing look exactly (opacity 0.92, normal), so nothing
   changes until Paul dials it. State rides the share hash as
   blend=NN or blend=NNm (NN = opacity percent, m = multiply),
   written only when it differs from the default. */
var sheetBlend = { opacity: 0.92, multiply: false };
var sheetBlendRow = null;
var sheetBlendSlider = null;
var sheetBlendVal = null;
var sheetBlendMultiply = null;
function applySheetBlend() {
  var pane = map.getPane("nctaSheetsPane");
  if (pane) {
    pane.style.mixBlendMode = sheetBlend.multiply ?
      "multiply" : "normal";
  }
  sheetImages.forEach(function (img) {
    if (img._nctaSheet) img.setOpacity(sheetBlend.opacity);
  });
}
/* The blend controls show only while Matt's sheets are on —
   no panel clutter when the layer is off. Called from the
   toggle change handler, setLayerOn, setView and applyHash,
   since hash/preset paths set box.checked without firing
   change. */
function syncSheetBlendRow() {
  if (!sheetBlendRow) return;
  var def = (typeof LAYERS !== "undefined") ?
    layerById("nctasheets") : null;
  sheetBlendRow.hidden = !(def && def.box && def.box.checked);
}
function syncSheetBlendControls() {
  if (sheetBlendSlider) {
    sheetBlendSlider.value =
      String(Math.round(sheetBlend.opacity * 100));
  }
  if (sheetBlendVal) {
    sheetBlendVal.textContent =
      Math.round(sheetBlend.opacity * 100) + "%";
  }
  if (sheetBlendMultiply) {
    sheetBlendMultiply.checked = !!sheetBlend.multiply;
  }
}

/* Heavy vector layers draw on CANVAS, not SVG: parcels (1,038
   features), roads (5,902) and access lines (3,670) as thousands of
   DOM paths made layer toggles visibly slow, while a canvas redraws
   in a single pass and popups/hit-testing still work. ALL of them
   share ONE canvas renderer in the default overlay pane: a single
   draw list is what lets bringToFront keep the stacking order
   (parcels at the back, lines on top — see assertDrawOrder). A
   canvas renderer in a CUSTOM pane was tried first and rejected:
   in Leaflet 1.9.4 its paths render but stop receiving clicks
   (verified in the proof harness — popup only via SVG/default
   canvas), so no custom panes here. The small point layers keep
   the default SVG renderer; assertDrawOrder also keeps the SVG
   element above the canvas element in the shared pane. */
var heavyCanvas = L.canvas();
function canvasFor() { return heavyCanvas; }

var COARSE_POINTER = !!(window.matchMedia &&
  window.matchMedia("(pointer: coarse)").matches);

/* ------------------------------------------------------------ style */

function isOnRoad(p) {
  return p.trail_stat === "NCT (on-road)" || p.trail_type === "Public Road";
}

/* §2.1/§2.2 (v7): zoom-stepped weights. ITM: 3.5 in Z1, 4 in
   Z2–Z3, 5 in Z4, opacity 0.9; an on-road stretch of either chain
   goes dotted ("2 7", round caps, weight 3 for ITM). LLC stays
   demoted: #7e6a9e, weight 2.5, opacity 0.7, and NO casing in any
   register (its casing is simply never drawn — see the trail
   layer build, which casings only ITM... both chains share the
   casing layer; the LLC casing is suppressed per-feature here). */
function trailStyle(f) {
  var p = f.properties;
  var onRoad = isOnRoad(p);
  if (p.chapter === "LLC") {
    return {
      color: COLORS.neighbour, weight: 2.5, opacity: 0.7,
      dashArray: onRoad ? "2 7" : null, lineCap: "round",
    };
  }
  return {
    color: COLORS.trail,
    weight: onRoad ? 3
      : (currentBand === 1 ? 3.5 : currentBand === 4 ? 5 : 4),
    opacity: 0.9,
    dashArray: onRoad ? "2 7" : null, lineCap: "round",
  };
}

/* Casing under the official line (DESIGN D1), restyled by the S3
   register of the active base. LLC features get a fully
   transparent casing — the neighbour chain never carries one. */
function trailCasingStyle(f) {
  if (f.properties.chapter === "LLC") {
    return { color: "#ffffff", weight: 0, opacity: 0, dashArray: null };
  }
  var reg = CASING_REGISTERS[casingRegister];
  return {
    color: reg.color,
    weight: (isOnRoad(f.properties) ? 5.5 : 7) + reg.bump,
    opacity: reg.trail,
    dashArray: null,
  };
}

/* Non-road access (§2.9, v7): kind table with the two colour fixes
   (OHV burnt orange #a63603 — the old #d7301f WAS the gap red;
   hunter-walking sage #6e8b67 — the old green sat on the trail
   green) and per-kind zoom-band gates. Weights are the Z3 values;
   Z2 reads 20% lighter. Layer opacity 0.75 except park (0.65).
   State forest roads are no longer here — they draw as Roads
   class F (§2.9 move). Weights raised across the table Nov 10,
   2026 (Paul: "roads and non road access should be heavier
   lines") — colours, dashes, opacities and band gates unchanged. */
var ACCESS_STYLES = {
  state_park_trail_or_road: { color: "#35978f", weight: 1.6, opacity: 0.65, minBand: 3, label: "State park trail / road" },
  ohv_trail:             { color: "#a63603", weight: 1.75, dashArray: "6 3 1.5 3", minBand: 2, label: "OHV / ATV-UTV trail" },
  state_trail:           { color: "#2c7fb8", weight: 2.25, minBand: 1, label: "State trail" },
  snowmobile_trail:      { color: "#8856a7", weight: 1.4, dashArray: "2 5", minBand: 2, label: "Snowmobile trail" },
  hunter_walking_trail:  { color: "#6e8b67", weight: 1.4, dashArray: "8 4", minBand: 3, label: "Hunter walking trail" },
};
var ACCESS_DEFAULT = { color: "#666666", weight: 1.75, minBand: 1,
                       label: "Access line" };

function accessStyle(f) {
  var s = ACCESS_STYLES[f.properties.source_type] || ACCESS_DEFAULT;
  if (printMode) return printAccessStyle(f, s);
  if (currentBand < (s.minBand || 1)) {
    return { color: s.color, weight: 0, opacity: 0, dashArray: null };
  }
  var w = s.weight;
  if (currentBand === 2) w = Math.max(0.75, w * 0.8);
  var dash = s.dashArray || null;
  /* S5 Winter: snowmobile promoted on screen when the season
     toggle is on (weight + filled-season dash). */
  if (winterMode && f.properties.source_type === "snowmobile_trail") {
    w = 2; dash = "4 2";
  }
  return { color: s.color, weight: w,
           opacity: s.opacity != null ? s.opacity : 0.75,
           dashArray: dash };
}

/* S5 print collapse for access: state trail only, as a solid
   hairline; snowmobile survives only in Winter mode. */
function printAccessStyle(f, s) {
  var t = f.properties.source_type;
  if (t === "state_trail") {
    return { color: s.color, weight: 1.75, opacity: 0.9, dashArray: null };
  }
  if (winterMode && t === "snowmobile_trail") {
    return { color: s.color, weight: 2, opacity: 0.9,
             dashArray: "4 2" };
  }
  return { color: s.color, weight: 0, opacity: 0, dashArray: null };
}

/* §2.8 (v7): parcels restyled for the layer's return — re-enabled
   Nov 10, 2026 (evening) as an off-by-default, lazy-loaded layer;
   styles apply only at Z3+. Nov 19, 2026 (Paul): below Z3 the
   parcels were fully invisible, so a checked box showed nothing
   at corridor scale (the Arrowhead demo problem) — low zoom now
   gets a faint version of the same style instead. Nov 17, 2026 (Paul): the adjoining
   outline was 0.5px dashed — sub-pixel on the canvas renderer,
   so the fills showed with no visible edge. Adjoining is now a
   full 1px dashed line, still below the crossed parcels' 1px
   solid orange, so the hierarchy (crossed reads strongest) holds
   and every parcel now has an edge you can see. */
/* Parcels (Paul, Nov 17, 2026 — outlines thickened so they read):
   crossed parcels get a 2px solid orange outline, adjoining parcels
   a 2px dashed khaki outline. The earlier 1px lines were too faint
   on the canvas renderer to read as boundaries. Fills unchanged. */
/* Parcels — ONE color everywhere (Paul, Nov 25, 2026): deep cyan
   outline #0891b2, bright cyan wash #22d3ee. The old crossed-orange
   (#b35806 / #fdbb84) and adjoining-khaki (#a89a5b / #e7e1c3)
   vanished on summer satellite (orange on brown/green) and on
   color-infrared (orange on red vegetation), and the khaki was
   nearly invisible on light paper. Cyan is rare in natural
   imagery, so it reads on light paper, dark LiDAR hillshade,
   summer satellite and CIR red alike (complementary to red); it
   is clear of the gov-owned blues/greens/ambers/pink, timber
   reds, the reroute blue wash and the reservation violet.
   Crossed vs adjoining is now dash-only — solid = the trail
   crosses the parcel, dashed "3 3" = adjoining ring — same
   color, same fill. Same color in the NCT full viewer and the
   Leech Lake viewer (see docs/parcels-color-2026-11-25.md). */


/* Parcel ownership, statewide (Paul, Dec 25, 2026): ONE layer —
   parcels the Minnesota NCT crosses plus the adjoining ring,
   plus the full Arrowhead reroute polygon set retained as a
   planning area; colored by ownership class, dashed heavy
   outline = trail crosses parcel, agreement unknown. Owner
   name/address published per Nov 10, 2026 ruling. Replaces
   the five old parcel layers; Driftless parcels removed. */
var OWNERSHIP_STYLES = {
  "federal-usfs": ["#1d4ed8","#1e3a8a"], "federal-other": ["#3b82f6","#1e40af"],
  "state": ["#15803d","#166534"], "county-tax-forfeited": ["#a8a29e","#57534e"],
  "county": ["#78716c","#44403c"], "tribal": ["#be185d","#9d174d"],
  "municipal": ["#9333ea","#6b21a8"], "utility-rail": ["#f59e0b","#92400e"],
  "private-industrial": ["#b45309","#78350f"],
  "private-conservation": ["#65a30d","#3f6212"],
  "private-other": ["#fde047","#854d0e"], "unknown": ["#a1a1aa","#27272a"],
};
var OWNERSHIP_LABELS = {
  "federal-usfs":"Federal — US Forest Service","federal-other":"Federal — other",
  "state":"State","county-tax-forfeited":"County — tax-forfeited",
  "county":"County","tribal":"Tribal","municipal":"Municipal / township / school",
  "utility-rail":"Utility / railroad","private-industrial":"Private — industrial timber",
  "private-conservation":"Private — conservation","private-other":"Private — other",
  "unknown":"Unknown (unsurveyed / no county record)",
};
function ownershipStyle(f){
  var c=OWNERSHIP_STYLES[f.properties.ownership_class]||OWNERSHIP_STYLES.unknown;
  var crossed=f.properties.status==="crossed"||f.properties.trail_miles>0;
  if (currentBand < 3) {
    /* Faint below Z3, same band gate as the old parcels layer
       (Paul, Nov 19, 2026): a checked box still shows something
       at corridor scale. */
    return crossed?{color:c[1],weight:1.5,dashArray:"6 3",fillColor:c[0],fillOpacity:0.35}
      :{color:c[1],weight:0.5,fillColor:c[0],fillOpacity:0.22};
  }
  return crossed?{color:c[1],weight:2.5,dashArray:"6 3",fillColor:c[0],fillOpacity:0.85}
    :{color:c[1],weight:0.5,fillColor:c[0],fillOpacity:0.55};
}
var COUNTY_PARCEL_VIEWER = {
  "Itasca": "https://experience.arcgis.com/experience/05678d7a05d24cea82485bad6c8ff36a",
  "St. Louis": "https://www.stlouiscountymn.gov/departments-a-z/economic-community-development/enterprise-gis/county-land-explorer",
  "Lake": "https://experience.arcgis.com/experience/10688a627618414fa96159e8f70cba3c",
  "Cass": "https://cassweb.casscountymn.gov/link/WAB/",
  "Aitkin": "https://gisweb.co.aitkin.mn.us/link/wab/",
  "Hubbard": "https://hubbardcounty.maps.arcgis.com/apps/webappviewer/index.html?id=405588666bba4397982b98b3fd382f62",
  "Becker": "https://gis-server.co.becker.mn.us/link/jsfe/index.aspx",
  "Clearwater": "https://map.co.clearwater.mn.us/link/jsfe/"
};
function money(v){ return v ? "$"+Number(v).toLocaleString("en-US") : null; }
function ownershipPopup(f){
  var p=f.properties;
  var status = p.status==="crossed" ? "Trail crosses parcel — agreement unknown"
    : p.status==="adjoining" ? "Adjoining parcel (one ring from a crossed parcel, or fronting the trail across a road right-of-way)"
    : "In Arrowhead reroute polygon";
  var viewer = COUNTY_PARCEL_VIEWER[p.county];
  var pid = esc(p.parcel_id) || "—";
  var title = viewer && p.parcel_id
    ? "<a href=\""+viewer+"\" target=\"_blank\" rel=\"noopener\" title=\"Open "+esc(p.county)+" County parcel viewer — search this PIN\">"+pid+"</a>"
    : pid;
  var contact = (p.status==="crossed" || p.trail_miles>0)
    ? "<p><strong>Who to contact:</strong> "+esc(p.owner||p.taxpayer||"owner not in county record")+
      ((p.owner_address||p.taxpayer_address) ? ", "+esc(p.owner_address||p.taxpayer_address) : "")+"</p>"
    : "";
  var rows = [
    ["Ownership",OWNERSHIP_LABELS[p.ownership_class]||p.ownership_class],
    ["Owner",p.owner],["Owner address",p.owner_address],
    ["Taxpayer of record",p.taxpayer],["Taxpayer address",p.taxpayer_address],
    ["County",p.county],["Acres",p.acres],
    ["Land class",[p.land_class,p.land_class2,p.land_class3].filter(Boolean).join(" / ")||null],
    ["Estimated market value",money(p.emv_total)],
    ["EMV land / building", (p.emv_land||p.emv_bldg) ? money(p.emv_land)+" / "+money(p.emv_bldg) : null],
    ["Total tax",money(p.total_tax)],["Tax year",p.tax_year],
    ["Last sale", p.sale_date ? p.sale_date+(p.sale_value ? " — "+money(p.sale_value) : "") : null],
    ["Legal description",p.legal],["Homestead",p.homestead],["Green Acres",p.green_acres],
    ["City / township",p.city_township],["Plat",p.plat],
    ["Lot / block", [p.lot,p.block].filter(Boolean).join(" / ")||null],
    ["Section-township-range",p.plss],["School district",p.school_district],
    ["Year built",p.year_built],["Dwelling type",p.dwelling_type],
    ["Finished sq ft",p.finished_sq_ft],["Exemption class",p.exemption_class],
    ["Delinquent",p.delinquent],
    ["Trail miles on parcel",p.trail_miles],
    ["Status",status],
    ["Source",p.source_dataset||"MnGeo parcel compilation / Hubbard County — public record"],
  ].filter(function(r){ return r[1]!==null && r[1]!==undefined && r[1]!==""; });
  return popKicker("Parcel ownership")+"<h3>Parcel "+title+"</h3>"+contact+kvTable(rows)
    + popDataLink("parcels-ownership");
}

/* Government-owned lands (Paul, Nov 18, 2026): ownership-class
   coverage in the Minnesota NCT corridor — the "who do I talk to"
   layer, next to Parcels in the panel. One layer, five categories
   (Federal / State / Land trust / County / Tribal); Private has no
   geometry here — see the legend note, it lives in Parcels. Fills
   are washes (0.25) so the trail and parcels underneath still read;
   tax-forfeit county land gets a dashed outline (county forest,
   loggable). Hidden below band 3 like parcels. Colors are a first
   cut (Paul: display adjustable later) — chosen clear of parcels
   cyan, timber reds, the reroute blue wash and the reservation
   violet. */
var GOV_OWNED_STYLES = {
  "Federal":    { fill: "#1d4ed8", border: "#1e3a8a" },
  "State":      { fill: "#15803d", border: "#166534" },
  "Land trust": { fill: "#a16207", border: "#713f12" },
  "County":     { fill: "#78716c", border: "#57534e" },
  "Tribal":     { fill: "#be185d", border: "#9d174d" },
};
function govOwnedStyle(f) {
  if (currentBand < 3) {
    return { color: "#0891b2", weight: 0, opacity: 0, fillOpacity: 0 };
  }
  var s = GOV_OWNED_STYLES[f.properties.category] || GOV_OWNED_STYLES.State;
  return {
    color: s.border,
    weight: 1.5,
    dashArray: f.properties.kind === "Tax-forfeit (county forest land)" ? "5 3" : null,
    fillColor: s.fill,
    fillOpacity: 0.25,
  };
}
function govOwnedPopup(f) {
  var p = f.properties;
  var rows = [
    ["Entity to contact", p.entity],
    ["Category", p.category],
    ["Kind", p.kind],
    ["County", p.county],
    ["Acres (corridor clip)", p.acres],
    ["Source", p.source],
  ];
  if (p.gap_fill) {
    rows.push(["Note", "Hubbard County has no coverage in the MnGeo "
      + "government-owned service — this is the DNR statutory boundary, "
      + "which includes private inholdings; see Parcels."]);
  }
  return popKicker("Government-owned land") + "<h3>" + (esc(p.entity) || "Government-owned land") + "</h3>"
    + kvTable(rows)
    + "<p class='pop-note'>Ownership-class coverage, not a parcel record — "
    + "for the owner of a specific parcel, see the Parcels layer.</p>" + popDataLink("gov-owned");
}

/* Adopted stretches (§2.3, v7): amber #e08214 at opacity 1,
   weight 6 in Z1–Z3 and 5 in Z4 (the line is fully in view at
   ground zoom, so the highlight can afford to be calmer). The
   casing under them is register-driven (S3). */
var STRETCH_STYLE = { color: COLORS.adopted, opacity: 1 };
function stretchStyle() {
  return { color: COLORS.adopted,
           weight: currentBand === 4 ? 5 : 6, opacity: 1 };
}
function stretchCasingStyle() {
  var reg = CASING_REGISTERS[casingRegister];
  return { color: reg.color, weight: 8.5 + reg.bump, opacity: reg.amber };
}
var STRETCH_HOVER_STYLE = { color: COLORS.adoptedHover, weight: 8, opacity: 1 };

/* Roads (§2.10, v7): four classes derived in the site build from
   the centreline route_sys codes + name patterns (cartoclass is
   null in the source; class F is the moved state forest roads).
   No road name labels on the face, ever. The cut feather: a
   corridor-clipped feature (cut:true) draws at 0.6× its class
   opacity — the visible cue for "this line continues". */
var ROAD_CLASS_STYLES = {
  A: { color: "#616161", weight: 2.75, opacity: 0.85, minBand: 1,
       label: "Arterial — trunk highway / county state-aid",
       short: "Roads — trunk / county state-aid" },
  B: { color: "#83837a", weight: 2, opacity: 0.7, minBand: 2,
       label: "Local road", short: "Roads — local" },
  C: { color: "#a9a396", weight: 1.5, opacity: 0.55, minBand: 3,
       label: "Minor road — township / unnamed",
       short: "Roads — minor / township" },
  F: { color: "#8c510a", weight: 1.75, opacity: 0.8, minBand: 2,
       label: "State forest road", short: "State forest road" },
};
var ROADS_STYLE = ROAD_CLASS_STYLES.A;

function roadStyle(f) {
  var p = f.properties;
  var s = ROAD_CLASS_STYLES[p.road_class] || ROAD_CLASS_STYLES.C;
  if (printMode) {
    /* S5 print collapse: classes A + F only, in one grey. */
    if (p.road_class === "A") {
      return { color: "#616161", weight: 2.2, opacity: 0.9,
               dashArray: null };
    }
    if (p.road_class === "F") {
      return { color: "#616161", weight: 2, opacity: 0.9,
               dashArray: null };
    }
    return { color: "#616161", weight: 0, opacity: 0, dashArray: null };
  }
  if (currentBand < (s.minBand || 1)) {
    return { color: s.color, weight: 0, opacity: 0, dashArray: null };
  }
  return { color: s.color, weight: s.weight,
           opacity: s.opacity * (p.cut ? 0.6 : 1), dashArray: null };
}

/* The unadopted gap is the recruiting layer — it must be the most
   visible line on the map: a deep-red casing under a bold dashed
   red core (the closest plain Leaflet gets to a hatched line).
   The core's dashes MARCH westward while the layer is on (S2). */
function gapCasingStyle() {
  var reg = CASING_REGISTERS[casingRegister];
  return { color: COLORS.gapDeep, weight: 11 + reg.bump,
           opacity: reg.gap };
}
var GAP_CORE_STYLE = {
  color: COLORS.gap, weight: 5, opacity: 1, dashArray: "14 8",
  dashOffset: "0",
};

/* ------------------------------------------------------------ popups */

function esc(v) {
  if (v === null || v === undefined || v === "") return null;
  return String(v).replace(/[&<>"]/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
  });
}

function kvTable(rows) {
  var html = "<table>";
  rows.forEach(function (r) {
    var v = esc(r[1]);
    if (v !== null) html += "<tr><td class='k'>" + r[0] + "</td><td>" + v + "</td></tr>";
  });
  return html + "</table>";
}

/* Every retained popup gets the same guard (UX P9): internal scroll
   past 70 vh and breathing room from the panel/controls. */
/* Popup design pass (Nov 19, 2026 — look + actionability only):
   popKicker names the card's layer in the header; popDataLink is
   the "what next" footer — the data-sources page section that
   documents this layer's source and interpretation method.
   Neither changes any popup's words. */
function popKicker(text) {
  return "<p class='pop-kicker'>" + esc(text) + "</p>";
}
function popDataLink(anchor) {
  return "<div class='pop-foot'><a href='data-sources.html#" + anchor +
    "' target='_blank' rel='noopener'>About this layer &mdash; " +
    "data sources</a></div>";
}
function bindPop(layer, html, maxWidth) {
  layer.bindPopup(html, {
    maxWidth: maxWidth || 340,
    maxHeight: Math.round(window.innerHeight * 0.7),
    autoPanPadding: [24, 24],
  });
}

/* Name-tag door (pop-up spec §5): a gazetteer point whose `section`
   names a section gets one door at the foot of its card — "Open
   {Section} record" — which closes the popup and runs the same
   selection path Find uses. Wired by delegation on the popup pane
   so popup/gazetteer-marker/What's-here doors all share it. */
document.addEventListener("click", function (e) {
  var t = e.target;
  if (!t || !t.classList || !t.classList.contains("pop-door")) return;
  var name = t.getAttribute("data-section");
  if (!name) return;
  map.closePopup();
  var f = gazFeatureByName(name, "Section");
  if (f) gazSelectSection(f);
});

/* Asset-pin face flip (Nov 11, 2026): the popup shows one face at a
   time; the buttons swap the large image and the face label, and
   "Show all photos" opens the full grid. Same document-level
   delegation as the pop-door above. */
document.addEventListener("click", function (e) {
  var t = e.target;
  if (!t || !t.classList) return;
  if (t.classList.contains("pop-photo")) {
    /* Lightbox (Paul, Nov 13, 2026): any popup photo opens full
       size. The set is every photo in this popup, de-duplicated
       by URL (the main face and its grid thumb are the same
       photo twice). */
    var scope = t.closest(".pop-flip") ||
      t.closest(".leaflet-popup-content");
    var items = [];
    var idx = 0;
    if (scope) {
      var imgs = scope.querySelectorAll(".pop-photo");
      var seen = {};
      for (var k = 0; k < imgs.length; k++) {
        var full = imgs[k].getAttribute("data-full") ||
          imgs[k].getAttribute("src") || "";
        if (!full || seen[full]) continue;
        seen[full] = true;
        items.push({
          src: full,
          drive: imgs[k].getAttribute("data-drive") || null,
          caption: imgs[k].getAttribute("data-caption") || "",
        });
        if (imgs[k] === t) idx = items.length - 1;
      }
    }
    if (!items.length) {
      items.push({
        src: t.getAttribute("data-full") || t.getAttribute("src") || "",
        drive: t.getAttribute("data-drive") || null,
        caption: t.getAttribute("data-caption") || "",
      });
    }
    openLightbox(items, idx, t);
    return;
  }
  if (t.classList.contains("pop-face")) {
    var wrap = t.closest(".pop-flip");
    if (!wrap) return;
    var img = wrap.querySelector(".pop-face-img");
    var d = t.getAttribute("data-derivative");
    if (img && d) img.setAttribute("src", "assets-photos/" + d);
    if (img) {
      /* The lightbox follows the face: full-size URL, caption and
         Drive link all move with the visible photo. */
      var full = t.getAttribute("data-full");
      if (full) img.setAttribute("data-full", full);
      var cap = t.getAttribute("data-caption");
      if (cap) img.setAttribute("data-caption", cap);
      var drv = t.getAttribute("data-drive");
      if (drv) img.setAttribute("data-drive", drv);
      else img.removeAttribute("data-drive");
    }
    var label = wrap.querySelector(".pop-face-label");
    if (label) {
      var lab = t.getAttribute("data-label") || "";
      var dat = t.getAttribute("data-date") || "";
      var brg = t.getAttribute("data-bearing") || "";
      label.textContent = lab + (dat ? " · " + dat : "") +
        (brg ? " · " + brg : "");
    }
    var btns = wrap.querySelectorAll(".pop-face");
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("active", btns[i] === t);
    }
    return;
  }
  if (t.classList.contains("pop-faces-all")) {
    var w = t.closest(".pop-flip");
    if (!w) return;
    var grid = w.querySelector(".pop-face-grid");
    if (!grid) return;
    /* Visibility comes from the computed style, not the inline
       style: the stylesheet hides the grid (display:none), so the
       inline style is empty on first click and reading it alone
       made the first "Show all photos" click a no-op. */
    var open = window.getComputedStyle(grid).display !== "none";
    grid.style.display = open ? "none" : "flex";
    t.textContent = open ? "Show all photos" : "Hide all photos";
  }
});

/* ---- Photo lightbox (Paul, Nov 13, 2026) ----
   A click on any popup photo opens the largest image we hold in a
   full-screen overlay. No library — one overlay element, built
   once, reused for every photo. Escape or the close button
   dismisses it; arrow keys step through the pin's photos; a click
   on the dark backdrop closes it. Focus goes to the close button
   on open and returns to the photo that opened it on close. */
var lbState = null;
function lightboxEl() {
  var el = document.getElementById("itm-lightbox");
  if (el) return el;
  el = document.createElement("div");
  el.id = "itm-lightbox";
  el.className = "itm-lightbox";
  el.setAttribute("hidden", "");
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", "Photo viewer");
  el.innerHTML =
    "<button type=\"button\" class=\"itm-lb-close\" " +
      "aria-label=\"Close photo viewer\">×</button>" +
    "<button type=\"button\" class=\"itm-lb-prev\" " +
      "aria-label=\"Previous photo\">‹</button>" +
    "<img class=\"itm-lb-img\" alt=\"\">" +
    "<button type=\"button\" class=\"itm-lb-next\" " +
      "aria-label=\"Next photo\">›</button>" +
    "<div class=\"itm-lb-bar\"><span class=\"itm-lb-cap\"></span>" +
    "<a class=\"itm-lb-drive\" target=\"_blank\" rel=\"noopener\" " +
      "hidden>Open the original in Drive</a></div>";
  document.body.appendChild(el);
  el.addEventListener("click", function (e) {
    if (e.target === el) closeLightbox();
  });
  el.querySelector(".itm-lb-close").addEventListener("click", closeLightbox);
  el.querySelector(".itm-lb-prev").addEventListener("click",
    function () { lightboxStep(-1); });
  el.querySelector(".itm-lb-next").addEventListener("click",
    function () { lightboxStep(1); });
  return el;
}
function lightboxShow(i) {
  if (!lbState) return;
  var n = lbState.items.length;
  lbState.index = ((i % n) + n) % n;
  var item = lbState.items[lbState.index];
  var el = lightboxEl();
  var img = el.querySelector(".itm-lb-img");
  img.setAttribute("src", item.src);
  img.setAttribute("alt", item.caption || "Trail photo");
  el.querySelector(".itm-lb-cap").textContent = item.caption +
    (n > 1 ? "  (" + (lbState.index + 1) + " of " + n + ")" : "");
  var drv = el.querySelector(".itm-lb-drive");
  if (item.drive) { drv.href = item.drive; drv.hidden = false; }
  else drv.hidden = true;
  el.querySelector(".itm-lb-prev").style.display = n > 1 ? "" : "none";
  el.querySelector(".itm-lb-next").style.display = n > 1 ? "" : "none";
}
function openLightbox(items, index, returnFocus) {
  if (!items || !items.length) return;
  lbState = { items: items, index: index || 0,
    returnFocus: returnFocus || null };
  var el = lightboxEl();
  el.hidden = false;
  document.body.style.overflow = "hidden";
  lightboxShow(lbState.index);
  el.querySelector(".itm-lb-close").focus();
}
function closeLightbox() {
  var el = document.getElementById("itm-lightbox");
  if (el) el.hidden = true;
  document.body.style.overflow = "";
  if (lbState && lbState.returnFocus && lbState.returnFocus.focus) {
    try { lbState.returnFocus.focus(); } catch (e) { /* popup gone */ }
  }
  lbState = null;
}
function lightboxStep(d) { if (lbState) lightboxShow(lbState.index + d); }
document.addEventListener("keydown", function (e) {
  if (!lbState) return;
  if (e.key === "Escape") { e.preventDefault(); closeLightbox(); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); lightboxStep(-1); }
  else if (e.key === "ArrowRight") { e.preventDefault(); lightboxStep(1); }
});
/* Keyboard-open for popup photos: a focused photo opens with
   Enter or Space, the same as a click. */
document.addEventListener("keydown", function (e) {
  var t = e.target;
  if (t && t.classList && t.classList.contains("pop-photo") &&
      (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    t.click();
  }
});

/* Popup classification save (Paul, Nov 12, 2026): the Save button
   POSTs the form to the itm-save Worker, which commits the
   classification to GitHub. Same document-level delegation as the
   face-flip buttons. On success the pin's properties and icon
   (glyph + condition ring) update in place and the popup re-renders
   with "Saved."; on failure the Worker's error is shown in the
   popup. The pin stays in its old type sublayer until the next page
   load — the icon updates immediately, the type-toggle grouping
   refreshes on reload. */
document.addEventListener("click", function (e) {
  var t = e.target;
  if (!t || !t.classList || !t.classList.contains("pop-cls-save")) return;
  var form = t.closest(".pop-cls");
  if (!form) return;
  var serial = t.getAttribute("data-serial");
  var msg = form.querySelector(".pop-cls-msg");
  function setMsg(text, isErr) {
    if (!msg) return;
    msg.textContent = text || "";
    msg.className = "pop-cls-msg" + (isErr ? " pop-cls-err" : "");
  }
  if (!serial) {
    setMsg("This pin has no serial — it cannot be saved.", true);
    return;
  }
  if (!ITM_SAVE_URL) {
    setMsg("Save service not configured yet — the itm-save Worker " +
      "is not deployed.", true);
    return;
  }
  var typeSel = form.querySelector(".pop-cls-type");
  var condSel = form.querySelector(".pop-cls-cond");
  var photog = form.querySelector(".pop-cls-photog");
  var note = form.querySelector(".pop-cls-note");
  var body = {
    serial: serial,
    type: typeSel ? typeSel.value : undefined,
    condition: condSel ? condSel.value : undefined,
    photographer: photog ? photog.value : undefined,
    note: note ? note.value : undefined,
  };
  t.disabled = true;
  var origLabel = t.textContent;
  t.textContent = "Saving…";
  setMsg("", false);
  var editorKey = itmEditorKey(false);
  if (!editorKey) {
    t.disabled = false;
    t.textContent = origLabel;
    setMsg("Saving needs your chapter editor key.", true);
    return;
  }
  fetch(ITM_SAVE_URL + "/classify", {
    method: "POST",
    headers: { "Content-Type": "application/json",
               "X-ITM-Editor-Key": editorKey },
    body: JSON.stringify(body),
  }).then(function (res) {
    if (res.status === 401) itmEditorKey(true); /* wrong or revoked key:
      forget it so the next Save asks again */
    return res.json().then(function (data) {
      return { status: res.status, data: data };
    });
  }).then(function (r) {
    t.disabled = false;
    t.textContent = origLabel;
    if (r.status === 200 && r.data && r.data.ok) {
      /* Update the pin in place so the change is visible without
         a reload: properties, then the icon (glyph + ring), then
         the popup re-rendered from the updated feature. */
      var entry = null;
      for (var i = 0; i < spiderfyPins.length; i++) {
        if (((spiderfyPins[i].feature || {}).properties || {}).serial === serial) {
          entry = spiderfyPins[i];
          break;
        }
      }
      if (entry) {
        var fp = entry.feature.properties;
        if (body.type !== undefined) fp.type = body.type;
        if (body.condition !== undefined) {
          fp.condition = body.condition === "" ? null : body.condition;
        }
        if (body.photographer !== undefined) {
          fp.photographer = body.photographer;
        }
        if (body.note !== undefined) fp.note = body.note;
        entry.layer.setIcon(
          assetMarker(entry.feature, entry.latlng).options.icon);
        /* The popup is bound to the pin's layer (bindPop), so it is
           reached through the layer — Leaflet's Map has no
           getPopup() in 1.9.4, and the old call threw here, which
           reported a successful save as a failure. */
        var pop = entry.layer.getPopup ? entry.layer.getPopup() : null;
        if (pop) pop.setContent(assetPopup(entry.feature, "Saved."));
      } else {
        setMsg("Saved.", false);
      }
    } else {
      setMsg((r.data && r.data.error) ||
        ("Save failed (" + r.status + ")."), true);
    }
  }).catch(function (err) {
    t.disabled = false;
    t.textContent = origLabel;
    setMsg("Could not reach the save service: " + err.message, true);
  });
});

function gazFeatureByName(name, kind) {
  if (!gazFeatures) return null;
  for (var i = 0; i < gazFeatures.length; i++) {
    var f = gazFeatures[i];
    if (f.properties.name === name &&
        (!kind || f.properties.kind === kind)) return f;
  }
  return null;
}

function trailPopup(f) {
  var p = f.properties;
  var title = esc(p.seg_name) || "North Country Trail";
  var kind = p.trail_stat === "NCT (on-road)" ? "On-road section" : "Off-road trail";
  return popKicker("Trail section") + "<h3>" + title + "</h3>" + kvTable([
    ["Chapter", CHAPTER_NAMES[p.chapter] || p.chapter],
    ["Type", kind + (p.trail_type ? " (" + p.trail_type + ")" : "")],
    ["Source", "North Country Trail Association — official trail line"],
  ]) + popDataLink("nct-all-minnesota");
}


/* Leech Lake Reservation: name the nation and the source, give the
   trail fact that makes the layer worth switching on, and carry
   the honest line — the federal boundary as published, not a
   legal survey. */
function leechLakePopup(f) {
  var p = f.properties;
  var trail = (p.trail_miles_inside != null)
    ? p.trail_miles_inside + " mi of the depicted trail lies " +
      "inside the reservation (" +
      (p.trail_sections_inside || []).join(", ") + ")"
    : null;
  return popKicker("Reservation") + "<h3>Leech Lake Reservation</h3>" + kvTable([
    ["Nation", p.band],
    ["Boundary", p.source],
    ["Vintage", p.vintage],
    ["Area", p.area_acres != null
      ? Number(p.area_acres).toLocaleString("en-US") + " acres" : null],
    ["Trail inside", trail],
  ]) + "<p class='pop-note'>" + esc(p.note) + "</p>" + popDataLink("leech-lake");
}
/* White Earth Reservation: the same shape as leechLakePopup
   above — name the nation and the source, give the trail fact
   that makes the layer worth switching on, and carry the honest
   line (published boundary, not a legal survey). 19.15 mi of
   trail inside, all LLC chapter; pulled from the same BIA
   AIAN-LAR source (LAR0051) by
   scripts/pull_white_earth_reservation.py. */
function whiteEarthPopup(f) {
  var p = f.properties;
  var trail = (p.trail_miles_inside != null)
    ? p.trail_miles_inside + " mi of the depicted trail lies " +
      "inside the reservation (" +
      (p.trail_sections_inside || []).join(", ") + ")"
    : null;
  return popKicker("Reservation") + "<h3>White Earth Reservation</h3>" + kvTable([
    ["Nation", p.band],
    ["Boundary", p.source],
    ["Vintage", p.vintage],
    ["Area", p.area_acres != null
      ? Number(p.area_acres).toLocaleString("en-US") + " acres" : null],
    ["Trail inside", trail],
  ]) + "<p class='pop-note'>" + esc(p.note) + "</p>" + popDataLink("white-earth");
}
/* Logging and burns (Phase 3, Nov 12, 2026): three layers from
   the county / DNR / federal pull in working/logging-burns/ —
   Cass County timber sales, Cass FIM stands, and the USFS EDW
   timber sale on the Chippewa NF. The sources carry no expiry
   or status, so the popups show the year prominently instead
   of implying a sale is current; a sale's year is the
   freshness signal. FIM stand_age 0 means unrecorded, not
   age 0. */
/* Source link lines (Paul, Nov 12, 2026): kvTable escapes HTML,
   so a clickable source cannot live in the table — it is
   appended as its own line. Each URL is the service's own
   page, verified live (HTTP 200, Nov 12, 2026). */
var SRC_CASS_TIMBER = "https://cassweb.casscountymn.gov/arcgis/" +
  "rest/services/Forestry_ForestPlan_Base/MapServer/62";
var SRC_CASS_FIM = "https://cassweb.casscountymn.gov/arcgis/" +
  "rest/services/Forestry_ForestPlan_Base/MapServer/63";
var SRC_EDW = "https://apps.fs.usda.gov/arcx/rest/services/EDW/" +
  "EDW_ActivityProjectAreas_01/MapServer/2";
/* County timber sources (Paul, Nov 13, 2026 — the other counties
   the chapter crosses; pulled Nov 13, verified live). Hubbard's
   service has separate sold / upcoming layers; Becker and
   Clearwater share the PreRX Appraisals service pattern on their
   own county servers. */
var SRC_HUBBARD_TIMBER = "https://services.arcgis.com/auNjCUvKlkSqV04X/" +
  "ArcGIS/rest/services/Hubbard_County_Timber_Sales/FeatureServer";
var SRC_BECKER_TIMBER = "https://gis-server.co.becker.mn.us/arcgis/" +
  "rest/services/Forestry/PreRX_Appraisals/FeatureServer/0";
var SRC_CLEARWATER_TIMBER = "https://map.co.clearwater.mn.us/arcgis/" +
  "rest/services/Forestry/PreRX_Appraisals/FeatureServer/0";
/* Statewide timber sources (Paul, Nov 16, 2026 — the DNR stand
   exam lists behind the statewide layer; the Nov 11 dead end is
   resolved — the old arcgis.dnr.state.mn.us host 404s, but both
   services are live on the enterprise host, verified Nov 16). */
var SRC_DNR_STAND_EXAM_10YR = "https://enterprise.gisdata.mn.gov/aghost/" +
  "rest/services/us_mn_state_dnr/biota_dnr_10yr_stand_exam_list/" +
  "FeatureServer/0";
var SRC_DNR_STAND_EXAM_ANNUAL = "https://enterprise.gisdata.mn.gov/aghost/" +
  "rest/services/us_mn_state_dnr/biota_dnr_annual_stand_exam_pub/" +
  "FeatureServer/0";
var SRC_EASEMENTS = "https://apps.bwsr.state.mn.us/arcgis/" +
  "rest/services/RIM/RIM_Reserve_Easements/MapServer/0";
/* Land layers (Paul, Nov 13, 2026 — "Wire the three ready
   layers"): DNR forest health survey 2025, DNR invasive
   terrestrial observations, and the Chippewa National Forest
   2004 Land Management Plan areas — all clipped to the chapter
   corridor envelope (lon -95.6 to -94.3, lat 46.7 to 47.35).
   Pulled Nov 13, verified on disk. */
var SRC_FOREST_HEALTH = "https://enterprise.gisdata.mn.gov/aghost/" +
  "rest/services/us_mn_state_dnr/env_forest_health_survey_2025/" +
  "FeatureServer/0";
var SRC_INVASIVES = "https://enterprise.gisdata.mn.gov/aghost/" +
  "rest/services/us_mn_state_dnr/env_invasive_terrestrial_obs/" +
  "FeatureServer";
var SRC_CHIPPEWA_PLAN = "https://apps.fs.usda.gov/arcx/rest/services/" +
  "EDW/EDW_LandManagementPlanning_01/MapServer";
/* NWI wetlands (Paul, Nov 18, 2026 — GO): USFWS National Wetlands
   Inventory as republished on ArcGIS Online. The brief's fws.gov
   MapServer URL 404s — the service moved; the DNR's own updated-NWI
   service is token-gated (499). Minnesota content in the national
   file is the DNR June 2019 update. Per-polygon vintage is not
   exposed by the service. */
var SRC_NWI = "https://services.arcgis.com/P3ePLMYs2RVChkJx/ArcGIS/" +
  "rest/services/USA_Wetlands/FeatureServer/0";
/* Wildfire real-time feeds (Paul, Nov 28, 2026): NIFC WFIGS
   current perimeters + incident points (IRWIN, public ArcGIS
   REST, no key) and NASA GIBS thermal-anomaly WMS tiles
   (VIIRS NOAA-20 + MODIS Combined, no key). Verified live
   Nov 28, 2026 — see docs/fire-layers-2026-11-28.md. */
var SRC_WFIGS_PERIM = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/" +
  "arcgis/rest/services/WFIGS_Interagency_Perimeters_Current/FeatureServer/0";
var SRC_WFIGS_INC = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/" +
  "arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0";
var SRC_GIBS = "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi";
function popSourceLine(url, label) {
  return "<p class='pop-source'>Source: <a href='" + url +
    "' target='_blank' rel='noopener'>" + esc(label) + "</a></p>";
}
function logFimPopup(f) {
  var p = f.properties;
  var age = (p.stand_age == null || p.stand_age === 0)
    ? "not recorded" : p.stand_age;
  var trs = [p.township, p.range, p.section].filter(function (v) {
    return v != null;
  }).join(" / ");
  return popKicker("Forest stand") + "<h3>" + esc(p.name || "Forest stand") + "</h3>" + kvTable([
    ["Cover type", p.cover_type],
    ["Acres", p.acres],
    ["Stand age", age],
    ["Timber status", p.timber_status],
    ["Native plant community", p.npc],
    ["Year", p.year],
    ["Township / Range / Section", trs || null],
  ]) + "<p class='pop-note'>Forest inventory stand, not a sale.</p>" +
    popSourceLine(SRC_CASS_FIM,
      "Cass County Forestry Web Map — FIM Stands (Current), layer 63") + popDataLink("forest-stands");
}
/* Statewide timber, past / planned split (Paul, Nov 16, 2026):
   every feature in timber-sales-minnesota.geojson carries a
   `timing` property — "planned" for everything not yet cut
   (both DNR stand-exam programs + upcoming county sales /
   appraisals), "past" for sold / completed sales. The viewer
   splits the one file into two toggles on that property.
   The planned set is the watch list: flag a cut that would
   reach the trail. Renamed Nov 18, 2026 (Paul): "Planned
   harvests" → "Examined for future sale" — 2,378 of the 2,407
   planned features are DNR stand exams (Dec 14, 2026 reroute extension), and an exam is not a
   guaranteed sale. A DNR exam is not a sale — not every
   examined stand becomes one. */
/* Timber timing fills (Paul, Nov 16, 2026 — "I don't need to
   separate the colors of the sellers. I just need past/future.";
   recolored Dec 14, 2026, Paul — "change these to more red so
   they stand out over Matt's maps"): ONE red family for every
   seller; DEPTH of red is the status. Examined for future sale
   is a bright red fill (a near-term year >= 2024 fills stronger,
   the existing recency rule); identified for sale is a deeper
   red at higher opacity with a heavier near-black-red edge;
   inside the Arrowhead reroute corridor is the darkest solid
   red; past is the bright red as a dashed outline with only a
   faint fill, so past still reads as past. The seller is named
   in the popup's first line, not by color.
   History: the fills were lime #65a30d (Nov 16, 2026, chosen
   clear of the trail amber/green) with only the identified
   sales red #e11d48 (Nov 18). Paul asked Dec 14 for the whole
   watch list to read red and stand out over the base maps, so
   the lime is gone; status now reads by red depth + opacity +
   edge weight instead of hue. */
var TIMBER_FILL = "#f59e0b", TIMBER_EDGE = "#92400e"; /* assessed */
var TIMBER_PAST_FILL = "#6b7280", TIMBER_PAST_EDGE = "#374151"; /* auctioned */
/* Identified for sale (Paul, Nov 18, 2026): the 29 planned
   features that are real upcoming sales, not stand exams —
   25 county-sale + 4 USFS EDW, all timing planned
   (Dec 14, 2026 reroute extension). Deeper red
   than the examined bright red, at 0.85 opacity with a heavier
   edge, so they still read first. */
var TIMBER_SALE_FILL = "#dc2626", TIMBER_SALE_EDGE = "#450a0a"; /* to be auctioned */
/* Arrowhead reroute corridor (Paul, Nov 19, 2026): darkest
   solid red, everything in the polygon, past and examined. */
var TIMBER_CORRIDOR_FILL = "#7f1d1d";
/* Seller label for the popup title: counties and the DNR come
   straight off manager; USFS splits by forest — Chippewa vs
   Superior are different sellers on this map. Name only, no
   color. */
function timberSellerLabel(p) {
  if ((p.manager || "") === "USFS") {
    return (p.forest || "").indexOf("Superior") >= 0
      ? "USFS Superior" : "USFS Chippewa";
  }
  return p.manager;
}
/* A planned feature is an upcoming sale — identified for sale,
   not merely examined — when its program is a sale program
   (county-sale or usfs-edw-sale) rather than a DNR stand-exam
   program. Keys off program + timing only; no new data property.
   24 features in the current file (23 county-sale + 1 USFS EDW). */
function timberIsUpcomingSale(p) {
  return p.timing === "planned" &&
    (p.program === "county-sale" || p.program === "usfs-edw-sale");
}
/* One style for both statewide toggles: red throughout, the
   status picks the depth — bright red examined, deeper red
   identified for sale, darkest solid red inside the Arrowhead
   reroute corridor polygon (Paul, Nov 19, 2026 — past AND
   examined-for-future, everything in the polygon), dashed
   faint red outline past. The corridor rule keys off the
   `in_reroute_polygon` property set by
   scripts/add_timber_reroute_flag.py; it beats the timing
   rules, so a past sale in the polygon is darkest red too. */
/* Outline weight scales with zoom (Paul, Dec 14, 2026): Leaflet
   weights are screen pixels, so a fixed 1.75 stays thick zoomed
   out and swallows small polygons. Step down as zoom drops. */
function timberWeight() {
  var z = map.getZoom();
  if (z >= 13) return 1.75;
  if (z >= 11) return 1.25;
  if (z >= 9) return 0.75;
  return 0.5;
}
function timberStyle(f) {
  /* Three statuses, three unmistakable treatments (Paul, Dec 14,
     2026): TO BE AUCTIONED = solid red; ASSESSED for future
     sale = solid amber; AUCTIONED (past) = dashed gray outline,
     faint gray fill. Arrowhead reroute corridor no longer
     overrides fill (that hid status); corridor features get a
     thick black edge instead. */
  var p = f.properties || {};
  var corridor = !!p.in_reroute_polygon;
  var base;
  if (timberIsUpcomingSale(p)) {
    base = { color: TIMBER_SALE_EDGE, weight: timberWeight(),
      fillColor: TIMBER_SALE_FILL, fillOpacity: 0.85 };
  } else if (p.timing === "planned") {
    var y = p.year;
    var op = (typeof y === "number" && y >= 2024) ? 0.60 : 0.45;
    base = { color: TIMBER_EDGE, weight: timberWeight(),
      fillColor: TIMBER_FILL, fillOpacity: op };
  } else {
    base = { color: TIMBER_PAST_EDGE, weight: timberWeight(), dashArray: "5 4",
      fillColor: TIMBER_PAST_FILL, fillOpacity: 0.15 };
  }
  if (corridor) { base.color = "#111827"; } /* same weight: colour, not thickness, marks corridor (Paul, Dec 14) */
  return base;
}
var STATEWIDE_PROGRAM_LABELS = {
  "dnr-stand-exam-10yr": "DNR 10-year stand exam",
  "dnr-stand-exam-annual": "DNR annual stand exam",
  "county-sale": "County timber sale",
  "usfs-edw-sale": "USFS timber sale",
};
var STATEWIDE_REGION_LABELS = {
  west: "West (ND border–Itasca)",
  central: "Central (Chippewa NF)",
  arrowhead: "Arrowhead (Superior NF)",
};
/* Popup content rule (Paul, Nov 19, 2026 — content only; the
   design pass restyles the look later): every timber popup names
   the SOURCE level (federal / state / county, county named), the
   facts (acres, year, permit or identifying code, status where
   present), and a human-readable decoding of every code — never
   a raw code unexplained. gis_id (a county GUID) is never shown.
   Decodings, all verified against the source dictionaries:
   sale_category — FACTS Data Dictionary ("the sale category
   indicates the general type of sale: Historic, TIM Contract,
   Product Plan, Multi Contract"; the dictionary's PURCHASER_NAME
   note calls the second "Contract Sale", so C = Contract sale);
   land status — DNR's own land-status classes (WSU SFRMP Table
   1.4 and the STH report Table 3: Trust = school trust,
   U Trust = university trust, Acquired = acquired, ConCon =
   consolidated conservation, Volstead = Volstead); sfrmp — DNR
   Section Forest Resource Management Plan areas (DNR STH report
   Fig. 4 and the SFRMP pages: MDLP = Minnesota Drift and Lake
   Plains, NSU = Northern Superior Uplands, WSU = Western Superior
   Uplands, NMOP = Northern Minnesota and Ontario Peatlands,
   MNIAM = Minnesota and Northeast Iowa Moraines). An unknown code
   is omitted from the popup, never shown raw. */
var SALE_CATEGORY_LABELS = {
  "C": "Contract sale (C)",
  "H": "Historic sale (H)",
  "P": "Product plan (P)",
  "M": "Multi-contract sale (M)",
};
var DNR_LAND_STATUS_LABELS = {
  "Trust": "School trust land",
  "U Trust": "University trust land",
  "Acquired": "Acquired land",
  "ConCon": "Consolidated conservation land",
  "Volstead": "Volstead land",
};
var SFRMP_NAMES = {
  "MDLP": "Minnesota Drift and Lake Plains",
  "NSU": "Northern Superior Uplands",
  "WSU": "Western Superior Uplands",
  "NMOP": "Northern Minnesota and Ontario Peatlands",
  "MNIAM": "Minnesota and Northeast Iowa Moraines",
  "MN IA Moraines": "Minnesota and Northeast Iowa Moraines",
  "AP": "Aspen Parklands",
  "PP": "Paleozoic Plateau",
  "BRP": "Blufflands–Rochester Plateau",
};
function timberSourceLevel(p) {
  if ((p.manager || "") === "USFS") {
    return "Federal — USFS, " + (p.forest || "National Forest");
  }
  if ((p.manager || "") === "MN DNR") return "State — Minnesota DNR";
  if (p.manager) return "County — " + p.manager;
  return null;
}
function logStatewidePopup(f) {
  var p = f.properties;
  var planned = p.timing === "planned";
  /* First line names both dimensions at a glance: seller —
     timing (Paul, Nov 16, 2026). The seller is named here, not
     by color — the map shows timing only. */
  var seller = timberSellerLabel(p);
  var upcomingSale = timberIsUpcomingSale(p);
  /* Permit / identifying code, shown only when it is not already
     in the Unit name: DNR stand numbers and county sale numbers
     ride in the name already; the USFS permit does not. */
  var permit = p.permit || null;
  if (permit && p.name &&
      String(p.name).indexOf(String(permit)) >= 0) permit = null;
  var rows = [
    ["Unit", p.name || (upcomingSale ? "Identified for sale" :
      planned ? "Examined for future sale" : "Timber sale")],
    ["Source", timberSourceLevel(p)],
    ["Timing", upcomingSale ? "Identified for sale — upcoming" :
      planned ? "Examined for future sale — watch list" :
      "Past — sold / completed"],
    ["Type", STATEWIDE_PROGRAM_LABELS[p.program] || null],
    ["Permit", permit],
    ["Acres", p.acres],
    ["Year", p.year],
    ["County", p.county],
    ["Region", STATEWIDE_REGION_LABELS[p.region] || null],
    ["Corridor", p.in_reroute_polygon ?
      "Inside the Arrowhead reroute corridor (2004)" : null],
    ["Prescription", p.prescrip_desc || p.pres_prelim],
  ];
  if (p.program === "usfs-edw-sale") {
    rows.push(["Forest", p.forest], ["District", p.district],
      ["Revised", p.rev_date],
      ["Category", SALE_CATEGORY_LABELS[p.sale_category] || null]);
  } else if (p.program === "dnr-stand-exam-10yr") {
    rows.push(["Exam year", p.se_year], ["Plan", SFRMP_NAMES[p.sfrmp] || null],
      ["DNR division", p.admin],
      ["Land status", DNR_LAND_STATUS_LABELS[p.status] || null]);
  } else if (p.program === "dnr-stand-exam-annual") {
    rows.push(["Plan year", p.plan_year], ["Area", p.area]);
  } else if (p.program === "county-sale") {
    if (p.status) rows.push(["Status", p.status]);
    if (p.poly_num != null) rows.push(["County polygon no.", p.poly_num]);
    if (p.operator) rows.push(["Operator", p.operator]);
    if (p.closed) rows.push(["Closed", p.closed]);
  }
  var note = upcomingSale
    ? "Identified for an upcoming sale — this stand is slated " +
      "for sale, not merely examined. Flag it if a cut would " +
      "reach the trail."
    : planned
    ? "Examined for future sale, not yet cut — the watch list: " +
      "flag it if a cut would reach the trail. A DNR exam is not " +
      "a sale; not every examined stand becomes one."
    : "Sold / completed — historical context. The year is the " +
      "sale year.";
  var out = popKicker("Timber sale") + "<h3>" + esc(seller + " — " +
    (upcomingSale ? "Identified for sale" :
      planned ? "Examined for future sale" : "Past")) + "</h3>" + kvTable(rows) +
    "<p class='pop-note'>" + note + "</p>";
  if (p.program === "dnr-stand-exam-10yr") {
    out += popSourceLine(SRC_DNR_STAND_EXAM_10YR,
      "MN DNR 10-year Stand Exam List, enterprise GIS service");
  } else if (p.program === "dnr-stand-exam-annual") {
    out += popSourceLine(SRC_DNR_STAND_EXAM_ANNUAL,
      "MN DNR Annual Stand Exam List (public), enterprise GIS service");
  } else if (p.program === "usfs-edw-sale") {
    out += popSourceLine(SRC_EDW,
      "USFS EDW Activity Project Areas — Timber Sale");
  } else if (p.program === "county-sale" && p.manager === "Cass County") {
    out += popSourceLine(SRC_CASS_TIMBER,
      "Cass County Forestry Web Map — Timber Sales (Current), layer 62");
  } else if (p.program === "county-sale" && p.manager === "Hubbard County") {
    out += popSourceLine(SRC_HUBBARD_TIMBER,
      "Hubbard County Timber Sales — Timber sales, layer 0; " +
      "Upcoming Timber Sales, layer 1");
  } else if (p.program === "county-sale" && p.manager === "Becker County") {
    out += popSourceLine(SRC_BECKER_TIMBER,
      "Becker County Forestry — PreRX Appraisals, layer 0");
  } else if (p.program === "county-sale" && p.manager === "Clearwater County") {
    out += popSourceLine(SRC_CLEARWATER_TIMBER,
      "Clearwater County Forestry — PreRX Appraisals, layer 0");
  }
  out += popDataLink("timber-statewide");
  return out;
}
/* Announced January 2027 tracts (Paul, Dec 14, 2026): Hubbard
   County Jan 4 + DNR Bemidji Jan 13 tracts mapped from appraisal
   legal descriptions (BLM cadNSDI aliquot parts). Polygon is the
   legal-description unit; the cutting boundary is smaller. */
function logJan27Popup(f) {
  var p = f.properties;
  var rows = [
    ["Seller", p.seller],
    ["Auction", p.auction_date],
    ["Tract / appraisal", p.tract + " / " + p.appraisal],
    ["Sale acres (cut)", p.sale_acres],
    ["Cords", p.cords],
    ["Appraised value", p.appraised_value != null ?
      "$" + Number(p.appraised_value).toLocaleString("en-US",
        {minimumFractionDigits: 2}) : null],
    ["Legal description", p.legal],
    ["Trail", p.trail_relation + (p.trail_chapter ?
      " (" + p.trail_chapter + " chapter)" : "")],
    ["Note", p.note || null],
  ];
  var out = popKicker("Announced timber sale — January 2027") +
    "<h3>" + esc(p.seller + " — tract " + p.tract) + "</h3>" +
    kvTable(rows) +
    "<p class='pop-note'>Polygon is the PLSS legal-description " +
    "unit named in the appraisal (BLM cadNSDI aliquot parts), " +
    "not the cutting boundary — sale acres are the cut. " +
    "Announced for auction, not yet sold.</p>" +
    "<p class='pop-source'><a href='" + esc(p.source_url) +
    "' target='_blank' rel='noopener'>Source appraisal</a></p>";
  return out;
}
/* NWI wetlands, classified for trail routing (Paul, Nov 18, 2026 —
   GO). Rules W1–W10 / C1–C4 from the Nov 18 classification sweep
   (research_notes/nwi-wetland-trail-classification-20261118-1744/
   report.md). The GeoJSON carries only the short rule id per
   feature; the structure + note text lives here so 91,479 features
   do not each repeat the same strings (the file went from 82.9 MB
   to 50.5 MB by moving this text here). This table mirrors RULE_TEXT
   in scripts/pull_nwi_corridor.py — keep the two in sync.
   Placeholders in notes: {code} Cowardin code, {regime} regime
   letter, {regime_name} regime in words, {mods} modifier letters,
   {wet_type} wetland type. W8 has one entry per rating (perennial
   riverine is NO-GO along the channel; intermittent is MAYBE).
   W9-analog has a second note for regime K (artificially flooded).
   "judgment" is the J-register tag for placements that are the
   chapter's judgment, not a published matrix — shown in the popup. */
var WETLAND_RULES = {
  "W3": { structure: "Avoid — reroute around; a bridge is a bridge " +
      "project, not a trail-routing MAYBE",
    note: "Permanently flooded / open water ({code}).",
    judgment: "J2: categorical H→NO-GO is judgment" },
  "W4": { structure: "Avoid for a through-route; MAYBE only for a " +
      "short, named, maintainable spur on bog bridge",
    note: "Black spruce / tamarack bog or bog shrub ({code}, regime " +
      "{regime}). NPS Arrowhead precedent: 70 mi of this swamp was " +
      "left unbuilt and rerouted.",
    judgment: "J3: spur exception, no numeric size threshold — table " +
      "row applied as written" },
  "W5": { structure: "Short, narrow boardwalk only; NO-GO if the " +
      "crossing exceeds ~300 ft",
    note: "Semipermanently flooded — surface water persists most of " +
      "the growing season.",
    judgment: "J4: >~300 ft of F-regime tread = NO-GO, route-level check" },
  "W6": { structure: "Bog bridge / boardwalk, short crossing only — " +
      "narrow point, perpendicular, spanning the full saturated width",
    note: "Seasonally flooded/saturated ({regime_name}).",
    judgment: null },
  "W6-analog": { structure: "Bog bridge / boardwalk, short crossing only",
    note: "Continuously saturated.",
    judgment: "Report rules do not name regime D; treated as seasonally " +
      "saturated" },
  "W7": { structure: "Turnpike / puncheon — edge crossing, shortest " +
      "distance, perpendicular",
    note: "Temporarily flooded/saturated ({regime_name}); field-check " +
      "peat depth.",
    judgment: "J5: rod-sounding field upgrade — if a rod meets no " +
      "resistance, upgrade to NO-GO" },
  "W8": {
    "nogo": { structure: "No tread along the channel; a single bridge " +
        "point is a separate project decision, not a routing MAYBE",
      note: "Perennial riverine (R2/R3). Stay 25 ft from the stream " +
        "edge except at the crossing.",
      judgment: null },
    "maybe": { structure: "Bridge / boardwalk at a narrow point only",
      note: "Intermittent riverine (R4/R5).",
      judgment: null } },
  "W9": { structure: "Field-check first — do NOT assume degraded = GO; " +
      "LGU/TEP determination required",
    note: "Modifier '{mods}' (ditched/farmed/excavated) — WCA/404 " +
      "status is not removed by the modifier.",
    judgment: "J6: MAYBE placement is judgment" },
  "W9-analog": { structure: "Field-check first",
    note: "Shore / intermittently exposed ({code}).",
    note_k: "Artificially flooded — water level is managed ({code}).",
    judgment: "Shore / intermittently exposed treated as W9 MAYBE; " +
      "regime K (artificially flooded) treated the same way" },
  "UNCLASSIFIED": { structure: "Field-check first",
    note: "Cowardin code {code} ({wet_type}) matched no classification rule.",
    judgment: "No rule in W1-W10 names this code; field-check, do not " +
      "assume GO" },
};
/* Wetland fills (report J12: MAYBE amber, NO-GO red; Leaflet has no
   native hatch, so the MAYBE edge is dashed to read as the softer
   state — the timber pattern for a secondary state). NO-GO is a
   solid red fill. Dissolved features are ordered MAYBE then NO-GO
   in the file, so NO-GO draws on top where they overlap. */
function wetlandStyle(f) {
  var p = f.properties || {};
  if (p.rating === "nogo") {
    return { color: "#7f1d1d", weight: 1.5,
      fillColor: "#dc2626", fillOpacity: 0.45 };
  }
  return { color: "#92400e", weight: 1.5, dashArray: "4 3",
    fillColor: "#f59e0b", fillOpacity: 0.35 };
}
function wetlandPopup(f) {
  var p = f.properties;
  var rule = WETLAND_RULES[p.rule] || WETLAND_RULES.UNCLASSIFIED;
  var entry = rule[p.rating] || rule;
  var note = entry.note || "";
  if (p.rule === "W9-analog" && p.regime === "K" && entry.note_k) {
    note = entry.note_k;
  }
  note = note.replace("{code}", p.code || "")
    .replace("{regime}", p.regime || "")
    .replace("{regime_name}", p.regime_name || "")
    .replace("{mods}", p.modifier || "")
    .replace("{wet_type}", p.wetland_type || "");
  var nogo = p.rating === "nogo";
  var rows = [
    ["Classification", nogo ? "NO-GO — avoid" :
      "MAYBE — short crossing only"],
    ["Rule", p.rule + (entry.judgment ? " — judgment: " + entry.judgment :
      "")],
    ["Cowardin code", p.code],
    ["Water regime", (p.regime || "") +
      (p.regime_name ? " — " + p.regime_name : "")],
    ["Wetland type", p.wetland_type],
    ["System / Class", [p.system, p.class, p.subclass]
      .filter(function (v) { return v; }).join(" / ") || null],
    ["Acres", p.acres],
    ["County", p.county],
    ["Region", p.region],
  ];
  var out = popKicker("Wetland") + "<h3>Wetland — " + (nogo ? "NO-GO" : "MAYBE") + "</h3>" +
    kvTable(rows) +
    "<p class='pop-note'>" + esc(entry.structure) + " " + esc(note) +
    "</p>" +
    "<p class='pop-note'>Screening only — NWI is not a delineation " +
    "(identification ~90%, classification ~75%, 95% of features " +
    "within ±5.9 m; minimum mapping unit 0.5 ac). Field delineation " +
    "and permits before any MAYBE becomes a route. Not checked " +
    "against DNR public waters, calcareous fens, or rare natural " +
    "communities — no public layer for those in the viewer yet.</p>";
  out += popSourceLine(SRC_NWI,
    "USFWS National Wetlands Inventory — USA_Wetlands FeatureServer " +
    "(Minnesota content: DNR June 2019 update)");
  out += popDataLink("wetlands");
  return out;
}
/* Conservation easements (Nov 12, 2026): BWSR RIM Reserve
   easements clipped to the corridor (40 easements, 3,370 ac —
   38 perpetual riparian, 1 limited cropland, 1 PWP). One
   easement is expired and is carried honestly with its expiry
   shown, not hidden. */
function easementsPopup(f) {
  var p = f.properties;
  var rows = [
    ["Type", p.type],
    ["Acres", p.acres],
    ["Program", p.program],
    ["County", p.county],
    ["Recorded", p.recorded],
    ["Perpetual", p.perpetual ? "Yes" : "No"],
    ["Status", p.status],
  ];
  if (p.status === "expired" && p.expires) {
    rows.splice(6, 0, ["Expired", p.expires]);
  }
  return popKicker("Conservation easement") + "<h3>" + esc(p.name || "Conservation easement") + "</h3>" +
    kvTable(rows) +
    popSourceLine(SRC_EASEMENTS,
      "BWSR RIM Reserve Easements, MapServer layer 0") + popDataLink("easements");
}
/* Forest health + blowdown (Paul, Nov 13, 2026): DNR forest
   health survey 2025, 123 polygons in the corridor. The survey
   maps where damage was recorded in 2025, not current
   condition. `category` and `pct_affected` are empty on every
   feature in the source, so they are not shown. */
function forestHealthPopup(f) {
  var p = f.properties;
  var rows = [["Agent", p.agent], ["Year", p.year]];
  if (p.damage) { rows.push(["Damage", p.damage]); }
  if (p.host) { rows.push(["Host", p.host]); }
  if (p.acres != null) { rows.push(["Acres", p.acres]); }
  if (p.notes) { rows.push(["Notes", p.notes]); }
  return popKicker("Forest health") + "<h3>" + esc(p.name || "Forest health survey") + "</h3>" +
    kvTable(rows) +
    "<p class='pop-note'>DNR forest health survey — damage mapped " +
    "in the survey year; the map shows where damage was recorded, " +
    "not current condition.</p>" +
    popSourceLine(SRC_FOREST_HEALTH,
      "DNR Forest Health Survey 2025, FeatureServer layer 0") + popDataLink("forest-health");
}
/* Invasive species sightings (Paul, Nov 13, 2026): DNR invasive
   terrestrial observations — reported sightings, not a
   systematic survey. A species missing from this map is not
   proof it is absent on the ground. */
function invasivesPopup(f) {
  var p = f.properties;
  var rows = [
    ["Species", p.species],
    ["Scientific name", p.scientific],
    ["Observed", p.observed],
    ["County", p.county],
  ];
  if (p.reporter) { rows.push(["Reporter", p.reporter]); }
  if (p.record_source) { rows.push(["Record source", p.record_source]); }
  return popKicker("Invasive species") + "<h3>" + esc(p.name || "Invasive species sighting") + "</h3>" +
    kvTable(rows) +
    "<p class='pop-note'>Reported sightings — observer reports " +
    "(largely iNaturalist), not a systematic survey. A species " +
    "missing from this map is not proof it is absent on the " +
    "ground.</p>" +
    popSourceLine(SRC_INVASIVES,
      "DNR Invasive Terrestrial Observations, FeatureServer") + popDataLink("invasives");
}
/* Chippewa National Forest Land Management Plan areas (Paul,
   Nov 13, 2026): the 2004 plan's management areas. The summary
   is condensed from the plan's Chapter 3 — the plan's desired
   conditions, not a harvest schedule. `service_description` is
   "Not defined" in the source and is never shown. */
function chippewaPlanPopup(f) {
  var p = f.properties;
  var rows = [
    ["Management area", p.ma_name],
    ["Code", p.code],
    ["Plan year", p.plan_year],
    ["Acres", p.gis_acres],
  ];
  if (p.summary) { rows.push(["Summary", p.summary]); }
  return popKicker("Forest plan") + "<h3>" + esc(p.name || "Chippewa Forest Plan area") + "</h3>" +
    kvTable(rows) +
    "<p class='pop-note'>Chippewa National Forest Land Management " +
    "Plan (2004) management areas — the plan's desired " +
    "conditions, not a harvest schedule.</p>" +
    popSourceLine(SRC_CHIPPEWA_PLAN,
      "Chippewa NF — Land Management Planning (EDW), MapServer") + popDataLink("chippewa-plan");
}


/* Trail alerts (NCTA trail_alerts service, pulled by
   scripts/pull_trail_alerts.py): the alert's own title, date and
   description, quoted verbatim — the map never rewrites an alert.
   The stored `date` is the intended calendar date (the service
   stores UTC midnight of the following day; the pull derives the
   America/Chicago date — see the pull script's header). */
var ALERT_MONTHS = ["January", "February", "March", "April", "May",
  "June", "July", "August", "September", "October", "November",
  "December"];

function alertDateText(p) {
  if (p.date) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(p.date);
    if (m) {
      return ALERT_MONTHS[parseInt(m[2], 10) - 1] + " " +
        parseInt(m[3], 10) + ", " + m[1];
    }
    return p.date;
  }
  if (p.date_ms != null) {
    return new Date(p.date_ms).toLocaleDateString("en-US", {
      timeZone: "America/Chicago", year: "numeric",
      month: "long", day: "numeric",
    });
  }
  return null;
}

function alertPopup(f) {
  var p = f.properties;
  var html = popKicker("Trail alert") + "<h3>" + (esc(p.title) || "Trail alert") + "</h3>" +
    kvTable([
      ["Date", alertDateText(p)],
      ["Location", p.location],
    ]);
  if (p.description) {
    html += "<p class='alert-desc'>" + esc(p.description) + "</p>";
  }
  html += "<p class='pop-note'><em>Trail alert from the North " +
    "Country Trail Association.</em></p>";
  html += popDataLink("trail-alerts");
  return html;
}

/* Chapter places (the chapter's own place records —
   data/points/chapter-places.geojson, seeded from the NCTA
   camping points and hand-maintained since; emitted to the site
   by scripts/build_chapter_places.py). One card serves both the
   layer's own features and the gazetteer twins (whose record
   provenance rides in place_source instead of source), so the
   layer, Find and What's here can never disagree. A chapter
   entry SUPERSEDES its NCTA point: the gazetteer build drops the
   NCTA version and the Places layer skips chapter entries, so a
   place shows exactly once — as its chapter version. */
/* Directions (Paul, Nov 10, 2026 — "so we can share the
   trailheads and navigate there by driving"): every point card
   — gazetteer points and chapter places — offers a Google Maps
   driving link. The destination is the point's OWN coordinates
   at 6 dp, plain signed decimals, never the place name: names
   can mis-geocode in rural areas, and the pin must land on the
   real spot. The name rides only in the card the link sits in. */
function directionsHtml(f) {
  var c = f.geometry && f.geometry.coordinates;
  if (!c) return "";
  return "<a class='pop-directions' target='_blank' rel='noopener' " +
    "href='https://www.google.com/maps/dir/?api=1&destination=" +
    c[1].toFixed(6) + "," + c[0].toFixed(6) +
    "'>Driving directions</a>";
}

function chapterPopupHtml(f) {
  var p = f.properties;
  var source = p.source != null && p.source !== "chapter"
    ? p.source : p.place_source;
  var seeded = !!source && source.indexOf("seeded from NCTA") === 0;
  var closed = p.status === "closed";
  var html = popKicker("Chapter place") + "<h3>" + (esc(p.name) || "Chapter place") + "</h3>";
  if (closed) html += "<p class='chapter-closed'>CLOSED</p>";
  var rows = [
    ["Kind", p.kind],
    ["Status", !closed && p.status
      ? p.status.charAt(0).toUpperCase() + p.status.slice(1) : null],
    ["Capacity", p.capacity],
    ["Water", p.water_note],
    ["Chapter tracker mile",
      p.nct_mile != null ? roundMi(p.nct_mile) : null],
    ["From the west end",
      p.from_west_mi != null ? roundMi(p.from_west_mi) + " mi along the trail" : null],
  ];
  if (p.off_chain) {
    rows.push(["Position", "Off the depicted chapter chain — nearest " +
      "depicted point ≈ " + (p.snap_m / 1000).toFixed(1) + " km"]);
  }
  html += kvTable(rows);
  if (p.description) {
    html += "<p class='chapter-desc'>" + esc(p.description) + "</p>";
  }
  var actions = "";
  if (p.section && walkByName[p.section]) {
    actions += "<button type='button' class='pop-door' data-section='" +
      esc(p.section) + "'>Open " + esc(p.section) + " record</button>";
  }
  actions += directionsHtml(f);
  if (actions) html += "<div class='pop-actions'>" + actions + "</div>";
  html += seeded
    ? "<p class='pop-note'><em>Seeded from NCTA data — chapter " +
      "record to be confirmed.</em></p>"
    : "<p class='pop-note'><em>Chapter record — Itasca Moraine " +
      "Chapter.</em></p>";
  html += popDataLink("chapter-places");
  return html;
}

function accessPopup(f) {
  var p = f.properties;
  var s = ACCESS_STYLES[p.source_type];
  var html = popKicker("Access") + "<h3>" + (esc(p.name) || (s ? s.label : "Access line")) + "</h3>" +
    kvTable([
      ["Kind", s ? s.label : p.source_type],
      ["Length", p.miles ? p.miles + " mi" : null],
      ["Source", p.dataset],
    ]);
  if (p.cut) html += "<p class='pop-note'>Continues beyond the corridor</p>";
  if (p.connector) {
    html += "<p class='pop-note'>Kept whole — a connector that " +
      "crosses the trail</p>";
  }
  html += popDataLink("access");
  return html;
}

function roadPopup(f) {
  var p = f.properties;
  var s = ROAD_CLASS_STYLES[p.road_class];
  var html = popKicker("Road") + "<h3>" + (esc(p.name) || (s ? s.label : "Road")) + "</h3>" +
    kvTable([
      ["Class", s ? s.label : p.road_class],
      ["Source", p.dataset],
    ]);
  if (p.cut) html += "<p class='pop-note'>Continues beyond the corridor</p>";
  if (p.connector) {
    html += "<p class='pop-note'>Kept whole — a connector that " +
      "crosses the trail</p>";
  }
  html += popDataLink("roads");
  return html;
}

/* Type codes to display names (registry data/assets/registry.json).
   Shared by the popup title and the hover chip. */
var ASSET_TYPE_NAMES = {
  BN: "Bench", BO: "Bollard", BR: "Bridge", CP: "Carsonite post",
  CS: "Campsite", KI: "Kiosk", LT: "Latrine", PK: "Parking area", PN: "Puncheon",
  PO: "Post", RG: "Register", SG: "Sign", SH: "Shelter",
  UN: "Unclassified", WT: "Water source",
};
function assetTypeName(code) {
  if (!code) return "Asset";
  return ASSET_TYPE_NAMES[String(code).toUpperCase()] ||
    (String(code).charAt(0).toUpperCase() + String(code).slice(1));
}
/* Per-type asset toggles (Paul, Nov 12, 2026): the Asset pins
   toggle grows twelve sub-toggles, one per type, with the pin
   count each carries. Counts verified against
   data/assets.geojson (84 pins total); UN covers both "UN"
   and "unclassified" (17 + 1 = 18). BO (bollard, added
   Nov 13) has no pins yet. Order is the brief's order —
   largest first, UN (the bucket) last. */
var ASSET_TYPE_TOGGLES = [
  ["CP", 30], ["SG", 16], ["PN", 10], ["BN", 3], ["BR", 2],
  ["CS", 1], ["LT", 1], ["KI", 1], ["PO", 1], ["RG", 1], ["BO", 0],
  ["UN", 18],
];
var assetTypeOn = {};
ASSET_TYPE_TOGGLES.forEach(function (t) { assetTypeOn[t[0]] = true; });
var assetsTypeLayers = {};

/* Per-kind NCTA Places toggles (Paul, Nov 13, 2026): the Places
   layer draws four kinds, each with its own sublayer + checkbox,
   just like the asset types. Counts verified against
   data/gazetteer.geojson (78 NCTA points); camping is NOT here —
   all 36 campsites are chapter records, drawn by Chapter places.
   Order is largest first. */
var PLACES_KIND_TOGGLES = [
  ["Parking", 43], ["POI", 29], ["Water", 4], ["Shelter", 2],
];
var PLACES_KIND_NAMES = {
  Parking: "Parking", POI: "Points of interest",
  Water: "Water", Shelter: "Shelter",
};
var placesKindOn = {};
PLACES_KIND_TOGGLES.forEach(function (t) { placesKindOn[t[0]] = true; });
var placesKindLayers = {};
var placesKindBoxes = {};
var campingBox = null; /* the Camping sub-toggle checkbox under NCTA Places */
var alertsBox = null; /* the Trail alerts sub-toggle checkbox under NCTA Places */
/* Keep the Camping sub-toggle in step with the chapterplaces
   layer: view presets and shared links set the layer's own
   checkbox directly, so this re-reads it after those run. */
function syncCampingBox() {
  var def = layerById("chapterplaces");
  if (campingBox && def && def.box) campingBox.checked = def.box.checked;
}
/* Same, for the Trail alerts sub-toggle and the alerts layer. */
function syncAlertsBox() {
  var def = layerById("alerts");
  if (alertsBox && def && def.box) alertsBox.checked = def.box.checked;
}

/* Expandable sub-toggles (Paul, Nov 13, 2026): a layer whose
   panelExtra builds per-item checkboxes gets a disclosure button
   on its label row; the items start hidden and the button opens
   them. The main checkbox still controls the whole layer — the
   button only shows or hides the item list.
   wholeRow (Paul, Nov 16, 2026 — the Basemap heading): the
   label is a plain heading with no checkbox, so the heading
   itself is the click target, not just the arrow — the arrow
   button has no listener of its own; its click bubbles up to
   the heading and toggles once. Same pattern as the panel
   groups. The layer-label call sites leave wholeRow off: their
   rows carry the layer checkbox, so the arrow stays the only
   toggle there. */
function wireSubToggleExpand(label, wrap, openLabel, wholeRow) {
  wrap.classList.add("sub-toggles", "collapsed");
  var btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tog-expand";
  btn.textContent = "▸";
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-label", "Show " + openLabel);
  btn.title = "Show " + openLabel;
  function toggle() {
    var collapsed = wrap.classList.toggle("collapsed");
    btn.textContent = collapsed ? "▸" : "▾";
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    btn.setAttribute("aria-label",
      (collapsed ? "Show " : "Hide ") + openLabel);
    btn.title = (collapsed ? "Show " : "Hide ") + openLabel;
  }
  if (wholeRow) label.addEventListener("click", toggle);
  else btn.addEventListener("click", toggle);
  label.appendChild(btn);
}
function assetTypeCode(f) {
  var t = (f.properties || {}).type;
  if (!t) return "UN";
  t = String(t).toUpperCase();
  if (t === "UNCLASSIFIED") return "UN";
  return t;
}

/* Condition in plain language (R5): the pin's grade is a word
   plus what it means for the crew — "worn" alone tells a
   volunteer nothing. */
var CONDITION_GLOSS = {
  "new": "New — sound and readable",
  worn: "Worn — readable, aging, watch it",
  replace: "Replace — not doing its job",
  good: "Good — sound",
  fair: "Fair — sound, weathered",
  poor: "Poor — failing",
};
function fmtPhotoDate(dt) {
  /* EXIF "2026:11:11 10:54:23" → "Nov 11, 2026". */
  var m = /^(\d{4}):(\d{2}):(\d{2})/.exec(dt || "");
  if (!m) return dt || null;
  var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return months[+m[2] - 1] + " " + (+m[3]) + ", " + m[1];
}

/* The map's save service (Paul, Nov 12, 2026): the itm-save Worker
   commits popup classifications straight to GitHub. One constant so
   the URL is easy to change. Set Nov 13, 2026, after Paul set the
   GITHUB_TOKEN secret on the Worker that morning — the Save button
   is live from this commit. */
var ITM_SAVE_URL = "https://itm-save.pauljmorin.workers.dev";

/* Chapter editor key (roadmap Dec 19, 2026): the save Worker refuses
   writes without one. Asked once, then kept in this browser only.
   itmEditorKey(true) forgets the stored key (after a 401). */
function itmEditorKey(forget) {
  var k = null;
  try {
    if (forget) { localStorage.removeItem("itmEditorKey"); return null; }
    k = localStorage.getItem("itmEditorKey");
  } catch (e) { /* storage blocked: ask every time */ }
  if (!k) {
    k = window.prompt("Chapter editor key (from the map coordinator):");
    k = k ? k.trim() : null;
    if (k) { try { localStorage.setItem("itmEditorKey", k); } catch (e) {} }
  }
  return k;
}

/* Full-size photo URL (Paul, Nov 13, 2026): the lightbox opens the
   largest image we hold. When a photo carries a Drive file ID the
   original opens from Drive (thumbnail ?sz=w4000 — the full
   resolution, not the 1600 px derivative). Nov 19, 2026: every
   drive_id is populated (102 feature-level + 165 photo-level),
   matched by exact filename against the shared Drive
   photos-inbox; the 64 Nov 11 filenames that appear twice in the
   inbox are byte-identical copies (same md5), so either copy is
   the same original. A photo with no drive_id falls back to the
   site derivative. */
function photoFullUrl(ph) {
  if (ph && ph.drive_id) {
    return "https://drive.google.com/thumbnail?id=" +
      encodeURIComponent(ph.drive_id) + "&sz=w4000";
  }
  return ph && ph.derivative ? "assets-photos/" + ph.derivative : "";
}
function photoDriveUrl(ph) {
  return ph && ph.drive_id ?
    "https://drive.google.com/file/d/" +
      encodeURIComponent(ph.drive_id) + "/view" : null;
}
function photoCaption(p, ph, label) {
  var bits = [];
  if (p.serial) bits.push(p.serial);
  if (label) bits.push(label);
  var d = fmtPhotoDate((ph && ph.datetime) || p.datetime);
  if (d) bits.push(d);
  return bits.join(" · ");
}

function assetPopup(f, savedMsg) {
  var p = f.properties || {};
  var typeName = assetTypeName(p.type);
  var unidentified = !p.type || p.type.toUpperCase() === "UN" ||
    p.type.toLowerCase() === "unclassified";
  var cond = p.condition || null;
  /* Condition chip in the header (Paul, Nov 13, 2026): the grade is
     visible at a glance without scrolling to the facts table. The
     ring colour is the pin's own grade colour. */
  var condChip = "";
  if (cond && CONDITION_GLOSS[cond]) {
    var ring = CONDITION_RINGS[cond] || "#555";
    condChip = "<span class=\"pop-cond-chip\" style=\"border-color:" +
      ring + ";color:" + ring + "\">" +
      esc(cond.charAt(0).toUpperCase() + cond.slice(1)) + "</span>";
  }
  /* Sticky header (Paul, Nov 13, 2026): the type, serial and grade
     stay put while the popup scrolls, so a volunteer projected in
     the meeting room always knows which pin is open. */
  var where = "";
  if (p.serial) where = esc(p.serial);
  if (p.section) where += (where ? " · " : "") + esc(p.section);
  if (p.chainage_mi != null) {
    where += (where ? " · " : "") + "mi " + p.chainage_mi;
  }
  var html = "<div class=\"pop-head\"><div class=\"pop-head-text\">";
  if (unidentified) {
    /* R5: a pin we cannot name says so — never a guessed
       type. The note (what the classifier could see) is the
       description; the walk-through is the next step. */
    html += popKicker("Trail asset") + "<h3>Not yet identified</h3>" +
      "<p class='pop-sub'>Needs a walk-through — we don't know " +
      "what this is yet.</p>";
    if (where) html += "<p class='pop-sub'>" + where + "</p>";
  } else {
    html += popKicker("Trail asset") + "<h3>" + esc(typeName) + "</h3>";
    if (where) html += "<p class='pop-sub'>" + where + "</p>";
  }
  html += "</div>" + condChip + "</div>";
  /* The rest of the card scrolls inside .pop-body while the header
     stays put (Paul, Nov 13, 2026). position:sticky on the header
     did NOT work here — measured Nov 13: the sticky header rendered
     at the BOTTOM of the popup in the headless shell, and Leaflet's
     own maxHeight never takes effect because the photos load after
     its layout pass — so the body caps its own height in CSS and
     scrolls, and the header is simply outside it. */
  html += "<div class=\"pop-body\">";
  /* Every photo of the item, not just the primary: the inventory
     collapses duplicate photos onto one pin (Nov 11, 2026), and
     the extra photos live in p.photos. Pins without a photos
     array (unclassified, fresh from the pipeline) fall back to
     the single derivative. */
  var photos = (p.photos && p.photos.length) ? p.photos :
    (p.derivative ? [{ derivative: p.derivative }] : []);
  if (photos.length === 1 && photos[0].derivative) {
    /* Click to enlarge (Paul, Nov 13, 2026): the photo opens the
       lightbox at full size. data-full is the Drive original when
       the photo carries a drive_id, else the site derivative. */
    var drive1 = photoDriveUrl(photos[0]);
    html += "<img class=\"pop-photo\" src=\"assets-photos/" +
      esc(photos[0].derivative) + "\" alt=\"Photo of " +
      esc(typeName) + "\" tabindex=\"0\" role=\"button\" " +
      "aria-label=\"Open photo full size\" data-full=\"" +
      esc(photoFullUrl(photos[0])) + "\" data-caption=\"" +
      esc(photoCaption(p, photos[0], null)) + "\"" +
      (drive1 ? " data-drive=\"" + esc(drive1) + "\"" : "") + ">";
    html += "<div class=\"pop-zoom-hint\">Click the photo to see " +
      "it full size</div>";
    /* Photo date under the photo (Paul, Nov 12): the date the
       photo was taken, from its EXIF datetime. */
    var d1 = fmtPhotoDate(photos[0].datetime || p.datetime);
    var b1 = (photos[0].direction_deg != null) ? photos[0].direction_deg
      : p.direction_deg;
    var c1 = (photos[0].direction_compass != null)
      ? photos[0].direction_compass : p.direction_compass;
    var t1 = d1 || "";
    if (b1 != null) {
      t1 += (t1 ? " · " : "") + Math.round(b1) + "°" +
        (c1 ? " " + c1 : "");
    }
    if (t1) html += "<div class=\"pop-photo-date\">" + esc(t1) + "</div>";
  } else if (photos.length > 1) {
    /* Face flip (Nov 11, 2026): one face at a time — Front/Back for
       two photos, Face 1/2/3… for more — with a "Show all photos"
       that opens the full grid, so no photo is hidden. The faces
       are labelled by the order they were shot; when a photo
       carries per-photo direction_deg (EXIF camera direction, or
       track-inferred from Nov 18, 2026 on), the bearing is
       appended to the label, e.g. "Front · Nov 18, 2026 · 241° WSW".
       direction_ref "track" means the bearing was inferred from
       the GPS track's direction of travel, not read from the phone. */
    var faceLabel = function (i) {
      return photos.length === 2 ? (i === 0 ? "Front" : "Back")
        : "Face " + (i + 1);
    };
    /* Face label carries the photo's date too (Paul, Nov 12):
       "Front · Nov 11, 2026". Each photo's own EXIF datetime. */
    var faceDate = function (i) {
      return fmtPhotoDate((photos[i] && photos[i].datetime) || p.datetime);
    };
    var faceLabelDate = function (i) {
      var d = faceDate(i);
      var label = faceLabel(i) + (d ? " · " + d : "");
      var ph = photos[i];
      if (ph && ph.direction_deg != null) {
        label += " · " + Math.round(ph.direction_deg) + "°" +
          (ph.direction_compass ? " " + ph.direction_compass : "");
      }
      return label;
    };
    html += "<div class=\"pop-flip\">";
    var drive0 = photoDriveUrl(photos[0]);
    html += "<img class=\"pop-face-img pop-photo\" src=\"assets-photos/" +
      esc(photos[0].derivative) + "\" alt=\"Photo of " +
      esc(typeName) + "\" tabindex=\"0\" role=\"button\" " +
      "aria-label=\"Open photo full size\" data-full=\"" +
      esc(photoFullUrl(photos[0])) + "\" data-caption=\"" +
      esc(photoCaption(p, photos[0], faceLabel(0))) + "\"" +
      (drive0 ? " data-drive=\"" + esc(drive0) + "\"" : "") + ">";
    html += "<div class=\"pop-face-label\">" + esc(faceLabelDate(0)) + "</div>";
    html += "<div class=\"pop-zoom-hint\">Click any photo to see " +
      "it full size</div>";
    html += "<div class=\"pop-face-btns\">";
    photos.forEach(function (ph, i) {
      if (!ph.derivative) return;
      var drv = photoDriveUrl(ph);
      html += "<button type=\"button\" class=\"pop-face" +
        (i === 0 ? " active" : "") + "\" data-derivative=\"" +
        esc(ph.derivative) + "\" data-label=\"" + esc(faceLabel(i)) +
        "\" data-date=\"" + esc(faceDate(i) || "") +
        "\" data-bearing=\"" + ((ph.direction_deg != null)
          ? esc(Math.round(ph.direction_deg) + "°" +
            (ph.direction_compass ? " " + ph.direction_compass : ""))
          : "") +
        "\" data-full=\"" + esc(photoFullUrl(ph)) +
        "\" data-caption=\"" + esc(photoCaption(p, ph, faceLabel(i))) +
        "\"" + (drv ? " data-drive=\"" + esc(drv) + "\"" : "") +
        ">" + esc(faceLabel(i)) + "</button>";
    });
    html += "<button type=\"button\" class=\"pop-faces-all\">" +
      "Show all photos</button>";
    html += "</div>";
    html += "<div class=\"pop-face-grid\">";
    photos.forEach(function (ph, i) {
      if (ph.derivative) {
        var drvg = photoDriveUrl(ph);
        html += "<img class=\"pop-photo\" src=\"assets-photos/" +
          esc(ph.derivative) + "\" alt=\"Photo " + (i + 1) +
          " of " + photos.length + "\" tabindex=\"0\" role=\"button\" " +
          "aria-label=\"Open photo " + (i + 1) + " full size\" " +
          "data-full=\"" + esc(photoFullUrl(ph)) +
          "\" data-caption=\"" +
          esc(photoCaption(p, ph, faceLabel(i))) + "\"" +
          (drvg ? " data-drive=\"" + esc(drvg) + "\"" : "") + ">";
      }
    });
    html += "</div></div>";
  }
  /* Facts (Paul, Nov 13, 2026): only what varies per pin. The
     "Source" line was the same on every pin and the photo count
     duplicates the face pills, so both are gone. */
  var rows = [];
  if (unidentified) {
    rows.push(["Section", p.section]);
    if (p.note) rows.push(["What we can see", p.note]);
  } else {
    rows.push(["Condition", p.condition ?
      (CONDITION_GLOSS[p.condition] || p.condition) : null]);
  }
  rows.push(["Photographed", fmtPhotoDate(p.datetime)]);
  rows.push(["Photographer", p.photographer]);
  html += kvTable(rows);
  /* Full record (Paul, Nov 12): the pin opens the classification
     interface at this pin, so the chapter can jump from the map to
     classifying it. Serial is the key; unclassified pins link to
     the interface's Needs classification view. */
  var classifyHref = "classify.html" +
    (p.serial ? "#pin=" + encodeURIComponent(p.serial) : "");
  html += "<p class='pop-classify'><a class='pop-record-link' href='" +
    classifyHref + "' target='_blank' rel='noopener'>Open the full " +
    "record</a></p>";
  /* Classify in the popup (Paul, Nov 12): type, condition,
     photographer and note, saved straight to GitHub through the
     itm-save Worker. The separate classify.html page stays as the
     bulk-work surface. Only pins with a serial can be saved. */
  if (p.serial) {
    var curType = p.type ? String(p.type).toUpperCase() : "UN";
    var typeOpts = "";
    Object.keys(ASSET_TYPE_NAMES).forEach(function (code) {
      typeOpts += "<option value=\"" + code + "\"" +
        (code === curType ? " selected" : "") + ">" +
        ASSET_TYPE_NAMES[code] + "</option>";
    });
    var condOpts = "<option value=\"\"" + (!p.condition ? " selected" : "") +
      ">Not graded</option>";
    ["good", "fair", "poor", "new", "worn", "replace"].forEach(function (c) {
      condOpts += "<option value=\"" + c + "\"" +
        (p.condition === c ? " selected" : "") + ">" +
        c.charAt(0).toUpperCase() + c.slice(1) + "</option>";
    });
    html += "<div class='pop-cls'>" +
      "<h4>Classify this pin</h4>" +
      "<label>Type <select class='pop-cls-type'>" + typeOpts +
      "</select></label>" +
      "<label>Condition <select class='pop-cls-cond'>" + condOpts +
      "</select></label>" +
      "<label>Photographer <input class='pop-cls-photog' type='text' " +
      "value='" + (esc(p.photographer || "PJM") || "PJM") + "'></label>" +
      "<label>Note <input class='pop-cls-note' type='text' " +
      "value='" + (esc(p.note) || "") + "'></label>" +
      "<button type='button' class='pop-cls-save' data-serial='" +
      esc(p.serial) + "'>Save classification</button>" +
      "<div class='pop-cls-msg'>" + (esc(savedMsg) || "") + "</div>" +
      "</div>";
  }
  return html + "</div>";
}

/* §2.11: an asset pin whose photo was condition-graded wears a
   ring in the grade colour (good green / fair amber / poor red;
   Carsonite posts use Paul's Nov 11 functional scheme instead —
   new green / worn amber / replace red) around the pin disc.
   Ungraded pins keep the plain disc. */
var CONDITION_RINGS = { good: "#1a9850", fair: "#e08214",
                        poor: "#b2182b",
                        "new": "#1a9850", worn: "#e08214",
                        replace: "#b2182b" };

/* Pictographic asset pins (Paul, Nov 12, 2026): one glyph per
   type, white on the orange pin disc, so a volunteer reads what
   a pin IS at a glance. Every type in ASSET_TYPE_NAMES has a
   glyph, even the ones with no pins today (PK, SH, WT). Glyphs
   are 16x16 inline SVG, simple and bold for legibility at pin
   size. The cutouts (tent door, outhouse door, sign/register
   lines) use the disc colour #e6550d — keep in step with
   COLORS.assetPin. */
var ASSET_GLYPHS = {
  CP: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<rect x=\"5\" y=\"1.5\" width=\"6\" height=\"4\" rx=\"0.8\" fill=\"#fff\"/>" +
    "<rect x=\"7\" y=\"5\" width=\"2\" height=\"9\" fill=\"#fff\"/></svg>",
  SG: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<rect x=\"2\" y=\"2\" width=\"12\" height=\"6\" rx=\"1\" fill=\"#fff\"/>" +
    "<rect x=\"4\" y=\"4\" width=\"8\" height=\"1.2\" fill=\"#e6550d\"/>" +
    "<rect x=\"7\" y=\"8\" width=\"2\" height=\"6\" fill=\"#fff\"/></svg>",
  PN: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<rect x=\"2\" y=\"2.5\" width=\"12\" height=\"2.6\" rx=\"0.6\" fill=\"#fff\"/>" +
    "<rect x=\"2\" y=\"6.7\" width=\"12\" height=\"2.6\" rx=\"0.6\" fill=\"#fff\"/>" +
    "<rect x=\"2\" y=\"10.9\" width=\"12\" height=\"2.6\" rx=\"0.6\" fill=\"#fff\"/></svg>",
  BN: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<rect x=\"2\" y=\"2\" width=\"12\" height=\"2.2\" rx=\"0.6\" fill=\"#fff\"/>" +
    "<rect x=\"2\" y=\"6.5\" width=\"12\" height=\"2.2\" rx=\"0.6\" fill=\"#fff\"/>" +
    "<rect x=\"3.5\" y=\"8.7\" width=\"1.8\" height=\"5\" fill=\"#fff\"/>" +
    "<rect x=\"10.7\" y=\"8.7\" width=\"1.8\" height=\"5\" fill=\"#fff\"/></svg>",
  BR: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<path d=\"M2 13 Q8 3 14 13\" fill=\"none\" stroke=\"#fff\" " +
    "stroke-width=\"2\" stroke-linecap=\"round\"/>" +
    "<rect x=\"1\" y=\"13\" width=\"14\" height=\"1.6\" fill=\"#fff\"/></svg>",
  BO: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<rect x=\"5\" y=\"3\" width=\"6\" height=\"11\" rx=\"1.5\" fill=\"#fff\"/></svg>",
  CS: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<path d=\"M8 2 L14.5 13 L1.5 13 Z\" fill=\"#fff\"/>" +
    "<path d=\"M8 7.5 L10.5 13 L5.5 13 Z\" fill=\"#e6550d\"/></svg>",
  KI: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<path d=\"M1.5 6.5 L8 1.5 L14.5 6.5 Z\" fill=\"#fff\"/>" +
    "<rect x=\"4\" y=\"7\" width=\"8\" height=\"4.5\" rx=\"0.5\" fill=\"#fff\"/>" +
    "<rect x=\"4.8\" y=\"11.5\" width=\"1.6\" height=\"2.5\" fill=\"#fff\"/>" +
    "<rect x=\"9.6\" y=\"11.5\" width=\"1.6\" height=\"2.5\" fill=\"#fff\"/></svg>",
  LT: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<path d=\"M2.5 6.5 L8 1.5 L13.5 6.5 Z\" fill=\"#fff\"/>" +
    "<rect x=\"4\" y=\"6.5\" width=\"8\" height=\"7\" fill=\"#fff\"/>" +
    "<rect x=\"7\" y=\"9\" width=\"2\" height=\"4.5\" fill=\"#e6550d\"/></svg>",
  PO: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<rect x=\"6\" y=\"1.5\" width=\"4\" height=\"1.8\" rx=\"0.6\" fill=\"#fff\"/>" +
    "<rect x=\"7\" y=\"3\" width=\"2\" height=\"11\" fill=\"#fff\"/></svg>",
  RG: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<rect x=\"3.5\" y=\"1.5\" width=\"9\" height=\"6\" rx=\"1\" fill=\"#fff\"/>" +
    "<rect x=\"5.5\" y=\"3.5\" width=\"5\" height=\"1.2\" fill=\"#e6550d\"/>" +
    "<rect x=\"7\" y=\"7.5\" width=\"2\" height=\"6.5\" fill=\"#fff\"/></svg>",
  UN: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<text x=\"8\" y=\"12.5\" text-anchor=\"middle\" font-size=\"12\" " +
    "font-weight=\"800\" fill=\"#fff\" font-family=\"sans-serif\">?</text></svg>",
  PK: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<text x=\"8\" y=\"12.5\" text-anchor=\"middle\" font-size=\"12\" " +
    "font-weight=\"800\" fill=\"#fff\" font-family=\"sans-serif\">P</text></svg>",
  SH: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<path d=\"M1.5 8 L8 2 L14.5 8 Z\" fill=\"#fff\"/>" +
    "<rect x=\"3\" y=\"8.5\" width=\"1.8\" height=\"5.5\" fill=\"#fff\"/>" +
    "<rect x=\"11.2\" y=\"8.5\" width=\"1.8\" height=\"5.5\" fill=\"#fff\"/></svg>",
  WT: "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\">" +
    "<path d=\"M8 1.5 C8 1.5 3.5 7 3.5 9.8 A4.5 4.5 0 0 0 12.5 9.8 " +
    "C12.5 7 8 1.5 8 1.5 Z\" fill=\"#fff\"/></svg>",
};
function assetMarker(f, latlng) {
  var glyph = ASSET_GLYPHS[assetTypeCode(f)] || ASSET_GLYPHS.UN;
  var ring = CONDITION_RINGS[(f.properties || {}).condition];
  var inner = "<span class='asset-pin'>" + glyph + "</span>";
  var html = ring ?
    "<span class='asset-pin-ringed' style='background:" + ring +
    "'>" + inner + "</span>" : inner;
  return L.marker(latlng, {
    keyboard: false,
    icon: L.divIcon({
      className: "asset-pin-wrap", iconSize: [26, 26],
      iconAnchor: [13, 13], html: html,
    }),
  });
}

/* Spiderfy (Paul, Nov 12, 2026): asset pins 1–3 m apart stack
   their glyphs, so the one underneath is unclickable. Clicking
   a stack fans its pins out on a circle (~36 px) with a thin
   leg from the anchor to each fanned pin; a second click on a
   fanned pin opens its popup. Plain Leaflet, no plugin — the
   pins are L.marker (divIcon) or L.circleMarker, so setLatLng
   moves the whole icon. State lives here and is fully cleared
   on unspiderfy. The stack test is screen-pixel based (~20 px
   at the current zoom), so it works at any zoom; at the zooms
   where pins are read (Z3/Z4) 20 px is roughly the 1–10 m the
   stacks span.
   Generalized Nov 16, 2026 (Paul: dots on top of each other
   are hard to click even zoomed all the way in): the registry
   below holds EVERY clickable point marker — assets, alerts,
   chapter places, NCTA Places, invasives, street view — and
   the stack test is cross-layer, so a campsite sitting on an
   asset pin fans out with it. A marker counts only while it
   is on the map (map.hasLayer covers the layer toggle, the
   per-type/per-kind sub-toggles, and the Places Z13 gate).
   Labels (chainage, termini, gap, sheet, reservation) are
   interactive: false and carry no popup; mile markers carry
   no popup; polygons (timber sales, parcels, easements) are
   not points — none of those register. The maintenance work
   list is not a viewer layer at all (removed Nov 12), and the
   gazetteer search marker is one ephemeral pin — both stay
   out. */
var SPIDERFY_PX = 20;
var SPIDERFY_RADIUS = 36;
/* {layer, layerId, latlng} — every clickable point marker.
   latlng is a COPY of the marker's home position:
   L.latLng(an existing LatLng) returns the same object, so
   copy by coordinates or unspiderfy would chase its own tail. */
var spiderfyPins = [];
var assetTypeBoxes = {};   /* type code -> its panel checkbox */
var spiderfyState = null;  /* {pins, legs, anchor} while fanned */
var spiderfyPinClick = false; /* a pin handled this click; the map
   click that follows in the same dispatch must not unspiderfy */

function spiderfyStackFor(layer) {
  var origin = null, i;
  for (i = 0; i < spiderfyPins.length; i++) {
    if (spiderfyPins[i].layer === layer) { origin = spiderfyPins[i]; break; }
  }
  if (!origin) return [];
  var centre = map.latLngToContainerPoint(origin.latlng);
  var stack = [];
  for (i = 0; i < spiderfyPins.length; i++) {
    var p = spiderfyPins[i];
    if (!map.hasLayer(p.layer)) continue; /* toggled off / gated out */
    var pt = map.latLngToContainerPoint(p.latlng);
    var dx = pt.x - centre.x, dy = pt.y - centre.y;
    if (Math.sqrt(dx * dx + dy * dy) <= SPIDERFY_PX) stack.push(p);
  }
  return stack;
}

function spiderfy(stack, clickedLayer) {
  var anchor = null, i;
  for (i = 0; i < stack.length; i++) {
    if (stack[i].layer === clickedLayer) { anchor = stack[i].latlng; break; }
  }
  if (!anchor) anchor = stack[0].latlng;
  var centre = map.latLngToContainerPoint(anchor);
  var legs = L.layerGroup();
  var n = stack.length;
  for (i = 0; i < n; i++) {
    var angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    var pt = L.point(
      centre.x + SPIDERFY_RADIUS * Math.cos(angle),
      centre.y + SPIDERFY_RADIUS * Math.sin(angle));
    var ll = map.containerPointToLatLng(pt);
    stack[i].layer.setLatLng(ll);
    legs.addLayer(L.polyline([anchor, ll], {
      color: "#555", weight: 1.5, opacity: 0.8, interactive: false,
    }));
  }
  legs.addTo(map);
  spiderfyState = { pins: stack, legs: legs, anchor: anchor };
}

function unspiderfy() {
  if (!spiderfyState) return;
  spiderfyState.pins.forEach(function (p) {
    p.layer.setLatLng(p.latlng); /* back to the EXACT original spot */
  });
  if (spiderfyState.legs) map.removeLayer(spiderfyState.legs);
  spiderfyState = null;
}

/* Register one clickable point marker for spiderfy, and route
   its click through the shared handler. The default auto-open
   is detached first: it would fire before the handler and open
   the popup on the first (fan-out) click. Keypress opening is
   untouched. Call after bindPop, in the layer's build. */
function registerSpiderfyPin(layerId, l, f) {
  var ll = l.getLatLng();
  spiderfyPins.push({ layer: l, layerId: layerId, feature: f || null,
    latlng: L.latLng(ll.lat, ll.lng) });
  l.off("click", l._openPopup, l);
  l.on("click", function () { onPointClick(l); });
}

/* Drop one layer's entries before a rebuild. Builds run once
   per page load (ensureLayer caches def.layer), so this is
   defensive — the old assetPins.length = 0 reset, per layer. */
function clearSpiderfyPins(layerId) {
  spiderfyPins = spiderfyPins.filter(function (p) {
    return p.layerId !== layerId;
  });
}

function onPointClick(l) {
  spiderfyPinClick = true;
  window.setTimeout(function () { spiderfyPinClick = false; }, 0);
  if (spiderfyState) {
    var inFan = false;
    spiderfyState.pins.forEach(function (p) {
      if (p.layer === l) inFan = true;
    });
    if (inFan) { l.openPopup(); return; } /* second click: ITS popup */
    unspiderfy(); /* a different stack: collapse the old fan first */
  }
  var stack = spiderfyStackFor(l);
  if (stack.length <= 1) { l.openPopup(); return; }
  spiderfy(stack, l); /* first click fans out — no popup yet */
}

function gapEndAccess(p, which) {
  var trail = which === "start" ? p.nearest_access_start
                                : p.nearest_access_end;
  if (trail) return "Trail crossing: " + trail;
  var road = which === "start" ? p.nearest_road_start : p.nearest_road_end;
  var mi = which === "start" ? p.nearest_road_start_mi
                             : p.nearest_road_end_mi;
  if (road) {
    return "No crossing — nearest road: " + road +
      (mi != null ? " (" + mi + " mi away)" : "");
  }
  return "No access recorded";
}

/* (The Access points layer was removed Nov 10, 2026 — Paul: "isn't
   great. Let's get rid of it." The computed crossings live on in the
   gazetteer as its Road/Trail crossing entries; the access-points
   data file and its builder remain in the repo.) */

/* Where a section's name label sits (v9, Paul, Nov 19, 2026):
   standard cartographic practice — the label goes above, below,
   or beside the line depending on the line's orientation and local
   context, never on the line, never colliding with the line or
   with other labels, and never by a single fixed offset. v3–v5
   judged only the segment direction at the length-centroid and
   offset by a fixed few px, so on curving sections the name still
   landed on the tread (West-5, 8a, 9, 11, 13, 14, 16). v6–v8
   fixed the anchor (nearest point on the line to the vertex
   centroid) and walked eight candidate boxes outward (17, 26, 34
   px standoff), but judged clearance against the line's VERTICES
   only — a box can sit far from every vertex and still straddle
   the straight run between two of them — and the fixed top-first
   order put north-south names above the line with their edge on
   the tread. v9 judges clearance against the line's SEGMENTS
   (rect-to-segment distance) and orders the directions by the
   line's local bearing at the anchor: side placements first on a
   north-south run, above/below first on an east-west run. The
   fallback (anchor at an extreme bend) takes the least-bad box,
   pushed to 44 px. Deterministic: same data, same placement,
   every load. The standoffs walked up a step with the labels
   themselves in v8 (Paul, Nov 10, 2026 evening — names at 14 px /
   700): the boxes the pass measures are bigger, so the first
   candidate starts further out to preserve the same clearance. */
var LABEL_CLEARANCE = 4;
function sectionLabelPlacement(f, name, mapRef) {
  var coords = (f.geometry && f.geometry.coordinates) || [];
  var fallback = { direction: "top", offset: [0, -17] };
  if (coords.length < 2 || !mapRef) return fallback;
  /* Anchor: nearest point on the polyline to the vertex centroid
     (keeps the anchor ON the line and near the visual middle,
     unlike the bbox centre, which can sit off-line in a bend). */
  var cx = 0, cy = 0;
  coords.forEach(function (c) { cx += c[0]; cy += c[1]; });
  cx /= coords.length; cy /= coords.length;
  var anchor = null, bestD = Infinity, anchorSeg = 1;
  for (var i = 1; i < coords.length; i++) {
    var ax = coords[i - 1][0], ay = coords[i - 1][1];
    var bx = coords[i][0], by = coords[i][1];
    var dx = bx - ax, dy = by - ay;
    var len2 = dx * dx + dy * dy;
    var t = len2 ? ((cx - ax) * dx + (cy - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    var px = ax + t * dx, py = ay + t * dy;
    var d = (cx - px) * (cx - px) + (cy - py) * (cy - py);
    if (d < bestD) { bestD = d; anchor = [px, py]; anchorSeg = i; }
  }
  if (!anchor) return fallback;
  var apt = mapRef.latLngToContainerPoint(
    L.latLng(anchor[1], anchor[0]));
  /* The section's own line, in container px at the current zoom. */
  var linePts = coords.map(function (c) {
    return mapRef.latLngToContainerPoint(L.latLng(c[1], c[0]));
  });
  var font = 14;
  var w = (name || "").length * font * 0.62 + 8, h = font + 7;
  function boxFor(dir, dist) {
    var x = apt.x, y = apt.y;
    if (dir === "top") y -= dist + h;
    else if (dir === "bottom") y += dist;
    else if (dir === "left") { x -= dist + w; y -= h / 2; }
    else if (dir === "right") { x += dist; y -= h / 2; }
    else if (dir === "topright") { x += dist * 0.7; y -= dist * 0.7 + h; }
    else if (dir === "topleft") { x -= dist * 0.7 + w; y -= dist * 0.7 + h; }
    else if (dir === "bottomright") { x += dist * 0.7; y += dist * 0.7; }
    else if (dir === "bottomleft") { x -= dist * 0.7 + w; y += dist * 0.7; }
    return { x0: x, y0: y, x1: x + w, y1: y + h };
  }
  /* Clearance to the line's SEGMENTS (v9), not its vertices: a box
     can sit far from every vertex and still straddle the straight
     run between two of them. Rect-to-segment distance: 0 when the
     segment touches or crosses the box, else the nearest
     endpoint/corner distance. */
  function ptSegDist(px, py, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var len2 = dx * dx + dy * dy;
    var t = len2 ? ((px - a.x) * dx + (py - a.y) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
  }
  function segsCross(a, b, c, d) {
    function o(p, q, r) {
      var v = (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
      return v === 0 ? 0 : (v > 0 ? 1 : -1);
    }
    return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
  }
  function rectSegDist(box, a, b) {
    function inBox(p) {
      return p.x >= box.x0 && p.x <= box.x1 &&
        p.y >= box.y0 && p.y <= box.y1;
    }
    if (inBox(a) || inBox(b)) return 0;
    var corners = [
      { x: box.x0, y: box.y0 }, { x: box.x1, y: box.y0 },
      { x: box.x1, y: box.y1 }, { x: box.x0, y: box.y1 },
    ];
    for (var e = 0; e < 4; e++) {
      if (segsCross(a, b, corners[e], corners[(e + 1) % 4])) return 0;
    }
    function ptBoxDist(p) {
      var dx = Math.max(box.x0 - p.x, 0, p.x - box.x1);
      var dy = Math.max(box.y0 - p.y, 0, p.y - box.y1);
      return Math.sqrt(dx * dx + dy * dy);
    }
    var d = Math.min(ptBoxDist(a), ptBoxDist(b));
    corners.forEach(function (c) {
      d = Math.min(d, ptSegDist(c.x, c.y, a, b));
    });
    return d;
  }
  function clearance(box) {
    var worst = Infinity;
    for (var i = 1; i < linePts.length; i++) {
      var d = rectSegDist(box, linePts[i - 1], linePts[i]);
      if (d < worst) worst = d;
    }
    return worst;
  }
  /* Direction order follows the line's local bearing at the anchor
     (v9): a north-south run takes side placements first — the label
     sits beside the line — and an east-west run takes above/below
     first. The fixed top-first order put north-south names above
     the line with their edge on the tread. */
  var segA = linePts[Math.max(0, anchorSeg - 1)];
  var segB = linePts[Math.min(linePts.length - 1, anchorSeg)];
  var sdx = segB.x - segA.x, sdy = segB.y - segA.y;
  var dirs = Math.abs(sdy) > Math.abs(sdx)
    ? ["right", "left", "topright", "bottomright",
       "topleft", "bottomleft", "top", "bottom"]
    : ["top", "bottom", "topright", "topleft",
       "bottomright", "bottomleft", "right", "left"];
  var dists = [17, 26, 34];
  var best = null;
  for (var di = 0; di < dists.length; di++) {
    for (var dj = 0; dj < dirs.length; dj++) {
      var box = boxFor(dirs[dj], dists[di]);
      var cl = clearance(box);
      if (!best || cl > best.cl) {
        best = { dir: dirs[dj], dist: dists[di], cl: cl, box: box };
      }
      if (cl >= LABEL_CLEARANCE) {
        return {
          direction: dirs[dj], offset: [0, 0], anchor: anchor,
          box: box, apt: { x: apt.x, y: apt.y }, w: w, h: h,
        };
      }
    }
  }
  /* Extreme bend: least-bad box, pushed further out. */
  var fb = boxFor(best.dir, 44);
  return {
    direction: best.dir, offset: [0, 0], anchor: anchor,
    box: fb, apt: { x: apt.x, y: apt.y }, w: w, h: h,
  };
}

/* Leaflet tooltip direction + pixel offset that centres the
   label box chosen by sectionLabelPlacement. Tooltip offsets
   position the tooltip's TIP, so convert the wanted box
   position back into a direction/offset pair. */
function tooltipForBox(place) {
  var dx = place.box.x0 + place.w / 2 - place.apt.x;
  var dyTop = place.box.y1 - place.apt.y;   /* box bottom edge */
  var dyBot = place.box.y0 - place.apt.y;   /* box top edge */
  if (place.dir === "top") {
    return { direction: "top", offset: [dx, dyTop] };
  }
  if (place.dir === "bottom") {
    return { direction: "bottom", offset: [dx, dyBot] };
  }
  if (place.dir === "left" || place.dir === "right") {
    var dy = place.box.y0 + place.h / 2 - place.apt.y;
    var edge = place.dir === "left" ? place.box.x1 : place.box.x0;
    return { direction: place.dir, offset: [edge - place.apt.x, dy] };
  }
  /* Diagonals ride the nearest cardinal direction. */
  if ((place.dir || "").indexOf("top") === 0) {
    return { direction: "top", offset: [dx, dyTop] };
  }
  return { direction: "bottom", offset: [dx, dyBot] };
}

/* Screen-space rect of a rendered label element (for the
   label-vs-label collision pass). */
function labelRectOf(el, layer) {
  var r = el.getBoundingClientRect();
  var mr = map.getContainer().getBoundingClientRect();
  return {
    x0: r.left - mr.left, y0: r.top - mr.top,
    x1: r.right - mr.left, y1: r.bottom - mr.top,
  };
}

/* Boundary tick bars scale with zoom (see the boundaries layer):
   the group + item list live outside the layer def so layoutTicks()
   can rebuild their geometry on every zoom change. Target: ~22 px
   total on screen, floored at each tick's built length (140 m) so
   zooming IN keeps the original geography. */
var boundaryTickGroup = L.layerGroup();
var boundaryTickItems = [];
var terminusTickItems = [];
function layoutTickSet(items, px) {
  var z = map.getZoom();
  var c = map.getCenter();
  /* Web-Mercator metres per pixel at this latitude/zoom. */
  var mpp = 156543.03392 * Math.cos(c.lat * Math.PI / 180) /
            Math.pow(2, z);
  items.forEach(function (it) {
    /* Grow with zoom-out only up to a cap (Paul, Nov 10, 2026):
       past the cap the bar's geographic size freezes, so zooming
       further out shrinks it on screen instead of letting the bars
       swell until they merge into each other. */
    var target = Math.max(it.baseLen, (it.px || px) * mpp);
    if (it.maxLen) target = Math.min(target, it.maxLen);
    var halfLen = target / 2;
    var ux = it.dir[0], uy = it.dir[1];
    var ul = Math.sqrt(ux * ux + uy * uy) || 1;
    ux /= ul; uy /= ul;
    /* Metres → degrees at the tick's latitude (plate carrée is
       close enough at these lengths). */
    var latHalf = halfLen / 110540;
    var lonHalf = halfLen /
      (111320 * Math.cos(it.center.lat * Math.PI / 180));
    var a = L.latLng(it.center.lat + uy * latHalf,
                     it.center.lng + ux * lonHalf);
    var b = L.latLng(it.center.lat - uy * latHalf,
                     it.center.lng - ux * lonHalf);
    it.casing.setLatLngs([a, b]);
    it.core.setLatLngs([a, b]);
  });
}
function layoutTicks() {
  if (boundaryTickItems.length) layoutTickSet(boundaryTickItems, 22);
  if (terminusTickItems.length) layoutTickSet(terminusTickItems, 56);
}
map.on("zoomend", layoutTicks);

/* Text follows the same rule as the bars (Paul, Nov 10, 2026):
   labels must stop swelling relative to the ground as you zoom
   out, or they merge. Section names shrink a step at a time below
   z12, and a declutter pass hides a name when it would collide
   with a longer section's name nearby (longest sections keep
   their names). Chapter-end labels shrink too but never hide —
   there are only two, at opposite ends of the chapter.
   v4 refinements (UX P8 + DESIGN §3): the collision box is offset
   by the label's direction (side labels extend right of their
   anchor, not around it), the estimated width carries +6 px of
   slop, no name ever hides at z ≥ 12, and at z ≤ 9 only sections
   ≥ 2 mi keep names. */
var sectionLabelItems = [];
var mileLabelItems = [];   /* mile-marker tooltips (M2) */
var chainageItems = [];    /* S1 numerals: {marker, latlng, miles, every10} */
var chainageGroupRef = null;

function _boxesCollide(a, b) {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/* §2.7 unified annotation pass (v7): ONE collision pool for every
   text class on the map face, reserved in the fixed priority
   order — terminus (never hides) > gap > section > mile/chainage.
   The v6 guarantee is preserved exactly: every section label
   first receives a placement that provably clears its OWN line
   (pass 1, sectionLabelPlacement), and in pass 2 a label either
   shows at that placement or hides — nothing of any class is ever
   shoved onto a line to resolve a collision. Lower classes test
   an estimated box (the house +6 px slop method) against the pool
   and yield. */
function layoutAnnotations() {
  var z = map.getZoom();
  var font = z >= 12 ? 14 : z === 11 ? 13 : z === 10 ? 12 : 11;
  var placed = [];
  /* Priority 0 — termini reserve their real boxes, never hide. */
  document.querySelectorAll(".terminus-label span").forEach(
    function (el) { placed.push(labelRectOf(el)); });
  /* §2.5: the tick bars keep priority over labels — a name that
     would touch a tick hides before a tick moves. The test uses
     the ticks' PLACED boxes at the current zoom (their current
     endpoints, fattened by the bar's weight), never a fixed
     radius — the v4 fixed-radius version of this rule hid every
     name at z10 and was removed; this is the precise form the
     cartography spec asks for. Section ticks reserve only when
     they render (z > 8); terminus ticks always render. */
  function reserveTick(it, halfWeight) {
    var ll = it.casing.getLatLngs();
    if (!ll || ll.length < 2) return;
    var a = map.latLngToContainerPoint(ll[0]);
    var b = map.latLngToContainerPoint(ll[1]);
    placed.push({
      x0: Math.min(a.x, b.x) - halfWeight,
      y0: Math.min(a.y, b.y) - halfWeight,
      x1: Math.max(a.x, b.x) + halfWeight,
      y1: Math.max(a.y, b.y) + halfWeight,
    });
  }
  terminusTickItems.forEach(function (it) { reserveTick(it, 5); });
  if (z > 8) {
    boundaryTickItems.forEach(function (it) { reserveTick(it, 3); });
  }
  /* Priority 1 — the gap label, when it is on the map. */
  gapLabelMarkers.forEach(function (m) {
    if (!gapLabelGroupRef || !gapLabelGroupRef.hasLayer(m)) return;
    var el = m.getElement && m.getElement();
    var span = el && el.querySelector("span");
    if (span) placed.push(labelRectOf(span));
  });
  var sorted = sectionLabelItems.slice().sort(function (a, b) {
    return (b.len || 0) - (a.len || 0);
  });
  /* Pass 1: every label gets a placement that provably clears its
     OWN line at this zoom (the never-touch rule), whether or not
     it ends up shown. */
  sorted.forEach(function (it) {
    var tt = it.layer.getTooltip();
    if (!tt) return;
    var place = sectionLabelPlacement(it.feature, it.name, map);
    if (!place.anchor) return;
    it.place = place;
    var tip = tooltipForBox(place);
    tt.options.direction = tip.direction;
    tt.options.offset = L.point(tip.offset);
    tt.setLatLng(L.latLng(place.anchor[1], place.anchor[0]));
  });
  /* Pass 2: greedy label-vs-label deconfliction in the section's
     length order, measured on the COMPUTED placement box pass 1
     just produced (v9): a label that would overlap an
     already-placed one is hidden at this zoom, never shoved onto
     a line. The live element rect cannot be the measure — a label
     hidden by an earlier layout reads as a zero-size rect and
     passes every collision test, so the next layout re-showed
     hidden names on top of each other (West-1 over West-2 at
     z11). The placement box is the same geometry the tooltip
     renders at, and it is stable across runs. Shown labels
     reserve their box (with the house +6 px slop) in the shared
     pool at every zoom, so the lower classes can yield. */
  sorted.forEach(function (it) {
    var tt = it.layer.getTooltip();
    var el = tt && tt.getElement();
    if (!el) return;
    el.style.fontSize = font + "px";
    var show = true;
    if (z <= 9 && (it.len || 0) < 2) show = false;
    var pb = it.place && it.place.box;
    var r = pb ? {
      x0: pb.x0 - 6, y0: pb.y0 - 6,
      x1: pb.x1 + 6, y1: pb.y1 + 6,
    } : labelRectOf(el);
    if (show && z < 13) {
      if (placed.some(function (p) { return _boxesCollide(r, p); })) {
        show = false;
      }
    }
    if (show) placed.push(r);
    el.style.display = show ? "" : "none";
  });
  /* Priority 3a — S1 chainage numerals (10-mile points; the
     5-mile points ride the layer for print only, CSS-hidden on
     screen): slate numerals ON the line at Z2+, yielding to
     everything above. */
  if (chainageGroupRef) {
    chainageItems.forEach(function (it) {
      if (!it.every10) return;
      var want = z >= 11;
      if (want) {
        var pt = map.latLngToContainerPoint(it.latlng);
        var w = String(it.miles).length * 9.5 * 0.62 + 8, h = 16;
        var box = { x0: pt.x - w / 2, y0: pt.y - h / 2,
                    x1: pt.x + w / 2, y1: pt.y + h / 2 };
        if (placed.some(function (p) { return _boxesCollide(box, p); })) {
          want = false;
        } else {
          placed.push(box);
        }
      }
      if (want && !chainageGroupRef.hasLayer(it.marker)) {
        chainageGroupRef.addLayer(it.marker);
      }
      if (!want && chainageGroupRef.hasLayer(it.marker)) {
        chainageGroupRef.removeLayer(it.marker);
      }
    });
  }
  /* Priority 3b — M2 mile labels: whole-mile numbers at Z3+,
     half-mile numbers at Z4 only, both at the pool's mercy. */
  mileLabelItems.forEach(function (it) {
    var tt = it.layer.getTooltip();
    var el = tt && tt.getElement();
    if (!el) return;
    var want = it.isHalf ? z >= 15 : z >= 13;
    if (want) {
      var pt = map.latLngToContainerPoint(it.latlng);
      var w = String(it.num).length * 9.5 * 0.62 + 6, h = 15;
      var box = { x0: pt.x - w / 2, y0: pt.y - 6 - h,
                  x1: pt.x + w / 2, y1: pt.y - 6 };
      if (placed.some(function (p) { return _boxesCollide(box, p); })) {
        want = false;
      } else {
        placed.push(box);
      }
    }
    el.style.display = want ? "" : "none";
  });
  var tFont = z >= 11 ? 12 : z === 10 ? 11 : 10;
  document.querySelectorAll(".terminus-label span").forEach(
    function (el) { el.style.fontSize = tFont + "px"; });
}
map.on("zoomend moveend", layoutAnnotations);

/* The gap's on-map name (DESIGN D4) shows at z ≥ 9 only. Markers
   live in the gaps layer's own label group (gapLabelGroupRef, set
   by the gaps build), so they follow the gaps toggle. */
var gapLabelMarkers = [];
function layoutGapLabels() {
  if (!gapLabelGroupRef) return;
  var z = map.getZoom();
  var show = z >= 9;
  /* S2: at Z2+ the gap's name becomes a Carsonite-style sign chip
     (the brown post-mounted marker idiom of the trail itself);
     below Z2 it stays the bare haloed label it has been. */
  document.body.classList.toggle("gap-chip", z >= 11);
  gapLabelMarkers.forEach(function (m) {
    if (show && !gapLabelGroupRef.hasLayer(m)) {
      gapLabelGroupRef.addLayer(m);
    }
    if (!show && gapLabelGroupRef.hasLayer(m)) {
      gapLabelGroupRef.removeLayer(m);
    }
  });
}
map.on("zoomend", layoutGapLabels);

/* S2 breathing gap: while the gaps layer is on, the tab is
   visible, motion is allowed and we are not printing, the core's
   dash pattern marches westward — one full dash period (14+8 px)
   per ~6 s. The gap geometry runs west→east on the file, so a
   growing dashOffset moves the pattern toward its start: west.
   Static (offset 0) in print via the beforeprint hook below. */
var REDUCED_MOTION = !!(window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches);
var gapMarchRaf = null;
function gapMarchShouldRun() {
  return !printMode && !REDUCED_MOTION && !document.hidden &&
    !!gapCoreLayer && !!gapsGroupRef && map.hasLayer(gapsGroupRef);
}
function gapMarchTick(ts) {
  if (!gapMarchShouldRun()) { gapMarchRaf = null; return; }
  var off = ((ts % 6000) / 6000) * 22;
  gapCoreLayer.setStyle({ dashOffset: String(off) });
  gapMarchRaf = window.requestAnimationFrame(gapMarchTick);
}
function updateGapMarch() {
  if (gapMarchShouldRun() && gapMarchRaf === null) {
    gapMarchRaf = window.requestAnimationFrame(gapMarchTick);
  }
}
document.addEventListener("visibilitychange", updateGapMarch);
map.on("layeradd layerremove", function (e) {
  if (e.layer === gapsGroupRef) updateGapMarch();
});

/* S5 print hooks: Leaflet canvas paths can't be restyled from
   print CSS, so the print collapse (roads to classes A+F in one
   grey; access to solid hairlines, winter snowmobile kept) is
   applied by restyling the layers for the print render and
   restored afterwards. The gap march freezes at offset 0. */
function restyleContextLayers() {
  if (accessLayerRef) accessLayerRef.setStyle(accessStyle);
  if (roadsGroupRef) {
    roadsGroupRef.eachLayer(function (l) { l.setStyle(roadStyle); });
  }
}
window.addEventListener("beforeprint", function () {
  printMode = true;
  if (gapCoreLayer) gapCoreLayer.setStyle({ dashOffset: "0" });
  restyleContextLayers();
});
window.addEventListener("afterprint", function () {
  printMode = false;
  restyleContextLayers();
  updateGapMarch();
});

/* ------------------------------------------------- selection model
   One selection state for sections + the gap (UX-REVIEW Part 1).
   Entry points: click/tap a section or gap line, Find, the
   inspector's Prev/Next buttons, and ←/→ while the inspector has
   focus. Selecting renders the record into the panel inspector and
   draws a persistent casing highlight on the map; pan/zoom change
   nothing. Clicking empty map (or the official line) clears. */
var walkItems = [];          /* sections + gap, sorted by chainage */
var walkByName = {};
var gapWalkItem = null;
var selection = null;        /* the selected walk item, or null */
var selectionHalo = null;    /* L.layerGroup on the map, or null */
var suppressMapClear = false;

function registerWalkItem(item) {
  walkItems.push(item);
  walkItems.sort(function (a, b) { return a.chainage - b.chainage; });
  walkByName[item.name] = item;
  if (item.type === "gap") gapWalkItem = item;
}

function featureLatLngs(f) {
  var g = f.geometry || {};
  var lines = g.type === "MultiLineString" ? g.coordinates
    : g.type === "LineString" ? [g.coordinates] : [];
  return lines.map(function (line) {
    return line.map(function (c) { return L.latLng(c[1], c[0]); });
  });
}

function gazSectionRecord(name) {
  if (!gazFeatures) return null;
  for (var i = 0; i < gazFeatures.length; i++) {
    var f = gazFeatures[i];
    if (f.properties.kind === "Section" && f.properties.name === name) {
      return f.properties;
    }
  }
  return null;
}

/* Merged record for the inspector: gazetteer (tracker) fields win;
   the stretch feature's own fields fill gaps and stand alone until
   the index loads. */
function sectionRecord(item) {
  var sp = item.feature.properties || {};
  var gz = gazSectionRecord(item.name) || {};
  function pick(key) { return gz[key] != null ? gz[key] : sp[key]; }
  return {
    name: item.name,
    tracker_section: pick("tracker_section"),
    length_mi: pick("length_mi"),
    tracker_length_mi: pick("tracker_length_mi"),
    has_adopter: pick("has_adopter"),
    adopter_display: pick("adopter_display"),
    sawyer_display: gz.sawyer_display || null,
    description: gz.description || null,
    map_refs: gz.map_refs || null,
    ncta_sheets: gz.ncta_sheets || sp.ncta_sheets || null,
    nct_mile: gz.nct_mile != null ? gz.nct_mile : null,
    nct_mile_start: gz.nct_mile_start != null ? gz.nct_mile_start : null,
    nct_mile_end: gz.nct_mile_end != null ? gz.nct_mile_end : null,
    from_west_mi: gz.from_west_mi != null ? gz.from_west_mi : null,
    from_east_mi: gz.from_east_mi != null ? gz.from_east_mi : null,
    help_requested: gz.help_requested != null ? gz.help_requested : null,
    maintenance_2026: gz.maintenance_2026 || null,
    land_context: gz.land_context || null,
    comments: gz.comments || null,
    comments_dropped: !!gz.comments_dropped,
    access_at_start: sp.access_at_start,
    access_at_end: sp.access_at_end,
    both_ends_access: sp.both_ends_access,
  };
}

function fmtMi(v) { return v != null ? v + " mi" : null; }

function drawSelectionHalo(item) {
  clearSelectionHalo();
  var parts = featureLatLngs(item.feature);
  if (!parts.length) return;
  var layers = [];
  parts.forEach(function (ll) {
    layers.push(L.polyline(ll, { renderer: canvasFor(),
      interactive: false, color: "#ffffff", weight: 10, opacity: 0.9 }));
  });
  /* §2.13: the halo core is the selected element's OWN style at
     weight + 2 — the same colour and dash it already wears, never
     a foreign highlight. */
  parts.forEach(function (ll) {
    if (item.type === "gap") {
      layers.push(L.polyline(ll, { renderer: canvasFor(),
        interactive: false, color: COLORS.gap,
        weight: GAP_CORE_STYLE.weight + 2, opacity: 1,
        dashArray: GAP_CORE_STYLE.dashArray }));
    } else {
      layers.push(L.polyline(ll, { renderer: canvasFor(),
        interactive: false, color: COLORS.adopted,
        weight: stretchStyle().weight + 2, opacity: 1 }));
    }
  });
  selectionHalo = L.layerGroup(layers).addTo(map);
}

function clearSelectionHalo() {
  if (selectionHalo) { map.removeLayer(selectionHalo); selectionHalo = null; }
}

function setLabelActive(name, on) {
  sectionLabelItems.forEach(function (it) {
    if (it.name !== name) return;
    var tt = it.layer.getTooltip();
    var el = tt && tt.getElement();
    if (el) el.classList.toggle("label-active", !!on);
  });
}

function selectSection(item, source) {
  if (!item) return;
  closeChip();
  if (selection) setLabelActive(selection.name, false);
  selection = item;
  drawSelectionHalo(item);
  if (item.type === "section") setLabelActive(item.name, true);
  renderInspector();
  var el = document.getElementById("inspector");
  if (el) el.scrollIntoView({ block: "nearest" });
  /* The full record rides the gazetteer index; re-render when it
     lands so a first click isn't stuck with the stretch subset. */
  if (!gazFeatures) gazLoad(function () {
    if (selection === item) renderInspector();
  });
}

function clearSelection() {
  if (selection) setLabelActive(selection.name, false);
  selection = null;
  clearSelectionHalo();
  renderInspector();
}

function selectStep(delta) {
  if (!walkItems.length) return;
  var idx = selection ? walkItems.indexOf(selection) : -1;
  var next = idx < 0
    ? (delta > 0 ? 0 : walkItems.length - 1)
    : idx + delta;
  if (next < 0 || next >= walkItems.length) return;
  selectSection(walkItems[next], "prevnext");
}

function zoomToSelection() {
  if (!selection) return;
  var parts = featureLatLngs(selection.feature);
  if (!parts.length) return;
  var bounds = null;
  parts.forEach(function (ll) {
    var b = L.latLngBounds(ll);
    bounds = bounds ? bounds.extend(b) : b;
  });
  if (bounds) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
}

/* ------------------------------------------------- popup highlight
   Click-to-outline (Paul, Nov 24, 2026): "When I click on a parcel
   I'd like for the parcel to be outlined. I'd like that behavior
   for all objects that can be clicked like points, lines, polygons,
   etc." One shared mechanism for every clickable object: the map's
   popupopen/popupclose events drive it, so anything that opens a
   popup gets outlined and closing the popup clears it — no
   per-layer wiring, and exactly one object is outlined at a time
   (opening a new popup closes the old one first — Leaflet
   autoClose — and a click on the map closes the popup via
   preclick before any section click selects). Section selection
   keeps its own halo (§2.13); the two never overlap, because a
   section click closes an open popup first. The outline is drawn
   as its own non-interactive overlay on top (like the section
   halo), never by restyling the source layer — so the source's
   own style, the draw order (assertDrawOrder untouched), and the
   Canvas/SVG renderer mix are all unchanged. Style constants live
   in one place (POPUP_HIGHLIGHT) so the look is easy to tune. */
var POPUP_HIGHLIGHT = {
  color: "#111111",        /* outline core — near-black: no data layer
                              uses it (darkest line is roads #616161),
                              so it reads as "selected", never as a
                              layer; the white casing does the work
                              over any fill */
  casing: "#ffffff",       /* white casing separates the outline from
                              the fill on either side */
  polygonCasingWeight: 7, /* polygon outline: white casing ... */
  polygonWeight: 3,        /* ... with a 3 px core */
  lineCasingWeight: 10,    /* line: white casing, same as the section halo */
  lineWeightBoost: 2,      /* line core: the object's own style at
                              weight + 2 (§2.13 idiom) */
  ringRadius: 16,          /* point ring radius, px */
  ringCasingWeight: 6,     /* point ring: white casing ... */
  ringWeight: 3,           /* ... with a 3 px core */
  ringRadiusBoost: 8,      /* circleMarker ring: source radius + 8 */
  opacity: 1,
};
var popupHighlight = null; /* L.layerGroup on the map, or null */

function clearPopupHighlight() {
  if (popupHighlight) { map.removeLayer(popupHighlight); popupHighlight = null; }
}

/* Flatten nested LatLng arrays into a list of polylines (arrays of
   LatLng). Handles LineString, MultiLineString, Polygon rings and
   MultiPolygon rings alike; polygon rings are closed so the outline
   meets itself. */
function highlightLines(latlngs, close) {
  var out = [];
  (function walk(a) {
    if (!a || !a.length) return;
    if (a[0] && typeof a[0].lat === "number") {
      var line = a.slice();
      if (close && line.length > 1) {
        var first = line[0], last = line[line.length - 1];
        if (first.lat !== last.lat || first.lng !== last.lng) {
          line.push(first);
        }
      }
      out.push(line);
    } else {
      for (var i = 0; i < a.length; i++) walk(a[i]);
    }
  })(latlngs);
  return out;
}

function drawPopupHighlight(layer) {
  clearPopupHighlight();
  if (!layer || !layer._map) return;
  var H = POPUP_HIGHLIGHT, parts = [];
  var pathOpts = function (extra) {
    var o = { renderer: canvasFor(), interactive: false,
      opacity: H.opacity };
    for (var k in extra) o[k] = extra[k];
    return o;
  };
  if (layer instanceof L.Marker) {
    /* Point marker (divIcon pin, place, label-marker, gazetteer
       pin): a ring at the marker's position. CircleMarkers keep
       the default SVG renderer, which sits above the canvas in
       the shared pane. */
    var ll = layer.getLatLng();
    parts.push(L.circleMarker(ll, { interactive: false,
      color: H.casing, weight: H.ringCasingWeight, fill: false,
      radius: H.ringRadius, opacity: H.opacity }));
    parts.push(L.circleMarker(ll, { interactive: false,
      color: H.color, weight: H.ringWeight, fill: false,
      radius: H.ringRadius, opacity: H.opacity }));
  } else if (layer instanceof L.CircleMarker) {
    /* Circle marker (alerts, shoulder points, ...): a ring just
       outside the marker's own radius. */
    var r = Math.max(H.ringRadius,
      ((layer.options && layer.options.radius) || 0) + H.ringRadiusBoost);
    var cll = layer.getLatLng();
    parts.push(L.circleMarker(cll, { interactive: false,
      color: H.casing, weight: H.ringCasingWeight, fill: false,
      radius: r, opacity: H.opacity }));
    parts.push(L.circleMarker(cll, { interactive: false,
      color: H.color, weight: H.ringWeight, fill: false,
      radius: r, opacity: H.opacity }));
  } else if (layer instanceof L.Polygon) {
    /* Polygon (parcel, reservation, reroute corridor, easement,
       wetland, ...): its boundary rings, white casing + contrasting
       core. Polygon is checked before Polyline — it extends it. */
    highlightLines(layer.getLatLngs(), true).forEach(function (ring) {
      parts.push(L.polyline(ring, pathOpts({
        color: H.casing, weight: H.polygonCasingWeight })));
      parts.push(L.polyline(ring, pathOpts({
        color: H.color, weight: H.polygonWeight })));
    });
  } else if (layer instanceof L.Polyline) {
    /* Line (trail, road walk, road, access, ...): white casing +
       the object's own style at weight + 2 — the §2.13 idiom, so
       the highlight reads as the same line thickened. */
    var o = layer.options || {};
    var w = (typeof o.weight === "number" ? o.weight : 3) + H.lineWeightBoost;
    highlightLines(layer.getLatLngs(), false).forEach(function (line) {
      parts.push(L.polyline(line, pathOpts({
        color: H.casing,
        weight: Math.max(H.lineCasingWeight, w + 4) })));
      parts.push(L.polyline(line, pathOpts({
        color: o.color || H.color, weight: w,
        dashArray: o.dashArray || null })));
    });
  } else {
    return; /* FeatureGroup, ImageOverlay, the map itself: nothing
               with a geometry of its own to outline. */
  }
  if (!parts.length) return;
  popupHighlight = L.layerGroup(parts).addTo(map);
}

map.on("popupopen", function (e) {
  drawPopupHighlight(e.popup && e.popup._source);
});
map.on("popupclose", function () {
  clearPopupHighlight();
});

map.on("click", function () {
  if (spiderfyPinClick) return; /* a pin handled this click */
  unspiderfy(); /* clicking empty map collapses a fan */
  if (suppressMapClear) return;
  if (selection) clearSelection();
});
/* Spiderfy teardown: the fan is pixel-derived, so a zoom makes
   it stale; closing the popup ends the fan's job; removing any
   layer (or a type/kind sublayer, or the Places Z13 gate) that
   strands a fanned pin collapses the fan — a pin left off the
   map must not leave its legs behind. */
map.on("zoomstart", unspiderfy);
map.on("popupclose", function () { unspiderfy(); });
map.on("layerremove", function () {
  if (!spiderfyState) return;
  var stranded = false;
  spiderfyState.pins.forEach(function (p) {
    if (!map.hasLayer(p.layer)) stranded = true;
  });
  if (stranded) unspiderfy();
});
/* Shareable view: every pan or zoom writes the new view into the
   hash, so the address bar always matches what is on screen. */
map.on("moveend", writeShareHash);
document.addEventListener("keydown", function (e) {
  if (e.key !== "Escape") return;
  var input = document.getElementById("gaz-search");
  if (document.activeElement === input) return;
  if (selection) clearSelection();
});

/* ------------------------------------------------------- inspector */

function inspRow(k, v) {
  var val = esc(v);
  if (val === null) return "";
  return "<div class='insp-row'><span class='k'>" + k +
    "</span><span>" + val + "</span></div>";
}

/* Story-box ask (design-notes §2.4): the gap annotation + line in
   the panel header select the gap, same as the inspector callout. */
(function wireGapStory() {
  var btn = document.getElementById("gap-story");
  if (btn) btn.addEventListener("click", function () {
    if (gapWalkItem) selectSection(gapWalkItem, "inspector");
  });
})();

/* S5 Winter mode: a panel toggle for snowmobile season — the
   snowmobile lines gain weight on screen, and (via printMode in
   accessStyle) survive the print collapse. */
(function wireWinter() {
  var box = document.getElementById("winter-toggle");
  if (!box) return;
  box.addEventListener("change", function () {
    winterMode = box.checked;
    document.body.classList.toggle("winter", winterMode);
    if (accessLayerRef) accessLayerRef.setStyle(accessStyle);
  });
})();

function renderInspector() {
  var el = document.getElementById("inspector");
  if (!el) return;
  el.classList.toggle("has-selection", !!selection);
  if (!selection) {
    el.innerHTML =
      "<div class='insp-empty'>Select a section: click the amber " +
      "line, or find it above — or pick a job from the list above. " +
      "← → walk the trail.</div>";
    return;
  }
  el.innerHTML = selection.type === "gap"
    ? gapInspectorHtml(selection)
    : sectionInspectorHtml(selection);
  wireInspector();
}

/* The action row (pop-up spec §1.2): directly under the header
   band, replacing the old footer. Five actions, in meeting order —
   walk, frame, share. Zoom is the row's one primary button. */
function inspectorActions(idx, isGap) {
  var prevDis = idx <= 0 ? " disabled" : "";
  var nextDis = idx < 0 || idx >= walkItems.length - 1 ? " disabled" : "";
  return "<div class='insp-actions'>" +
    "<span class='insp-walk'>" +
    "<button type='button' id='insp-prev'" + prevDis + ">‹ Prev</button>" +
    "<button type='button' id='insp-next'" + nextDis + ">Next ›</button>" +
    "</span>" +
    "<button type='button' class='primary' id='insp-zoom'>" +
    (isGap ? "Zoom to the gap" : "Zoom to section") + "</button>" +
    "<button type='button' id='insp-copy'>" +
    (isGap ? "Copy the story" : "Copy brief") + "</button>" +
    "<button type='button' id='insp-print'>Print</button>" +
    "</div>";
}

function inspProv() {
  return "<div class='insp-prov'>From the chapter adoption tracker.</div>";
}

/* Position line (§4): chainage from each end, each half omitted
   when its value is absent, no line when both are. */
function positionLine(r) {
  var bits = [];
  if (r.from_west_mi != null) {
    bits.push(r.from_west_mi + " mi from the west end");
  }
  if (r.from_east_mi != null) {
    bits.push(r.from_east_mi + " mi from the east end");
  }
  if (!bits.length) return "";
  return "<p class='insp-caption'>" + esc(bits.join(" · ")) + "</p>";
}

/* Getting in (§1.4): the crew leader's first question as a named
   block. Sections carry boolean end access only, and the copy says
   exactly that much; the gap carries its named gapEndAccess()
   strings verbatim. */
function accessStripHtml(startVal, endVal, oneEndOnly) {
  var html = "<div class='insp-block insp-access-wrap'>" +
    "<div class='insp-block-label'>Getting in</div>" +
    "<div class='insp-access'>" +
    "<div class='acc-cell'><div class='acc-end'>West end</div>" +
    "<div class='acc-val'>" + esc(startVal) + "</div></div>" +
    "<div class='acc-cell'><div class='acc-end'>East end</div>" +
    "<div class='acc-val'>" + esc(endVal) + "</div></div>" +
    "</div>";
  if (oneEndOnly) {
    html += "<p class='acc-note'>Access at one end only.</p>";
  }
  return html + "</div>";
}

function endAccessText(b) {
  if (b == null) return "No crossing recorded";
  return b ? "Crossing recorded" : "No crossing recorded";
}

/* What's here (§1.6): out of the fold, always visible when the
   section has contents, kinds in action order, at most 8 names
   per kind, and every name a button that runs the gazSelect()
   path — the same jump choosing it in Find performs. */
var CONTENTS_KIND_ORDER = ["Parking", "Road crossing", "Trail crossing",
  "Camping", "Water", "Shelter", "POI", "Section boundary",
  "Chapter end"];
function contentsHtml(sectionName) {
  if (!gazFeatures) return "";
  var contents = gazContents(sectionName);
  var kinds = CONTENTS_KIND_ORDER.filter(function (k) {
    return contents[k] && contents[k].length;
  });
  Object.keys(contents).forEach(function (k) {
    if (kinds.indexOf(k) < 0 && contents[k].length) kinds.push(k);
  });
  if (!kinds.length) return "";
  var html = "<div class='insp-block gaz-contents'>" +
    "<div class='insp-block-label'>What's here</div>";
  kinds.forEach(function (k) {
    var feats = contents[k];
    var shown = feats.slice(0, 8);
    html += "<div class='gc-row'><span class='gc-kind'>" + esc(k) +
      " (" + feats.length + ")</span><span class='gc-names'>";
    shown.forEach(function (f, i) {
      if (i) html += " · ";
      html += "<button type='button' class='gc-name' " +
        "data-gaz='" + esc(f.properties.name) + "'>" +
        esc(f.properties.name) + "</button>";
    });
    if (feats.length > shown.length) {
      html += " and " + (feats.length - shown.length) + " more";
    }
    html += "</span></div>";
  });
  return html + "</div>";
}

/* Mileage rounding (Paul, Nov 19, 2026 — the pins decide, §2.7):
   mileage figures round to the nearest whole mile, no decimals.
   A length under half a mile reads "<1", never "0 mi". Mile-marker
   numbers (MN-123.5) and T07 segment ranges are positions, not
   lengths, and are not passed through here. Sub-mile feature
   lengths (access lines, parcel trail-inside) keep their decimals
   and do not use this helper — rounding them to 0 would be false. */
function roundMi(x) {
  if (x == null || isNaN(+x)) return null;
  var r = Math.round(+x);
  return r < 1 ? "<1" : String(r);
}

function lengthText(r) {
  var t = r.length_mi != null ? roundMi(r.length_mi) + " mi" : null;
  if (t && r.tracker_length_mi != null &&
      r.tracker_length_mi !== r.length_mi) {
    t += " (tracker " + roundMi(r.tracker_length_mi) + ")";
  }
  return t;
}

/* Copy brief (§1.3): plain text from the record's real fields
   only; a line whose fields are empty is omitted, never padded. */
function sectionBrief(r) {
  var lines = [];
  var head = r.name + (r.tracker_section
    ? " (" + r.tracker_section + ")" : "") + " — Itasca Moraine Chapter";
  lines.push(head);
  var bits = [];
  var len = lengthText(r);
  if (len) bits.push("Length " + len);
  if (r.nct_mile_start != null && r.nct_mile_end != null) {
    bits.push("Chapter tracker miles " + roundMi(r.nct_mile_start) + "–" +
      roundMi(r.nct_mile_end));
  }
  if (r.from_west_mi != null) {
    bits.push(roundMi(r.from_west_mi) + " mi from the west end");
  }
  if (bits.length) lines.push(bits.join(" · "));
  var crew = [];
  if (r.adopter_display && r.adopter_display.length) {
    crew.push("Adopted by " + r.adopter_display.join(", "));
  }
  if (r.sawyer_display && r.sawyer_display.length) {
    crew.push("Sawyer " + r.sawyer_display.join(", "));
  }
  if (crew.length) lines.push(crew.join(" · "));
  if (r.help_requested != null && r.help_requested !== "") {
    lines.push("Help requested: " + String(r.help_requested));
  }
  if (r.access_at_start != null || r.access_at_end != null) {
    lines.push("Access: crossing " +
      (r.access_at_start ? "recorded" : "not recorded") +
      " at the west end; crossing " +
      (r.access_at_end ? "recorded" : "not recorded") +
      " at the east end.");
  }
  if (gazFeatures) {
    var contents = gazContents(r.name);
    var kinds = CONTENTS_KIND_ORDER.filter(function (k) {
      return contents[k] && contents[k].length;
    });
    Object.keys(contents).forEach(function (k) {
      if (kinds.indexOf(k) < 0 && contents[k].length) kinds.push(k);
    });
    if (kinds.length) {
      lines.push("What's here: " + kinds.map(function (k) {
        return k + " (" + contents[k].length + ")";
      }).join(", "));
    }
  }
  if (r.description) { lines.push(""); lines.push(r.description); }
  lines.push("");
  lines.push("From the NCTA Minnesota Map.");
  return lines.join("\n");
}

/* Copy the story (§2): the gap's brief — the recruiting text,
   assembled from the gap feature's real fields, ending on the
   header spec's ask, verbatim. */
function gapBrief(p) {
  var lines = [];
  lines.push("The chapter's one unadopted stretch: " + p.gap_id +
    " — " + p.length_mi + " mi at the west end");
  lines.push("of the Itasca Moraine Chapter line, in " +
    p.land_context + ".");
  lines.push("");
  lines.push("West end: " + gapEndAccess(p, "start"));
  lines.push("East end: " + gapEndAccess(p, "end"));
  var crossings = (p.crossings || []).map(function (c) {
    return c.label + (c.dist_mi != null ? " (" + c.dist_mi + " mi in)" : "");
  });
  if (crossings.length) {
    lines.push("Trails crossing it: " + crossings.join("; "));
  }
  lines.push("");
  lines.push("It needs an adopter.");
  return lines.join("\n");
}

/* One shared copy routine (§1.2): clipboard first; on failure the
   brief lands in a temporary selected textarea for manual copy —
   never a silent no-op. The button reads "Copied" for two
   seconds, then reverts. */
function copyBriefText(text, btn) {
  function done() {
    if (!btn) return;
    var orig = btn.getAttribute("data-label") || btn.textContent;
    btn.setAttribute("data-label", orig);
    btn.textContent = "Copied";
    window.setTimeout(function () { btn.textContent = orig; }, 2000);
  }
  function fallback() {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "8px";
    ta.style.bottom = "8px";
    ta.style.zIndex = "3000";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    window.setTimeout(function () { ta.remove(); }, 8000);
    done();
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, fallback);
  } else {
    fallback();
  }
}

/* NCTA map-sheet line (Phase 3, Nov 11, 2026): the section's
   official sheet(s) in the NCTA Minnesota map series, computed by
   line-vs-sheet-frame intersection (scripts live in
   working/ncta-sheets/; the mapping rides the section records as
   ncta_sheets). Each sheet id links the series PDF at the sheet's
   own page — in the 3/16/2026 edition PDF page N is sheet MN-0NN.
   The printed mile ranges are the NCTA reckoning from the sheets
   themselves, never the chapter tracker miles. */
var NCTA_SHEET_PDF = "https://northcountrytrail.org/maps/mn_map_series.pdf";
var NCTA_SHEET_MILES = {
  "MN-023": "MN-121\u2013127", "MN-024": "MN-127\u2013133",
  "MN-025": "MN-134\u2013140", "MN-026": "MN-140\u2013146",
  "MN-027": "MN-146\u2013152", "MN-028": "MN-152\u2013157",
  "MN-029": "MN-157\u2013162", "MN-030": "MN-162\u2013167",
  "MN-031": "MN-168\u2013172", "MN-032": "MN-172\u2013176",
  "MN-033": "MN-177\u2013183", "MN-034": "MN-183\u2013189",
  "MN-035": "MN-189\u2013195", "MN-036": "MN-195\u2013202",
  "MN-037": "MN-198\u2013204", "MN-038": "MN-205\u2013210",
  "MN-039": "MN-210\u2013216", "MN-040": "MN-217\u2013223",
  "MN-041": "MN-224\u2013229", "MN-042": "MN-230\u2013234",
  "MN-043": "MN-234\u2013239", "MN-044": "MN-239\u2013246",
};
function nctaSheetLine(ids) {
  if (!ids || !ids.length) return "";
  var links = ids.map(function (sid) {
    var page = parseInt(sid.slice(3), 10);
    var miles = NCTA_SHEET_MILES[sid];
    return "<a href='" + NCTA_SHEET_PDF + "#page=" + page +
      "' target='_blank' rel='noopener'>" + esc(sid) + "</a>" +
      (miles ? " <span class='muted'>(" + miles + ")</span>" : "");
  });
  return "<p class='insp-crew'>Official NCTA sheet" +
    (ids.length > 1 ? "s" : "") + ": " + links.join(", ") +
    " <span class='muted'>(PDF)</span></p>";
}

function sectionInspectorHtml(item) {
  var r = sectionRecord(item);
  var idx = walkItems.indexOf(item);
  var adopted = !!r.has_adopter;
  var html = "<div class='insp-sheet'>";
  html += "<div class='insp-head'><span class='insp-title'>" +
    (esc(r.name) || "Section") + "</span>";
  if (r.tracker_section) {
    html += "<span class='insp-code'>" + esc(r.tracker_section) + "</span>";
  }
  /* Adopted wears the soft green tint (§1.1) — it is the normal,
     good state; red stays the colour of exception, spent once. */
  html += "<span class='insp-pill " +
    (adopted ? "adopted soft" : "unadopted") +
    "'>" + (adopted ? "Adopted" : "Not adopted") + "</span>";
  html += "<button type='button' class='insp-close' id='insp-close' " +
    "aria-label='Clear selection'>×</button></div>";
  html += inspectorActions(idx, false);
  html += "<div class='insp-body'>";
  html += positionLine(r);
  /* Key strip (§1.1/§3): three cells — Length, Chapter tracker
     miles, Adopted by. Sawyer and map refs ride the crew line. */
  var ks = "";
  var len = lengthText(r);
  if (len) {
    var lenHtml = esc(len);
    if (r.tracker_length_mi != null &&
        r.tracker_length_mi !== r.length_mi) {
      lenHtml = esc(roundMi(r.length_mi) + " mi") +
        " <span class='muted'>(tracker " + roundMi(r.tracker_length_mi) +
        ")</span>";
    }
    ks += "<div><div class='ks-label'>Length</div>" +
      "<div class='ks-value'>" + lenHtml + "</div></div>";
  }
  if (r.nct_mile_start != null && r.nct_mile_end != null) {
    ks += "<div><div class='ks-label'>Chapter tracker miles</div>" +
      "<div class='ks-value'>" + roundMi(r.nct_mile_start) + "–" +
      roundMi(r.nct_mile_end) + "</div></div>";
  }
  if (r.adopter_display && r.adopter_display.length) {
    ks += "<div><div class='ks-label'>Adopted by</div>" +
      "<div class='ks-value'>" +
      esc(r.adopter_display.join(", ")) + "</div></div>";
  }
  if (ks) html += "<div class='insp-keystrip'>" + ks + "</div>";
  var crew = "";
  if (r.sawyer_display && r.sawyer_display.length) {
    crew = "Sawyer: <span class='crew-names'>" +
      esc(r.sawyer_display.join(", ")) + "</span>";
  }
  if (r.map_refs && r.map_refs.length) {
    crew += (crew ? " · " : "") + "Map " +
      esc(r.map_refs.join(", "));
  }
  if (crew) html += "<p class='insp-crew'>" + crew + "</p>";
  html += nctaSheetLine(r.ncta_sheets);
  /* Ask band (§1.5): the tracker value verbatim, red spent on the
     label only, one honest action — the same Copy brief. */
  if (r.help_requested != null && r.help_requested !== "") {
    var hv = String(r.help_requested);
    var sentence = /[a-z]/i.test(hv) && hv.trim().indexOf(" ") >= 0;
    html += "<div class='insp-ask'><div class='ask-label'>" +
      "Help requested</div><div class='ask-value" +
      (sentence ? " prose" : "") + "'>" + esc(hv) + "</div>" +
      "<button type='button' class='ask-copy' id='insp-ask-copy'>" +
      "Copy a brief for the crew</button></div>";
  }
  html += accessStripHtml(endAccessText(r.access_at_start),
    endAccessText(r.access_at_end), r.both_ends_access === false);
  if (r.description) {
    var long = String(r.description).length > 160;
    html += "<p class='insp-desc" + (long ? " clamped" : "") +
      "' id='insp-desc'>" + esc(r.description) + "</p>";
    if (long) {
      html += "<button type='button' class='insp-more' " +
        "id='insp-more'>More</button>";
    }
  }
  html += contentsHtml(item.name);
  /* Record details (§3): only what the hierarchy demotes here. */
  var rows = "";
  rows += inspRow("Land", r.land_context);
  rows += inspRow("2026 maintenance", r.maintenance_2026);
  if (r.comments) rows += inspRow("Tracker comments", r.comments);
  else if (r.comments_dropped) {
    rows += inspRow("Tracker comments",
      "Withheld from the public map");
  }
  if (rows) {
    html += "<details class='insp-details'><summary>Record " +
      "details</summary><div class='insp-rows'>" + rows +
      "</div></details>";
  }
  html += printNoteHtml();
  html += "</div>" + inspProv() + "</div>";
  html += popDataLink("trail-assets");
  return html;
}

/* R7: the Winter print note — the old standalone Winter
   checkbox is gone (Winter is a Background choice now); when
   the Winter background is active, the handout says so. */
function printNoteHtml() {
  var note = "Maintenance notes and tracker comments are in the " +
    "chapter adoption tracker.";
  if (winterMode) {
    note += " Snowmobile trails are shown — winter background.";
  }
  return "<p class='insp-print-note'>" + note + "</p>";
}

function gapInspectorHtml(item) {
  var p = item.feature.properties || {};
  var gz = gazSectionRecord(p.gap_id) || {};
  var idx = walkItems.indexOf(item);
  var html = "<div class='insp-sheet is-gap'>";
  html += "<div class='insp-head'><span class='insp-title'>" +
    (esc(p.gap_id) || "Gap") + "</span>" +
    "<span class='insp-pill unadopted'>Not adopted</span>" +
    "<button type='button' class='insp-close' id='insp-close' " +
    "aria-label='Clear selection'>×</button></div>";
  html += inspectorActions(idx, true);
  html += "<div class='insp-body'>";
  html += "<div class='insp-standing'><strong>No adopter — this is " +
    "the chapter's recruiting gap.</strong></div>" +
    "<p class='insp-ask-print'>It needs an adopter.</p>";
  html += positionLine(gz);
  var ks = "";
  if (p.length_mi != null) {
    ks += "<div><div class='ks-label'>Length</div>" +
      "<div class='ks-value'>" + p.length_mi + " mi</div></div>";
  }
  if (p.land_context) {
    ks += "<div><div class='ks-label'>Land</div>" +
      "<div class='ks-value'>" + esc(p.land_context) + "</div></div>";
  }
  if (ks) html += "<div class='insp-keystrip'>" + ks + "</div>";
  html += nctaSheetLine(p.ncta_sheets);
  /* Getting in — named, because the gap's data is named (§2). */
  html += accessStripHtml(gapEndAccess(p, "start"),
    gapEndAccess(p, "end"), false);
  if (p.name) html += "<p class='insp-desc'>" + esc(p.name) + "</p>";
  html += contentsHtml(p.gap_id);
  var rows = "";
  rows += inspRow("Type",
    p.trail_stat === "off-road" ? "Off-road trail" : p.trail_stat);
  rows += inspRow("Note", p.note);
  if (rows) {
    html += "<details class='insp-details'><summary>Gap " +
      "details</summary><div class='insp-rows'>" + rows +
      "</div></details>";
  }
  html += printNoteHtml();
  html += "</div>" + inspProv() + "</div>";
  return html;
}

function currentBrief() {
  if (!selection) return "";
  if (selection.type === "gap") {
    return gapBrief(selection.feature.properties || {});
  }
  return sectionBrief(sectionRecord(selection));
}

function wireInspector() {
  var close = document.getElementById("insp-close");
  if (close) close.addEventListener("click", clearSelection);
  var zoom = document.getElementById("insp-zoom");
  if (zoom) zoom.addEventListener("click", zoomToSelection);
  var prev = document.getElementById("insp-prev");
  if (prev) prev.addEventListener("click", function () { selectStep(-1); });
  var next = document.getElementById("insp-next");
  if (next) next.addEventListener("click", function () { selectStep(1); });
  var copy = document.getElementById("insp-copy");
  if (copy) copy.addEventListener("click", function () {
    copyBriefText(currentBrief(), copy);
  });
  var askCopy = document.getElementById("insp-ask-copy");
  if (askCopy) askCopy.addEventListener("click", function () {
    copyBriefText(currentBrief(), askCopy);
  });
  var print = document.getElementById("insp-print");
  if (print) print.addEventListener("click", function () {
    window.print();
  });
  var more = document.getElementById("insp-more");
  if (more) more.addEventListener("click", function () {
    var d = document.getElementById("insp-desc");
    if (!d) return;
    var clamped = d.classList.toggle("clamped");
    more.textContent = clamped ? "More" : "Less";
  });
  /* What's-here name buttons: the gazSelect() path, exactly what
     choosing the feature in Find performs (§1.6). The section
     selection is untouched. */
  var names = document.querySelectorAll("#inspector .gc-name");
  names.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var f = gazFeatureByName(btn.getAttribute("data-gaz"));
      if (f) gazSelect(f);
    });
  });
}

/* ←/→ walk the trail while the inspector (or a control inside it)
   has focus; the Find input keeps its own arrow behaviour because
   focus is in the panel's other subtree there. */
(function inspectorKeys() {
  var el = document.getElementById("inspector");
  if (!el) return;
  el.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft") { e.preventDefault(); selectStep(-1); }
    if (e.key === "ArrowRight") { e.preventDefault(); selectStep(1); }
    if (e.key === "Escape") { clearSelection(); }
  });
})();

/* ----------------------------------------------------- hover chip
   Hover chip (Nov 11 redesign — docs/design-notes-2026-11-11-
   hover-chip.md): a 300 ms dwell raises a small static chip that
   IDENTIFIES and TRIAGES — head row (display name + status pill),
   identity line, one facts row of nowrap tokens. Facts and status
   come from the stretch feature's own properties, fixed at hover
   time; the tracker description and the help FLAG (never its
   value) ride the gazetteer merge the inspector uses, read once
   at arm time. It never follows the cursor, carries no action,
   and stays pointer-events:none. Touch (coarse pointer) never
   sees it. */
var chipTimer = null;
var chipTip = null;
var chipLayer = null;

/* Facts tokens for the section/gap chip: an array of short
   strings, each rendered nowrap — length, chainage span (the
   map's own ruler, one decimal), the official NCTA sheet(s),
   and the section's last-work note (the sanitized 2026
   maintenance note build_gazetteer.py stamps onto the stretch
   feature). Any token whose fields are absent is omitted.
   Stretch properties only. The access verdict left the chip on
   Paul's order (Nov 11, 2026); access still lives on the click
   record, and the access properties stay in the data. */
function chipSheetToken(p) {
  var s = p.ncta_sheets;
  if (!s || !s.length) return null;
  return (s.length === 1 ? "Sheet " : "Sheets ") + s.join(" + ");
}

/* The last-work note rides as ONE nowrap token, so a long note
   is cut at a word boundary past CHIP_NOTE_MAX chars, with an
   ellipsis; trailing glue (a dangling "Test" from a cut
   "Test adopter N", "&", small words, punctuation) is trimmed
   so the cut never strands a fragment. The full note stays on
   the click record. */
var CHIP_NOTE_MAX = 40;
function chipNoteToken(p) {
  var n = p.maintenance_2026;
  if (!n) return null;
  n = String(n).trim();
  if (!n) return null;
  if (n.length <= CHIP_NOTE_MAX) return n;
  var cut = n.slice(0, CHIP_NOTE_MAX);
  var sp = cut.lastIndexOf(" ");
  if (sp > 0) cut = cut.slice(0, sp);
  cut = cut.replace(/(\s+(Test|&|and|the|a))+$/, "");
  cut = cut.replace(/[\s;:,.-]+$/, "");
  if (!cut) cut = n.slice(0, CHIP_NOTE_MAX);
  return cut + "…";
}

function chipFactTokens(p, isGap) {
  var toks = [];
  if (p.length_mi != null) toks.push(roundMi(p.length_mi) + " mi");
  if (isGap) {
    toks.push("the chapter's recruiting gap");
    var gSheet = chipSheetToken(p);
    if (gSheet) toks.push(gSheet);
    return toks;
  }
  if (p.chainage_start_mi != null && p.chainage_end_mi != null) {
    toks.push("mi " + p.chainage_start_mi.toFixed(1) + "–" +
      p.chainage_end_mi.toFixed(1));
  }
  var sheet = chipSheetToken(p);
  if (sheet) toks.push(sheet);
  var note = chipNoteToken(p);
  if (note) toks.push(note);
  return toks;
}

function chipFactsHtml(toks) {
  if (!toks.length) return "";
  return "<span class='hc-facts'>" + toks.map(function (t) {
    return "<span class='hc-fact'>" + esc(t) + "</span>";
  }).join(" · ") + "</span>";
}

/* Status pill for the chip's head row — same vocabulary and
   colours as the inspector's .insp-pill (shared .status-pill
   base in style.css). Help outranks adopted: a section that is
   held AND asking shows the ask. */
function chipPillHtml(help, adopted, isGap) {
  if (isGap) {
    return "<span class='status-pill unadopted'>Not adopted</span>";
  }
  if (help) return "<span class='status-pill help'>Help requested</span>";
  if (adopted) {
    return "<span class='status-pill adopted soft'>Adopted</span>";
  }
  return "<span class='status-pill unadopted'>Not adopted</span>";
}

function armChip(layer, feature, latlng, place) {
  if (COARSE_POINTER) return;
  disarmChip();
  if (layer.setStyle && layer._walkItem &&
      layer._walkItem.type === "section") {
    layer.setStyle(STRETCH_HOVER_STYLE);
  }
  chipLayer = layer;
  chipTimer = window.setTimeout(function () {
    chipTimer = null;
    var p = feature.properties || {};
    var isGap = !p.tracker_section && !!p.gap_id;
    var title = isGap ? (p.gap_id || "Gap") : (p.name || "Section");
    var sub = null, pill;
    if (isGap) {
      sub = p.land_context || null;
      pill = chipPillHtml(false, false, true);
    } else {
      /* Description + help flag via the inspector's merge, read
         once, now. Before the gazetteer loads both are absent and
         the chip simply shows less — never anything false. */
      var rec = layer._walkItem ? sectionRecord(layer._walkItem) : {};
      sub = rec.description || null;
      var help = rec.help_requested != null &&
        rec.help_requested !== "";
      pill = chipPillHtml(help, !!p.has_adopter, false);
    }
    var html = "<span class='hc-head'><span class='hc-name'>" +
      (esc(title) || "") + "</span>" + pill + "</span>";
    if (sub) html += "<span class='hc-sub'>" + esc(sub) + "</span>";
    html += chipFactsHtml(chipFactTokens(p, isGap));
    chipTip = L.tooltip({
      direction: place.direction, offset: place.offset,
      className: "hover-chip", opacity: 1,
    }).setLatLng(latlng).setContent(html);
    map.openTooltip(chipTip);
  }, 300);
}

function disarmChip() {
  if (chipTimer) { window.clearTimeout(chipTimer); chipTimer = null; }
  if (chipLayer && chipLayer.setStyle && chipLayer._walkItem &&
      chipLayer._walkItem.type === "section") {
    chipLayer.setStyle(stretchStyle());
  }
  chipLayer = null;
}

function closeChip() {
  disarmChip();
  if (chipTip) { map.closeTooltip(chipTip); chipTip = null; }
}
map.on("movestart zoomstart", closeChip);

/* §2.13: the context lines (roads, non-road access) get the same
   300 ms dwell chip as the sections — name + class, plus the
   corridor note for clipped features — because at hairline
   weights the popups are hard to discover. Same machinery, same
   rules: static chip, never follows the cursor, no chips on
   coarse pointers. */
function armContextChip(layer, feature, latlng, kind) {
  if (COARSE_POINTER) return;
  disarmChip();
  chipLayer = layer;
  chipTimer = window.setTimeout(function () {
    chipTimer = null;
    var p = feature.properties || {};
    var title, klass;
    if (kind === "road") {
      var rs = ROAD_CLASS_STYLES[p.road_class];
      title = p.name || (rs ? rs.label : "Road");
      klass = rs ? rs.label : null;
    } else {
      var as = ACCESS_STYLES[p.source_type];
      title = p.name || (as ? as.label : "Access line");
      klass = as ? as.label : null;
    }
    var bits = [];
    if (klass && klass !== title) bits.push(klass);
    if (p.cut) bits.push("continues beyond the corridor");
    if (p.connector) bits.push("connector — kept whole");
    /* Content unchanged (Nov 10 §7 ruled it right); only the
       Nov 11 geometry applies — head-row name, token facts, and
       the hint line is gone with the section chip's. */
    var html = "<span class='hc-head'><span class='hc-name'>" +
      (esc(title) || "") + "</span></span>";
    html += chipFactsHtml(bits);
    chipTip = L.tooltip({
      direction: "top", offset: [0, -8],
      className: "hover-chip", opacity: 1,
    }).setLatLng(latlng).setContent(html);
    map.openTooltip(chipTip);
  }, 300);
}

function wireContextHover(l, f, kind) {
  l.on("mouseover", function (e) {
    armContextChip(l, f, e.latlng, kind);
  });
  l.on("mouseout", closeChip);
}

/* §2.14: asset pins get the same 300 ms dwell chip as the
   sections and context lines (Paul, Nov 11, 2026 — "not seeing
   bubbles when I mouse over the points"): serial + type in the
   head row, condition / section / chainage / photo count as
   facts. Same machinery, same rules: static chip, never follows
   the cursor, no chips on coarse pointers. The chip binds to the
   pin's interactive child layer(s) — a graded pin is a
   layerGroup whose rings are interactive:false, so the mouseover
   is wired on every child and only the dot fires. */
function armAssetChip(layer, feature, latlng) {
  if (COARSE_POINTER) return;
  disarmChip();
  chipLayer = layer;
  chipTimer = window.setTimeout(function () {
    chipTimer = null;
    var p = feature.properties || {};
    var title = p.serial ? p.serial + " — " + assetTypeName(p.type)
                         : assetTypeName(p.type);
    var bits = [];
    if (p.condition) {
      bits.push(p.condition.charAt(0).toUpperCase() +
        p.condition.slice(1) + " condition");
    }
    if (p.section) bits.push(p.section);
    if (p.chainage_mi != null) bits.push("mi " + p.chainage_mi);
    var n = (p.photos && p.photos.length) || 0;
    if (n > 1) bits.push(n + " photos");
    var html = "<span class='hc-head'><span class='hc-name'>" +
      esc(title) + "</span></span>";
    html += chipFactsHtml(bits);
    chipTip = L.tooltip({
      direction: "top", offset: [0, -8],
      className: "hover-chip", opacity: 1,
    }).setLatLng(latlng).setContent(html);
    map.openTooltip(chipTip);
  }, 300);
}

function wireAssetHover(l, f) {
  if (COARSE_POINTER) return;
  var layers = l.getLayers ? l.getLayers() : [l];
  layers.forEach(function (child) {
    child.on("mouseover", function (e) {
      armAssetChip(l, f, e.latlng);
    });
    child.on("mouseout", closeChip);
  });
}

/* ------------------------------------------------------------ layers */
/* Each layer: file under data/, builder, default-on flag, panel
   group (Chapter / Context), and the swatch its toggle wears —
   legend swatches are generated from these same style constants
   (DESIGN Larger Move 7: hand-copied legend strings drifted in v3;
   generated ones cannot). Files are fetched lazily on first
   enable. `missingOk` layers (assets) quietly show empty when
   their file is absent. */

function swatchFor(def) {
  var s = def.swatch;
  if (!s) return "";
  if (s.kind === "bar") {
    return "<span class='tog-swatch-bar' style='background:" +
      s.color + "'></span>";
  }
  if (s.kind === "pin") {
    return "<span class='tog-swatch-pin' style='background:" +
      s.color + "'></span>";
  }
  if (s.kind === "fill") {
    return "<span class='tog-swatch-fill' style='background:" +
      s.color + ";border-color:" + (s.border || s.color) +
      (s.opacity != null ? ";opacity:" + s.opacity : "") +
      "'></span>";
  }
  if (s.kind === "alert") {
    return "<span class='tog-swatch-alert' style='background:" +
      s.color + "'></span>";
  }
  if (s.kind === "chapter") {
    return "<span class='tog-swatch-chapter' style='background:" +
      s.color + "'></span>";
  }
  return "<span class='tog-swatch-line" + (s.dashed ? " dashed" : "") +
    "' style='border-top-color:" + s.color + "'></span>";
}

var gapLabelGroupRef = null;

/* Canopy height hover readout (Paul, Nov 12, 2026): hovering
   the Tree height overlay reads the height band under the
   cursor. The canopy-height tiles colour each pixel with one of
   six flat 5 m bands (scripts/build_lidar_trio.py CANOPY_BANDS,
   viridis — Nov 13, 2026 redesign; the smooth green ramp was too
   subtle to read), so the readout samples the tile pixel and
   reports the band it falls in. Tiles are same-origin, so canvas
   readback is allowed. A transparent pixel means outside the
   corridor (no data). */
var CANOPY_BANDS = [  /* {lo m, hi m (null = open), label, [r,g,b]}
   Must agree exactly with CANOPY_BANDS in
   scripts/build_lidar_trio.py — same six colours, same order. */
  { lo: 0, hi: 5, label: "0–5 m", rgb: [72, 36, 117] },
  { lo: 5, hi: 10, label: "5–10 m", rgb: [53, 95, 141] },
  { lo: 10, hi: 15, label: "10–15 m", rgb: [33, 145, 140] },
  { lo: 15, hi: 20, label: "15–20 m", rgb: [68, 191, 112] },
  { lo: 20, hi: 25, label: "20–25 m", rgb: [189, 223, 38] },
  { lo: 25, hi: null, label: "25+ m", rgb: [253, 231, 37] },
];
function canopyHeightFromRGB(r, g, b) {
  /* Nearest band colour; returns the band label ("10–15 m").
     Tile resampling at low zoom blends band edges, so the match
     is nearest, not exact — the band is still the right one
     except within a pixel of a boundary. */
  var best = 0, bestD = Infinity;
  for (var i = 0; i < CANOPY_BANDS.length; i++) {
    var c = CANOPY_BANDS[i].rgb;
    var dr = c[0] - r, dg = c[1] - g, db = c[2] - b;
    var d = dr * dr + dg * dg + db * db;
    if (d < bestD) { bestD = d; best = i; }
  }
  return CANOPY_BANDS[best].label;
}
/* One cached tile: the tile the cursor is over, drawn to an
   offscreen canvas so a pixel read is cheap. Reloaded only
   when the cursor crosses into another tile. */
var canopyTileCache = { key: null, canvas: null, loaded: false };
var canopyReadoutEl = null;
var canopyLastLatLng = null;
function canopyTileXY(latlng, z) {
  var n = Math.pow(2, z);
  var x = Math.floor((latlng.lng + 180) / 360 * n);
  var latRad = latlng.lat * Math.PI / 180;
  var y = Math.floor((1 - Math.log(Math.tan(latRad) +
    1 / Math.cos(latRad)) / Math.PI) / 2 * n);
  var fx = ((latlng.lng + 180) / 360 * n - x) * 256;
  var fy = ((1 - Math.log(Math.tan(latRad) +
    1 / Math.cos(latRad)) / Math.PI) / 2 * n - y) * 256;
  return { x: x, y: y,
           px: Math.max(0, Math.min(255, Math.floor(fx))),
           py: Math.max(0, Math.min(255, Math.floor(fy))) };
}
function canopyReadoutShow(latlng) {
  if (!canopyReadoutEl) return;
  var def = layerById("treeheight");
  if (!def || !def.layer || !map.hasLayer(def.layer)) {
    canopyReadoutEl.textContent =
      "Hover the canopy to read its height.";
    return;
  }
  var z = Math.min(map.getZoom(), 15);
  var t = canopyTileXY(latlng, z);
  var key = z + "/" + t.x + "/" + t.y;
  function readPixel() {
    if (!canopyTileCache.canvas) return;
    var ctx = canopyTileCache.canvas.getContext("2d");
    var d = ctx.getImageData(t.px, t.py, 1, 1).data;
    if (d[3] === 0) {
      canopyReadoutEl.textContent = "No canopy data here.";
      return;
    }
    var band = canopyHeightFromRGB(d[0], d[1], d[2]);
    canopyReadoutEl.textContent =
      "Canopy height here: " + band;
  }
  if (canopyTileCache.key === key && canopyTileCache.loaded) {
    readPixel();
    return;
  }
  if (canopyTileCache.key === key) return; /* tile still loading */
  canopyTileCache = { key: key, canvas: null, loaded: false };
  var img = new Image();
  img.onload = function () {
    if (canopyTileCache.key !== key) return;
    var c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    c.getContext("2d").drawImage(img, 0, 0);
    canopyTileCache.canvas = c;
    canopyTileCache.loaded = true;
    /* Re-read for wherever the cursor is now. */
    if (canopyLastLatLng) canopyReadoutShow(canopyLastLatLng);
  };
  img.onerror = function () {
    canopyTileCache = { key: null, canvas: null, loaded: false };
  };
  img.src = "tiles/canopy-height/" + key + ".png";
}
function wireCanopyHover() {
  map.on("mousemove", function (e) {
    canopyLastLatLng = e.latlng;
    canopyReadoutShow(e.latlng);
  });
  map.on("mouseout", function () {
    canopyLastLatLng = null;
    if (canopyReadoutEl) {
      canopyReadoutEl.textContent =
        "Hover the canopy to read its height.";
    }
  });
}
/* Tree height overlay (§7): one opacity for the canopy-height
   colour. Default 70% — at 100% the dark green swallows
   the amber sections and the orange pins. Present mode drops
   it to 60% (R4) and restores it on exit. */
var treeHeightOpacity = 0.70;
var treeHeightSlider = null;
var treeHeightOpacityEl = null;
function setTreeHeightOpacity(v) {
  treeHeightOpacity = v;
  mnCanopyHeight.setOpacity(v);
  if (treeHeightSlider) {
    treeHeightSlider.value = String(Math.round(v * 100));
  }
  if (treeHeightOpacityEl) {
    treeHeightOpacityEl.textContent =
      Math.round(v * 100) + "%";
  }
}

/* Height lines (§7): smoothed 5 m contours. Normal mode shows
   all five levels thin; Present mode shows only 10/20/25 m,
   thicker — the 5 m interval is unreadable from the back of a
   room. The layer only draws at z ≥ 12 (applyContoursGate).
   REMOVED Nov 13, 2026 (Paul: the contours were "absolutely
   useless") — the def below carries enabled: false; the
   functions stay so the layer can be restored by deleting
   that one line. */
var contoursLayerRef = null;
function contourStyle(f) {
  var level = (f.properties || {}).level;
  if (document.body.classList.contains("present")) {
    if (level === 5 || level === 15) return { opacity: 0, weight: 0 };
    return { color: "#8a6d1a", weight: 2.5, opacity: 0.8 };
  }
  return { color: "#8a6d1a", weight: 1, opacity: 0.55 };
}
function applyContoursGate() {
  var def = layerById("contours");
  if (!def || !def.layer) return;
  var show = def.box && def.box.checked && map.getZoom() >= 12;
  if (show) {
    if (!map.hasLayer(def.layer)) def.layer.addTo(map);
  } else {
    if (map.hasLayer(def.layer)) map.removeLayer(def.layer);
  }
}

/* Motorized trails (Paul, Nov 16, 2026): DNR OHV + snowmobile
   lines inside a 2-mile corridor around the FULL Minnesota NCT
   line, in the new "Other trails" group — so they cover the
   whole statewide trail west to the North Dakota border, not
   just the chapter working extent (the Nov 16 chapter-extent
   files stopped at lon -95.6, just east of Frazee). ATV 769
   segments / 184 GIS miles / 16 systems; dirt bike (OHM) 802 /
   190 miles / 14 systems; snowmobile 36 / 588 miles / 29
   systems. Popups mirror the buildout viewer's atvPopup /
   snowPopup rows, read off the raw DNR fields (the buildout
   normalizes these at build time; here they are read as stored).
   Vehicles wording is the buildout's: ATV-I, ATV-II, OHM, ORV.
   The OHV file is split by vehicle: a feature goes to the ATV
   file when atv_class_1 or atv_class_2 is 'X', and to the OHM
   file when off_highway_motorcycle is 'X' — a trail allowing
   both appears in both files, which is the honest reading of
   the DNR data. CORRECTION (Nov 16, statewide pull): the snow
   service's `miles` field IS the drawn segment's length — the
   earlier "published figure" reading was a clip artifact of the
   2-mi corridor pull (a clipped piece kept its whole-feature
   value). Statewide the field sums 23,152.50 mi against
   23,151.35 mi drawn, worst per-feature deviation 0.43 mi — so
   the snow popup now says "This segment", like the ATV and OHM
   popups. No
   Prospectors / Taconite / Ramstad systems fall inside the
   chapter extent, so the buildout's shared-use notes have
   nothing to attach to and are omitted — but Prospectors and
   the David Dill – Taconite State Trail DO appear in the
   statewide corridor files, and their popups carry no
   shared-use note either; that is a known gap, not an
   oversight. */
function atvVehicles(p) {
  var v = [];
  if (p.atv_class_1 === "X") v.push("ATV-I");
  if (p.atv_class_2 === "X") v.push("ATV-II");
  if (p.off_highway_motorcycle === "X") v.push("OHM");
  if (p.off_road_vehicle === "X") v.push("ORV");
  return v.length ? v.join(" ") : null;
}
function atvPopup(f) {
  var p = f.properties;
  var h = popKicker("ATV trail") + "<h3>ATV &mdash; " + esc(p.trail_name || "Trail") + "</h3>";
  h += kvTable([
    ["Segment", p.segment_name],
    ["Vehicles", atvVehicles(p)],
    ["Surface", p.surface_type],
    ["Funding", p.funding_type],
    ["This segment", p.miles != null
      ? p.miles + " mi (DNR service)" : null],
  ]);
  if (p.web_site) {
    h += "<div class='pop-actions'><a class='pop-link' href=\"" +
      esc(p.web_site) + "\" target=\"_blank\" rel=\"noopener\">" +
      "DNR trail page</a></div>";
  }
  h += "<p class='pop-note'>Minnesota DNR OHV Trails, 2026 season, " +
    "via the MnGeo FeatureServer. Full state — every DNR ATV " +
    "trail in Minnesota, not just the ones near the NCT.</p>";
  h += popDataLink("atv-trails");
  return h;
}
/* Proposed ATV trails (Paul, Nov 20, 2026): the ten measured
   proposals from the ATV GIS overlay (Nov 19-20) — 845.24 mi
   drawn, 102.14 mi inside 5 mi of the NCT, 10.44 mi within
   300 m, 11 crossings. Colors carry the measured verdict:
   red = crosses the NCT as drawn (Ice Cracking, Connect Four),
   gold = inside the 5-mi buffer but no crossing, slate = clear
   of the buffer. The near-buffer width is per-source: 300 m
   for schematic map-PDF extractions, 50 m for vector sources
   (Akeley). Popups name the status and the caveats; nothing
   here is a designated trail. */
function atvProposalPopup(f) {
  var p = f.properties || {};
  var cls = p.class === "conflict" ? " — crosses the NCT"
    : p.class === "in-buffer" ? " — inside 5 mi, no crossing"
    : " — clear of the NCT";
  var h = popKicker("Proposed ATV trail" + cls) + "<h3>" +
    esc(p.name || "Proposed ATV trail") + "</h3>";
  h += kvTable([
    ["Status", p.status],
    ["County", p.county],
    ["Drawn", p.drawn_mi != null ? p.drawn_mi + " mi as drawn" : null],
    ["Within 5 mi of NCT", p.within5_mi != null ? p.within5_mi + " mi" : null],
    ["Within " + (p.near_buffer_m != null ? p.near_buffer_m : 300) + " m of NCT",
      p.near_mi != null ? p.near_mi + " mi" : null],
    ["Crossings of the NCT", p.crossings != null
      ? (p.crossings === 0 ? "0 — none as drawn"
        : p.crossings + (p.crossings === 1 ? " crossing" : " crossings")) : null],
    ["Reroute: within 5 mi", p.reroute_within5_mi > 0 ? p.reroute_within5_mi + " mi" : null],
  ]);
  if (p.note) h += "<p class='pop-note'>" + esc(p.note) + "</p>";
  h += "<p class='pop-note'>Measured against the NCT line " +
    "Nov 19–20, 2026 (ATV GIS overlay). Lines drawn from DNR " +
    "map PDFs — schematic, ±300 m digitizing tolerance — or " +
    "vector sources where stated. A proposed route, not a " +
    "designated trail.</p>";
  h += popDataLink("atv-proposals");
  return h;
}
function atvCrossingPopup(f) {
  var p = f.properties || {};
  var c = f.geometry && f.geometry.coordinates;
  var h = popKicker("Proposed ATV crossing — " + (p.ref || "NCT")) +
    "<h3>" + esc(p.proposal || "Proposed ATV trail") + "</h3>";
  h += kvTable([
    ["County", p.county],
    ["Crosses", p.ref],
    ["Location", c ? c[1].toFixed(4) + ", " + c[0].toFixed(4) : null],
  ]);
  if (p.note) h += "<p class='pop-note'>" + esc(p.note) + "</p>";
  h += "<p class='pop-note'>One of 11 measured crossings of " +
    "the NCT by proposed ATV trails (10 Ice Cracking, 1 Connect " +
    "Four), Nov 19–20, 2026.</p>";
  h += popDataLink("atv-proposals");
  return h;
}
function ohmPopup(f) {
  var p = f.properties;
  var h = popKicker("Dirt bike trail") + "<h3>Dirt bike &mdash; " + esc(p.trail_name || "Trail") +
    "</h3>";
  h += kvTable([
    ["Segment", p.segment_name],
    ["Vehicles", atvVehicles(p)],
    ["Surface", p.surface_type],
    ["Funding", p.funding_type],
    ["This segment", p.miles != null
      ? p.miles + " mi (DNR service)" : null],
  ]);
  if (p.web_site) {
    h += "<div class='pop-actions'><a class='pop-link' href=\"" +
      esc(p.web_site) + "\" target=\"_blank\" rel=\"noopener\">" +
      "DNR trail page</a></div>";
  }
  h += "<p class='pop-note'>Minnesota DNR OHV Trails (dirt bike / " +
    "off-highway motorcycle), 2026 season, via the MnGeo " +
    "FeatureServer. Full state — every DNR dirt-bike trail in " +
    "Minnesota. A trail that also allows ATVs appears on the " +
    "ATV layer too.</p>";
  h += popDataLink("dirt-bike-trails");
  return h;
}
function snowPopup(f) {
  var p = f.properties;
  var h = popKicker("Snowmobile trail") + "<h3>Snowmobile &mdash; " + esc(p.trail_name || "Trail") +
    "</h3>";
  h += kvTable([
    ["Segment", p.segment_name],
    ["Maintained by", p.maint_by],
    ["Owner", p.owner_type],
    ["Trail no.", p.trail_num != null ? String(p.trail_num) : null],
    ["Stud restriction", p.stud_restr],
    ["This segment", p.miles != null
      ? p.miles + " mi (DNR service)" : null],
  ]);
  h += "<p class='pop-note'>Minnesota DNR Snowmobile Trails, " +
    "full state, via the MnGeo FeatureServer. Groomed corridors " +
    "run 20&ndash;26 ft wide (32&ndash;36 ft at crossings), " +
    "groomers up to 17,000 lb.</p>";
  h += popDataLink("snowmobile-trails");
  return h;
}
/* Bike trails (Paul, Nov 18, 2026): DNR state trails with
   use_bike = 1, FULL STATE — 364 features, 649.80 GIS miles,
   29 named trails — plus the Mesabi Trail from OpenStreetMap
   (73 way features, 96.15 GIS miles; the Mesabi is not in the
   DNR service and no authoritative GIS for it is reachable
   here, so its geometry is community-mapped and labeled as
   such). The DNR fields are read as stored, like the
   motorized popups. Surface comes from `surfacetyp` on DNR
   features and `surface` on OSM features. The `lengthmile`
   row is the DNR service's figure for the segment; field and
   drawn miles agree to 0.01 mi statewide. */
function bikeUses(p) {
  var v = [];
  if (p.use_bike === 1) v.push("Bike");
  if (p.use_mntbik === 1) v.push("Mountain bike");
  if (p.use_inline === 1) v.push("Inline skating");
  if (p.use_hike === 1 || p.use_hiking === 1) v.push("Hiking");
  return v.length ? v.join(", ") : null;
}
function bikePopup(f) {
  var p = f.properties;
  /* The DNR service stores a missing string as a single space;
     trim it to null so kvTable skips the row instead of showing
     an empty one. */
  function s(v) {
    var t = (v == null ? "" : String(v)).trim();
    return t === "" ? null : t;
  }
  var h = popKicker("Bike trail") + "<h3>Bike &mdash; " + esc(p.trail_name || "Trail") + "</h3>";
  h += kvTable([
    ["Surface", s(p.surfacetyp || p.surface)],
    ["Width", s(p.width)],
    ["Uses", bikeUses(p)],
    ["This segment", p.lengthmile != null
      ? roundMi(p.lengthmile) + " mi (DNR service)" : null],
  ]);
  if (p.kind === "mesabi-osm") {
    h += "<p><a href=\"https://mesabitrail.com/\" target=\"_blank\" " +
      "rel=\"noopener\">Mesabi Trail</a> &mdash; Grand Rapids to " +
      "Ely, paved, 10 ft wide. A Wheel Pass is required " +
      "($10 / 3 days, $20 / year).</p>";
    h += "<p class='pop-note'>Mesabi Trail geometry is from " +
      "OpenStreetMap (community-mapped ways named \"Mesabi " +
      "Trail\"), not the trail authority: the St. Louis &amp; " +
      "Lake Counties Regional Railroad Authority publishes a " +
      "paper/PDF map only, and MnDOT's statewide bikeways " +
      "service is blocked from here. 96.15 GIS miles drawn " +
      "against ~126 miles published finished — on-road and " +
      "shared sections carried under road names are not in " +
      "this file.</p>";
  } else {
    h += "<p class='pop-note'>Minnesota DNR State Trails " +
      "(use_bike = 1), full state, via the MnGeo " +
      "FeatureServer. Paved multi-use state trails that allow " +
      "biking — Paul Bunyan, Heartland, David Dill&ndash;" +
      "Taconite, Gitchi-Gami and 25 more.</p>";
  }
  h += popDataLink("bike-trails");
  return h;
}
function shtPopup(f) {
  var p = f.properties;
  var h = popKicker("Superior Hiking Trail") + "<h3>Superior Hiking Trail</h3>";
  h += kvTable([
    ["This segment", p.lengthmile != null
      ? roundMi(p.lengthmile) + " mi (DNR service)" : null],
  ]);
  h += "<p class='pop-note'>This layer shows the 208 miles of the " +
    "~310-mile trail that lie inside Minnesota state parks, as " +
    "carried in the DNR state park trails service — the rest of " +
    "the trail is not in that service. It meets the North " +
    "Country Trail only at its northern terminus, at the " +
    "270&deg; Overlook near Grand Portage.</p>";
  h += popDataLink("sht");
  return h;
}
/* Inventoried trail (Paul, Nov 18, 2026): the trail that has
   been inventoried — a concatenation of the GPS tracks walked
   while inventorying, not the published trail line. Only the
   ground actually walked is drawn. Nov 11, 2026: 1,038 points,
   6.42 mi. Nov 18, 2026: 729 points, 4.50 mi, car tail cut
   (the tracker stayed on for the drive home; 323 points /
   5.22 mi removed). New tracks are appended as new lines in
   data/inventoried-trail.geojson. */
function inventoriedPopup(f) {
  var p = f.properties;
  var h = popKicker("Inventoried trail") + "<h3>Inventoried trail</h3>";
  var walked = "";
  if (p.total_miles != null) walked += roundMi(p.total_miles) + " mi";
  if (p.total_points != null) {
    walked += (walked ? " · " : "") + p.total_points + " GPS points";
  }
  var rows = [["Walked so far", walked || null]];
  (p.sources || []).forEach(function (s) {
    rows.push([s.date, s.miles + " mi · " + s.points + " points" +
      (s.chopped ? " · car tail cut" : "")]);
  });
  h += kvTable(rows);
  h += "<p class='pop-note'>The ground actually walked while " +
    "inventorying the trail — not the published trail line. " +
    "The Nov 18 car tail (driving, tracker left on) was cut " +
    "before this layer was built.</p>";
  h += popDataLink("inventoried-trail");
  return h;
}
/* TrailNFS names arrive ALL-CAPS ("CARIBOU ROCK", "BRT-SOCK LAKE
   CAMPSITE"). Display them title-cased, keeping the acronyms BRT
   and ATV uppercase. */
function trailName(raw) {
  if (!raw) return "Trail";
  var keep = { "BRT": 1, "ATV": 1 };
  return raw.split(/([ \/\\-])/).map(function (part) {
    if (/^[ \/\\-]$/.test(part)) return part;
    var up = part.toUpperCase();
    if (keep[up]) return up;
    return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
  }).join("");
}
function brtPopup(f) {
  var p = f.properties;
  var h = popKicker("Border Route Trail") + "<h3>Border Route Trail</h3>";
  h += kvTable([
    ["This segment", p.gis_miles != null
      ? p.gis_miles + " mi (USFS service)" : null],
    ["Trail no.", p.trail_no != null ? String(p.trail_no) : null],
    ["Trail class", p.trail_class != null
      ? String(p.trail_class) : null],
    ["Surface", p.trail_surface],
  ]);
  h += "<p class='pop-note'>The Border Route Trail shares tread " +
    "with the North Country Trail along the Minnesota–Ontario " +
    "border, from the Gunflint Trail area to the Pigeon River — " +
    "it is drawn here as its own line from the USDA Forest " +
    "Service trail data. The USFS line and the NCT line are two " +
    "surveys of the same tread and sit up to ~350 m apart in " +
    "places. USDA Forest Service, National Forest System " +
    "Trails (public domain).</p>";
  h += popDataLink("brt");
  return h;
}
/* Driftless Hiking Trail (Paul, Nov 16, 2026): the built pieces
   only, assembled from OpenStreetMap — Phoebe Point, Welsh
   Hills (inner route) and Knobs Road — plus the Welsh Hills
   outer loop (Ridge Section) traced from the conservancy's
   trifold map, because OSM carries only the inner chord there.
   The Weaver Road segment is on the ground but in neither OSM
   nor any published map, so it is not drawn. No planned-route
   line: no published GIS geometry for the planned ~100-mile
   loop exists, and the corridor is not definable as a line
   from the published descriptions. Green #15803d, distinct
   from the BRT red, SHT blue, ATV purple, OHM magenta, snow
   icy blue, loops teal and near-BRT amber. OFF by default
   and LAZY. */
function driftlessPopup(f) {
  var p = f.properties;
  var h = popKicker("Driftless Hiking Trail") + "<h3>Driftless Hiking Trail</h3>";
  h += kvTable([
    ["Segment", p.name],
    ["This segment", p.length_mi != null ? roundMi(p.length_mi) + " mi" : null],
    ["Source", p.source],
  ]);
  if (p.accuracy === "approximate") {
    h += "<p class='pop-note'>This segment is the Welsh Hills outer " +
      "loop (Ridge Section), traced from the Driftless Area Land " +
      "Conservancy's Welsh Hills trifold map — an approximate " +
      "line, not surveyed tread. OpenStreetMap carries only the " +
      "inner route here.</p>";
  }
  h += "<p class='pop-note'>Built pieces only, assembled from " +
    "OpenStreetMap — NOT the full planned trail. The planned " +
    "~100-mile loop (Governor Dodge to Blue Mound, by way of " +
    "the Lower Wisconsin River) has no published GIS geometry, " +
    "so no planned line is drawn. The Weaver Road segment is " +
    "built but is in neither OpenStreetMap nor any published " +
    "map, so it is not drawn either. &copy; OpenStreetMap " +
    "contributors (ODbL), pull date Nov 16, 2026.</p>";
  h += popDataLink("driftless-trail");
  return h;
}
/* Type + meeting-point tables for the near-BRT/SHT layer (Nov 16,
   2026, from the intersecting-trails inventory + the measured
   distances to the BRT line). */
var NEAR_BRT_TOUCH = { "BRIDAL VEIL FALLS": 1, "CARIBOU ROCK": 1,
  "GUNFLINT LAKE G CONNECT": 1, "MAGNETIC ROCK": 1,
  "SOUTH FOWL SNOWMOBILE": 1, "UPPER GUNFLINT ASPEN RABBIT": 1,
  "UPPER GUNFLINT CUT ACROSS": 1, "UPPER GUNFLINT LONELY LAKE": 1,
  "UPPER GUNFLINT OVERLOOK": 1, "UPPER GUNFLINT POWER LINE": 1,
  "UPPER GUNFLINT SHORT CUT": 1, "UPPER GUNFLINT SOUTH RIM": 1,
  "UPPER GUNFLINT WEST END": 1 };
var NEAR_BRT_NEAR = { "BRYCE BREON": 1, "UPPER GUNFLINT WARRENS ROAD": 1,
  "SOUTH FOWL ATV": 1 };
function nearType(name) {
  if (!name) return "Trail";
  if (name.indexOf("UPPER GUNFLINT") === 0 ||
      name === "GUNFLINT LAKE G CONNECT") return "Cross-country ski";
  if (name.indexOf("WINTER") >= 0) return "Winter trail (ski / snowmobile)";
  if (name.indexOf("ATV") >= 0) return "ATV";
  if (name.indexOf("SNOWMOBILE") >= 0) return "Snowmobile";
  if (name.indexOf("LOOP") >= 0) return "Hiking loop";
  if (name.indexOf("SPUR") >= 0 || name.indexOf("CONNECTOR") >= 0 ||
      name === "KEKEKABIC TO MAGNETIC ROCK" ||
      name === "BRIDAL VEIL FALLS" ||
      name === "GUNFLINT LOOKOUT" ||
      name === "HIDDEN VALLEY TREZONA" || name === "TREZONA")
    return "Hiking spur";
  return "Hiking";
}
function nearMeets(name) {
  if (NEAR_BRT_TOUCH[name]) return "Meets the Border Route Trail tread";
  if (NEAR_BRT_NEAR[name])
    return "Meets the NCT within ~700 m of the Border Route Trail";
  if (name === "CENTENNIAL" || name === "KEKEKABIC" ||
      name === "KEKEKABIC TO MAGNETIC ROCK" ||
      name === "GUNFLINT LOOKOUT")
    return "Meets the NCT just west of the Border Route Trail " +
      "(within ~4 km of its western end)";
  return "Meets the NCT in the Arrowhead (Ely / BWCAW)";
}
function nearPopup(f) {
  var p = f.properties;
  var name = p.trail_name || "";
  var h = popKicker("Nearby trail") + "<h3>" + esc(trailName(name)) + "</h3>";
  h += kvTable([
    ["Type", nearType(name)],
    ["This segment", p.gis_miles != null
      ? p.gis_miles + " mi (USFS service)" : null],
    ["Trail no.", p.trail_no != null ? String(p.trail_no) : null],
    ["Surface", p.trail_surface],
  ]);
  h += "<p class='pop-note'>" + nearMeets(name) + ". Named trail " +
    "near the Border Route Trail and Superior Hiking Trail, " +
    "Superior National Forest. USDA Forest Service, National " +
    "Forest System Trails (public domain).</p>";
  h += popDataLink("near-brt-sht");
  return h;
}
function portagePopup(f) {
  var p = f.properties;
  var h = popKicker("Portage") + "<h3>" + esc(trailName(p.trail_name)) + "</h3>";
  h += kvTable([
    ["This portage", p.gis_miles != null
      ? p.gis_miles + " mi (USFS service)" : null],
    ["Trail no.", p.trail_no != null ? String(p.trail_no) : null],
  ]);
  h += "<p class='pop-note'>BWCAW lake-to-lake portage or " +
    "campsite spur along the Border Route tread. USDA Forest " +
    "Service, National Forest System Trails (public domain).</p>";
  h += popDataLink("portages");
  return h;
}

/* Line popups don't open on click (found Nov 16, 2026, live
   click-through): the canvas renderer gives a weight-3 line a
   ~±1.5 px hit target, too thin to click reliably — ATV lines
   never opened a popup in 5–6 tries at zooms 10–13, and a
   Waboose loop line only opened via its marker. Every clickable
   line layer therefore draws an invisible hit-line over the
   visible line: same geometry, weight 12, opacity 0,
   interactive, carrying the popup. The visible line is
   non-interactive; no visible style changes. */
function hitLine(gj, style, popupFn) {
  var visible = L.geoJSON(gj, {
    renderer: canvasFor(),
    interactive: false,
    style: style,
  });
  var hit = L.geoJSON(gj, {
    renderer: canvasFor(),
    style: { color: "#000000", weight: 12, opacity: 0,
      lineCap: "round" },
    onEachFeature: function (f, l) { bindPop(l, popupFn(f)); },
  });
  return L.layerGroup([visible, hit]);
}
/* Partner Trails (BRT + SHT, Paul, Nov 16, 2026): the two
   long-distance partner trails must be visibly bolder than the
   other trails — weight 5, opacity 1.0, on a white casing
   (weight 8) so they read at state zoom. The casing and the
   core are non-interactive; the invisible hit-line (weight 12)
   carries the popup — same fix as hitLine above. */
function boldLine(gj, color, popupFn) {
  var casing = L.geoJSON(gj, {
    renderer: canvasFor(),
    interactive: false,
    style: { color: "#ffffff", weight: 8, opacity: 0.9,
      lineCap: "round" },
  });
  var core = L.geoJSON(gj, {
    renderer: canvasFor(),
    interactive: false,
    style: { color: color, weight: 5, opacity: 1.0,
      lineCap: "round" },
  });
  var hit = L.geoJSON(gj, {
    renderer: canvasFor(),
    style: { color: "#000000", weight: 12, opacity: 0,
      lineCap: "round" },
    onEachFeature: function (f, l) { bindPop(l, popupFn(f)); },
  });
  return L.layerGroup([casing, core, hit]);
}

/* DNR GeoPDF map build (Nov 16, 2026): shared by the 35 DNR map
   defs below. Mirrors the NCTA-sheets build exactly — one feature
   per map, the frame's true lat/lon quad in the geometry (ring
   order BL, BR, TR, TL in [lon, lat]), the image placed by its
   real TL/TR/BL corners with the 3-corner affine
   (L.imageOverlay.rotated), opacity 0.92, and the image registered
   in sheetImages so the zoom >= 11 gate (applySheetImageGate)
   covers DNR sheets the same way it covers NCTA sheets. The
   dashed outline + name label ride the same toggle and stay
   visible below zoom 11. The popup names the map, its date, and
   links the DNR GeoPDF it came from; a per-map note (inset panel
   shown as printed, or which panel of a multi-panel sheet this
   is) is appended when the feature carries one. The popup rides on
   an invisible hit-polygon (below), NOT on the image overlay:
   click-through #4 (Nov 16) put seven interior clicks into two
   sheets with the popup bound to the (interactive) image and got
   nothing — the rotated overlay's interactive target never
   receives the event in this viewer. The hit-polygon is
   canvas-rendered like the parcels, whose popups provably open. */
function buildDnrGeopdf(gj) {
  var group = L.layerGroup();
  gj.features.forEach(function (f) {
    var p = f.properties;
    var quad = f.geometry.coordinates[0];
    var img = L.imageOverlay.rotated(p.image,
      L.latLng(quad[3][1], quad[3][0]),
      L.latLng(quad[2][1], quad[2][0]),
      L.latLng(quad[0][1], quad[0][0]), {
        opacity: 0.92, interactive: true,
      });
    img._sheetGroup = group;
    sheetImages.push(img);
    if (map.getZoom() >= 11) group.addLayer(img);
    var html = "<strong>" + esc(p.title) + "</strong><br>" +
      "Minnesota DNR GeoPDF &mdash; " + esc(p.date) + "<br>" +
      "<a href='" + esc(p.url) + "' target='_blank' " +
      "rel='noopener'>Download the GeoPDF from the DNR</a>";
    if (p.note) html += "<br>" + esc(p.note);
    bindPop(img, html);  /* click the sheet itself, not just its thin outline */
    var outline = L.geoJSON(f, {
      interactive: true,
      style: { color: "#1d4ed8", weight: 1.5, dashArray: "6 4",
               fill: false },
      onEachFeature: function (feat, l) { bindPop(l, html); },
    });
    group.addLayer(outline);
    /* Invisible hit-polygon: the sheet's own closed ring,
       transparent fill, canvas-rendered (same mechanism as the
       parcels). Clicking anywhere inside the sheet opens the
       popup; the image overlay keeps its own binding too, in
       case the overlay path ever starts receiving clicks. */
    var hit = L.geoJSON(f, {
      renderer: canvasFor(),
      interactive: true,
      style: { color: "#000", weight: 0, fill: true,
               fillColor: "#fff", fillOpacity: 0 },
      onEachFeature: function (feat, l) { bindPop(l, html); },
    });
    group.addLayer(hit);
    var ring = f.geometry.coordinates[0];
    var clat = (ring[0][1] + ring[2][1]) / 2;
    var clon = (ring[0][0] + ring[2][0]) / 2;
    var lab = L.marker(L.latLng(clat, clon), {
      keyboard: false, interactive: false,
      icon: L.divIcon({
        className: "sheet-label-wrap", iconSize: [64, 18],
        iconAnchor: [32, 9],
        html: "<span class='sheet-label'>" + esc(p.short) +
          "</span>",
      }),
    });
    group.addLayer(lab);
  });
  return group;
}

/* Forest Service GeoPDF maps (Nov 16, 2026 — Paul: "put the
   geopdfs that are publicly available into this just like the
   DNR maps. name the group Forest Service. only do this for the
   maps that intersect the trail."). A line-for-line mirror of
   buildDnrGeopdf above, with the Forest Service wording and a
   green outline/swatch instead of the DNR blue, so the two sheet
   families read apart in the panel and on the map. Same
   mechanism throughout: 3-corner affine
   (L.imageOverlay.rotated, TL/TR/BL), opacity 0.92, dashed
   outline + name label below zoom 11, images in the shared
   sheetImages array under the same zoom >= 11 gate, and the
   INVISIBLE CANVAS HIT-POLYGON carrying the popup (the round-2
   fix — binding the popup to the image overlay does not work in
   this viewer). One overlay layer per map, all OFF by default
   and LAZY. The six panels below are the MVUMs whose frames
   contain Minnesota NCT tread (geometric test, UTM 15N, against
   site/data/trail-minnesota.geojson — docs/forest-service-
   geopdf-layers-2026-11-16.md). Group "Agency Maps" since
   Nov 16, 2026 (Paul: DNR + Forest Service under one
   "Agency Maps" group; before that "Forest Service" was its
   own top-level group). CORRECTION (Nov 16, 2026, second pass): the
   first pass placed these sheets with a lon/lat affine, which
   is the wrong model for a UTM map — it left a constant
   ~2e-03 deg (~150-220 m) lon residual, meridian convergence
   on a 0.9-deg-wide frame. The quads are now computed through
   the map's own projection (NAD83 UTM 15N, per the /GCS): the
   /Measure GPTS are the frame's four corners, so the affine is
   fit in UTM and the corners inverse-projected to lon/lat —
   fit residual 0.06-0.36 m, and the corners reproduce the PDF's
   own stated corner coordinates exactly. */
function buildFsGeopdf(gj) {
  var group = L.layerGroup();
  gj.features.forEach(function (f) {
    var p = f.properties;
    var quad = f.geometry.coordinates[0];
    var img = L.imageOverlay.rotated(p.image,
      L.latLng(quad[3][1], quad[3][0]),
      L.latLng(quad[2][1], quad[2][0]),
      L.latLng(quad[0][1], quad[0][0]), {
        opacity: 0.92, interactive: true,
      });
    img._sheetGroup = group;
    sheetImages.push(img);
    if (map.getZoom() >= 11) group.addLayer(img);
    var html = "<strong>" + esc(p.title) + "</strong><br>" +
      "US Forest Service GeoPDF &mdash; " + esc(p.date) + "<br>" +
      (p.trail_km != null ? esc(p.trail_km) + " km of NCT tread inside this sheet<br>" : "") +
      "<a href='" + esc(p.url) + "' target='_blank' " +
      "rel='noopener'>Download the GeoPDF from the Forest Service</a>";
    if (p.note) html += "<br>" + esc(p.note);
    bindPop(img, html);
    var outline = L.geoJSON(f, {
      interactive: true,
      style: { color: "#166534", weight: 1.5, dashArray: "6 4",
               fill: false },
      onEachFeature: function (feat, l) { bindPop(l, html); },
    });
    group.addLayer(outline);
    /* Invisible hit-polygon: the sheet's own closed ring,
       transparent fill, canvas-rendered (same mechanism as the
       parcels and the DNR sheets). Clicking anywhere inside the
       sheet opens the popup; the image overlay keeps its own
       binding too, in case the overlay path ever starts
       receiving clicks. */
    var hit = L.geoJSON(f, {
      renderer: canvasFor(),
      interactive: true,
      style: { color: "#000", weight: 0, fill: true,
               fillColor: "#fff", fillOpacity: 0 },
      onEachFeature: function (feat, l) { bindPop(l, html); },
    });
    group.addLayer(hit);
    var ring = f.geometry.coordinates[0];
    var clat = (ring[0][1] + ring[2][1]) / 2;
    var clon = (ring[0][0] + ring[2][0]) / 2;
    var lab = L.marker(L.latLng(clat, clon), {
      keyboard: false, interactive: false,
      icon: L.divIcon({
        className: "sheet-label-wrap", iconSize: [64, 18],
        iconAnchor: [32, 9],
        html: "<span class='sheet-label'>" + esc(p.short) +
          "</span>",
      }),
    });
    group.addLayer(lab);
  });
  return group;
}

/* Fish & Wildlife GeoPDF maps — Tamarac National Wildlife Refuge
   (Nov 16, 2026; Paul: "add what you can that makes sense" from
   the map research). A line-for-line mirror of buildFsGeopdf
   above, with the Fish & Wildlife wording and an amber outline/
   swatch instead of the Forest Service green or the DNR blue, so
   the three sheet families read apart in the panel and on the
   map. Same mechanism throughout: 3-corner affine
   (L.imageOverlay.rotated, TL/TR/BL), opacity 0.92, dashed
   outline + name label below zoom 11, images in the shared
   sheetImages array under the same zoom >= 11 gate, and the
   INVISIBLE CANVAS HIT-POLYGON carrying the popup (binding the
   popup to the image overlay does not work in this viewer).
   One overlay layer per sheet, all OFF by default and LAZY.
   The four sheets are the refuge's land-status maps (US Fish &
   Wildlife Service ServCat, Dec 2017; land status current to
   Aug 31, 2017): a refuge-wide index sheet (1:55,000) and three
   1:24,000 tiles. The NCT is NOT printed on these sheets — they
   show refuge land status (numbered ownership tracts over a
   grayscale topo base) with the refuge boundary in yellow — so
   the popup says so. Quads computed through the map's own
   projection (NAD83 UTM 15N, per the /GCS) — fit residual
   0.08-0.20 m; the corners reproduce the GeoJSON rings exactly
   (docs/tamarac-geopdf-layers-2026-11-16.md). The index sheet
   contains the three tiles' ground, so the four overlap heavily
   and their trail figures do not sum: index 68.43 km, tiles
   5.60 + 17.64 + 31.54 km. Group "Agency Maps", subgroup
   "Fish & Wildlife maps". Federal public domain — no
   re-hosting fence on these. */
function buildFwsGeopdf(gj) {
  var group = L.layerGroup();
  gj.features.forEach(function (f) {
    var p = f.properties;
    var quad = f.geometry.coordinates[0];
    var img = L.imageOverlay.rotated(p.image,
      L.latLng(quad[3][1], quad[3][0]),
      L.latLng(quad[2][1], quad[2][0]),
      L.latLng(quad[0][1], quad[0][0]), {
        opacity: 0.92, interactive: true,
      });
    img._sheetGroup = group;
    sheetImages.push(img);
    if (map.getZoom() >= 11) group.addLayer(img);
    var html = "<strong>" + esc(p.title) + "</strong><br>" +
      "US Fish &amp; Wildlife Service GeoPDF &mdash; " + esc(p.date) + "<br>" +
      (p.trail_km != null ? esc(p.trail_km) + " km of NCT tread inside this sheet<br>" : "") +
      "The trail is not printed on this sheet — it shows refuge land status.<br>" +
      "<a href='" + esc(p.url) + "' target='_blank' " +
      "rel='noopener'>Download the GeoPDF from the Fish &amp; Wildlife Service</a>";
    if (p.note) html += "<br>" + esc(p.note);
    bindPop(img, html);
    var outline = L.geoJSON(f, {
      interactive: true,
      style: { color: "#92400e", weight: 1.5, dashArray: "6 4",
               fill: false },
      onEachFeature: function (feat, l) { bindPop(l, html); },
    });
    group.addLayer(outline);
    /* Invisible hit-polygon: the sheet's own closed ring,
       transparent fill, canvas-rendered (same mechanism as the
       parcels and the DNR/FS sheets). Clicking anywhere inside
       the sheet opens the popup; the image overlay keeps its own
       binding too, in case the overlay path ever starts
       receiving clicks. */
    var hit = L.geoJSON(f, {
      renderer: canvasFor(),
      interactive: true,
      style: { color: "#000", weight: 0, fill: true,
               fillColor: "#fff", fillOpacity: 0 },
      onEachFeature: function (feat, l) { bindPop(l, html); },
    });
    group.addLayer(hit);
    var ring = f.geometry.coordinates[0];
    var clat = (ring[0][1] + ring[2][1]) / 2;
    var clon = (ring[0][0] + ring[2][0]) / 2;
    var lab = L.marker(L.latLng(clat, clon), {
      keyboard: false, interactive: false,
      icon: L.divIcon({
        className: "sheet-label-wrap", iconSize: [64, 18],
        iconAnchor: [32, 9],
        html: "<span class='sheet-label'>" + esc(p.short) +
          "</span>",
      }),
    });
    group.addLayer(lab);
  });
  return group;
}

/* Street View Static API key (Paul, Nov 20, 2026): the shoulder
   point popups carry a live thumbnail from Google's Street View
   Static API. The key belongs to the chapter's Google Cloud
   project "nct-shoulder-pilot" (Static API only, referrer-locked
   to pauljmorin.github.io) and is placed here by the coordinator
   — it is EMPTY until then, and with it empty no thumbnail is
   rendered: popups show the statistics + Street View link only.
   Never commit a key for any other project here. */
var STREETVIEW_API_KEY = "";

/* Shoulder widths (Paul, Nov 20, 2026): the class table shared by
   the shoulder-segments and shoulder-points layers. A point stands
   for the mile centred on it — half a mile either side; a stretch
   takes the class of the point it is centred on. Colors: red under
   the 4-ft FHWA benchmark, amber where the 2-ft range straddles
   it, green at or above it, sage green where there is no paved
   shoulder at all but flat walkable grass 4+ ft wide (grass class,
   Nov 20, 2026). */
function shoulderClassInfo(c) {
  var t = {
    below: ["Below 4 ft — under the FHWA benchmark", "#c0392b"],
    marginal: ["Straddles 4 ft — range crosses the benchmark", "#d4a017"],
    meets: ["Meets 4 ft — at or above the benchmark", "#1e8449"],
    grass: ["Walkable grass verge — no paved shoulder, flat grass 4+ ft", "#7fb069"],
    unmeasurable: ["Unmeasurable from this frame", "#7f8c8d"],
    curbed: ["Curbed street — no shoulder to measure", "#5d6d7e"],
    "no-frame": ["No frame captured", "#b0b0b0"],
    skipped: ["Skipped — no straight stretch", "#b0b0b0"],
  };
  return t[c] || ["Unclassified", "#7f8c8d"];
}

/* Shoulder width display (Nov 20, 2026 — click-through fix #3):
   the stored values mix numeric ranges ("2–4") with plain text
   ("Gravel road — no paved shoulder", "—", "UNMEASURABLE").
   The unit belongs on numeric values only; text values print
   as-is. A trailing parenthetical qualifier keeps its place
   after the unit ("8–10 (upper frame)" → "8–10 ft (upper frame)"). */
function shoulderWidth(v) {
  if (v === null || v === undefined || v === "") return null;
  var s = String(v).trim();
  if (s === "—") return "—";
  var m = /^([0-9][0-9.,–\-+]*)\s*(\(.*\))?$/.exec(s);
  if (m) return m[1] + " ft" + (m[2] ? " " + m[2] : "");
  return s;
}

/* Shoulder note cleanup (Nov 20, 2026 — click-through fix #4):
   the stored notes are the measurer's working text — pixel
   coordinates, script rejections, row numbers, lane-ruler
   arithmetic. The popup shows plain language only: surface,
   obstacles, what is visible. Measured values live in the
   table; the note never carries them. Returns null when nothing
   plain-language survives, so the note line is dropped rather
   than shown empty. Verified in Node against all 142 stored
   notes: 5 vanish as pure method, 0 still carry jargon. */
function cleanShoulderNote(note) {
  if (!note) return null;
  var s = " " + String(note) + " ";
  /* Semicolons inside parentheses become commas, so the sentence
     split below never breaks a parenthetical. */
  s = s.replace(/\([^)]*\)/g, function (m) { return m.replace(/;/g, ","); });
  /* Drop parentheticals carrying measurement mechanics. */
  s = s.replace(/\([^)]*(?:[xy]\s*[≈=≥]\s*-?\d|≈|\b\d+\s*px\b|\bbr\s*\d|R-B\b|pixel|saturat|centreline\s*≈|centerline\s*≈|centreline\s+\d|centerline\s+\d|yellow centre\s+\d|lane\s*≈|white line\s*≈|white\s+\d|pavement edge\s*≈|\brows?\s+\d|rows paved|paved\s+[\d.]|plan §7|sat-based|dirt-based)[^)]*\)/gi, "");
  /* "excl." is an abbreviation, not a sentence end. */
  s = s.replace(/\bexcl\./gi, "excl");
  /* Split into sentences; a period only ends one when followed
     by space or end (decimal points in 0.21 don't split). */
  var parts = s.split(/([.!?;])(?=\s|$)/);
  var kept = [];
  for (var i = 0; i < parts.length; i += 2) {
    var seg = (parts[i] + (parts[i + 1] || "")).replace(/\s+/g, " ").trim();
    if (!seg) continue;
    /* Em-dash clauses: keep the head; keep later clauses only
       when they carry no measurement mechanics — judged on the
       RAW clause, before the inline stripping below. */
    var dash = seg.split(/\s+—\s+/);
    var tail = [];
    for (var j = 1; j < dash.length; j++) {
      if (!/y\s*[≈=]|x\s*[≈=]|\b\d+\s*px\b|script|pixel|\brows?\s+\d|ruler|residual|spot-check|saturat|R-B\b|centreline\s+\d|centerline\s+\d|road-width/.test(dash[j])) tail.push(dash[j]);
    }
    seg = tail.length ? dash[0] + " — " + tail.join(" — ") : dash[0];
    /* Inline coordinate/method fragments. */
    seg = seg.replace(/,?\s*confirmed by the parent'?s spot-check/gi, "");
    seg = seg.replace(/\bat the standard y\s*[≈=]?\s*\d+(?:\/\d+)?\s*rows?/gi, "");
    seg = seg.replace(/\bat (?:the|any) measurement rows?/gi, "");
    seg = seg.replace(/\b(?:at|from)\s+the\s+y\s*[≈=]\s*\d+(?:\/\d+)?(?:[–-]\d+)?\s*rows?/gi, "");
    seg = seg.replace(/\bthe\s+y\s*[≈=]\s*\d+(?:\/\d+)?(?:[–-]\d+)?\s*rows?/gi, "");
    seg = seg.replace(/\bat\s+y\s*[≈=]\s*\d+(?:\/\d+)?(?:[–-]\d+)?/gi, "");
    seg = seg.replace(/\by\s*[≈=≥]\s*\d+(?:\/\d+)?(?:[–-]\d+)?/gi, "");
    seg = seg.replace(/\bx\s*[≈=]\s*-?\d+(?:[–-]\d+)?/gi, "");
    /* Tidy dangling prepositions left behind. */
    seg = seg.replace(/\s+(at|to|from|on|in|of)\s*([,.!?;])/g, "$2");
    seg = seg.replace(/\s+/g, " ").trim().replace(/[;.]$/, "").trim();
    if (!seg) continue;
    /* Drop method-only / stub sentences. */
    if (/^(white line|centreline|centerline|pavement edge|grass|gravel|road spans?|measured|the road|lane)\.?$/i.test(seg)) continue;
    if (/^road spans?\b/i.test(seg)) continue;
    if (/^rows?\b/i.test(seg)) continue;
    if (/script|pixel|centreline fit|centerline fit|lane ruler|road-width ruler|12-ft ruler|plateau method|crop read|\bR-B\b|residual|outlier|spot-check|carries no speed|no speed on file|do not guess|flag the|confirmed visually by the parent|rows?\s+\d|measurement rows?|sat-based|dirt-based|dirt-corrected|rows disagree|saturation|mean scale used|scale used/i.test(seg)) continue;
    if (/[xy]\s*[≈=≥]\s*-?\d|≈\s*\d|\b\d+\s*px\b/.test(seg)) continue;
    kept.push(seg);
  }
  /* Capitalize each sentence start and join. */
  var out = kept.map(function (t) {
    return t.replace(/^([a-z])/, function (m) { return m.toUpperCase(); });
  }).join(". ");
  out = out.replace(/\s+([,.!?;:])/g, "$1").replace(/\s{2,}/g, " ").trim();
  if (out && !/[.!?]$/.test(out)) out += ".";
  return out || null;
}

/* ------------------------------------------------- wildfire feeds
   Real-time feeds (Paul, Nov 28, 2026): NIFC WFIGS current
   perimeters + incident points, and NASA thermal-anomaly
   hotspots (VIIRS + MODIS). They live under "The land" in a
   "Real-time feeds" subgroup — live data, not basemaps — off
   by default, lazy (nothing fetches until the box is first
   checked), re-fetched every time the incidents box is
   checked. Verified live Nov 28, 2026; the full record is
   docs/fire-layers-2026-11-28.md. */
/* FIRMS MAP_KEY (free, https://firms.modaps.eosdis.nasa.gov/
   mapserver/wms-info/#firms-mapkey): leave empty — DO NOT
   register an Earthdata account for Paul; that is his hand
   when he wants it. Empty serves the hotspot toggles from
   NASA GIBS (no key, latest day); set, they serve FIRMS WMS
   (fires_viirs_24 / fires_modis_24, live 24-hour). The FIRMS
   path is untested — no key on file. */
var FIRMS_MAP_KEY = "";
/* Corridor bbox for the WFIGS clip (lon/lat): the chapter
   corridor envelope per data-sources.html (lon -95.6 to -93.9,
   lat 46.9 to 47.4) plus ~0.3° margin. */
var FIRE_BBOX = { xmin: -95.9, ymin: 46.7, xmax: -93.9, ymax: 47.5 };
var WFIGS_PERIM_URL = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/" +
  "arcgis/rest/services/WFIGS_Interagency_Perimeters_Current/FeatureServer/0";
var WFIGS_INC_URL = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/" +
  "arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0";
var GIBS_WMS_URL = "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi";
/* VIIRS is NOAA-20, NOT Suomi NPP: SNPP's GIBS feed ends
   2026-11-02 (measured Nov 28, 2026 — TIME probes after
   Nov 2 fail server-side); NOAA-20/21 are current to today.
   MODIS Combined is Terra + Aqua in one layer. */
var GIBS_VIIRS_LAYER = "VIIRS_NOAA20_Thermal_Anomalies_375m_All";
var GIBS_MODIS_LAYER = "MODIS_Combined_Thermal_Anomalies_All";
/* WFIGS refresh state, read by showImageryDate: count of
   incidents in the corridor and when they were fetched. */
var fireCount = null, fireAsOfMs = null, fireFetchSeq = 0;
function fireTypeLabel(cat) {
  if (cat === "WF") return "Wildfire";
  if (cat === "RX") return "Prescribed fire";
  return cat || null;
}
function firePerimPopup(f) {
  var p = f.properties || {};
  return popKicker("Wildfire incident") + "<h3>" +
    esc(p.poly_IncidentName || "Unnamed fire") + "</h3>" + kvTable([
    ["Type", fireTypeLabel(p.attr_IncidentTypeCategory)],
    ["Acres", p.poly_GISAcres != null ?
      Math.round(p.poly_GISAcres).toLocaleString("en-US") : null],
    ["Contained", p.attr_PercentContained != null ?
      p.attr_PercentContained + "%" : null],
    ["Discovered", p.attr_FireDiscoveryDateTime ?
      s2DateLabel(p.attr_FireDiscoveryDateTime) : null],
    ["Perimeter current as of", p.poly_DateCurrent ?
      s2DateLabel(p.poly_DateCurrent) : null],
    ["County", p.attr_POOCounty ?
      p.attr_POOCounty + ", " + (p.attr_POOState || "") : null],
  ]) + "<p class='pop-note'>Perimeter is the best available " +
    "outline, not a survey — not every fire has one.</p>" +
    popSourceLine(SRC_WFIGS_PERIM,
      "NIFC WFIGS — Current Interagency Perimeters") +
    popDataLink("wildfire");
}
function fireIncidentPopup(f) {
  var p = f.properties || {};
  return popKicker("Wildfire incident") + "<h3>" +
    esc(p.IncidentName || "Unnamed fire") + "</h3>" + kvTable([
    ["Type", fireTypeLabel(p.IncidentTypeCategory)],
    ["Size", p.IncidentSize != null ?
      Math.round(p.IncidentSize).toLocaleString("en-US") + " acres" : null],
    ["Contained", p.PercentContained != null ?
      p.PercentContained + "%" : null],
    ["Discovered", p.FireDiscoveryDateTime ?
      s2DateLabel(p.FireDiscoveryDateTime) : null],
    ["County", p.POOCounty ?
      p.POOCounty + ", " + (p.POOState || "") : null],
  ]) + "<p class='pop-note'>No perimeter published for this " +
    "incident yet — the point is its reported location.</p>" +
    popSourceLine(SRC_WFIGS_INC,
      "NIFC WFIGS — Current Incident Locations") +
    popDataLink("wildfire");
}
/* Re-fetch the WFIGS feed into the incidents layer group.
   Called on every toggle-on (see ensureLayer's refresh hook),
   so the map never serves a stale first fetch. Points are
   only the incidents with no perimeter (matched on the IRWIN
   id), so a fire never draws twice. A superseded fetch — the
   box toggled twice fast — drops its result, it never
   overwrites the newer one. */
function refreshFireIncidents(def) {
  var seq = ++fireFetchSeq;
  fireCount = null; fireAsOfMs = null;
  if (def.errEl) def.errEl.hidden = true;
  setStatus("Loading Wildfire incidents…");
  showImageryDate();
  var geo = encodeURIComponent(JSON.stringify({
    xmin: FIRE_BBOX.xmin, ymin: FIRE_BBOX.ymin,
    xmax: FIRE_BBOX.xmax, ymax: FIRE_BBOX.ymax,
    spatialReference: { wkid: 4326 } }));
  var common = "&geometry=" + geo +
    "&geometryType=esriGeometryEnvelope" +
    "&spatialRel=esriSpatialRelIntersects&f=geojson";
  var perimQ = WFIGS_PERIM_URL + "/query?where=1%3D1" + common +
    "&outFields=" + encodeURIComponent("poly_IncidentName," +
    "poly_GISAcres,poly_DateCurrent,attr_PercentContained," +
    "attr_FireDiscoveryDateTime,attr_IncidentTypeCategory," +
    "attr_POOState,attr_POOCounty,poly_IRWINID");
  var incQ = WFIGS_INC_URL + "/query?where=1%3D1" + common +
    "&outFields=" + encodeURIComponent("IncidentName," +
    "IncidentSize,PercentContained,FireDiscoveryDateTime," +
    "IncidentTypeCategory,POOState,POOCounty,IrwinID");
  Promise.all([
    fetch(perimQ).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }),
    fetch(incQ).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }),
  ]).then(function (res) {
    if (seq !== fireFetchSeq) return;
    var perims = res[0] || {}, incs = res[1] || {};
    var seen = {};
    (perims.features || []).forEach(function (f) {
      var id = (f.properties || {}).poly_IRWINID;
      if (id) seen[id] = true;
    });
    var points = (incs.features || []).filter(function (f) {
      var id = (f.properties || {}).IrwinID;
      return !id || !seen[id];
    });
    var group = def.layer;
    group.clearLayers();
    var n = 0;
    if ((perims.features || []).length) {
      group.addLayer(L.geoJSON(perims, {
        renderer: canvasFor(),
        style: {
          color: "#dc2626", weight: 2,
          fillColor: "#dc2626", fillOpacity: 0.15,
        },
        onEachFeature: function (f, l) {
          bindPop(l, firePerimPopup(f));
        },
      }));
      n += perims.features.length;
    }
    if (points.length) {
      group.addLayer(L.geoJSON(
        { type: "FeatureCollection", features: points }, {
          renderer: canvasFor(),
          pointToLayer: function (f, ll) {
            return L.circleMarker(ll, {
              radius: 6, color: "#ffffff", weight: 1.5,
              fillColor: "#dc2626", fillOpacity: 0.9,
            });
          },
          onEachFeature: function (f, l) {
            bindPop(l, fireIncidentPopup(f));
          },
        }));
      n += points.length;
    }
    fireCount = n; fireAsOfMs = Date.now();
    setStatus("");
    showImageryDate();
  }).catch(function (err) {
    if (seq !== fireFetchSeq) return;
    setStatus("");
    if (def.errEl) {
      def.errEl.textContent = "Could not load Wildfire " +
        "incidents (" + err.message + ").";
      def.errEl.hidden = false;
    }
    if (def.box) def.box.checked = false;
    if (def.layer) map.removeLayer(def.layer);
    showImageryDate();
  });
}
/* Hotspot tile layer: FIRMS WMS when a key is set, else GIBS
   WMS (latest day, no key). zIndex 500 inside the tile pane
   keeps the dots above any basemap, whichever base is chosen. */
function hotspotLayer(sensor) {
  if (FIRMS_MAP_KEY) {
    return L.tileLayer.wms(
      "https://firms.modaps.eosdis.nasa.gov/mapserver/wms/fires/" +
      FIRMS_MAP_KEY + "/", {
        layers: sensor === "viirs" ? "fires_viirs_24" : "fires_modis_24",
        format: "image/png", transparent: true, opacity: 0.9,
        attribution: "NASA FIRMS", zIndex: 500,
      });
  }
  return L.tileLayer.wms(GIBS_WMS_URL, {
    layers: sensor === "viirs" ? GIBS_VIIRS_LAYER : GIBS_MODIS_LAYER,
    styles: "size5", format: "image/png", transparent: true,
    opacity: 0.9, attribution: "NASA GIBS", zIndex: 500,
  });
}
/* Hotspot refresh on toggle-on: fresh tiles (no stale cache)
   and the corner chip re-read. */
function refreshHotspot(def) {
  if (def.layer && def.layer.redraw) def.layer.redraw();
  showImageryDate();
}

var LAYERS = [
  {
    /* NCT — all Minnesota (Paul, Nov 13, 2026 — "get the trail in
       there"): the official NCTA line for the whole state, North
       Dakota border to the Border Route Trail — 348 features,
       566 mi, pulled Nov 13 by scripts/pull_minnesota_line.py
       (state == 'MN'). A stronger slate-blue line, drawn UNDER
       the chapter line (see assertDrawOrder) so the chapter's
       own green line still owns the corridor; outside it, this
       is the trail. Strengthened Nov 18, 2026 (Paul — the old
       2px faint slate was too hard to read): weight 3.5, opacity
       0.9, colour #4a6fa5, keeping the chapter trail primary.
       ON by default — the extension is the point.
       Popups reuse trailPopup (chapter, type, source); the
       chapter names for the other Minnesota chapters were added
       to CHAPTER_NAMES with this layer. The Star of the North
       chunk (Paul, Nov 18, 2026 — same treatment as Arrowhead)
       is drawn by this layer: the 12 official-line features
       from the MN-84 crossing to the MN-6 crossing NE of
       Remer (25.93 mi foot path + 0.74 mi on-road connectors,
       all Cass County). The drawn line continues 3.87 mi west
       of MN-84 to the Itasca Moraine boundary — that western
       piece is Itasca Moraine's, already covered by the chapter
       parcels; only the parcel selection is clipped at MN-84
       (see Parcels — Star of the North). */
    id: "trail-minnesota", label: "NCT — all Minnesota",
    title: "The North Country Trail across all of Minnesota — " +
      "North Dakota border to the Border Route Trail",
    file: "data/trail-minnesota.geojson",
    onByDefault: true, group: "The trail",
    swatch: { kind: "line", color: "#4a6fa5" },
    build: function (gj) {
      var layer = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: function (f) {
          return {
            color: "#4a6fa5", weight: 3.5, opacity: 0.9,
            dashArray: isOnRoad(f.properties) ? "2 7" : null,
            lineCap: "round",
          };
        },
        onEachFeature: function (f, l) { bindPop(l, trailPopup(f)); },
      });
      return layer;
    },
  },
  {
    /* Inventoried trail (Paul, Nov 18, 2026): "the trail that
       has been inventoried" — a concatenation of ALL the GPS
       tracks walked while inventorying, not the published trail
       line. Nov 11, 2026: 1,038 points, 6.42 mi. Nov 18, 2026:
       729 points, 4.50 mi (car tail cut — see the file's
       properties). Total 1,767 points, 10.91 mi. New tracks are
       appended as new lines in data/inventoried-trail.geojson
       (and the site copy). Teal #0d9488, distinct from the NCT
       blue, the bike orange and the motorized colours. OFF by
       default and LAZY. */
    id: "inventoried-trail", label: "Inventoried trail",
    title: "The trail that has been inventoried — the GPS tracks walked while inventorying (Nov 11 + Nov 18, 2026; 10.91 mi)",
    file: "data/inventoried-trail.geojson",
    onByDefault: false, group: "The trail",
    swatch: { kind: "line", color: "#0d9488" },
    build: function (gj) {
      return hitLine(gj, {
        color: "#0d9488", weight: 3, opacity: 0.9,
        lineCap: "round",
      }, inventoriedPopup);
    },
  },
  {
    /* Arrowhead reroute polygon (Paul, Nov 18, 2026): the
       congressionally approved planning corridor for the
       Arrowhead reroute — the same polygon the Finishing-the-
       Trail build-out viewer draws (site/buildout/data/
       corridor-2004.geojson, from src/corridor-2004.kmz, the
       2004 NPS preferred alternative; 107 points, ~315 mi
       perimeter, ~1,255 sq mi). Copied verbatim to
       data/arrowhead-reroute-polygon.geojson so this viewer
       stays self-contained. The polygon is the container for
       the Arrowhead parcels (Paul's reroute-polygon rule: it
       contains ALL parcels shown; since Nov 19, 2026 the
       parcels are the whole-polygon set — every compiled
       parcel inside it, including along the bike path and the
       road walk where they fall inside the polygon). Style matches the build-out viewer: blue #2166ac,
       weight 1.5, fill 0.08. OFF by default and LAZY. */
    id: "reroute-arrowhead", label: "Arrowhead reroute polygon",
    title: "The congressionally approved planning corridor for the Arrowhead reroute (2004)",
    file: "data/arrowhead-reroute-polygon.geojson",
    onByDefault: false, group: "The trail",
    swatch: { kind: "fill", color: "#2166ac", border: "#2166ac" },
    build: function (gj) {
      return L.geoJSON(gj, {
        renderer: canvasFor(),
        style: {
          color: "#2166ac", weight: 1.5, opacity: 0.6,
          fillColor: "#2166ac", fillOpacity: 0.08,
        },
        onEachFeature: function (f, l) {
          bindPop(l, "<h3>2004 approved corridor</h3>" +
            "<p>The congressionally approved planning corridor for the Arrowhead reroute (NPS Draft Route Assessment &amp; Environmental Assessment, 2004; authorized by Congress March 2019, Dingell Act, P.L. 116-9). The Act authorizes the route; it appropriates no construction money.</p>" +
            "<p class='pop-note'>The polygon contains the Arrowhead parcels: every parcel inside it is shown, including along the bike path and the road walk where they fall inside the polygon.</p>");
        },
      });
    },
  },
  {
    id: "trail", label: "NCTA Trail", file: "data/trail.geojson",
    onByDefault: true, group: "The trail",
    swatch: { kind: "line", color: CHAPTER_COLORS.ITM },
    build: function (gj) {
      var casing = L.geoJSON(gj, {
        renderer: canvasFor(), interactive: false,
        style: trailCasingStyle,
      });
      var core = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: trailStyle,
        onEachFeature: function (f, l) { bindPop(l, trailPopup(f)); },
      });
      trailCasingLayer = casing;
      trailCoreLayer = core;
      /* Hit line (Nov 24, 2026 — the click-outline gap): the visible
         core is only 3.5–5 px wide and the canvas hit test only
         registers clicks within ~weight/2 of the centreline, so
         clicks on the 7 px casing band missed it — five direct
         clicks on the orange line opened nothing. The 12 px
         invisible line (the hitLine idiom) catches the click and
         opens the matching core feature's popup AT the click
         point, so popupopen fires with the core as its source and
         the highlight draws from the core's own style — own
         colour, weight + 2, dash preserved. The hit line carries
         no popup of its own on purpose: binding one to it would
         make the highlight draw from the hit line's black/12 px
         options instead. Features are processed in file order by
         both geoJSON layers, so the counter keeps hit and core
         aligned (a feature with no geometry is skipped by both). */
      var coreLayers = core.getLayers();
      var hitIndex = 0;
      var hit = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: { color: "#000000", weight: 12, opacity: 0,
          lineCap: "round" },
        onEachFeature: function (f, l) {
          var target = coreLayers[hitIndex++];
          l.on("click", function (e) { target.openPopup(e.latlng); });
        },
      });
      var group = L.featureGroup([casing, core, hit]);
      group.bringToFront = function () {
        casing.bringToFront(); core.bringToFront(); hit.bringToFront();
      };
      return group;
    },
  },
  {
    /* Star of the North trail line (Paul, Nov 19, 2026): the STN
       chapter's built extent — Minnesota 84 (north of Longville)
       to Highway 6 northeast of Remer — as its own published file
       (site/data/trail-stn.geojson, built Nov 18, 2026 by
       scripts/build_stn_line.py: 12 official-line features chained
       end-to-end, clipped at MN-84, 26.67 mi measured). The
       official line's `chapter` attribute tags only 2 of the 12
       features STN (9.97 mi); the rest carry the Arrowhead tag, so
       the chapter-attribute view of the published state line showed
       only ~10 mi of STN tread. This layer draws the full built
       extent, styled like the chapter line. ON by default: it is
       trail tread, not context. Popups name the Star of the North
       chapter (the file's own extent), not the per-feature tag. */
    id: "trail-stn", label: "Star of the North Chapter trail",
    title: "The Star of the North chapter's trail — MN-84 to Highway 6 NE of Remer (26.67 mi)",
    file: "data/trail-stn.geojson",
    onByDefault: true, group: "The trail",
    swatch: { kind: "line", color: CHAPTER_COLORS.ITM },
    build: function (gj) {
      var casing = L.geoJSON(gj, {
        renderer: canvasFor(), interactive: false,
        style: trailCasingStyle,
      });
      var core = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: trailStyle,
        onEachFeature: function (f, l) {
          var p = f.properties;
          var title = esc(p.seg_name) || "North Country Trail";
          var kind = p.trail_stat === "NCT (on-road)" ?
            "On-road section" : "Off-road trail";
          bindPop(l, "<h3>" + title + "</h3>" + kvTable([
            ["Chapter", "Star of the North Chapter"],
            ["Type", kind + (p.trail_type ? " (" + p.trail_type + ")" : "")],
            ["Extent", "Minnesota 84 to Highway 6 NE of Remer — 26.67 mi built extent"],
            ["Source", "North Country Trail Association — official trail line"],
          ]));
        },
      });
      var group = L.featureGroup([casing, core]);
      group.bringToFront = function () {
        casing.bringToFront(); core.bringToFront();
      };
      return group;
    },
  },
  {
    id: "stretches", label: "Adopted sections",
    file: "data/stretches.geojson", onByDefault: true, group: "The trail",
    swatch: { kind: "line", color: STRETCH_STYLE.color },
    build: function (gj) {
      var casing = L.geoJSON(gj, {
        renderer: canvasFor(), interactive: false,
        style: stretchCasingStyle,
      });
      stretchCasingLayer = casing;
      /* Touch targets: canvas lines are thin, so on coarse
         pointers a fat near-invisible underlay takes the taps
         (UX Part 1). */
      var underlay = null;
      if (COARSE_POINTER) {
        underlay = L.geoJSON(gj, {
          renderer: canvasFor(),
          style: { color: COLORS.adopted, weight: 14, opacity: 0.02 },
          onEachFeature: function (f, l) {
            l.on("click", function () {
              var item = walkByName[f.properties.name];
              if (item) {
                suppressMapClear = true;
                window.setTimeout(function () {
                  suppressMapClear = false;
                }, 0);
                selectSection(item, "map");
              }
            });
          },
        });
      }
      var lines = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: stretchStyle,
        onEachFeature: function (f, l) {
          var p = f.properties;
          var item = {
            type: "section", name: p.name, feature: f, layer: l,
            chainage: p.chainage_start_mi || 0,
          };
          l._walkItem = item;
          if (p.name) {
            registerWalkItem(item);
            /* Section name as a permanent tooltip near mid-section;
               layoutAnnotations() re-places it at every zoom so
               it never touches the line (Paul, 2026-11-10), and the
               label itself is CLICKABLE — same selection as the
               line (Paul: "you should be able to click on the name
               of the segment or the segment line"). */
            l.bindTooltip(p.name, {
              permanent: true, direction: "top", offset: [0, -17],
              className: "section-name-label", interactive: true,
            });
            var ttEl = l.getTooltip() && l.getTooltip().getElement();
            if (ttEl) {
              ttEl.style.pointerEvents = "auto";
              ttEl.style.cursor = "pointer";
              ttEl.addEventListener("click", function () {
                suppressMapClear = true;
                window.setTimeout(function () {
                  suppressMapClear = false;
                }, 0);
                selectSection(item, "map");
              });
            }
            sectionLabelItems.push({
              layer: l, name: p.name, feature: f,
              len: p.length_mi || 0,
            });
          }
          l.on("click", function () {
            suppressMapClear = true;
            window.setTimeout(function () {
              suppressMapClear = false;
            }, 0);
            selectSection(item, "map");
          });
          l.on("mouseover", function (e) {
            /* v6: placement is computed per-zoom by
               layoutAnnotations(); the hover chip just needs a
               direction — above the line is the house default. */
            armChip(l, f, e.latlng, { direction: "top", offset: [0, -10] });
          });
          l.on("mouseout", closeChip);
        },
      });
      stretchLinesLayer = lines;
      var children = [casing];
      if (underlay) children.push(underlay);
      children.push(lines);
      var group = L.featureGroup(children);
      group.bringToFront = function () {
        casing.bringToFront();
        if (underlay) underlay.bringToFront();
        lines.bringToFront();
      };
      group.on("add", function () {
        window.setTimeout(layoutAnnotations, 60);
      });
      return group;
    },
  },
  {
    /* Chapter loops (Paul, Nov 16, 2026): the loops the chapter
       manages that branch off the NCT — Waboose Lake (Paul
       Bunyan State Forest, 3.64 mi assembled from OSM), Lake
       Erin (Chippewa National Forest, 0.62 mi from the Forest
       Service's own TrailNFS data), and Nelson Lake (Paul
       Bunyan State Forest, 1.25 mi from OSM, at the West-9 /
       West-10 segment boundary) plus the Lake Twentyone Trail
       connector (1.01 mi, OSM). ON by default: they are chapter
       tread, not an optional overlay. Teal, to read apart from
       the NCT green and the adopted-section amber; solid, unlike
       the dashed-red NCT reroutes. All lines have a small gap at
       the trailhead / parking area where the mapped tread ends —
       left open on purpose, no tread invented. Lines, so no spiderfy wiring. Each loop links to its
       AllTrails page (Paul, Nov 16, 2026 — Public Lands Program
       member; popups carry a "View on AllTrails" link). */
    id: "loops", label: "Chapter loops",
    title: "Three chapter-managed loops off the NCT: Waboose " +
      "Lake (Paul Bunyan State Forest), Lake Erin (Chippewa " +
      "National Forest) and Nelson Lake (Paul Bunyan State " +
      "Forest, West-9 / West-10 boundary)",
    file: "data/chapter-loops.geojson",
    onByDefault: true, group: "The trail",
    swatch: { kind: "line", color: "#0f766e" },
    build: function (gj) {
      return hitLine(gj, {
        color: "#0f766e", weight: 3, opacity: 0.9,
        lineCap: "round",
      }, function (f) {
        var p = f.properties;
        var h = popKicker("Chapter loop") + "<h3>" + esc(p.name) + "</h3>" +
          kvTable([
            ["Length", p.length_mi != null
              ? roundMi(p.length_mi) + " mi" : null],
            ["Source", p.source],
          ]) + "<p class='pop-note'>" + esc(p.gap_note || "") +
          "</p>";
        if (p.alltrails) h += "<p class='pop-note'><a href='" +
          esc(p.alltrails) + "' target='_blank' rel='noopener'>" +
          "View on AllTrails</a> &mdash; reviews, photos, directions</p>";
        h += popDataLink("chapter-loops");
        return h;
      });
    },
  },
  {
    /* ATV trails (Paul, Nov 16, 2026): Minnesota DNR OHV Trails,
       2026 season, FULL STATE — 6,968 segments, 3,357 GIS
       miles, 102 systems. Full state supersedes the 2-mile NCT
       corridor (769 segments, 184 mi) and the 5-mile clip idea,
       both Nov 16. Every feature is whole now, so the DNR
       miles field and the drawn length agree to 0.005 mi per
       feature — the corridor-boundary caveat is gone. Purple
       #762a83, the buildout viewer's ATV color, distinct from
       foot-tread green. OFF by default and LAZY. Popups mirror
       the buildout atvPopup rows. */
    id: "atv", label: "ATV trails",
    title: "Minnesota DNR OHV trails, 2026 season — 102 " +
      "systems, 3,357 GIS miles, full state",
    file: "data/motorized-atv.geojson",
    onByDefault: false, group: "Other trails",
    swatch: { kind: "line", color: "#762a83" },
    build: function (gj) {
      return hitLine(gj, {
        color: "#762a83", weight: 3, opacity: 0.85,
        lineCap: "round",
      }, atvPopup);
    },
  },
  {
    /* Dirt bike trails (Paul, Nov 16, 2026): Minnesota DNR OHV
       Trails, off-highway motorcycle (OHM) use, 2026 season,
       FULL STATE — 5,732 segments, 2,551 GIS miles, 78
       systems (supersedes the 2-mile corridor: 802 segments,
       190 mi). The OHV service carries ATV and OHM on the
       same features; a trail allowing both appears here and
       on the ATV layer. Magenta #c51b8a, near the ATV purple
       but clearly distinct at a glance. OFF by default and
       LAZY. Popup mirrors the ATV popup rows. */
    id: "ohm", label: "Dirt bike trails",
    title: "Minnesota DNR OHV dirt-bike (OHM) trails, 2026 " +
      "season — 78 systems, 2,551 GIS miles, full state",
    file: "data/motorized-ohm.geojson",
    onByDefault: false, group: "Other trails",
    swatch: { kind: "line", color: "#c51b8a" },
    build: function (gj) {
      return hitLine(gj, {
        color: "#c51b8a", weight: 3, opacity: 0.85,
        lineCap: "round",
      }, ohmPopup);
    },
  },
  {
    /* Snowmobile trails (Paul, Nov 16, 2026): Minnesota DNR
       snowmobile trails, FULL STATE — 276 features, 23,151 GIS
       miles, 191 systems (supersedes the 2-mile corridor: 36
       features, 588 mi). Icy blue #67a9cf, the buildout
       viewer's snow color. OFF by default and LAZY. Popups
       mirror the buildout snowPopup rows; the miles row says
       "Published miles" because the service's figure is the
       trail's published length. Statewide the drawn line is
       the whole feature, so the published figure matches the
       drawn length within 0.43 mi worst case — the old
       "system total vs drawn" gap (3,254 field vs 588 drawn)
       was a corridor-clip artifact, not a property of the
       field. */
    id: "snow", label: "Snowmobile trails",
    title: "Minnesota DNR snowmobile trails — 191 systems, " +
      "23,151 GIS miles, full state",
    /* Chunks 1–2 of the snowmobile file (Nov 28, 2026): the single
       36 MB file exceeds Cloudflare's 25 MB direct-upload limit,
       so the preview fell back to index.html for it. The two
       chunks merge into one FeatureCollection before build. */
    files: ["data/motorized-snow-1.geojson",
            "data/motorized-snow-2.geojson"],
    onByDefault: false, group: "Other trails",
    swatch: { kind: "line", color: "#67a9cf" },
    build: function (gj) {
      return hitLine(gj, {
        color: "#67a9cf", weight: 3, opacity: 0.85,
        lineCap: "round",
      }, snowPopup);
    },
  },
  {
    /* Bike trails (Paul, Nov 18, 2026): bike trails showed
       only on the base maps, never as their own layer — now
       grouped with the motorized layers. DNR state trails
       with use_bike = 1, FULL STATE — 364 features, 649.80
       GIS miles, 29 named trails — plus the Mesabi Trail
       from OpenStreetMap (73 ways, 96.15 GIS miles; the
       Mesabi is not in the DNR service and MnDOT's bikeways
       service is blocked from here, so OSM is the geometry
       and the popup says so). Total 437 features, 745.95 GIS
       miles. Orange #ea580c, distinct from ATV purple, OHM
       magenta, snow icy blue and SHT blue. OFF by default
       and LAZY. Popup names the trail and its surface/type;
       Mesabi popups carry the OSM-source caveat and the
       Wheel Pass note. Not in the layer, by the service's
       own flags: mountain-bike-only singletrack (368
       features, e.g. Cuyuna Lakes), the Blue Ox (unpaved,
       motorized) and the C.J. Ramstad / David Dill–Arrowhead
       trails (use_bike = 0); and no on-road bikeway — MnDOT's
       BIKEWAY service is unreachable here. */
    id: "bike", label: "Bike trails",
    title: "Bike trails — 29 DNR state trails + Mesabi Trail, " +
      "746 GIS miles, full state",
    file: "data/bike-trails.geojson",
    onByDefault: false, group: "Other trails",
    swatch: { kind: "line", color: "#ea580c" },
    build: function (gj) {
      return hitLine(gj, {
        color: "#ea580c", weight: 3, opacity: 0.85,
        lineCap: "round",
      }, bikePopup);
    },
  },
  {
    /* Proposed ATV trails (Paul, Nov 20, 2026): the ten
       measured proposals from the ATV GIS overlay (Nov 19-20),
       845.24 mi drawn. Red = crosses the NCT as drawn (Ice
       Cracking 10 crossings, Connect Four 1); gold = inside
       the 5-mi buffer with no crossing (TATR main, CR 89,
       Akeley, Pike River Bridge); slate = clear of the buffer
       (Voyageur Phase 2, Seven Beavers Connector, Seven Beaver
       CP 971506, TATR alternate). Unmappable proposals (North
       Star Connector, B1-B18) are NOT drawn — no geometry was
       invented. The U of M GIS 8501 proposed route line is
       student work and is never drawn. OFF by default and LAZY.
       Popups carry the measured figures and the caveats. */
    id: "atv-proposals", label: "Proposed ATV trails",
    title: "Proposed ATV trails — 10 measured proposals, 845 mi " +
      "drawn; 102 mi inside 5 mi of the NCT, 11 crossings",
    file: "data/atv-proposals.geojson",
    onByDefault: false, group: "Other trails",
    swatch: { kind: "line", color: "#c0392b" },
    build: function (gj) {
      return hitLine(gj, function (f) {
        var c = (f.properties || {}).class;
        return {
          color: c === "conflict" ? "#c0392b"
            : c === "in-buffer" ? "#b7950b" : "#7f8c8d",
          weight: 3, opacity: 0.9, lineCap: "round",
        };
      }, atvProposalPopup);
    },
  },
  {
    /* Proposed ATV crossings (Paul, Nov 20, 2026): the 11
       measured crossings of the NCT by proposed ATV trails —
       10 from Ice Cracking (Becker County, Two Inlets State
       Forest corridor) and 1 from Connect Four (Mesabi Trail
       ~8 mi WSW of Ely, where the NCT and the reroute share
       tread). Red discs, one per crossing as drawn; schematic
       sources carry ±300 m digitizing tolerance, so an
       individual crossing could shift or merge. OFF by default
       and LAZY, toggled with the proposals layer. */
    id: "atv-proposal-crossings", label: "Proposed ATV crossings",
    title: "Proposed ATV crossings of the NCT — 11 as drawn " +
      "(10 Ice Cracking, 1 Connect Four)",
    file: "data/atv-proposal-crossings.geojson",
    onByDefault: false, group: "Other trails",
    swatch: { kind: "pin", color: "#c0392b" },
    build: function (gj) {
      return L.geoJSON(gj, {
        pointToLayer: function (f, latlng) {
          return L.circleMarker(latlng, {
            radius: 5, color: "#ffffff", weight: 1.5,
            fillColor: "#c0392b", fillOpacity: 1,
          });
        },
        onEachFeature: function (f, l) { bindPop(l, atvCrossingPopup(f)); },
      });
    },
  },
  {
    /* Superior Hiking Trail (Paul, Nov 16, 2026): the SHT as
       carried in the Minnesota DNR state park trails service —
       553 features, 207.56 GIS miles (live pull Nov 16, 2026 —
       the service was down at wiring time, the first file came
       from the intersecting-trails inventory's raw pull and the
       live re-run superseded it: all 287 earlier features
       contained, no duplicates, measured 207.29 mi), the
       portions inside Minnesota state parks, about 67% of the
       ~310 mi published trail. The service does NOT carry the
       rest of the trail:
       the southern terminus approach (Jay Cooke) is missing,
       and the file's southernmost point sits 7,548 m from the
       NCT while the trail's true southern terminus is 936 m
       away. The line DOES touch the NCT at the northern
       terminus — 0 m at (-89.93524, 47.98833), the 270-degree
       Overlook near Grand Portage — and that is the only place
       the two trails meet. Blue #2563eb, distinct from the snow
       icy blue, the ATV purple and the OHM magenta. OFF by
       default and LAZY. Popup carries the coverage caveat in
       full; the DNR service's use/surface fields are blank, so
       the popup shows only the segment length. The Border Route
       Trail is now its own layer (id "brt") in the same
       "Partner Trails" subgroup below — the "no separate BRT
       layer" line from the morning is superseded. */
    id: "sht", label: "Superior Hiking Trail",
    title: "Superior Hiking Trail — 208 mi in Minnesota state " +
      "parks (DNR service; ~310 mi published). Meets the NCT " +
      "only at its northern terminus, Grand Portage",
    file: "data/superior-hiking-trail.geojson",
    onByDefault: false, group: "Other trails",
    subgroup: "Partner Trails",
    swatch: { kind: "line", color: "#2563eb" },
    build: function (gj) {
      return boldLine(gj, "#2563eb", shtPopup);
    },
  },
  {
    /* Border Route Trail (Paul, Nov 16, 2026): the BRT as its
       own layer — it shares tread with the NCT along the
       border, but Paul wants it listed with the other trails.
       USFS TrailNFS, trail no. 21007, Superior NF, class 2:
       24 features, 46.07 GIS miles measured in UTM 15N
       (gis_miles field 45.22; published ~65 mi). 80% of its
       vertices sit within 50 m of the map's Minnesota NCT
       line, none more than 350 m away — same tread, two
       surveys. Western end (-90.78325, 48.09088), eastern end
       at the Pigeon River (-89.95014, 47.99830), where the
       SHT's northern terminus also sits. Partner Trails
       subgroup with the SHT; bold line (weight 5, opacity
       1.0, white casing) like the SHT. Red #b91c1c, distinct
       from the SHT blue, ATV purple, OHM magenta, snow icy
       blue and loops teal. OFF by default and LAZY. */
    id: "brt", label: "Border Route Trail",
    title: "Border Route Trail — 46 mi (USFS service; ~65 mi " +
      "published). Shares tread with the NCT along the border",
    file: "data/border-route-trail.geojson",
    onByDefault: false, group: "Other trails",
    subgroup: "Partner Trails",
    swatch: { kind: "line", color: "#b91c1c" },
    build: function (gj) {
      return boldLine(gj, "#b91c1c", brtPopup);
    },
  },
  {
    /* Driftless Hiking Trail (Paul, Nov 16, 2026): the built
       pieces only, assembled from OpenStreetMap by
       scripts/pull-driftless.py — Phoebe Point Trail (OSM way
       1248941083, 0.685 mi), Welsh Hills Trail inner route
       (OSM way 1248943005, 1.113 mi) and Knobs Road Trail
       (OSM way 1248953013, 2.457 mi) — plus the Welsh Hills
       outer loop (Ridge Section) traced from the conservancy's
       Welsh Hills trifold map (2.085 mi, approximate; OSM
       carries only the inner chord). 4 features, 6.34 GIS mi
       total. The Weaver Road segment is built (~1.1–1.5 mi)
       but is in neither OSM nor any published map, so it is
       not drawn. All four built segments are in Iowa County,
       WI (not Sauk County — the brief's county label was
       wrong; Spring Green village is Sauk County, the trail
       segments sit south of the river in Iowa County). No
       planned-route layer: no published GIS geometry for the
       planned ~100-mile loop exists, and the corridor is not
       definable as a line from the published descriptions —
       see docs/driftless-trail-2026-11-16.md. Partner Trails
       subgroup with the BRT + SHT; bold line (weight 5,
       opacity 1.0, white casing) like the other Partner
       Trails. Green #15803d, distinct from the BRT red, SHT
       blue, ATV purple, OHM magenta, snow icy blue, loops
       teal and near-BRT amber. OFF by default and LAZY. */
    id: "driftless", label: "Driftless Hiking Trail",
    title: "Driftless Hiking Trail — 6.3 mi built (OpenStreetMap; " +
      "Welsh outer loop traced from the conservancy map). " +
      "Built pieces only, NOT the full planned trail",
    file: "data/driftless-trail.geojson",
    onByDefault: false, group: "Other trails",
    subgroup: "Partner Trails",
    swatch: { kind: "line", color: "#15803d" },
    build: function (gj) {
      return boldLine(gj, "#15803d", driftlessPopup);
    },
  },
  {
    /* Trails near the Border Route & SHT (Paul, Nov 16, 2026):
       the 28 named Superior NF / BWCAW trails from the
       intersecting-trails inventory (sections A + F) that meet
       the NCT in the Arrowhead — 53 features, 113.69 GIS
       miles measured (field ~112.4). 13 touch the BRT tread
       (0 m); 3 meet the NCT within ~700 m of it; 4 meet the
       NCT just west of the BRT's western end (within ~4 km,
       including the Kekekabic, the BRT's western connector);
       8 meet the NCT further west on the Arrowhead approach
       (Ely / BWCAW, 38–60+ km from the BRT line). Nearest any
       comes to the SHT line is 7.2 km (South Fowl ATV) — no
       inventory trail meets the SHT itself. Amber #d97706,
       distinct from every other trail colour. OFF by default
       and LAZY. Popup carries the type + what each trail
       meets. */
    id: "near-brt-sht", label: "Trails near the Border Route & SHT",
    title: "Named trails near the Border Route Trail and " +
      "Superior Hiking Trail — 28 trails, 114 GIS miles (USFS)",
    file: "data/near-brt-sht.geojson",
    onByDefault: false, group: "Other trails",
    swatch: { kind: "line", color: "#d97706" },
    build: function (gj) {
      return hitLine(gj, {
        color: "#d97706", weight: 3, opacity: 0.85,
        lineCap: "round",
      }, nearPopup);
    },
  },
  {
    /* BWCAW portages & connectors (Paul, Nov 16, 2026): the 26
       named lake-to-lake portages and campsite spurs from the
       intersecting-trails inventory (section G) — 39 features,
       20.50 GIS miles measured (field 20.62). Each meets the
       NCT at 0–44.7 m along the Border Route / BWCAW tread.
       Portages, not hiking trails: their own light layer, OFF
       by default and LAZY — thin stone dashed line so they
       read as portages and do not clutter the hiking trails. */
    id: "bwca-portages", label: "BWCAW portages & connectors",
    title: "BWCAW portages & connectors — 26 named, 21 GIS " +
      "miles (USFS)",
    file: "data/bwca-portages.geojson",
    onByDefault: false, group: "Other trails",
    swatch: { kind: "line", color: "#a8a29e" },
    build: function (gj) {
      return hitLine(gj, {
        color: "#a8a29e", weight: 2, opacity: 0.7,
        dashArray: "4 4", lineCap: "round",
      }, portagePopup);
    },
  },
  {
    /* Boundary markers delineate the adopted sections and have
       their own toggle (Paul, Nov 11, 2026: "Adoption segment
       ends"). The INITIAL state is derived once from the Adopted
       sections toggle (defaultFrom, applied in the panel builder
       and in applyHash); after load the two toggles are fully
       independent — sections no longer drag the ends with them.
       Chapter termini are the separate "termini" layer below and
       stay on independently. */
    id: "boundaries", label: "Adoption segment ends",
    file: "data/boundaries.geojson", onByDefault: true,
    group: "The trail", defaultFrom: "stretches",
    swatch: { kind: "bar", color: COLORS.tick },
    build: function (gj) {
      /* Each boundary is a bar struck ACROSS the line, perpendicular
         to the trail's bearing at that point (tick endpoints computed
         by the site-data build), with NO text: Paul's design
         corrections (2026-11-10): bars, not dots, and nothing
         labelled at segment ends. The bar's length SCALES WITH ZOOM
         up to a cap (see layoutTickSet). Softened in v4 (DESIGN
         D5): slate core, lighter casing — authority without
         shouting over the section names. */
      var items = [];
      gj.features.forEach(function (f) {
        if (!(f.properties.trail_miles>0)) return;
        if (f.properties.chapter_end || !f.properties.tick) return;
        var t = f.properties.tick;
        var casing = L.polyline([], { renderer: canvasFor(),
          interactive: false, color: COLORS.casing, weight: 5,
          opacity: 0.85 });
        var core = L.polyline([], { renderer: canvasFor(),
          interactive: false, color: COLORS.tick, weight: 2.75,
          opacity: 1 });
        items.push({ casing: casing, core: core, feature: f,
          center: L.latLng(f.geometry.coordinates[1],
                           f.geometry.coordinates[0]),
          dir: [t[1][0] - t[0][0], t[1][1] - t[0][1]],
          maxLen: 1600,
          baseLen: map.distance(L.latLng(t[0][1], t[0][0]),
                                L.latLng(t[1][1], t[1][0])) });
        casing.addTo(boundaryTickGroup);
        core.addTo(boundaryTickGroup);
      });
      boundaryTickItems = items;
      layoutTicks();
      window.setTimeout(layoutAnnotations, 60);
      return boundaryTickGroup;
    },
  },
  {
    /* S1 measured spine: a slate numeral on the line every 10
       chapter miles from the west end, placed by the annotation
       pass at section-name priority. The 5-mile points ride the
       same layer, CSS-hidden on screen, so print can show the
       5-mile cadence (S5). No toggle of its own — it is
       annotation, like the section names. These are RELATIVE
       miles from the west end, never NCT/state miles. */
    id: "chainage", label: "Chainage (miles from west end)",
    file: "data/chainage.geojson", onByDefault: true,
    hiddenToggle: true,
    build: function (gj) {
      var group = L.layerGroup();
      chainageGroupRef = group;
      chainageItems = [];
      gj.features.forEach(function (f) {
        if (!(f.properties.trail_miles>0)) return;
        var c = f.geometry.coordinates;
        var ll = L.latLng(c[1], c[0]);
        var ten = !!f.properties.every10;
        var m = L.marker(ll, {
          interactive: false, keyboard: false,
          icon: L.divIcon({
            className: "map-label chainage-label", iconSize: [0, 0],
            html: "<span class='ch-num" + (ten ? "" : " five") +
              "'>" + f.properties.miles_from_west + "</span>",
          }),
        });
        chainageItems.push({ marker: m, latlng: ll,
          miles: f.properties.miles_from_west, every10: ten });
        /* 5-mile markers are added unconditionally (print shows
           them; screen CSS hides them). The annotation pass adds
           and removes the 10-mile markers by collision. */
        if (!ten) group.addLayer(m);
      });
      group.on("add", function () {
        window.setTimeout(layoutAnnotations, 60);
      });
      return group;
    },
  },
  {
    id: "termini", label: "Chapter boundaries",
    file: "data/boundaries.geojson", onByDefault: true, group: "The trail",
    swatch: { kind: "bar", color: CHAPTER_COLORS.ITM },
    build: function (gj) {
      var ends = gj.features.filter(function (f) {
        return f.properties.chapter_end;
      });
      ends.sort(function (a, b) {
        return a.geometry.coordinates[0] - b.geometry.coordinates[0];
      });
      var group = L.layerGroup();
      layoutTicks();
      window.setTimeout(layoutAnnotations, 60);
      ends.forEach(function (f, i) {
        var c = f.geometry.coordinates;
        var which = i === 0 ? "west end"
          : (i === ends.length - 1 ? "east end" : "end");
        /* The chapter's own ends get the same visual language as
           the section boundaries, with more weight: the tick
           stretched to ~56 px on screen (≈2.5× the section ticks,
           floored at ~280 m, capped at 4.2 km), in chapter green
           with a white casing, plus the terminus name (the chapter
           delineation Paul asked for — section ends stay
           unlabelled, chapter ends are labelled). */
        if (f.properties.tick) {
          var t = f.properties.tick;
          var casing = L.polyline([], { renderer: canvasFor(),
            interactive: false, color: COLORS.casing, weight: 8,
            opacity: 0.9 });
          var core = L.polyline([], { renderer: canvasFor(),
            interactive: false, color: COLORS.trail, weight: 4.5,
            opacity: 1 });
          group.addLayer(casing);
          group.addLayer(core);
          terminusTickItems.push({
            casing: casing, core: core,
            center: L.latLng(c[1], c[0]),
            dir: [t[1][0] - t[0][0], t[1][1] - t[0][1]],
            baseLen: map.distance(L.latLng(t[0][1], t[0][0]),
                                  L.latLng(t[1][1], t[1][0])) * 2,
            px: 56, maxLen: 4200,
          });
        }
        group.addLayer(L.marker([c[1], c[0]], {
          interactive: false, keyboard: false,
          icon: L.divIcon({
            className: "map-label terminus-label", iconSize: [0, 0],
            html: "<span>Itasca Moraine — " + which + "</span>",
          }),
        }));
      });
      return group;
    },
  },
  {
    id: "gaps", label: "Adoption gap",
    file: "data/gaps.geojson", onByDefault: true, group: "The trail",
    swatch: { kind: "line", color: GAP_CORE_STYLE.color, dashed: true },
    build: function (gj) {
      var casing = L.geoJSON(gj, { renderer: canvasFor(),
                                   style: gapCasingStyle });
      gapCasingLayer = casing;
      var core = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: GAP_CORE_STYLE,
        onEachFeature: function (f, l) {
          var item = {
            type: "gap", name: f.properties.gap_id || "GAP-W",
            feature: f, layer: l, chainage: 0,
          };
          registerWalkItem(item);
          l.on("click", function () {
            suppressMapClear = true;
            window.setTimeout(function () {
              suppressMapClear = false;
            }, 0);
            selectSection(item, "map");
          });
          l.on("mouseover", function (e) {
            armChip(l, f, e.latlng, { direction: "top", offset: [0, -8] });
          });
          l.on("mouseout", closeChip);
        },
      });
      /* The gap carries its name on the map (DESIGN D4), in the
         terminus-label idiom but the gap's voice, at z ≥ 9. */
      var labelGroup = L.layerGroup();
      gapLabelGroupRef = labelGroup;
      gj.features.forEach(function (f) {
        if (!(f.properties.trail_miles>0)) return;
        var parts = featureLatLngs(f);
        if (!parts.length) return;
        var center = L.latLngBounds(parts[0]).getCenter();
        var lenTxt = f.properties.length_mi != null
          ? f.properties.length_mi.toFixed(1) : "?";
        var m = L.marker(center, {
          keyboard: false,
          icon: L.divIcon({
            className: "map-label gap-label", iconSize: [0, 0],
            html: "<span>Not adopted — " + lenTxt + " mi</span>",
          }),
        });
        m.on("click", function () {
          suppressMapClear = true;
          window.setTimeout(function () {
            suppressMapClear = false;
          }, 0);
          if (gapWalkItem) selectSection(gapWalkItem, "map");
        });
        gapLabelMarkers.push(m);
      });
      gapCoreLayer = core;
      var group = L.featureGroup([casing, core, labelGroup]);
      gapsGroupRef = group;
      group.bringToFront = function () {
        casing.bringToFront();
        core.bringToFront();
      };
      group.on("add", function () {
        window.setTimeout(layoutGapLabels, 30);
        window.setTimeout(updateGapMarch, 30);
      });
      return group;
    },
  },
  {
    /* M2: the state (NCTA) half-mile points, snapped to the drawn
       lines in the site build. Whole miles wear the slate disc
       with a white ring; halves a smaller plain dot. Labels are
       the bare state-mile number, whole miles only at Z3+ (halves
       at Z4), placed by the unified annotation pass at the lowest
       priority. Default OFF — this is a second mileage reckoning
       on the face (see M3 in the spec) and stays opt-in. */
    id: "milemarkers", label: "NCTA mile markers",
    title: "NCTA mileage — a different reckoning from the " +
      "chapter tracker's miles",
    file: "data/milemarkers.geojson", onByDefault: false,
    group: "The trail",
    swatch: { kind: "pin", color: COLORS.tick },
    build: function (gj) {
      mileLabelItems = [];
      var layer = L.geoJSON(gj, {
        pointToLayer: function (f, latlng) {
          var whole = f.properties.index_ === "Index";
          var m = L.circleMarker(latlng, whole ? {
            radius: 3.5, color: "#ffffff", weight: 1.5,
            fillColor: COLORS.tick, fillOpacity: 1,
          } : {
            radius: 2, color: COLORS.tick, weight: 0,
            fillColor: COLORS.tick, fillOpacity: 0.75,
          });
          if (f.properties.label != null) {
            m.bindTooltip(String(f.properties.label), {
              permanent: true, direction: "top", offset: [0, -6],
              className: "mile-label", interactive: false,
            });
            mileLabelItems.push({ layer: m, isHalf: !whole,
              latlng: latlng, num: f.properties.label });
          }
          return m;
        },
      });
      layer.on("add", function () {
        window.setTimeout(layoutAnnotations, 60);
      });
      return layer;
    },
  },
  {
    /* Parcels — ownership (Paul, Dec 25, 2026): ONE statewide
       layer replacing Parcels / Driftless / Arrowhead /
       Arrowhead ownership / Star of the North. Crossed +
       adjoining parcels along the whole Minnesota NCT, plus
       the full Arrowhead reroute polygon set, colored by
       ownership class (scripts/
       build_parcels_ownership_statewide.py). OFF by default
       and LAZY — nothing fetches until first checked. */
    id: "parcels-ownership",
    label: "Parcels — ownership",
    title: "Crossed + adjoining parcels statewide and the Arrowhead reroute polygon, by ownership class; dashed = trail crosses, agreement unknown; owner + taxpayer of record complete (Paul, Dec 29 2026)",
    file: "data/parcels-ownership.geojson",
    onByDefault: false, group: "Land ownership",
    swatch: { kind: "fill", color: "#facc15", border: "#a16207" },
    build: function (gj) {
      var polys = L.geoJSON(gj, { renderer: canvasFor(), style: ownershipStyle,
        onEachFeature: function (f, l) { bindPop(l, ownershipPopup(f)); } });
      ownershipLayerRef = polys;
      /* At corridor zoom most crossed parcels are a few pixels;
         a class-colored centroid dot (bbox centre) keeps the
         classification readable until zoom 11, where the parcel
         polygons themselves carry it. */
      var dots = L.layerGroup();
      gj.features.forEach(function (f) {
        if (!(f.properties.trail_miles>0)) return;
        var b = L.geoJSON(f).getBounds(), c = OWNERSHIP_STYLES[
          f.properties.ownership_class] || OWNERSHIP_STYLES.unknown;
        var m = L.circleMarker(b.getCenter(), { renderer: canvasFor(),
          radius: 6, color: c[1], weight: 1.5, fillColor: c[0],
          fillOpacity: 0.95 });
        bindPop(m, ownershipPopup(f));
        dots.addLayer(m);
      });
      ownershipDotsRef = dots;
      var group = L.layerGroup([polys, dots]);
      group.bringToFront = function () {
        polys.bringToFront(); dots.eachLayer(function (l) {
          if (l.bringToFront) l.bringToFront(); });
      };
      return group;
    },
  },
  {
    /* Government-owned lands (Paul, Nov 18, 2026): the "who do I
       talk to" layer, immediately next to Parcels in the panel.
       Ownership-class coverage in the Minnesota NCT corridor
       (2-mile buffer, same as timber) from the MnGeo
       government-owned service, with kind refinements from the DNR
       school-trust polygons (Land trust), DNR managed areas (State
       Forest / State Park / State Recreation Area / State Wayside),
       USFS proclaimed boundaries + Tamarac NWR (Federal kinds), and
       the reservation boundaries (Tribal). One layer, category
       styling; the popup names the managing entity first. Private
       land has NO geometry here — the service covers government
       land only, and a complement would mislabel lakes and roads
       as private; private ownership is parcel-level and lives in
       the Parcels layer (see the legend note). Hubbard County has
       no coverage in the service; DNR statutory park/forest
       polygons clipped to Hubbard are drawn as gap-fill features
       and flagged. OFF by default and LAZY like parcels. Display
       adjustable later (Paul): colors, split into per-category
       toggles, or on-by-default are all open. */
    id: "gov-owned", label: "Government-owned lands",
    title: "Who owns the ground — the entity to talk to / work with",
    file: "data/government-owned-lands.geojson",
    onByDefault: false, group: "Land ownership",
    swatch: { kind: "fill", color: "#1d4ed8", border: "#1e3a8a" },
    build: function (gj) {
      return L.geoJSON(gj, {
        renderer: canvasFor(),
        style: govOwnedStyle,
        onEachFeature: function (f, l) { bindPop(l, govOwnedPopup(f)); },
      });
    },
  },
  {
    /* Leech Lake Reservation (Paul, Nov 11, 2026 — "put a
       specific polygon in for native nations"): the federal
       reservation boundary as published by the Bureau of
       Indian Affairs (AIAN Land Area Representation, LAR0033
       "Leech Lake"), pulled by
       scripts/pull_leech_lake_reservation.py. Switched from
       Census TIGER/Line the same day: the Census polygon
       stitched its southern lobe on with a ~5 m bridge that
       rendered as the boundary crossing itself; BIA draws the
       lobe as a separate polygon with a ~210 m gap. OFF by
       default and LAZY like parcels — nothing fetches
       data/leech-lake-reservation.geojson until the box is
       first checked. A quiet violet fill + outline, under the
       trail: a context layer, not a claim. The popup carries
       the source + vintage and the honest line (published
       boundary, not a legal survey). 2.34 mi of the depicted
       trail (Chip-12) lies inside. */
    id: "leechlake", label: "Leech Lake Reservation",
    title: "Leech Lake Reservation boundary (Leech Lake Band " +
      "of Ojibwe) — Bureau of Indian Affairs, AIAN-LAR",
    file: "data/leech-lake-reservation.geojson",
    onByDefault: false, group: "Land ownership",
    swatch: { kind: "fill", color: "#8e86c2", border: "#5e548e" },
    build: function (gj) {
      var group = L.layerGroup();
      var poly = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: {
          color: "#5e548e", weight: 2,
          fillColor: "#8e86c2", fillOpacity: 0.13,
        },
        onEachFeature: function (f, l) {
          bindPop(l, leechLakePopup(f));
        },
      });
      group.addLayer(poly);
      gj.features.forEach(function (f) {
        if (!(f.properties.trail_miles>0)) return;
        var p = f.properties;
        if (p.label_lat == null || p.label_lon == null) return;
        group.addLayer(L.marker(
          L.latLng(p.label_lat, p.label_lon), {
            keyboard: false, interactive: false,
            icon: L.divIcon({
              className: "reservation-label-wrap",
              iconSize: [170, 18], iconAnchor: [85, 9],
              html: "<span class='reservation-label'>" +
                "Leech Lake Reservation</span>",
            }),
          }));
      });
      return group;
    },
  },
  {
    /* White Earth Reservation (Nov 16, 2026 — the trail crosses
       White Earth, ~19 mi, and it was the only crossing
       reservation without a boundary layer; Leech Lake already
       had one): the federal reservation boundary as published by
       the Bureau of Indian Affairs (AIAN Land Area Representation,
       LAR0051 "White Earth"), pulled by
       scripts/pull_white_earth_reservation.py — the same source
       and the same pull pattern as Leech Lake. MultiPolygon, 39
       polygons, 1,337 vertices: one large main body (745,723 ac)
       plus 38 small trust parcels inside/near it. BIA's GISACRES
       attribute (1,621,000 ac) contradicts its own geometry by
       the same ~2.17x ratio as Leech Lake's and is NOT used; the
       area is geometry-measured (748,098 ac, UTM 15N). OFF by
       default and LAZY like Leech Lake and parcels — nothing
       fetches data/white-earth-reservation.geojson until the box
       is first checked. A quiet purple fill + outline, under the
       trail: a context layer, not a claim. The popup carries the
       source + vintage and the honest line (published boundary,
       not a legal survey). 19.15 mi of the depicted trail lies
       inside, all LLC chapter (measured against both the
       statewide NCT line and the chapter line, geodesic and UTM
       agreeing; the reservation survey independently measured
       the same 19.15 mi). */
    id: "whiteearth", label: "White Earth Reservation",
    title: "White Earth Reservation boundary (White Earth Nation) — Bureau of Indian Affairs, AIAN-LAR",
    file: "data/white-earth-reservation.geojson",
    onByDefault: false, group: "Land ownership",
    swatch: { kind: "fill", color: "#c084fc", border: "#7e22ce" },
    build: function (gj) {
      var group = L.layerGroup();
      var poly = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: {
          color: "#7e22ce", weight: 2,
          fillColor: "#c084fc", fillOpacity: 0.13,
        },
        onEachFeature: function (f, l) {
          bindPop(l, whiteEarthPopup(f));
        },
      });
      group.addLayer(poly);
      gj.features.forEach(function (f) {
        if (!(f.properties.trail_miles>0)) return;
        var p = f.properties;
        if (p.label_lat == null || p.label_lon == null) return;
        group.addLayer(L.marker(
          L.latLng(p.label_lat, p.label_lon), {
            keyboard: false, interactive: false,
            icon: L.divIcon({
              className: "reservation-label-wrap",
              iconSize: [170, 18], iconAnchor: [85, 9],
              html: "<span class='reservation-label'>" +
                "White Earth Reservation</span>",
            }),
          }));
      });
      return group;
    },
  },
  {
    /* Wildfire incidents, live (Paul, Nov 28, 2026 — real-time
       feeds under "The land"): NIFC WFIGS current perimeters +
       incident points (IRWIN), clipped to the corridor bbox and
       re-fetched every time the box is checked — the service
       refreshes about every 5 minutes. OFF by default and LAZY:
       nothing fetches until the box is first checked. Points
       are only the incidents with no perimeter, so a fire never
       draws twice. Verified live Nov 28, 2026 (28 perimeters /
       265 incidents nationwide that day; 0 in the corridor —
       the honest empty state, shown in the corner chip). */
    id: "fireincidents", label: "Wildfire incidents (live)",
    title: "Current wildfires and prescribed fires near the trail — NIFC WFIGS (IRWIN), refreshed each time you turn it on. Perimeters don't exist for every fire; points mark the rest.",
    noFetch: true, onByDefault: false, group: "The land", subgroup: "Real-time feeds",
    swatch: { kind: "fill", color: "#dc2626", border: "#7f1d1d" },
    build: function () { return L.layerGroup(); },
    refresh: refreshFireIncidents,
    panelExtra: function (label) {
      var note = document.createElement("div");
      note.className = "key-note";
      note.textContent = "Source: NIFC WFIGS via IRWIN — live. " +
        "Not every fire has a perimeter; points mark the rest.";
      label.parentNode.insertBefore(note, label.nextSibling);
    },
  },
  {
    /* Fire hotspots — VIIRS (Paul, Nov 28, 2026): heat
       detections from the VIIRS satellite (NOAA-20), latest
       day, via NASA GIBS — no key. A dot is a 375 m pixel
       with detected heat, not a fire of that size, and heat is
       not a confirmed fire. Set FIRMS_MAP_KEY (above) to serve
       live 24-hour FIRMS data instead. */
    id: "firehotspots-viirs", label: "Fire hotspots — VIIRS (375 m)",
    title: "Heat detections from VIIRS (NOAA-20), latest day — heat, not confirmed fires. A dot is a 375 m pixel with detected heat, not a fire of that size.",
    noFetch: true, onByDefault: false, group: "The land", subgroup: "Real-time feeds",
    swatch: { kind: "pin", color: "#ea580c" },
    build: function () { return hotspotLayer("viirs"); },
    refresh: refreshHotspot,
  },
  {
    /* Fire hotspots — MODIS (Paul, Nov 28, 2026): heat
       detections from MODIS (Terra + Aqua combined), latest
       day, via NASA GIBS — no key. Coarser than VIIRS (1 km
       pixels) but the archive runs back to 2000 and Terra/Aqua
       pass at different times, so it adds coverage. Same
       FIRMS_MAP_KEY upgrade as VIIRS. */
    id: "firehotspots-modis", label: "Fire hotspots — MODIS (1 km)",
    title: "Heat detections from MODIS (Terra + Aqua combined), latest day — heat, not confirmed fires. Each pixel is 1 km: a dot marks heat somewhere in that square, not a 1 km fire.",
    noFetch: true, onByDefault: false, group: "The land", subgroup: "Real-time feeds",
    swatch: { kind: "pin", color: "#ea580c" },
    build: function () { return hotspotLayer("modis"); },
    refresh: refreshHotspot,
  },
  {
    /* Cass County FIM (forest inventory) stands, current,
       clipped to the corridor (6,472 stands). OFF by default
       and LAZY. An inventory, not a sale — stand_age 0 means
       unrecorded. Geometry simplified to ~22 m for the viewer;
       no stands dropped. */
    id: "logfim", label: "Cass forest stands (inventory)",
    title: "Cass County forest inventory stands — an inventory, not a sale",
    file: "data/logging-cass-fim-stands.geojson",
    onByDefault: false, group: "The land", subgroup: "Management",
    swatch: { kind: "fill", color: "#6b8e23", border: "#556b2f" },
    build: function (gj) {
      var layer = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: {
          color: "#556b2f", weight: 1,
          fillColor: "#6b8e23", fillOpacity: 0.18,
        },
        onEachFeature: function (f, l) { bindPop(l, logFimPopup(f)); },
      });
      return layer;
    },
  },
  {
    /* Announced January 2027 sales, mapped tracts (Paul,
       Dec 14, 2026): 42 tracts — Hubbard County Jan 4 (17) +
       DNR Bemidji Jan 13 Regular/Intermediate (25) — geocoded
       from appraisal legal descriptions to BLM cadNSDI PLSS
       aliquot parts and intersected with the trail
       (scripts/build_january_2027_tracts.py). Strong red with
       a dark edge to stand out over the base maps; the one
       tract whose legal unit crosses the trail (Hubbard H09,
       Lake George) fills darkest. OFF by default, lazy.
       Statewide Jan notices (Cloquet/NE/Sandstone) are listed
       in the announcements panel, not mapped. */
    id: "logjanuary",
    label: "To be auctioned — January 2027 tracts",
    subgroup: "Timber sales",
    title: "69 announced January 2027 tracts mapped from appraisal legal descriptions (Hubbard County Jan. 4; DNR Bemidji Jan. 13; DNR Central/Northwest sealed-bid Jan. 20-21, notices 4409/4410/4352/4353 — the 2 Pine County tracts of 4410 are unmapped, BLM PLSS gap). Polygon = PLSS legal-description unit, not the cutting boundary. Darkest fill crosses the trail (2 tracts).",
    file: "data/timber-january-2027.geojson",
    onByDefault: false, group: "The land",
    swatch: { kind: "fill", color: "#dc2626", border: "#450a0a" },
    build: function (gj) {
      var layer = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: function (f) {
          var cross = (f.properties || {}).crosses_trail;
          return { color: "#450a0a", weight: timberWeight(),
            fillColor: cross ? "#7f1d1d" : "#dc2626",
            fillOpacity: cross ? 0.85 : 0.55 };
        },
        onEachFeature: function (f, l) {
          bindPop(l, logJan27Popup(f));
        },
      });
      layer._timberStyleFn = layer.options.style;
      timberLayerRefs.push(layer);
      return layer;
    },
    panelExtra: function (label) {
      var key = document.createElement("div");
      key.className = "tog-timber-key";
      key.innerHTML =
        "<div class='tog-timber-key-row'>" +
        "<span class='tog-swatch-fill' style='background:" +
        "rgba(220,38,38,0.55);border-color:#450a0a'></span>" +
        "Solid red = to be auctioned Jan. 2027 (legal-description " +
        "unit; cut is smaller)</div>" +
        "<div class='tog-timber-key-row'>" +
        "<span class='tog-swatch-fill' style='background:" +
        "#7f1d1d;border-color:#450a0a'></span>" +
        "Darkest red = legal unit crosses the trail (2 tracts)" +
        "</div>";
      label.parentNode.insertBefore(key, label.nextSibling);
    },
  },
  {
    /* Statewide timber, PLANNED (Paul, Nov 16, 2026 — planned
       first; Paul, Nov 17, 2026 — OFF by default at startup):
       2,407 features in the 2-mile corridor PLUS the Arrowhead
       reroute corridor (Paul, Dec 14, 2026 — timber layers
       included for the reroute) — both DNR stand-exam programs
       (10-yr 2,168 + annual 210) plus 29 upcoming sales.
       Renamed Nov 18, 2026 (Paul): "Planned harvests" →
       "Examined for future sale" — 2,378 of 2,407 are exams,
       and an exam is not a guaranteed sale; the 29 upcoming
       sales are the exception. Layer id
       stays logplanned; the `timing` property stays past |
       planned. OFF by default: the
       watch list is a toggle the reader turns on, not a layer
       the map opens with. Style is timberStyle: one red family
       for every seller (Dec 14, 2026, Paul — more red to stand
       out over the base maps), planned is a bright red fill
       (a near-term year >= 2024 fills stronger) — except the
       29 upcoming sales, which fill deeper red
       (TIMBER_SALE_FILL) so what is identified for sale reads
       first, and except the 1,500 features inside the Arrowhead
       reroute corridor, which fill darkest solid red
       (Nov 19, 2026, Paul). The toggle's swatch is that same
       bright red. Same file as the past toggle below;
       the second fetch of the same URL is served from the
       browser HTTP cache. */
    id: "logplanned", label: "Assessed for future sale — watch list",
    subgroup: "Timber sales",
    title: "Assessed for future sale statewide along the trail — the watch list. Amber fill = assessed/examined, not yet a sale; solid red fill = to be auctioned (29 identified upcoming sales). Black edge = inside the Arrowhead reroute corridor (1,500 features; corridor included in full since Dec 14, 2026). An exam is not a guaranteed sale.",
    file: "data/timber-sales-minnesota.geojson",
    onByDefault: false, group: "The land",
    swatch: { kind: "fill",
      color: "#f59e0b",
      border: "#92400e" },
    build: function (gj) {
      var planned = {
        type: "FeatureCollection",
        features: gj.features.filter(function (f) {
          return (f.properties || {}).timing === "planned";
        }),
      };
      var layer = L.geoJSON(planned, {
        renderer: canvasFor(),
        style: timberStyle,
        onEachFeature: function (f, l) { bindPop(l, logStatewidePopup(f)); },
      });
      layer._timberStyleFn = timberStyle;
      timberLayerRefs.push(layer);
      return layer;
    },
    /* Panel key (Paul, Nov 16, 2026 — past / future only):
       the legend lives under this toggle, inside the Timber
       sales subgroup — two rows, the two fills. */
    panelExtra: function (label) {
      var key = document.createElement("div");
      key.className = "tog-timber-key";
      var html = "<div class='tog-timber-key-title'>" +
        "Fill = status</div>";
      html += "<div class='tog-timber-key-row'>" +
        "<span class='tog-swatch-fill' style='background:" +
        "rgba(245,158,11,0.60);border-color:#92400e'></span>" +
        "Amber fill = assessed for future sale — not yet a sale</div>";
      html += "<div class='tog-timber-key-row'>" +
        "<span class='tog-swatch-fill' style='background:" +
        "rgba(220,38,38,0.85);border-color:#450a0a'></span>" +
        "Solid red fill = to be auctioned — identified upcoming sale (29; January tracts in layer above)</div>";
      html += "<div class='tog-timber-key-row'>" +
        "<span class='tog-swatch-fill' style='background:transparent;" +
        "border:2px solid #111827'></span>" +
        "Black edge = inside the Arrowhead reroute corridor (1,500)</div>";
      html += "<div class='tog-timber-key-row'>" +
        "<span class='tog-swatch-fill' style='background:" +
        "rgba(107,114,128,0.15);border:1px dashed #374151'></span>" +
        "Dashed gray outline = already auctioned (past/sold)</div>";
      key.innerHTML = html;
      label.parentNode.insertBefore(key, label.nextSibling);
    },
  },
  {
    /* Statewide timber, PAST (Paul, Nov 16, 2026): 428 sold /
       completed sales in the 2-mile + Arrowhead reroute
       corridors (Dec 14, 2026) — county sales 337 + USFS EDW 91.
       OFF by default and LAZY: historical context. Style is
       timberStyle: dashed gray outline, faint gray fill —
       except the 101 past sales inside the reroute corridor,
       which fill darkest solid red (Nov 19, 2026, Paul).
       The toggle's swatch is the same bright red, faded. */
    id: "logpast", label: "Auctioned — past timber sales",
    subgroup: "Timber sales",
    title: "Already auctioned — sold/completed timber sales statewide along the trail and inside the Arrowhead reroute corridor (428). Dashed gray outline with faint gray fill = auctioned/past. Black edge = inside the Arrowhead reroute corridor.",
    file: "data/timber-sales-minnesota.geojson",
    onByDefault: false, group: "The land",
    swatch: { kind: "fill",
      color: "#6b7280",
      border: "#374151", opacity: 0.45 },
    build: function (gj) {
      var past = {
        type: "FeatureCollection",
        features: gj.features.filter(function (f) {
          return (f.properties || {}).timing === "past";
        }),
      };
      var layer = L.geoJSON(past, {
        renderer: canvasFor(),
        style: timberStyle,
        onEachFeature: function (f, l) { bindPop(l, logStatewidePopup(f)); },
      });
      layer._timberStyleFn = timberStyle;
      timberLayerRefs.push(layer);
      return layer;
    },
  },
  {
    /* NWI wetlands, classified for trail routing (Paul, Nov 18, 2026
       — GO): 91,479 polygons in the 2-mile corridor around the
       statewide trail line, 321,582.9 ac — MAYBE 85,155 (181,967 ac),
       NO-GO 6,324 (139,616 ac). Pulled Nov 18 from the USFWS
       national NWI service on ArcGIS Online (the brief's fws.gov
       URL 404s; the DNR service is token-gated); Minnesota content
       is the DNR June 2019 update. Classification W1–W10 / C1–C4
       from the Nov 18 sweep — water regime drives the call (A/B
       turnpike/puncheon, C/E bog bridge/boardwalk, F short
       boardwalk only, H open water NO-GO); every judgment stays
       labeled (WETLAND_RULES above, SOURCES.md). No GO features
       exist in the file: GO is absence of a polygon (W1). OFF by
       default and LAZY. Style is wetlandStyle: MAYBE amber fill
       with a dashed edge, NO-GO solid red fill. The toggle's
       swatch is the amber MAYBE, the majority state. */
    id: "wetlands-nwi", label: "Wetlands (NWI) — trail routing",
    subgroup: "Wetlands + soils",
    title: "National Wetlands Inventory along the whole Minnesota trail, classified for trail routing. Amber dashed fill = MAYBE — short crossing only (bog bridge, boardwalk, turnpike or puncheon, by water regime). Solid red fill = NO-GO — avoid (open water, large bog, perennial riverine). Screening only: NWI is not a delineation.",
    /* Chunks 1–3 of the wetlands file (Nov 28, 2026): the single
       50 MB file exceeds Cloudflare's 25 MB direct-upload limit,
       so the preview fell back to index.html for it. The three
       chunks merge into one FeatureCollection before build. */
    files: ["data/wetlands-nwi-minnesota-1.geojson",
            "data/wetlands-nwi-minnesota-2.geojson",
            "data/wetlands-nwi-minnesota-3.geojson"],
    onByDefault: false, group: "The land",
    swatch: { kind: "fill",
      color: "#f59e0b",
      border: "#92400e" },
    build: function (gj) {
      var layer = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: wetlandStyle,
        onEachFeature: function (f, l) { bindPop(l, wetlandPopup(f)); },
      });
      return layer;
    },
    /* Panel key: the legend lives under this toggle, inside the
       Wetlands + soils subgroup — two rows, the two fills, plus
       the screening-only line. */
    panelExtra: function (label) {
      var key = document.createElement("div");
      key.className = "tog-timber-key";
      var html = "<div class='tog-timber-key-title'>" +
        "Fill = routing call</div>";
      html += "<div class='tog-timber-key-row'>" +
        "<span class='tog-swatch-fill' style='background:" +
        "rgba(245,158,11,0.35);border:1px dashed #92400e'></span>" +
        "Dashed amber fill = MAYBE — short crossing only</div>";
      html += "<div class='tog-timber-key-row'>" +
        "<span class='tog-swatch-fill' style='background:#dc2626;" +
        "border-color:#7f1d1d'></span>" +
        "Solid red fill = NO-GO — avoid</div>";
      html += "<div class='tog-timber-key-row'>" +
        "Screening only — not a delineation; field-check before routing</div>";
      key.innerHTML = html;
      label.parentNode.insertBefore(key, label.nextSibling);
    },
  },
/* NISAR wiring (added by scripts/build_nisar_corridor.py --stage wire).
   Layer id: nisar-gcov-rgb. Tiles: site/tiles/nisar-gcov-rgb/<date-set>/{z}/{x}/{y}.png
   The date-set directory is the mosaic's dates, e.g. 20261110-20261115.
   The date selector (Phase 2, 2026-12-01) swaps the <date-set>
   segment the same way the Sentinel-2 selector swaps its time
   window (see setS2Date): a <select> under the toggle in panelExtra,
   the corner chip following via showImageryDate(). Default is the
   corridor set 20261122-20261127; the second set is the Border
   Route Trail, single frame 041_D_064, 20 Nov 2026 (53 tiles). */
  {
    id: "nisar-gcov-rgb", label: "NISAR GCOV RGB — wetland routing",
    group: "Crossings & land", onByDefault: false,
    title: "NASA-ISRO NISAR L-band GCOV backscatter, RGB (HH, HV, HH/HV) — corridor only, 250 m either side of the trail + the Arrowhead reroute + the Star of the North trail. Scenes 20261122 to 20261127 (frames on different dates). Full native resolution. Blend with the basemap (multiply) is a checkbox under the layer in the panel, on by default.",
    file: null, noFetch: true,
    swatch: { kind: "line", color: "#db2777" },
    build: function () {
      /* Dedicated pane, z-index 250: directly above the basemap
         tiles (tilePane, 200) and below every vector overlay
         (overlayPane, 400; markerPane, 600). A basemap switch
         re-adds its tiles into tilePane, so it can never cover
         this layer — before this pane the layer lived in
         tilePane and a switch buried it (Paul, Nov 30: Bare
         Earth MN LiDAR made it vanish; the checkbox stayed on,
         the layer was covered, not removed). The strip can
         multiply with the basemap — that is a panel toggle
         (below), not the layer's rendering; transparent pixels
         stay transparent either way and vector overlays above
         are unaffected. */
      if (!map.getPane("nisarGcovPane")) {
        map.createPane("nisarGcovPane").style.zIndex = 250;
      }
      /* Blend is an option, not the rendering: read the panel
         toggle (checked by default) every time the layer is
         switched on, so the choice takes effect on re-enable
         too. Multiply blends the strip with the basemap beneath
         it (topo contours / hillshade show through); normal is
         a plain overlay. */
      var blendBox = document.getElementById("nisar-blend-toggle");
      map.getPane("nisarGcovPane").style.mixBlendMode =
        (blendBox && !blendBox.checked) ? "normal" : "multiply";
      var layer = L.tileLayer("tiles/nisar-gcov-rgb/" + nisarDateSet +
        "/{z}/{x}/{y}.png", {
        pane: "nisarGcovPane",
        minZoom: 8, maxZoom: 18, maxNativeZoom: 13, tms: false,
        attribution: "NISAR: NASA / ISRO / ASF",
      });
      layer.on("add", showImageryDate);
      layer.on("remove", showImageryDate);
      return layer;
    },
    panelExtra: function (label) {
      /* Blend toggle (Paul, Nov 30, 2026): multiply is an
         OPTION, not the layer's rendering. Checked by default,
         so the blended version is what he sees first. Applies
         live while the layer is on (the pane is restyled
         directly); the def's build() reads the box, so the
         choice also takes effect the next time the layer is
         switched on. Not persisted in the share hash — the
         hash only tracks layer ids. */
      var row = document.createElement("label");
      row.style.paddingLeft = "24px";
      var box = document.createElement("input");
      box.type = "checkbox";
      box.checked = true;
      box.id = "nisar-blend-toggle";
      row.appendChild(box);
      row.appendChild(document.createTextNode("Blend with basemap (multiply)"));
      row.title = "Multiply the radar strip with the basemap so topo contours and hillshade show through. Uncheck for a plain overlay.";
      box.addEventListener("change", function () {
        var pane = map.getPane("nisarGcovPane");
        if (pane) pane.style.mixBlendMode = box.checked ? "multiply" : "normal";
      });
      label.parentNode.insertBefore(row, label.nextSibling);
      /* Date-set selector (Phase 2, 2026-12-01): corridor
         20261122-20261127 by default, Border Route Trail 20261120
         as the second set. */
      var gcovDef = layerById("nisar-gcov-rgb");
      if (gcovDef) {
        nisarDateSelectRow(label, row, gcovDef, [
          ["20261122-20261127", "22–27 Nov 2026 — Walker corridor"],
          ["20261120", "20 Nov 2026 — Border Route Trail"],
        ], nisarDateSet, NISAR_GCOV_TITLES, function (v) { nisarDateSet = v; });
      }
    },
    popup: function () { return null; },
  },

  {
    /* DNR forest health survey 2025 (Paul, Nov 13, 2026 — "Wire
       the three ready layers"): 123 polygons in the corridor
       (10,084 ac), all year 2025 — eastern larch beetle 41,
       wind/tornado 35, flooding 13, unknown bark beetle 10,
       unknown 9, aspen decline 6, hardwood decline 5, larch
       casebearer 3, forest tent caterpillar 1. Pulled Nov 13 by
       working/land-layers/pull_land_layers.py. OFF by default
       and LAZY. The survey maps where damage was recorded in
       2025, not current condition. */
    id: "foresthealth", label: "Forest health + blowdown (2025)",
    title: "DNR forest health survey 2025 — damage in the corridor",
    file: "data/forest-health-2025.geojson",
    onByDefault: false, group: "The land", subgroup: "Management",
    swatch: { kind: "fill", color: "#dc2626", border: "#991b1b" },
    build: function (gj) {
      var layer = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: {
          color: "#991b1b", weight: 1.5,
          fillColor: "#dc2626", fillOpacity: 0.3,
        },
        onEachFeature: function (f, l) { bindPop(l, forestHealthPopup(f)); },
      });
      return layer;
    },
  },
  {
    /* DNR invasive terrestrial observations (Paul, Nov 13, 2026):
       5,551 reported sightings in the corridor (spotted knapweed
       3,263; common tansy 2,158; leafy spurge 62; buckthorn 61;
       garlic mustard 6; one emerald ash borer, 2023), observed
       2000–2026. Pulled Nov 13 by
       working/land-layers/pull_land_layers.py. OFF by default
       and LAZY (canvas-rendered dots — 5,551 points). Reported
       sightings, not a systematic survey. */
    id: "invasives", label: "Invasive species sightings",
    title: "DNR invasive terrestrial observations — reported sightings",
    file: "data/invasive-sightings.geojson",
    onByDefault: false, group: "The land", subgroup: "Management",
    swatch: { kind: "fill", color: "#7c3aed", border: "#5b21b6" },
    build: function (gj) {
      clearSpiderfyPins("invasives");
      var layer = L.geoJSON(gj, {
        renderer: canvasFor(),
        pointToLayer: function (f, latlng) {
          return L.circleMarker(latlng, {
            radius: 4, color: "#5b21b6", weight: 1,
            fillColor: "#7c3aed", fillOpacity: 0.6,
          });
        },
        onEachFeature: function (f, l) {
          bindPop(l, invasivesPopup(f));
          registerSpiderfyPin("invasives", l, f);
        },
      });
      return layer;
    },
  },
  {
    /* Chippewa National Forest Land Management Plan areas
       (Paul, Nov 13, 2026): 35 polygons, L2 Management Area
       only, all plan year 2004 (467,513 gis acres). Pulled Nov 13
       by working/land-layers/pull_land_layers.py; the summary
       line on each area is condensed from the plan's Chapter 3.
       OFF by default and LAZY. These are the plan's management
       areas (desired conditions), not a harvest schedule. */
    id: "chippewa-plan", label: "Chippewa Forest Plan areas (2004)",
    title: "Chippewa National Forest Land Management Plan (2004) areas",
    file: "data/chippewa-plan-areas.geojson",
    onByDefault: false, group: "The land", subgroup: "Management",
    swatch: { kind: "fill", color: "#64748b", border: "#475569" },
    build: function (gj) {
      var layer = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: {
          color: "#475569", weight: 1.5,
          fillColor: "#64748b", fillOpacity: 0.22,
        },
        onEachFeature: function (f, l) { bindPop(l, chippewaPlanPopup(f)); },
      });
      return layer;
    },
  },
  {
    /* BWSR RIM Reserve conservation easements, clipped to the
       corridor (40 easements, 3,370 ac — 38 perpetual riparian,
       1 limited cropland, 1 PWP). OFF by default and LAZY like
       the logging layers. One easement is expired and is carried
       honestly with its expiry in the popup. */
    id: "easements", label: "Conservation easements",
    title: "BWSR RIM conservation easements in the corridor",
    file: "data/easements.geojson",
    onByDefault: false, group: "Land ownership",
    swatch: { kind: "fill", color: "#0d9488", border: "#0f766e" },
    build: function (gj) {
      var layer = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: {
          color: "#0f766e", weight: 1.5,
          fillColor: "#0d9488", fillOpacity: 0.25,
        },
        onEachFeature: function (f, l) { bindPop(l, easementsPopup(f)); },
      });
      return layer;
    },
  },
  {
    id: "access", label: "Non-road access",
    title: "Forest roads, OHV, other trails",
    file: "data/access.geojson", onByDefault: false, group: "Around the trail",
    /* Removed from the panel Nov 13, 2026 (Paul: the road and
       access linework duplicates the basemaps' own roads).
       The data file stays on disk — delete this line to bring
       the layer back. */
    enabled: false,
    swatch: { kind: "line", color: ACCESS_STYLES.state_trail.color },
    build: function (gj) {
      var layer = L.geoJSON(gj, {
        renderer: canvasFor(),
        style: accessStyle,
        onEachFeature: function (f, l) {
          bindPop(l, accessPopup(f));
          wireContextHover(l, f, "access");
        },
      });
      accessLayerRef = layer;
      return layer;
    },
  },
  {
    id: "roads", label: "Roads", file: "data/roads.geojson",
    onByDefault: false, group: "Around the trail",
    /* Removed from the panel Nov 13, 2026 (Paul: the road and
       access linework duplicates the basemaps' own roads).
       The data file stays on disk — delete this line to bring
       the layer back. */
    enabled: false,
    swatch: { kind: "line", color: ROADS_STYLE.color },
    build: function (gj) {
      /* §2.10/§2.12: four class sublayers drawn C, B, F, A (minor
         roads settle first, arterials land on top). */
      var subs = ["C", "B", "F", "A"].map(function (cls) {
        return L.geoJSON({
          type: "FeatureCollection",
          features: gj.features.filter(function (f) {
            return (f.properties.road_class || "C") === cls;
          }),
        }, {
          renderer: canvasFor(),
          style: roadStyle,
          onEachFeature: function (f, l) {
            bindPop(l, roadPopup(f));
            wireContextHover(l, f, "road");
          },
        });
      });
      var group = L.featureGroup(subs);
      roadsGroupRef = group;
      group.bringToFront = function () {
        subs.forEach(function (s) { s.bringToFront(); });
      };
      return group;
    },
  },
  {
    /* Trail alerts (Paul, Nov 10, 2026 — "add a Trail alerts
       layer next round"): NCTA's own alert points (closures,
       storm damage, reroutes, new routes), pulled verbatim by
       scripts/pull_trail_alerts.py. OFF by default and LAZY like
       parcels — nothing fetches data/trail-alerts.geojson until
       the box is first checked. The marker is a red warning
       diamond in the gap red — deliberately unlike the Places
       letter discs and the orange asset pins. No zoom gate:
       five markers should never hide. Nested under NCTA Places
       (Paul, Nov 13, 2026) like Camping: it has no panel row of
       its own (hiddenToggle) — the Trail alerts sub-toggle
       under NCTA Places drives it. The separate "Trail alerts —
       all Minnesota" layer is gone the same day (Paul: "we
       don't need trail alerts MN"); its 22 points are NOT in
       this file, which stays the chapter's 5 alerts. */
    id: "alerts", label: "Trail alerts",
    title: "Trail alerts from the North Country Trail Association" +
      " — closures, storm damage, reroutes",
    file: "data/trail-alerts.geojson", onByDefault: false,
    group: "Around the trail", hiddenToggle: true,
    swatch: { kind: "alert", color: COLORS.gap },
    build: function (gj) {
      clearSpiderfyPins("alerts");
      return L.geoJSON(gj, {
        pointToLayer: function (f, latlng) {
          return L.marker(latlng, {
            keyboard: false,
            icon: L.divIcon({
              className: "alert-marker-wrap", iconSize: [18, 18],
              iconAnchor: [9, 9],
              html: "<span class='alert-marker'>" +
                "<span class='alert-glyph'>!</span></span>",
            }),
          });
        },
        onEachFeature: function (f, l) {
          bindPop(l, alertPopup(f));
          registerSpiderfyPin("alerts", l, f);
        },
      });
    },
  },
  {
    /* NCT reroutes (Paul, Nov 13, 2026 — renamed from "Trail
       reroutes — all Minnesota" and moved into The trail): the
       NCTA reroute LINES for the rest of the state (7 lines),
       pulled with the alerts above. The chapter extent has no
       reroute lines, so there is no chapter counterpart. OFF by
       default and LAZY. Drawn dashed red, above the trail line. */
    id: "alerts-mn-lines", label: "NCT reroutes",
    title: "NCTA reroute lines for the rest of Minnesota",
    file: "data/trail-alert-lines-minnesota.geojson",
    onByDefault: false, group: "The trail",
    swatch: { kind: "line", color: COLORS.gap },
    build: function (gj) {
      return L.geoJSON(gj, {
        renderer: canvasFor(),
        style: {
          color: COLORS.gap, weight: 3, opacity: 0.8,
          dashArray: "6 4", lineCap: "round",
        },
        onEachFeature: function (f, l) {
          var p = f.properties;
          bindPop(l, "<h3>" + esc(p.name || "Reroute") + "</h3>" +
            kvTable([
              ["Status", p.trail_stat],
              ["Length", p.length_mi != null
                ? roundMi(p.length_mi) + " mi" : null],
              ["Property", p.property],
              ["Managing authority", p.managing_authority],
              ["Special regulations", p.special_regs],
            ]) + "<p class='pop-note'>NCTA reroute line — the " +
            "alert point carries the detail.</p>");
        },
      });
    },
  },
  {
    /* Chapter places (Paul, Nov 10, 2026 — "we need to be able
       to add campsites"): the chapter's OWN place records,
       separate from NCTA's data so re-pulls never overwrite
       them. Seeded from the NCTA camping points (each seed
       supersedes its NCTA point — see build_gazetteer.py), then
       hand-maintained through Paul; no editing UI on the public
       map. OFF by default and LAZY like parcels and alerts —
       nothing fetches data/chapter-places.geojson until the box
       is first checked. Markers are deep-green chapter discs —
       deliberately unlike the paper Places discs, the red alert
       diamonds and the orange asset pins; a CLOSED place greys
       out under a red ring and a diagonal bar. No zoom gate:
       the chapter's own places should never hide. Renamed
       Camping and nested under NCTA Places (Paul, Nov 13,
       2026): it has no panel row of its own (hiddenToggle) —
       the Camping sub-toggle under NCTA Places drives it. */
    id: "chapterplaces", label: "Camping",
    title: "The chapter's own campsites",
    file: "data/chapter-places.geojson", onByDefault: false,
    group: "ITM inventory", hiddenToggle: true,
    swatch: { kind: "chapter", color: COLORS.trailDeep },
    build: function (gj) {
      clearSpiderfyPins("chapterplaces");
      var glyphs = { Parking: "P", Camping: "C", Water: "W",
                     Shelter: "S", Privy: "R" };
      return L.geoJSON(gj, {
        pointToLayer: function (f, latlng) {
          var p = f.properties;
          var glyph = glyphs[p.kind];
          var closedCls = p.status === "closed" ? " closed" : "";
          var html = glyph
            ? "<span class='chapter-disc" + closedCls + "'>" +
              glyph + "</span>"
            : "<span class='chapter-dot" + closedCls + "'></span>";
          return L.marker(latlng, {
            keyboard: false,
            icon: L.divIcon({
              className: "chapter-disc-wrap", iconSize: [19, 19],
              iconAnchor: [10, 10],
              html: html,
            }),
          });
        },
        onEachFeature: function (f, l) {
          bindPop(l, chapterPopupHtml(f));
          registerSpiderfyPin("chapterplaces", l, f);
        },
      });
    },
  },
  {
    /* Camping — Arrowhead (Paul, Nov 18, 2026): campsites for
       the Arrowhead chunk, same treatment as the chapter's own
       Camping layer — deep-green discs with a "C", OFF by
       default and LAZY. Contents are NCTA public waypoints
       (Point Data — Public), pulled by
       scripts/pull_arrowhead_points.py: the 6 Camping points
       within 2 km of the Arrowhead gap line (2 further Camping
       points in the bbox sit beyond 2 km and are not drawn).
       Names are carried exactly as published, including the two
       generic ones ("Camping", "Campsite"). The popup states
       each site's distance from the trail. */
    id: "campsites-arrowhead", label: "Camping — Arrowhead",
    title: "Campsites along the Arrowhead chunk (NCTA waypoints within 2 km of the trail)",
    file: "data/campsites-arrowhead.geojson",
    onByDefault: false, group: "Around the trail",
    swatch: { kind: "chapter", color: COLORS.trailDeep },
    build: function (gj) {
      clearSpiderfyPins("campsites-arrowhead");
      return L.geoJSON(gj, {
        pointToLayer: function (f, latlng) {
          return L.marker(latlng, {
            keyboard: false,
            icon: L.divIcon({
              className: "chapter-disc-wrap", iconSize: [19, 19],
              iconAnchor: [10, 10],
              html: "<span class='chapter-disc'>C</span>",
            }),
          });
        },
        onEachFeature: function (f, l) {
          var p = f.properties;
          bindPop(l, popKicker("Campsite") + "<h3>" + esc(p.name || "Campsite") + "</h3>" +
            kvTable([
              ["Type", p.subtype || p.type],
              ["Managing authority", p.owner],
              ["Chapter", p.chapter],
              ["Distance from the trail", p.dist_trail_km != null
                ? p.dist_trail_km + " km" : null],
              ["Description", p.description],
            ]) + "<p class='pop-note'>NCTA public waypoint (Point Data — Public); one of the campsites within 2 km of the Arrowhead gap line.</p>" + "<div class='pop-actions'>" + directionsHtml(f) + "</div>" + popDataLink("ncta-places"));
          registerSpiderfyPin("campsites-arrowhead", l, f);
        },
      });
    },
  },
  {
    /* Camping — Star of the North (Paul, Nov 18, 2026):
       campsites for the Star of the North chunk, same
       treatment as the chapter's own Camping layer — deep-green
       discs with a "C", OFF by default and LAZY. Contents are
       NCTA public waypoints (Point Data — Public), pulled by
       scripts/pull_stn_points.py: the 4 Camping points within
       2 km of the Star of the North line (1 further Camping
       point in the bbox, Hazel Lake Campsite, sits 7.57 km off
       the line and is not drawn). Names are carried exactly as
       published, including the generic one ("Campsite"). The
       popup states each site's distance from the trail. */
    id: "campsites-stn", label: "Camping — Star of the North",
    title: "Campsites along the Star of the North trail (NCTA waypoints within 2 km of the trail)",
    file: "data/campsites-stn.geojson",
    onByDefault: false, group: "Around the trail",
    swatch: { kind: "chapter", color: COLORS.trailDeep },
    build: function (gj) {
      clearSpiderfyPins("campsites-stn");
      return L.geoJSON(gj, {
        pointToLayer: function (f, latlng) {
          return L.marker(latlng, {
            keyboard: false,
            icon: L.divIcon({
              className: "chapter-disc-wrap", iconSize: [19, 19],
              iconAnchor: [10, 10],
              html: "<span class='chapter-disc'>C</span>",
            }),
          });
        },
        onEachFeature: function (f, l) {
          var p = f.properties;
          bindPop(l, popKicker("Campsite") + "<h3>" + esc(p.name || "Campsite") + "</h3>" +
            kvTable([
              ["Type", p.subtype || p.type],
              ["Managing authority", p.owner],
              ["Chapter", p.chapter],
              ["Distance from the trail", p.dist_trail_km != null
                ? p.dist_trail_km + " km" : null],
              ["Description", p.description],
            ]) + "<p class='pop-note'>NCTA public waypoint (Point Data — Public); one of the campsites within 2 km of the Star of the North trail.</p>" + "<div class='pop-actions'>" + directionsHtml(f) + "</div>" + popDataLink("ncta-places"));
          registerSpiderfyPin("campsites-stn", l, f);
        },
      });
    },
  },
  {
    /* DNR state forest campgrounds (Paul, Nov 18, 2026): the
       Minnesota DNR's state forest campground inventory within
       2 miles of the statewide trail — 2 sites, pulled by
       scripts/pull_dnr_campgrounds.py. A different manager with
       different rules from the NCTA/chapter campsites, so it
       gets its own toggle and its own disc letter ("D" for DNR,
       not the "C" of the NCTA campsites): rustic, first-come, no
       reservations, minimal facilities — the popup says so. OFF
       by default and LAZY. The Gulch Lake site coincides with
       the chapter's own Gulch Lakes Campground (9 m apart); both
       are kept, never merged. */
    id: "dnr-campgrounds", label: "DNR state forest campgrounds",
    title: "Minnesota DNR state forest campgrounds within 2 miles of the trail (rustic, first-come)",
    file: "data/dnr-campgrounds.geojson",
    onByDefault: false, group: "Around the trail",
    swatch: { kind: "chapter", color: COLORS.trailDeep },
    build: function (gj) {
      clearSpiderfyPins("dnr-campgrounds");
      return L.geoJSON(gj, {
        pointToLayer: function (f, latlng) {
          return L.marker(latlng, {
            keyboard: false,
            icon: L.divIcon({
              className: "chapter-disc-wrap", iconSize: [19, 19],
              iconAnchor: [10, 10],
              html: "<span class='chapter-disc'>D</span>",
            }),
          });
        },
        onEachFeature: function (f, l) {
          var p = f.properties;
          bindPop(l, popKicker("Campground") + "<h3>" + esc(p.name || "Campground") + "</h3>" +
            kvTable([
              ["Type", p.site_type],
              ["State forest", p.state_forest],
              ["County", p.county],
              ["Managing unit", p.admin_unit],
              ["DNR region", p.dnr_region],
              ["Distance from the trail", p.dist_trail_km != null
                ? p.dist_trail_km + " km" : null],
            ]) + "<p class='pop-note'>Minnesota DNR state forest campground — rustic, first-come, no reservations; minimal facilities. A different manager with different rules from the NCTA/chapter campsites.</p>" + "<div class='pop-actions'>" + directionsHtml(f) + "</div>" + popDataLink("dnr-campgrounds"));
          registerSpiderfyPin("dnr-campgrounds", l, f);
        },
      });
    },
  },
  {
    /* Bridge inventory — crossing opportunities (Paul, Nov 18,
       2026): existing highway bridges that might carry the trail,
       pairing with the right-of-way work around the Ely
       bottleneck. 80 structures, pulled by
       scripts/pull_nbi_bridges.py from the FHWA National Bridge
       Inventory 2025 (all-records file) — the MnDOT trans-bridges
       service was unreachable at the pull (token-gated on the
       MnGeo host, GDRS paths 404, mndotgis unreachable); NBI is
       the federal inventory fed by MnDOT's own inspection system,
       same structures and bridge numbers. Two tiers: Tier 1 —
       pedestrian/mixed-use bridges (service on = Pedestrian-
       bicycle or Highway-pedestrian) within 2 miles of the trail,
       30 structures; Tier 2 — highway bridges the trail passes
       within 400 m, 50 structures [JUDGMENT: the 400-m line is
       the call — a 2-mile vehicular net would be every county-
       road bridge in the corridor]. Closed (K) and not-yet-open
       (G) structures are excluded; blank open/closed codes are
       kept (the field does not apply to non-highway records).
       Marker is a "B" disc; Tier 1 reads first in the popup.
       OFF by default and LAZY. The Ely bottleneck crossings are
       in here: the twin MN 169 bridges over the Shagawa River
       (97320/97321) sit on the trail line itself. */
    id: "nbi-bridges", label: "Bridges — crossing opportunities",
    title: "Bridge inventory (FHWA NBI 2025): pedestrian/mixed-use bridges within 2 miles of the trail, plus highway bridges the trail passes within 400 m",
    file: "data/nbi-bridges.geojson",
    onByDefault: false, group: "Around the trail",
    swatch: { kind: "chapter", color: COLORS.trailDeep },
    build: function (gj) {
      clearSpiderfyPins("nbi-bridges");
      return L.geoJSON(gj, {
        pointToLayer: function (f, latlng) {
          return L.marker(latlng, {
            keyboard: false,
            icon: L.divIcon({
              className: "chapter-disc-wrap", iconSize: [19, 19],
              iconAnchor: [10, 10],
              html: "<span class='chapter-disc'>B</span>",
            }),
          });
        },
        onEachFeature: function (f, l) {
          var p = f.properties;
          var sidewalk = null;
          if (p.sidewalk_left_m > 0 || p.sidewalk_right_m > 0) {
            sidewalk = "left " + p.sidewalk_left_m + " m, right " +
              p.sidewalk_right_m + " m";
          }
          var built = p.year_built != null ? String(p.year_built) : null;
          if (p.year_reconstructed != null) {
            built = (built || "") + " (rebuilt " +
              p.year_reconstructed + ")";
          }
          var note = p.tier === 1
            ? "Pedestrian or mixed-use bridge — a crossing a hiker can use."
            : "Highway bridge the trail passes within 400 m — check on the ground whether the trail uses it.";
          bindPop(l, popKicker("Bridge") + "<h3>Bridge " + esc(p.bridge_number || "?") +
            " — " + esc(p.facility_carried || "") + "</h3>" +
            kvTable([
              ["Crosses", p.features_crossed],
              ["Location", p.location],
              ["Service on bridge", p.service_on],
              ["Service under bridge", p.service_under],
              ["Sidewalk", sidewalk],
              ["Owner", p.owner],
              ["Maintained by", p.maintenance],
              ["County", p.county],
              ["MnDOT district", p.district],
              ["Built", built],
              ["Length", p.structure_len_m != null
                ? p.structure_len_m + " m" : null],
              ["Deck width", p.deck_width_m != null
                ? p.deck_width_m + " m" : null],
              ["Structure", p.structure_kind],
              ["Status", p.open_closed],
              ["Distance from the trail", p.dist_trail_km != null
                ? p.dist_trail_km + " km" : null],
            ]) + "<p class='pop-note'>" + note +
            " FHWA National Bridge Inventory 2025; bridge number " +
            esc(p.bridge_number || "") + ".</p>" + "<div class='pop-actions'>" + directionsHtml(f) + "</div>" + popDataLink("bridges"));
          registerSpiderfyPin("nbi-bridges", l, f);
        },
      });
    },
  },
  {
    /* AllTrails-listed trails (Paul, Nov 17, 2026 — "build the
       AllTrails suggested layer"): the chapter trails that have
       AllTrails pages, as one toggleable highlight — the set to
       promote. OFF by default and LAZY, beside the chapter's own
       campsites in ITM inventory. Contents, all from the
       chapter's own data (the map links out to AllTrails; it
       never copies AllTrails routes or reviews): the three
       chapter loops in data/chapter-loops.geojson — Waboose Lake
       Loop, Lake Erin Loop, Nelson Lake Loop (+ Lake Twentyone
       Trail connector) — each already carrying its `alltrails`
       URL, drawn here in AllTrails green with a white casing
       over the teal loops. The two NCT stretches with AllTrails
       pages are NOT in this layer: their boundaries could not be
       matched confidently from the chapter's data. (1) North
       Country Trail in Itasca State Park, 14.3 mi out-and-back
       (7.15 mi one-way): the chapter holds no Itasca State Park
       boundary, so the park-exit crossing cannot be located; the
       7.15-mi point lands mid-West-3 with no landmark, and the
       page names no trailhead. Missing: the park boundary
       polygon + the route's start point. (2) NCT Lake Erin to
       North Stocking Lake, 13.2 mi point-to-point: measured
       along the chapter's NCT the two endpoints are 9.56 mi
       apart (Lake Erin trailhead at chainage 56.51, North
       Stocking Lake at chainage 66.07), and there is no gap and
       no reroute in that range to explain the 3.6-mi
       difference. Missing: the AllTrails track itself, or
       chapter confirmation of which alignment/endpoints
       AllTrails used. */
    id: "alltrails", label: "AllTrails-listed trails",
    title: "Chapter trails with AllTrails pages: Waboose Lake, " +
      "Lake Erin and Nelson Lake loops — the set to promote",
    file: "data/chapter-loops.geojson",
    onByDefault: false, group: "ITM inventory",
    swatch: { kind: "line", color: "#428a13" },
    build: function (gj) {
      return boldLine(gj, "#428a13", function (f) {
        var p = f.properties;
        var h = popKicker("AllTrails page") + "<h3>" + esc(p.name) + "</h3>" +
          kvTable([
            ["Length", p.length_mi != null
              ? roundMi(p.length_mi) + " mi" : null],
            ["Source", p.source],
          ]) + "<p class='pop-note'>Listed on AllTrails.</p>";
        if (p.alltrails) h += "<p class='pop-note'><a href='" +
          esc(p.alltrails) + "' target='_blank' rel='noopener'>" +
          "View on AllTrails</a> &mdash; reviews, photos, directions</p>";
        h += popDataLink("alltrails");
        return h;
      });
    },
  },
  {
    /* Road walk (Paul, Nov 18, 2026; speeds extended to the whole
       trail Nov 20, 2026): the on-road portions of the trail —
       the western T07 segments (Wilkin / Otter Tail / Becker,
       80 mi per T07), the Arrowhead road pieces (25 mi), the
       Star of the North on-road connectors (0.7 mi) and the
       Highway 6 road walk (16.3 mi, Remer–Cohasset — drawn here
       Nov 20; it was in no viewer layer before). Built by
       scripts/build_roadwalk.py from the NCTA gap lines and the
       NCT official line; the western pieces are clipped to T07's
       segment ranges. The Mesabi Trail bike path is NOT road
       walk and is not drawn here. Line popups state the extent
       and what the road walk connects to at each end, the length
       rounded to the nearest mile, and the planned facts (speed
       limit, accident-prone areas, shoulder / edge condition
       where known) — see scripts/build_roadwalk.py. No as-built
       shoulder width exists for any segment. OFF by default and
       LAZY. */
    id: "roadwalk", label: "Road walk",
    title: "Where the trail follows public roads — western T07 segments, Arrowhead road pieces, Star of the North connectors, Highway 6",
    file: "data/roadwalk.geojson",
    onByDefault: false, group: "Road walk",
    swatch: { kind: "line", color: "#b45309", dashed: true },
    build: function (gj) {
      return L.geoJSON(gj, {
        renderer: canvasFor(),
        filter: function (f) { return f.properties.kind === "line"; },
        style: {
          color: "#b45309", weight: 4, opacity: 0.85,
          dashArray: "8 4", lineCap: "round",
        },
        onEachFeature: function (f, l) {
          var p = f.properties;
          /* Road-walk popup (Paul, Nov 19, 2026 — content only;
             extended Nov 20 to the whole trail): extent + what it
             connects to at each end, length rounded to the nearest
             mile, then the planned facts: speed limit,
             accident-prone areas, shoulder / edge condition where
             known. Western popups are per SEGMENT (every piece of
             a segment shows the segment); Arrowhead, Star of the
             North and Highway 6 popups are per PIECE, headed by
             the area. Seg 12 carries no speed row — its badge was
             removed Nov 19, 2026 (Paul) and the disputed figure
             must not reappear here. Endpoint names come from the
             adjoining features' own names
             (scripts/build_roadwalk.py); nothing is invented. */
          var isWestern = p.area === "western";
          var areaLabel = p.area === "stn" ? "Star of the North"
            : p.area === "hwy6" ? "Highway 6" : "Arrowhead";
          var rows = [
            ["Extent", isWestern
              ? (p.road ? p.road + ", " : "") + p.miles
              : (p.road || null)],
            ["Length", p.length_mi != null
              ? roundMi(p.length_mi) + " mi" : null],
            ["West end", p.from_name ||
              "No adjoining trail identified in the map data"],
            ["East end", p.to_name ||
              "No adjoining trail identified in the map data"],
          ];
          if (p.speed_mph) {
            rows.push(["Speed limit", p.speed_mph + " mph — " +
              p.speed_text]);
            if (p.aadt) rows.push(["Traffic (AADT)", p.aadt]);
          }
          if (p.hin_score) {
            rows.push(["Accident-prone area", "HIN " + p.hin_score +
              " — " + p.hin_extent +
              (p.hin_note ? ". " + p.hin_note : "")]);
          }
          rows.push(["Shoulder", p.shoulder_quality],
            ["Shoulder source", p.shoulder_source],
            ["Source", p.source]);
          var note = isWestern
            ? "The trail follows a public road here. Speeds and crash spots are separate toggles in this group."
            : "The trail follows a public road here. Speed limits are their own toggle in this group; no crash data is published for these road pieces.";
          bindPop(l, popKicker("Road walk") + "<h3>Road walk — " +
            (isWestern ? esc(p.segment) : areaLabel) + "</h3>" +
            kvTable(rows) + "<p class='pop-note'>" + note + "</p>" +
            popDataLink("roadwalk"));
        },
      });
    },
  },
  {
    /* Speed limits (Paul, Nov 18, 2026; extended to the whole
       trail Nov 20, 2026): one badge per western T07 segment, at
       the segment midpoint (Seg 14 sits at the US-10 crossing
       instead — see scripts/build_roadwalk.py), plus one badge
       per Arrowhead road / run, one per Star of the North
       connector, and one for Highway 6 — all at the piece or
       group midpoint. Seg 12 has NO badge (removed Nov 19, 2026
       — Paul; the Vergas 40-vs-30 discrepancy is not
       reconciled). Western values are T07's: statutory 55 rural
       / 30 urban / 65 expressway (Minn. Stat. § 169.14) or the
       Otter Tail SAP "majority 55 mph" finding. Arrowhead, STN
       and Hwy 6 values are the same statute's defaults (55 rural
       / 30 urban) — NOT field-verified posted limits — and every
       popup says so. The badge shows the limit at the badge's
       spot; the popup carries the full wording, AADT and shoulder
       condition where known, the source, and a Street View link
       at the badge's spot so the shoulder can be seen (Paul,
       Nov 20, 2026 — coverage varies; some rural spots have no
       imagery and the link falls back to the map).
       OFF by default and LAZY. */
    id: "roadwalk-speeds", label: "Speed limits",
    title: "Speed limits on the trail's road walks — western T07 segments, Arrowhead, Star of the North, Highway 6 (statutory defaults)",
    file: "data/roadwalk.geojson",
    onByDefault: false, group: "Road walk",
    swatch: { kind: "pin", color: "#1f2937" },
    build: function (gj) {
      return L.geoJSON(gj, {
        filter: function (f) { return f.properties.kind === "speed"; },
        pointToLayer: function (f, latlng) {
          var p = f.properties;
          return L.marker(latlng, {
            keyboard: false,
            icon: L.divIcon({
              className: "speed-badge-wrap", iconSize: [46, 20],
              iconAnchor: [23, 10],
              html: "<span class='speed-badge'>" + esc(p.speed_mph) +
                "<small> mph</small></span>",
            }),
          });
        },
        onEachFeature: function (f, l) {
          var p = f.properties;
          /* Street View link (Paul, Nov 20, 2026): every speed
             badge popup links to Google Street View at the badge's
             own spot, so the shoulder can be seen. Built from the
             badge feature's coordinates (GeoJSON [lon, lat];
             the viewpoint takes lat,lon). Coverage varies — some
             rural spots have no imagery and the link falls back
             to the map; SOURCES.md says so. */
          var c = f.geometry && f.geometry.coordinates;
          var sv = c ? "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=" +
            c[1].toFixed(5) + "," + c[0].toFixed(5) : null;
          bindPop(l, popKicker("Speed limit") + "<h3>" + esc(p.segment) + " — " + esc(p.road) + "</h3>" +
            kvTable([
              ["Speed limit", p.speed_mph + " mph"],
              ["Miles", p.miles],
              ["Speed, in full", p.speed_text],
              ["Traffic (AADT)", p.aadt],
              ["Shoulder", p.shoulder_quality],
              ["Shoulder source", p.shoulder_source],
              ["Position", p.position_note],
              ["Source", p.source],
            ]) +
            (sv ? "<div class='pop-actions'><a class='pop-link' href='" + sv +
              "' target='_blank' rel='noopener'>Open Street View here</a></div>" +
              "<p class='pop-note'>Street View opens at this badge's spot — " +
              "use it to check the shoulder. Coverage varies; some rural " +
              "spots have no imagery and the link falls back to the map.</p>" : "") +
            popDataLink("roadwalk"));
        },
      });
    },
  },
  {
    /* Accident-prone areas (Paul, Nov 18, 2026): the three
       Otter Tail County High-Injury Network corridors on or next
       to the western road walk (SAP pp. 60-64), with their
       systemic-risk tiers (Table 10, pp. 73-75). Markers sit at
       the corridor's segment midpoint; the popup carries the SAP
       extent verbatim and the caveat that no crash in the record
       is attributed to a hiker. No Arrowhead markers: the packet
       has no crash analysis there. OFF by default and LAZY. */
    id: "roadwalk-crashes", label: "Accident-prone areas",
    title: "High-Injury Network corridors on the western road walk (Otter Tail SAP)",
    file: "data/roadwalk.geojson",
    onByDefault: false, group: "Road walk",
    swatch: { kind: "alert", color: "#b45309" },
    build: function (gj) {
      return L.geoJSON(gj, {
        filter: function (f) { return f.properties.kind === "crash"; },
        pointToLayer: function (f, latlng) {
          return L.marker(latlng, {
            keyboard: false,
            icon: L.divIcon({
              className: "crash-marker-wrap", iconSize: [18, 18],
              iconAnchor: [9, 9],
              html: "<span class='crash-marker'><span class='crash-glyph'>!</span></span>",
            }),
          });
        },
        onEachFeature: function (f, l) {
          var p = f.properties;
          bindPop(l, popKicker("Accident-prone area") + "<h3>High-Injury Network — " + esc(p.road) + "</h3>" +
            kvTable([
              ["HIN score", p.hin_score],
              ["Segment", p.segment],
              ["Corridor extent", p.extent],
              ["Systemic risk", p.tier],
              ["Note", p.note],
              ["Position", p.position_note],
              ["Source", p.source],
            ]) + "<p class='pop-note'>" + esc(p.caveat) + "</p>" + popDataLink("roadwalk"));
        },
      });
    },
  },
  {
    /* Shoulder widths — road stretches (Paul, Nov 20, 2026):
       the road-walk lines are split at the midpoints between
       measured points, so each stretch is the mile centred on its
       point — half a mile either side — and takes that point's
       class (below red, marginal amber, meets green, grass sage
       green, unmeasurable grey, curbed blue-grey, no-frame light
       grey). 180 stretches, 120.5 mi. The road-walk geometry is
       the road as drawn, so a stretch follows the road, not a
       straight line between points. OFF by default and LAZY, in
       the "Road walk" group with the measured-points layer. Popup
       names the class, the point it is centred on, and the road. */
    id: "shoulder-segments", label: "Shoulder widths — road stretches",
    title: "Shoulder width by mile — red under the 4-ft FHWA " +
      "benchmark, amber straddles it, green meets it, sage green is " +
      "flat walkable grass with no paved shoulder, grey is " +
      "unmeasurable from its frame (west side, one point per mile)",
    file: "data/shoulder-segments.geojson",
    onByDefault: false, group: "Road walk",
    swatch: { kind: "line", color: "#c0392b" },
    build: function (gj) {
      return hitLine(gj, function (f) {
        var c = (f.properties || {}).class;
        return {
          color: shoulderClassInfo(c)[1],
          weight: 5, opacity: 0.9, lineCap: "round",
        };
      }, function (f) {
        var p = f.properties;
        var info = shoulderClassInfo(p.class);
        var stretch = p.from_point != null
          ? "Centred on point " + p.from_point + " (mi " + p.from_mi +
            "), half a mile either side"
          : "Continuation of the previous measured mile";
        return popKicker("Shoulder width") + "<h3>Shoulder — " +
          esc(p.seg) + " — " + esc(p.road) + "</h3>" +
          kvTable([
            ["Shoulder class", info[0]],
            ["Stretch", stretch],
            ["Length", p.length_mi != null ? p.length_mi + " mi" : null],
            ["Road", p.road],
            ["Segment", p.seg],
          ]) + "<p class='pop-note'>Each point stands for the mile " +
          "centred on it — half a mile either side — and the stretch " +
          "takes that point's class. Turn on \"Shoulder widths — " +
          "measured points\" for the widths behind each mile.</p>" +
          popDataLink("shoulder");
      });
    },
  },
  {
    /* Shoulder widths — measured points (Paul, Nov 20, 2026):
       one dot per measured point (142; point 119 was skipped —
       no straight stretch, no coordinates, no dot). 117 measured
       (28 below the 4-ft benchmark, 33 straddling it, 32 meeting
       it, 18 walkable grass verge with no paved shoulder, 6 curbed
       city streets measured for sidewalk instead),
       19 unmeasurable from their frame, 6 with no frame captured.
       West side, 12-ft lane ruler only, 2-ft ranges. The popup
       carries the paved + gravel widths, the grass width +
       flatness where assessed, the speed limit from the road-walk
       layer, the imagery date, and a link to the exact Street View
       that was analyzed (viewpoint + heading + pitch 0, per the
       capture receipts). OFF by default and LAZY, in the "Road walk"
       group.
       Click fix (Nov 20, 2026): the dots draw on the SHARED canvas
       renderer (renderer: canvasFor() on the circleMarker), NOT
       the default SVG one. The stretches are canvas hit-lines,
       and in Leaflet 1.9.4 a canvas layer's click handler fires
       before an SVG layer's — so with the default renderer the
       stretch popup won every click on a dot. On the shared
       canvas the dots are drawn after the stretches
       (assertDrawOrder puts shoulder-points last) and Canvas
       keeps the LAST hit in draw order, so the dot wins the
       click. The renderer goes on the circleMarker itself: a
       renderer option on L.geoJSON does NOT reach markers made
       by a custom pointToLayer (vendored Leaflet 1.9.4 calls
       pointToLayer(feature, latlng) with no options). No custom
       panes (a canvas renderer in a custom pane stops receiving
       clicks entirely — see the team note near assertDrawOrder).
       Hit circles (Nov 20, 2026): each dot also carries an
       invisible radius-12 circle on the same renderer, drawn
       last, so an ordinary click near a dot — not only a
       dead-centre one — opens the point popup; the visible dot
       stays radius 5. */
    id: "shoulder-points", label: "Shoulder widths — measured points",
    title: "Shoulder width at each measured point — paved + " +
      "gravel widths, imagery date, Street View link (west side); " +
      "grey dots are unmeasurable from their frame",
    file: "data/shoulder-points.geojson",
    onByDefault: false, group: "Road walk",
    swatch: { kind: "pin", color: "#7f8c8d" },
    build: function (gj) {
      /* Popup HTML for one point, shared by the visible dot and
         its hit circle below so both open the same card. */
      function pointHtml(f) {
        var p = f.properties;
        var info = shoulderClassInfo(p.class);
        var c = f.geometry && f.geometry.coordinates;
        var sv = c ? "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=" +
          c[1].toFixed(5) + "," + c[0].toFixed(5) +
          (p.heading != null ? "&heading=" + p.heading : "") +
          "&pitch=0" : null;
        /* Live thumbnail (Paul, Nov 20, 2026): the same viewpoint
           + heading as the Street View link, via the Static API
           (400x300, pitch 0). The <img> only enters the DOM when
           the popup opens, so nothing is fetched until a dot is
           tapped. Empty key → no thumbnail, statistics + link
           only, as before. */
        var thumb = (c && STREETVIEW_API_KEY) ?
          "https://maps.googleapis.com/maps/api/streetview?size=400x300" +
          "&location=" + c[1].toFixed(5) + "," + c[0].toFixed(5) +
          (p.heading != null ? "&heading=" + p.heading : "") +
          "&pitch=0&key=" + STREETVIEW_API_KEY : null;
        /* Plain-language note (Nov 20, 2026 — click-through
           fix #4): the stored note is the measurer's working
           text; cleanShoulderNote strips the pixel coordinates,
           script rejections and row numbers. Null when nothing
           plain survives, so the note line is dropped. */
        var note = cleanShoulderNote(p.notes);
        return popKicker("Shoulder width") + "<h3>Point " +
          p.point + " — " + esc(p.seg) + ", mi " + p.mi + "</h3>" +
          (thumb ? "<div class='pop-thumb'><img src='" + thumb +
            "' alt='Street View at this point' loading='lazy'>" +
            "<p>Street View imagery &copy; Google</p></div>" : "") +
          kvTable([
            ["Shoulder class", info[0]],
            ["Paved shoulder (west)", shoulderWidth(p.paved_ft)],
            ["Gravel shoulder", shoulderWidth(p.gravel_ft)],
            ["Walkable grass", shoulderWidth(p.grass_ft)],
            ["Grass flatness", p.grass_flatness],
            ["Speed limit", p.speed_text ? p.speed_text : (p.speed_mph ? p.speed_mph + " mph" : null)],
            ["Beyond gravel", p.beyond_gravel],
            ["Sidewalk", p.sidewalk],
            ["Imagery date", p.imagery],
          ]) +
          (note ? "<p class='pop-note'>" + esc(note) + "</p>" : "") +
          (sv ? "<div class='pop-actions'><a class='pop-link' href='" + sv +
            "' target='_blank' rel='noopener'>Open Street View here</a></div>" +
            "<p class='pop-note'>Street View opens at this point's " +
            "spot, facing the walk direction — the exact view that " +
            "was measured. Coverage varies; some rural spots have " +
            "no imagery and the link falls back to the map.</p>" : "") +
          popDataLink("shoulder");
      }
      var layer = L.geoJSON(gj, {
        pointToLayer: function (f, latlng) {
          var c = (f.properties || {}).class;
          var hollow = c === "no-frame" || c === "skipped";
          return L.circleMarker(latlng, {
            renderer: canvasFor(),
            radius: 5,
            color: hollow ? "#b0b0b0" : "#ffffff",
            weight: hollow ? 2 : 1.5,
            fillColor: shoulderClassInfo(c)[1],
            fillOpacity: hollow ? 0 : 1,
          });
        },
        onEachFeature: function (f, l) {
          bindPop(l, pointHtml(f));
        },
      });
      /* Hit circles (Nov 20, 2026 — click re-check: a dot's popup
         only won on a dead-centre click, because the visible dot's
         hit radius is 5 px + half its 1.5 px stroke. One invisible
         circle per point, radius 12 px, on the same shared canvas
         renderer, bound to the same popup. Canvas hit-testing is
         purely geometric (vendored Leaflet 1.9.4: _containsPoint
         is distance <= radius + click tolerance, opacity ignored),
         and the click keeps the LAST hit in draw order — the hit
         circles are added after the visible dots, so they are
         drawn last and win over both the dot and the stretch
         hit-line underneath. The visible dot is unchanged (radius
         5). Added into this same GeoJSON layer so assertDrawOrder
         keeps bringing dots and hit circles to the front together,
         after the stretches. */
      gj.features.forEach(function (f) {
        if (!(f.properties.trail_miles>0)) return;
        var c = f.geometry && f.geometry.coordinates;
        if (!c) return;
        var hit = L.circleMarker([c[1], c[0]], {
          renderer: canvasFor(),
          radius: 12,
          stroke: false,
          fillOpacity: 0,
          interactive: true,
        });
        bindPop(hit, pointHtml(f));
        layer.addLayer(hit);
      });
      return layer;
    },
  },
  {
    /* S4 NCTA Places (renamed from Places, Paul, Nov 13, 2026):
       the gazetteer's 78 NCTA waypoints (parking, water,
       shelters, POIs) as a map layer, Z3+ only. Camping is NOT
       here — all 36 campsites are chapter records, drawn by
       Chapter places. Letter discs in the terminus idiom; POIs
       are plain slate dots. Popups reuse the gazetteer record
       (gazPopupHtml), so the layer and Find can never disagree.
       One sublayer per kind (see PLACES_KIND_TOGGLES): the
       panel's per-kind checkboxes add and remove these from the
       group, so a kind can be hidden without touching the
       others. The main NCTA Places checkbox still controls the
       whole group. */
    id: "places", label: "NCTA Places",
    title: "NCTA waypoints: parking, water, shelters, " +
      "points of interest",
    file: "data/gazetteer.geojson", onByDefault: false,
    group: "ITM inventory",
    swatch: { kind: "pin", color: COLORS.tick },
    build: function (gj) {
      clearSpiderfyPins("places");
      var inner = L.layerGroup();
      var outer = L.layerGroup();
      placesInnerRef = inner;
      placesOuterRef = outer;
      var glyphs = { Parking: "P", Camping: "C", Water: "W",
                     Shelter: "S" };
      placesKindLayers = {};
      PLACES_KIND_TOGGLES.forEach(function (t) {
        placesKindLayers[t[0]] = L.layerGroup();
      });
      gj.features.forEach(function (f) {
        if (!(f.properties.trail_miles>0)) return;
        var p = f.properties;
        /* Chapter entries ride the gazetteer for Find, but the
           Chapter places layer draws them — never both. */
        if (p.source === "chapter") return;
        var glyph = glyphs[p.kind];
        if (p.kind !== "POI" && !glyph) return;
        var sub = placesKindLayers[p.kind];
        if (!sub) return; /* a kind with no toggle draws nothing */
        var c = f.geometry.coordinates;
        var ll = L.latLng(c[1], c[0]);
        var mk;
        if (p.kind === "POI") {
          mk = L.circleMarker(ll, {
            radius: 3, color: COLORS.tick, weight: 1,
            fillColor: COLORS.tick, fillOpacity: 0.8,
          });
        } else {
          mk = L.marker(ll, {
            keyboard: false,
            icon: L.divIcon({
              className: "place-disc-wrap", iconSize: [15, 15],
              iconAnchor: [8, 8],
              html: "<span class='place-disc'>" + glyph + "</span>",
            }),
          });
        }
        bindPop(mk, gazPopupHtml(f));
        registerSpiderfyPin("places", mk, f);
        sub.addLayer(mk);
      });
      PLACES_KIND_TOGGLES.forEach(function (t) {
        if (placesKindOn[t[0]]) inner.addLayer(placesKindLayers[t[0]]);
      });
      outer.addLayer(inner);
      applyPlacesGate();
      return outer;
    },
    panelExtra: function (label) {
      var wrap = document.createElement("div");
      wrap.className = "places-kinds";
      PLACES_KIND_TOGGLES.forEach(function (t) {
        var kind = t[0], count = t[1];
        var lab = document.createElement("label");
        var box = document.createElement("input");
        box.type = "checkbox";
        box.checked = !!placesKindOn[kind];
        placesKindBoxes[kind] = box; /* applyHash + the share writer read it */
        box.setAttribute("aria-label",
          PLACES_KIND_NAMES[kind] + " places");
        lab.appendChild(box);
        lab.appendChild(document.createTextNode(
          PLACES_KIND_NAMES[kind] + " (" + count + ")"));
        box.addEventListener("change", function () {
          placesKindOn[kind] = box.checked;
          var sub = placesKindLayers[kind];
          var def = layerById("places");
          if (!sub || !def || !def.layer || !placesInnerRef) {
            writeShareHash(); return;
          }
          if (box.checked) placesInnerRef.addLayer(sub);
          else placesInnerRef.removeLayer(sub);
          writeShareHash(); /* a kind change is a new shareable view */
        });
        wrap.appendChild(lab);
      });
      /* Camping (the chapter's own campsites) rides under NCTA
         Places as a fifth item. It is a separate layer
         (chapterplaces) with its own deep-green discs and no
         zoom gate, so it is not a Places kind — this checkbox
         drives that layer's own toggle instead. Count verified
         against data/chapter-places.geojson (36). */
      var cdef = layerById("chapterplaces");
      var clab = document.createElement("label");
      var cbox = document.createElement("input");
      cbox.type = "checkbox";
      cbox.checked = !!(cdef && cdef.box && cdef.box.checked);
      campingBox = cbox; /* setView + applyHash re-sync it */
      cbox.setAttribute("aria-label", "Camping places");
      clab.appendChild(cbox);
      clab.appendChild(document.createTextNode("Camping (36)"));
      cbox.addEventListener("change", function () {
        var def = layerById("chapterplaces");
        if (!def || !def.box) { writeShareHash(); return; }
        def.box.checked = cbox.checked;
        if (cbox.checked) ensureLayer(def, true);
        else if (def.layer) map.removeLayer(def.layer);
        writeShareHash(); /* a Camping change is a new shareable view */
      });
      wrap.appendChild(clab);
      /* Trail alerts (the chapter's 5 NCTA alerts) rides under
         NCTA Places as a sixth item (Paul, Nov 13, 2026). Like
         Camping it is a separate layer (alerts) with its own red
         diamonds and no zoom gate, so it is not a Places kind —
         this checkbox drives that layer's own toggle instead.
         Count verified against data/trail-alerts.geojson (5). */
      var adef = layerById("alerts");
      var alab = document.createElement("label");
      var abox = document.createElement("input");
      abox.type = "checkbox";
      abox.checked = !!(adef && adef.box && adef.box.checked);
      alertsBox = abox; /* setView + applyHash re-sync it */
      abox.setAttribute("aria-label", "Trail alerts");
      alab.appendChild(abox);
      alab.appendChild(document.createTextNode("Trail alerts (5)"));
      abox.addEventListener("change", function () {
        var def = layerById("alerts");
        if (!def || !def.box) { writeShareHash(); return; }
        def.box.checked = abox.checked;
        if (abox.checked) ensureLayer(def, true);
        else if (def.layer) map.removeLayer(def.layer);
        writeShareHash(); /* an alerts change is a new shareable view */
      });
      wrap.appendChild(alab);
      label.parentNode.insertBefore(wrap, label.nextSibling);
      wireSubToggleExpand(label, wrap, "place kinds");
    },
  },
  {
    id: "assets", label: "ITM Assets",
    file: "data/assets.geojson", onByDefault: true, missingOk: true,
    emptyUntilData: true, group: "ITM inventory",
    swatch: { kind: "pin", color: COLORS.assetPin },
    build: function (gj) {
      /* One sublayer per type (see ASSET_TYPE_TOGGLES): the
         panel's per-type checkboxes add and remove these from
         the group, so a type can be hidden without touching the
         others. The main Asset pins checkbox still controls the
         whole group. */
      var group = L.layerGroup();
      assetsTypeLayers = {};
      clearSpiderfyPins("assets"); /* fresh registry if the layer ever rebuilds */
      ASSET_TYPE_TOGGLES.forEach(function (t) {
        var code = t[0];
        var feats = gj.features.filter(function (f) {
          return assetTypeCode(f) === code;
        });
        if (!feats.length) return;
        var sub = L.geoJSON(
          { type: "FeatureCollection", features: feats }, {
            pointToLayer: function (f, latlng) {
              return assetMarker(f, latlng);
            },
            onEachFeature: function (f, l) {
              /* Function content (Leaflet 1.9 calls it at open
                 time): the popup is built when it opens, not
                 when the layer loads, so it always reflects the
                 pin's current data. */
              bindPop(l, function () { return assetPopup(f); });
              registerSpiderfyPin("assets", l, f);
              wireAssetHover(l, f);
            },
          });
        sub._assetType = code;
        assetsTypeLayers[code] = sub;
        if (assetTypeOn[code]) group.addLayer(sub);
      });
      return group;
    },
    panelExtra: function (label) {
      var wrap = document.createElement("div");
      wrap.className = "asset-types";
      ASSET_TYPE_TOGGLES.forEach(function (t) {
        var code = t[0], count = t[1];
        var lab = document.createElement("label");
        var box = document.createElement("input");
        box.type = "checkbox";
        box.checked = !!assetTypeOn[code];
        assetTypeBoxes[code] = box; /* applyHash + the share writer read it */
        box.setAttribute("aria-label",
          assetTypeName(code) + " pins");
        lab.appendChild(box);
        lab.appendChild(document.createTextNode(
          assetTypeName(code) + " (" + count + ")"));
        box.addEventListener("change", function () {
          unspiderfy(); /* a hidden type must not leave a fanned pin behind */
          assetTypeOn[code] = box.checked;
          var sub = assetsTypeLayers[code];
          var def = layerById("assets");
          if (!sub || !def || !def.layer) { writeShareHash(); return; }
          if (box.checked) def.layer.addLayer(sub);
          else def.layer.removeLayer(sub);
          writeShareHash(); /* a type change is a new shareable view */
        });
        wrap.appendChild(lab);
      });
      label.parentNode.insertBefore(wrap, label.nextSibling);
      wireSubToggleExpand(label, wrap, "asset types");
    },
  },
  {
    /* §7 "The land" (design review, Nov 11, 2026): Tree height —
       the canopy-height colour as ONE overlay over any
       background, OFF by default, opacity slider default 70%.
       The tile set is transparent outside the corridor, so the
       overlay never paints a rectangle. The NW hillshade
       companion was removed Nov 12, 2026 (Paul) — the colour
       alone carries the height. Hovering the overlay reads the
       height band (see the canopy hover readout). The two
       canopy radios are retired from Background (see BASES). */
    id: "treeheight", label: "Tree height",
    title: "How tall the trees are, over any background",
    noFetch: true, onByDefault: false, group: "The land", subgroup: "Management",
    swatch: { kind: "fill", color: "#44bf70", border: "#2a7a45" },
    build: function () {
      if (!map.getPane("treeColor")) {
        var pc = map.createPane("treeColor");
        pc.style.zIndex = 210;
      }
      mnCanopyHeight.options.pane = "treeColor";
      setTreeHeightOpacity(treeHeightOpacity);
      return mnCanopyHeight;
    },
    panelExtra: function (label) {
      var wrap = document.createElement("div");
      wrap.className = "land-extra";
      var op = document.createElement("div");
      op.className = "opacity";
      var opLabel = document.createElement("span");
      opLabel.textContent = "Strength";
      op.appendChild(opLabel);
      var slider = document.createElement("input");
      slider.type = "range";
      slider.min = "0"; slider.max = "100";
      slider.value = String(Math.round(treeHeightOpacity * 100));
      slider.setAttribute("aria-label",
        "Tree height overlay strength");
      op.appendChild(slider);
      var opVal = document.createElement("span");
      opVal.className = "opacity-val";
      opVal.textContent = slider.value + "%";
      op.appendChild(opVal);
      slider.addEventListener("input", function () {
        setTreeHeightOpacity(slider.value / 100);
        opVal.textContent = slider.value + "%";
      });
      wrap.appendChild(op);
      var key = document.createElement("div");
      key.className = "key";
      key.innerHTML =
        "<div class='strip'></div>" +
        "<div class='marks'><span style='left:8%'>2 m · head " +
        "height</span><span style='left:80%'>20 m · old " +
        "growth*</span></div>" +
        "<div class='ends'><span>Open ground</span>" +
        "<span>Young trees</span><span>Tall trees</span></div>" +
        "<p class='key-note'>*Height is a guide, not proof of " +
        "old growth.</p>";
      wrap.appendChild(key);
      /* Hover readout (Paul, Nov 12, 2026): the height under
         the cursor, read live from the canopy tile. */
      var ro = document.createElement("p");
      ro.className = "key-note canopy-readout";
      ro.textContent = "Hover the canopy to read its height.";
      wrap.appendChild(ro);
      canopyReadoutEl = ro;
      label.parentNode.insertBefore(wrap, label.nextSibling);
      treeHeightSlider = slider;
      treeHeightOpacityEl = opVal;
    },
  },
  {
    /* Waymarked Trails hiking routes (Paul, Nov 16, 2026): the
       waymarked hiking routes as a transparent overlay over any
       background, OFF by default. Keyless. Draws only where OSM
       carries a waymarked hiking route — blank elsewhere, by
       design. Grouped under "Other trails" with the other trail
       lines. Pane zIndex 220: above the base (200), below the
       vector trail lines (400). */
    id: "waymarked", label: "Hiking routes (Waymarked Trails)",
    title: "Waymarked hiking routes, over any background",
    noFetch: true, onByDefault: false, group: "Other trails",
    swatch: { kind: "line", color: "#e11d48" },
    build: function () {
      if (!map.getPane("waymarked")) {
        var wp = map.createPane("waymarked");
        wp.style.zIndex = 220;
      }
      waymarkedHiking.options.pane = "waymarked";
      return waymarkedHiking;
    },
  },
  {
    /* §7: Height lines — smoothed 5 m CHM contours
       (5/10/15/20/25). OFF by default; at low zoom five-metre
       contours are visual noise, so the layer only draws at
       z ≥ 12 (applyContoursGate). In Present mode only the
       10/20/25 m lines show, thicker (a room cannot read the
       5 m interval). 63k features, canvas-rendered, fetched
       lazily like every heavy layer.
       Removed from the panel Nov 13, 2026 (Paul: the contours
       were "absolutely useless"). The data file stays on disk
       — delete the `enabled: false` line below to bring the
       layer back. */
    id: "contours", label: "Height lines — every 5 m",
    title: "How steep is it?",
    file: "data/chm-contours.geojson", onByDefault: false,
    group: "The land", subgroup: "Management",
    enabled: false,
    swatch: { kind: "line", color: "#8a6d1a" },
    gate: applyContoursGate,
    build: function (gj) {
      contoursLayerRef = L.geoJSON(gj, {
        renderer: canvasFor(), interactive: false,
        style: contourStyle,
      });
      applyContoursGate();
      return contoursLayerRef;
    },
  },
  {
    /* NCTA map sheets (Paul, Nov 11, 2026 — "make it another
       layer"; extended to the full series Nov 13, 2026 — Paul:
       "add the rest of the state's sheets"): NCTA's own
       Minnesota map-series sheets MN-001 to MN-104 as image
       overlays, one per sheet, over any base.
       OFF by default and LAZY like parcels — nothing fetches
       data/ncta-sheets.geojson (or any sheet image) until the box
       is first checked. The source is the series GeoPDF
       (northcountrytrail.org/maps/mn_map_series.pdf, 3/16/2026
       edition): each page's georeferencing viewport gives the
       sheet frame's true lat/lon quad; the web derivative is the
       frame crop rendered at 200 dpi, <=1600 px wide, JPEG.
       The series is 104 sheets, not 99: pages 100-104 are sheets
       MN-100 to MN-104 (Border Route Trail Association region),
       tiling east from MN-099 and covering trail miles ~530-558.
       Per-sheet mile ranges are geometry-derived from the chained
       official MN trail and cross-checked against the printed mile
       labels (working/ncta-sheets/build_sheets_full.py).
       Alignment was re-measured Nov 11, 2026 (docs/
       research-sheets-alignment-2026-11-11.md): the GeoPDF
       registration is exact to 1-3 m at most printed mile
       diamonds (19 diamonds, 4 sheets), and the trail line
       agrees with the mile points to a 1.5 m median — the data
       is fine. The images are placed by a 3-corner affine
       overlay (L.imageOverlay.rotated, vendored above) pinned
       to the quad's true TL/TR/BL corners: the quad deviates
       from a parallelogram by only 7.6-9.1 m at the fourth
       corner, so the affine residual is <= ~9 m everywhere
       (verified analytically in the same note; the old
       axis-aligned placement sheared content 80-150 m,
       103-256 m at corners, and doubled the trail up to 374 m
       in overlap strips). Sheet
       outlines ride the same toggle and stay visible at low zoom
       where 104 near-white sheets would just be a blanket; the
       number labels ride the zoom >= 11 gate with the images
       (Nov 24, 2026). Overlay opacity 0.92 keeps the base
       faintly present at sheet seams. */
    id: "nctasheets", label: "Matt's NCTA map sheets",
    title: "The North Country Trail Association's printed " +
      "Minnesota map sheets (MN-001 to MN-104), laid over the map. " +
      "Blend controls under the toggle (opacity + Multiply) mix " +
      "the sheets with the basemap — Multiply over Bare Earth MN " +
      "LiDAR drops the paper out and leaves the printed linework " +
      "on the hillshade.",
    file: "data/ncta-sheets.geojson", onByDefault: false,
    group: "The trail",
    swatch: { kind: "fill", color: "#fdf6d8", border: "#8a6d1a" },
    build: function (gj) {
      /* Dedicated pane so the blend controls (opacity slider +
         Multiply, panelExtra below) restyle only Matt's sheet
         images — see sheetBlend above. */
      if (!map.getPane("nctaSheetsPane")) {
        map.createPane("nctaSheetsPane").style.zIndex = 260;
      }
      applySheetBlend();
      var group = L.layerGroup();
      gj.features.forEach(function (f) {
        var p = f.properties;
        /* The frame's true lat/lon quad rides the feature
           geometry: ring order BL, BR, TR, TL in [lon, lat].
           Place the image by its real TL/TR/BL corners (3-corner
           affine) instead of the quad's axis-aligned bounds —
           the old axis-aligned placement sheared printed content
           80-150 m, 103-256 m at corners (Nov 11, 2026,
           docs/research-sheets-alignment-2026-11-11.md). */
        var quad = f.geometry.coordinates[0];
        var img = L.imageOverlay.rotated(p.image,
          L.latLng(quad[3][1], quad[3][0]),
          L.latLng(quad[2][1], quad[2][0]),
          L.latLng(quad[0][1], quad[0][0]), {
            opacity: sheetBlend.opacity, interactive: false,
            pane: "nctaSheetsPane",
          });
        img._nctaSheet = true;
        img._sheetGroup = group;
        sheetImages.push(img);
        if (map.getZoom() >= 11) group.addLayer(img);
        var outline = L.geoJSON(f, {
          interactive: true,
          style: { color: "#8a6d1a", weight: 1.5, dashArray: "6 4",
                   fill: false },
          onEachFeature: function (feat, l) {
            bindPop(l, "<strong>Official NCTA sheet " +
              esc(p.sheet) + "</strong><br>NCTA miles " +
              esc(p.miles) + "<br><a href='" + NCTA_SHEET_PDF +
              "#page=" + p.page + "' target='_blank' " +
              "rel='noopener'>Open this sheet in the NCTA " +
              "Minnesota series PDF</a>");
          },
        });
        group.addLayer(outline);
        var ring = f.geometry.coordinates[0];
        var clat = (ring[0][1] + ring[2][1]) / 2;
        var clon = (ring[0][0] + ring[2][0]) / 2;
        var lab = L.marker(L.latLng(clat, clon), {
          keyboard: false, interactive: false,
          icon: L.divIcon({
            className: "sheet-label-wrap", iconSize: [64, 18],
            iconAnchor: [32, 9],
            html: "<span class='sheet-label'>" + esc(p.sheet) +
              "</span>",
          }),
        });
        /* Number labels ride the same zoom >= 11 gate as the
           sheet images (sheetLabels / applySheetImageGate
           above) — at low zoom the layer shows outlines only. */
        lab._sheetGroup = group;
        sheetLabels.push(lab);
        if (map.getZoom() >= 11) group.addLayer(lab);
      });
      return group;
    },
    panelExtra: function (label) {
      /* Blend controls (Paul, Dec 25, 2026): opacity slider +
         Multiply checkbox under the toggle, visible only while
         the layer is on (syncSheetBlendRow). Same land-extra /
         opacity styling as the Tree height strength slider.
         Both apply live; the choice rides the share hash
         (blend=NN[m]) so a copied link opens blended the same
         way. */
      var wrap = document.createElement("div");
      wrap.className = "land-extra sheet-blend";
      wrap.id = "ncta-sheet-blend";
      var op = document.createElement("div");
      op.className = "opacity";
      var opLabel = document.createElement("span");
      opLabel.textContent = "Blend";
      op.appendChild(opLabel);
      var slider = document.createElement("input");
      slider.type = "range";
      slider.min = "5"; slider.max = "100"; slider.step = "1";
      slider.id = "ncta-sheet-opacity";
      slider.setAttribute("aria-label",
        "Matt's NCTA map sheets opacity");
      slider.title = "Sheet opacity over the basemap. " +
        "Lower lets more of the basemap (e.g. the LiDAR " +
        "hillshade) show through the sheets.";
      op.appendChild(slider);
      var opVal = document.createElement("span");
      opVal.className = "opacity-val";
      op.appendChild(opVal);
      slider.addEventListener("input", function () {
        sheetBlend.opacity = slider.value / 100;
        opVal.textContent = slider.value + "%";
        applySheetBlend();
        writeShareHash();
      });
      wrap.appendChild(op);
      var mrow = document.createElement("label");
      mrow.className = "sheet-blend-multiply";
      var mbox = document.createElement("input");
      mbox.type = "checkbox";
      mbox.id = "ncta-sheet-multiply";
      mrow.appendChild(mbox);
      mrow.appendChild(document.createTextNode(
        "Multiply (paper drops out)"));
      mrow.title = "Multiply the sheets with the basemap: " +
        "the near-white paper disappears and the printed " +
        "linework darkens over what is beneath — the LiDAR " +
        "hillshade blend. Uncheck for a plain overlay.";
      mbox.addEventListener("change", function () {
        sheetBlend.multiply = mbox.checked;
        applySheetBlend();
        writeShareHash();
      });
      wrap.appendChild(mrow);
      label.parentNode.insertBefore(wrap, label.nextSibling);
      sheetBlendRow = wrap;
      sheetBlendSlider = slider;
      sheetBlendVal = opVal;
      sheetBlendMultiply = mbox;
      syncSheetBlendControls();
      syncSheetBlendRow();
    },
  },
  {
    /* DNR GeoPDF maps (Nov 16, 2026 — Paul: "grab [the DNR
       GeoPDFs] and make them layers so that we can place them,
       the same way that we did for the NCTA map"). One overlay
       layer per map, all OFF by default and LAZY like the NCTA
       sheets — nothing fetches until the box is first checked.
       Each map's GeoJSON (site/data/dnr-<slug>.geojson) carries
       one feature: the map frame's true lat/lon quad (ring order
       BL, BR, TR, TL, [lon, lat]) read from the GeoPDF's own
       /Measure viewport, plus the title, date and DNR download
       URL. The image (site/data/dnr-geopdf/<slug>.jpg) is the
       viewport's map frame rendered at 150 dpi and cropped to
       the frame, long side <= 2400 px — the same treatment as
       the NCTA sheets, except the NCTA cap is <= 1600 px wide
       and these sheets are twice the physical size, so the cap
       is on the long side instead. Placement is the same
       3-corner affine (L.imageOverlay.rotated, TL/TR/BL);
       the affine fit residual on each GeoPDF's own control
       points is <= 1.5e-04 deg, and the Waboose corners reproduce
       GDAL's to ~0.002 deg (docs/dnr-geopdf-layers-2026-11-16.md).
       Sheet images ride the same zoom >= 11 gate as the NCTA
       sheets (sheetImages / applySheetImageGate above); the
       dashed outline + name label stay visible below that.
       Source GeoPDFs live in data/geopdf/ (repo, not site/).
       Group "The trail", subgroup "Minnesota DNR maps" — beside the NCTA
       sheets, under one collapsible sub-heading. NOT wired:
       Itasca Winter (no GeoPDF exists anywhere — only the 2019
       print PDF, not georeferenced; placing it by hand would be
       ~0.5 km off, so it is left out, see the note). The Paul
       Bunyan North / Heartland sheet was in the same situation
       in the first pass — the comprehensive Nov 16 survey found
       the real GeoPDF and it is wired below. Full survey
       (807 index entries, both lines):
       docs/dnr-geopdf-survey-2026-11-16.md; first-pass note:
       docs/dnr-geopdf-layers-2026-11-16.md. */
    id: "dnr-waboose", label: "DNR — Waboose (Paul Bunyan & Badoura)",
    title: "Paul Bunyan and Badoura State Forests Map — Minnesota DNR GeoPDF, 2017-06-14, placed by the map's own georeferencing",
    file: "data/dnr-waboose.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-burntside-bear-island", label: "DNR — Burntside & Bear Island",
    title: "Burntside and Bear Island State Forests Public Recreation Map — Minnesota DNR GeoPDF, 2019-07-02, placed by the map's own georeferencing",
    file: "data/dnr-burntside-bear-island.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-grand-portage-sf", label: "DNR — Grand Portage SF",
    title: "Grand Portage State Forest Public Geo PDF Recreation Map — Minnesota DNR GeoPDF, 2020-11-20, placed by the map's own georeferencing",
    file: "data/dnr-grand-portage-sf.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-remer", label: "DNR — Remer",
    title: "Golden Anniversary and Remer State Forests Geo Referenced Public Recreation Map (Remer panel) — Minnesota DNR GeoPDF, 2019-03-21, placed by the map's own georeferencing",
    file: "data/dnr-remer.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-white-earth", label: "DNR — White Earth",
    title: "White Earth State Forest Geo Reference Recreation Map — Minnesota DNR GeoPDF, 2019-03-21, placed by the map's own georeferencing",
    file: "data/dnr-white-earth.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-itasca-summer", label: "DNR — Itasca Summer",
    title: "Itasca Summer GEO — Minnesota DNR GeoPDF, 2026-06-23, placed by the map's own georeferencing",
    file: "data/dnr-itasca-summer.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-maplewood-summer", label: "DNR — Maplewood Summer",
    title: "Maplewood Summer GEO — Minnesota DNR GeoPDF, 2025-08-11, placed by the map's own georeferencing",
    file: "data/dnr-maplewood-summer.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-maplewood-winter", label: "DNR — Maplewood Winter",
    title: "Maplewood Winter GEO — Minnesota DNR GeoPDF, 2025-11-24, placed by the map's own georeferencing",
    file: "data/dnr-maplewood-winter.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-david-dill-taconite", label: "DNR — David Dill–Taconite",
    title: "David Dill Taconite GEO — Minnesota DNR GeoPDF, 2023-04-11, placed by the map's own georeferencing",
    file: "data/dnr-david-dill-taconite.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-lake-vermilion-soudan", label: "DNR — Lake Vermilion–Soudan",
    title: "Lake Vermilion-Soudan Underground Mine GEO — Minnesota DNR GeoPDF, 2026-06-24, placed by the map's own georeferencing",
    file: "data/dnr-lake-vermilion-soudan.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-finland-sf", label: "DNR — Finland SF",
    title: "Finland State Forest Public Recreation Map — Minnesota DNR GeoPDF, 2021-06-23, placed by the map's own georeferencing",
    file: "data/dnr-finland-sf.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-pat-bayle-sf", label: "DNR — Pat Bayle SF",
    title: "Pat Bayle State Forest Public GeoPDF Recreation Map — Minnesota DNR GeoPDF, 2021-05-19, placed by the map's own georeferencing",
    file: "data/dnr-pat-bayle-sf.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-bowstring-battleground-welsh-lake", label: "DNR — Bowstring–Battleground–Welsh Lake",
    title: "Bowstring, Battleground, and Welsh Lake State Forests Geo Referenced Public Recreation Map — Minnesota DNR GeoPDF, 2019-02-22, placed by the map's own georeferencing",
    file: "data/dnr-bowstring-battleground-welsh-lake.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-paul-bunyan-gulch-lake", label: "DNR — Paul Bunyan–Gulch Lake Cg",
    title: "Paul Bunyan State Forest - Gulch Lake Campground — Minnesota DNR GeoPDF, 2017-03-13, placed by the map's own georeferencing",
    file: "data/dnr-paul-bunyan-gulch-lake.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-tettegouche", label: "DNR — Tettegouche",
    title: "Tettegouche GEo — Minnesota DNR GeoPDF, 2026-07-27, placed by the map's own georeferencing",
    file: "data/dnr-tettegouche.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-split-rock-summer", label: "DNR — Split Rock Summer",
    title: "Split Rock Lighthouse Summer GEO — Minnesota DNR GeoPDF, 2026-10-28, placed by the map's own georeferencing",
    file: "data/dnr-split-rock-summer.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-split-rock-winter", label: "DNR — Split Rock Winter",
    title: "Split Rock Lighthouse Winter GEO — Minnesota DNR GeoPDF, 2026-10-28, placed by the map's own georeferencing",
    file: "data/dnr-split-rock-winter.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-judge-c-r-magney", label: "DNR — Judge C.R. Magney",
    title: "Judge C.R. Magney GEO — Minnesota DNR GeoPDF, 2026-06-09, placed by the map's own georeferencing",
    file: "data/dnr-judge-c-r-magney.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-temperance-river", label: "DNR — Temperance River",
    title: "Temperance River GEO — Minnesota DNR GeoPDF, 2026-06-09, placed by the map's own georeferencing",
    file: "data/dnr-temperance-river.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-cascade-river", label: "DNR — Cascade River",
    title: "Cascade River GEO — Minnesota DNR GeoPDF, 2021-12-23, placed by the map's own georeferencing",
    file: "data/dnr-cascade-river.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-george-crosby-manitou", label: "DNR — George Crosby Manitou",
    title: "George Crosby Manitou GEO — Minnesota DNR GeoPDF, 2024-08-05, placed by the map's own georeferencing",
    file: "data/dnr-george-crosby-manitou.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-gooseberry-falls-summer", label: "DNR — Gooseberry Falls Summer",
    title: "Gooseberry Falls Summer GEO — Minnesota DNR GeoPDF, 2026-05-22, placed by the map's own georeferencing",
    file: "data/dnr-gooseberry-falls-summer.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-gooseberry-falls-winter", label: "DNR — Gooseberry Falls Winter",
    title: "Gooseberry Falls Winter GEO — Minnesota DNR GeoPDF, 2025-11-17, placed by the map's own georeferencing",
    file: "data/dnr-gooseberry-falls-winter.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-jay-cooke-summer", label: "DNR — Jay Cooke Summer",
    title: "Jay Cooke Summer GEO — Minnesota DNR GeoPDF, 2025-07-02, placed by the map's own georeferencing",
    file: "data/dnr-jay-cooke-summer.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-jay-cooke-winter", label: "DNR — Jay Cooke Winter",
    title: "Jay Cooke Winter GEO — Minnesota DNR GeoPDF, 2025-10-27, placed by the map's own georeferencing",
    file: "data/dnr-jay-cooke-winter.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-paul-bunyan-north-heartland", label: "DNR — Paul Bunyan North–Heartland",
    title: "Paul Bunyan North_Heartland GEO — Minnesota DNR GeoPDF, 2026-07-09, placed by the map's own georeferencing",
    file: "data/dnr-paul-bunyan-north-heartland.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-munger-alex-laveau", label: "DNR — Munger–Alex Laveau",
    title: "Munger_Alex Laveau GEO — Minnesota DNR GeoPDF, 2026-09-30, placed by the map's own georeferencing",
    file: "data/dnr-munger-alex-laveau.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-central-lakes", label: "DNR — Central Lakes",
    title: "Central Lakes GEO — Minnesota DNR GeoPDF, 2025-10-01, placed by the map's own georeferencing",
    file: "data/dnr-central-lakes.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-taconite", label: "DNR — Taconite",
    title: "Taconite GEO — Minnesota DNR GeoPDF, 2023-04-12, placed by the map's own georeferencing",
    file: "data/dnr-taconite.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-gitchi-gami", label: "DNR — Gitchi-Gami",
    title: "Gitchi-Gami Gooseberry GEO — Minnesota DNR GeoPDF, 2026-06-16, placed by the map's own georeferencing",
    file: "data/dnr-gitchi-gami.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-cj-ramstad-duluth-britton-pit", label: "DNR — C.J. Ramstad–Duluth to Britton Pit",
    title: "CJ Ramstad_North Shore-Duluth to Britton Pit GEO — Minnesota DNR GeoPDF, 2023-04-11, placed by the map's own georeferencing",
    file: "data/dnr-cj-ramstad-duluth-britton-pit.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-cj-ramstad-britton-pit-finland", label: "DNR — C.J. Ramstad–Britton Pit to Finland SF",
    title: "CJ Ramstad_North Shore-Britton Pit to Finland State Forest GEO — Minnesota DNR GeoPDF, 2023-04-11, placed by the map's own georeferencing",
    file: "data/dnr-cj-ramstad-britton-pit-finland.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-cj-ramstad-finland-sawbill", label: "DNR — C.J. Ramstad–Finland SF to Sawbill Tr",
    title: "CJ Ramstad_North Shore-Finland State Forest to Sawbill Trail GEO — Minnesota DNR GeoPDF, 2023-04-11, placed by the map's own georeferencing",
    file: "data/dnr-cj-ramstad-finland-sawbill.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-cj-ramstad-sawbill-grand-marais", label: "DNR — C.J. Ramstad–Sawbill Tr to Grand Marais",
    title: "CJ Ramstad_North Shore-Sawbill Trails to Grand Marais GEO — Minnesota DNR GeoPDF, 2023-04-11, placed by the map's own georeferencing",
    file: "data/dnr-cj-ramstad-sawbill-grand-marais.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    id: "dnr-gitchi-gami-schroeder-lutsen", label: "DNR — Gitchi-Gami–Schroeder to Lutsen",
    title: "Gitchi-Gami Schroeder — Minnesota DNR GeoPDF, 2025-11-17, placed by the map's own georeferencing",
    file: "data/dnr-gitchi-gami-schroeder-lutsen.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Minnesota DNR maps",
    swatch: { kind: "fill", color: "#dbeafe", border: "#1d4ed8" },
    build: buildDnrGeopdf,
  },
  {
    /* Forest Service GeoPDF maps (Nov 16, 2026 — Paul: "put the
       geopdfs that are publicly available into this just like
       the DNR maps. name the group Forest Service. only do this
       for the maps that intersect the trail."). Motor Vehicle Use
       Maps (MVUMs) for the Chippewa and Superior National
       Forests — one overlay layer per sheet, all OFF by default
       and LAZY like the DNR sheets. Each map's GeoJSON
       (site/data/fs-<slug>.geojson) carries one feature: the map
       frame's true lat/lon quad (ring order BL, BR, TR, TL,
       [lon, lat]) read from the GeoPDF's own /Measure viewport,
       plus the title, date and Forest Service download URL. The
       image (site/data/fs-geopdf/<slug>.jpg) is the viewport's
       map frame rendered at 150 dpi and cropped to the frame,
       long side <= 2400 px. Placement is the same 3-corner
       affine as the DNR sheets, but the quad is computed through
       the map's own projection (NAD83 UTM 15N, per the /GCS) —
       CORRECTION Nov 16, 2026: the first pass fit a lon/lat
       affine and placed every sheet ~150-220 m off; the UTM
       route fits to 0.06-0.36 m and reproduces the PDF's own
       stated corner coordinates exactly (see buildFsGeopdf and
       docs/forest-service-geopdf-layers-2026-11-16.md). Sheet
       images ride the same zoom >= 11 gate as the NCTA and DNR
       sheets (sheetImages / applySheetImageGate above); the
       dashed outline + name label stay visible below that.
       Source GeoPDFs live in data/geopdf/ (repo, not site/).
       Group "Agency Maps", subgroup "Forest Service maps"
       (pull-down, collapsed by default) — NOT a subgroup of
       "The trail".
       NOT wired: the Chippewa North Front and North Back
       (neither frame holds trail — the NCT stays in the South
       sheet), the Superior Toimi Area map (nearest trail 2.4 km),
       and the Bally Creek and Norpine/Cascade ski sheets (no trail
       in frame). CORRECTION (Nov 16, 2026, second pass): the
       three Superior sheets once listed here as unfound (Border
       Area front, Vermilion River Area front, Isabella Area back)
       WERE found — direct PDF URLs via the forest's MVUM
       publications page — and each tested at 0.00 km of NCT
       tread (nearest tread 12.9 km Border, 19.7 km Vermilion
       River, 10.9 km Isabella). The MVUM set is now provably
       complete: Superior 8/8, Chippewa 4/4 — six wired, six
       tested at 0 km — so no NCT tread is missing from the
       viewer. See docs/forest-service-map-survey-2026-11-16.md.
       Excluded by scope:
       the Forest Visitor Maps (Avenza-only, $4.99, not files)
       and the FSTopo 1:24k quads (dozens of tiles duplicating
       the USGS Topo basemap). */
    id: "fs-chippewa-south-front", label: "FS — Chippewa South Front",
    title: "Chippewa National Forest Motor Vehicle Use Map, South Front — US Forest Service GeoPDF, 2026-01-06, 80.6 km of trail inside the frame, placed by the map's own georeferencing",
    file: "data/fs-chippewa-south-front.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Forest Service maps",
    swatch: { kind: "fill", color: "#dcfce7", border: "#166534" },
    build: buildFsGeopdf,
  },
  {
    id: "fs-chippewa-south-back", label: "FS — Chippewa South Back",
    title: "Chippewa National Forest Motor Vehicle Use Map, South Back — US Forest Service GeoPDF, 2026-01-06, 85.8 km of trail inside the frame, placed by the map's own georeferencing",
    file: "data/fs-chippewa-south-back.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Forest Service maps",
    swatch: { kind: "fill", color: "#dcfce7", border: "#166534" },
    build: buildFsGeopdf,
  },
  {
    id: "fs-ely", label: "FS — Ely",
    title: "Ely Area Motor Vehicle Use Map, Superior National Forest — US Forest Service GeoPDF, 2025-07-07, 92.1 km of trail inside the frame, placed by the map's own georeferencing",
    file: "data/fs-ely.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Forest Service maps",
    swatch: { kind: "fill", color: "#dcfce7", border: "#166534" },
    build: buildFsGeopdf,
  },
  {
    id: "fs-virginia", label: "FS — Virginia",
    title: "Virginia Area Motor Vehicle Use Map, Superior National Forest — US Forest Service GeoPDF, 2025-07-07, 74.7 km of trail inside the frame, placed by the map's own georeferencing",
    file: "data/fs-virginia.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Forest Service maps",
    swatch: { kind: "fill", color: "#dcfce7", border: "#166534" },
    build: buildFsGeopdf,
  },
  {
    id: "fs-upper-trail", label: "FS — Upper Trail",
    title: "Upper Trail Area Motor Vehicle Use Map, Superior National Forest — US Forest Service GeoPDF, 2025-07-01, 85.4 km of trail inside the frame, placed by the map's own georeferencing",
    file: "data/fs-upper-trail.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Forest Service maps",
    swatch: { kind: "fill", color: "#dcfce7", border: "#166534" },
    build: buildFsGeopdf,
  },
  {
    id: "fs-grand-marais", label: "FS — Grand Marais",
    title: "Superior National Forest Motor Vehicle Use Map for the Grand Marais Area — US Forest Service GeoPDF, 2025-08-08, 97.5 km of trail inside the frame, placed by the map's own georeferencing",
    file: "data/fs-grand-marais.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Forest Service maps",
    swatch: { kind: "fill", color: "#dcfce7", border: "#166534" },
    build: buildFsGeopdf,
  },
  {
    /* Tamarac National Wildlife Refuge land-status maps (Nov 16,
       2026; Paul: "add what you can that makes sense" from the
       map research). US Fish & Wildlife Service ServCat GeoPDFs,
       Dec 2017 (land status current to Aug 31, 2017): a
       refuge-wide index sheet (1:55,000) and three 1:24,000
       tiles covering the refuge in Becker County, where the NCT
       runs through. The NCT is NOT printed on these sheets —
       they show refuge land status (numbered ownership tracts
       over a grayscale topo base, refuge boundary in yellow).
       Quads through the map's own projection (NAD83 UTM 15N),
       fit residual 0.08-0.20 m (docs/tamarac-geopdf-layers-
       2026-11-16.md). The index sheet contains the three tiles'
       ground, so the four overlap heavily and their trail figures
       do NOT sum. Group "Agency Maps", subgroup "Fish & Wildlife
       maps" — beside the Minnesota DNR maps and the Forest
       Service maps. Federal public domain. The refuge's
       hunting-regulations map was NOT built: it has no /Measure
       viewport (not georeferenced). */
    id: "fws-tamarac-index", label: "FWS — Tamarac index",
    title: "Tamarac National Wildlife Refuge Land Status, refuge-wide index sheet — US Fish & Wildlife Service GeoPDF, 2017-12-11, 68.4 km of trail inside the frame, placed by the map's own georeferencing",
    file: "data/tamarac-index.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Fish & Wildlife maps",
    swatch: { kind: "fill", color: "#fef3c7", border: "#92400e" },
    build: buildFwsGeopdf,
  },
  {
    id: "fws-tamarac-1of3", label: "FWS — Tamarac 1 of 3",
    title: "Tamarac National Wildlife Refuge Land Status, Sheet 1 of 3 (northern tile) — US Fish & Wildlife Service GeoPDF, 2017-12-01, 5.6 km of trail inside the frame, placed by the map's own georeferencing",
    file: "data/tamarac-1of3.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Fish & Wildlife maps",
    swatch: { kind: "fill", color: "#fef3c7", border: "#92400e" },
    build: buildFwsGeopdf,
  },
  {
    id: "fws-tamarac-2of3", label: "FWS — Tamarac 2 of 3",
    title: "Tamarac National Wildlife Refuge Land Status, Sheet 2 of 3 (central tile) — US Fish & Wildlife Service GeoPDF, 2017-11-13, 17.6 km of trail inside the frame, placed by the map's own georeferencing",
    file: "data/tamarac-2of3.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Fish & Wildlife maps",
    swatch: { kind: "fill", color: "#fef3c7", border: "#92400e" },
    build: buildFwsGeopdf,
  },
  {
    id: "fws-tamarac-3of3", label: "FWS — Tamarac 3 of 3",
    title: "Tamarac National Wildlife Refuge Land Status, Sheet 3 of 3 (southern tile) — US Fish & Wildlife Service GeoPDF, 2017-12-01, 31.5 km of trail inside the frame, placed by the map's own georeferencing",
    file: "data/tamarac-3of3.geojson", onByDefault: false,
    group: "Agency Maps", subgroup: "Fish & Wildlife maps",
    swatch: { kind: "fill", color: "#fef3c7", border: "#92400e" },
    build: buildFwsGeopdf,
  },
  {
    /* Street View (Paul, Nov 13, 2026): the trailheads, road
       crossings and road-walk points verified to have Google
       Street View imagery (browser check Nov 13 — 11 of 19 spots;
       the other 8 have none; +13 parking spots the same day, +6
       verified road-walk points Nov 18, 2026 — 30 total). One
       camera marker per spot at the panorama location
       (where the photo was taken from), and the Street View link
       opens aimed at the trail crossing / trailhead (heading in
       the data). Off by default. Under "The trail" since Nov 13,
       2026 (Paul: "put street view under the trail"). The east Hwy 113
       spot is a user-contributed photosphere, not Google car
       coverage, and its popup says so. */
    id: "streetview", label: "Street View",
    title: "Google Street View at the trailheads and road " +
      "crossings that have it — opens aimed at the trail",
    file: "data/streetview.geojson", onByDefault: false,
    /* Moved Nov 16, 2026 (Paul: "I don't know where to stick
       that") — Street View is a way of looking at the trailheads
       from the road, not trail content, so it sits with the
       access-side layers in "Around the trail" instead of under
       "The trail". The camera pins stay above the trail line:
       markers must stay clickable, and Leaflet markers always
       draw above vector lines. */
    group: "Around the trail",
    swatch: { kind: "pin", color: "#4285f4" },
    build: function (gj) {
      clearSpiderfyPins("streetview");
      var camSvg = "<svg width='12' height='12' viewBox='0 0 16 16' " +
        "aria-hidden='true'><path d='M1.5 6h2.6l1.2-1.6h5.4L11.9 6h2.6 " +
        "A1.5 1.5 0 0 1 16 7.5v4A1.5 1.5 0 0 1 14.5 13h-13A1.5 1.5 0 0 1 " +
        "0 11.5v-4A1.5 1.5 0 0 1 1.5 6z' fill='#fff'/>" +
        "<circle cx='8' cy='9' r='2.8' fill='#4285f4'/>" +
        "<circle cx='12.5' cy='7.4' r='0.8' fill='#4285f4'/></svg>";
      return L.geoJSON(gj, {
        pointToLayer: function (f, latlng) {
          return L.marker(latlng, {
            keyboard: false,
            icon: L.divIcon({
              className: "sv-disc-wrap", iconSize: [19, 19],
              iconAnchor: [10, 10],
              html: "<span class='sv-disc'>" + camSvg + "</span>",
            }),
          });
        },
        onEachFeature: function (f, l) {
          var p = f.properties;
          var html = popKicker("Street View") +
            "<h3>" + esc(p.name) + "</h3>" +
            kvTable([
              ["Service", "Google Street View"],
              ["Imagery", p.imagery],
              ["View faces", p.faces],
            ]) +
            (p.photosphere
              ? "<p class='pop-note'>User-contributed photosphere, not " +
                "Google car coverage.</p>"
              : "") +
            "<div class='pop-actions'><a class='pop-link' href='" +
            p.url + "' target='_blank' rel='noopener'>" +
            "Open Street View</a></div>";
          bindPop(l, html);
          registerSpiderfyPin("streetview", l, f);
        },
      });
    },
  },
  {
    /* Drawn layers (Phase 1, Nov 25, 2026 — strategy
       docs/drawing-layers-strategy-2026-11-25.md §6): the user's
       own lines and polygons, drawn in the browser with the
       Leaflet-Geoman toolbar and stored in IndexedDB — never in
       the repo, never shared. noFetch: the group is built live by
       site/draw.js, which also owns the toolbar, the name/author
       prompt, the export buttons and the import picker. build()
       delegates to ITMDraw; if a share link switched this layer on
       before draw.js loaded, build returns a plain empty group and
       draw.js adopts it on init. Magenta #d946ef: the OHM dirt-bike
       layer already uses magenta #c51b8a, so this is a different
       magenta. OFF by default. */
    id: "drawn-local", label: "My drawings",
    title: "Lines and polygons you draw on this map — stored in " +
      "this browser only, never shared",
    noFetch: true, onByDefault: false, group: "Your layers",
    swatch: { kind: "line", color: "#d946ef" },
    build: function () {
      if (window.ITMDraw) return window.ITMDraw.localLayerGroup();
      return L.layerGroup();
    },
  },
];

/* The site copy of the inventory lives at site/data/assets.geojson.
   The photo pipeline writes data/assets/assets.geojson in the repo;
   its build step (or a copy) places the site copy here. Until the
   first real batch runs there is no inventory file, and the layer
   simply shows empty. */

var statusEl = document.getElementById("load-status");
var togglesEl = document.getElementById("layer-toggles");

function setStatus(msg) { statusEl.textContent = msg; }

/* --------------------------------------------------- Present mode
   R4 (design review, Nov 11, 2026): a meeting-room mode — the
   panel hides, the type grows, and the strip along the bottom
   carries the one line a room needs. Triggered by the panel's
   "Present" button, by the Work view, or by the keyboard
   shortcut "p" (which also turns it off). The panel can be
   brought back with the "Show panel" button. */
var presentMode = false;
var savedTreeHeightOpacity = null;
function setPresent(on) {
  presentMode = !!on;
  document.body.classList.toggle("present", presentMode);
  var strip = document.getElementById("present-strip");
  if (strip) strip.hidden = !presentMode;
  var showBtn = document.getElementById("show-panel-btn");
  if (showBtn) showBtn.hidden = !presentMode;
  /* Present mode is the Work view, not a separate state —
     switching views tracks it. Exiting Present leaves the
     view where it was (Work) — the panel comes back, the
     view does not change. */
  if (presentMode) setView("work");
  /* §7: the tree-height overlay runs at 60% in a room (the
     70% default swallows the amber sections on a projector);
     the user's own setting is restored on exit. */
  if (presentMode) {
    savedTreeHeightOpacity = treeHeightOpacity;
    setTreeHeightOpacity(0.60);
  } else if (savedTreeHeightOpacity != null) {
    setTreeHeightOpacity(savedTreeHeightOpacity);
    savedTreeHeightOpacity = null;
  }
  if (contoursLayerRef) contoursLayerRef.setStyle(contourStyle);
  applyContoursGate();
  updatePresentStrip();
  updatePresentKey();
  if (presentMode) map.invalidateSize();
}
function updatePresentStrip() {
  var strip = document.getElementById("present-strip");
  if (!strip) return;
  strip.textContent = "2.9 mi unadopted · Chip-5 and Chip-6";
}
/* The tree-height key in Present mode: the panel (and its key)
   is hidden in a room, so the key rides in its own fixed
   element — shown only while the overlay is on. */
function updatePresentKey() {
  var pk = document.getElementById("present-key");
  if (!pk) return;
  var treeDef = layerById("treeheight");
  var on = presentMode && treeDef && treeDef.box && treeDef.box.checked;
  if (!on) { pk.hidden = true; return; }
  var key = document.querySelector(".land-extra .key");
  if (!key) { pk.hidden = true; return; }
  pk.innerHTML = key.outerHTML;
  pk.hidden = false;
}
document.addEventListener("keydown", function (e) {
  var t = e.target;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" ||
      t.tagName === "SELECT" || t.isContentEditable)) return;
  if (e.key === "p" || e.key === "P") setPresent(!presentMode);
  if (e.key === "Escape" && presentMode) setPresent(false);
});

/* --------------------------------------------------- view switch
   R6 (design review, Nov 11, 2026): three views — Work,
   Explore, Visit — as PRESETS over the same data, not three
   maps. The switch is the first thing under the title; the
   panel groups re-sort under it, and only the layer toggles
   change. Default is Explore (the current home screen).
   Work = Present mode (panel hidden, work list first) and is
   also what the "Present" button and the "p" key reach.
   The choice is remembered in localStorage; a shared link
   carries it as #view=work|explore|visit. */
var currentView = "work";
var VIEW_PRESETS = {
  /* Work: the panel as redesigned — the adoption gap on,
     the assets and places on. Tree height stays OFF by
     default (Paul, Nov 12) — it is a toggle the reader turns
     on. */
  work: { on: ["gaps", "assets", "places",
               "chapterplaces"],
          off: ["treeheight"] },
  /* Explore: the same map with the management toggles
     hidden and the trail + places + chapter places on.
     The assets (photos) stay on. */
  explore: { on: ["assets", "places", "chapterplaces"],
             off: ["treeheight"] },
  /* Visit: the public face — the trail, the places, the
     photos; the land stays off, and the panel shows nothing
     beyond Find and the welcome line. */
  visit: { on: ["assets", "places", "chapterplaces"],
           off: ["treeheight"] },
};
function setView(view) {
  if (!VIEW_PRESETS[view]) view = "explore";
  currentView = view;
  var preset = VIEW_PRESETS[view];
  (preset.on || []).forEach(function (id) {
    var def = layerById(id);
    if (!def || !def.box) return;
    if (!def.box.checked) { def.box.checked = true; ensureLayer(def, false); }
  });
  (preset.off || []).forEach(function (id) {
    var def = layerById(id);
    if (!def || !def.box) return;
    if (def.box.checked) {
      def.box.checked = false;
      if (def.layer) map.removeLayer(def.layer);
    }
  });
  syncSheetBlendRow();
  var sw = document.getElementById("view-switch");
  if (sw) {
    var btns = sw.querySelectorAll("button");
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute("data-view") === view;
      btns[i].classList.toggle("on", on);
      btns[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
  }
  /* The work list leads the panel in Work view; the title block
     leads it everywhere else (R2). Explore hides the work list
     and the management toggles; Visit hides the panel chrome
     beyond Find and the welcome line (R6) — the CSS reads
     these classes. */
  document.body.classList.toggle("view-work", view === "work");
  document.body.classList.toggle("view-explore", view === "explore");
  document.body.classList.toggle("view-visit", view === "visit");
  updatePresentStrip();
  try { localStorage.setItem("itm-view", view); } catch (e) {}
  /* A view change is a new shareable view — the writer records
     the full state (view, centre, base, layers, types). During
     load shareHashReady is false, so the preset application here
     never clobbers an incoming link; applyHash turns the writer
     on once the link is applied. */
  syncCampingBox(); /* the preset may have switched Camping */
  syncAlertsBox(); /* the preset may have switched Trail alerts */
  writeShareHash();
}
(function initView() {
  /* Work-only for now (Paul, Nov 13, 2026): the Work / Explore /
     Visit switch is off the panel, so the view is always Work.
     A saved choice or a #v=… link no longer wins over it. The
     Explore / Visit presets stay in VIEW_PRESETS for a later
     return — only the switch and the override are gone. */
  var view = "work";
  currentView = view;
  /* The toggles are applied once the panel exists (the panel
     builder calls applyViewPreset); the body class is set here
     so the first paint is right. */
  document.body.classList.toggle("view-work", view === "work");
  document.body.classList.toggle("view-explore", view === "explore");
  document.body.classList.toggle("view-visit", view === "visit");
})();

/* ------------------------------------------------- shareable view
   (Paul, Nov 12, 2026): the URL hash carries the whole viewer
   state, so a copied link opens exactly what the sender sees.
   HASH FORMAT — keep it stable; old shared links must keep
   opening. Params, in canonical order:
     v=work|explore|visit    view preset
     view=lat,lng,zoom        centre (5 decimals) + zoom
     base=topo|aerial|...     background, by BASES code
     layers=id,-id,...        EVERY layer toggle (id = on, -id = off)
     types=CP,SG,-BW,...      EVERY asset-type toggle, same convention
     places=Parking,POI,...   EVERY NCTA Places kind toggle, same convention
     blend=NN[m]              Matt's sheets blend: opacity %, m=multiply
   The writer always records the FULL state, so a link is exact
   and self-contained. The reader (applyHash) is delta-tolerant:
   an old link that lists only some layers still works — listed
   tokens win, unlisted layers keep their state. */
var shareHashReady = false; /* false until applyHash has run, so the
   preset application during load never clobbers an incoming link */
/* Compact share links (Paul, Nov 24, 2026): the writer encodes
   ONLY the layers and toggles that differ from their defaults —
   a default view with parcels on is now "layers=parcels" instead
   of all 101 layer ids plus every type and place kind (~1,900
   characters). The reader (applyHash) needs no change: it leaves
   any unlisted toggle at its default, so it accepts both the old
   long form and this compact form — old shared links keep
   working, and applying one normalizes it to the compact form
   (applyHash calls writeShareHash at the end). Second pass
   (Nov 30, 2026): v= dropped (the reader never looks at it),
   base= dropped when it is the default topo, coordinates to
   4 decimals (~11 m, plenty for a trail map). A defaultFrom layer ("boundaries", derived from
   "stretches") counts as at-default when it matches its source
   toggle's CURRENT state, because that is what the reader
   re-derives for an unlisted boundaries. */
function writeShareHash() {
  if (!shareHashReady || !history.replaceState) return;
  var c = map.getCenter();
  /* Compact, second pass (Nov 30, 2026): v= is dropped — the reader
     never looks at it — base= is dropped when it is the default
     topo, and coordinates go to 4 decimals (~11 m, plenty for a
     trail map). Old links with v=/base=/5 decimals still open:
     the reader only acts on params that are present. */
  var parts = [];
  if (currentChapter) parts.push("chapter=" + currentChapter);
  parts.push(
    "view=" + c.lat.toFixed(4) + "," + c.lng.toFixed(4) + "," +
      map.getZoom());
  var baseCode = (currentBase && currentBase.code ?
    currentBase.code : "topo");
  if (baseCode !== "topo") parts.push("base=" + baseCode);
  var layerParts = [];
  LAYERS.forEach(function (def) {
    if (def.enabled === false || !def.box) return;
    var atDefault;
    if (def.defaultFrom) {
      var srcDef = layerById(def.defaultFrom);
      atDefault = !!(srcDef && srcDef.box &&
        def.box.checked === srcDef.box.checked);
    } else {
      atDefault = def.box.checked === !!def.onByDefault;
    }
    if (!atDefault) {
      layerParts.push(def.box.checked ? def.id : "-" + def.id);
    }
  });
  if (layerParts.length) parts.push("layers=" + layerParts.join(","));
  var typeParts = [];
  ASSET_TYPE_TOGGLES.forEach(function (t) {
    if (!assetTypeOn[t[0]]) typeParts.push("-" + t[0]);
  });
  if (typeParts.length) parts.push("types=" + typeParts.join(","));
  var placeParts = [];
  PLACES_KIND_TOGGLES.forEach(function (t) {
    if (!placesKindOn[t[0]]) placeParts.push("-" + t[0]);
  });
  if (placeParts.length) parts.push("places=" + placeParts.join(","));
  /* Matt's sheets blend (Dec 25, 2026): blend=NN[m], NN =
     opacity percent, m = multiply. Written only off-default
     (92% normal), like base=/layers=. */
  if (sheetBlend.multiply ||
      Math.round(sheetBlend.opacity * 100) !== 92) {
    parts.push("blend=" + Math.round(sheetBlend.opacity * 100) +
      (sheetBlend.multiply ? "m" : ""));
  }
  history.replaceState(null, "", "#" + parts.join("&"));
}

/* Panel groups (design review R2): the panel is organized by
   task, not by data source. The LAYERS array order is the build
   order; the PANEL order is this list, so a def's group decides
   where its toggle lands, not its position in the array. */
var PANEL_GROUPS = ["The trail", "Road walk", "ITM inventory", "Agency Maps",
                    "Other trails", "Crossings & land", "The land", "Land ownership", "Around the trail",
                    "Your layers"];
LAYERS.forEach(function (def) {
  def.layer = null;
  def.loading = false;
  if (def.enabled === false) { def.box = null; return; }
  var label = document.createElement("label");
  var box = document.createElement("input");
  box.type = "checkbox";
  box.checked = def.onByDefault;
  if (def.defaultFrom) {
    /* One-time initial-state derivation (Adoption segment ends
       start from the Adopted sections state). This runs only here,
       at panel build — never on later toggle changes. The source
       def precedes this one in LAYERS, so its box already exists. */
    var srcDef = layerById(def.defaultFrom);
    if (srcDef && srcDef.box) box.checked = srcDef.box.checked;
  }
  label.appendChild(box);
  var sw = document.createElement("span");
  sw.innerHTML = swatchFor(def);
  label.appendChild(sw.firstChild || document.createTextNode(""));
  label.appendChild(document.createTextNode(def.label));
  if (def.title) label.title = def.title;
  var suffix = null;
  if (def.emptyUntilData) {
    suffix = document.createElement("span");
    suffix.className = "tog-suffix";
    suffix.textContent = "(no photos yet)";
    label.appendChild(suffix);
    box.disabled = true;
    label.classList.add("disabled");
  }
  var errEl = document.createElement("div");
  errEl.className = "tog-error";
  errEl.hidden = true;
  def.box = box;
  def.errEl = errEl;
  def._label = label;
  box.addEventListener("change", function () {
    if (box.checked) { ensureLayer(def, true); }
    else if (def.layer) { map.removeLayer(def.layer); }
    showImageryDate(); /* the corner chip lists live-layer dates too */
    if (def.id === "treeheight") updatePresentKey();
    syncSheetBlendRow(); /* blend controls ride the sheets toggle */
    /* No cross-toggle mirroring: Adoption segment ends are
       controlled only by their own checkbox (Nov 11, 2026). */
    writeShareHash(); /* a layer change is a new shareable view */
  });
  if (def.emptyUntilData) {
    /* Probe once: if the inventory file exists after all, wake the
       toggle up (UX P4 — a checked-but-empty control teaches users
       to distrust the others). */
    fetch(def.file).then(function (r) {
      if (!r.ok) return;
      box.disabled = false;
      label.classList.remove("disabled");
      if (suffix) suffix.textContent = "";
    }).catch(function () {});
  }
  /* Start whatever the box starts as — for most defs that is just
     onByDefault; for a defaultFrom def it is the derived state. */
  if (box.checked) ensureLayer(def, false);
});
/* Phase 2: lay the toggles out in panel (task) order. */
var GROUP_PULLDOWNS = ["The trail", "Road walk", "ITM inventory", "Agency Maps", "Other trails", "Crossings & land", "The land",
  "Land ownership", "Around the trail", "Your layers"]; /* Paul, Nov 13, 2026 — these groups are
  pull-downs: a disclosure on the heading, the layers hidden
  until opened. (The trail + Land ownership first; ITM inventory
  + The land added the same day; Around the trail added Nov 16,
  2026.) A def with a `subgroup`
  (Timber sales and Management under The land) gets its own
  sub-heading + pull-down inside its group, created on first
  use. Both start collapsed, like the
  ITM Assets / NCTA Places sub-toggles. */
PANEL_GROUPS.forEach(function (group) {
  var container = togglesEl;
  if (!container) return;
  var headed = false;
  var groupBody = null;
  var subGroups = {};
  LAYERS.forEach(function (def) {
    if (def.enabled === false || !def._label) return;
    if (def.group !== group || def.hiddenToggle) return;
    if (!headed) {
      var gh = document.createElement("div");
      gh.className = "tog-group";
      gh.textContent = group;
      container.appendChild(gh);
      headed = true;
      /* The group's layers live in a body div so a pull-down
         group can hide them. */
      groupBody = document.createElement("div");
      groupBody.className = "tog-group-body";
      container.appendChild(groupBody);
      if (GROUP_PULLDOWNS.indexOf(group) >= 0) {
        var gbtn = document.createElement("button");
        gbtn.type = "button";
        gbtn.className = "tog-expand";
        gbtn.textContent = "▸";
        gbtn.setAttribute("aria-expanded", "false");
        gbtn.setAttribute("aria-label", "Show " + group);
        gbtn.title = "Show " + group;
        gh.appendChild(gbtn);
        groupBody.classList.add("collapsed");
        /* Whole-row toggle (Paul, Nov 16, 2026): the heading
           itself is the click target, not just the arrow — the
           arrow button has no listener of its own; its click
           bubbles up to the heading and toggles once. */
        gh.addEventListener("click", function () {
          var collapsed = groupBody.classList.toggle("collapsed");
          gbtn.textContent = collapsed ? "▸" : "▾";
          gbtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
          gbtn.title = (collapsed ? "Show " : "Hide ") + group;
        });
      }
    }
    var target = groupBody;
    if (def.subgroup) {
      if (!subGroups[def.subgroup]) {
        var sh = document.createElement("div");
        sh.className = "tog-subgroup";
        sh.textContent = def.subgroup;
        var sbtn = document.createElement("button");
        sbtn.type = "button";
        sbtn.className = "tog-expand";
        sbtn.textContent = "▸";
        sbtn.setAttribute("aria-expanded", "false");
        sbtn.setAttribute("aria-label", "Show " + def.subgroup);
        sbtn.title = "Show " + def.subgroup;
        sh.appendChild(sbtn);
        var sbody = document.createElement("div");
        sbody.className = "tog-subgroup-body collapsed";
        groupBody.appendChild(sh);
        groupBody.appendChild(sbody);
        /* Whole-row toggle, same as the group heading above
           (Paul, Nov 16, 2026): the sub-group heading is the
           click target; the arrow button's click bubbles up. */
        sh.addEventListener("click", function () {
          var collapsed = sbody.classList.toggle("collapsed");
          sbtn.textContent = collapsed ? "▸" : "▾";
          sbtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
          sbtn.title = (collapsed ? "Show " : "Hide ") + def.subgroup;
        });
        subGroups[def.subgroup] = sbody;
      }
      target = subGroups[def.subgroup];
    }
    target.appendChild(def._label);
    target.appendChild(def.errEl);
    if (def.panelExtra) def.panelExtra(def._label);
  });
});
/* Apply the current view's preset now that the toggles exist
   (R6) — the onByDefault states are the Work view's, so this
   is a no-op for the default view except for Tree height,
   which the Work preset switches on. An explicit #layers=
   hash below still wins over the preset. */
setView(currentView);

/* Canopy hover readout (Paul, Nov 12, 2026): the mousemove
   wiring lives here, after the panel exists, so the readout
   element the panelExtra created is already in place. */
wireCanopyHover();

/* Wire the panel's own buttons (R4/R6/R7): Present and the
   Copy link. The view switch and Hide panel are gone (Paul,
   Nov 13, 2026 — Work-only for now). */
(function wirePanelButtons() {
  var presentBtn = document.getElementById("present-btn");
  if (presentBtn) presentBtn.addEventListener("click", function () {
    setPresent(true);
  });
  var showBtn = document.getElementById("show-panel-btn");
  if (showBtn) showBtn.addEventListener("click", function () {
    setPresent(false);
  });
  /* Copy link (Paul, Nov 12, 2026): copies the current view as a
     link, so the recipient opens exactly this view. Clipboard API
     where it exists (https / localhost), textarea + execCommand
     fallback for plain http. Short form (Nov 30, 2026): the copied
     URL uses the short canonical origin pauljmorin.github.io/itm/,
     whose redirect forwards to this viewer and preserves the hash
     — the same view on a shorter link, whichever address the
     viewer itself was opened from. */
  var copyLinkBtn = document.getElementById("copy-link-btn");
  if (copyLinkBtn) copyLinkBtn.addEventListener("click", function () {
    writeShareHash(); /* the hash must carry the state as of now */
    var url = "https://pauljmorin.github.io/itm/" + location.hash;
    function done(ok) {
      copyLinkBtn.textContent = ok ? "Copied" :
        "Copy failed — copy the address bar";
      window.setTimeout(function () {
        copyLinkBtn.textContent = "Copy link";
      }, 2000);
    }
    function fallbackCopy(text) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
      done(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        done(true);
      }, function () { fallbackCopy(url); });
    } else {
      fallbackCopy(url);
    }
  });
})();


/* Chapter board presets: apply + buttons (Paul, Dec 15, 2026).
   Applying a preset turns the board layers on, the past-sales /
   parcels / ITM-inventory layers off (except ITM's own), reveals
   every affected toggle by expanding its collapsed group and
   subgroup, opens the Legend, and writes a plain-language note
   in the panel. A #layers= token in the same link still wins
   over the preset (applyHash runs the preset first). */
function revealToggle(def) {
  var el = def && def._label;
  while (el && el !== togglesEl) {
    if (el.classList && el.classList.contains("collapsed")) {
      el.classList.remove("collapsed");
      var head = el.previousElementSibling;
      var btn = head ? head.querySelector(".tog-expand") : null;
      if (btn) { btn.textContent = "\u25be";
        btn.setAttribute("aria-expanded", "true"); }
    }
    el = el.parentElement;
  }
}
function setLayerOn(id, on) {
  var def = layerById(id);
  if (!def || !def.box) return;
  def.box.checked = !!on;
  if (on) { ensureLayer(def, false); revealToggle(def); }
  else if (def.layer) { map.removeLayer(def.layer); }
  syncSheetBlendRow();
}
function applyChapterPreset(code, fit) {
  var preset = chapterPreset(code);
  if (!preset) return false;
  currentChapter = preset.code;
  BOARD_LAYERS_ON.forEach(function (id) { setLayerOn(id, true); });
  BOARD_LAYERS_OFF.forEach(function (id) { setLayerOn(id, false); });
  /* Parcels stay off, but their toggle is revealed so a board
     member can turn the owner-name layer on deliberately. */
  revealToggle(layerById("parcels-ownership"));
  if (preset.code !== "itm") {
    ITM_ONLY_LAYERS.forEach(function (id) { setLayerOn(id, false); });
  }
  if (preset.code !== "stn") setLayerOn("trail-stn", false);
  (preset.off || []).forEach(function (id) { setLayerOn(id, false); });
  (preset.on || []).forEach(function (id) { setLayerOn(id, true); });
  if (fit) {
    try { map.fitBounds(preset.bounds, { padding: [24, 24] }); }
    catch (e) {}
  }
  var cpBody = document.getElementById("chapter-presets-body");
  if (cpBody && cpBody.classList.contains("collapsed")) {
    cpBody.classList.remove("collapsed");
    var cpBtn = document.getElementById("chapter-presets-expand");
    if (cpBtn) { cpBtn.textContent = "\u25be";
      cpBtn.setAttribute("aria-expanded", "true");
      cpBtn.title = "Hide Center on chapter"; }
  }
  var btns = document.querySelectorAll("#chapter-presets button");
  for (var i = 0; i < btns.length; i++) {
    btns[i].setAttribute("aria-pressed",
      btns[i].getAttribute("data-chapter") === preset.code ?
        "true" : "false");
  }
  var note = document.getElementById("chapter-preset-note");
  if (note) {
    note.hidden = false;
    note.textContent = preset.name + " board view: trail, " +
      "chapter boundaries, NCTA mile markers (the authoritative " +
      "mileage), trail alerts and reroutes, timber to be " +
      "auctioned (red) and assessed for future sale (amber), " +
      "government-owned lands, and NCTA Places are on; their " +
      "toggles are open in the panel below. Already-auctioned " +
      "timber (dashed gray) and parcels (owner name only) are " +
      "off — turn them on in the panel if needed." +
      (preset.code === "itm" ?
        " Chainage here is derived miles from the chapter's " +
        "west end, not NCTA mileage." : "") +
      (preset.code === "arw" ?
        " Ownership parcels are ON and colored " +
        "by class; government-owned and timber washes are OFF " +
        "in this preset so the parcels read at corridor zoom." : "") +
      (preset.note ? " " + preset.note : "");
  }
  /* Open the Legend directly, not via btn.click(): on a
     #chapter= load this runs before the corner-UI wiring at
     the end of the file, so the button has no listener yet. */
  var legendCard = document.getElementById("legend-card");
  var legendBtn = document.getElementById("btn-legend");
  if (legendCard) {
    legendCard.hidden = false;
    if (preset.code === "arw") {
      var oh = document.getElementById("legend-ownership");
      if (oh) legendCard.scrollTop = Math.max(0, oh.offsetTop - 48);
    } else legendCard.scrollTop = 0;
  }
  if (legendBtn) {
    legendBtn.setAttribute("aria-pressed", "true");
    legendBtn.classList.add("active");
  }
  document.body.setAttribute("data-chapter-preset", preset.code);
  syncCampingBox();
  syncAlertsBox();
  writeShareHash();
  return true;
}
(function buildChapterPresets() {
  var host = document.getElementById("chapter-presets");
  if (!host) return;
  /* Center on chapter pull-down (Paul, Dec 25, 2026): same
     whole-row disclosure as the layer groups; pills keep their
     exact one-click board behavior inside. */
  var head = document.getElementById("chapter-presets-head");
  var body = document.getElementById("chapter-presets-body");
  var btn = document.getElementById("chapter-presets-expand");
  if (head && body && btn) {
    head.addEventListener("click", function () {
      var collapsed = body.classList.toggle("collapsed");
      btn.textContent = collapsed ? "\u25b8" : "\u25be";
      btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
      btn.title = (collapsed ? "Show " : "Hide ") + "Center on chapter";
    });
  }
  CHAPTER_PRESETS.forEach(function (preset) {
    var b = document.createElement("button");
    b.type = "button";
    b.textContent = preset.name;
    b.setAttribute("data-chapter", preset.code);
    b.setAttribute("aria-pressed", "false");
    b.title = "Board view: " + preset.name;
    b.addEventListener("click", function () {
      applyChapterPreset(preset.code, true);
    });
    host.appendChild(b);
  });
})();

/* Optional URL hash — the shareable view (Paul, Nov 12, 2026;
   full format documented at writeShareHash):
   #view=lat,lon,zoom opens at that view instead of fitting the
   whole trail; #base=code picks the background; #layers=… lists
   layers to switch on (a token prefixed with "-" switches that
   layer OFF); #types=… does the same for the asset-type toggles
   (uppercase codes); #places=… does the same for the NCTA Places
   kind toggles. A token not listed leaves that toggle as
   the preset left it, so old partial links still work. */
var requestedView = null;
(function applyHash() {
  var hash = location.hash || "";
  var vm = /view=([-\d.]+),([-\d.]+),(\d+(?:\.\d+)?)/.exec(hash);
  if (vm) {
    requestedView = [parseFloat(vm[1]), parseFloat(vm[2])];
    requestedView.push(parseFloat(vm[3]));
  }
  var cm = /chapter=([a-z]+)/.exec(hash);
  if (cm && chapterPreset(cm[1])) {
    /* Preset first; #layers= tokens below override it. Framing:
       #view= wins if present, else the chapter bounds. */
    applyChapterPreset(cm[1], !vm);
  }
  var bm = /base=([a-z0-9\-]+)/.exec(hash);
  if (bm) {
    var baseDef = baseByCode(bm[1]);
    if (baseDef) setBase(baseDef.name);
  }
  /* Both share-link forms land here: the old long form (every
     toggle listed) and the compact form (only diffs from the
     defaults — see writeShareHash). Either way an unlisted toggle
     is left exactly as the panel built it, so old links restore
     the same view they always did. */
  var m = /layers=([a-z,\-]+)/.exec(hash);
  /* Old parcel layer ids (pre Dec 25, 2026) map to the single
     statewide ownership layer; Driftless has no successor. */
  var LAYER_ALIASES = { "parcels": "parcels-ownership",
    "parcels-arrowhead": "parcels-ownership",
    "parcels-arrowhead-ownership": "parcels-ownership",
    "parcels-stn": "parcels-ownership" };
  var wanted = [], unwanted = [];
  if (m) {
    m[1].split(",").forEach(function (tok) {
      var neg = tok.charAt(0) === "-";
      var id = neg ? tok.slice(1) : tok;
      if (LAYER_ALIASES[id]) id = LAYER_ALIASES[id];
      if (neg) unwanted.push(id);
      else if (id) wanted.push(id);
    });
    LAYERS.forEach(function (def) {
      if (def.enabled === false || !def.box) return;
      if (unwanted.indexOf(def.id) >= 0) {
        def.box.checked = false;
        if (def.layer) map.removeLayer(def.layer);
      } else if (wanted.indexOf(def.id) >= 0 && !def.box.checked) {
        def.box.checked = true;
        ensureLayer(def, false);
        /* Reveal its toggle: expand collapsed group/subgroup
           ancestors so a hash-enabled layer can be turned off
           where it sits with its siblings (Paul, Dec 14). */
        var el = def._label;
        while (el && el !== togglesEl) {
          if (el.classList && el.classList.contains("collapsed")) {
            el.classList.remove("collapsed");
            var head = el.previousElementSibling;
            var btn = head ? head.querySelector(".tog-expand") : null;
            if (btn) { btn.textContent = "▾";
              btn.setAttribute("aria-expanded", "true"); }
          }
          el = el.parentElement;
        }
      }
    });
  }
  var tm = /types=([A-Z,\-]+)/.exec(hash);
  if (tm) {
    tm[1].split(",").forEach(function (tok) {
      var off = tok.charAt(0) === "-";
      var code = off ? tok.slice(1) : tok;
      if (!code) return;
      var known = false;
      ASSET_TYPE_TOGGLES.forEach(function (t) {
        if (t[0] === code) known = true;
      });
      if (!known) return;
      assetTypeOn[code] = !off;
      var tbox = assetTypeBoxes[code];
      if (tbox) tbox.checked = !off;
      var sub = assetsTypeLayers[code];
      var def = layerById("assets");
      /* If the assets layer has not built yet, the build reads
         assetTypeOn and picks this up; nothing more to do here. */
      if (!sub || !def || !def.layer) return;
      if (!off) def.layer.addLayer(sub);
      else def.layer.removeLayer(sub);
    });
  }
  var pm = /places=([A-Za-z,\-]+)/.exec(hash);
  if (pm) {
    pm[1].split(",").forEach(function (tok) {
      var off = tok.charAt(0) === "-";
      var kind = off ? tok.slice(1) : tok;
      if (!kind) return;
      var known = false;
      PLACES_KIND_TOGGLES.forEach(function (t) {
        if (t[0] === kind) known = true;
      });
      if (!known) return;
      placesKindOn[kind] = !off;
      var pbox = placesKindBoxes[kind];
      if (pbox) pbox.checked = !off;
      var sub = placesKindLayers[kind];
      var def = layerById("places");
      /* If the places layer has not built yet, the build reads
         placesKindOn and picks this up; nothing more to do here. */
      if (!sub || !def || !def.layer || !placesInnerRef) return;
      if (!off) placesInnerRef.addLayer(sub);
      else placesInnerRef.removeLayer(sub);
    });
  }
  /* Adoption segment ends: an explicit hash token for them (on or
     off) wins. Otherwise their initial state is derived from the
     Adopted sections state as the hash leaves it — the same
     one-time derivation the panel builder applied at build. */
  var b = layerById("boundaries"), s = layerById("stretches");
  if (b && b.box && s && s.box &&
      wanted.indexOf("boundaries") < 0 &&
      unwanted.indexOf("boundaries") < 0) {
    b.box.checked = !!s.box.checked;
    if (b.box.checked) { ensureLayer(b, false); }
    else if (b.layer) { map.removeLayer(b.layer); }
  }
  /* The link is applied: the live writer may now record state
     without clobbering it. Normalize the hash to the full
     canonical form so Copy link works before any interaction. */
  /* Matt's sheets blend (Dec 25, 2026): blend=NN[m]. Applied
     to state, controls and any already-built sheet images;
     the build reads sheetBlend for sheets not yet built. */
  var blm = /blend=(\d{1,3})(m)?(?:&|$)/.exec(hash);
  if (blm) {
    sheetBlend.opacity =
      Math.min(100, Math.max(5, parseInt(blm[1], 10))) / 100;
    sheetBlend.multiply = !!blm[2];
    syncSheetBlendControls();
    applySheetBlend();
  }
  syncSheetBlendRow(); /* the link may have switched the sheets */
  syncCampingBox(); /* the link may have switched Camping */
  syncAlertsBox(); /* the link may have switched Trail alerts */
  shareHashReady = true;
  writeShareHash();
})();

function ensureLayer(def, announce) {
  if (def.enabled === false) return;
  if (def.layer) {
    /* Live layers re-fetch on every toggle-on (Nov 28, 2026 —
       the WFIGS fire feed): a def with a `refresh` re-reads its
       source instead of serving the first fetch forever. */
    if (def.refresh) { try { def.refresh(def); } catch (e) {} }
    def.layer.addTo(map);
    if (def.gate) def.gate();
    return;
  }
  if (def.loading) return;
  def.loading = true;
  if (def.noFetch) {
    /* Built from live objects, not a file (the Tree height
       overlay is two tile layers, not GeoJSON). */
    def.layer = def.build(null);
    if (def.refresh) { try { def.refresh(def); } catch (e) {} }
    if (def.box && def.box.checked) def.layer.addTo(map);
    def.loading = false;
    if (def.errEl) def.errEl.hidden = true;
    setStatus("");
    return;
  }
  if (announce) setStatus("Loading " + def.label + "…");
  /* A def with `files` loads several chunks and merges them into
     one FeatureCollection before build (Nov 28, 2026 — the
     wetlands + snowmobile files exceed Cloudflare's 25 MB
     direct-upload limit, so the preview serves the index.html
     fallback for the single file; the chunks are each under it).
     A fetch that returns HTML instead of JSON (the preview's
     fallback for a missing or oversize asset) says so plainly
     instead of surfacing the raw parse error. */
  var fileList = def.files || [def.file];
  Promise.all(fileList.map(function (u) {
    return fetch(u)
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(function (t) {
        if (/^\s*</.test(t)) {
          throw new Error("not available on this preview — try the live site");
        }
        return JSON.parse(t);
      });
  }))
    .then(function (parts) {
      var gj = parts[0];
      if (parts.length > 1) {
        var feats = [];
        parts.forEach(function (p) {
          feats.push.apply(feats, p.features || []);
        });
        gj = { type: "FeatureCollection", features: feats };
        if (parts[0].metadata) gj.metadata = parts[0].metadata;
      }
      def.layer = def.build(gj);
      if (def.box && def.box.checked) def.layer.addTo(map);
      if (def.gate) def.gate();
      if (def.id === "trail") {
        if (requestedView) {
          map.setView([requestedView[0], requestedView[1]],
                      requestedView[2]);
        } else if (currentChapter && chapterPreset(currentChapter)) {
          try {
            map.fitBounds(chapterPreset(currentChapter).bounds,
              { padding: [24, 24] });
          } catch (e) {}
        } else {
          /* Pad generously (UX P1): the east terminus label reaches
             ~90 px past its anchor and was clipped at the viewport
             edge; cap the opening zoom at 10. */
          try {
            map.fitBounds(def.layer.getBounds().pad(0.07), {
              paddingTopRight: [100, 20], maxZoom: 10,
            });
          } catch (e) {}
        }
        def.layer.bringToFront();
      }
      def.loading = false;
      if (def.errEl) def.errEl.hidden = true;
      setStatus("");
    })
    .catch(function (err) {
      def.loading = false;
      if (def.missingOk) {
        def.layer = L.layerGroup();
        if (def.box && def.box.checked) def.layer.addTo(map);
        setStatus("");
      } else {
        /* Load errors surface at the toggle that failed (UX P9),
           not in a status line under the panel. */
        if (def.errEl) {
          def.errEl.textContent = "Could not load " + def.label +
            " (" + err.message + ").";
          def.errEl.hidden = false;
        }
        setStatus("");
        if (def.box) def.box.checked = false;
      }
    });
}

/* Draw order, re-asserted on every layer add (layers load
   asynchronously): parcels stay at the back; the official line sits
   above them; adopted stretches above the line; the gap above the
   stretches; boundary ticks and chapter ends uppermost. */
function layerById(id) {
  for (var i = 0; i < LAYERS.length; i++) {
    if (LAYERS[i].id === id) return LAYERS[i];
  }
  return null;
}

/* (The pre-Nov 11 syncBoundaries() mirror — segment ends slaved
   to the Adopted sections toggle — is gone. The ends have their
   own "Adoption segment ends" checkbox now; their initial state
   is derived once from the sections state in the panel builder /
   applyHash, and nothing re-syncs them after load.) */
/* A GeoJSON group add fires "layeradd" once PER FEATURE — 5,902
   times for the roads layer — so re-asserting draw order on every
   event was O(features x reorder) DOM churn on every toggle, the
   main cause of slow layer switches. Coalesce: a burst of events
   schedules ONE re-assertion on the next animation frame. */
var drawOrderQueued = false;
function assertDrawOrder() {
  if (drawOrderQueued) return;
  drawOrderQueued = true;
  requestAnimationFrame(function () {
    drawOrderQueued = false;
    /* Stacking, back → front (§2.12): Nov 24, 2026 (Paul):
       "reroute-arrowhead" sits FIRST — the lowest layer, just
       above the background maps; it was covering clickable
       layers above it. Then the reservation polygon (the largest
       context fill, under everything else, parcels included),
       then parcels, access
       context, roads, the official trail line, the ADOPTED
       SECTIONS on top of the trail line (Paul, Nov 10, 2026 —
       the amber highlight must read as lying over the green),
       the gap, boundary ticks and chapter ends, mile markers
       with the ticks, then Places, trail alerts and asset pins
       uppermost. Nov 13, 2026: "trail-minnesota" sits directly
       under "trail" (the chapter line owns the corridor);
       "alerts-mn-lines" sits directly over it (reroutes read as
       alternate routes). Nov 16, 2026: "loops" sits directly over
       the adopted sections, so a loop reads whole where it shares
       NCT tread; "atv", "ohm", "snow", "sht", "brt", "driftless",
       "near-brt-sht" and "bwca-portages" sit between the sheet
       outlines and the Minnesota line, under the NCT tread.
       "parcels-ownership" (Dec 25, 2026, the single statewide
       parcel layer) sits in the land-ownership fills, directly
       before "gov-owned"; "roadwalk" sits directly over "trail" (the
       on-road highlight over the tread); "trail-stn" sits directly
       after "trail" (Nov 19, 2026: the Star of the North chapter
       line, drawn like the chapter line over the state line);
       "campsites-arrowhead",
       "campsites-stn" and "dnr-campgrounds", "nbi-bridges",
       "roadwalk-speeds" and
       "roadwalk-crashes" sit with the
       markers uppermost, after "chapterplaces", before "assets" —
       "shoulder-points" rides with them, and "shoulder-segments"
       rides with the lines directly after "roadwalk". The
       35 DNR GeoPDF sheets (Nov 16, 2026) sit directly after
       "nctasheets" and before "atv", with the NCTA sheets. The
       six Forest Service MVUM panels sit directly after the
       DNR sheets, before "atv". The four Tamarac land-status
       sheets sit directly after the Forest Service panels,
       before "atv". "whiteearth" sits with "leechlake" at the
       back, the two reservation fills under everything. The
       three Nov 13
       land layers
       (foresthealth, invasives, chippewa-plan) sit with the
       other "The land" fills, after easements, before access. */
    ["reroute-arrowhead", "leechlake", "whiteearth", "parcels-ownership", "gov-owned", "logfim",
     "logpast", "logplanned", "logjanuary", "easements", "wetlands-nwi", "foresthealth",
     "invasives", "chippewa-plan", "fireincidents", "access",
     "roads", "nctasheets",
     "dnr-waboose", "dnr-burntside-bear-island", "dnr-grand-portage-sf",
     "dnr-remer", "dnr-white-earth", "dnr-itasca-summer",
     "dnr-maplewood-summer", "dnr-maplewood-winter",
     "dnr-david-dill-taconite", "dnr-lake-vermilion-soudan",
     "dnr-finland-sf", "dnr-pat-bayle-sf", "dnr-bowstring-battleground-welsh-lake", "dnr-paul-bunyan-gulch-lake", "dnr-tettegouche", "dnr-split-rock-summer", "dnr-split-rock-winter", "dnr-judge-c-r-magney", "dnr-temperance-river", "dnr-cascade-river", "dnr-george-crosby-manitou", "dnr-gooseberry-falls-summer", "dnr-gooseberry-falls-winter", "dnr-jay-cooke-summer", "dnr-jay-cooke-winter", "dnr-paul-bunyan-north-heartland", "dnr-munger-alex-laveau", "dnr-central-lakes", "dnr-taconite", "dnr-gitchi-gami", "dnr-gitchi-gami-schroeder-lutsen", "dnr-cj-ramstad-duluth-britton-pit", "dnr-cj-ramstad-britton-pit-finland", "dnr-cj-ramstad-finland-sawbill", "dnr-cj-ramstad-sawbill-grand-marais",
     "fs-chippewa-south-front", "fs-chippewa-south-back",
     "fs-ely", "fs-virginia",
     "fs-upper-trail", "fs-grand-marais",
     "fws-tamarac-index", "fws-tamarac-1of3",
     "fws-tamarac-2of3", "fws-tamarac-3of3",
     "atv", "ohm", "snow", "sht", "brt", "driftless",
     "near-brt-sht", "bwca-portages",
     "trail-minnesota", "trail", "trail-stn", "roadwalk", "shoulder-segments", "alerts-mn-lines",
     "stretches", "loops", "alltrails", "gaps",
     "boundaries", "termini", "milemarkers", "chainage", "contours",
     "places",
     "alerts", "chapterplaces", "campsites-arrowhead", "campsites-stn",
     "dnr-campgrounds", "nbi-bridges",
     "roadwalk-speeds", "roadwalk-crashes", "shoulder-points", "assets",
     "firehotspots-viirs", "firehotspots-modis"].forEach(function (id) {
      var d = layerById(id);
      if (!d || !d.layer || !map.hasLayer(d.layer)) return;
      if (d.layer.bringToFront) { d.layer.bringToFront(); return; }
      if (d.layer.eachLayer) {
        d.layer.eachLayer(function (l) {
          if (l.bringToFront) l.bringToFront();
        });
      }
    });
    /* The selection highlight rides above everything else. */
    if (selectionHalo && map.hasLayer(selectionHalo)) {
      selectionHalo.eachLayer(function (l) {
        if (l.bringToFront) l.bringToFront();
      });
    }
    /* Canvas and SVG share the overlay pane as sibling elements;
       keep the SVG element (the point layers) painted above the
       shared canvas regardless of which renderer initialized
       first. */
    var pane = map.getPane("overlayPane");
    var svg = pane && pane.querySelector("svg");
    if (svg && pane.lastChild !== svg) pane.appendChild(svg);
  });
}
map.on("layeradd", assertDrawOrder);

/* ------------------------------------------------------------ legend
   Generated from the same style constants the layers draw with —
   the v3 legend was hand-copied strings and silently drifted (it
   advertised a deleted layer and the old invisible roads grey).
   The same rows feed the corner card and the print-only legend. */

function legendHtml() {
  var rows = [];
  function add(swatch, text) {
    rows.push("<div class='row'>" + swatch + "<span>" + text + "</span></div>");
  }
  function line(color, dashed, bold) {
    return "<span class='swatch" + (dashed ? " dashed" : "") +
      "' style='border-top-color:" + color +
      (bold ? ";border-top-width:5px" : "") + "'></span>";
  }
  function bar(color, wide) {
    return "<span class='swatch bar" + (wide ? " wide" : "") +
      "' style='background:" + color + "'></span>";
  }
  function pin(color) {
    return "<span class='swatch pin' style='background:" +
      color + "'></span>";
  }
  add("", "<strong>NCTA Trail</strong>");
  add(line(CHAPTER_COLORS.ITM), "Itasca Moraine Chapter — off-road");
  add(line(CHAPTER_COLORS.ITM, true), "Itasca Moraine Chapter — on-road");
  add(line(CHAPTER_COLORS.LLC), "Laurentian Lakes Chapter — off-road");
  add(line(CHAPTER_COLORS.LLC, true), "Laurentian Lakes Chapter — on-road");
  add("", "<strong>Chapter sections</strong>");
  add(line(STRETCH_STYLE.color), "Adopted section");
  add(line(GAP_CORE_STYLE.color, true), "Adoption gap");
  add(line("#0f766e"), "Chapter loop — Waboose Lake / Lake Erin / Nelson Lake");
  add(bar(COLORS.tick),
    "Section boundary — bar across the line (Adoption segment ends)");
  add(bar(CHAPTER_COLORS.ITM, true),
    "Chapter boundary — longer bar across the line (Itasca Moraine terminus)");
  /* The Access points rows are gone with their layer (v3); the
     crossings live in Find now. */
  add("", "<strong>Mileage</strong>");
  add(pin(COLORS.tick),
    "Mile marker — whole mile (NCTA)");
  add("<span class='swatch num'>187</span>",
    "NCTA mile number");
  add("<span class='swatch num'>30</span>",
    "— miles from the west end (chapter chainage)");
  /* Non-road access + Roads legend entries removed Nov 13,
     2026 with the layers (Paul: they duplicate the basemaps'
     own roads). Restore alongside the defs' `enabled: false`
     lines if the layers come back:
       add("", "<strong>Non-road access</strong>");
       Object.keys(ACCESS_STYLES).forEach(...)
       add("", "<strong>Roads</strong>");
       ["A", "B", "C", "F"].forEach(...) */
  add("", "<strong id='legend-ownership'>Parcels — ownership (statewide)</strong>");
  Object.keys(OWNERSHIP_STYLES).forEach(function(k){
    add("<span class='swatch fill' style='background:"+OWNERSHIP_STYLES[k][0]+";border:2px dashed "+OWNERSHIP_STYLES[k][1]+"'></span>", OWNERSHIP_LABELS[k]);
  });
  add("", "Fill = ownership class. Dashed heavy outline = trail crosses parcel, agreement unknown; plain fill = adjoining ring, or Arrowhead reroute polygon. Owner name/address published (Nov 10 ruling); residual Unknown unsurveyed/no record.");
  add("", "<strong>Government-owned lands</strong>");
  add("<span class='swatch fill' style='background:#1d4ed8'></span>",
    "Federal — National Forest / National Wildlife Refuge / other");
  add("<span class='swatch fill' style='background:#15803d'></span>",
    "State — State Forest / State Park / Recreation Area / Wayside / other");
  add("<span class='swatch fill' style='background:#a16207'></span>",
    "Land trust — School Trust land (DNR Lands and Minerals)");
  add("<span class='swatch fill' style='background:#78716c'></span>",
    "County — county fee / tax-forfeit (dashed outline = tax-forfeit)");
  add("<span class='swatch fill' style='background:#be185d'></span>",
    "Tribal — reservation land");
  add("", "Private land — see Parcels (click a parcel for the owner)");
  add("", "<strong>NISAR radar</strong>");
  add("<span class='swatch fill' style='background:#4ade80'></span>",
    "NISAR GCOV RGB — radar imagery along the trail corridor (Nov 22–27, 2026)");
  add(pin(COLORS.assetPin), "Asset pin (photo inventory)");
  /* Timber sales (Paul, Nov 16, 2026 — past / future only;
     recolored Dec 14, 2026 — more red over the base maps):
     one red family for every seller; bright red is examined
     for future sale, deeper red is identified for sale
     (29 upcoming sales, Dec 14, 2026), darkest solid red is
     inside the Arrowhead reroute corridor, a dashed faint red
     outline is past. The seller is named in each popup's
     first line, not by color. */
  add("", "<strong>Timber sales</strong>");
  add("<span class='swatch fill' style='background:" +
    "rgba(220,38,38,0.65);border:1px solid #450a0a'></span>",
    "Solid red fill = to be auctioned (identified upcoming sale; " +
    "darkest red = January 2027 legal unit crosses the trail)");
  add("<span class='swatch fill' style='background:" +
    "rgba(245,158,11,0.60);border:1px solid #92400e'></span>",
    "Amber fill = assessed for future sale — watch list, not yet a sale");
  add("<span class='swatch fill' style='background:transparent;" +
    "border:2px solid #111827'></span>",
    "Black edge = inside the Arrowhead reroute corridor");
  add("<span class='swatch fill' style='background:" +
    "rgba(107,114,128,0.15);border:1px dashed #374151'></span>",
    "Dashed gray outline = already auctioned (past/sold)");
  add("", "<strong>Trail alerts</strong>");
  add("<span class='swatch alert'></span>",
    "Trail alert — closure, storm damage, reroute (NCTA)");
  add("", "<strong>Camping</strong>");
  add("<span class='swatch chapterdisc'>C</span>",
    "Camping — the chapter's own campsite record (C camping, " +
    "W water, P parking, S shelter)");
  add("<span class='swatch chapterdisc closed'>C</span>",
    "Chapter place — CLOSED");
  /* Shoulder widths (Paul, Nov 20, 2026 — click-through fix #5):
     the Legend had no entry for the shoulder colours. Colours
     come from shoulderClassInfo, the same table the layers draw
     with, so the legend can never drift from the map. The dots
     use the same colours as the stretches. */
  add("", "<strong>Road walk — shoulder widths</strong>");
  ["below", "marginal", "meets", "grass", "unmeasurable", "curbed"].forEach(function (c) {
    add(line(shoulderClassInfo(c)[1], false, true),
      shoulderClassInfo(c)[0]);
  });
  add(line(shoulderClassInfo("no-frame")[1], false, true),
    "No frame captured / skipped — no dot");
  add("", "<strong>Other trails</strong>");
  add("", "<strong>Partner Trails</strong>");
  add(line("#b91c1c", false, true),
    "Border Route Trail (USFS — shares tread with the NCT)");
  add(line("#2563eb", false, true),
    "Superior Hiking Trail (DNR, state-park portions)");
  add(line("#15803d", false, true),
    "Driftless Hiking Trail (OpenStreetMap — built pieces " +
    "only, not the full planned trail)");
  add(line("#762a83"), "ATV trail (DNR, statewide)");
  add(line("#c51b8a"), "Dirt bike trail (DNR, statewide)");
  add(line("#67a9cf"), "Snowmobile trail (DNR, statewide)");
  add(line("#d97706"), "Trail near the Border Route & SHT (USFS)");
  add(line("#a8a29e", true), "BWCAW portage / connector (USFS)");
  add("", "<strong>Minnesota DNR maps</strong>");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Waboose (Paul Bunyan &amp; Badoura)");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Burntside &amp; Bear Island");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Grand Portage State Forest");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Remer");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — White Earth");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Itasca Summer");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Maplewood Summer");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Maplewood Winter");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — David Dill–Taconite");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Lake Vermilion–Soudan");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Finland State Forest");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Pat Bayle State Forest");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Bowstring–Battleground–Welsh Lake");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Paul Bunyan–Gulch Lake Campground");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Tettegouche");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Split Rock Summer");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Split Rock Winter");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Judge C.R. Magney");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Temperance River");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Cascade River");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — George Crosby Manitou");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Gooseberry Falls Summer");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Gooseberry Falls Winter");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Jay Cooke Summer");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Jay Cooke Winter");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Paul Bunyan North–Heartland");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Munger–Alex Laveau");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Central Lakes");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Taconite");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Gitchi-Gami");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — Gitchi-Gami–Schroeder to Lutsen");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — C.J. Ramstad–Duluth to Britton Pit");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — C.J. Ramstad–Britton Pit to Finland SF");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — C.J. Ramstad–Finland SF to Sawbill Tr");
  add("<span class='swatch fill' style='background:#dbeafe;border:1px solid #1d4ed8'></span>",
    "DNR map sheet — C.J. Ramstad–Sawbill Tr to Grand Marais");
  add("", "<strong>The land</strong>");
  add("", "<strong>Tree height</strong> — six flat 5 m bands " +
    "(overlay, over any background)");
  add("<span class='swatch fill' style='background:#482475'></span>",
    "0–5 m — ground, clearings, low brush");
  add("<span class='swatch fill' style='background:#355f8d'></span>",
    "5–10 m — young trees");
  add("<span class='swatch fill' style='background:#21918c'></span>",
    "10–15 m — mid canopy");
  add("<span class='swatch fill' style='background:#44bf70'></span>",
    "15–20 m — mature canopy");
  add("<span class='swatch fill' style='background:#bddf26'></span>",
    "20–25 m — tall canopy");
  add("<span class='swatch fill' style='background:#fde725'></span>",
    "25+ m — emergent / tallest");
  /* Height lines legend entry removed Nov 13, 2026 with the
     layer (Paul: the contours were "absolutely useless").
     Restore alongside the def's `enabled: false` line if the
     layer comes back:
       add(line("#8a6d1a"), "Height lines — every 5 m"); */
  /* Per-county timber-sale legend entries removed Nov 16, 2026
     with their panel layers (add18f0): the statewide timber
     layer replaced them. The Cass forest-stand entry stays —
     logfim is still wired, as inventory, not a sale.
       add("<span class='swatch fill' style='background:#d97706'></span>",
         "Cass timber sale — year is the sale year (no expiry in the source)");
       add("<span class='swatch fill' style='background:#64748b'></span>",
         "Chippewa NF timber sale — project area"); */
  add("<span class='swatch fill' style='background:#6b8e23'></span>",
    "Cass forest stand — inventory, not a sale");
  /* Wetlands (NWI), classified for trail routing (Paul, Nov 18,
     2026 — GO): MAYBE is a dashed amber fill, NO-GO a solid red
     fill — the same fills the layer draws with (wetlandStyle).
     Screening only: NWI is not a delineation. */
  add("", "<strong>Wetlands (NWI) — trail routing</strong>");
  add("<span class='swatch fill' style='background:" +
    "rgba(245,158,11,0.35);border:1px dashed #92400e'></span>",
    "Dashed amber fill = MAYBE — short crossing only");
  add("<span class='swatch fill' style='background:#dc2626'></span>",
    "Solid red fill = NO-GO — avoid");
  return rows.join("");
}

(function buildLegend() {
  var html = legendHtml();
  var el = document.getElementById("legend");
  if (el) el.innerHTML = html;
  var printEl = document.getElementById("legend-print-body");
  if (printEl) printEl.innerHTML = html;
})();

/* Print header date stamp (DESIGN §6). */
(function printDate() {
  var el = document.getElementById("print-date");
  if (el) {
    el.textContent = " · " + new Date().toLocaleDateString("en-US", {
      year: "numeric", month: "long", day: "numeric",
    });
  }
})();

/* ---------------------------------------------------------- corner UI
   The panel's reference material (data sources + legend) lives
   behind two buttons fixed over the map's bottom-left corner, above
   the scale control; the Leaflet attribution (bottom-right) is
   separate and stays visible. Cards start closed; opening one
   closes the other (UX P2 — they used to stack two 55 vh cards
   over the map's southwest corner). */
(function cornerUi() {
  var ui = document.getElementById("corner-ui");
  if (!ui) return;
  L.DomEvent.disableClickPropagation(ui);
  L.DomEvent.disableScrollPropagation(ui);
  var pairs = [];
  function wire(btnId, cardId) {
    var btn = document.getElementById(btnId);
    var card = document.getElementById(cardId);
    if (!btn || !card) return;
    var pair = { btn: btn, card: card };
    pairs.push(pair);
    btn.addEventListener("click", function () {
      var open = card.hidden;
      pairs.forEach(function (p) {
        var on = p === pair ? open : false;
        p.card.hidden = !on;
        p.btn.setAttribute("aria-pressed", on ? "true" : "false");
        p.btn.classList.toggle("active", on);
      });
    });
  }
  wire("btn-legend", "legend-card");
  /* Visible close on the card itself (Paul, Dec 15, 2026), plus
     Escape. Both route through the same state as the toggle. */
  function closeLegend() {
    var card = document.getElementById("legend-card");
    var btn = document.getElementById("btn-legend");
    if (card) card.hidden = true;
    if (btn) {
      btn.setAttribute("aria-pressed", "false");
      btn.classList.remove("active");
    }
  }
  var closeBtn = document.getElementById("legend-close");
  if (closeBtn) closeBtn.addEventListener("click", closeLegend);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeLegend();
  });
})();

/* ---------------------------------------------------------- gazetteer
   The Find box searches site/data/gazetteer.geojson (built by
   scripts/build_gazetteer.py): sections, boundaries, chapter ends,
   crossings, and the NCTA waypoints. The index is fetched lazily
   on first focus — never at page load — and cached, like every
   layer here. v4: SECTION results feed the selection model (the
   inspector + a fitBounds, no point-zoom popup); other results
   keep the highlight marker + popup. Results are a real combobox:
   arrow keys move an active row, Enter selects through the same
   path as a click. */
var gazFeatures = null;
var gazLoading = false;
var gazCallbacks = [];
var gazMarker = null;

function gazLoad(done) {
  if (gazFeatures) { if (done) done(); return; }
  if (done) gazCallbacks.push(done);
  if (gazLoading) return;
  gazLoading = true;
  fetch("data/gazetteer.geojson")
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(function (gj) {
      gazFeatures = gj.features || [];
      gazLoading = false;
      var cbs = gazCallbacks;
      gazCallbacks = [];
      cbs.forEach(function (cb) { cb(); });
      var hint = document.getElementById("gaz-hint");
      if (hint) {
        hint.textContent = gazFeatures.length +
          " places: sections, crossings, parking, camping, water. " +
          "Type a place, section, or crossing.";
      }
    })
    .catch(function () {
      gazLoading = false;
      gazCallbacks = [];
      setStatus("Could not load the Find index.");
    });
}

function gazSearch(q) {
  var tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length || !gazFeatures) return [];
  return gazFeatures.filter(function (f) {
    var hay = (f.properties.search_text || "").toLowerCase();
    return tokens.every(function (t) { return hay.indexOf(t) >= 0; });
  });
}

function gazContents(sectionName) {
  var byKind = {};
  if (!gazFeatures) return byKind;
  gazFeatures.forEach(function (f) {
    var p = f.properties;
    if (p.kind === "Section") return;
    var inside = p.section === sectionName ||
      (p.sections && p.sections.indexOf(sectionName) >= 0);
    if (!inside) return;
    (byKind[p.kind] = byKind[p.kind] || []).push(f);
  });
  return byKind;
}

/* Gazetteer provenance (Paul, Nov 12, 2026): every point names
   where it came from, so a reader who wants to edit a campsite
   knows whether it is the chapter's record or someone else's
   (NCTA, or the chapter's own crossings / boundary / tracker).
   The chapter-source points route to the chapter card instead. */
var GAZ_SOURCE_LABELS = {
  "ncta-points": "North Country Trail Association",
  "access-points": "Itasca Moraine Chapter — trail crossings",
  "boundaries": "Itasca Moraine Chapter — boundary",
  "tracker": "Itasca Moraine Chapter — tracker",
};
function gazPopupHtml(f) {
  var p = f.properties;
  /* A chapter place selected through Find or What's here gets
     its chapter card, not the NCTA waypoint card. */
  if (p.source === "chapter") return chapterPopupHtml(f);
  var rows = [
    ["Kind", p.kind],
    ["Chapter tracker mile",
      p.nct_mile != null ? roundMi(p.nct_mile) : null],
    ["From the west end",
      p.from_west_mi != null ? roundMi(p.from_west_mi) + " mi along the trail" : null],
    ["Source", GAZ_SOURCE_LABELS[p.source] || p.source],
  ];
  if (p.off_chain) {
    rows.push(["Position", "Off the depicted chapter chain — nearest " +
      "depicted point ≈ " + (p.snap_m / 1000).toFixed(1) + " km"]);
  }
  rows.push(["Description", p.description]);
  var html = popKicker("Place") + "<h3>" + (esc(p.name) || "Place") + "</h3>" + kvTable(rows);
  /* The door (§5): the section is opened, not named in a row. A
     point on a section boundary names both — the first that
     resolves to a walk item is the door. */
  var door = null;
  if (p.section && walkByName[p.section]) door = p.section;
  else if (p.sections) {
    for (var i = 0; i < p.sections.length && !door; i++) {
      if (walkByName[p.sections[i]]) door = p.sections[i];
    }
  }
  var actions = "";
  if (door) {
    actions += "<button type='button' class='pop-door' data-section='" +
      esc(door) + "'>Open " + esc(door) + " record</button>";
  }
  actions += directionsHtml(f);
  if (actions) html += "<div class='pop-actions'>" + actions + "</div>";
  html += popDataLink("ncta-places");
  return html;
}

/* Non-section results: fly, highlight, popup (unchanged role). */
function gazSelect(f) {
  var c = f.geometry.coordinates;
  var latlng = L.latLng(c[1], c[0]);
  map.flyTo(latlng, Math.max(map.getZoom(), 14), { duration: 0.8 });
  if (gazMarker) map.removeLayer(gazMarker);
  gazMarker = L.circleMarker(latlng, {
    radius: 10, color: COLORS.gap, weight: 3,
    fillColor: "#fc8d59", fillOpacity: 0.55,
  }).addTo(map);
  bindPop(gazMarker, gazPopupHtml(f));
  window.setTimeout(function () { gazMarker.openPopup(); }, 850);
}

/* Section results: select into the inspector and fit the section's
   shape — no z14 point-zoom, no popup (UX Part 1). */
function gazSelectSection(f) {
  var name = f.properties.name;
  var item = walkByName[name];
  if (!item) { gazSelect(f); return; }
  /* Selecting a section turns its layer on if it was off — the
     record without the line makes no sense. */
  var defId = item.type === "gap" ? "gaps" : "stretches";
  var def = layerById(defId);
  if (def && def.box && !def.box.checked) {
    def.box.checked = true;
    ensureLayer(def, false);
    /* Adoption segment ends are NOT dragged along — they answer
       only to their own toggle (Nov 11, 2026). */
  }
  selectSection(item, "find");
  zoomToSelection();
}

var KIND_DOTS = {
  "Section": COLORS.adopted,
  "Section boundary": COLORS.tick,
  "Chapter end": COLORS.trailDeep,
  "Parking": "#0570b0",
  "Camping": COLORS.trail,
  "Water": "#22a7c6",
  "Shelter": "#8c510a",
  "POI": "#8856a7",
  "Road crossing": "#888888",
  "Trail crossing": "#888888",
};

function gazResultSub(p) {
  var bits = [p.kind];
  if (p.kind === "Section") {
    if (p.nct_mile_start != null && p.nct_mile_end != null) {
      bits.push("Tracker miles " + roundMi(p.nct_mile_start) + "–" +
        roundMi(p.nct_mile_end));
    } else if (p.nct_mile != null) {
      bits.push("Tracker miles " + roundMi(p.nct_mile));
    }
    if (p.length_mi != null) bits.push(roundMi(p.length_mi) + " mi");
  } else {
    if (p.nct_mile != null) bits.push("Tracker miles " + roundMi(p.nct_mile));
    else if (p.off_chain) bits.push("off-chain");
    if (p.section) bits.push("in " + p.section);
    if (p.source === "chapter") {
      bits.push("Chapter record");
      if (p.status === "closed") bits.push("CLOSED");
    }
  }
  return bits.join(" · ");
}

(function gazetteerUi() {
  var input = document.getElementById("gaz-search");
  var box = document.getElementById("gaz-results");
  if (!input || !box) return;
  var current = [];       /* features behind the visible rows */
  var activeIdx = -1;
  var debounce = null;

  function hide() {
    box.hidden = true;
    box.innerHTML = "";
    current = [];
    activeIdx = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function setActive(i) {
    activeIdx = i;
    var rows = box.querySelectorAll(".gaz-result");
    rows.forEach(function (r, j) {
      r.classList.toggle("active", j === i);
      r.setAttribute("aria-selected", j === i ? "true" : "false");
    });
    if (i >= 0 && rows[i]) {
      input.setAttribute("aria-activedescendant", rows[i].id);
      rows[i].scrollIntoView({ block: "nearest" });
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }
  function choose(f) {
    hide();
    if (f.properties.kind === "Section") gazSelectSection(f);
    else gazSelect(f);
  }
  function render() {
    var q = input.value.trim();
    if (!q) { hide(); return; }
    if (!gazFeatures) {
      box.innerHTML = "<div class='gaz-nomatch'>Loading the " +
        "index…</div>";
      box.hidden = false;
      input.setAttribute("aria-expanded", "true");
      return;
    }
    var results = gazSearch(q);
    current = results.slice(0, 8);
    activeIdx = -1;
    if (!results.length) {
      box.innerHTML = "<div class='gaz-nomatch'>No matches for " +
        "&#8220;" + (esc(q) || "") + "&#8221; — try a section " +
        "(Chip-3), a road, or a lake.</div>";
      box.hidden = false;
      input.setAttribute("aria-expanded", "true");
      return;
    }
    box.innerHTML = "";
    current.forEach(function (f, i) {
      var p = f.properties;
      var b = document.createElement("button");
      b.type = "button";
      b.className = "gaz-result";
      b.id = "gaz-opt-" + i;
      b.setAttribute("role", "option");
      b.setAttribute("aria-selected", "false");
      b.innerHTML = "<span class='gaz-name'>" +
        "<span class='gaz-dot' style='background:" +
        (KIND_DOTS[p.kind] || "#888888") + "'></span>" +
        (esc(p.name) || "Place") + "</span>" +
        "<span class='gaz-sub'>" + esc(gazResultSub(p)) + "</span>";
      b.addEventListener("mousedown", function (ev) {
        ev.preventDefault();
        choose(f);
      });
      b.addEventListener("mousemove", function () {
        if (activeIdx !== i) setActive(i);
      });
      box.appendChild(b);
    });
    if (results.length > current.length) {
      var foot = document.createElement("div");
      foot.className = "gaz-footer";
      foot.textContent = results.length +
        " matches — keep typing to narrow.";
      box.appendChild(foot);
    }
    box.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }
  input.addEventListener("focus", function () { gazLoad(render); });
  input.addEventListener("input", function () {
    if (debounce) window.clearTimeout(debounce);
    debounce = window.setTimeout(function () { gazLoad(render); }, 120);
  });
  input.addEventListener("keydown", function (ev) {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      if (box.hidden || !current.length) return;
      ev.preventDefault();
      var d = ev.key === "ArrowDown" ? 1 : -1;
      var n = activeIdx + d;
      if (n < 0) n = 0;
      if (n >= current.length) n = current.length - 1;
      setActive(n);
    } else if (ev.key === "Enter") {
      if (!current.length) return;
      ev.preventDefault();
      choose(current[activeIdx >= 0 ? activeIdx : 0]);
    } else if (ev.key === "Escape") {
      hide();
    }
  });
  input.addEventListener("blur", function () {
    window.setTimeout(hide, 150);
  });
  /* "/" focuses Find from anywhere (UX P3). */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "/") return;
    var t = document.activeElement;
    if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
    e.preventDefault();
    input.focus();
  });
})();

/* Inspector starts in its empty state (prompt + gap callout). */
renderInspector();
