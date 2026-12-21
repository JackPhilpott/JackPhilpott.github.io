// The hero: people from Sudan living in each host country at the year's end, 2022 to 2025, as
// deck.gl arcs over Natural Earth outlines (decisions B17, B19, B22). Every arc is a year-end
// stock, so the play button moves between year-ends and the caption says so. The frame is fixed to
// Africa, the Middle East and southern Europe; hosts beyond it are stubs to the edge plus one note.
// Chad's arc sits on top in full orange, the rest are muted until hovered. Labels are placed each
// frame so that none sits on an arc, a circle or another label (B24). If deck.gl does not load, the
// table of the same numbers stands in.
import { V, el, html, button, num, signed, dec, load, rgb, unhcrLine, plainLine, source, table, MEASURE, params } from "./common.js";

const YEAR_MS = 1600;
const BBOX = [-18, -35, 56, 46]; // lon0, lat0, lon1, lat1: the frame
const LABELS = 4; // largest non-featured hosts labelled, besides Sudan and Chad (2 on a narrow frame)
const RINGS = [0, 12, 24, 36, 48, 60]; // extra distance a label may step out from its circle, with a leader line
const FONT = '"Source Sans 3", "Segoe UI", Arial, sans-serif';
const ARC_HEIGHT = 0.9;
const ARC_TILT = 35;

export async function mountArcs(root, opts = {}) {
  const o = { base: "./", ...opts };
  const [A, G] = await Promise.all([load(`${o.base}data/arcs.json`), load(`${o.base}data/countries.json`)]);
  const { years, origin } = A.meta;
  const hosts = A.hosts;
  const byYear = new Map(years.map((y) => [y, A.rows.filter((r) => r.year === y)]));
  const byHost = new Map();
  for (const r of A.rows) byHost.set(`${r.coa}:${r.year}`, r);
  const maxV = Math.max(...A.rows.map((r) => r.v));
  const maxPer = Math.max(...A.rows.map((r) => r.per1000 ?? 0));
  const inFrame = (h) => h.lon >= BBOX[0] && h.lon <= BBOX[2] && h.lat >= BBOX[1] && h.lat <= BBOX[3];
  // where a ray from Sudan towards a host beyond the frame meets the frame's edge
  const edgePoint = (h) => {
    const dx = h.lon - origin.lon;
    const dy = h.lat - origin.lat;
    let t = Infinity;
    if (dx > 0) t = Math.min(t, (BBOX[2] - origin.lon) / dx);
    if (dx < 0) t = Math.min(t, (BBOX[0] - origin.lon) / dx);
    if (dy > 0) t = Math.min(t, (BBOX[3] - origin.lat) / dy);
    if (dy < 0) t = Math.min(t, (BBOX[1] - origin.lat) / dy);
    return [origin.lon + dx * t * 0.985, origin.lat + dy * t * 0.985];
  };
  for (const [iso, h] of Object.entries(hosts)) {
    h.iso = iso;
    h.inFrame = inFrame(h);
    h.target = h.inFrame ? [h.lon, h.lat] : edgePoint(h);
  }
  const askedYear = Number(params.get("year"));
  let year = years.includes(askedYear) ? askedYear : years[years.length - 1];
  let t = year; // fractional while animating
  let playing = false;
  let raf = 0;
  let hovered = null;
  root.classList.add("jpv", "viz-arcs");

  // controls
  const controls = el("div", "controls");
  const play = button("Play", false);
  play.setAttribute("aria-label", "Play the years");
  const label = el("label", null, "Year ");
  const range = el("input");
  range.type = "range";
  range.min = String(years[0]);
  range.max = String(years[years.length - 1]);
  range.step = "1";
  range.value = String(year);
  label.append(range);
  const out = el("output", "readout");
  const tableBtn = button("Table", false);
  controls.append(play, label, out, tableBtn);
  root.append(controls);
  const stat = el("p", "stat");
  root.append(stat);

  // the frame
  const fig = el("div", "figwrap");
  const frame = el("div", "deck-frame");
  frame.setAttribute("role", "img");
  const mark = html("div", "yearmark", "");
  mark.setAttribute("aria-hidden", "true");
  const beyond = html("div", "beyond", "");
  beyond.setAttribute("aria-hidden", "true");
  fig.append(frame, mark, beyond);
  root.append(fig);
  const key = html(
    "div",
    "scalebar",
    `<span class="viz-key"><span class="key-arc featured"></span> Chad</span>` +
      `<span class="viz-key"><span class="key-arc"></span> other hosts, width: people (${MEASURE}); hover for the numbers</span>` +
      `<span class="viz-key"><span class="key-circle" style="width:14px;height:14px"></span> per 1,000 residents of the host</span>` +
      `<span class="viz-key"><span class="tag stock">year-end stock, not a route</span></span>`
  );
  root.append(key);
  const wrap = el("div", "tablewrap");
  wrap.hidden = true;
  root.append(wrap);
  source(root, [unhcrLine(A.meta.sources.unhcr), plainLine(A.meta.sources.population), `Arcs show hosts with ${num(A.meta.min_shown)} or more in any year; hosts beyond the frame end at its edge and are summed in the corner note; the table lists them all.`]);

  const rowsAt = (y) => byYear.get(y) ?? [];
  const chad = (y) => byHost.get(`TCD:${y}`);
  const beyondAt = (y) => rowsAt(y).filter((r) => !hosts[r.coa].inFrame);
  function describe(y) {
    const c = chad(y);
    return `End of ${y}: ${num(A.totals[y])} Sudanese ${MEASURE} abroad, ${num(c?.v)} of them in Chad (${dec(c?.per1000)} per 1,000 Chadians).`;
  }
  function buildTable(y) {
    const rows = rowsAt(y)
      .slice()
      .sort((a, b) => b.v - a.v)
      .map((r) => [hosts[r.coa]?.name ?? r.coa, num(r.v), num(r.r), signed(r.v - (r.prev ?? 0)), dec(r.per1000), hosts[r.coa].inFrame ? "" : "beyond the frame"]);
    return table(`People from Sudan by host country, end of ${y}: ${MEASURE}, refugees alone, change from the end of ${y - 1}, and per 1,000 residents of the host (UNHCR; World Bank population).`, ["Host", { label: "People", n: true }, { label: "Refugees alone", n: true }, { label: `Change from ${y - 1}`, n: true }, { label: "Per 1,000 residents", n: true }, { label: "On the map" }], rows);
  }
  tableBtn.addEventListener("click", () => {
    const show = wrap.hidden;
    wrap.hidden = !show;
    tableBtn.setAttribute("aria-pressed", String(show));
    if (show) wrap.replaceChildren(buildTable(year));
  });

  // deck.gl
  let deckgl = null;
  const hasDeck = typeof window.deck?.Deck === "function";
  if (!hasDeck) {
    frame.replaceWith(html("div", "notice", "The map library (deck.gl, loaded from a CDN) did not load, so here are the same numbers as a table."));
    mark.remove();
    beyond.remove();
    wrap.hidden = false;
    wrap.replaceChildren(buildTable(year));
    tableBtn.setAttribute("aria-pressed", "true");
    play.disabled = true;
  }
  const lerp = (a, b, f) => a + (b - a) * f;
  function frameRows(tt) {
    const y0 = Math.floor(tt);
    const y1 = Math.min(years[years.length - 1], y0 + 1);
    const f = tt - y0;
    return Object.values(hosts).map((host) => {
      const a = byHost.get(`${host.iso}:${y0}`);
      const b = byHost.get(`${host.iso}:${y1}`);
      const v = lerp(a?.v ?? 0, b?.v ?? 0, f);
      const per = lerp(a?.per1000 ?? 0, b?.per1000 ?? 0, f);
      return { iso: host.iso, host, v, per, row: f < 0.5 ? a : b, year: f < 0.5 ? y0 : y1 };
    });
  }
  const width = (v) => 1 + 15 * Math.sqrt(v / maxV);
  const radius = (per) => 3 + 26 * Math.sqrt(per / maxPer);
  const tilt = (d) => (d.host.featured || d.host.lon < origin.lon ? ARC_TILT : -ARC_TILT); // seen from above, a tilted arc still bows
  const frameSize = () => [frame.clientWidth || 800, frame.clientHeight || 500];
  function view() {
    const [w, h] = frameSize();
    const vp = new deck.WebMercatorViewport({ width: w, height: h });
    const { longitude, latitude, zoom } = vp.fitBounds([[BBOX[0], BBOX[1]], [BBOX[2], BBOX[3]]], { padding: 6 });
    return { longitude, latitude, zoom, pitch: 0, bearing: 0 };
  }

  // Label placement. Each label tries the side written down for it, then the other seven, first
  // close to its circle and then further out with a leader line, and keeps the place it had while
  // that place stays clear, so labels do not jump during play. A label that is clear nowhere takes
  // the place with the least in its way. The arcs are traced in pixels with the
  // same curve as deck.gl's ArcLayer: a paraboloid of height ARC_HEIGHT, tilted by ARC_TILT degrees,
  // which at pitch 0 bows sideways by height × sin(tilt).
  const LABEL_SIDE = { SDN: "below", TCD: "left", SSD: "below", LBY: "above", EGY: "right", ETH: "right", UGA: "below", CAF: "left", KEN: "right", FRA: "above", GRC: "above", ISR: "right", JOR: "right" };
  const SIDES = ["above", "below", "left", "right", "above-left", "above-right", "below-left", "below-right"];
  const kept = new Map(); // iso -> the place (side and ring) it had last frame
  const measure = document.createElement("canvas").getContext("2d");
  const textWidth = (text, size) => {
    measure.font = `600 ${size}px ${FONT}`;
    return measure.measureText(text).width;
  };
  const labelSize = (d) => (d.iso === origin.iso3 || d.host.featured ? 14 : 12);
  const sideOffset = (side, r) => {
    const dx = r + 6;
    const dy = r + 10;
    const dd = (r + 8) * 0.8;
    return { above: [0, -dy], below: [0, dy], left: [-dx, 0], right: [dx, 0], "above-left": [-dd, -dd], "above-right": [dd, -dd], "below-left": [-dd, dd], "below-right": [dd, dd] }[side];
  };
  const sideAnchor = (side) => (side.endsWith("left") ? "end" : side.endsWith("right") ? "start" : "middle");
  const arcPoints = (S, T, tiltDeg, n = 24) => {
    const dx = T[0] - S[0];
    const dy = T[1] - S[1];
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const sinT = Math.sin((tiltDeg * Math.PI) / 180);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const r = i / n;
      const h = ARC_HEIGHT * d * Math.sqrt(r * (1 - r)) * sinT;
      pts.push([S[0] + ux * r * d + uy * h, S[1] + uy * r * d - ux * h]); // (uy, -ux): left of travel, pixel y down
    }
    return pts;
  };
  // Liang-Barsky: does the segment a-b cross the box?
  function segHits(ax, ay, bx, by, box) {
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dy = by - ay;
    for (const [p, q] of [[-dx, ax - box.x0], [dx, box.x1 - ax], [-dy, ay - box.y0], [dy, box.y1 - ay]]) {
      if (p === 0) {
        if (q < 0) return false;
        continue;
      }
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
    return t0 <= t1;
  }
  const polyHits = (poly, box) => {
    const m = poly.w / 2 + 1;
    const b = { x0: box.x0 - m, y0: box.y0 - m, x1: box.x1 + m, y1: box.y1 + m };
    for (let i = 1; i < poly.pts.length; i++) if (segHits(poly.pts[i - 1][0], poly.pts[i - 1][1], poly.pts[i][0], poly.pts[i][1], b)) return true;
    return false;
  };
  const circleHits = (c, box) => {
    const nx = Math.max(box.x0, Math.min(c.x, box.x1));
    const ny = Math.max(box.y0, Math.min(c.y, box.y1));
    return Math.hypot(c.x - nx, c.y - ny) < c.r + 1;
  };
  const rectHits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  function placeLabels(items, data, inside) {
    const [W, H] = frameSize();
    const vp = new deck.WebMercatorViewport({ width: W, height: H, ...view() });
    const S = vp.project([origin.lon, origin.lat]);
    const polys = data.filter((d) => d.v > 0).map((d) => ({ iso: d.iso, pts: arcPoints(S, vp.project(d.host.target), tilt(d)), w: width(d.v) * (d.host.featured ? 1.4 : 1) }));
    const circles = inside.map((d) => {
      const [x, y] = vp.project([d.host.lon, d.host.lat]);
      return { iso: d.iso, x, y, r: radius(d.per) };
    });
    const boxes = [];
    const placed = new Map();
    const leaders = [];
    const sides = (d) => [LABEL_SIDE[d.iso] || "above", ...SIDES].filter((x, i, a) => a.indexOf(x) === i);
    for (const d of items) {
      const [px, py] = vp.project([d.host.lon, d.host.lat]);
      const size = labelSize(d);
      const w = textWidth(d.host.name, size) + 6;
      const h = size * 1.2 + 2;
      const r = d.iso === origin.iso3 ? 6 : radius(d.per);
      const tries = RINGS.flatMap((ring) => sides(d).map((side) => ({ side, ring })));
      if (kept.has(d.iso)) tries.unshift(kept.get(d.iso));
      let best = null;
      for (const { side, ring } of tries) {
        const [ox, oy] = sideOffset(side, r + ring);
        const anchor = sideAnchor(side);
        const x0 = anchor === "middle" ? px + ox - w / 2 : anchor === "start" ? px + ox : px + ox - w;
        const box = { x0, y0: py + oy - h / 2, x1: x0 + w, y1: py + oy + h / 2 };
        let pen = 0;
        const hits = [];
        for (const poly of polys) if (polyHits(poly, box)) (pen += 1), hits.push(`arc ${poly.iso}`);
        for (const c of circles) if (c.iso !== d.iso && circleHits(c, box)) (pen += 1), hits.push(`circle ${c.iso}`);
        for (const b of boxes) if (rectHits(b, box)) (pen += 3), hits.push("label");
        if (box.x0 < 2 || box.y0 < 2 || box.x1 > W - 2 || box.y1 > H - 2) (pen += 5), hits.push("edge");
        if (!best || pen < best.pen) best = { side, ring, pen, hits, box, offset: [ox, oy], anchor };
        if (pen === 0) break;
      }
      kept.set(d.iso, { side: best.side, ring: best.ring });
      boxes.push(best.box);
      placed.set(d.iso, best);
      if (best.ring > 0 && d.iso !== origin.iso3) {
        // a leader from the circle's edge to the nearest point of the label box
        const nx = Math.max(best.box.x0, Math.min(px, best.box.x1));
        const ny = Math.max(best.box.y0, Math.min(py, best.box.y1));
        const len = Math.hypot(nx - px, ny - py) || 1;
        const sx = px + ((nx - px) / len) * r;
        const sy = py + ((ny - py) / len) * r;
        leaders.push({ iso: d.iso, from: vp.unproject([sx, sy]), to: vp.unproject([nx, ny]) });
      }
    }
    root.labelReport = { t, labels: [...placed].map(([iso, b]) => ({ iso, side: b.side, ring: b.ring, inTheWay: b.hits })) };
    return { placed, leaders };
  }
  function layers(tt) {
    const data = frameRows(tt);
    const theme = V.isDark() ? "dark" : "light";
    const src = [origin.lon, origin.lat];
    const featured = data.filter((d) => d.host.featured);
    const others = data.filter((d) => !d.host.featured);
    const inside = data.filter((d) => d.host.inFrame);
    const muted = rgb("cat-1", V.isDark() ? 110 : 90);
    const bright = rgb("cat-1", 255);
    const nLabels = frameSize()[0] < 560 ? 2 : LABELS;
    const labelled = new Set([origin.iso3, ...featured.map((d) => d.iso), ...others.filter((d) => d.host.inFrame).sort((a, b) => b.v - a.v).slice(0, nLabels).map((d) => d.iso)]);
    const labelItems = [{ iso: origin.iso3, host: origin, v: Infinity, per: 0 }, ...inside.filter((d) => labelled.has(d.iso)).sort((a, b) => b.v - a.v)];
    const { placed, leaders } = placeLabels(labelItems, data, inside);
    return [
      new deck.GeoJsonLayer({
        id: "countries",
        data: G,
        filled: true,
        stroked: true,
        getFillColor: (f) => (f.properties.iso3 === origin.iso3 ? rgb("faded") : rgb("nodata")),
        getLineColor: rgb("axis"),
        lineWidthMinPixels: 0.7,
        lineWidthMaxPixels: 1,
        pickable: false,
        updateTriggers: { getFillColor: theme, getLineColor: theme },
      }),
      new deck.ScatterplotLayer({
        id: "hosts",
        data: inside,
        getPosition: (d) => [d.host.lon, d.host.lat],
        getRadius: (d) => radius(d.per),
        radiusUnits: "pixels",
        stroked: true,
        filled: true,
        getFillColor: (d) => (d.host.featured ? rgb("highlight", 28) : rgb("cat-1", 22)),
        getLineColor: (d) => (d.host.featured ? rgb("highlight", 230) : rgb("cat-1", 170)),
        lineWidthMinPixels: 1.2,
        pickable: true,
        updateTriggers: { getRadius: tt, getFillColor: theme, getLineColor: theme },
      }),
      new deck.ArcLayer({
        id: "arcs",
        data: others,
        getSourcePosition: () => src,
        getTargetPosition: (d) => d.host.target,
        getSourceColor: (d) => (d.iso === hovered ? bright : muted),
        getTargetColor: (d) => (d.iso === hovered ? bright : muted),
        getWidth: (d) => width(d.v) + (d.iso === hovered ? 1.5 : 0),
        widthUnits: "pixels",
        widthMinPixels: 1,
        getHeight: ARC_HEIGHT,
        getTilt: (d) => tilt(d),
        pickable: true,
        onHover: (info) => {
          const iso = info.object?.iso ?? null;
          if (iso !== hovered) {
            hovered = iso;
            deckgl.setProps({ layers: layers(t) });
          }
        },
        updateTriggers: { getWidth: [tt, hovered], getSourceColor: [theme, hovered], getTargetColor: [theme, hovered] },
      }),
      new deck.ArcLayer({
        id: "featured",
        data: featured,
        getSourcePosition: () => src,
        getTargetPosition: (d) => d.host.target,
        getSourceColor: rgb("highlight", 255),
        getTargetColor: rgb("highlight", 255),
        getWidth: (d) => width(d.v) * 1.4,
        widthUnits: "pixels",
        widthMinPixels: 2,
        getHeight: ARC_HEIGHT,
        getTilt: (d) => tilt(d),
        pickable: true,
        updateTriggers: { getWidth: tt, getSourceColor: theme, getTargetColor: theme },
      }),
      new deck.LineLayer({
        id: "leaders",
        data: leaders,
        getSourcePosition: (d) => d.from,
        getTargetPosition: (d) => d.to,
        getColor: rgb("ink-2"),
        getWidth: 1,
        widthUnits: "pixels",
        pickable: false,
        updateTriggers: { getColor: theme },
      }),
      new deck.TextLayer({
        id: "labels",
        data: labelItems,
        getPosition: (d) => [d.host.lon, d.host.lat],
        getText: (d) => d.host.name,
        getSize: (d) => labelSize(d),
        getColor: rgb("ink"),
        getPixelOffset: (d) => placed.get(d.iso).offset,
        fontFamily: FONT,
        fontWeight: 600,
        fontSettings: { sdf: false },
        characterSet: "auto",
        background: true,
        getBackgroundColor: rgb("surface", 235),
        backgroundPadding: [3, 1, 3, 1],
        getTextAnchor: (d) => placed.get(d.iso).anchor,
        getAlignmentBaseline: "center",
        pickable: false,
        updateTriggers: { getColor: theme, getBackgroundColor: theme, getPixelOffset: tt, getSize: 1, getTextAnchor: tt },
      }),
    ];
  }
  function tooltip({ object }) {
    if (!object || !object.row) return null;
    const r = object.row;
    const y = object.year;
    const where = object.host.inFrame ? "" : " (beyond the frame)";
    return {
      html: `<b>Sudan → ${object.host.name}${where}</b><br>End of ${y}: ${num(r.v)} ${MEASURE} (${num(r.r)} refugees)<br>Change from end of ${y - 1}: ${signed(r.v - (r.prev ?? 0))}<br>${dec(r.per1000)} per 1,000 residents of ${object.host.name}<small>UNHCR Refugee Population Statistics Database; World Bank population</small>`,
      style: {},
    };
  }
  if (hasDeck) {
    deckgl = new deck.Deck({
      parent: frame,
      viewState: view(),
      controller: false,
      layers: layers(t),
      getTooltip: tooltip,
      getCursor: ({ isHovering }) => (isHovering ? "pointer" : "default"),
      onError: (e) => console.warn("deck.gl", e),
    });
    new ResizeObserver(() => deckgl.setProps({ viewState: view() })).observe(frame);
    V.onThemeChange(() => deckgl.setProps({ layers: layers(t) }));
  }

  function render() {
    const y = Math.round(t);
    if (y !== year) {
      year = y;
      if (!wrap.hidden) wrap.replaceChildren(buildTable(year));
    }
    range.value = String(year);
    out.textContent = `end of ${year}`;
    stat.innerHTML = describe(year).replace(/^End of (\d+): ([\d,]+)/, "End of $1: <b>$2</b>");
    const far = beyondAt(year);
    const farPeople = far.reduce((a, r) => a + r.v, 0);
    beyond.textContent = far.length ? `Beyond the frame: ${far.length} ${far.length === 1 ? "country" : "countries"}, ${num(farPeople)} people` : "";
    frame.setAttribute("aria-label", `Map of arcs from Sudan to its host countries. ${describe(year)} ${far.length} hosts lie beyond the frame with ${num(farPeople)} people. The table under the Table button lists every host.`);
    mark.innerHTML = `${year}<small>year-end stocks</small>`;
    if (deckgl) deckgl.setProps({ layers: layers(t) });
  }
  function stop() {
    playing = false;
    cancelAnimationFrame(raf);
    play.textContent = "Play";
    play.setAttribute("aria-pressed", "false");
  }
  function setYear(y, { animate = false } = {}) {
    stop();
    const target = Math.max(years[0], Math.min(years[years.length - 1], Math.round(y)));
    if (!animate || V.reducedMotion()) {
      t = target;
      render();
      return;
    }
    const from = t;
    const t0 = performance.now();
    const dur = Math.abs(target - from) * YEAR_MS * 0.6;
    const step = (now) => {
      const f = Math.min(1, (now - t0) / dur);
      t = lerp(from, target, f);
      render();
      if (f < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  function start() {
    if (Math.round(t) >= years[years.length - 1]) t = years[0];
    playing = true;
    play.textContent = "Pause";
    play.setAttribute("aria-pressed", "true");
    if (V.reducedMotion()) {
      const tick = () => {
        if (!playing) return;
        t = Math.round(t) + 1;
        render();
        if (t >= years[years.length - 1]) stop();
        else timer = setTimeout(tick, YEAR_MS);
      };
      let timer = setTimeout(tick, YEAR_MS);
      return;
    }
    let last = performance.now();
    const step = (now) => {
      if (!playing) return;
      t = Math.min(years[years.length - 1], t + (now - last) / YEAR_MS);
      last = now;
      render();
      if (t >= years[years.length - 1]) stop();
      else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  play.addEventListener("click", () => (playing ? stop() : start()));
  range.addEventListener("input", () => setYear(+range.value));
  render();
  return { setYear, start, stop, get year() { return year; } };
}
