// The case-study page: mounts the visuals from viz/ and drives the paired bars from the scroll
// steps. closeread lays the steps out and switches which sticky is shown; this file only switches
// the mode of a visual as a step passes the middle of the screen, so the page needs no Observable
// runtime. Every number is a year-end stock or a published count; nothing here is a route (D7).
import * as V from "../../styles/viz/jp-viz.js";
import { mountArcs } from "./viz/arcs.js";
import { mountHidden } from "./viz/hidden.js";
import { mountBurkina } from "./viz/burkina.js";
import { mountLakeChad } from "./viz/lakechad.js";
import { mountAssociation } from "./viz/association.js";
import { mountTimeline } from "./viz/timeline.js";
import { mountReturns } from "./viz/returns.js";

const base = new URL("./", import.meta.url).href;
const byId = (id) => document.getElementById(id);
const mount = (id, fn, opts) => (byId(id) ? fn(byId(id), { base, ...opts }).catch((e) => fail(byId(id), e)) : Promise.resolve(null));
function fail(node, e) {
  console.error(e);
  node.textContent = `This visual could not load (${e.message}).`;
  node.className = "jpv notice";
  return null;
}

async function initVisuals() {
  const [, hidden] = await Promise.all([
    mount("hero-arcs", mountArcs),
    mount("story-hidden", mountHidden, { controls: false }),
    mount("story-burkina", mountBurkina),
    mount("story-lakechad", mountLakeChad),
    mount("story-assoc", mountAssociation),
    mount("story-timeline", mountTimeline),
    mount("after-returns", mountReturns),
  ]);
  return { hidden };
}

// Each step is wrapped by closeread in a .trigger whose box reaches from the previous step to the
// next, so exactly one trigger crosses the middle of the screen at a time.
function initSteps(api) {
  const triggers = [...document.querySelectorAll(".cr-section .trigger")];
  let current = -1;
  const apply = (i) => {
    if (i === current || i < 0) return;
    current = i;
    const mode = triggers[i].dataset.mode || triggers[i].querySelector(".story-step")?.dataset.mode;
    if (mode && api.hidden) api.hidden.setMode(mode);
    document.body.dataset.step = String(i + 1);
  };
  const io = new IntersectionObserver(
    (entries) => {
      const hit = entries.filter((e) => e.isIntersecting).map((e) => triggers.indexOf(e.target));
      if (hit.length) apply(Math.max(...hit));
    },
    { rootMargin: "-50% 0px -50% 0px", threshold: 0 }
  );
  triggers.forEach((t) => io.observe(t));

  // ?step=N scrolls the Nth step to the middle (used for screenshots); ?step=end goes to the foot.
  const want = new URLSearchParams(location.search).get("step");
  if (want) {
    const go = () => {
      if (want === "end") window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      else triggers[+want - 1]?.scrollIntoView({ block: "center", behavior: "instant" });
    };
    go();
    setTimeout(go, 600);
    setTimeout(go, 1500);
  }
}

function initPage() {
  // closeread toggles a "presentation mode" that hides the captions on a bare "p" key; turn that off.
  window.addEventListener(
    "keydown",
    (e) => {
      if ((e.key === "p" || e.key === "P") && !e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation();
    },
    true
  );
  // Left and right arrows move between steps from where the reader is; a jump under reduced motion.
  window.addEventListener(
    "keydown",
    (e) => {
      if ((e.key !== "ArrowRight" && e.key !== "ArrowLeft") || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.target.closest?.("input, select, textarea, button, [contenteditable], canvas, [role=button]")) return;
      e.stopPropagation();
      const triggers = [...document.querySelectorAll(".cr-section .trigger")];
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
  // A link into the folded notes opens them.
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
  if (new URLSearchParams(location.search).get("notes") === "open") document.querySelectorAll("details.notes").forEach((d) => (d.open = true));
}

initPage();
initVisuals().then(initSteps);
