// The hero's 3D map (work/methane-s5p.qmd), loaded only when a reader opens it.
//
// MapLibre GL JS 6.23.0 (BSD-3-Clause) from jsDelivr, pinned. Relief from AWS Terrain Tiles
// (Terrarium PNG tiles, no key or account: SRTM and GMTED2010 courtesy of the U.S.
// Geological Survey, ETOPO1 from NOAA). The anomaly cells and the Natural Earth lines come
// from methane-data.json. No basemap tiles: the land and sea colours are drawn here.

import * as V from "../../styles/viz/jp-viz.js";

const VERSION = "6.23.0";
const ML_URL = `https://cdn.jsdelivr.net/npm/maplibre-gl@${VERSION}/dist/maplibre-gl.mjs`;
const ML_CSS = `https://cdn.jsdelivr.net/npm/maplibre-gl@${VERSION}/dist/maplibre-gl.css`;
const TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const EXAGGERATION = 2;
const ATTRIBUTION = [
  '<a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a> (Mapzen; SRTM, GMTED2010: USGS; ETOPO1: NOAA)',
  '<a href="https://www.naturalearthdata.com/">Natural Earth</a>',
  "Contains modified Copernicus Sentinel data 2023–2025",
].join(" · ");

// Camera presets. The overview looks north-east from over the Caspian, across the coastal band
// to the Great Balkhan range and the Kopet Dag.
const OVERVIEW = { wide: { center: [54.05, 38.72], zoom: 7.0, pitch: 58, bearing: 22 }, narrow: { center: [53.95, 38.95], zoom: 6.0, pitch: 50, bearing: 20 } };
// The coastal band, north to south (the strongest cell of each stretch, rounded)
const COAST = [
  [53.1, 40.0],
  [53.45, 39.72],
  [53.675, 39.475],
  [53.7, 39.1],
  [54.0, 38.75],
  [53.9, 38.3],
  [53.85, 37.75],
];

function loadCss(href) {
  if (document.querySelector(`link[data-ml-css]`)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.crossOrigin = "anonymous";
    link.dataset.mlCss = "";
    link.onload = () => resolve();
    link.onerror = () => reject(new Error("MapLibre CSS did not load"));
    document.head.append(link);
  });
}

function webgl2() {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

const bearingTo = ([x0, y0], [x1, y1]) => {
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  return (Math.atan2((x1 - x0) * k, y1 - y0) * 180) / Math.PI;
};

export async function openMap(host, D, { anomColors, cssColor, peak }) {
  if (!webgl2()) throw new Error("no WebGL 2");
  const [ml] = await Promise.all([import(ML_URL), loadCss(ML_CSS)]);
  const maplibregl = ml.Map ? ml : ml.default;
  host.hidden = false;

  // The grid as one polygon per cell, with its class on the anomaly scale (-1: masked)
  const cells = [];
  for (let k = 0; k < D.nx * D.ny; k++) {
    const x0 = D.bbox[0] + (k % D.nx) * D.step;
    const y1 = D.bbox[3] - Math.floor(k / D.nx) * D.step;
    const x1 = x0 + D.step;
    const y0 = y1 - D.step;
    const v = D.anom[k];
    cells.push({ type: "Feature", properties: { c: v === null ? -1 : V.classify(v, anomColors.breaks) }, geometry: { type: "Polygon", coordinates: [[[x0, y1], [x1, y1], [x1, y0], [x0, y0], [x0, y1]]] } });
  }
  const water = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: D.basemap.water } };
  const [w, s, e, n] = D.bbox;
  const lines = [
    ...D.basemap.coast.map((c) => ({ type: "Feature", properties: { kind: "coast" }, geometry: { type: "LineString", coordinates: c } })),
    ...D.basemap.borders.map((c) => ({ type: "Feature", properties: { kind: "border" }, geometry: { type: "LineString", coordinates: c } })),
    { type: "Feature", properties: { kind: "box" }, geometry: { type: "LineString", coordinates: [[w, n], [e, n], [e, s], [w, s], [w, n]] } },
  ];

  const colours = () => {
    const dark = V.isDark();
    return {
      land: cssColor(V.nodata),
      water: cssColor(V.v("water-1")),
      ink: cssColor(V.ink),
      ink2: cssColor(V.ink2),
      surface: cssColor(V.surface),
      cells: anomColors.colors.map(cssColor),
      shadow: dark ? "rgba(0,0,0,0.62)" : "rgba(22,37,43,0.5)",
      highlight: dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.3)",
      accent: dark ? "rgba(0,0,0,0.25)" : "rgba(22,37,43,0.18)",
    };
  };
  const cellColour = (c) => ["match", ["get", "c"], ...c.cells.flatMap((col, i) => [i, col]), "rgba(0,0,0,0)"];
  const sky = (c) => ({ "sky-color": c.surface, "horizon-color": c.surface, "fog-color": c.surface, "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75, "atmosphere-blend": 0 });
  const hatchImage = (c) => {
    const size = 8;
    const cv = document.createElement("canvas");
    cv.width = cv.height = size;
    const ctx = cv.getContext("2d");
    ctx.strokeStyle = c.ink2;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const d of [0, size]) {
      ctx.moveTo(d + 0.5, -0.5);
      ctx.lineTo(d - size - 0.5, size + 0.5);
    }
    ctx.stroke();
    return ctx.getImageData(0, 0, size, size);
  };

  const C = colours();
  const narrow = host.clientWidth < 700;
  const map = new maplibregl.Map({
    container: host,
    style: {
      version: 8,
      sources: {
        terrain: { type: "raster-dem", tiles: [TILES], encoding: "terrarium", tileSize: 256, maxzoom: 10 },
        shade: { type: "raster-dem", tiles: [TILES], encoding: "terrarium", tileSize: 256, maxzoom: 10 },
        cells: { type: "geojson", data: { type: "FeatureCollection", features: cells }, tolerance: 0 },
        water: { type: "geojson", data: water },
        lines: { type: "geojson", data: { type: "FeatureCollection", features: lines } },
      },
      layers: [
        { id: "land", type: "background", paint: { "background-color": C.land } },
        { id: "water", type: "fill", source: "water", paint: { "fill-color": C.water } },
        { id: "cells", type: "fill", source: "cells", filter: [">=", ["get", "c"], 0], paint: { "fill-color": cellColour(C), "fill-antialias": false } },
        { id: "shade", type: "hillshade", source: "shade", paint: { "hillshade-shadow-color": C.shadow, "hillshade-highlight-color": C.highlight, "hillshade-accent-color": C.accent, "hillshade-exaggeration": 0.6 } },
        { id: "coast", type: "line", source: "lines", filter: ["==", ["get", "kind"], "coast"], paint: { "line-color": C.ink2, "line-width": 1.1 } },
        { id: "borders", type: "line", source: "lines", filter: ["==", ["get", "kind"], "border"], paint: { "line-color": C.ink2, "line-width": 1, "line-opacity": 0.7 } },
        { id: "box", type: "line", source: "lines", filter: ["==", ["get", "kind"], "box"], paint: { "line-color": C.ink2, "line-width": 1, "line-opacity": 0.6 } },
      ],
      terrain: { source: "terrain", exaggeration: EXAGGERATION },
      sky: sky(C),
    },
    ...(narrow ? OVERVIEW.narrow : OVERVIEW.wide),
    minZoom: 5.5,
    maxZoom: 10.5,
    maxPitch: 75,
    maxBounds: [
      [49.8, 35.6],
      [58.2, 42.4],
    ],
    attributionControl: { compact: true, customAttribution: ATTRIBUTION },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

  const canvas = map.getCanvas();
  canvas.setAttribute("aria-label", "3D map of the methane anomaly over western Turkmenistan. Arrow keys move the map, Shift with arrow keys tilts and turns it, plus and minus zoom.");
  canvas.setAttribute("aria-roledescription", "3D map");

  // Place names as plain HTML markers (no glyph server needed)
  const label = (text, lngLat, cls, anchor = "left") => {
    const el = V.el("div", { class: `hero-label ${cls}`, "aria-hidden": "true", text });
    new maplibregl.Marker({ element: el, anchor, offset: anchor === "left" ? [6, 0] : [0, 0] }).setLngLat(lngLat).addTo(map);
  };
  for (const p of D.basemap.places) label(`• ${p.name}`, [p.lon, p.lat], "place");
  label("Caspian Sea", [52.6, 38.9], "sea", "center");
  const peakLngLat = [D.bbox[0] + ((peak % D.nx) + 0.5) * D.step, D.bbox[3] - (Math.floor(peak / D.nx) + 0.5) * D.step];
  label(`Peak ${V.fmt.signed(D.anom[peak])} ppb`, peakLngLat, "peak");

  await new Promise((resolve, reject) => {
    map.once("load", resolve);
    map.once("error", (ev) => reject(ev.error || new Error("map error")));
  });
  map.addImage("hatch", hatchImage(C));
  map.addLayer({ id: "masked", type: "fill", source: "cells", filter: ["<", ["get", "c"], 0], paint: { "fill-pattern": "hatch" } }, "shade");
  await new Promise((resolve) => map.once("idle", resolve));
  // On a phone, the credits start folded behind the (i) button; they are also in the page's notes.
  if (host.clientWidth < 640) host.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
  host.dataset.state = "ready";

  V.onThemeChange(() => {
    const c = colours();
    map.setPaintProperty("land", "background-color", c.land);
    map.setPaintProperty("water", "fill-color", c.water);
    map.setPaintProperty("cells", "fill-color", cellColour(c));
    map.setPaintProperty("shade", "hillshade-shadow-color", c.shadow);
    map.setPaintProperty("shade", "hillshade-highlight-color", c.highlight);
    map.setPaintProperty("shade", "hillshade-accent-color", c.accent);
    for (const id of ["coast", "borders", "box"]) map.setPaintProperty(id, "line-color", c.ink2);
    map.updateImage("hatch", hatchImage(c));
    map.setSky(sky(c));
    // With 3D terrain, MapLibre keeps each tile's drawn layers as a texture, so tiles drawn
    // before the switch would keep the old colours. Resetting the terrain redraws every tile.
    map.setTerrain(null);
    map.setTerrain({ source: "terrain", exaggeration: EXAGGERATION });
  });

  // Fly along the coast; any reader input stops it. With reduced motion, jump to the peak.
  let flight = 0;
  const stop = () => {
    flight++;
    map.stop();
  };
  for (const ev of ["mousedown", "touchstart", "wheel", "keydown"]) host.addEventListener(ev, () => flight++, { passive: true });
  const leg = (opts) => new Promise((resolve) => {
    map.once("moveend", resolve);
    map.easeTo(opts);
  });
  const fly = async () => {
    const id = ++flight;
    const zoom = host.clientWidth < 700 ? 8.0 : 8.5;
    if (V.reducedMotion()) {
      map.jumpTo({ center: peakLngLat, zoom, pitch: 60, bearing: 165 });
      return;
    }
    await new Promise((resolve) => {
      map.once("moveend", resolve);
      map.flyTo({ center: COAST[0], zoom, pitch: 62, bearing: bearingTo(COAST[0], COAST[1]), duration: 2500 });
    });
    for (let i = 1; i < COAST.length && id === flight; i++) {
      const next = COAST[i + 1] || COAST[i];
      await leg({ center: COAST[i], zoom, pitch: 62, bearing: i + 1 < COAST.length ? bearingTo(COAST[i], next) : 175, duration: 2600, easing: (t) => t });
    }
    if (id === flight) await leg({ ...(host.clientWidth < 700 ? OVERVIEW.narrow : OVERVIEW.wide), duration: 2500 });
  };

  return {
    map,
    fly,
    stop,
    reset() {
      stop();
      map.easeTo({ ...(host.clientWidth < 700 ? OVERVIEW.narrow : OVERVIEW.wide), duration: 1200 });
    },
    focus() {
      canvas.focus({ preventScroll: true });
    },
  };
}
