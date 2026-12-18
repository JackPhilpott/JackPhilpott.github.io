// "Did it work?" (work/south-sudan-monitoring-review.qmd): hero map, scroll story,
// report card, theory-of-change markers and the chart. Loaded by an OJS cell, which
// passes closeread's crTriggerIndex to setStep().
//
// Data: ssd-review-data.json, built by _scripts/build_ssd_review_data.py from the open
// rebuild (south-sudan-flood-drought-monitor v1.0; tables ODbL 1.0, boundaries OCHA
// COD-AB CC BY-IGO). Libraries from jsDelivr, pinned: d3-geo 3.1.2, topojson-client
// 3.1.0 (both ISC); Observable Plot 0.6.19 (ISC) loads only when the chart comes near.

import { geoAzimuthalEqualArea, geoPath } from "https://cdn.jsdelivr.net/npm/d3-geo@3.1.2/+esm";
import { feature, mesh, merge } from "https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/+esm";
import * as V from "../../styles/viz/jp-viz.js";

const PLOT_URL = "https://cdn.jsdelivr.net/npm/@observablehq/plot@0.6.19/+esm";
const DATA_URL = new URL("ssd-review-data.json", import.meta.url);
const ROTATE = [-30.05, -7.86]; // centre of South Sudan, for an equal-area projection

const BINS = {
  newPct: { breaks: [0.1, 0.25, 0.5, 1, 2, 5], colors: V.ramps.water, ticks: ["0.1", "0.25", "0.5", "1", "2", "5"] },
  persist: { breaks: [0.05, 0.1, 0.3, 1], colors: V.steps(V.ramps.water, 5), ticks: ["0.05", "0.1", "0.3", "1"] },
  rain: { breaks: [50, 75, 90, 110, 125, 150], colors: V.ramps.rain, ticks: ["50", "75", "90", "110", "125", "150"] },
  ndvi: { breaks: [-2, -1, -0.5, 0.5, 1, 2], colors: V.ramps.veg, ticks: ["−2", "−1", "−0.5", "0.5", "1", "2"] },
};
const colorFor = (bins, value) => {
  const c = V.classify(value, bins.breaks);
  return c < 0 ? V.nodata : bins.colors[c];
};

// ---------------------------------------------------------------- data
const ready = (async () => {
  const data = await (await fetch(DATA_URL)).json();
  const topo = data.topology;
  const obj = topo.objects.counties;
  const fc = feature(topo, obj);
  const geo = {
    fc,
    land: merge(topo, obj.geometries),
    states: mesh(topo, obj, (a, b) => a !== b && a.properties.state !== b.properties.state),
    outline: mesh(topo, obj, (a, b) => a === b),
    byName: Object.fromEntries(fc.features.map((f, i) => [f.properties.name, i])),
    merged: (names) => merge(topo, names.map((n) => obj.geometries[geo.byName[n]])),
  };
  const area = fc.features.map((f) => f.properties.area);
  const mi = (ym) => data.months.indexOf(ym);
  const newPct = (i, m) => (data.newKm2[i][m] === null ? null : (data.newKm2[i][m] / area[i]) * 100);
  return { data, geo, area, mi, newPct, n: fc.features.length };
})();

// ---------------------------------------------------------------- county map
class CountyMap {
  constructor(host, geo, { pad = 8, label = "", tipFor = null } = {}) {
    this.host = host;
    this.geo = geo;
    this.pad = pad;
    this.tipFor = tipFor;
    this.svg = V.el("svg", { class: "cmap-svg", role: "img", "aria-label": label });
    this.g = V.el("g", { class: "cmap-geo" });
    this.paths = geo.fc.features.map((f, i) => V.el("path", { class: "cmap-county", "data-i": i }));
    this.gc = V.el("g", { class: "cmap-counties" }, this.paths);
    this.states = V.el("path", { class: "cmap-states" });
    this.marks = V.el("path", { class: "cmap-marks" });
    this.hoverPath = V.el("path", { class: "cmap-hover" });
    this.outline = V.el("path", { class: "cmap-outline" });
    this.g.append(this.gc, this.states, this.outline, this.marks, this.hoverPath);
    this.over = V.el("g", { class: "cmap-over" });
    this.svg.append(this.g, this.over);
    host.prepend(this.svg);
    this.markIdx = [];
    this.items = [];
    this.zoomIndex = null;
    this.k = 1;
    this.tx = 0;
    this.ty = 0;
    if (tipFor) this.hookTooltip();
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  resize() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h || (w === this.w && h === this.h)) return;
    this.w = w;
    this.h = h;
    this.proj = geoAzimuthalEqualArea().rotate(ROTATE).fitExtent([[this.pad, this.pad], [w - this.pad, h - this.pad]], this.geo.land);
    this.path = geoPath(this.proj);
    this.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    this.paths.forEach((p, i) => p.setAttribute("d", this.path(this.geo.fc.features[i])));
    this.states.setAttribute("d", this.path(this.geo.states));
    this.outline.setAttribute("d", this.path(this.geo.outline));
    this.setMarks(this.markIdx);
    this.zoom(this.zoomIndex, false);
  }

  fill(fn) {
    this.paths.forEach((p, i) => (p.style.fill = fn(i)));
  }

  setMarks(list) {
    this.markIdx = list;
    if (!this.path) return;
    const fs = list.map((i) => this.geo.fc.features[i]);
    this.marks.setAttribute("d", fs.length ? this.path({ type: "FeatureCollection", features: fs }) : "");
  }

  zoom(i, animate = true) {
    this.zoomIndex = i;
    if (!this.path) return;
    let k = 1;
    let tx = 0;
    let ty = 0;
    if (i !== null && i !== undefined) {
      const [[x0, y0], [x1, y1]] = this.path.bounds(this.geo.fc.features[i]);
      k = Math.min(5, 0.3 * Math.min(this.w / (x1 - x0), this.h / (y1 - y0)));
      tx = this.w / 2 - (k * (x0 + x1)) / 2;
      ty = this.h / 2 - (k * (y0 + y1)) / 2;
    }
    Object.assign(this, { k, tx, ty });
    this.svg.classList.toggle("no-anim", !animate);
    this.g.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`;
    this.placeItems();
  }

  // Overlay items: {at: [lon, lat] | county name | [names], text, sub, dx, dy, anchor, pin}
  setItems(items) {
    this.items = items;
    this.over.replaceChildren(
      ...items.map((it) => {
        const g = V.el("g", { class: `cmap-item${it.pin ? " pin" : ""}${it.cls ? " " + it.cls : ""}` });
        const dx = it.dx ?? 0;
        const dy = it.dy ?? 0;
        if (it.pin) {
          if (dx || dy) g.append(V.el("line", { x1: 0, y1: 0, x2: dx * 0.8, y2: dy * 0.8 }));
          g.append(V.el("circle", { r: 5.5 }));
        }
        const t = V.el("text", { x: dx, y: dy, "text-anchor": it.anchor || "middle" });
        t.append(V.el("tspan", { class: "t-main", text: it.text }));
        if (it.sub) t.append(V.el("tspan", { class: "t-sub", x: dx, dy: "1.15em", text: it.sub }));
        g.append(t);
        return g;
      })
    );
    this.placeItems();
  }

  projectedAt(at) {
    if (typeof at === "string") return this.path.centroid(this.geo.fc.features[this.geo.byName[at]]);
    if (Array.isArray(at) && typeof at[0] === "string") return this.path.centroid(this.geo.merged(at));
    return this.proj(at);
  }

  placeItems() {
    if (!this.path) return;
    [...this.over.children].forEach((g, j) => {
      const [x, y] = this.projectedAt(this.items[j].at);
      g.style.transform = `translate(${this.tx + this.k * x}px, ${this.ty + this.k * y}px)`;
    });
  }

  hookTooltip() {
    this.tip = V.tooltip(this.host);
    const show = (e) => {
      const p = e.target.closest?.(".cmap-county");
      if (!p) return;
      const i = +p.dataset.i;
      const r = this.host.getBoundingClientRect();
      this.tip.show(e.clientX - r.left, e.clientY - r.top, this.tipFor(i));
      this.hoverPath.setAttribute("d", this.path(this.geo.fc.features[i]));
    };
    const hide = () => {
      this.tip.hide();
      this.hoverPath.setAttribute("d", "");
    };
    this.gc.addEventListener("pointermove", show);
    this.gc.addEventListener("pointerdown", show);
    this.gc.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && hide());
    document.addEventListener("pointerdown", (e) => !this.gc.contains(e.target) && hide());
  }
}

const countyLine = (name, state) => ({ name: `${name} · ${state}` });

// ---------------------------------------------------------------- hero
async function initHero() {
  const { data, geo, newPct, mi } = await ready;
  const host = document.getElementById("hero-map");
  if (!host) return;
  const months = data.months;
  const last = months.length - 1;
  let m = 0;
  const map = new CountyMap(host, geo, {
    tipFor: (i) => {
      const p = geo.fc.features[i].properties;
      const km = data.newKm2[i][m];
      return km === null
        ? [countyLine(p.name, p.state), "No satellite view this month"]
        : [{ strong: V.fmt.km2(km) }, countyLine(p.name, p.state), `New water, ${V.monthShort(months[m])}: ${V.fmt.pct(newPct(i, m))} of the county`];
    },
  });
  document.getElementById("hero-legend").append(
    V.legend({ title: "New open water, % of each county", colors: BINS.newPct.colors, ticks: BINS.newPct.ticks })
  );
  const slider = document.getElementById("hero-slider");
  const btn = document.getElementById("hero-play");
  const monthEl = document.getElementById("hero-month");
  const totalEl = document.getElementById("hero-total");
  slider.max = String(last);

  function show(k) {
    m = k;
    slider.value = String(k);
    slider.setAttribute("aria-valuetext", V.monthLong(months[k]));
    map.fill((i) => colorFor(BINS.newPct, newPct(i, k)));
    monthEl.replaceChildren(V.el("span", { class: "m", text: V.monthName(months[k]) }), " ", V.el("span", { class: "y", text: months[k].slice(0, 4) }));
    totalEl.textContent = `${V.fmt.int(data.national.new_km2[k])} km² of new water`;
    const shares = data.newKm2.map((_, i) => newPct(i, k));
    const over1 = shares.filter((s) => s !== null && s >= 1).length;
    map.svg.setAttribute(
      "aria-label",
      `Map of new open water by county, ${V.monthLong(months[k])}: ${V.fmt.int(data.national.new_km2[k])} km² nationally; ${over1} of ${shares.length} counties had 1% or more of their area newly under water.`
    );
  }

  let timer = null;
  let auto = false;
  let userTook = false;
  const setPlaying = (on) => {
    btn.setAttribute("aria-pressed", String(on));
    btn.setAttribute("aria-label", on ? "Pause" : m >= last ? "Play again" : "Play");
    btn.classList.toggle("playing", on);
  };
  const stop = () => {
    clearInterval(timer);
    timer = null;
    setPlaying(false);
  };
  const play = () => {
    if (timer) return;
    if (m >= last) show(0);
    setPlaying(true);
    timer = setInterval(() => {
      if (m >= last) {
        stop();
        auto = false;
        return;
      }
      show(m + 1);
    }, 420);
  };
  btn.addEventListener("click", () => {
    userTook = true;
    auto = false;
    timer ? stop() : play();
  });
  slider.addEventListener("input", () => {
    userTook = true;
    auto = false;
    stop();
    show(+slider.value);
  });
  // closeread moves between story steps with the arrow keys; keep them for the slider here.
  slider.addEventListener("keydown", (e) => e.stopPropagation());

  if (V.reducedMotion()) {
    show(mi("2022-09"));
  } else {
    show(0);
    new IntersectionObserver(
      ([e]) => {
        if (userTook) return;
        if (e.isIntersecting && e.intersectionRatio >= 0.4) {
          if (!timer && m < last) {
            auto = true;
            play();
          }
        } else if (timer && auto) {
          stop();
        }
      },
      { threshold: [0, 0.4] }
    ).observe(host);
  }
}

// ---------------------------------------------------------------- story
const story = { step: 0, apply: null };

export function setStep(i) {
  story.step = Number.isFinite(+i) ? +i : 0;
  if (story.apply) story.apply(story.step);
}

async function initStory() {
  const { data, geo, newPct, mi, n } = await ready;
  const host = document.getElementById("story-map");
  if (!host) return;
  const stage = document.getElementById("story-stage");
  const legendEl = document.getElementById("story-legend");
  const P = (name) => geo.byName[name];
  const props = (i) => geo.fc.features[i].properties;
  const sep22 = mi("2022-09");
  const oct21 = mi("2021-10");
  const panelM = mi(data.steps.panelMonth);
  const flagged = ["Fangak", "Canal-Pigi", "Tonj North", "Tonj South", "Tonj East"].map(P);
  const flaggedSet = new Set(flagged);
  let tipStep = 0;

  const tipFor = (i) => {
    const p = props(i);
    const head = countyLine(p.name, p.state);
    switch (tipStep) {
      case 1: {
        const v = data.steps.rainPct[i];
        return v === null ? [head, "No rainfall normal this month"] : [{ strong: `${V.fmt.int(v)}%` }, head, "Rainfall, % of normal, October 2019"];
      }
      case 2:
      case 6: {
        const k = tipStep === 2 ? sep22 : oct21;
        const km = data.newKm2[i][k];
        return km === null ? [head, "No satellite view"] : [{ strong: V.fmt.km2(km) }, head, `New water, ${V.monthShort(data.months[k])}: ${V.fmt.pct(newPct(i, k))} of the county`];
      }
      case 3:
      case 4:
        return [head, flaggedSet.has(i) ? "Flagged in the January 2021 factsheet" : "Not flagged in January 2021"];
      case 5:
        return [{ strong: V.fmt.pct(data.steps.persistPct[i]) }, head, "Persistent open water, mean share of the county, 2019–2022"];
      default:
        return [head];
    }
  };
  const map = new CountyMap(host, geo, { pad: 10, tipFor });

  // Three small maps for the last step: the rebuild's indicators and their flags.
  const panelsEl = document.getElementById("story-panels");
  const flags = data.steps.panelFlags;
  const panelDefs = [
    { title: "Rainfall, % of normal", bins: BINS.rain, ends: ["drier", "wetter"], value: (i) => data.steps.panelRainPct[i], bit: 1, flag: "below 75% of normal" },
    { title: "NDVI anomaly", bins: BINS.ndvi, ends: ["browner", "greener"], value: (i) => data.steps.panelNdvi[i], bit: 2, flag: "below −1" },
    { title: "New water, % of county", bins: BINS.newPct, ends: ["less", "more"], value: (i) => newPct(i, panelM), bit: 4, flag: "flood flag" },
  ];
  const panelMaps = panelDefs.map((d) => {
    const box = V.el("div", { class: "sp-panel" });
    const mapBox = V.el("div", { class: "sp-map map-frame" });
    const count = flags.filter((f) => f & d.bit).length;
    box.append(
      V.el("p", { class: "sp-title", text: d.title }),
      mapBox,
      V.legend({ colors: d.bins.colors, ends: d.ends, keys: [{ shape: "ring", label: `Flagged: ${count}` }] })
    );
    panelsEl.append(box);
    const pm = new CountyMap(mapBox, geo, {
      pad: 4,
      tipFor: (i) => {
        const v = d.value(i);
        const fl = flags[i] & d.bit ? `Flagged (${d.flag})` : "Not flagged";
        return [{ strong: v === null ? "No value" : d.bit === 4 ? V.fmt.pct(v) : d.bit === 1 ? `${V.fmt.int(v)}%` : V.fmt.signed(v) }, countyLine(props(i).name, props(i).state), `${d.title}, ${V.monthShort(data.steps.panelMonth)}`, fl];
      },
    });
    pm.fill((i) => colorFor(d.bins, d.value(i)));
    pm.setMarks(flags.map((f, i) => (f & d.bit ? i : -1)).filter((i) => i >= 0));
    return pm;
  });
  panelsEl.prepend(V.el("p", { class: "sp-month", text: `The open rebuild, ${V.monthLong(data.steps.panelMonth)}` }));

  // Text descriptions of each step, computed from the same data the map shows.
  const top = (vals, k) =>
    vals
      .map((v, i) => [v, i])
      .filter(([v]) => v !== null)
      .sort((a, b) => b[0] - a[0])
      .slice(0, k)
      .map(([v, i]) => [props(i).name, v]);
  const rain = data.steps.rainPct.filter((v) => v !== null);
  const rainSorted = [...rain].sort((a, b) => a - b);
  const median = rainSorted.length % 2 ? rainSorted[(rainSorted.length - 1) / 2] : (rainSorted[rainSorted.length / 2 - 1] + rainSorted[rainSorted.length / 2]) / 2;
  const sepTop = top(data.newKm2.map((_, i) => newPct(i, sep22)), 3);
  const persistTop = top(data.steps.persistPct, 5);
  const cp = P("Canal-Pigi");
  const count = (bit) => flags.filter((f) => f & bit).length;
  const alts = [
    `Map of South Sudan's ${n} counties, outlined, with state borders.`,
    `Map of rainfall in October 2019 as a percentage of the 1991–2020 normal, by county. ${rain.filter((v) => v >= 150).length} counties had 150% or more and ${rain.filter((v) => v < 75).length} had less than 75%; the median county had ${V.fmt.int(median)}%.`,
    `Map of new open water as a share of each county in September 2022, the month with the most new water in 2019–2022: ${V.fmt.int(data.national.new_km2[sep22])} km² nationally. The largest shares were in ${sepTop.map(([nm, v]) => `${nm} (${V.fmt.pct(v)})`).join(", ")}.`,
    "Map highlighting the counties flagged in REACH's January 2021 INT and SMI factsheet: Fangak, Canal-Pigi, and Tonj North, Tonj South and Tonj East (Greater Tonj).",
    "Map with pins for the 2021 rapid assessments: Fangak (May–June), Tonj North and Tonj South & East (September), Canal-Pigi (October) and northern Cueibet (November).",
    `Map of persistent open water as a mean share of each county, 2019–2022, with the Sudd labelled. The highest shares were in ${persistTop.map(([nm]) => nm).join(", ")}; ${data.steps.persistPct.filter((v) => v < 0.05).length} of ${n} counties averaged under 0.05%.`,
    `Map zoomed to Canal-Pigi county, showing new open water in October 2021: ${V.fmt.km2(data.newKm2[cp][oct21])}, ${V.fmt.pct(newPct(cp, oct21))} of the county.`,
    "The map fades to grey.",
    `Three maps of ${V.monthLong(data.steps.panelMonth)} from the open rebuild: rainfall as % of normal, NDVI anomaly and new open water. Outlined counties are flagged: ${count(1)} for rainfall below 75% of normal, ${count(2)} for an NDVI anomaly below −1 and ${count(4)} by the flood flag.`,
  ];
  document.querySelectorAll(".story-step .map-alt").forEach((s, j) => (s.textContent = `Map: ${alts[j] ?? ""}`));

  const hlFill = (i) => (flaggedSet.has(i) ? V.highlight : V.v("nodata"));
  const legends = [
    null,
    { title: "Rainfall, % of the 1991–2020 normal, October 2019", colors: BINS.rain.colors, ticks: BINS.rain.ticks },
    { title: "New open water, % of each county, September 2022", colors: BINS.newPct.colors, ticks: BINS.newPct.ticks },
    { keys: [{ color: V.highlight, label: "Flagged in REACH's INT & SMI factsheet, January 2021" }] },
    { keys: [{ shape: "dot", color: V.highlight, label: "Rapid assessment, 2021" }] },
    { title: "Persistent open water, mean % of each county, 2019–2022", colors: BINS.persist.colors, ticks: BINS.persist.ticks },
    { title: "New open water, % of each county, October 2021", colors: BINS.newPct.colors, ticks: BINS.newPct.ticks },
    null,
    null,
  ];
  const STEPS = [
    () => {
      map.fill(() => V.v("nodata"));
      map.setItems([]);
    },
    () => {
      map.fill((i) => colorFor(BINS.rain, data.steps.rainPct[i]));
      map.setItems([]);
    },
    () => {
      map.fill((i) => colorFor(BINS.newPct, newPct(i, sep22)));
      map.setItems([]);
    },
    () => {
      map.fill(hlFill);
      map.setItems([
        { at: "Fangak", text: "Fangak", dx: -8, dy: -16, anchor: "end" },
        { at: "Canal-Pigi", text: "Canal-Pigi", dx: 10, dy: -14, anchor: "start" },
        { at: ["Tonj North", "Tonj South", "Tonj East"], text: "Greater Tonj", dx: -40, dy: 4, anchor: "end" },
      ]);
    },
    () => {
      map.fill((i) => (flaggedSet.has(i) ? `color-mix(in srgb, ${V.highlight} 30%, ${V.v("nodata")})` : V.v("nodata")));
      map.setItems([
        { at: "Fangak", text: "Fangak", sub: "May–Jun", pin: true, dx: -14, dy: -14, anchor: "end" },
        { at: "Canal-Pigi", text: "Canal-Pigi", sub: "Oct", pin: true, dx: 14, dy: -12, anchor: "start" },
        { at: "Tonj North", text: "Tonj North", sub: "Sep", pin: true, dx: -16, dy: -10, anchor: "end" },
        { at: ["Tonj South", "Tonj East"], text: "Tonj South & East", sub: "Sep", pin: true, dx: 16, dy: 2, anchor: "start" },
        { at: "Cueibet", text: "northern Cueibet", sub: "Nov", pin: true, dx: -16, dy: 12, anchor: "end" },
      ]);
    },
    () => {
      map.fill((i) => colorFor(BINS.persist, data.steps.persistPct[i]));
      map.setItems([{ at: [30.45, 7.75], text: "the Sudd", cls: "place" }]);
    },
    () => {
      map.fill((i) => colorFor(BINS.newPct, newPct(i, oct21)));
      map.setItems([{ at: "Canal-Pigi", text: "Canal-Pigi", dx: 0, dy: 4, cls: "zoom-label" }]);
    },
    () => {
      map.fill(() => V.faded);
      map.setItems([]);
    },
    () => {
      map.fill(() => V.faded);
      map.setItems([]);
    },
  ];

  story.apply = (i) => {
    const s = Math.max(0, Math.min(STEPS.length - 1, i));
    tipStep = s;
    map.tip?.hide();
    STEPS[s]();
    map.setMarks(s === 6 ? [cp] : []);
    map.zoom(s === 6 ? cp : null, true);
    stage.dataset.step = String(s + 1);
    stage.classList.toggle("is-outline", s === 0);
    stage.classList.toggle("is-grey", s === 7);
    stage.classList.toggle("is-zoom", s === 6);
    stage.classList.toggle("is-panels", s === 8);
    const lg = legends[s];
    legendEl.replaceChildren(lg ? V.legend(lg) : "");
    map.svg.setAttribute("aria-label", alts[s]);
    panelsEl.setAttribute("aria-hidden", String(s !== 8));
    panelMaps.forEach((pm) => pm.resize());
  };
  story.apply(story.step);
}

// ---------------------------------------------------------------- report card
function initReportCard() {
  const grid = document.getElementById("rc-grid");
  const panel = document.getElementById("rc-panel");
  if (!grid || !panel) return;
  const tiles = [...grid.querySelectorAll(".rc-tile")];
  const close = (focusTile) => {
    tiles.forEach((t) => t.setAttribute("aria-expanded", "false"));
    panel.hidden = true;
    panel.replaceChildren();
    focusTile?.focus();
  };
  tiles.forEach((tile) => {
    tile.addEventListener("click", () => {
      const open = tile.getAttribute("aria-expanded") === "true";
      close();
      if (open) return;
      const src = document.getElementById(tile.dataset.finding);
      if (!src) return;
      const copy = src.cloneNode(true);
      copy.removeAttribute("id");
      copy.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
      panel.replaceChildren(...copy.childNodes);
      panel.setAttribute("aria-label", `${tile.querySelector(".rc-name").textContent}: finding`);
      tile.after(panel);
      panel.hidden = false;
      tile.setAttribute("aria-expanded", "true");
    });
  });
  grid.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = tiles.find((t) => t.getAttribute("aria-expanded") === "true");
    if (open) close(open);
  });
}

// ---------------------------------------------------------------- theory of change
function initTheoryOfChange() {
  const markers = [...document.querySelectorAll(".tc-marker")];
  const pop = (b) => document.getElementById(b.getAttribute("aria-controls"));
  const set = (b, on) => {
    b.setAttribute("aria-expanded", String(on));
    pop(b).hidden = !on;
  };
  markers.forEach((b) => {
    b.addEventListener("click", () => {
      const on = b.getAttribute("aria-expanded") !== "true";
      markers.forEach((o) => o !== b && set(o, false));
      b.dataset.pinned = on ? "1" : "";
      set(b, on);
    });
    b.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && set(b, true));
    b.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && !b.dataset.pinned && set(b, false));
    b.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        b.dataset.pinned = "";
        set(b, false);
      }
    });
  });
}

// ---------------------------------------------------------------- chart (Observable Plot, loaded when near)
async function initChart() {
  const host = document.getElementById("chart-plots");
  if (!host) return;
  await new Promise((resolve) => {
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          io.disconnect();
          resolve();
        }
      },
      { rootMargin: "600px 0px" }
    );
    io.observe(host);
  });
  const [{ data }, Plot] = await Promise.all([ready, import(PLOT_URL)]);
  const N = data.national;
  const date = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1));
  const mid = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 15));
  const rows = data.months.map((ym, i) => ({
    ym,
    date: date(ym),
    rain: N.rain_pct_normal[i],
    newW: N.new_km2[i],
    pers: N.persistent_km2[i],
    all: N.flooded_km2[i],
  }));
  const long = rows.flatMap((r) => [
    { date: r.date, kind: "Persistent water", v: r.pers },
    { date: r.date, kind: "New water", v: r.newW },
  ]);
  const domain = [date("2019-01"), date("2027-01")];
  const tipText = (r) =>
    [
      V.monthLong(r.ym),
      `Rainfall: ${r.rain === null ? "no normal (dry month)" : `${V.fmt.int(r.rain)}% of normal`}`,
      `New water: ${V.fmt.int(r.newW)} km²`,
      `Persistent water: ${V.fmt.int(r.pers)} km²`,
    ].join("\n");
  const events = [
    { row: "Jan 2021: flags", x1: mid("2021-01"), x2: mid("2021-01"), note: "January 2021: the INT and SMI factsheet flags Fangak, Canal-Pigi and Greater Tonj" },
    { row: "2021: assessments", x1: date("2021-05"), x2: date("2021-07"), note: "Fangak verification mission, May–June 2021" },
    { row: "2021: assessments", x1: mid("2021-09"), x2: mid("2021-09"), note: "Tonj North and Tonj South & East rapid assessments, September 2021" },
    { row: "2021: assessments", x1: mid("2021-10"), x2: mid("2021-10"), note: "Canal-Pigi rapid assessment, October 2021" },
    { row: "2021: assessments", x1: mid("2021-11"), x2: mid("2021-11"), note: "Northern Cueibet rapid assessment, November 2021" },
    { row: "2022: handover", x1: date("2022-01"), x2: date("2023-01"), note: "During 2022: handed over to a climate specialist" },
    { row: "2026: rebuild", x1: date("2026-01"), x2: date("2027-01"), note: "2026: the open rebuild (its data run to December 2025)" },
  ];
  const rowsOrder = ["Jan 2021: flags", "2021: assessments", "2022: handover", "2026: rebuild"];
  const labels = rowsOrder.map((r) => {
    const es = events.filter((e) => e.row === r);
    const right = r.startsWith("2026");
    return { row: r, x: right ? es[0].x1 : es[es.length - 1].x2, anchor: right ? "end" : "start" };
  });

  const render = () => {
    const width = host.clientWidth;
    if (!width) return;
    const narrow = width < 560;
    const common = { width, marginLeft: narrow ? 40 : 48, marginRight: 8, style: V.plotStyle, x: { domain, type: "utc" } };
    const flagsRule = Plot.ruleX([mid("2021-01")], { stroke: V.ink2, strokeDasharray: "6 4", strokeWidth: 1.5, strokeOpacity: 0.7 });

    const ev = Plot.plot({
      ...common,
      height: 4 * 19 + 8,
      marginTop: 4,
      marginBottom: 4,
      x: { ...common.x, axis: null },
      y: { domain: rowsOrder, axis: null, padding: 0.2 },
      marks: [
        Plot.ruleY(rowsOrder, { stroke: V.grid }),
        Plot.barX(events.filter((e) => +e.x2 > +e.x1), { x1: "x1", x2: "x2", y: "row", fill: V.ink2, fillOpacity: 0.35, insetTop: 5, insetBottom: 5, rx: 2 }),
        Plot.dot(events.filter((e) => +e.x2 === +e.x1), { x: "x1", y: "row", r: narrow ? 2.6 : 4, fill: V.highlight, stroke: V.surface, strokeWidth: narrow ? 0.8 : 2 }),
        Plot.text(labels.filter((l) => l.anchor === "start"), { x: "x", y: "row", text: "row", textAnchor: "start", dx: 8, fill: V.ink, fontSize: narrow ? 11.5 : 12.5 }),
        Plot.text(labels.filter((l) => l.anchor === "end"), { x: "x", y: "row", text: "row", textAnchor: "end", dx: -6, fill: V.ink, fontSize: narrow ? 11.5 : 12.5 }),
        Plot.tip(events, Plot.pointer({ x: (e) => new Date((+e.x1 + +e.x2) / 2), y: "row", title: "note", maxRadius: 30 })),
      ],
    });

    const rainPlot = Plot.plot({
      ...common,
      height: narrow ? 150 : 170,
      marginTop: 18,
      marginBottom: 6,
      x: { ...common.x, axis: null },
      y: { domain: [0, 250], ticks: [0, 100, 200], label: "Rainfall, % of normal", labelAnchor: "top", labelArrow: "none", grid: true },
      marks: [
        Plot.gridY({ ticks: [0, 100, 200], stroke: V.grid, strokeOpacity: 1 }),
        flagsRule,
        Plot.ruleY([100], { stroke: V.ink2, strokeDasharray: "6 4", strokeWidth: 1.5 }),
        Plot.text([{ x: date("2026-01"), y: 100 }], { x: "x", y: "y", text: () => "normal", dy: -7, textAnchor: "start", fill: V.ink2 }),
        Plot.lineY(rows, { x: (r) => mid(r.ym), y: "rain", stroke: V.cat[0], strokeWidth: 2, curve: "linear" }),
        Plot.ruleX(rows, Plot.pointerX({ x: (r) => mid(r.ym), stroke: V.ink2, strokeOpacity: 0.6 })),
        Plot.dot(rows, Plot.pointerX({ x: (r) => mid(r.ym), y: "rain", r: 4, fill: V.cat[0], stroke: V.surface, strokeWidth: 2 })),
        Plot.tip(rows, Plot.pointerX({ x: (r) => mid(r.ym), y: "rain", title: tipText })),
      ],
    });

    const waterPlot = Plot.plot({
      ...common,
      height: narrow ? 190 : 230,
      marginTop: 22,
      marginBottom: 28,
      x: { ...common.x, ticks: narrow ? "2 years" : "1 year", tickFormat: "%Y", label: null },
      y: { label: "Open water, km²", labelAnchor: "top", labelArrow: "none", grid: true, ticks: 4, tickFormat: (d) => V.fmt.int(d) },
      color: { domain: ["Persistent water", "New water"], range: [V.v("water-7"), V.v("water-4")], legend: false },
      marks: [
        Plot.gridY({ ticks: 4, stroke: V.grid, strokeOpacity: 1 }),
        flagsRule,
        Plot.rectY(long, Plot.stackY({ x: "date", interval: "month", y: "v", fill: "kind", order: ["Persistent water", "New water"], insetLeft: narrow ? 0.3 : 0.75, insetRight: narrow ? 0.3 : 0.75 })),
        Plot.ruleY([0], { stroke: V.axis }),
        Plot.ruleX(rows, Plot.pointerX({ x: (r) => mid(r.ym), stroke: V.ink2, strokeOpacity: 0.6 })),
        Plot.tip(rows, Plot.pointerX({ x: (r) => mid(r.ym), y: "all", title: tipText })),
      ],
    });

    const key = V.legend({
      keys: [
        { color: V.v("water-7"), label: "Persistent water (there in the dry season before)" },
        { color: V.v("water-4"), label: "New water" },
        { shape: "dot", color: V.highlight, label: "Event" },
      ],
    });
    key.classList.add("chart-key");
    [ev, rainPlot, waterPlot].forEach((p) => p.setAttribute("aria-hidden", "true"));
    host.replaceChildren(ev, rainPlot, waterPlot, key);
    host.setAttribute("role", "img");
    host.setAttribute(
      "aria-label",
      "Chart of national rainfall as % of the 1991–2020 normal and open water in km², split into persistent and new water, by month, 2019–2025, with markers for the January 2021 flags, the 2021 assessments, the 2022 handover and the 2026 rebuild. The data are in the table below."
    );
  };
  let lastW = 0;
  new ResizeObserver(() => {
    const w = host.clientWidth;
    if (Math.abs(w - lastW) < 2) return;
    lastW = w;
    render();
  }).observe(host);

  // Table view
  const body = document.querySelector("#chart-table .chart-table-body");
  if (body) {
    const table = V.el(
      "table",
      { class: "table table-sm" },
      V.el("thead", {}, V.el("tr", {}, ["Month", "Rainfall, % of normal", "New water, km²", "Persistent water, km²", "All open water, km²"].map((h) => V.el("th", { scope: "col", text: h })))),
      V.el(
        "tbody",
        {},
        rows.map((r) =>
          V.el("tr", {}, [
            V.el("th", { scope: "row", text: V.monthShort(r.ym) }),
            V.el("td", { text: r.rain === null ? "–" : V.fmt.one(r.rain) }),
            V.el("td", { text: V.fmt.one(r.newW) }),
            V.el("td", { text: V.fmt.one(r.pers) }),
            V.el("td", { text: V.fmt.one(r.all) }),
          ])
        )
      )
    );
    body.append(table);
  }
}

// ---------------------------------------------------------------- page glue
function initPage() {
  // closeread toggles a "presentation mode" that hides the captions on a bare "p" key; turn that off.
  window.addEventListener(
    "keydown",
    (e) => {
      if ((e.key === "p" || e.key === "P") && !e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation();
    },
    true
  );
  // closeread also moves between story steps with the left and right arrow keys, always with a
  // smooth scroll and from its own counter. Do the same from where the reader actually is, and
  // jump without animation when they ask for reduced motion.
  window.addEventListener(
    "keydown",
    (e) => {
      if ((e.key !== "ArrowRight" && e.key !== "ArrowLeft") || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.target.closest?.("input, select, textarea, [contenteditable]")) return;
      e.stopPropagation();
      const triggers = [...document.querySelectorAll(".new-trigger")];
      if (!triggers.length) return;
      const mid = window.innerHeight / 2;
      const centre = (t) => {
        const r = t.getBoundingClientRect();
        return r.top + r.height / 2;
      };
      const next = e.key === "ArrowRight" ? triggers.find((t) => centre(t) > mid + 4) : triggers.filter((t) => centre(t) < mid - 4).pop();
      if (!next) return;
      e.preventDefault();
      next.scrollIntoView({ block: "center", behavior: V.reducedMotion() ? "auto" : "smooth" });
    },
    true
  );
  // Links to the folded notes open them.
  const openFor = (hash) => {
    if (!hash || hash.length < 2) return;
    const t = document.getElementById(decodeURIComponent(hash.slice(1)));
    const d = t?.closest("details") || (t?.tagName === "DETAILS" ? t : null);
    if (d) d.open = true;
  };
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    if (a) openFor(a.getAttribute("href"));
  });
  window.addEventListener("hashchange", () => openFor(location.hash));
  openFor(location.hash);
}

initPage();
initReportCard();
initTheoryOfChange();
initHero();
initStory();
initChart();
