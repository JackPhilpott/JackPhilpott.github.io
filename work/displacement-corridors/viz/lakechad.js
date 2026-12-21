// Lake Chad: Nigerians living in Niger, Cameroon and Chad at each year's end, 2014 to 2025 (H2).
import { V, el, html, svgEl, svgText, num, compact, load, unhcrLine, source, table, tableToggle } from "./common.js";

export async function mountLakeChad(root, opts = {}) {
  const o = { base: "./", ...opts };
  const L = await load(`${o.base}data/lakechad.json`);
  const hosts = L.meta.hosts;
  const order = ["NER", "CMR", "TCD"];
  const colors = { NER: V.cat[0], CMR: V.highlight, TCD: V.ink2 };
  root.classList.add("jpv", "viz-lakechad");
  const controls = el("div", "controls");
  root.append(controls);
  const years = L.series.NER.map((d) => d.year);
  const max = Math.max(...order.flatMap((h) => L.series[h].map((d) => d.v)));
  const top = Math.ceil(max / 50000) * 50000;
  const W = 640;
  const H = 260;
  const m = { l: 44, r: 92, t: 12, b: 28 };
  const x = (yr) => m.l + ((yr - years[0]) / (years[years.length - 1] - years[0])) * (W - m.l - m.r);
  const y = (v) => m.t + (1 - v / top) * (H - m.t - m.b);
  const end = (h) => L.series[h][L.series[h].length - 1];
  const at = (h, yr) => L.series[h].find((d) => d.year === yr)?.v;
  const stat = html(
    "p",
    "stat",
    `Nigerians in Niger: <b>${num(at("NER", 2020))}</b> (2020) to <b>${num(end("NER").v)}</b> (2025). In Cameroon: ${num(at("CMR", 2020))} to ${num(end("CMR").v)}. In Chad: ${num(at("TCD", 2020))} to ${num(end("TCD").v)}.`
  );
  root.append(stat);
  const svg = svgEl("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img" });
  svg.setAttribute("aria-label", `Line chart, ${years[0]} to ${years[years.length - 1]}. ` + order.map((h) => `${hosts[h]}: ${num(at(h, years[0]))} to ${num(end(h).v)}`).join("; ") + ".");
  for (let v = 0; v <= top; v += 50000) {
    svg.append(svgEl("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: v === 0 ? "axis" : "grid" }));
    svg.append(svgText({ x: m.l - 6, y: y(v) + 4, class: "mono", "text-anchor": "end" }, compact(v)));
  }
  for (const yr of years) if (yr % 2 === 0) svg.append(svgText({ x: x(yr), y: H - 8, class: "mono", "text-anchor": "middle" }, String(yr)));
  for (const h of order) {
    const pts = L.series[h].map((d) => `${x(d.year)},${y(d.v)}`).join(" L");
    svg.append(svgEl("path", { d: `M${pts}`, fill: "none", stroke: colors[h], "stroke-width": h === "TCD" ? 2 : 2.6, "stroke-linejoin": "round" }));
    const e = end(h);
    svg.append(svgEl("circle", { cx: x(e.year), cy: y(e.v), r: 3.5, fill: colors[h] }));
    const t = svgText({ x: x(e.year) + 8, y: y(e.v) + 4, "font-weight": 600 }, `${hosts[h]} ${compact(e.v)}`);
    t.setAttribute("fill", colors[h]);
    svg.append(t);
  }
  root.append(svg);
  tableToggle(root, controls, () =>
    table(
      "Nigerians (refugees and asylum-seekers) in Niger, Cameroon and Chad at each year's end (UNHCR).",
      ["Year", ...order.map((h) => ({ label: hosts[h], n: true }))],
      years.map((yr) => [String(yr), ...order.map((h) => num(at(h, yr)))])
    )
  );
  source(root, [unhcrLine(L.meta.sources.unhcr)]);
  return {};
}
