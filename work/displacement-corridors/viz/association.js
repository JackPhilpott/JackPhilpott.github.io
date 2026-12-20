// The one statistical layer (B16): Spearman's rho between a country-year's change in people
// abroad and three measures, each with a 95% bootstrap interval. Labelled an association.
import { V, el, html, svgEl, svgText, dec, num, load, idmcLine, unhcrLine, plainLine, source, table, tableToggle } from "./common.js";

const ORDER = ["conflict_new", "deaths", "disaster_new"];
const COLOR = { conflict_new: V.highlight, deaths: V.cat[2], disaster_new: V.cat[4] };

export async function mountAssociation(root, opts = {}) {
  const o = { base: "./", ...opts };
  const S = await load(`${o.base}data/association.json`);
  root.classList.add("jpv", "viz-assoc");
  const controls = el("div", "controls");
  const tag = el("span", "tag stock", "association, not a cause");
  controls.append(tag);
  root.append(controls);
  const [y0, y1] = S.meta.years;
  const stat = html(
    "p",
    "stat",
    `Seven countries, ${y0} to ${y1}: how a year's change in people abroad ranks against the same year's new displacements inside and battle deaths. <b>rho</b> near 1 means the ranks move together; near 0, no pattern.`
  );
  root.append(stat);
  const W = 600;
  const x = (r) => ((r + 1) / 2) * W;
  const rows = el("div", "assoc");
  rows.setAttribute("role", "img");
  rows.setAttribute("aria-label", ORDER.map((k) => `${S.stats[k].label}: rho ${dec(S.stats[k].rho, 2)}, 95% interval ${dec(S.stats[k].lo, 2)} to ${dec(S.stats[k].hi, 2)}, ${S.stats[k].n} country-years`).join(". "));
  for (const k of ORDER) {
    const s = S.stats[k];
    const row = el("div", "assoc-row");
    row.append(html("div", "what", `${s.label}<small>rho ${dec(s.rho, 2)} (${dec(s.lo, 2)} to ${dec(s.hi, 2)}), n = ${s.n}</small>`));
    const svg = svgEl("svg", { viewBox: `0 0 ${W} 34`, preserveAspectRatio: "none", "aria-hidden": "true" });
    svg.append(svgEl("line", { x1: x(0), x2: x(0), y1: 0, y2: 34, class: "axis" }));
    svg.append(svgEl("line", { x1: x(s.lo), x2: x(s.hi), y1: 17, y2: 17, stroke: COLOR[k], "stroke-width": 6, "stroke-linecap": "round", opacity: 0.45 }));
    svg.append(svgEl("circle", { cx: x(s.rho), cy: 17, r: 7, fill: COLOR[k] }));
    row.append(svg);
    rows.append(row);
  }
  root.append(rows);
  const axis = el("div", "assoc-axis");
  axis.append(el("div", "what", ""));
  const ax = svgEl("svg", { viewBox: `0 0 ${W} 22`, preserveAspectRatio: "none", "aria-hidden": "true" });
  ax.append(svgEl("line", { x1: 0, x2: W, y1: 2, y2: 2, class: "axis" }));
  for (const r of [-1, -0.5, 0, 0.5, 1]) {
    ax.append(svgEl("line", { x1: x(r), x2: x(r), y1: 0, y2: 6, class: "axis" }));
    ax.append(svgText({ x: x(r), y: 19, class: "mono", "text-anchor": r === -1 ? "start" : r === 1 ? "end" : "middle" }, r === 0 ? "0" : dec(r, 1)));
  }
  axis.append(ax);
  root.append(axis);
  tableToggle(root, controls, () =>
    table(
      `Spearman rank correlation with the same country-year's change in people abroad (UNHCR), ${S.meta.countries ? Object.values(S.meta.countries).join(", ") : ""}, ${y0} to ${y1}; 95% percentile bootstrap interval from ${num(S.meta.method.n_boot)} resamples of the country-years.`,
      ["Measure", { label: "rho", n: true }, { label: "Lower", n: true }, { label: "Upper", n: true }, { label: "Country-years", n: true }],
      ORDER.map((k) => [S.stats[k].label, dec(S.stats[k].rho, 3), dec(S.stats[k].lo, 3), dec(S.stats[k].hi, 3), String(S.stats[k].n)])
    )
  );
  source(root, [idmcLine(S.meta.sources.idmc), plainLine(S.meta.sources.ucdp), unhcrLine(S.meta.sources.unhcr), `Interval: ${S.meta.method.interval}, ${num(S.meta.method.n_boot)} resamples. The three measures are counted by different organisations and definitions; this is a rank comparison, not a model.`]);
  return {};
}
