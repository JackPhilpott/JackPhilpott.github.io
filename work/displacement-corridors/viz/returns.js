// The same war, seen from the south: South Sudanese refugees who returned from Sudan each year,
// and Sudanese living in South Sudan at each year's end (UNHCR). Cross-link to the South Sudan backtest.
import { V, el, html, svgEl, svgText, num, compact, load, unhcrLine, source, table, tableToggle } from "./common.js";

export async function mountReturns(root, opts = {}) {
  const o = { base: "./", ...opts };
  const R = await load(`${o.base}data/returns.json`);
  const ret = R.returned_to_south_sudan;
  const stock = R.sudanese_in_south_sudan;
  root.classList.add("jpv", "viz-returns");
  const controls = el("div", "controls");
  root.append(controls);
  const peak = ret.reduce((a, b) => (b.v > a.v ? b : a));
  root.append(html("p", "stat", `<b>${num(peak.v)}</b> South Sudanese refugees returned from Sudan in ${peak.year}; Sudanese living in South Sudan went from ${num(stock[0].v)} (${stock[0].year}) to ${num(stock[stock.length - 1].v)} (${stock[stock.length - 1].year}).`));
  const W = 420;
  const H = 150;
  const m = { l: 8, r: 8, t: 22, b: 24 };
  const max = Math.max(...ret.map((d) => d.v), ...stock.map((d) => d.v));
  const bw = (W - m.l - m.r) / ret.length;
  const y = (v) => m.t + (1 - v / max) * (H - m.t - m.b);
  const svg = svgEl("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img" });
  svg.setAttribute("aria-label", `Bars: returned from Sudan ${ret.map((d) => `${d.year} ${num(d.v)}`).join(", ")}. Line: Sudanese in South Sudan ${stock.map((d) => `${d.year} ${num(d.v)}`).join(", ")}.`);
  svg.append(svgEl("line", { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), class: "axis" }));
  ret.forEach((d, i) => {
    const x0 = m.l + i * bw + bw * 0.18;
    svg.append(svgEl("rect", { x: x0, y: y(d.v), width: bw * 0.64, height: y(0) - y(d.v), fill: V.cat[0], rx: 2 }));
    svg.append(svgText({ x: x0 + bw * 0.32, y: y(d.v) - 5, class: "mono", "text-anchor": "middle" }, compact(d.v)));
    svg.append(svgText({ x: m.l + i * bw + bw / 2, y: H - 7, class: "mono", "text-anchor": "middle" }, String(d.year)));
  });
  const pts = stock.map((d, i) => `${m.l + i * bw + bw / 2},${y(d.v)}`).join(" L");
  svg.append(svgEl("path", { d: `M${pts}`, fill: "none", stroke: V.highlight, "stroke-width": 2.4, "stroke-linejoin": "round" }));
  stock.forEach((d, i) => svg.append(svgEl("circle", { cx: m.l + i * bw + bw / 2, cy: y(d.v), r: 3, fill: V.highlight })));
  root.append(svg);
  root.append(html("div", "legendrow", `<span class="viz-key"><span class="key-box" style="background:${V.cat[0]}"></span> South Sudanese refugees returned from Sudan in the year</span><span class="viz-key"><span class="key-line" style="background:${V.highlight}"></span> Sudanese in South Sudan at the year's end</span>`));
  tableToggle(root, controls, () =>
    table(
      "Returns to South Sudan from Sudan (UNHCR solutions) and Sudanese refugees and asylum-seekers in South Sudan at the year's end (UNHCR).",
      ["Year", { label: "Returned from Sudan", n: true }, { label: "Sudanese in South Sudan", n: true }],
      ret.map((d, i) => [String(d.year), num(d.v), num(stock[i]?.v)])
    )
  );
  source(root, [unhcrLine(R.meta.sources.unhcr), `IDMC on South Sudan: “${R.meta.idmc_note.text}” (${R.meta.idmc_note.source}; ${R.meta.idmc_note.licence}).`]);
  return {};
}
