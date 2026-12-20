// Burkina Faso turns south, and sideways: people from Burkina Faso by host country at each
// year's end, 2021 to 2025, as small multiples on one shared scale (H1).
import { V, el, html, svgEl, svgText, num, compact, dec, load, unhcrLine, source, table, tableToggle } from "./common.js";

export async function mountBurkina(root, opts = {}) {
  const o = { base: "./", ...opts };
  const B = await load(`${o.base}data/burkina.json`);
  const hostsMeta = B.meta.hosts;
  const order = Object.keys(hostsMeta);
  const years = B.rows.map((r) => r.year);
  const max = Math.max(...B.rows.flatMap((r) => order.map((h) => r[h])));
  root.classList.add("jpv", "viz-burkina");
  const controls = el("div", "controls");
  root.append(controls);
  const first = B.rows[0];
  const last = B.rows[B.rows.length - 1];
  const coastal = (r) => order.filter((h) => hostsMeta[h].coastal).reduce((a, h) => a + r[h], 0);
  const stat = html(
    "p",
    "stat",
    `People from Burkina Faso abroad: <b>${num(first.total)}</b> at the end of ${first.year}, <b>${num(last.total)}</b> at the end of ${last.year}. In the four coastal states: ${num(coastal(first))} (${dec((100 * coastal(first)) / first.total, 0)}% of them) then ${num(coastal(last))} (${dec((100 * coastal(last)) / last.total, 0)}%). In Mali: ${num(first.MLI)} then ${num(last.MLI)}.`
  );
  root.append(stat);
  const grid = el("div", "multiples");
  grid.setAttribute("role", "img");
  grid.setAttribute("aria-label", `Six small charts, ${years[0]} to ${years[years.length - 1]}, one scale: ` + order.map((h) => `${hostsMeta[h].name} ${num(first[h])} to ${num(last[h])}`).join("; ") + ".");
  const W = 120;
  const H = 64;
  const x = (i) => (i * W) / (years.length - 1);
  const y = (v) => H - (v / max) * H;
  for (const h of order) {
    const box = el("div", `multiple${hostsMeta[h].coastal ? " coastal" : ""}`);
    box.append(html("div", "name", `<span>${hostsMeta[h].name}</span><small>${hostsMeta[h].coastal ? "coast" : "inland"}</small>`));
    const svg = svgEl("svg", { viewBox: `-2 -14 ${W + 44} ${H + 30}`, "aria-hidden": "true" });
    svg.append(svgEl("line", { x1: 0, x2: W, y1: H, y2: H, class: "axis" }));
    const pts = B.rows.map((r, i) => `${x(i)},${y(r[h])}`);
    const color = h === "MLI" ? V.highlight : hostsMeta[h].coastal ? V.cat[0] : V.ink2;
    svg.append(svgEl("path", { d: `M0,${H} L${pts.join(" L")} L${W},${H} Z`, fill: color, "fill-opacity": 0.18 }));
    svg.append(svgEl("path", { d: `M${pts.join(" L")}`, fill: "none", stroke: color, "stroke-width": 2.2, "stroke-linejoin": "round" }));
    svg.append(svgEl("circle", { cx: W, cy: y(last[h]), r: 3, fill: color }));
    svg.append(svgText({ x: W + 6, y: y(last[h]) + 4, class: "mono" }, compact(last[h])));
    svg.append(svgText({ x: 0, y: H + 13, class: "mono" }, String(years[0])));
    svg.append(svgText({ x: W, y: H + 13, class: "mono", "text-anchor": "end" }, String(years[years.length - 1])));
    box.append(svg);
    grid.append(box);
  }
  root.append(grid);
  const side = B.sideways;
  const mm = side.filter((s) => s.coo === "MLI");
  const note = html(
    "p",
    "stat",
    `Sideways too: Malians in Mauritania went from ${num(mm[0].v)} (${mm[0].year}) to ${num(mm[mm.length - 1].v)} (${mm[mm.length - 1].year}).`
  );
  root.append(note);
  tableToggle(root, controls, () =>
    table(
      `People from Burkina Faso (refugees and asylum-seekers) by host country at the year's end (UNHCR).`,
      ["Year", ...order.map((h) => ({ label: hostsMeta[h].name, n: true })), { label: "Elsewhere", n: true }, { label: "Total", n: true }],
      B.rows.map((r) => [String(r.year), ...order.map((h) => num(r[h])), num(r.other), num(r.total)])
    )
  );
  source(root, [unhcrLine(B.meta.sources.unhcr), "Most people from Burkina Faso in the coastal states are asylum-seekers, which is why the measure counts both."]);
  return {};
}
