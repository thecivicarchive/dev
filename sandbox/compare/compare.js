// Congress by Congress: one Congress stacked against another. Reads data/manifest.json and the small file of each
// Congress it names; every choice lives in the address (#c=118,119&m=law&cut=all&al=day&v=cum&ch=HS&d=694&hl=119...).
// Nothing about the reader leaves the device; the one thing kept (on request) is the set of Congresses, in
// localStorage under tca.compare.v1. Measure, never judge: no word here calls a Congress better or worse.

const ROOT = document.getElementById("cbc");
const $ = (s, r = ROOT) => r.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "text") e.textContent = v;
    else if (k === "on") for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
};
const SVGNS = "http://www.w3.org/2000/svg";
const KEEP = "tca.compare.v1";
const PHONE = () => matchMedia("(max-width:699px)").matches;
const WIDE = () => matchMedia("(min-width:1080px)").matches;
const still = () => {
  const h = document.documentElement.dataset;
  return h.motion === "reduced" || h.calm === "on" || matchMedia("(prefers-reduced-motion: reduce)").matches;
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ord = (n) => n + ((n % 100 >= 11 && n % 100 <= 13) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" })[n % 10] || "th");
const fmt = (v, dec = 0) => (v == null || Number.isNaN(v)) ? "" : Number(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MON = MONTHS.map((m) => m.slice(0, 3));
const utc = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const isoOf = (t) => new Date(t).toISOString().slice(0, 10);
const addDays = (iso, d) => isoOf(utc(iso) + d * 864e5);
const longDate = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}, ${iso.slice(0, 4)}`;
const shortDate = (iso) => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}, ${iso.slice(0, 4)}`;
const CH_NAME = { H: "House", S: "Senate", T: "House and Senate together" };
const CH_SHORT = { H: "House", S: "Senate", T: "Both" };
const ENACTED = new Set(["law", "law.inside", "pres", "pass", "pass.both", "veto", "veto.try"]);

let MAN = null;
const DOCS = new Map();          // n -> the Congress's file
const CACHE = new Map();         // decoded series
let S = {};                      // the choices, from the address
let drawnOnce = false;
let cursor = null;               // the day the keyboard or pointer is on (not in the address)

// ------------------------------------------------------------------ data
function decode(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  const s = v.s, out = new Array(s.length ? s[s.length - 2] : 0).fill(0);
  for (let i = 0; i < s.length; i += 2) out[s[i] - 1] = s[i + 1];
  return out;
}
function ser(doc, key) {
  const ck = doc.congress + "|" + key;
  if (!CACHE.has(ck)) CACHE.set(ck, key in doc.series ? decode(doc.series[key]) : null);
  return CACHE.get(ck);
}
const sumArr = (a, b) => { const n = Math.max(a.length, b.length), o = new Array(n).fill(0); for (let i = 0; i < n; i++) o[i] = (a[i] || 0) + (b[i] || 0); return o; };
const meas = (id) => MAN.measures.find((m) => m.id === id);
const docOf = (n) => DOCS.get(n);

function chambersOf(m) {
  if (m.chambers.length === 1 && m.chambers[0] === "T") return ["T"];
  const out = ["H", "S", "HS"];
  if (m.addable || m.chambers.includes("T")) out.push("T");
  return out;
}
function rawDaily(doc, m, ch, cut) {
  // a daily-count array for one chamber (H, S or T) and one cut, or null when the file holds no such series
  const direct = ser(doc, `${m.id}|${ch}|${cut}`);
  if (direct) return direct;
  if (ch === "T") {
    if (!m.addable) return null;
    const h = rawDaily(doc, m, "H", cut), s = rawDaily(doc, m, "S", cut);
    return h && s ? sumArr(h, s) : null;
  }
  if (cut === "all") {
    let acc = null;
    for (const c of m.cuts) {
      if (c.id === "all") continue;
      const a = ser(doc, `${m.id}|${ch}|${c.id}`);
      if (a) acc = acc ? sumArr(acc, a) : a.slice();
    }
    return acc;
  }
  return null;
}
function cov(doc, m, ch) {
  if (!doc) return { state: "not_loaded", why: "Not loaded yet." };
  let c = doc.coverage[m.id] || { state: "not_loaded", why: "Not in this Congress's file." };
  if (c.by) {
    const chs = ch === "T" ? ["H", "S"] : [ch];
    for (const x of chs) if (c.by[x] && (c.by[x].state === "none" || ch !== "T")) return c.by[x];
    // together: a figure that is partial in one chamber is partial in the sum, and says why
    if (ch === "T") for (const x of chs) if (c.by[x] && c.by[x].state === "partial") return { ...c.by[x], why: `${CH_NAME[x]}: ${c.by[x].why}` };
  }
  if (doc.congress < m.from && c.state === "ok") c = { state: "none", why: "The source does not reach this Congress." };
  return c;
}
const usable = (c) => c.state === "ok" || c.state === "partial";

// the last day drawn for a Congress: its as-of day if unfinished, else its last day with any action after it closed
function lastDay(doc) {
  if (!doc.complete) return doc.as_of_day;
  let mx = doc.days;
  for (const v of Object.values(doc.series)) mx = Math.max(mx, Array.isArray(v) ? v.length : (v.s.length ? v.s[v.s.length - 2] : 0));
  return mx;
}
function dateOf(doc, day) { return addDays(doc.start, day - 1); }
function yearSplit(doc) { return Math.round((utc(`${doc.years[1]}-01-03`) - utc(doc.start)) / 864e5); }   // days in year 1

// value of a measure for one Congress and chamber, as a function of the day: {at(day) -> {v, extra}}
function valueSource(doc, m, ch, cut) {
  const c = cov(doc, m, ch);
  if (!usable(c)) return { gap: c };
  const end = lastDay(doc);
  if (m.kind === "count") {
    const d = rawDaily(doc, m, ch, cut);
    if (!d) return { gap: { state: "none", why: "Not in the record for this Congress." } };
    const cum = new Array(end + 1).fill(0);
    for (let i = 1; i <= end; i++) cum[i] = cum[i - 1] + (d[i - 1] || 0);
    const div = m.divide || 1;
    return { c, end, daily: d, cum, at: (day) => ({ v: cum[Math.max(0, Math.min(day, end))] / div }), div };
  }
  if (m.kind === "share") {
    const [nk, nc] = m.num.includes("|") ? m.num.split("|") : [m.num, cut];
    const [dk, dc] = m.den.includes("|") ? m.den.split("|") : [m.num, m.den];
    const get = (k, cc) => ch === "T" ? (() => { const a = ser(doc, `${k}|H|${cc}`), b = ser(doc, `${k}|S|${cc}`); return a && b ? sumArr(a, b) : null; })() : ser(doc, `${k}|${ch}|${cc}`);
    const num = get(nk, nc), den = get(dk, dc);
    if (!num || !den) return { gap: { state: "none", why: "Not in the record for this Congress." } };
    const cn = new Array(end + 1).fill(0), cd = new Array(end + 1).fill(0);
    for (let i = 1; i <= end; i++) { cn[i] = cn[i - 1] + (num[i - 1] || 0); cd[i] = cd[i - 1] + (den[i - 1] || 0); }
    const k = m.ratio ? 1 : 100;
    return { c, end, num, den, cn, cd, at: (day) => { const x = Math.max(0, Math.min(day, end)); return { v: cd[x] ? k * cn[x] / cd[x] : null, n: cn[x], d: cd[x] }; } };
  }
  if (m.kind === "level") {
    const lv = doc.levels[`${m.id}|${ch}|${cut}`];
    if (!lv) return { gap: { state: "none", why: "Not in the record for this Congress." } };
    const steps = lv.steps;
    return { c, end, steps, at: (day) => { let v = null; for (const [d, x] of steps) { if (d <= day) v = x; else break; } return { v: day > end ? null : v }; } };
  }
  if (m.kind === "dist") {
    const key = `${m.id}|${ch}|${cut}`;
    const days = Object.keys(doc.at).map(Number).sort((a, b) => a - b);
    const pts = days.map((d) => [d, doc.at[String(d)][key]]).filter(([, x]) => x);
    if (!pts.length) return { gap: { state: "none", why: "Not in the record for this Congress." } };
    return { c, end, pts, at: (day) => {
      let best = null;
      for (const p of pts) { if (p[0] <= day) best = p; else break; }
      if (!best) return { v: null };
      const x = best[1];
      return { v: x.n ? x.med : null, q1: x.q1, q3: x.q3, n: x.n, base: x.base, cp: best[0] };
    } };
  }
  return { gap: { state: "none", why: "Unknown measure." } };
}

// ------------------------------------------------------------------ the address
const VIEWS = ["lines", "multiples", "table"];
function parseHash() {
  const raw = location.hash.replace(/^#/, "").replace(/^compare&?/, "");
  const p = new URLSearchParams(raw);
  const out = {};
  if (p.get("c")) {
    const set = new Set();
    for (const part of p.get("c").split(",")) {
      const r = part.match(/^(\d+)-(\d+)$/);
      if (r) for (let i = +r[1]; i <= +r[2]; i++) set.add(i);
      else if (/^\d+$/.test(part)) set.add(+part);
    }
    out.c = [...set];
  }
  for (const k of ["m", "cut", "al", "v", "ch", "view", "sort", "dir"]) if (p.get(k)) out[k] = p.get(k);
  if (p.get("d")) out.d = p.get("d") === "whole" ? "whole" : +p.get("d");
  if (p.get("hl")) out.hl = +p.get("hl");
  if (p.get("pin")) out.pin = p.get("pin") === "none" ? null : +p.get("pin");
  return out;
}
function toHash(s) {
  const p = new URLSearchParams();
  p.set("c", s.c.join(","));
  p.set("m", s.m); p.set("cut", s.cut); p.set("al", s.al); p.set("v", s.v); p.set("ch", s.ch);
  p.set("d", String(s.d)); p.set("hl", String(s.hl));
  if (s.pin) p.set("pin", String(s.pin));
  p.set("view", s.view); p.set("sort", s.sort); p.set("dir", s.dir);
  return "#" + p.toString().replace(/%2C/g, ",");
}
function avail() { return MAN.congresses.map((c) => c.n).sort((a, b) => a - b); }
function newestUnfinished(cs) {
  const u = cs.map(docOrEntry).filter((d) => d && !d.complete).sort((a, b) => b.n - a.n);
  return u[0] || null;
}
function docOrEntry(n) { return MAN.congresses.find((c) => c.n === n); }
function kept() { try { const v = JSON.parse(localStorage.getItem(KEEP) || "null"); return v && Array.isArray(v.c) ? v.c : null; } catch (e) { return null; } }

function normalize(s) {
  const A = avail();
  let c = (s.c || kept() || A).filter((n) => A.includes(n));
  if (!c.length) c = A.slice();
  c = [...new Set(c)].sort((a, b) => a - b);
  let m = meas(s.m) ? s.m : "law";
  const M = meas(m);
  let cut = M.cuts.some((x) => x.id === s.cut) ? s.cut : M.cuts[0].id;
  const chs = chambersOf(M);
  let ch = chs.includes(s.ch) ? s.ch : (chs.includes("HS") ? "HS" : chs[0]);
  let al = ["day", "sess", "date"].includes(s.al) ? s.al : "day";
  if (M.kind === "dist") al = "day";
  let v = s.v === "mo" && M.months && M.kind === "count" ? "mo" : "cum";
  const nu = newestUnfinished(c);
  const maxD = Math.max(...c.map((n) => docOrEntry(n).days));
  let d = s.d === "whole" ? "whole" : (Number.isFinite(s.d) && s.d >= 1 ? Math.min(s.d, maxD) : (nu ? nu.as_of_day : "whole"));
  let hl = c.includes(s.hl) ? s.hl : c[c.length - 1];
  let pin = s.pin && c.includes(s.pin) && s.pin !== hl ? s.pin : null;
  let view = VIEWS.includes(s.view) ? s.view : "lines";
  let sort = /^(n|d|w)(H|S|T)?$/.test(s.sort || "") ? s.sort : "n";
  let dir = s.dir === "asc" ? "asc" : "desc";
  return { c, m, cut, ch, al, v, d, hl, pin, view, sort, dir };
}
function go(patch, opts = {}) {
  const next = normalize({ ...S, ...patch });
  const h = toHash(next);
  if (h === location.hash) { if (opts.force) render(); return; }
  if (opts.replace) { history.replaceState(null, "", h); render(); }
  else location.hash = h;
}

// ------------------------------------------------------------------ loading
async function load() {
  try {
    const r = await fetch("data/manifest.json", { cache: "no-cache" });
    MAN = await r.json();
  } catch (e) {
    ROOT.querySelector("#cb-root").dataset.state = "error";
    $("#cb-title").textContent = "The figures could not be loaded.";
    return;
  }
  buildStatic();
  window.addEventListener("hashchange", route);
  // the second way in ("Field by field", fields.js) starts from the same manifest and the same chips
  window.__cbc = { MAN, fieldsWay, chips: () => [...ROOT.querySelectorAll(".cb-chip")], kept, keep: (c) => { try { localStorage.setItem(KEEP, JSON.stringify({ c })); } catch (e) { /* storage off */ } } };
  document.dispatchEvent(new CustomEvent("cbc:ready"));
  await route();
  ROOT.querySelector("#cb-root").dataset.state = "ready";
}
// "Day by day" needs each Congress's own file (about 90 KB each); "Field by field" does not, so they are fetched the
// first time the lines are asked for and never before.
let docsWanted = null;
function ensureDocs() {
  if (!docsWanted) docsWanted = Promise.all(MAN.congresses.map(async (c) => {
    try {
      const r = await fetch("data/" + c.file);
      const d = await r.json();
      d.n = d.congress;
      DOCS.set(c.n, d);
    } catch (e) { /* a Congress whose file cannot be read is left out, and named under the chart */ }
  })).then(() => { MAN.congresses = MAN.congresses.filter((c) => DOCS.has(c.n)); });
  return docsWanted;
}
function fieldsWay() { return new URLSearchParams(location.hash.replace(/^#/, "")).get("way") === "fields"; }
function showWay() {
  const f = fieldsWay();
  ROOT.querySelector("#cb-root").dataset.way = f ? "fields" : "lines";
  $("#cb-lines").hidden = f; $("#cx").hidden = !f; $("#cb-sources").hidden = f;
  $("#cb-way-lines").setAttribute("aria-current", f ? "false" : "page");
  $("#cb-way-fields").setAttribute("aria-current", f ? "page" : "false");
  return f;
}
async function route() {
  if (showWay()) return;            // fields.js draws that way, from the same address
  await ensureDocs();
  render();
}

// ------------------------------------------------------------------ controls (built once)
function segButtons(box, items, onPick) {
  box.replaceChildren(...items.map((it) => el("button", { type: "button", "data-v": it.v, "aria-pressed": "false", on: { click: () => onPick(it.v) } }, it.label)));
}
function buildStatic() {
  // the Congress chips
  const chips = $("#cb-chips");
  // on a phone the chips fold away under one line, so the picture is not two screens down
  $("#cb-congs-toggle").addEventListener("click", () => {
    const open = $("#cb-congs-toggle").getAttribute("aria-expanded") !== "true";
    $("#cb-congs-toggle").setAttribute("aria-expanded", String(open));
    $("#cb-congs-toggle").closest("section").dataset.open = String(open);
  });
  // in the "Field by field" way the chips belong to fields.js: each press is handed over as an event
  const hand = (what, detail) => { if (!fieldsWay()) return false; document.dispatchEvent(new CustomEvent("cbc:congresses", { detail: { what, ...detail } })); return true; };
  chips.replaceChildren(...MAN.congresses.map((c) => {
    const y0 = c.years ? c.years[0] : +c.start.slice(0, 4), y1 = y0 + 1;
    return el("button", { type: "button", class: "cb-chip", "data-n": c.n, "aria-pressed": "false",
      on: { click: () => hand("toggle", { n: c.n }) || toggleCongress(c.n), pointerenter: () => hot(c.n), pointerleave: () => hot(null), focus: () => hot(c.n), blur: () => hot(null) } },
      el("i", { "aria-hidden": "true" }), `${ord(c.n)}`, el("small", {}, `${y0}–${(y1 + 1) % 100 < 10 ? "0" : ""}${(y1 + 1) % 100}`));
  }));
  $("#cb-all").addEventListener("click", () => hand("all") || go({ c: avail() }));
  $("#cb-two").addEventListener("click", () => hand("two") || go({ c: avail().slice(-2) }));
  $("#cb-keep").addEventListener("click", () => {
    if (hand("keep")) return;
    try { localStorage.setItem(KEEP, JSON.stringify({ c: S.c })); } catch (e) { /* storage off: nothing kept */ }
    render();
  });
  $("#cb-forget").addEventListener("click", () => { try { localStorage.removeItem(KEEP); } catch (e) { /* nothing */ } if (!hand("forget")) render(); });

  // the measure list, grouped as the specification groups it
  const sel = $("#cb-measure");
  for (const g of MAN.groups) {
    const og = el("optgroup", { label: g });
    for (const m of MAN.measures.filter((x) => x.group === g)) og.append(el("option", { value: m.id }, m.name));
    sel.append(og);
  }
  sel.addEventListener("change", () => go({ m: sel.value, cut: null }));
  $("#cb-about").addEventListener("click", () => {
    const open = $("#cb-about").getAttribute("aria-expanded") !== "true";
    $("#cb-about").setAttribute("aria-expanded", String(open));
    $("#cb-def").hidden = !open;
  });
  segButtons($("#cb-al"), [{ v: "day", label: "Day of the Congress" }, { v: "sess", label: "Session (year)" }, { v: "date", label: "Calendar date" }], (v) => go({ al: v }));
  segButtons($("#cb-v"), [{ v: "cum", label: "Running total" }, { v: "mo", label: "Each month" }], (v) => go({ v }));
  segButtons($("#cb-view"), [{ v: "lines", label: "Lines" }, { v: "multiples", label: "A panel each" }, { v: "table", label: "Table" }], (v) => {
    go({ view: v });
    if (v === "table") setTimeout(() => $("#cb-table-h").focus({ preventScroll: false }), 0);
  });
  segButtons($("#cb-dmode"), [{ v: "same", label: "The same day" }, { v: "whole", label: "Whole Congress" }], (v) => {
    if (v === "whole") go({ d: "whole" });
    else { const nu = newestUnfinished(S.c); go({ d: S.d === "whole" ? (nu ? nu.as_of_day : 365) : S.d }); }
  });
  const range = $("#cb-day");
  range.addEventListener("input", () => { S.d = +range.value; history.replaceState(null, "", toHash(S)); quick(); });
  range.addEventListener("change", () => go({ d: +range.value }, { replace: true }));
  $("#cb-hl").addEventListener("change", (e) => go({ hl: +e.target.value }));
  $("#cb-pin").addEventListener("change", (e) => go({ pin: e.target.value ? +e.target.value : null }));
  $("#cb-sort").addEventListener("change", (e) => go({ sort: e.target.value }));
  $("#cb-dir").addEventListener("click", () => go({ dir: S.dir === "asc" ? "desc" : "asc" }));
  $("#cb-csv").addEventListener("click", () => download(tableCSV(), `congress-by-congress-${S.m}-table.csv`));
  $("#cb-csv-days").addEventListener("click", () => download(dailyCSV(), `congress-by-congress-${S.m}-daily.csv`));
  $("#cb-share").addEventListener("click", async () => {
    const url = location.href;
    let said = "The address is in the bar above: copy it from there.";
    try { await navigator.clipboard.writeText(url); said = "Copied. The address holds your choices and nothing about you."; } catch (e) { /* no clipboard */ }
    $("#cb-share-said").textContent = said;
  });
  $("#cb-reset").addEventListener("click", (e) => { e.preventDefault(); location.hash = toHash(normalize({ c: avail() })); });

  // the sheet: on phones and tablets the rail moves into it
  const sheet = $("#cb-sheet");
  $("#cb-open-sheet").addEventListener("click", () => { placeRail(true); sheet.showModal(); });
  $("#cb-close-sheet").addEventListener("click", () => sheet.close());
  sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
  sheet.addEventListener("close", () => placeRail());
  matchMedia("(min-width:1080px)").addEventListener("change", () => { if (WIDE() && sheet.open) sheet.close(); placeRail(); });
  placeRail();

  // keyboard: [ and ] move the picked-out Congress; t goes to the table
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, select, textarea, [contenteditable]") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!ROOT.contains(e.target) && e.target !== document.body) return;
    if (fieldsWay() || !S.c) return;
    if (e.key === "[" || e.key === "]") {
      const i = S.c.indexOf(S.hl), j = (i + (e.key === "]" ? 1 : -1) + S.c.length) % S.c.length;
      go({ hl: S.c[j] }, { replace: true });
      say(`Picked out: the ${ord(S.c[j])} Congress.`);
    } else if (e.key === "t") {
      $("#cb-table-card").scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "start" });
      $("#cb-table-h").focus({ preventScroll: true });
    }
  });
  let rt = 0;
  let lastW = 0;
  new ResizeObserver((es) => {
    const w = Math.round(es[0].contentRect.width);
    if (w === lastW) return;
    const first = !lastW;
    lastW = w;
    if (first) return;                       // the first report is the page's own first layout, already drawn
    clearTimeout(rt); rt = setTimeout(drawChart, 120);
  }).observe($("#cb-chart-card"));
  new MutationObserver(() => { drawChart(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-contrast", "data-motion", "data-calm"] });
}
function placeRail(inSheet) {
  const rail = $("#cb-rail");
  const target = (inSheet || $("#cb-sheet").open) && !WIDE() ? $("#cb-sheet-body") : $("#cb-rail-home");
  if (rail.parentElement !== target) target.append(rail);
}
function toggleCongress(n) {
  const on = S.c.includes(n);
  if (on && S.c.length === 1) { say("At least one Congress stays on the page."); return; }
  go({ c: on ? S.c.filter((x) => x !== n) : [...S.c, n] });
}
function hot(n) {
  const p = $("#cb-panels");
  if (n == null) { delete p.dataset.hot; p.querySelectorAll(".hot").forEach((x) => x.classList.remove("hot")); return; }
  if (fieldsWay() || !S.c || !S.c.includes(n)) return;
  p.dataset.hot = n;
  p.querySelectorAll(`[data-n="${n}"]`).forEach((x) => x.classList.add("hot"));
}
function say(t) { const l = $("#cb-live"); l.textContent = ""; setTimeout(() => { l.textContent = t; }, 30); }
function download(text, name) {
  const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" })), download: name });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ------------------------------------------------------------------ render
function render() {
  if (!MAN || fieldsWay() || !DOCS.size) return;
  S = normalize(parseHash());
  const want = toHash(S);
  if (want !== location.hash) history.replaceState(null, "", want);
  const M = meas(S.m);
  // controls show the state
  ROOT.querySelectorAll(".cb-chip").forEach((b) => {
    const n = +b.dataset.n, on = S.c.includes(n);
    b.setAttribute("aria-pressed", String(on));
    b.dataset.role = n === S.hl ? "hl" : n === S.pin ? "pin" : "";
    b.setAttribute("aria-label", `${ord(n)} Congress${on ? ", on the page" : ", off"}${n === S.hl ? ", picked out" : n === S.pin ? ", pinned" : ""}`);
  });
  const k = kept();
  $("#cb-keep").setAttribute("aria-pressed", String(!!k && k.join() === S.c.join()));
  $("#cb-forget").hidden = !k;
  $("#cb-congs-note").textContent = `${S.c.length} of ${MAN.congresses.length} loaded`;
  $("#cb-congs-sum").textContent = S.c.length === 1 ? `The ${ord(S.c[0])} only` : S.c[S.c.length - 1] - S.c[0] === S.c.length - 1 ? `${ord(S.c[0])} to ${ord(S.c[S.c.length - 1])}` : `${S.c.length} Congresses, ${ord(S.c[0])} to ${ord(S.c[S.c.length - 1])}`;
  $("#cb-measure").value = S.m;
  $("#cb-def").replaceChildren(...defBlock(M));
  segButtons($("#cb-cut"), M.cuts.map((c) => ({ v: c.id, label: c.name })), (v) => go({ cut: v }));
  $("#cb-cut-f").hidden = M.cuts.length < 2;
  const chs = chambersOf(M);
  segButtons($("#cb-ch"), [{ v: "H", label: "House" }, { v: "S", label: "Senate" }, { v: "HS", label: "Both, apart" }, { v: "T", label: "Together" }], (v) => go({ ch: v }));
  $("#cb-ch").querySelectorAll("button").forEach((b) => { b.disabled = !chs.includes(b.dataset.v); });
  const chWhy = chs.length === 1 ? "This measure is counted for both chambers at once." : !chs.includes("T")
    ? (M.kind === "level" || M.kind === "dist" ? "Each chamber is counted on its own here; adding them would mean nothing." : "Adding the chambers would count one measure twice, so they stay apart.") : "";
  $("#cb-ch-why").textContent = chWhy; $("#cb-ch-why").hidden = !chWhy;
  $("#cb-al").querySelectorAll("button").forEach((b) => { b.disabled = M.kind === "dist" && b.dataset.v !== "day"; });
  const alWhy = M.kind === "dist" ? "A median counts from the Congress's first day, so it is lined up by day only." :
    S.al === "sess" ? "Each session's own opening and closing dates are not loaded yet, so each year of a Congress is counted from January 3, the day the Constitution sets." :
    S.al === "date" ? "Each year is drawn on the same January-to-December axis; a Congress's second year is dashed." : "";
  $("#cb-al-why").textContent = alWhy; $("#cb-al-why").hidden = !alWhy;
  $("#cb-v").querySelectorAll("button").forEach((b) => { b.disabled = b.dataset.v === "mo" && !(M.months && M.kind === "count"); });
  const vWhy = !(M.months && M.kind === "count") ? (M.kind === "share" ? "A share is shown as it stood on each day; month by month it would rest on too few votes." : M.kind === "level" ? "Seats are a count on a day, not a total." : "A median is not a count, so it is not shown month by month.") : "";
  $("#cb-v-why").textContent = vWhy; $("#cb-v-why").hidden = !vWhy;
  for (const [id, val] of [["#cb-al", S.al], ["#cb-v", S.v], ["#cb-view", S.view], ["#cb-ch", S.ch], ["#cb-cut", S.cut], ["#cb-dmode", S.d === "whole" ? "whole" : "same"]])
    $(id).querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === val)));
  const maxD = Math.max(...S.c.map((n) => docOf(n).days));
  const range = $("#cb-day");
  range.max = maxD; range.value = S.d === "whole" ? maxD : S.d;
  $("#cb-day-box").setAttribute("aria-disabled", String(S.d === "whole"));
  range.disabled = S.d === "whole";
  dayOut();
  const opts = (sel, withNone) => { sel.replaceChildren(...(withNone ? [el("option", { value: "" }, "None")] : []), ...S.c.map((n) => el("option", { value: n }, `${ord(n)} Congress`))); };
  opts($("#cb-hl")); $("#cb-hl").value = S.hl;
  opts($("#cb-pin"), true); $("#cb-pin").querySelector(`option[value="${S.hl}"]`)?.remove(); $("#cb-pin").value = S.pin || "";
  $("#cb-bar-now").textContent = `${M.name} · ${CH_NAME[S.ch] || "House and Senate, apart"} · ${S.d === "whole" ? "whole Congress" : "at day " + S.d}`;
  // the other way in opens with the same Congresses picked out
  $("#cb-way-fields").setAttribute("href", `#way=fields&c=${S.c.join(",")}&hl=${S.hl}${S.pin ? "&pin=" + S.pin : ""}`);
  drawChart();
  drawTable();
  drawSources();
}
function dayOut() {
  const out = $("#cb-day-out");
  if (S.d === "whole") { out.textContent = "Each Congress whole (an unfinished one so far)."; return; }
  const hl = docOf(S.hl);
  out.textContent = `Day ${S.d}: ${longDate(dateOf(hl, S.d))} in the ${ord(hl.congress)}`;
}
function defBlock(M) {
  const out = [el("p", {}, el("b", {}, "What it counts. "), M.def)];
  out.push(el("p", {}, el("b", {}, "What it cannot tell you:")));
  out.push(el("ul", {}, M.cannot.map((c) => el("li", {}, c))));
  out.push(el("p", {}, el("b", {}, "Source: "), M.sources.map((s) => MAN.sources[s]?.name).filter(Boolean).join("; "), "."));
  return out;
}

// ------------------------------------------------------------------ the picture
function chamberList() { return S.ch === "HS" ? ["H", "S"] : [S.ch]; }
function lineRole(n) { return n === S.hl ? "hl" : n === S.pin ? "pin" : "oth"; }
function sortedForDraw(cs) { return [...cs].sort((a, b) => ({ oth: 0, pin: 1, hl: 2 })[lineRole(a)] - ({ oth: 0, pin: 1, hl: 2 })[lineRole(b)]); }

// lines for one chamber: [{n, seg, pts:[[x,y]], ...}] plus the x domain and how to label it
function linesFor(M, ch) {
  const lines = [], gaps = [];
  for (const n of S.c) {
    const doc = docOf(n), src = valueSource(doc, M, ch, S.cut);
    if (src.gap) { gaps.push({ n, ...src.gap }); continue; }
    const partial = src.c.state === "partial";
    const end = src.end, y1 = yearSplit(doc);
    const segs = S.al === "day" ? [{ seg: 0, a: 1, b: end, off: 0 }]
      : [{ seg: 1, a: 1, b: Math.min(y1, end), off: 0 }, { seg: 2, a: y1 + 1, b: end, off: y1 }].filter((s) => s.b >= s.a);
    for (const sg of segs) {
      const pts = [];
      const xOf = (day) => S.al === "date" ? dayOfYear(dateOf(doc, day), sg.seg === 2 ? doc.years[1] : doc.years[0]) : day - sg.off;
      if (S.v === "mo") {
        // each calendar month's own count (a month cut by the start or the as-of day is partial, and marked)
        const buckets = new Map();
        for (let day = sg.a; day <= sg.b; day++) {
          const iso = dateOf(doc, day);
          const key = S.al === "day" ? monthIndex(doc, iso) : (S.al === "sess" ? monthIndex(doc, iso) - (sg.seg === 2 ? 12 : 0) : +iso.slice(5, 7) + (+iso.slice(0, 4) > (sg.seg === 2 ? doc.years[1] : doc.years[0]) ? 12 : 0));
          buckets.set(key, (buckets.get(key) || 0) + (src.daily[day - 1] || 0) / (src.div || 1));
        }
        for (const [k2, v] of [...buckets].sort((a, b) => a[0] - b[0])) pts.push([k2, v]);
      } else if (M.kind === "dist") {
        for (const [d, x] of src.pts) if (x.n) pts.push([d, x.med, x]);
      } else if (M.kind === "level") {
        for (let day = sg.a; day <= sg.b; day++) pts.push([xOf(day), src.at(day).v]);
      } else if (M.kind === "share") {
        const base = sg.a - 1;
        const k = M.ratio ? 1 : 100;
        for (let day = sg.a; day <= sg.b; day++) {
          const dn = src.cd[day] - src.cd[base], nn = src.cn[day] - src.cn[base];
          pts.push([xOf(day), dn ? k * nn / dn : null]);
        }
      } else {
        const base = src.cum[sg.a - 1];
        for (let day = sg.a; day <= sg.b; day++) pts.push([xOf(day), (src.cum[day] - base) / (src.div || 1)]);
      }
      lines.push({ n, seg: sg.seg, pts, partial, open: !doc.complete, doc, src, off: sg.off });
    }
  }
  return { lines, gaps };
}
function monthIndex(doc, iso) { return (+iso.slice(0, 4) - doc.years[0]) * 12 + +iso.slice(5, 7); }
function dayOfYear(iso, year) { return Math.round((utc(iso) - utc(`${year}-01-01`)) / 864e5) + 1; }

function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
function ticks(max, n = 4) { const step = niceMax(max / n); const out = []; for (let v = 0; v <= max + 1e-9; v += step) out.push(+v.toFixed(6)); return out; }
function fmtY(v, M) {
  if (v == null) return "";
  if (M.kind === "share" && !M.ratio) return fmt(v, v < 10 && v % 1 ? 1 : 0) + "%";
  if (M.ratio || M.divide > 1) return fmt(v, v >= 100 ? 0 : 1);
  return fmt(v, v % 1 ? 1 : 0);
}
function xLabel(x) {
  if (S.v === "mo") {
    if (S.al === "day") { const y = Math.floor((x - 1) / 12), mo = (x - 1) % 12; return `${MON[mo]} Y${y + 1}`; }
    return MON[(x - 1) % 12] + (x > 12 ? "+" : "");
  }
  if (S.al === "date") { const d = new Date(Date.UTC(2001, 0, x)); return MON[d.getUTCMonth()]; }
  return "Day " + fmt(x);
}

function drawChart() {
  if (!MAN || !S.m || fieldsWay()) return;
  const M = meas(S.m);
  const host = $("#cb-panels");
  const card = $("#cb-chart-card");
  const tableOnly = S.view === "table";
  card.hidden = false;
  $("#cb-kick-rest").textContent = `${CH_NAME[S.ch] || "House and Senate, apart"} · ${S.al === "day" ? "by day of the Congress" : S.al === "sess" ? "by session (year)" : "by calendar date"} · ${S.v === "mo" ? "each month" : M.kind === "count" ? "running total" : M.kind === "share" ? "as it stood each day" : M.kind === "level" ? "on each day" : "at each point kept"}`;
  const cutName = M.cuts.length > 1 ? `: ${M.cuts.find((c) => c.id === S.cut).name.toLowerCase()}` : "";
  $("#cb-title").textContent = M.name + cutName;
  $("#cb-cutline").textContent = cutline(M);
  host.replaceChildren();
  host.className = "cb-panels" + (S.view === "multiples" ? " mult" : "");
  const notes = [];
  if (tableOnly) {
    $("#cb-legend").replaceChildren();
    host.append(el("p", { class: "cb-note" }, "The picture is set to the table. Choose Lines or A panel each to draw it."));
    $("#cb-help").hidden = true;
    $("#cb-notes").replaceChildren();
    $("#cb-summary").replaceChildren(...summary(M));
    return;
  }
  $("#cb-help").hidden = false;
  const chs = chamberList();
  const panels = [];
  const all = {};
  for (const ch of chs) all[ch] = linesFor(M, ch);
  if (S.view === "multiples") {
    // one small panel a Congress, on one scale; within a panel the chambers are told apart by line style
    let ymax = 0, xmin = Infinity, xmax = -Infinity;
    for (const ch of chs) for (const l of all[ch].lines) for (const [x, y] of l.pts) { if (y != null) ymax = Math.max(ymax, y); xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); }
    const ref = {};
    for (const ch of chs) ref[ch] = all[ch].lines.filter((l) => l.n === S.hl);
    for (const n of S.c) {
      const ls = [];
      for (const ch of chs) for (const l of all[ch].lines.filter((x) => x.n === n)) ls.push({ ...l, chamber: ch });
      const gapsHere = chs.map((ch) => all[ch].gaps.find((g) => g.n === n)).filter(Boolean);
      panels.push({ title: `${ord(n)} Congress`, sub: docOf(n).complete ? `${docOf(n).years[0]}–${docOf(n).years[1]}` : `through ${shortDate(docOf(n).as_of)}`,
        lines: ls, ref: n === S.hl ? [] : chs.flatMap((ch) => ref[ch].map((l) => ({ ...l, chamber: ch }))), gaps: gapsHere, ymax, xmin, xmax, small: true, n });
    }
  } else if (S.al === "sess") {
    for (const seg of [1, 2]) for (const ch of chs) {
      const ls = all[ch].lines.filter((l) => l.seg === seg);
      panels.push({ title: `${seg === 1 ? "First" : "Second"} session${chs.length > 1 ? " · " + CH_NAME[ch] : S.ch === "T" ? " · both chambers" : " · " + CH_NAME[ch]}`, sub: "", lines: ls, gaps: all[ch].gaps, ch });
    }
  } else {
    for (const ch of chs) panels.push({ title: CH_NAME[ch], sub: "", lines: all[ch].lines, gaps: all[ch].gaps, ch });
  }
  host.dataset.n = panels.length;
  // shared scale for a pair of chamber panels only when the reader asks for the same measure in both; each its own here
  for (const p of panels) host.append(drawPanel(M, p));
  // legend: identity is never colour alone (labels at the line ends, and this key)
  const leg = [];
  const hlDoc = docOf(S.hl);
  leg.push(el("span", {}, el("i", { class: "hl" }), `${ord(S.hl)} (picked out)`));
  if (S.pin) leg.push(el("span", {}, el("i", { class: "pin" }), `${ord(S.pin)} (pinned)`));
  if (S.c.length > (S.pin ? 2 : 1)) leg.push(el("span", {}, el("i", {}), "every other Congress on the page"));
  if (S.al === "date" && S.view !== "multiples") leg.push(el("span", {}, el("i", { class: "dash" }), "second year of a Congress"));
  if (S.view === "multiples" && chs.length > 1) leg.push(el("span", {}, el("i", { class: "hl" }), "House"), el("span", {}, el("i", { class: "pin dash" }), "Senate"));
  $("#cb-legend").replaceChildren(...leg);
  // notes: the unfinished Congress, the gaps, the partial months, post-close days
  const nu = newestUnfinished(S.c);
  if (nu && S.d !== "whole" && M.kind !== "level") notes.push(["key", ENACTED.has(M.id) ? `Much of what a Congress enacts comes in its last weeks. Until the ${ord(nu.n)} ends, compare at the same day.`
    : `The ${ord(nu.n)} is not over: until it ends, compare at the same day of each Congress.`]);
  if (nu && S.d === "whole") notes.push(["key", `The ${ord(nu.n)} is not over: its line ends at day ${nu.as_of_day}, with an open circle, and its total is "so far".`]);
  const gapSeen = new Set();
  for (const ch of chs) for (const g of all[ch].gaps) {
    const key = g.n + g.why;
    if (gapSeen.has(key)) continue; gapSeen.add(key);
    notes.push(["gap", `${ord(g.n)} Congress${chs.length > 1 || S.ch !== "T" ? " (" + CH_NAME[ch] + ")" : ""}: ${g.state === "not_loaded" ? "not loaded yet" : g.state === "partial" ? "partial" : "not in the record"}. ${g.why}`]);
  }
  for (const ch of chs) for (const l of all[ch].lines) if (l.partial && l.seg <= 1) notes.push(["gap", `◐ ${ord(l.n)} Congress: drawn dotted, because the record carries this only in part. ${l.src.c.why}`]);
  if (S.v === "mo" && nu) notes.push(["", `The ${ord(nu.n)}'s last month is counted only to day ${nu.as_of_day}.`]);
  if (S.al === "day" && M.kind === "count" && S.c.some((n) => docOf(n).complete && lastDay(docOf(n)) > docOf(n).days))
    notes.push(["", "A line that runs past the Congress's last day holds what the record dates in the days after it closed, such as a law signed in early January."]);
  if (M.kind === "dist") notes.push(["", "Medians are kept every ten days and on a few other days; a cut between two of them uses the one before it, and the table says which."]);
  if (S.view === "multiples") notes.push(["", `Every panel has the same scale. ${S.c.length > 1 ? `The ${ord(S.hl)}, picked out, is drawn faintly in each of the others for reference.` : ""}`]);
  $("#cb-notes").replaceChildren(...notes.map(([c, t]) => el("p", { class: c }, t)));
  $("#cb-summary").replaceChildren(...summary(M));
  if (!still() && !drawnOnce) host.querySelectorAll(".ln.draw").forEach(() => {});
  drawnOnce = true;
}

function cutline(M) {
  const nu = newestUnfinished(S.c);
  if (S.d === "whole") {
    return "Each Congress whole" + (nu ? `; the ${ord(nu.n)} so far, through day ${nu.as_of_day} of ${nu.days} (${longDate(nu.as_of)}).` : ".");
  }
  const hl = docOf(S.hl);
  const ref = nu ? docOf(nu.n) : hl;
  const head = nu && S.d === nu.as_of_day ? `The ${ord(nu.n)} through day ${S.d} of ${ref.days} (${longDate(dateOf(ref, S.d))}).` : `Day ${S.d} of each Congress.`;
  const others = S.c.filter((n) => !nu || n !== nu.n).slice(-3).reverse().map((n) => {
    const d = docOf(n), iso = dateOf(d, S.d);
    const sameMD = nu ? dateOf(ref, S.d).slice(5) === iso.slice(5) : true;
    return `the ${ord(n)}: ${longDate(iso)}${sameMD ? "" : ""}`;
  });
  const leap = nu && S.c.some((n) => n !== nu.n && dateOf(docOf(n), S.d).slice(5) !== dateOf(ref, S.d).slice(5));
  return `${head} Each other Congress at its own day ${S.d} (${others.join("; ")}${S.c.length - (nu ? 1 : 0) > 3 ? "; and so on" : ""})${leap ? ", a day earlier in a calendar where a February 29 came first" : ""}.`;
}

function drawPanel(M, P) {
  const wrap = el("div", { class: "cb-panel" });
  const host = $("#cb-panels");
  const W = Math.max(240, Math.floor((P.small ? (host.clientWidth / Math.max(1, Math.floor(host.clientWidth / 260))) - 14 : host.clientWidth / (host.dataset.n > 1 && host.clientWidth > 860 ? 2 : 1) - (host.dataset.n > 1 && host.clientWidth > 860 ? 22 : 0))));
  const H = P.small ? 150 : Math.round(Math.min(420, Math.max(240, W * (PHONE() ? 0.78 : 0.5))));
  const labelW = P.small ? 8 : (PHONE() ? 84 : 96);
  const m = { l: 46, r: labelW, t: 12, b: 26 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  wrap.append(el("h3", {}, P.title, P.sub ? " " : "", P.sub ? el("small", {}, P.sub) : null));
  const lines = P.lines.filter((l) => l.pts.length);
  let xmin = P.xmin ?? Infinity, xmax = P.xmax ?? -Infinity, ymax = P.ymax ?? 0;
  if (P.xmin == null) for (const l of lines) for (const [x, y] of l.pts) { xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); if (y != null) ymax = Math.max(ymax, y); }
  if (S.al === "date" && S.v !== "mo") { xmin = 1; xmax = Math.max(xmax, 366); }
  if (S.al === "day" && S.v !== "mo" && lines.length) { xmin = 1; }
  if (M.kind === "share" && !M.ratio) ymax = Math.min(100, Math.max(ymax, 10));
  const yMax = M.kind === "share" && !M.ratio ? Math.min(100, niceMax(ymax * 1.04)) : niceMax(ymax * 1.04);
  const sx = (x) => m.l + (xmax > xmin ? (x - xmin) / (xmax - xmin) : 0.5) * iw;
  const sy = (y) => m.t + ih - (y / yMax) * ih;
  const plot = el("div", { class: "cb-plot", tabindex: "0", role: "group", "aria-roledescription": "chart", "aria-label": `${P.title}: ${M.name}. Use the left and right arrow keys to read every Congress at one point.` });
  let s = `<svg xmlns="${SVGNS}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(summaryText(M))}" focusable="false">`;
  for (const t of ticks(yMax, P.small ? 2 : 4)) s += `<line class="g" x1="${m.l}" x2="${m.l + iw}" y1="${sy(t)}" y2="${sy(t)}"/><text class="yt" x="${m.l - 6}" y="${sy(t) + 4}">${esc(fmtY(t, M))}</text>`;
  s += `<line class="ax" x1="${m.l}" x2="${m.l + iw}" y1="${m.t + ih}" y2="${m.t + ih}"/>`;
  // x ticks
  const xt = [];
  if (S.v === "mo") { for (let x = Math.ceil(xmin); x <= xmax; x++) if ((x - 1) % (S.al === "day" ? 6 : 3) === 0) xt.push(x); }
  else if (S.al === "date") { for (let mo = 0; mo < 12; mo += P.small ? 6 : 2) xt.push(dayOfYear(`2001-${String(mo + 1).padStart(2, "0")}-01`, 2001)); }
  else { const span = Math.max(1, xmax - xmin), gap = iw < 420 ? 78 : 64;
    const step = [30, 60, 90, 100, 120, 180, 200, 365].find((st) => st / span * iw >= gap) || 365; for (let x = step; x <= xmax; x += step) xt.push(x); if (P.small) xt.splice(0, xt.length, 1, 365, 730).filter((x) => x <= xmax); }
  for (const x of xt) if (x >= xmin && x <= xmax) s += `<text class="xt" x="${sx(x)}" y="${H - 8}">${esc(P.small && S.al === "day" && S.v !== "mo" ? (x === 1 ? "Day 1" : fmt(x)) : xLabel(x))}</text>`;
  // the start of the second year in day alignment
  if (S.al === "day" && S.v !== "mo" && lines.length) { const y1 = yearSplit(lines[0].doc) + 1; if (y1 < xmax) s += `<line class="yr" x1="${sx(y1)}" x2="${sx(y1)}" y1="${m.t}" y2="${m.t + ih}"/>${P.small ? "" : `<text x="${sx(y1) + 4}" y="${m.t + 10}">Year 2</text>`}`; }
  if (!lines.length) {
    const why = P.gaps && P.gaps.length ? P.gaps[0].why : "No Congress on the page has this figure.";
    s += `<text class="empty" x="${m.l + iw / 2}" y="${m.t + ih / 2}">${esc(P.small ? "No record" : "No line to draw here.")}</text>`;
    if (!P.small) s += `<text class="empty" x="${m.l + iw / 2}" y="${m.t + ih / 2 + 20}">${esc(why.length > 90 ? why.slice(0, 88) + "…" : why)}</text>`;
  }
  // the cut day (same-day comparisons in day alignment): a brass hairline; what lies after it fades
  const cutX = (S.d !== "whole" && S.al === "day" && S.v !== "mo" && M.kind !== "dist") ? S.d : (S.d !== "whole" && M.kind === "dist" ? S.d : null);
  const clipId = "cbclip" + Math.random().toString(36).slice(2, 8);
  if (cutX != null) s += `<defs><clipPath id="${clipId}a"><rect class="clipa" x="0" y="0" width="${sx(Math.min(cutX, xmax))}" height="${H}"/></clipPath><clipPath id="${clipId}b"><rect class="clipb" x="${sx(Math.min(cutX, xmax))}" y="0" width="${W}" height="${H}"/></clipPath></defs>`;
  // bands: the picked-out Congress's middle half, for medians
  if (M.kind === "dist") for (const l of lines.filter((x) => x.n === S.hl)) {
    const q = l.pts.filter((p) => p[2] && p[2].q1 != null);
    if (q.length > 1) s += `<path class="band" d="M${q.map((p) => `${sx(p[0])},${sy(p[2].q3)}`).join("L")}L${q.slice().reverse().map((p) => `${sx(p[0])},${sy(p[2].q1)}`).join("L")}Z"/>`;
  }
  // reference lines (multiples: the picked-out Congress in every other panel)
  for (const l of P.ref || []) s += `<path class="ln" style="stroke-opacity:.18" d="${pathD(l.pts, sx, sy, M)}"/>`;
  const order = [...lines].sort((a, b) => ({ oth: 0, pin: 1, hl: 2 })[lineRole(a.n)] - ({ oth: 0, pin: 1, hl: 2 })[lineRole(b.n)]);
  const draw = !still() && !drawnOnce;
  for (const l of order) {
    const role = P.small && P.lines.length && P.n ? (l.chamber === "S" ? "pin" : "hl") : lineRole(l.n);
    const cls = `ln ${role}${l.seg === 2 && S.al === "date" ? " y2" : ""}${P.small && l.chamber === "S" ? " y2" : ""}${l.partial ? " partial" : ""}`;
    const d = pathD(l.pts, sx, sy, M);
    const dr = draw && !cls.includes("y2") && !l.partial ? " draw" : "";
    if (role !== "oth") s += `<path class="halo" d="${d}"/>`;
    if (cutX != null) {
      s += `<path class="${cls}${dr}" data-n="${l.n}" pathLength="1" d="${d}" clip-path="url(#${clipId}a)"/>`;
      s += `<path class="${cls} after" data-n="${l.n}" d="${d}" clip-path="url(#${clipId}b)"/>`;
    } else s += `<path class="${cls}${dr}" data-n="${l.n}" pathLength="1" d="${d}"/>`;
    // an unfinished Congress ends in an open circle
    const lp = lastPoint(l.pts);
    if (lp && l.open && (S.al === "day" || l.seg === 2 || (S.al !== "day" && l.pts.length && l.seg === 1 && l.doc.as_of_day <= yearSplit(l.doc))) && S.v !== "mo") s += `<circle class="end ${role}" cx="${sx(lp[0])}" cy="${sy(lp[1])}" r="4"/>`;
  }
  // end labels, moved apart so they never overlap
  if (!P.small) {
    const labs = [];
    const others = order.filter((l) => lineRole(l.n) === "oth");
    const keepOthers = new Set((PHONE() ? others.slice(-3) : others).map((l) => l));
    for (const l of order) {
      const role = lineRole(l.n);
      if (role === "oth" && !keepOthers.has(l)) continue;
      if (S.al !== "day" && l.seg === 2 && S.al === "sess") { /* a session panel holds one segment */ }
      const lp = lastPoint(l.pts); if (!lp) continue;
      const name = `${ord(l.n)}${S.al === "date" ? " " + (l.seg === 2 ? l.doc.years[1] : l.doc.years[0]) : ""}${l.open ? " so far" : ""}`;
      labs.push({ n: l.n, role, y: sy(lp[1]), x: sx(lp[0]), text: `${name}` });
    }
    labs.sort((a, b) => a.y - b.y);
    for (let it = 0; it < 30; it++) { let moved = false; for (let i = 1; i < labs.length; i++) { if (labs[i].y - labs[i - 1].y < 14) { const mid = (labs[i].y + labs[i - 1].y) / 2; labs[i - 1].y = mid - 7; labs[i].y = mid + 7; moved = true; } } for (const b of labs) b.y = Math.max(m.t + 6, Math.min(m.t + ih, b.y)); if (!moved) break; }
    for (const b of labs) s += `<text class="lab${b.role === "oth" ? " dim" : ""}" data-n="${b.n}" x="${Math.min(b.x, m.l + iw) + 6}" y="${b.y + 4}">${esc(b.text)}</text>`;
  }
  if (cutX != null && cutX >= xmin && cutX <= xmax) s += `<g class="cutg" transform="translate(${sx(cutX)},0)"><line class="cut" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}"/>${P.small ? "" : `<text class="cut-t" x="4" y="${m.t + ih - 6}">day ${fmt(cutX)}</text>`}</g>`;
  s += `<g class="crossg" visibility="hidden"><line class="cross" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}"/></g><rect class="hit" x="${m.l}" y="0" width="${iw}" height="${H}" fill="transparent"/></svg>`;
  plot.innerHTML = s;
  wrap.append(plot);
  wireHover(plot, M, P, { sx, sy, m, iw, ih, xmin, xmax, lines, W });
  if (P.gaps && P.gaps.length && P.small && !lines.length) wrap.append(el("p", { class: "cb-note" }, P.gaps[0].why));
  wrap._geo = { sx, xmax, xmin, m, W, H, clipId };
  return wrap;
}
function lastPoint(pts) { for (let i = pts.length - 1; i >= 0; i--) if (pts[i][1] != null) return pts[i]; return null; }
function pathD(pts, sx, sy, M) {
  let d = "", pen = false;
  const stepped = S.v === "mo" || M.kind === "level";
  let prev = null;
  for (const [x, y] of pts) {
    if (y == null) { pen = false; prev = null; continue; }
    const X = sx(x).toFixed(1), Y = sy(y).toFixed(1);
    if (!pen) { d += `M${X},${Y}`; pen = true; }
    else if (stepped) d += `H${X}V${Y}`;
    else d += `L${X},${Y}`;
    prev = [X, Y];
  }
  if (stepped && prev && S.v === "mo") d += `h${(sx(2) - sx(1)).toFixed(1)}`;
  return d;
}

// the crosshair and the one tooltip with every Congress at that point
function wireHover(plot, M, P, G) {
  const svg = plot.querySelector("svg"), cross = svg.querySelector(".crossg");
  const tip = $("#cb-tip");
  const xs = [...new Set(G.lines.flatMap((l) => l.pts.filter((p) => p[1] != null).map((p) => p[0])))].sort((a, b) => a - b);
  if (!xs.length) return;
  const show = (x, fromKey) => {
    const X = G.sx(x);
    cross.setAttribute("visibility", "visible");
    cross.setAttribute("transform", `translate(${X},0)`);
    svg.querySelectorAll(".dot").forEach((d) => d.remove());
    const rows = [];
    for (const l of G.lines) {
      const p = l.pts.find((q) => q[0] === x);
      if (!p || p[1] == null) continue;
      const role = P.small && P.n ? (l.chamber === "S" ? "pin" : "hl") : lineRole(l.n);
      const c = document.createElementNS(SVGNS, "circle");
      c.setAttribute("class", `dot ${role}`); c.setAttribute("cx", X); c.setAttribute("cy", G.sy ? G.sy(p[1]) : 0); c.setAttribute("r", role === "oth" ? 3.5 : 5);
      svg.insertBefore(c, svg.querySelector(".crossg"));
      rows.push({ l, p, role });
    }
    rows.sort((a, b) => b.p[1] - a.p[1]);
    const head = pointHead(x, P, rows[0]?.l);
    tip.replaceChildren(el("h4", {}, head), el("ol", {}, rows.map(({ l, p, role }) => el("li", {}, el("i", { class: role }), el("b", {}, valText(M, p, l)),
      el("span", {}, `${P.small && P.n ? CH_NAME[l.chamber] : ord(l.n)}${S.al === "date" ? " · " + (l.seg === 2 ? l.doc.years[1] : l.doc.years[0]) : ""}${S.al === "day" && S.v !== "mo" && M.kind !== "dist" ? " · " + shortDate(dateOf(l.doc, x)) : ""}`)))));
    tip.hidden = false;
    const card = $("#cb-chart-card").getBoundingClientRect(), r = plot.getBoundingClientRect();
    const scale = r.width / G.W;
    let left = r.left - card.left + X * scale + 14;
    if (left + tip.offsetWidth > card.width - 8) left = r.left - card.left + X * scale - tip.offsetWidth - 14;
    tip.style.left = Math.max(8, left) + "px";
    tip.style.top = Math.max(8, r.top - card.top + 8) + "px";
    if (fromKey) say(head + ": " + rows.map(({ l, p }) => `the ${ord(l.n)}${S.al === "date" ? " " + (l.seg === 2 ? l.doc.years[1] : l.doc.years[0]) : ""} ${valText(M, p, l)}`).join("; ") + ".");
  };
  const hide = () => { cross.setAttribute("visibility", "hidden"); svg.querySelectorAll(".dot").forEach((d) => d.remove()); tip.hidden = true; };
  const nearest = (clientX) => {
    const r = svg.getBoundingClientRect(), x = (clientX - r.left) * (G.W / r.width);
    const v = G.xmin + (x - G.m.l) / G.iw * (G.xmax - G.xmin);
    let best = xs[0];
    for (const q of xs) if (Math.abs(q - v) < Math.abs(best - v)) best = q;
    return best;
  };
  plot.addEventListener("pointermove", (e) => { cursor = nearest(e.clientX); show(cursor); });
  plot.addEventListener("pointerdown", (e) => { cursor = nearest(e.clientX); show(cursor); });
  plot.addEventListener("pointerleave", hide);
  plot.addEventListener("blur", hide);
  plot.addEventListener("click", (e) => { const t = e.target.closest("[data-n]"); if (t && !P.small) go({ hl: +t.dataset.n }, { replace: true }); });
  plot.addEventListener("focus", () => { const start = cursor != null && xs.includes(cursor) ? cursor : (S.d !== "whole" && xs.includes(S.d) ? S.d : xs[xs.length - 1]); cursor = start; show(start, true); });
  plot.addEventListener("keydown", (e) => {
    let i = xs.indexOf(cursor);
    if (i < 0) { i = S.d !== "whole" && xs.includes(S.d) ? xs.indexOf(S.d) : xs.length - 1; cursor = xs[i]; if (!/^(Arrow|Page|Home|End)/.test(e.key)) return; }
    const big = S.v === "mo" || M.kind === "dist" ? 3 : 30;
    if (e.key === "ArrowRight") i = Math.min(xs.length - 1, i + (e.shiftKey ? big : 1));
    else if (e.key === "ArrowLeft") i = Math.max(0, i - (e.shiftKey ? big : 1));
    else if (e.key === "PageUp") i = Math.min(xs.length - 1, i + big);
    else if (e.key === "PageDown") i = Math.max(0, i - big);
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = xs.length - 1;
    else if (e.key === "Escape") { hide(); return; }
    else return;
    e.preventDefault();
    cursor = xs[i]; show(cursor, true);
  });
}
function pointHead(x, P, l) {
  if (S.v === "mo") {
    if (S.al === "day" && l) { const iso = addDays(`${l.doc.years[0]}-01-01`, 0); const y = l.doc.years[0] + Math.floor((x - 1) / 12); return `${MONTHS[(x - 1) % 12]} of year ${Math.floor((x - 1) / 12) + 1}${iso ? "" : ""} (${MONTHS[(x - 1) % 12]} ${y} in the ${ord(l.n)})`; }
    return `${MONTHS[(x - 1) % 12]}${x > 12 ? " (the January after)" : ""}`;
  }
  if (S.al === "date") { const d = new Date(Date.UTC(2001, 0, x)); return x > 365 ? "The first days of the next January" : `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`; }
  if (S.al === "sess") return `Day ${fmt(x)} of the ${P.title.toLowerCase().startsWith("first") ? "first" : "second"} session`;
  return `At day ${fmt(x)}`;
}
function valText(M, p, l) {
  if (M.kind === "dist") { const x = p[2]; return `${fmt(x.med, x.med % 1 ? 1 : 0)} ${M.unit}${x.q1 != null ? ` (middle half ${fmt(x.q1)}–${fmt(x.q3)})` : ""}`; }
  if (M.kind === "share") return fmtY(p[1], M);
  return fmtY(p[1], M);
}

// quick redraw while the day slider moves: the hairline travels, the fade follows, the table and words update
function quick() {
  dayOut();
  const M = meas(S.m);
  $("#cb-panels").querySelectorAll(".cb-panel").forEach((w) => {
    const g = w._geo; if (!g) return;
    const svg = w.querySelector("svg");
    const cg = svg.querySelector(".cutg");
    const x = g.sx(Math.min(S.d, g.xmax));
    if (cg) { cg.setAttribute("transform", `translate(${x},0)`); const t = cg.querySelector("text"); if (t) t.textContent = `day ${fmt(S.d)}`; }
    const a = svg.querySelector(".clipa"), b = svg.querySelector(".clipb");
    if (a) a.setAttribute("width", x);
    if (b) b.setAttribute("x", x);
  });
  $("#cb-cutline").textContent = cutline(M);
  drawTable();
  $("#cb-summary").replaceChildren(...summary(M));
}

// ------------------------------------------------------------------ the table
function cellsFor(M, n, ch) {
  const doc = docOf(n), src = valueSource(doc, M, ch, S.cut);
  if (src.gap) return { gap: src.gap };
  const dayV = S.d === "whole" ? null : src.at(S.d);
  const whole = src.at(src.end);
  const out = { c: src.c, src, whole, at: dayV, partial: src.c.state === "partial" };
  if (S.v === "mo" && M.kind === "count") {
    // the largest month (a count, for reading the shape; not a judgement)
    const b = new Map();
    for (let d = 1; d <= src.end; d++) { const iso = dateOf(doc, d), k = monthIndex(doc, iso); b.set(k, (b.get(k) || 0) + (src.daily[d - 1] || 0) / (src.div || 1)); }
    let bk = null, bv = -1; for (const [k, v] of b) if (v > bv) { bk = k; bv = v; }
    out.peak = { k: bk, v: bv, label: bk ? `${MON[(bk - 1) % 12]} ${doc.years[0] + Math.floor((bk - 1) / 12)}` : "" };
  }
  return out;
}
function cellText(M, x, which) {
  const v = x[which];
  if (!v || v.v == null) return { main: "no record", sub: "" };
  if (M.kind === "share") return { main: fmtY(v.v, M), sub: M.ratio ? `${fmt(v.n)} votes over ${fmt(v.d)} full days` : `${fmt(v.n)} of ${fmt(v.d)} votes` };
  if (M.kind === "dist") {
    const sub = [];
    if (v.q1 != null) sub.push(`middle half ${fmt(v.q1)}–${fmt(v.q3)}`);
    sub.push(`${fmt(v.n)} ${M.id === "t.step" ? "measures reached it" : "members"}`);
    if (v.base != null && M.id === "t.step") sub.push(`${fmt(100 * v.n / Math.max(1, v.base), 1)}% of ${fmt(v.base)} introduced`);
    if (which === "at" && v.cp !== S.d) sub.push(`as kept at day ${fmt(v.cp)}`);
    return { main: `${fmt(v.v, v.v % 1 ? 1 : 0)} ${M.unit}`, sub: sub.join("; ") };
  }
  return { main: fmtY(v.v, M), sub: "" };
}
function tableModel() {
  const M = meas(S.m), chs = chamberList();
  const rows = S.c.map((n) => {
    const doc = docOf(n);
    const cells = Object.fromEntries(chs.map((ch) => [ch, cellsFor(M, n, ch)]));
    const gap = chs.some((ch) => cells[ch].gap || cells[ch].partial);
    return { n, doc, cells, gap };
  });
  const key = (r) => {
    if (S.sort === "n") return r.n;
    const ch = S.sort.length > 1 ? S.sort[1] : chs[0];
    const x = r.cells[ch]; if (!x || x.gap) return null;
    const v = S.sort[0] === "d" ? x.at : x.whole;
    return v ? v.v : null;
  };
  const sign = S.dir === "asc" ? 1 : -1;
  const cmp = (a, b) => { const ka = key(a), kb = key(b); if (ka == null && kb == null) return b.n - a.n; if (ka == null) return 1; if (kb == null) return -1; return sign * (ka - kb) || (b.n - a.n); };
  const main = rows.filter((r) => !r.gap).sort(cmp), rest = rows.filter((r) => r.gap).sort((a, b) => b.n - a.n);
  return { M, chs, main, rest };
}
function sortOptions(chs) {
  const o = [["n", "Congress number"]];
  for (const ch of chs) {
    const suf = chs.length > 1 ? ch : "";
    const nm = chs.length > 1 ? ` (${CH_NAME[ch]})` : "";
    if (S.d !== "whole") o.push(["d" + suf, `Figure at day ${S.d}${nm}`]);
    o.push(["w" + suf, `Whole Congress${nm}`]);
  }
  return o;
}
function drawTable() {
  const { M, chs, main, rest } = tableModel();
  const sel = $("#cb-sort");
  const opts = sortOptions(chs);
  if (!opts.some(([v]) => v === S.sort)) S.sort = "n";
  sel.replaceChildren(...opts.map(([v, t]) => el("option", { value: v }, t))); sel.value = S.sort;
  $("#cb-dir").textContent = S.dir === "asc" ? "Smallest first" : "Largest first";
  if (S.sort === "n") $("#cb-dir").textContent = S.dir === "asc" ? "Oldest first" : "Newest first";
  // the table
  const t = el("table");
  t.append(el("caption", {}, `${M.name}${M.cuts.length > 1 ? " (" + M.cuts.find((c) => c.id === S.cut).name.toLowerCase() + ")" : ""}: sorted by ${opts.find(([v]) => v === S.sort)[1].toLowerCase()}, ${S.sort === "n" ? (S.dir === "asc" ? "oldest" : "newest") : (S.dir === "asc" ? "smallest" : "largest")} first. Rows with a gap sit under the rule whatever the sort.`));
  const hr = el("tr");
  const th = (label, sortKey, extra) => {
    const a = { scope: "col" };
    if (sortKey) a["aria-sort"] = S.sort === sortKey ? (S.dir === "asc" ? "ascending" : "descending") : null;
    if (!a["aria-sort"]) delete a["aria-sort"];
    return el("th", a, sortKey ? el("button", { type: "button", on: { click: () => go({ sort: sortKey, dir: S.sort === sortKey && S.dir === "desc" ? "asc" : "desc" }, { replace: true }) } }, label) : label, extra ? el("small", {}, extra) : null);
  };
  hr.append(th("Congress", "n"));
  for (const ch of chs) {
    const suf = chs.length > 1 ? ch : "", nm = chs.length > 1 ? CH_SHORT[ch] + ": " : "";
    if (S.d !== "whole") hr.append(th(`${nm}at day ${fmt(S.d)}`, "d" + suf, "each Congress's own day"));
    hr.append(th(`${nm}whole Congress`, "w" + suf, "or so far"));
    if (S.v === "mo" && M.kind === "count") hr.append(th(`${nm}largest month`, null));
  }
  hr.append(th("Record", null));
  t.append(el("thead", {}, hr));
  const rowEl = (r) => {
    const tr = el("tr", { class: lineRole(r.n) === "oth" ? null : lineRole(r.n) });
    tr.append(el("td", {}, el("button", { type: "button", class: "cb-rowbtn", "aria-label": `Pick out the ${ord(r.n)} Congress`, on: { click: () => go({ hl: r.n }, { replace: true }) } }, `${ord(r.n)}`),
      el("small", {}, `${r.doc.years[0]}–${r.doc.years[1]}${r.doc.complete ? "" : ", through " + shortDate(r.doc.as_of)}`)));
    for (const ch of chs) {
      const x = r.cells[ch];
      const n = (S.d !== "whole" ? 1 : 0) + 1 + (S.v === "mo" && M.kind === "count" ? 1 : 0);
      if (x.gap) { tr.append(el("td", { class: "gap", colspan: n }, x.gap.state === "not_loaded" ? "Not loaded yet" : "Not in the record for this Congress")); continue; }
      if (S.d !== "whole") { const c = cellText(M, x, "at"); tr.append(el("td", { class: x.partial ? "part" : null }, el("b", {}, (x.partial ? "◐ " : "") + c.main), el("small", {}, c.sub || shortDate(dateOf(r.doc, Math.min(S.d, r.doc.days)))))); }
      const w = cellText(M, x, "whole"); tr.append(el("td", { class: x.partial ? "part" : null }, el("b", {}, (x.partial ? "◐ " : "") + w.main), el("small", {}, [w.sub, r.doc.complete ? "" : "so far"].filter(Boolean).join("; "))));
      if (S.v === "mo" && M.kind === "count") tr.append(el("td", {}, x.peak ? el("b", {}, fmtY(x.peak.v, M)) : "", x.peak ? el("small", {}, x.peak.label) : ""));
    }
    const states = chs.map((ch) => r.cells[ch].gap || r.cells[ch].c);
    const worst = states.find((c) => c.state !== "ok") || states[0];
    tr.append(el("td", { class: worst.state === "ok" ? null : "part" }, worst.state === "ok" ? "Whole" : worst.state === "partial" ? "◐ Partial" : worst.state === "not_loaded" ? "Not loaded yet" : "Not in the record", el("small", {}, worst.state === "ok" ? "" : worst.why)));
    return tr;
  };
  t.append(el("tbody", {}, main.map(rowEl)));
  if (rest.length) t.append(el("tbody", { class: "gaps" }, rest.map(rowEl)));
  $("#cb-table").replaceChildren(t);
  // the cards (phones): one per Congress, with a small line through the Congress and the cut day marked
  const cards = [];
  const card = (r) => {
    const li = el("li", { class: [lineRole(r.n) === "oth" ? "" : lineRole(r.n), r.gap ? "gapcard" : ""].join(" ").trim() || null });
    li.append(el("h3", {}, el("button", { type: "button", class: "cb-rowbtn", on: { click: () => go({ hl: r.n }, { replace: true }) } }, `${ord(r.n)} Congress`), " ", el("small", {}, `${r.doc.years[0]}–${r.doc.years[1]}${r.doc.complete ? "" : ", so far"}`)));
    li.append(spark(M, r));
    const dl = el("dl");
    for (const ch of chs) {
      const x = r.cells[ch], nm = chs.length > 1 ? CH_SHORT[ch] + ", " : "";
      if (x.gap) { dl.append(el("dt", {}, nm.replace(/, $/, "") || "Figure"), el("dd", {}, x.gap.state === "not_loaded" ? "Not loaded yet" : "Not in the record")); continue; }
      if (S.d !== "whole") { const c = cellText(M, x, "at"); dl.append(el("dt", {}, `${nm}at day ${fmt(S.d)}`), el("dd", {}, (x.partial ? "◐ " : "") + c.main)); }
      const w = cellText(M, x, "whole"); dl.append(el("dt", {}, `${nm}${r.doc.complete ? "whole Congress" : "so far"}`), el("dd", {}, (x.partial ? "◐ " : "") + w.main));
    }
    li.append(dl);
    return li;
  };
  for (const r of main) cards.push(card(r));
  if (rest.length) { cards.push(el("li", { class: "rule", "aria-hidden": "true" })); for (const r of rest) cards.push(card(r)); }
  $("#cb-cards").replaceChildren(...cards);
  const tn = [];
  if (M.kind === "share") tn.push("Each share is printed with the counts it rests on.");
  if (rest.length) tn.push("A row under the rule has a figure the record does not carry in full, or at all, for that Congress; it is never counted as zero.");
  tn.push("No row is numbered and no colour goes to the first row: the order is only the sort you chose.");
  $("#cb-table-note").textContent = tn.join(" ");
}
function spark(M, r) {
  const ch = chamberList()[0], x = r.cells[ch];
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("viewBox", "0 0 120 36"); svg.setAttribute("aria-hidden", "true");
  if (!x || x.gap) return svg;
  const src = x.src, pts = [];
  const end = src.end;
  for (let d = 1; d <= end; d += Math.max(1, Math.floor(end / 60))) { const v = src.at(d).v; if (v != null) pts.push([d, v]); }
  const lv = src.at(end).v; if (lv != null) pts.push([end, lv]);
  if (M.kind === "dist") { pts.length = 0; for (const [d, q] of src.pts) if (q.n) pts.push([d, q.med]); }
  const ymax = Math.max(1e-9, ...pts.map((p) => p[1]));
  const maxD = Math.max(...S.c.map((n) => lastDay(docOf(n))));
  const sx = (d) => 2 + (d - 1) / Math.max(1, maxD - 1) * 116, sy = (v) => 33 - v / ymax * 30;
  const p = document.createElementNS(SVGNS, "path");
  p.setAttribute("d", pts.map((q, i) => `${i ? "L" : "M"}${sx(q[0]).toFixed(1)},${sy(q[1]).toFixed(1)}`).join(""));
  p.setAttribute("class", "ln " + lineRole(r.n));
  svg.append(p);
  if (S.d !== "whole") { const l = document.createElementNS(SVGNS, "line"); l.setAttribute("class", "cut"); l.setAttribute("x1", sx(S.d)); l.setAttribute("x2", sx(S.d)); l.setAttribute("y1", 2); l.setAttribute("y2", 34); svg.append(l); }
  return svg;
}

// ------------------------------------------------------------------ words: the summary, the CSV files
function summaryText(M) { return summary(M).map((n) => n.textContent).join(""); }
function summary(M) {
  const { chs, main, rest } = tableModel();
  const parts = [];
  const when = S.d === "whole" ? "for each whole Congress (an unfinished one so far)" : `at day ${fmt(S.d)} of each Congress`;
  parts.push(el("b", {}, `In words: ${M.name.toLowerCase()}${M.cuts.length > 1 ? " (" + M.cuts.find((c) => c.id === S.cut).name.toLowerCase() + ")" : ""}, ${when}`), ". ");
  for (const ch of chs) {
    const bits = [];
    for (const r of main) { const x = r.cells[ch]; if (x.gap) continue; const c = cellText(M, x, S.d === "whole" ? "whole" : "at"); bits.push(`the ${ord(r.n)} ${c.main}`); }
    if (bits.length) parts.push(`${chs.length > 1 || S.ch === "T" ? CH_NAME[ch] + ": " : ""}${bits.join("; ")}. `);
  }
  if (rest.length) parts.push(`Not shown in full: ${rest.map((r) => "the " + ord(r.n)).join(", ")}. `);
  parts.push(`In the order of the table below (sorted by ${sortOptions(chs).find(([v]) => v === S.sort)[1].toLowerCase()}). This is a count; what it cannot tell you is one tap away under the measure.`);
  return parts.map((p) => typeof p === "string" ? document.createTextNode(p) : p);
}
const csvCell = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function tableCSV() {
  const { M, chs, main, rest } = tableModel();
  const head = ["congress", "first_year", "complete", "through", "measure", "cut", "chamber", "day", "value_at_day", "value_whole_or_so_far", "unit", "record", "method"];
  const out = [head.join(",")];
  for (const r of [...main, ...rest]) for (const ch of chs) {
    const x = r.cells[ch];
    const st = x.gap ? x.gap.state : x.c.state;
    const at = x.gap || S.d === "whole" ? "" : x.at && x.at.v != null ? x.at.v : "";
    const wh = x.gap ? "" : x.whole && x.whole.v != null ? x.whole.v : "";
    out.push([r.n, r.doc.years[0], r.doc.complete, r.doc.as_of, M.id, S.cut, ch, S.d, at, wh, M.unit, st === "ok" ? "whole" : st, MAN.method].map(csvCell).join(","));
  }
  return out.join("\n") + "\n";
}
function dailyCSV() {
  const M = meas(S.m), chs = chamberList();
  const out = [["congress", "day", "date", "chamber", "measure", "cut", "value", "view", "unit", "method"].join(",")];
  for (const n of S.c) for (const ch of chs) {
    const doc = docOf(n), src = valueSource(doc, M, ch, S.cut);
    if (src.gap) { out.push([n, "", "", ch, M.id, S.cut, "", src.gap.state, M.unit, MAN.method].map(csvCell).join(",")); continue; }
    if (M.kind === "dist") { for (const [d, x] of src.pts) out.push([n, d, dateOf(doc, d), ch, M.id, S.cut, x.n ? x.med : "", "median", M.unit, MAN.method].map(csvCell).join(",")); continue; }
    for (let d = 1; d <= src.end; d++) {
      const v = src.at(d).v;
      const daily = M.kind === "count" ? (src.daily[d - 1] || 0) / (src.div || 1) : "";
      out.push([n, d, dateOf(doc, d), ch, M.id, S.cut, v == null ? "" : +v.toFixed(4), M.kind === "count" ? "running total" : M.kind === "share" ? "share so far" : "on the day", M.unit, MAN.method].map(csvCell).join(","));
      if (M.kind === "count" && daily) out[out.length - 1] += "";
    }
  }
  return out.join("\n") + "\n";
}

// ------------------------------------------------------------------ sources and how we count
function drawSources() {
  const M = meas(S.m);
  const box = $("#cb-src-body");
  const parts = [];
  parts.push(el("p", {}, "Every figure here is counted from the public record, the same record the rest of the site reads, and labelled Analysis because the counting is ours. Method version ", el("b", {}, MAN.method), ". Day 1 is each Congress's first day, January 3 of its first year; a Congress runs about 730 days."));
  parts.push(el("h3", {}, "Sources"));
  parts.push(el("ul", { class: "cb-list cb-src" }, Object.values(MAN.sources).map((s) => el("li", {}, el("a", { href: s.url, rel: "noopener" }, s.name), ` (${s.kind === "official" ? "official" : "secondary, kept from official records"})`))));
  parts.push(el("h3", {}, "The Congresses loaded"));
  const t = el("table");
  t.append(el("thead", {}, el("tr", {}, ...["Congress", "Read through", "Record loaded", "Fingerprint of the figures' inputs", "File size"].map((h) => el("th", { scope: "col" }, h)))));
  t.append(el("tbody", {}, MAN.congresses.slice().reverse().map((c) => { const d = docOf(c.n); return el("tr", {},
    el("td", {}, `${ord(c.n)} (${d.years[0]}–${d.years[1]})`), el("td", {}, d.complete ? "the whole Congress" : `day ${d.as_of_day} of ${d.days} (${shortDate(d.as_of)})`),
    el("td", {}, d.fingerprint.load_log ? shortDate(d.fingerprint.load_log.slice(0, 10)) : "no record"), el("td", {}, el("code", {}, d.fingerprint.inputs_sha256.slice(0, 16) + "…")), el("td", {}, `${fmt(c.bytes / 1000)} KB`)); })));
  parts.push(el("div", { class: "cb-table-wrap" }, t));
  parts.push(el("p", {}, "The fingerprint is a SHA-256 of every record each Congress's figures were counted from, so it changes when the record changes and not otherwise. Earlier Congresses appear here as each one's load is checked against the official roll-call files."));
  const gapped = MAN.congresses.filter((c) => (docOf(c.n).gaps || []).length);
  if (gapped.length) {
    parts.push(el("h3", {}, "What a chamber itself does not publish"));
    parts.push(el("ul", { class: "cb-list" }, gapped.flatMap((c) => docOf(c.n).gaps.map((g) => el("li", {}, el("b", {}, `${ord(c.n)}: `), g.words, " Every figure that needs those votes says so where it is shown.")))));
  }
  parts.push(el("h3", {}, `This measure, Congress by Congress: ${M.name}`));
  parts.push(el("ul", { class: "cb-list" }, MAN.congresses.slice().reverse().map((c) => { const d = docOf(c.n); const cv = d.coverage[M.id] || { state: "not_loaded", why: "" };
    const by = cv.by ? " " + Object.entries(cv.by).map(([ch, x]) => `${CH_NAME[ch]}: ${x.why}`).join(" ") : "";
    return el("li", {}, el("b", {}, `${ord(c.n)}: `), cv.state === "ok" ? "whole. " : cv.state === "partial" ? "◐ partial. " : cv.state === "not_loaded" ? "not loaded yet. " : "not in the record. ", cv.why || "", by); })));
  parts.push(el("h3", {}, "Our counts against the record's own"));
  const ct = el("table");
  ct.append(el("thead", {}, el("tr", {}, ...["Congress", "Line", "The record's figure", "Ours", "", "Note"].map((h) => el("th", { scope: "col" }, h)))));
  ct.append(el("tbody", {}, MAN.congresses.slice().reverse().flatMap((c) => docOf(c.n).control.map((x) => el("tr", {},
    el("td", {}, ord(c.n)), el("td", {}, x.line), el("td", {}, fmt(x.theirs)), el("td", {}, fmt(x.ours)), el("td", { class: x.equal ? "ok" : "diff" }, x.equal ? "equal" : "differs"), el("td", {}, x.note || ""))))));
  parts.push(el("div", { class: "cb-table-wrap" }, ct));
  parts.push(el("p", {}, "A difference is reported here, never patched. Each chamber's own year-end totals (the Congressional Record's Résumé of Congressional Activity) will stand beside ours once that source is approved."));
  parts.push(el("h3", {}, "Not loaded yet, and why"));
  parts.push(el("ul", { class: "cb-list" }, MAN.not_loaded.map((x) => el("li", {}, el("b", {}, x.what + ". "), x.why))));
  if (MAN.skipped && MAN.skipped.length) parts.push(el("p", {}, `Congresses whose record is still being loaded or checked: ${MAN.skipped.map((s) => ord(s.n)).join(", ")}. They appear here once their check passes.`));
  parts.push(el("h3", {}, "How the comparison is kept fair"));
  parts.push(el("ul", { class: "cb-list" }, [
    "At the same day: while a Congress is unfinished, every other Congress is cut at the same day of its own term, and the page prints each one's own date for that day.",
    "A figure the record does not carry for a Congress is a gap, never a zero: no line is drawn, and the table says why.",
    "Where the record carries a figure only in part, it is drawn dotted and marked ◐, and it never takes part in a sort.",
    "Nothing on this page is coloured red or blue: Congresses are not parties. The picked-out Congress is green, the pinned one brass, the rest ink.",
    "Nothing about you leaves this device. The address holds only your choices; the set of Congresses is kept on this device only if you ask, and one button forgets it.",
  ].map((t) => el("li", {}, t))));
  parts.push(el("p", {}, "Download every number: the two buttons above the table give the table and the day-by-day figures behind the picture as CSV files."));
  box.replaceChildren(...parts);
}

load();
