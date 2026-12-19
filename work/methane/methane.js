// "Is it real?" (work/methane-s5p.qmd): the anomaly maps, the elevation scatter, the two
// charts, and the hero's poster, which opens the 3D map (methane-3d.js) when asked.
//
// Data: methane-data.json, built by _scripts/build_methane_data.py from the committed
// outputs of methane-s5p-explorer (contains modified Copernicus Sentinel data 2023-2025),
// with Natural Earth lines (public domain) and per-cell elevations from AWS Terrain Tiles
// (SRTM over land, courtesy of the U.S. Geological Survey).

import * as V from "../../styles/viz/jp-viz.js";

const DATA = fetch(new URL("methane-data.json", import.meta.url)).then((r) => {
  if (!r.ok) throw new Error(`methane-data.json: HTTP ${r.status}`);
  return r.json();
});

// The anomaly scale: blue below the regional median, grey around it, orange to red above.
export const ANOM = {
  breaks: [-10, -5, 5, 10, 20],
  colors: [V.v("rain-6"), V.v("rain-5"), V.v("rain-4"), "var(--ch4-warm-1)", "var(--ch4-warm-2)", "var(--ch4-warm-3)"],
  ticks: ["−10", "−5", "+5", "+10", "+20"],
  title: "Difference from the regional median, ppb",
};
const THRESHOLD = 92.25; // a quarter of the median cell's 369 valid retrievals
const COVER = {
  breaks: [25, THRESHOLD, 200, 300, 400],
  colors: V.steps(V.ramps.water, 6),
  ticks: ["25", "92", "200", "300", "400"],
  title: "Valid readings per cell, 2023–2025",
};
const STRIP_LABEL = [54.68, 39.79]; // above the masked strip over the Great Balkhan range
const SEA_LABEL = [52.78, 38.62];

// Resolve var(--name) to a colour for canvas and WebGL, which can't read CSS variables.
export function cssColor(value) {
  const m = /^var\((--[\w-]+)\)$/.exec(value);
  return m ? getComputedStyle(document.body).getPropertyValue(m[1]).trim() : value;
}

export function anomLegend(extra = []) {
  return V.legend({ title: ANOM.title, colors: ANOM.colors, ticks: ANOM.ticks, keys: [{ label: "Too few readings", shape: "hatch" }, ...extra] });
}

const SVG_NS = "http://www.w3.org/2000/svg";
const fmtPpb = (x) => `${V.fmt.signed(x)} ppb`;
const fmtLatLon = (lon, lat) => `${lat.toFixed(3)}°N, ${lon.toFixed(3)}°E`;
const cellLonLat = (D, k) => [D.bbox[0] + ((k % D.nx) + 0.5) * D.step, D.bbox[3] - (Math.floor(k / D.nx) + 0.5) * D.step];
const landPct = (f) => `${Math.round(f * 100)}% land`;
const peakIndex = (arr) => arr.reduce((best, v, k) => (v !== null && (best < 0 || v > arr[best]) ? k : best), -1);

// ---------------------------------------------------------------- grid maps (steps 3, 5, 6)
const KX = Math.cos((39 * Math.PI) / 180); // equirectangular, true to scale at 39°N
const VIEW = { w: 52.38, e: 55.62, s: 37.38, n: 40.62 };
const ASPECT = ((VIEW.e - VIEW.w) * KX) / (VIEW.n - VIEW.s);

class GridMap {
  // layers: [{ value: (k) => number | null, scale: () => ({ breaks, colors }), hatch, tip: (k) => lines }]
  constructor(host, D, { layers, ring = null, strip = false, sides = null }) {
    this.D = D;
    this.layers = layers;
    this.ring = ring;
    this.strip = strip;
    this.split = layers.length > 1 ? 0.5 : null;
    this.frame = V.el("div", { class: "gm-frame", style: { aspectRatio: String(ASPECT) } });
    this.canvases = layers.map(() => V.el("canvas", { "aria-hidden": "true" }));
    this.svg = V.el("svg", { class: "gm-svg", "aria-hidden": "true", focusable: "false" });
    this.frame.append(...this.canvases, this.svg);
    if (this.split !== null) {
      this.divider = V.el("div", { class: "gm-divider" });
      this.frame.append(this.divider, ...(sides || []).map((t, i) => V.el("div", { class: `gm-side ${i ? "right" : "left"}`, text: t })));
    }
    host.append(this.frame);
    this.tip = V.tooltip(this.frame);
    new ResizeObserver(() => this.resize()).observe(this.frame);
    V.onThemeChange(() => this.draw());
    this.hook();
    this.setSplit(this.split);
  }

  proj(lon, lat) {
    return [(lon - VIEW.w) * KX * this.k, (VIEW.n - lat) * this.k];
  }

  resize() {
    const w = this.frame.clientWidth;
    if (!w || w === this.w) return;
    this.w = w;
    this.h = w / ASPECT;
    this.k = w / ((VIEW.e - VIEW.w) * KX);
    this.draw();
    this.drawVectors();
  }

  setSplit(p) {
    if (p === null) return;
    this.split = p;
    this.canvases[1].style.clipPath = `inset(0 0 0 ${p * 100}%)`;
    this.divider.style.left = `${p * 100}%`;
  }

  draw() {
    if (!this.w) return;
    const D = this.D;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const land = cssColor(V.nodata);
    const water = cssColor(V.v("water-1"));
    const hatch = cssColor(V.ink2);
    const waterPath = new Path2D();
    for (const ring of D.basemap.water) {
      ring.forEach(([lon, lat], i) => {
        const [x, y] = this.proj(lon, lat);
        if (i) waterPath.lineTo(x, y);
        else waterPath.moveTo(x, y);
      });
      waterPath.closePath();
    }
    const [gx, gy] = this.proj(D.bbox[0], D.bbox[3]);
    const cw = D.step * KX * this.k;
    const ch = D.step * this.k;
    const X = (c) => Math.round((gx + c * cw) * dpr);
    const Y = (r) => Math.round((gy + r * ch) * dpr);
    this.layers.forEach((layer, i) => {
      const cv = this.canvases[i];
      cv.width = Math.round(this.w * dpr);
      cv.height = Math.round(this.h * dpr);
      const ctx = cv.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = land;
      ctx.fillRect(0, 0, this.w, this.h);
      ctx.fillStyle = water;
      ctx.fill(waterPath, "evenodd");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const { breaks, colors } = layer.scale();
      const fills = colors.map(cssColor);
      const masked = new Path2D();
      for (let k = 0; k < D.nx * D.ny; k++) {
        const r = Math.floor(k / D.nx);
        const c = k % D.nx;
        const v = layer.value(k);
        if (v === null) {
          if (layer.hatch) masked.rect(X(c), Y(r), X(c + 1) - X(c), Y(r + 1) - Y(r));
          continue;
        }
        ctx.fillStyle = fills[V.classify(v, breaks)];
        ctx.fillRect(X(c), Y(r), X(c + 1) - X(c), Y(r + 1) - Y(r));
      }
      if (layer.hatch) {
        ctx.save();
        ctx.clip(masked);
        ctx.strokeStyle = hatch;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = dpr;
        ctx.beginPath();
        const gap = 5 * dpr;
        for (let d = 0; d < cv.width + cv.height; d += gap) {
          ctx.moveTo(d, 0);
          ctx.lineTo(d - cv.height, cv.height);
        }
        ctx.stroke();
        ctx.restore();
      }
    });
  }

  drawVectors() {
    const D = this.D;
    const line = (pts) => pts.map(([lon, lat], i) => `${i ? "L" : "M"}${this.proj(lon, lat).map((n) => n.toFixed(1)).join(",")}`).join("");
    const [bx0, by0] = this.proj(D.bbox[0], D.bbox[3]);
    const [bx1, by1] = this.proj(D.bbox[2], D.bbox[1]);
    const kids = [
      V.el("path", { class: "gm-coast", d: D.basemap.coast.map(line).join("") }),
      V.el("path", { class: "gm-border", d: D.basemap.borders.map(line).join("") }),
      V.el("rect", { class: "gm-box", x: bx0, y: by0, width: bx1 - bx0, height: by1 - by0 }),
    ];
    for (const p of D.basemap.places) {
      const [x, y] = this.proj(p.lon, p.lat);
      kids.push(V.el("circle", { class: "gm-dot", cx: x, cy: y, r: 3 }));
      kids.push(V.el("text", { class: "gm-label small", x: x + 6, y: y - 5, text: p.name }));
    }
    const [sx, sy] = this.proj(...SEA_LABEL);
    kids.push(V.el("text", { class: "gm-label sea", x: sx, y: sy, "text-anchor": "middle", text: "Caspian Sea" }));
    if (this.strip) {
      // A label, not a box: the masked strip runs a little west of the repo's 54.6-55.2°E check box
      const [x, y] = this.proj(...STRIP_LABEL);
      kids.push(V.el("text", { class: "gm-label small", x, y, "text-anchor": "middle", text: "Great Balkhan range" }));
    }
    if (this.ring !== null) {
      const [x, y] = this.proj(...cellLonLat(D, this.ring.k));
      kids.push(V.el("circle", { class: "gm-ring-halo", cx: x, cy: y, r: 9 }), V.el("circle", { class: "gm-ring", cx: x, cy: y, r: 9 }));
      if (this.ring.label) kids.push(V.el("text", { class: "gm-label", x: x + 13, y: y + 4, text: this.ring.label }));
    }
    this.hover = V.el("rect", { class: "gm-hover", width: D.step * KX * this.k, height: D.step * this.k, visibility: "hidden" });
    kids.push(this.hover);
    this.svg.setAttribute("viewBox", `0 0 ${this.w} ${this.h}`);
    this.svg.replaceChildren(...kids);
  }

  hook() {
    const D = this.D;
    const at = (ev) => {
      const b = this.frame.getBoundingClientRect();
      const x = ev.clientX - b.left;
      const y = ev.clientY - b.top;
      const lon = VIEW.w + x / (KX * this.k);
      const lat = VIEW.n - y / this.k;
      const c = Math.floor((lon - D.bbox[0]) / D.step);
      const r = Math.floor((D.bbox[3] - lat) / D.step);
      if (c < 0 || c >= D.nx || r < 0 || r >= D.ny) return null;
      return { x, y, k: r * D.nx + c, layer: this.split !== null && x > this.split * this.w ? 1 : 0 };
    };
    const show = (ev) => {
      const hit = at(ev);
      if (!hit) return hide();
      const [lon, lat] = cellLonLat(D, hit.k);
      const [x, y] = this.proj(lon - D.step / 2, lat + D.step / 2);
      this.hover.setAttribute("x", x);
      this.hover.setAttribute("y", y);
      this.hover.setAttribute("visibility", "visible");
      this.tip.show(hit.x, hit.y, this.layers[hit.layer].tip(hit.k));
    };
    const hide = () => {
      this.tip.hide();
      if (this.hover) this.hover.setAttribute("visibility", "hidden");
    };
    this.frame.addEventListener("pointermove", show);
    this.frame.addEventListener("pointerdown", show);
    this.frame.addEventListener("pointerleave", hide);
  }
}

function anomTip(D, arr, label) {
  return (k) => {
    const [lon, lat] = cellLonLat(D, k);
    const v = arr[k];
    return [
      { strong: v === null ? "Masked" : fmtPpb(v) },
      { name: fmtLatLon(lon, lat) },
      `${V.fmt.int(D.n[k])} valid readings · ${landPct(D.land[k])}`,
      ...(label ? [label] : []),
    ];
  };
}

function coverTip(D) {
  return (k) => {
    const [lon, lat] = cellLonLat(D, k);
    const v = D.anom[k];
    return [
      { strong: `${V.fmt.int(D.n[k])} valid readings` },
      { name: fmtLatLon(lon, lat) },
      v === null ? "Masked: under 92" : `Anomaly ${fmtPpb(v)}`,
    ];
  };
}

// ---------------------------------------------------------------- shared chart pieces
function tableOf(head, rows) {
  return V.el(
    "table",
    {},
    V.el("thead", {}, V.el("tr", {}, head.map((h) => V.el("th", { scope: "col", text: h })))),
    V.el("tbody", {}, rows.map((r) => V.el("tr", {}, V.el("th", { scope: "row", text: r[0] }), r.slice(1).map((c) => V.el("td", { text: c }))))),
  );
}

function sizeOf(host, ratio, min, max) {
  const w = host.clientWidth;
  return [w, Math.max(min, Math.min(max, Math.round(w * ratio)))];
}

function yAxis(g, y, ticks, x0, x1, fmt = (t) => String(t)) {
  for (const t of ticks) {
    g.append(V.el("line", { class: t === ticks[0] ? "base" : "grid", x1: x0, x2: x1, y1: y(t), y2: y(t) }));
    g.append(V.el("text", { x: x0 - 6, y: y(t) + 4, "text-anchor": "end", text: fmt(t) }));
  }
}

// Arrow keys step through a time chart's months, with the same readout as hover.
function keyStepper(svg, n, onIndex, onLeave) {
  let i = -1;
  svg.setAttribute("tabindex", "0");
  svg.addEventListener("keydown", (ev) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key)) return;
    ev.preventDefault();
    if (ev.key === "Home") i = 0;
    else if (ev.key === "End") i = n - 1;
    else if (i < 0) i = ev.key === "ArrowLeft" ? n - 1 : 0;
    else i = Math.max(0, Math.min(n - 1, i + (ev.key === "ArrowLeft" ? -1 : 1)));
    onIndex(i);
  });
  svg.addEventListener("blur", onLeave);
}

// ---------------------------------------------------------------- step 2: readings per month
function bars(host, tableHost, D) {
  const M = D.monthly;
  const n = M.months.length;
  const iMax = M.obs.indexOf(Math.max(...M.obs));
  const iMin = M.obs.indexOf(Math.min(...M.obs));
  tableHost.append(tableOf(["Month", "Valid readings per cell"], M.months.map((m, i) => [V.monthShort(m), V.fmt.one(M.obs[i])])));
  const tip = V.tooltip(host);
  const tipEl = host.querySelector(".viz-tooltip");
  const draw = () => {
    const [w, h] = sizeOf(host, 0.42, 190, 250);
    const m = { l: 28, r: 6, t: 18, b: 26 };
    const bw = (w - m.l - m.r) / n;
    const y = (v) => m.t + (1 - v / 25) * (h - m.t - m.b);
    const x = (i) => m.l + i * bw;
    const svg = V.el("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: "img", "aria-label": "Column chart of the mean number of valid readings per kept cell in each month, 2023 to 2025: between 4.2 (August 2023) and 22.5 (August 2025)." });
    const ax = V.el("g", { class: "ax" });
    yAxis(ax, y, [0, 10, 20], m.l, w - m.r);
    ["2023", "2024", "2025"].forEach((yr, j) => {
      ax.append(V.el("text", { x: x(j * 12 + 6), y: h - 6, "text-anchor": "middle", text: yr }));
      if (j) ax.append(V.el("line", { class: "grid", x1: x(j * 12), x2: x(j * 12), y1: m.t, y2: h - m.b + 4 }));
    });
    svg.append(ax);
    const g = V.el("g");
    const bwid = Math.min(24, Math.max(2, bw - 2));
    M.obs.forEach((v, i) => {
      const cx = x(i) + bw / 2;
      const top = y(v);
      const base = y(0);
      const rr = Math.min(4, bwid / 2, base - top);
      const x0 = cx - bwid / 2;
      const x1 = cx + bwid / 2;
      g.append(V.el("path", { class: "bar", d: `M${x0},${base}V${top + rr}Q${x0},${top} ${x0 + rr},${top}H${x1 - rr}Q${x1},${top} ${x1},${top + rr}V${base}Z` }));
    });
    for (const i of [iMin, iMax]) g.append(V.el("text", { class: "bar-label", x: x(i) + bw / 2, y: y(M.obs[i]) - 5, "text-anchor": i === iMax ? "end" : "middle", text: V.fmt.one(M.obs[i]) }));
    svg.append(g);
    const ring = V.el("rect", { class: "hover-ring", visibility: "hidden", rx: 2 });
    svg.append(ring);
    const showI = (i) => {
      ring.setAttribute("x", x(i) + 0.5);
      ring.setAttribute("y", m.t - 4);
      ring.setAttribute("width", Math.max(1, bw - 1));
      ring.setAttribute("height", h - m.t - m.b + 4);
      ring.setAttribute("visibility", "visible");
      tip.show(x(i) + bw / 2, y(M.obs[i]), [{ strong: `${V.fmt.one(M.obs[i])} readings per cell` }, { name: V.monthLong(M.months[i]) }]);
    };
    const hide = () => {
      ring.setAttribute("visibility", "hidden");
      tip.hide();
    };
    const hit = V.el("rect", { class: "hit", x: m.l, y: 0, width: w - m.l - m.r, height: h });
    const fromEv = (ev) => {
      const b = svg.getBoundingClientRect();
      const i = Math.floor((ev.clientX - b.left - m.l) / bw);
      if (i >= 0 && i < n) showI(i);
      else hide();
    };
    hit.addEventListener("pointermove", fromEv);
    hit.addEventListener("pointerdown", fromEv);
    hit.addEventListener("pointerleave", hide);
    svg.append(hit);
    keyStepper(svg, n, showI, hide);
    host.replaceChildren(svg, tipEl);
  };
  return draw;
}

// ---------------------------------------------------------------- step 4: elevation scatter
function scatter(host, legendHost, button, D) {
  const pts = [];
  D.anom.forEach((a, k) => {
    if (a === null) return;
    const low = D.land[k] >= 0.9 && D.elev[k] < 100;
    pts.push({ k, x: D.elev[k], y: a, low, coast: D.coastal[k] === 1 });
  });
  const tip = V.tooltip(host);
  const tipEl = host.querySelector(".viz-tooltip");
  let lowMode = false;
  const legend = () =>
    lowMode
      ? V.legend({
          keys: [
            { label: "Low land within 50 km of the sea", color: V.cat[1], shape: "dot" },
            { label: "Low land further inland", color: V.cat[0], shape: "dot" },
            { label: "Other cells", color: V.faded, shape: "dot" },
          ],
        })
      : V.legend({ keys: [{ label: "Each kept cell", color: V.cat[0], shape: "dot" }] });
  let svg;
  let update = () => {};
  const draw = () => {
    const [w, h] = sizeOf(host, 0.66, 250, 330);
    const m = { l: 34, r: 8, t: 22, b: 38 };
    const Y0 = -20;
    const Y1 = 55;
    // All cells: 0-800 m. Low land only: the axis zooms to the lowest 100 m, where the split shows.
    const dom = () => (lowMode ? [-60, 100] : [-60, 800]);
    const x = (v) => {
      const [a, b] = dom();
      return m.l + ((v - a) / (b - a)) * (w - m.l - m.r);
    };
    const y = (v) => m.t + (1 - (v - Y0) / (Y1 - Y0)) * (h - m.t - m.b);
    svg = V.el("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, class: lowMode ? "scatter-low" : "", "aria-hidden": "true" });
    const clipId = `sc-clip-${Math.random().toString(36).slice(2, 8)}`;
    // V.el only knows a fixed set of SVG tags, so the clip path is built in the SVG namespace here.
    const defs = document.createElementNS(SVG_NS, "defs");
    const clip = document.createElementNS(SVG_NS, "clipPath");
    clip.setAttribute("id", clipId);
    clip.append(V.el("rect", { x: m.l - 4, y: 0, width: w - m.l - m.r + 8, height: h - m.b + 4 }));
    defs.append(clip);
    svg.append(defs);
    const ax = V.el("g", { class: "ax" });
    for (const t of [-20, -10, 0, 10, 20, 30, 40, 50]) {
      ax.append(V.el("line", { class: t === 0 ? "base" : "grid", x1: m.l, x2: w - m.r, y1: y(t), y2: y(t) }));
      ax.append(V.el("text", { x: m.l - 6, y: y(t) + 4, "text-anchor": "end", text: t > 0 ? `+${t}` : t < 0 ? `−${-t}` : "0" }));
    }
    const xt = V.el("g", { class: "ax" });
    ax.append(V.el("text", { class: "title", x: w - m.r, y: h - 3, "text-anchor": "end", text: "Elevation, m (open terrain tiles)" }));
    ax.append(V.el("text", { class: "title", x: m.l - 30, y: 10, text: "Anomaly, ppb" }));
    svg.append(ax, xt);
    const r = w < 480 ? 1.9 : 2.3;
    const g = V.el("g", { "clip-path": `url(#${clipId})` });
    const dots = pts.map((p) => V.el("circle", { class: `sc-pt${p.low ? " low" : ""}${p.coast ? " coast" : " inland"}`, cy: y(p.y).toFixed(1), r }));
    g.append(...dots);
    svg.append(g);
    // The repo's medians for the two low-land groups (shown with the low-land view)
    const ref = V.el("g", { class: "ref sc-ref" });
    for (const [v, label, dy] of [
      [10.6, "Coastal median +10.6", -7],
      [-0.3, "Inland median −0.3", 16],
    ]) {
      ref.append(V.el("line", { x1: m.l, x2: w - m.r, y1: y(v), y2: y(v) }));
      ref.append(V.el("text", { x: w - m.r, y: y(v) + dy, "text-anchor": "end", text: label }));
    }
    svg.append(ref);
    const ring = V.el("circle", { class: "hover-ring", r: 5, visibility: "hidden" });
    svg.append(ring);
    update = () => {
      svg.setAttribute("class", lowMode ? "scatter-low" : "");
      dots.forEach((c, i) => c.setAttribute("cx", x(pts[i].x).toFixed(1)));
      const ticks = lowMode ? [-50, 0, 50, 100] : [0, 200, 400, 600, 800];
      xt.replaceChildren(...ticks.map((t, i) => V.el("text", { x: x(t), y: h - m.b + 16, "text-anchor": i === ticks.length - 1 ? "end" : "middle", text: t < 0 ? `−${-t}` : V.fmt.int(t) })));
      hide();
    };
    const near = (ev) => {
      const b = svg.getBoundingClientRect();
      const px = ev.clientX - b.left;
      const py = ev.clientY - b.top;
      let best = null;
      let bd = 14 * 14;
      for (const p of pts) {
        if (lowMode && !p.low) continue;
        const dx = x(p.x) - px;
        const dy = y(p.y) - py;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      if (!best) return hide();
      ring.setAttribute("cx", x(best.x));
      ring.setAttribute("cy", y(best.y));
      ring.setAttribute("visibility", "visible");
      const [lon, lat] = cellLonLat(D, best.k);
      tip.show(x(best.x), y(best.y), [
        { strong: fmtPpb(best.y) },
        { name: fmtLatLon(lon, lat) },
        `Elevation ${V.fmt.int(best.x)} m (open terrain tiles)`,
        ...(best.low ? [best.coast ? "Low land, within 50 km of the sea" : "Low land, further inland"] : []),
      ]);
    };
    const hide = () => {
      ring.setAttribute("visibility", "hidden");
      tip.hide();
    };
    svg.addEventListener("pointermove", near);
    svg.addEventListener("pointerdown", near);
    svg.addEventListener("pointerleave", hide);
    host.replaceChildren(svg, tipEl);
    update();
  };
  const set = (on) => {
    lowMode = on;
    button.setAttribute("aria-pressed", String(on));
    legendHost.replaceChildren(legend());
    update();
  };
  button.addEventListener("click", () => set(!lowMode));
  set(false);
  return draw;
}

// ---------------------------------------------------------------- step 8: annual steps
function annualSteps(host, legendHost, tableHost, D) {
  const M = D.monthly;
  const n = M.months.length;
  const years = ["2023", "2024", "2025"];
  // Each year's mean of its 12 monthly values, as in the repo's annual_summary()
  const annual = years.map((yr) => {
    const v = M.xch4.filter((_, i) => M.months[i].startsWith(yr));
    return Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10;
  });
  const fmt1 = (v) => V.fmt.one(v);
  legendHost.append(V.legend({ keys: [{ label: "Annual mean (all 12 months)", color: V.highlight, shape: "line" }, { label: "Monthly mean", color: V.ink2, shape: "dot" }] }));
  tableHost.append(
    tableOf(["Year", "Annual mean (ppb)"], years.map((yr, j) => [yr, fmt1(annual[j])])),
    tableOf(["Month", "Monthly mean (ppb)"], M.months.map((mo, i) => [V.monthShort(mo), V.fmt.two(M.xch4[i])])),
  );
  const tip = V.tooltip(host);
  const tipEl = host.querySelector(".viz-tooltip");
  return () => {
    const [w, h] = sizeOf(host, 0.5, 220, 290);
    const m = { l: 44, r: 8, t: 10, b: 26 };
    const Y0 = 1900;
    const Y1 = 1975;
    const x = (i) => m.l + ((i + 0.5) / n) * (w - m.l - m.r);
    const y = (v) => m.t + (1 - (v - Y0) / (Y1 - Y0)) * (h - m.t - m.b);
    const svg = V.el("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: "img", "aria-label": `Monthly regional mean methane column, 2023 to 2025, with each year's mean as a step: ${annual.map((a, j) => `${years[j]} ${fmt1(a)} ppb`).join(", ")}.` });
    const ax = V.el("g", { class: "ax" });
    yAxis(ax, y, [1900, 1925, 1950, 1975], m.l, w - m.r, (t) => V.fmt.int(t));
    years.forEach((yr, j) => ax.append(V.el("text", { x: x(j * 12 + 5.5), y: h - 6, "text-anchor": "middle", text: yr })));
    svg.append(ax);
    svg.append(V.el("path", { class: "mo-line", d: M.xch4.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("") }));
    const dots = V.el("g");
    M.xch4.forEach((v, i) => dots.append(V.el("circle", { class: "mo-dot", cx: x(i), cy: y(v), r: 3 })));
    svg.append(dots);
    const edge = (i) => x(i) - (x(1) - x(0)) / 2;
    const d = annual.map((a, j) => `${j ? "V" : "M" + edge(0) + ","}${y(a)}H${edge(j * 12 + 12)}`).join("");
    svg.append(V.el("path", { class: "yr-step", d }));
    annual.forEach((a, j) => svg.append(V.el("text", { class: "yr-label", x: edge(j * 12) + 4, y: y(a) - 7, text: fmt1(a) })));
    const cross = V.el("line", { class: "crosshair", y1: m.t, y2: h - m.b, visibility: "hidden" });
    const ring = V.el("circle", { class: "hover-ring", r: 5, visibility: "hidden" });
    svg.append(cross, ring);
    const showI = (i) => {
      cross.setAttribute("x1", x(i));
      cross.setAttribute("x2", x(i));
      cross.setAttribute("visibility", "visible");
      ring.setAttribute("cx", x(i));
      ring.setAttribute("cy", y(M.xch4[i]));
      ring.setAttribute("visibility", "visible");
      const j = Math.floor(i / 12);
      tip.show(x(i), y(M.xch4[i]), [{ strong: `${fmt1(M.xch4[i])} ppb` }, { name: V.monthLong(M.months[i]) }, `${years[j]} mean: ${fmt1(annual[j])} ppb`]);
    };
    const hide = () => {
      cross.setAttribute("visibility", "hidden");
      ring.setAttribute("visibility", "hidden");
      tip.hide();
    };
    const hit = V.el("rect", { class: "hit", x: m.l, y: 0, width: w - m.l - m.r, height: h });
    const fromEv = (ev) => {
      const b = svg.getBoundingClientRect();
      const i = Math.round(((ev.clientX - b.left - m.l) / (w - m.l - m.r)) * n - 0.5);
      if (i >= 0 && i < n) showI(i);
      else hide();
    };
    hit.addEventListener("pointermove", fromEv);
    hit.addEventListener("pointerdown", fromEv);
    hit.addEventListener("pointerleave", hide);
    svg.append(hit);
    keyStepper(svg, n, showI, hide);
    host.replaceChildren(svg, tipEl);
  };
}

// Redraw an SVG chart when its column changes width.
function responsive(host, draw) {
  let last = 0;
  new ResizeObserver(() => {
    const w = host.clientWidth;
    if (w && w !== last) {
      last = w;
      draw();
    }
  }).observe(host);
}

// ---------------------------------------------------------------- hero: poster, then the 3D map
function hero(D) {
  const legend = document.getElementById("hero-legend");
  legend.append(anomLegend());
  const explore = document.getElementById("hero-explore");
  const fly = document.getElementById("hero-fly");
  const status = document.getElementById("hero-status");
  const mapHost = document.getElementById("hero-map");
  let ready = null;
  const open = () => {
    if (!ready) {
      explore.disabled = true;
      fly.disabled = true;
      status.textContent = "Loading the 3D map…";
      ready = import("./methane-3d.js")
        .then((m) => m.openMap(mapHost, D, { anomColors: ANOM, cssColor, peak: peakIndex(D.anom) }))
        .then((ctl) => {
          document.getElementById("hero-poster").hidden = true;
          status.textContent = "";
          explore.textContent = "Reset the view";
          explore.disabled = false;
          fly.disabled = false;
          return ctl;
        })
        .catch((err) => {
          console.info("3D map not available:", err && err.message);
          mapHost.hidden = true;
          status.textContent = "The 3D map needs WebGL 2, so here is a still of it.";
          explore.disabled = true;
          fly.disabled = true;
          ready = Promise.reject(err);
          ready.catch(() => {});
          return null;
        });
    }
    return ready;
  };
  explore.addEventListener("click", async () => {
    const opened = mapHost.dataset.state === "ready";
    const ctl = await open();
    if (ctl && opened) ctl.reset();
    else if (ctl) ctl.focus();
  });
  fly.addEventListener("click", async () => {
    const ctl = await open();
    if (!ctl) return;
    if (fly.getAttribute("aria-pressed") === "true") return ctl.stop();
    fly.setAttribute("aria-pressed", "true");
    fly.textContent = "Stop";
    await ctl.fly();
    fly.setAttribute("aria-pressed", "false");
    fly.textContent = "Fly along the coast";
  });
}

// ---------------------------------------------------------------- start
DATA.then((D) => {
  const peak = peakIndex(D.anom);
  const peakLand = peakIndex(D.anomLand);
  hero(D);

  // Step 2
  const barHost = document.getElementById("bars");
  responsive(barHost, bars(barHost, document.getElementById("bars-table"), D));

  // Step 3: the finding
  document.getElementById("legend-finding").append(anomLegend());
  new GridMap(document.getElementById("map-finding"), D, {
    layers: [{ value: (k) => D.anom[k], scale: () => ANOM, hatch: true, tip: anomTip(D, D.anom) }],
    ring: { k: peak, label: fmtPpb(D.anom[peak]) },
  });

  // Step 4: terrain
  const scHost = document.getElementById("scatter");
  responsive(scHost, scatter(scHost, document.getElementById("scatter-legend"), document.getElementById("scatter-toggle"), D));

  // Step 5: coastline (full map left, land-only right)
  document.getElementById("legend-swipe").append(anomLegend());
  const swipe = new GridMap(document.getElementById("map-swipe"), D, {
    layers: [
      { value: (k) => D.anom[k], scale: () => ANOM, hatch: true, tip: anomTip(D, D.anom, "Full map") },
      { value: (k) => D.anomLand[k], scale: () => ANOM, hatch: true, tip: anomTip(D, D.anomLand, "Land-only map") },
    ],
    ring: { k: peakLand === peak ? peak : peakLand, label: null },
    sides: [`Full map: peak ${fmtPpb(D.anom[peak])}`, `Land only: ${fmtPpb(D.anomLand[peakLand])}`],
  });
  const range = document.getElementById("swipe-range");
  range.addEventListener("input", () => {
    const p = +range.value / 100;
    swipe.setSplit(p);
    range.setAttribute("aria-valuetext", p === 0 ? "All land-only map" : p === 1 ? "All full map" : `Divider at ${range.value}%`);
  });

  // Step 6: blind spots
  let cover = false;
  const coverLegend = document.getElementById("legend-cover");
  const coverMap = new GridMap(document.getElementById("map-cover"), D, {
    layers: [
      {
        value: (k) => (cover ? D.n[k] : D.anom[k]),
        scale: () => (cover ? COVER : ANOM),
        get hatch() {
          return !cover;
        },
        tip: (k) => (cover ? coverTip(D)(k) : anomTip(D, D.anom)(k)),
      },
    ],
    strip: true,
  });
  const coverBtn = document.getElementById("cover-toggle");
  const setCover = (on) => {
    cover = on;
    coverBtn.setAttribute("aria-pressed", String(on));
    coverLegend.replaceChildren(on ? V.legend({ title: COVER.title, colors: COVER.colors, ticks: COVER.ticks }) : anomLegend());
    coverMap.draw();
  };
  coverBtn.addEventListener("click", () => setCover(!cover));
  setCover(false);

  // Step 8
  const stHost = document.getElementById("steps");
  responsive(stHost, annualSteps(stHost, document.getElementById("steps-legend"), document.getElementById("steps-table"), D));
}).catch((err) => {
  console.error(err);
  for (const id of ["bars", "map-finding", "scatter", "map-swipe", "map-cover", "steps"]) {
    const host = document.getElementById(id);
    if (host) host.replaceChildren(V.el("p", { class: "m-placeholder", text: "The data for this figure could not be loaded." }));
  }
});
