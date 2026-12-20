// Shared helpers for the visuals in case_study/viz/. Each visual is a module that builds itself
// inside a container: mountArcs, mountHidden, mountBurkina, mountLakeChad, mountAssociation,
// mountTimeline, mountReturns. Colours come from the house style (../style/jp-viz.js); every
// number comes from the JSON that scripts/build_visual_data.py wrote.
import * as V from "../../../styles/viz/jp-viz.js";

export { V };
export const SVG = "http://www.w3.org/2000/svg";
export const svgEl = (tag, attrs = {}) => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};
export const svgText = (attrs, content) => {
  const t = svgEl("text", attrs);
  t.textContent = content;
  return t;
};
export const el = (tag, className, content) => {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (content !== undefined) n.textContent = content;
  return n;
};
export const html = (tag, className, markup) => {
  const n = el(tag, className);
  n.innerHTML = markup;
  return n;
};
export const button = (label, pressed = null) => {
  const b = el("button", null, label);
  b.type = "button";
  if (pressed !== null) b.setAttribute("aria-pressed", String(pressed));
  return b;
};
export const num = (x) => (x == null || Number.isNaN(x) ? "–" : Math.round(x).toLocaleString("en-GB"));
export const signed = (x) =>
  x == null || Number.isNaN(x) ? "–" : `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(Math.round(x)).toLocaleString("en-GB")}`;
export const compact = (x) => {
  if (x == null) return "–";
  const a = Math.abs(x);
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M` : a >= 1e3 ? `${Math.round(a / 1e3)}k` : String(Math.round(a));
  return (x < 0 ? "−" : "") + s;
};
export const dec = (x, d = 1) => (x == null ? "–" : x.toFixed(d));
export const params = new URLSearchParams(location.search);

const cache = new Map();
export function load(url) {
  if (!cache.has(url)) {
    cache.set(
      url,
      fetch(url).then((r) => {
        if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
        return r.json();
      })
    );
  }
  return cache.get(url);
}

// The house colours as numbers, for deck.gl: read from the CSS variables on <body> at call time.
export const cssVar = (name) => getComputedStyle(document.body).getPropertyValue(`--viz-${name}`).trim();
export function rgb(name, alpha = 255) {
  let h = cssVar(name);
  if (h.startsWith("var(")) h = cssVar(h.slice(10, -1));
  if (h.length === 4) h = `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`;
  const v = parseInt(h.slice(1, 7), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255, alpha];
}

// Source lines. UNHCR's credit and terms-of-use link go together wherever its data is linked (B14);
// IDMC's licence line goes on every chart that uses its data (B13).
export const MEASURE = "refugees and asylum-seekers";
export const unhcrLine = (s) =>
  `<a href="${s.url}">${s.credit}</a> (<a href="${s.terms}">terms of use</a>; ${s.licence}): year-end stocks of ${MEASURE}.`;
export const idmcLine = (s) => `<a href="${s.url}">${s.credit}</a>, ${s.licence}.`;
export const plainLine = (s) => `<a href="${s.url}">${s.credit}</a> (${s.licence}).`;
export function source(root, lines) {
  root.append(html("p", "source", `Source: ${lines.join(" ")}`));
}

// A table shown on request: the text alternative every chart carries.
export function tableToggle(root, controls, build, { label = "Table" } = {}) {
  const wrap = el("div", "tablewrap");
  wrap.hidden = true;
  const btn = button(label, false);
  btn.addEventListener("click", () => {
    const show = wrap.hidden;
    if (show && !wrap.firstChild) wrap.append(build());
    wrap.hidden = !show;
    btn.setAttribute("aria-pressed", String(show));
  });
  controls.append(btn);
  root.append(wrap);
  return { wrap, btn, refresh: () => wrap.firstChild && wrap.replaceChildren(build()) };
}
export function table(caption, head, rows) {
  const t = el("table");
  t.append(el("caption", null, caption));
  const tr = el("tr");
  for (const h of head) {
    const th = el("th", h.n ? "n" : null, h.label ?? h);
    th.scope = "col";
    tr.append(th);
  }
  const thead = el("thead");
  thead.append(tr);
  t.append(thead);
  const body = el("tbody");
  for (const r of rows) {
    const row = el("tr");
    r.forEach((c, i) => row.append(el("td", head[i].n ? "n" : null, c)));
    body.append(row);
  }
  t.append(body);
  return t;
}
