// Congress by Congress, the second way in: "Field by field". One engine crosses any two fields of a cube and counts any
// of its measures, as a heat map, a tree map or a matrix table. It knows nothing about any one cube: the fields, the
// measures, their roll-ups, the list behind a cell and the starting points all come from the cube files themselves
// (tools/compare_work/CUBE_CONTRACT.md is the shape), so a new cube in the data folder appears here with no change to
// this file. Every choice lives in the address (#way=fields&x=measures&g=heat&r=group&cl=congress&n=law...), so a view
// can be shared and Back works. Nothing about the reader leaves the device. Measure, never judge: a table opens in a
// neutral order, a reader may sort it, and no word here calls anything better or worse.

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
  for (const k of kids.flat(3)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
};
const ord = (n) => n + ((n % 100 >= 11 && n % 100 <= 13) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" })[n % 10] || "th");
const fmt = (v, dec = 0) => (v == null || Number.isNaN(v)) ? "" : Number(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}, ${iso.slice(0, 4)}`;
const addDays = (iso, d) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + d * 864e5).toISOString().slice(0, 10);
const PHONE = () => matchMedia("(max-width:699px)").matches;
const WIDE = () => matchMedia("(min-width:1080px)").matches;
const still = () => { const h = document.documentElement.dataset; return h.motion === "reduced" || h.calm === "on" || matchMedia("(prefers-reduced-motion: reduce)").matches; };
const lower = (s) => !s || /^(Congress|House|Senate|President)\b/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : (many || one + "s")}`;

let MAN = null;                 // the manifest (shared with the first way in)
const CUBES = new Map();        // "id|n" -> a cube, prepared; null when it could not be read
const LISTS = new Map();        // "id|n" -> a list file
const TALLY = new Map();        // "id|n|spec" -> Map(rowKey|colKey -> Float64Array of measures)
let S = null;                   // the view, from the address
let V = null;                   // the view's model (rows, columns, values)
let turn = 0;                   // the newest route() wins
let picked = null;              // the cell or block whose exact figures are open
let allRows = false;            // a long table shows its first rows until the reader asks for all of them
const ROW_CAP = 150;
let filterField = "";           // the field whose values the "Only" picker is showing

// ------------------------------------------------------------------------------------------------ cubes
function entry(id) { return (MAN.cubes || []).find((c) => c.id === id); }
function has(id, n) { const e = entry(id); return !!(e && e.files[String(n)]); }
async function getCube(id, n) {
  const k = id + "|" + n;
  if (CUBES.has(k)) return CUBES.get(k);
  let cube = null;
  try {
    const r = await fetch("data/" + entry(id).files[String(n)].file);
    if (r.ok) cube = prepare(await r.json());
  } catch (e) { cube = null; }
  CUBES.set(k, cube);
  return cube;
}
// A cube's fields by level. A field with roll-ups ("parents") gives one level each: leaf first, then each parent.
function prepare(cube) {
  const L = new Map();
  cube.dims.forEach((dim, di) => {
    let up = dim.values.map((_, i) => i), node = dim, depth = 0, child = null;
    while (node) {
      L.set(node.id, { id: node.id, name: node.name, about: node.about || "", di, depth, values: node.values,
        keys: node.keys || node.values.map((_, i) => String(i)), short: node.short || null, many: node.many || null,
        sort: node.sort || null, map: node.map || null, up, child, parent: node.parents ? node.parents.id : null,
        of: node.parents ? node.parents.of : null, party: !!dim.party, ends: depth === 0 ? (dim.ends || null) : null, dim: dim.id });
      if (node.parents) { const of = node.parents.of; up = up.map((i) => of[i]); }
      child = node.id; node = node.parents; depth++;
    }
  });
  cube.L = L;
  cube.nd = cube.dims.length;
  cube.mi = new Map(cube.measures.map((m, i) => [m.id, i]));
  cube.dayDim = cube.dims.findIndex((d) => d.ends);
  cube.sets = cube.sets || []; cube.ratios = cube.ratios || [];
  return cube;
}
function fieldsOf(cube) {
  const out = [{ id: "congress", name: "Congress", kind: "congress" }];
  for (const d of cube.dims) {
    const ch = []; let node = d;
    while (node) { ch.push(node); node = node.parents; }
    for (const lv of ch.reverse()) out.push({ id: lv.id, name: lv.name, kind: "level", dim: d.id });
  }
  for (const s of cube.sets) out.push({ id: "@" + s.id, name: s.name, kind: "set", set: s });
  return out;
}
const countables = (cube) => [...cube.measures.filter((m) => !m.hidden).map((m) => ({ ...m, ratio: false })), ...cube.ratios.map((r) => ({ ...r, ratio: true }))];
const countOf = (cube, id) => countables(cube).find((m) => m.id === id);
const dimOfField = (cube, id) => { const lv = cube.L.get(id); return lv ? lv.dim : (id === "congress" ? "congress" : id.startsWith("@") ? "@" : null); };
// the levels from one level down to the leaf of its field: [level, its child, ...]
function chainDown(cube, id) { const out = []; let lv = cube.L.get(id); while (lv) { out.push(lv); lv = lv.child ? cube.L.get(lv.child) : null; } return out; }

// ------------------------------------------------------------------------------------------------ adding up
// Every row of a cube that passes the filters and the day, added into (row key | column key) cells, at every level of
// the row field at once, so opening a row needs no second pass. "*" is the total on that side.
function tally(cube, spec) {
  const out = new Map(), nd = cube.nd, nm = cube.measures.length;
  const ends = cube.dayDim >= 0 ? cube.dims[cube.dayDim].ends : null;
  const filters = spec.filters.map((f) => { const lv = cube.L.get(f.lv); return lv ? { lv, set: new Set(f.keys.map((k) => lv.keys.indexOf(k)).filter((i) => i >= 0)) } : null; }).filter(Boolean);
  const rowLv = spec.rows.map((id) => cube.L.get(id)).filter(Boolean), colLv = spec.col ? cube.L.get(spec.col) : null;
  for (const row of cube.rows) {
    if (spec.at != null && ends) { const e = ends[row[cube.dayDim]]; if (e == null || e > spec.at) continue; }
    let ok = true;
    for (const f of filters) if (!f.set.has(f.lv.up[row[f.lv.di]])) { ok = false; break; }
    if (!ok) continue;
    const rks = ["*"]; for (const lv of rowLv) rks.push(lv.id + "." + lv.keys[lv.up[row[lv.di]]]);
    const cks = colLv ? ["*", colLv.keys[colLv.up[row[colLv.di]]]] : ["*"];
    for (const rk of rks) for (const ck of cks) {
      const k = rk + "|" + ck;
      let v = out.get(k); if (!v) out.set(k, v = new Float64Array(nm));
      for (let j = nd; j < row.length; j++) v[j - nd] += row[j];
    }
  }
  return out;
}
function tallyFor(n) {
  const cube = CUBES.get(S.x + "|" + n);
  if (!cube) return null;
  const spec = { rows: V.rowLevels, col: V.colLevel, filters: V.filters, at: S.at === "whole" ? null : S.at };
  const k = `${S.x}|${n}|${JSON.stringify(spec)}`;
  if (!TALLY.has(k)) { if (TALLY.size > 60) TALLY.clear(); TALLY.set(k, tally(cube, spec)); }
  return TALLY.get(k);
}
// one figure: Congress n, row key, column key, and what is counted. {v, num, den} (num and den for a share).
function figure(n, rk, ck, count) {
  const t = tallyFor(n), cube = CUBES.get(S.x + "|" + n);
  if (!t || !cube) return null;
  const vec = t.get(rk + "|" + ck);
  const at = (id) => { const i = cube.mi.get(id); return vec && i != null ? vec[i] : 0; };
  if (count.ratio) { const num = at(count.num), den = at(count.den); return { v: den ? (count.unit === "percent" ? 100 : 1) * num / den : null, num, den }; }
  return { v: at(count.id) };
}

// ------------------------------------------------------------------------------------------------ the address
const GS = ["heat", "tree", "matrix", "map"];
const G_NAME = { heat: "Heat map", tree: "Tree map", matrix: "Matrix table", map: "Map" };
// the fields of a cube a map can show: a level whose keys are places on a map the page holds (the states, by postal code)
const mapLevels = (cube) => fieldsOf(cube).filter((f) => f.kind === "level" && cube.L.get(f.id).map && MAN.maps && MAN.maps[cube.L.get(f.id).map]);
function parse() {
  const p = new URLSearchParams(location.hash.replace(/^#/, ""));
  const out = {};
  if (p.get("c")) { const set = new Set(); for (const part of p.get("c").split(",")) { const r = part.match(/^(\d+)-(\d+)$/); if (r) for (let i = +r[1]; i <= +r[2]; i++) set.add(i); else if (/^\d+$/.test(part)) set.add(+part); } out.c = [...set]; }
  for (const k of ["x", "g", "r", "cl", "n", "sh", "s"]) if (p.get(k)) out[k] = p.get(k);
  if (p.get("at")) out.at = p.get("at") === "whole" ? "whole" : +p.get("at");
  if (p.get("hl")) out.hl = +p.get("hl");
  if (p.has("pin")) out.pin = p.get("pin") === "prev" ? "prev" : (+p.get("pin") || null);
  const pairs = (s) => (s || "").split(",").map((x) => x.split(".")).filter((x) => x.length === 2 && x[0] && x[1]);
  out.open = pairs(p.get("open")); out.only = pairs(p.get("only")); out.z = (p.get("z") || "").split("/").map((x) => x.split(".")).filter((x) => x.length === 2 && x[0] && x[1]);
  return out;
}
function ranges(list) {
  const out = []; let a = null, b = null;
  for (const n of list) { if (a == null) { a = b = n; } else if (n === b + 1) b = n; else { out.push(a === b ? a : `${a}-${b}`); a = b = n; } }
  if (a != null) out.push(a === b ? a : `${a}-${b}`);
  return out.join(",");
}
function toHash(s) {
  const parts = ["way=fields", "x=" + s.x, "g=" + s.g, "r=" + encodeURIComponent(s.r), "cl=" + encodeURIComponent(s.cl), "n=" + s.n, "sh=" + s.sh, "at=" + s.at, "c=" + ranges(s.c), "hl=" + s.hl];
  if (s.pin) parts.push("pin=" + s.pin);
  if (s.open.length) parts.push("open=" + s.open.map((x) => x.join(".")).join(","));
  if (s.only.length) parts.push("only=" + s.only.map((x) => x.join(".")).join(","));
  if (s.z.length) parts.push("z=" + s.z.map((x) => x.join(".")).join("/"));
  if (s.s) parts.push("s=" + encodeURIComponent(s.s));
  return "#" + parts.join("&");
}
const avail = () => MAN.congresses.map((c) => c.n).sort((a, b) => a - b);
const congress = (n) => MAN.congresses.find((c) => c.n === n);
const kept = () => window.__cbc.kept();

// the last 30-day mark every unfinished Congress in view has reached (the fairness rule: the same day of each Congress)
function sameDay(cube, scope) {
  if (cube.dayDim < 0) return null;
  const ends = cube.dims[cube.dayDim].ends.filter((e) => e != null);
  const open = scope.map(congress).filter((c) => c && !c.complete);
  if (!open.length) return null;
  const lim = Math.min(...open.map((c) => c.as_of_day));
  const ok = ends.filter((e) => e <= lim);
  return ok.length ? ok[ok.length - 1] : null;
}
function scopeOf(s) {
  if (s.g === "tree" || s.g === "map") return s.pin ? [s.hl, s.pin] : [s.hl];
  return (s.r === "congress" || s.cl === "congress") ? s.c : [s.hl];
}
// Makes any address a valid view of the cube (unknown fields fall back to the cube's own starting view).
async function normalize(raw) {
  const A = avail();
  const cubes = MAN.cubes || [];
  let x = cubes.some((c) => c.id === raw.x) ? raw.x : (cubes[0] ? cubes[0].id : null);
  if (!x) return null;
  const inCube = A.filter((n) => has(x, n));
  let c = (raw.c || kept() || A).filter((n) => A.includes(n));
  if (!c.length) c = A.slice();
  c = [...new Set(c)].sort((a, b) => a - b);
  const usable = c.filter((n) => inCube.includes(n));
  let hl = usable.includes(raw.hl) ? raw.hl : (usable[usable.length - 1] ?? inCube[inCube.length - 1]);
  if (hl == null) return null;
  if (!c.includes(hl)) c = [...c, hl].sort((a, b) => a - b);
  const cube = await getCube(x, hl);
  if (!cube) return null;
  const start = cube.start || {};
  const fields = fieldsOf(cube);
  let g = GS.includes(raw.g) ? raw.g : (GS.includes(start.g) ? start.g : "heat");
  const places = mapLevels(cube);
  if (g === "map" && !places.length) g = "heat";
  const isField = (id) => fields.some((f) => f.id === id);
  const firstLevel = fields.find((f) => f.kind === "level");
  let r = isField(raw.r) ? raw.r : (isField(start.r) ? start.r : firstLevel.id);
  let cl = isField(raw.cl) ? raw.cl : (isField(start.cl) && start.cl !== r ? start.cl : "congress");
  if (g === "tree" && !cube.L.get(r)) r = isField(start.r) && cube.L.get(start.r) ? start.r : firstLevel.id;
  if (g === "tree" && cl.startsWith("@")) cl = "congress";
  if (g === "map") { if (!places.some((f) => f.id === r)) r = places[0].id; cl = "congress"; }
  if (dimOfField(cube, r) === dimOfField(cube, cl)) cl = r === "congress" ? firstLevel.id : "congress";
  const list = countables(cube);
  let n = list.some((m) => m.id === raw.n) ? raw.n : (list.some((m) => m.id === start.n) ? start.n : list[0].id);
  if (g === "tree" && countOf(cube, n).ratio) n = countOf(cube, n).num;
  const setAxis = r.startsWith("@") || cl.startsWith("@");
  let sh = ["n", "col", "row"].includes(raw.sh) ? raw.sh : "n";
  if (!setAxis && countOf(cube, n).ratio) sh = "n";
  if (r.startsWith("@") && sh === "col") sh = "n";
  if (cl.startsWith("@") && sh === "row") sh = "n";
  if (g === "tree" || g === "map") sh = "n";
  const beside = g === "tree" || g === "map";       // these pictures show one Congress, or two side by side
  let pin = raw.pin === "prev" ? (usable[usable.indexOf(hl) - 1] ?? null) : (usable.includes(raw.pin) && raw.pin !== hl ? raw.pin : null);
  if (!beside) pin = usable.includes(raw.pin) && raw.pin !== hl ? raw.pin : (raw.pin === "prev" ? null : pin);
  const scope = scopeOf({ g, r, cl, c: usable, hl, pin });
  const ends = cube.dayDim >= 0 ? cube.dims[cube.dayDim].ends.filter((e) => e != null) : [];
  const sd = sameDay(cube, scope);
  let at = "whole";
  if (ends.length) {
    if (raw.at === "whole") at = "whole";
    else if (Number.isFinite(raw.at)) { const lim = sd ?? ends[ends.length - 1]; const ok = ends.filter((e) => e <= Math.min(raw.at, lim)); at = ok.length ? ok[ok.length - 1] : ends[0]; }
    else at = sd != null && scope.length > 1 ? sd : "whole";
  }
  const keyOk = ([lv, key]) => cube.L.has(lv) && cube.L.get(lv).keys.includes(key);
  const only = (raw.only || []).filter(keyOk);
  const rowChain = chainDown(cube, r).map((l) => l.id);
  const open = (raw.open || []).filter((p) => keyOk(p) && rowChain.includes(p[0]) && cube.L.get(p[0]).child);
  let z = [];
  if (g === "tree") { const zs = (raw.z || []).filter(keyOk); for (let i = 0; i < zs.length; i++) { if (zs[i][0] !== rowChain[i]) break; z.push(zs[i]); } }
  const s = typeof raw.s === "string" && /^[^~]+~[ad]$/.test(raw.s) && g === "matrix" ? raw.s : "";
  return { x, g, r, cl, n, sh, at, c, hl, pin, open, only, z, s };
}
function go(patch, opts = {}) {
  const next = { ...S, ...patch };
  normalize(next).then((s) => {
    if (!s) return;
    const h = toHash(s);
    if (h === location.hash) { route(); return; }
    if (opts.replace) { history.replaceState(null, "", h); route(); } else location.hash = h;
  });
}
const hrefFor = (patch) => toHash({ ...S, ...patch });

// ------------------------------------------------------------------------------------------------ the view's model
// rows and columns are lists of {key, label, ...}; a value is looked up by Congress, row key, column key and count.
function axisOf(levelId, cubes) {
  // the values of one level across the Congresses in view, by key: the newest Congress's order first, then any other.
  // A level that carries "sort" (members: family name) is put back in that neutral order after the joining, inside
  // its parent (state), so a table of the same people across Congresses still opens by state, then family name.
  const seen = new Map();
  let sorted = false, parentId = null;
  for (const cube of cubes) {
    const lv = cube.L.get(levelId); if (!lv) continue;
    const up = lv.parent ? cube.L.get(lv.parent) : null;
    if (lv.sort) sorted = true;
    parentId = lv.parent || parentId;
    lv.keys.forEach((k, i) => { if (!seen.has(k)) seen.set(k, { key: k, label: lv.values[i], short: lv.short ? lv.short[i] : null, parentKey: up ? up.keys[lv.of[i]] : null, sort: lv.sort ? lv.sort[i] : null, i }); });
  }
  const out = [...seen.values()];
  if (sorted && cubes.length > 1) {
    const rank = new Map(parentId ? axisOf(parentId, cubes).map((p, i) => [p.key, i]) : []);
    const r = (v) => rank.has(v.parentKey) ? rank.get(v.parentKey) : 1e9;
    out.sort((a, b) => r(a) - r(b) || String(a.sort ?? a.label).localeCompare(String(b.sort ?? b.label), "en") || a.label.localeCompare(b.label, "en"));
  }
  return out;
}
function build() {
  const lead = CUBES.get(S.x + "|" + S.hl);
  const count = countOf(lead, S.n);
  const scope = scopeOf(S).filter((n) => has(S.x, n));
  const cubes = [...scope].sort((a, b) => b - a).map((n) => CUBES.get(S.x + "|" + n)).filter(Boolean);
  const rowField = fieldsOf(lead).find((f) => f.id === S.r), colField = fieldsOf(lead).find((f) => f.id === S.cl);
  // a count may say what it is counted over ("only": voting members, for anything about votes) and carry a sentence
  // for the face of every view of it ("face"): the cube's own words, applied here whatever the cube
  const counted = rowField.kind === "set" ? rowField.set.measures.map((id) => lead.measures.find((m) => m.id === id))
    : colField.kind === "set" ? colField.set.measures.map((id) => lead.measures.find((m) => m.id === id)) : [count];
  const sameOnly = counted.every((m) => JSON.stringify(m.only || []) === JSON.stringify(counted[0].only || []));
  const forced = (sameOnly ? (counted[0].only || []) : []).filter(([lv, key]) => lead.L.has(lv) && lead.L.get(lv).keys.includes(key));
  const reader = S.only.filter(([lv]) => !forced.some((f) => f[0] === lv));
  V = { lead, count, scope, cubes, rowField, colField,
    rowLevels: rowField.kind === "level" ? chainDown(lead, S.r).map((l) => l.id) : [],
    colLevel: colField.kind === "level" ? S.cl : null,
    forced, faces: [...new Set(counted.map((m) => m.face).filter(Boolean))],
    filters: groupFilters([...reader, ...forced]), missing: scopeOf(S).filter((n) => !CUBES.get(S.x + "|" + n)) };
  const congCol = (n) => { const c = congress(n); return { key: String(n), label: ord(n), short: String(n), sub: `${c.years ? c.years[0] : c.start.slice(0, 4)}–${String((c.years ? c.years[1] : +c.start.slice(0, 4) + 1) + 1).slice(2)}`, cong: n, open: !c.complete, missing: !CUBES.get(S.x + "|" + n) }; };
  const setCols = (f) => f.set.measures.map((id) => { const m = lead.measures.find((q) => q.id === id); return { key: id, label: m.name, short: m.short || null, measure: { ...m, ratio: false } }; });
  const flat = (f, levelId) => f.kind === "congress" ? S.c.filter((n) => has(S.x, n)).map(congCol) : f.kind === "set" ? setCols(f) : axisOf(levelId, cubes);
  V.cols = flat(colField, S.cl);
  // rows: a level's values, each one opening onto the level below it
  const open = new Set(S.open.map((p) => p.join(".")));
  const some = (rk) => scope.some((n) => { const t = tallyFor(n); const v = t && t.get(rk + "|*"); return v && v.some((x) => x); });
  V.hidden = 0;
  if (rowField.kind === "level") {
    const AX = new Map(), ax = (id) => { if (!AX.has(id)) AX.set(id, axisOf(id, cubes)); return AX.get(id); };
    const kidsOf = (levelId, key) => { const lv = lead.L.get(levelId); return lv.child ? ax(lv.child).filter((v) => v.parentKey === key) : []; };
    // a level that only repeats the row above it (one value, the same name) is passed over, and opens nothing by itself
    const real = (levelId, v) => { const ks = kidsOf(levelId, v.key); if (!ks.length) return false; return ks.length === 1 && ks[0].label === v.label ? real(lead.L.get(levelId).child, ks[0]) : true; };
    const walk = (levelId, parentKey, depth, path, parentLabel) => {
      const lv = lead.L.get(levelId);
      const vals = ax(levelId).filter((v) => parentKey == null || v.parentKey === parentKey);
      if (parentLabel != null && vals.length === 1 && vals[0].label === parentLabel) return lv.child ? walk(lv.child, vals[0].key, depth, path, parentLabel) : [];
      const out = [];
      for (const v of vals) {
        const rk = levelId + "." + v.key;
        if (!some(rk)) { if (depth === 0) V.hidden++; continue; }
        out.push({ ...v, rk, level: levelId, levelName: lv.name, depth, path: [...path, v.label], kidsLevel: real(levelId, v) ? lv.child : null, isOpen: open.has(rk), party: lv.party });
      }
      return out;
    };
    V.tree = { walk };
    V.top = walk(S.r, null, 0, []);
  } else V.top = flat(rowField, S.r).map((v) => ({ ...v, rk: "*", depth: 0, path: [v.label] }));
  // columns with nothing in them are left out (a Congress never is: an empty column there is a fact)
  if (colField.kind === "level") {
    const before = V.cols.length;
    V.cols = V.cols.filter((c) => scope.some((n) => { const t = tallyFor(n); const v = t && t.get("*|" + c.key); return v && v.some((x) => x); }));
    V.hiddenCols = before - V.cols.length;
    V.cols.forEach((c) => { c.party = lead.L.get(S.cl).party; });
  }
}
function groupFilters(only) {
  const by = new Map();
  for (const [lv, key] of only) { if (!by.has(lv)) by.set(lv, []); by.get(lv).push(key); }
  return [...by].map(([lv, keys]) => ({ lv, keys }));
}
// what a (row, column) pair means: which Congress, which keys, which count
function at(row, col) {
  const n = row.cong ?? col.cong ?? S.hl;
  const count = row.measure || col.measure || V.count;
  const rk = row.cong != null || row.measure ? "*" : row.rk;
  const ck = col.cong != null || col.measure ? "*" : col.key;
  return { n, count, rk, ck };
}
const cellOf = (row, col) => { const a = at(row, col); return { ...a, f: figure(a.n, a.rk, a.ck, a.count) }; };
// totals: across a field's values the total is the tally's own "*"; across Congresses it is a sum; across a set there is none
function total(row, col, side) {
  // side "row": the row's total across the columns; "col": the column's total down the rows
  const field = side === "row" ? V.colField : V.rowField;
  if (field.kind === "set") return null;
  const a = at(row || { rk: "*" }, col || { key: "*" });
  if (field.kind === "level") return figure(a.n, side === "row" ? a.rk : "*", side === "row" ? "*" : a.ck, a.count);
  // across the Congresses on the axis
  const list = (side === "row" ? V.cols : V.top).filter((x) => x.cong != null && !x.missing);
  let num = 0, den = 0, v = 0;
  for (const x of list) { const f = figure(x.cong, a.rk, a.ck, a.count); if (!f) continue; if (a.count.ratio) { num += f.num; den += f.den; } else v += f.v; }
  return a.count.ratio ? { v: den ? (a.count.unit === "percent" ? 100 : 1) * num / den : null, num, den } : { v };
}
// Is a row's (or a column's) value in a Congress's figures at all? A member who did not serve in a Congress is not a
// zero there: the cell is left empty and says so.
function absent(n, level, key) {
  const cube = CUBES.get(S.x + "|" + n), lv = cube && level ? cube.L.get(level) : null;
  if (!lv) return false;
  if (!lv.keySet) lv.keySet = new Set(lv.keys);
  return !lv.keySet.has(key);
}
function shown(row, col) {
  // the figure as the reader asked to see it: a count, or its share of the column or the row
  const c = cellOf(row, col);
  if (!c.f) return { ...c, gap: true };
  if ((col.cong != null && row.level && absent(col.cong, row.level, row.key)) || (row.cong != null && V.colLevel && absent(row.cong, V.colLevel, col.key))) return { ...c, gap: true, away: true };
  if (S.sh === "n" || c.count.ratio) return { ...c, show: c.f.v, pct: c.count.ratio && c.count.unit === "percent" };
  const t = total(row, col, S.sh === "col" ? "col" : "row");
  return { ...c, base: t ? t.v : null, show: t && t.v ? 100 * c.f.v / t.v : (c.f.v ? null : 0), pct: true };
}
const unitOf = (count, v) => count.unit === "percent" ? "" : " " + (v === 1 ? String(count.unit || "").replace(/s$/, "") : (count.unit || ""));
function fmtShown(x) {
  if (x.away) return "";
  if (x.gap) return "no record";
  if (x.show == null) return "–";
  if (x.pct) return fmt(x.show, x.show > 0 && x.show < 10 ? 1 : 0) + "%";
  return fmt(x.show, x.show % 1 ? (Math.abs(x.show) < 1 ? 2 : 1) : 0);
}
function fmtFigure(count, f) {
  if (!f || f.v == null) return "no figure";
  const dec = (v) => v % 1 ? (Math.abs(v) < 1 ? 2 : 1) : 0;
  if (count.ratio) return count.unit === "percent" ? `${fmt(f.v, 1)}% (${fmt(f.num)} of ${fmt(f.den)})` : `${fmt(f.v, dec(f.v))} ${count.unit} (${fmt(f.num, dec(f.num))} over ${fmt(f.den, dec(f.den))})`;
  return fmt(f.v, dec(f.v)) + unitOf(count, f.v);
}

// ------------------------------------------------------------------------------------------------ shading
function niceUp(x) {
  if (x <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(x))), f = x / p;
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m >= f - 1e-9) * p;
}
// class breaks: for counts, steps that widen (so small figures can still be told apart); for shares, even steps
function breaksFor(values, pct) {
  const pos = values.filter((v) => v > 0);
  if (!pos.length) return [];
  const max = Math.max(...pos);
  // a share, or any figure that is not a whole number (so many a seat), goes in even steps; whole counts in widening ones
  const even = pct || pos.some((v) => v % 1 !== 0);
  if (!even && max <= 6) return Array.from({ length: Math.ceil(max) }, (_, i) => i + 1);
  const K = 6, out = [];
  if (even) {                                 // even steps of a round size, enough of them to reach the largest
    const step = niceUp(max / K);
    for (let i = 1; i <= K && (i - 1) * step < max - 1e-9; i++) out.push(+(step * i).toFixed(4));
    out.even = true;
    return out;
  }
  const top = Math.max(K, Math.round(niceUp(max)));
  for (let i = 1; i <= K; i++) {
    const b = i === K ? top : Math.max(1, Math.round(niceUp(top * Math.pow(i / K, 2))));
    if (out.length && b <= out[out.length - 1]) continue;
    if (i < K && b >= top) continue;
    out.push(b);
  }
  return out;
}
function classOf(v, breaks) {
  if (v == null) return "qx";
  if (!(v > 0) || !breaks.length) return "q0";
  const K = breaks.length;
  let i = breaks.findIndex((b) => v <= b + 1e-9); if (i < 0) i = K - 1;
  return "q" + Math.max(1, Math.round((i + 1) * 6 / K));      // spread over the six shades
}
function legend(breaks, pct, count) {
  const box = el("div", { class: "cx-leg" });
  if (!breaks.length) return box;
  const even = pct || breaks.even;
  const f = (v) => pct ? fmt(v, v < 10 && v % 1 ? 1 : 0) + "%" : fmt(v, v % 1 ? (v < 1 ? 2 : 1) : 0);
  const items = [el("li", {}, el("i", { class: "q0" }), "0")];
  breaks.forEach((b, i) => {
    const lo = i === 0 ? (even ? 0 : 1) : (even ? breaks[i - 1] : breaks[i - 1] + 1);
    const label = even ? (i === 0 ? `up to ${f(b)}` : `${f(lo)}–${f(b)}`) : (lo === b ? f(b) : `${f(lo)}–${f(b)}`);
    items.push(el("li", {}, el("i", { class: classOf(b, breaks) }), label));
  });
  box.append(el("span", { class: "cx-leg-t" }, pct ? (count.ratio ? count.name : "Share") : `${count.name}${count.ratio ? "" : ": " + (count.unit || "count")}`), el("ol", {}, items));
  return box;
}

// ------------------------------------------------------------------------------------------------ words on the face
function cutWords() {
  const open = V.scope.map(congress).filter((c) => c && !c.complete);
  const hasDay = V.lead.dayDim >= 0;
  if (!hasDay) return { line: "Each Congress whole." + (open.length ? ` The ${open.map((c) => ord(c.n)).join(" and ")} is not over: it is counted through day ${open[0].as_of_day} of ${open[0].days} (${longDate(open[0].as_of)}), so its figures are smaller than they will be.` : ""), warn: !!open.length, kick: "each Congress whole" };
  if (S.at === "whole") return { line: "Each Congress whole." + (open.length ? ` The ${open.map((c) => ord(c.n)).join(" and ")} is not over: it is counted through day ${open[0].as_of_day} of ${open[0].days} (${longDate(open[0].as_of)}), so its figures are smaller than they will be.` : ""), warn: !!open.length, kick: open.length ? `each Congress whole; the ${ord(open[0].n)} so far` : "each Congress whole" };
  const one = V.scope.length === 1 ? congress(V.scope[0]) : null;
  const dates = one ? ` (${longDate(addDays(one.start, S.at - 1))})` : "";
  let line = one ? `The ${ord(one.n)} Congress through day ${fmt(S.at)} of its term${dates}.` : `Every Congress is counted through its own day ${fmt(S.at)}, so each is read at the same point of its two years.`;
  if (open.length && S.at < open[0].as_of_day) line += ` The ${ord(open[0].n)}'s record runs on to day ${open[0].as_of_day}; day ${fmt(S.at)} is the last 30-day mark it has passed.`;
  return { line, warn: false, kick: `at day ${fmt(S.at)} of each Congress` };
}
function onlyWords() {
  if (!V.filters.length) return "";
  return V.filters.map((f) => { const lv = V.lead.L.get(f.lv); return `${lower(lv.name)}: ${f.keys.map((k) => lv.values[lv.keys.indexOf(k)]).join(" or ")}`; }).join("; ");
}
function titleWords() {
  const c = V.count, rf = V.rowField, cf = V.colField;
  const setOn = rf.kind === "set" ? rf : cf.kind === "set" ? cf : null;
  const what = setOn ? setOn.name : c.name;
  if (S.g === "tree" || S.g === "map") {
    const who = S.pin ? `the ${ord(S.hl)} and the ${ord(S.pin)} Congress` : `the ${ord(S.hl)} Congress`;
    if (S.g === "map") return `${c.name}: ${who}, ${lower(rf.name)} by ${lower(rf.name)} on the map`;
    return `${c.name}: ${who} as blocks, by ${lower(rf.name)}${cf.kind === "level" ? ", each split by " + lower(cf.name) : ""}`;
  }
  const by = [rf, cf].filter((f) => f !== setOn).map((f) => lower(f.name));
  const who = rf.kind !== "congress" && cf.kind !== "congress" ? `, ${ord(S.hl)} Congress` : "";
  return `${what}, by ${by.join(" and ")}${who}`;
}

// ------------------------------------------------------------------------------------------------ controls
function seg(box, items, value, onPick) {
  box.replaceChildren(...items.map((it) => el("button", { type: "button", "data-v": it.v, "aria-pressed": String(it.v === value), disabled: !!it.off, title: it.off || null, on: { click: () => onPick(it.v) } }, it.label)));
}
function fillSelect(sel, groups, value) {
  sel.replaceChildren(...groups.map((g) => g.label ? el("optgroup", { label: g.label }, g.items.map((o) => el("option", { value: o.v, disabled: !!o.off }, o.label))) : g.items.map((o) => el("option", { value: o.v, disabled: !!o.off }, o.label))).flat());
  sel.value = value;
}
function controls() {
  const cube = V.lead, fields = fieldsOf(cube);
  fillSelect($("#cx-cube"), [{ items: MAN.cubes.map((c) => ({ v: c.id, label: c.name })) }], S.x);
  $("#cx-cube-why").textContent = (entry(S.x).about || "");
  const places = mapLevels(cube);
  seg($("#cx-g"), [{ v: "heat", label: "Heat map" }, { v: "tree", label: "Tree map" }, { v: "matrix", label: "Matrix table" },
    { v: "map", label: "Map", off: places.length ? null : "These figures have no field the map of the states can show." }], S.g, (g) => go({ g, z: [], s: "" }));
  const isMap = S.g === "map", tree = S.g === "tree" || isMap;      // "tree": one Congress (or two side by side), sized or shaded by one count
  $("#cx-r-lab").textContent = isMap ? "Places" : tree ? "Blocks" : "Down the side";
  $("#cx-cl-lab").textContent = isMap ? "Each map shows" : tree ? "Inside each block" : "Across";
  const opt = (f, other, role) => ({ v: f.id, label: f.kind === "set" ? `${f.name}: one ${role} each` : f.name,
    off: (dimOfField(cube, f.id) === dimOfField(cube, other) && f.id !== other) || (tree && (f.kind === "set" || (role === "row" && f.kind !== "level")))
      || (isMap && (role === "row" ? !places.some((p) => p.id === f.id) : f.kind !== "congress")) });
  fillSelect($("#cx-r"), [{ items: fields.map((f) => opt(f, S.cl, "row")) }], S.r);
  fillSelect($("#cx-cl"), [{ items: fields.map((f) => ({ ...opt(f, S.r, "column"), label: isMap && f.kind === "congress" ? "One Congress" : tree && f.kind === "congress" ? "Nothing more" : opt(f, S.r, "column").label })) }], S.cl);
  $("#cx-swap").disabled = tree;
  const setOn = V.rowField.kind === "set" || V.colField.kind === "set";
  const why = setOn ? "Each of these is counted on its own, and one measure can be in several, so they are never added together." : "";
  $("#cx-axes-why").textContent = why; $("#cx-axes-why").hidden = !why;
  const list = countables(cube);
  fillSelect($("#cx-n"), [{ items: list.filter((m) => !m.ratio).map((m) => ({ v: m.id, label: m.name })) },
    { label: "Analysis: one count over another", items: list.filter((m) => m.ratio).map((m) => ({ v: m.id, label: m.name, off: S.g === "tree" })) }].filter((g) => g.items.length), S.n);
  $("#cx-n").disabled = setOn;
  $("#cx-def").replaceChildren(...defBlock(V.count, setOn));
  const ratio = V.count.ratio && !setOn;
  seg($("#cx-sh"), [{ v: "n", label: ratio ? "The share itself" : "Counts" },
    { v: "col", label: tree ? "Share of column" : `Share of each ${V.colField.kind === "congress" ? "Congress" : "column"}`, off: tree || ratio || V.rowField.kind === "set" },
    { v: "row", label: "Share of each row", off: tree || ratio || V.colField.kind === "set" }], S.sh, (sh) => go({ sh }));
  const shWhy = isMap ? "A map shades each place by the figure itself." : tree ? "Blocks are sized by the count itself." : ratio ? "This figure is already a share." : setOn ? "These overlap, so they have no total to be a share of on that side." : "";
  $("#cx-sh-why").textContent = shWhy; $("#cx-sh-why").hidden = !shWhy;
  // compare at
  const hasDay = cube.dayDim >= 0, ends = hasDay ? cube.dims[cube.dayDim].ends.filter((e) => e != null) : [];
  const sd = hasDay ? sameDay(cube, V.scope) : null;
  $("#cx-at-f").hidden = false;
  seg($("#cx-atmode"), [{ v: "whole", label: "Whole Congress" }, { v: "day", label: "The same day", off: !hasDay }], S.at === "whole" ? "whole" : "day", (m) => go({ at: m === "whole" ? "whole" : (sd ?? ends[ends.length - 1]) }));
  const lim = sd ?? (ends.length ? ends[ends.length - 1] : 0);
  fillSelect($("#cx-at"), [{ items: ends.filter((e) => e <= lim).map((e) => ({ v: String(e), label: `Day ${fmt(e)}` })) }], S.at === "whole" ? String(lim) : String(S.at));
  $("#cx-at-box").hidden = S.at === "whole" || !hasDay;
  $("#cx-at-why").textContent = !hasDay ? "These figures are kept for each Congress whole, not by day, so they cannot be cut at the same day." :
    S.at === "whole" ? "Each Congress to its end, or as far as its record runs." : "Days are kept in 30-day steps: every Congress is cut at the same step.";
  // only
  $("#cx-only").replaceChildren(...S.only.map(([lv, key]) => { const L = cube.L.get(lv); return el("button", { type: "button", class: "cx-chip" + (L.party ? " party p-" + key : ""), "aria-label": `Take away: only ${L.name} ${L.values[L.keys.indexOf(key)]}`, on: { click: () => go({ only: S.only.filter((p) => !(p[0] === lv && p[1] === key)) }) } }, el("span", {}, `${L.name}: ${L.values[L.keys.indexOf(key)]}`), el("b", { "aria-hidden": "true" }, "×")); }),
    ...(S.only.length ? [] : [el("p", { class: "cb-why" }, "Everything is counted. Narrow the view to some values of a field:")]));
  const levels = fields.filter((f) => f.kind === "level" && !cube.L.get(f.id).ends);
  fillSelect($("#cx-only-add"), [{ items: [{ v: "", label: "Narrow by a field…" }, ...levels.map((f) => ({ v: f.id, label: f.name }))] }], filterField && cube.L.get(filterField) ? filterField : "");
  drawOnlyPick();
  // the Congress shown, and the one beside it
  const inCube = S.c.filter((n) => has(S.x, n));
  const needOne = tree || (V.rowField.kind !== "congress" && V.colField.kind !== "congress");
  $("#cx-two").hidden = !needOne && S.g !== "heat";
  fillSelect($("#cx-hl"), [{ items: inCube.map((n) => ({ v: String(n), label: `${ord(n)} Congress` })) }], String(S.hl));
  fillSelect($("#cx-pin"), [{ items: [{ v: "", label: "None" }, ...inCube.filter((n) => n !== S.hl).map((n) => ({ v: String(n), label: `${ord(n)} Congress` }))] }], S.pin ? String(S.pin) : "");
  $("#cx-pin").disabled = !tree;
  $("#cx-pin").closest("div").hidden = !tree;
  $("#cx-bar-now").textContent = `${G_NAME[S.g]} · ${titleWords()}`;
  $("#cx-reset").setAttribute("href", `#way=fields&c=${ranges(S.c)}`);
  // the chips above are shared with the first way in
  for (const b of window.__cbc.chips()) {
    const n = +b.dataset.n, on = S.c.includes(n), inx = has(S.x, n);
    b.setAttribute("aria-pressed", String(on));
    b.dataset.role = n === S.hl ? "hl" : n === S.pin ? "pin" : "";
    b.setAttribute("aria-label", `${ord(n)} Congress${on ? ", on the page" : ", off"}${n === S.hl ? ", picked out" : n === S.pin ? ", beside it" : ""}${inx ? "" : ", not in these figures"}`);
  }
  const k = kept();
  $("#cb-keep").setAttribute("aria-pressed", String(!!k && k.join() === S.c.join()));
  $("#cb-forget").hidden = !k;
  $("#cb-congs-note").textContent = `${S.c.length} of ${MAN.congresses.length} loaded`;
  $("#cb-congs-sum").textContent = S.c.length === 1 ? `The ${ord(S.c[0])} only` : S.c[S.c.length - 1] - S.c[0] === S.c.length - 1 ? `${ord(S.c[0])} to ${ord(S.c[S.c.length - 1])}` : `${S.c.length} Congresses, ${ord(S.c[0])} to ${ord(S.c[S.c.length - 1])}`;
  $("#cb-way-lines").setAttribute("href", `#c=${S.c.join(",")}&hl=${S.hl}${S.pin ? "&pin=" + S.pin : ""}`);
  $("#cb-way-fields").setAttribute("href", location.hash);
}
function defBlock(count, setOn) {
  if (setOn) { const f = V.rowField.kind === "set" ? V.rowField : V.colField; return [el("p", {}, el("b", {}, f.name + ". "), f.set.about || ""), ...f.set.measures.map((id) => { const m = V.lead.measures.find((q) => q.id === id); return el("p", {}, el("b", {}, m.name + ". "), m.def || ""); })]; }
  const out = [];
  if (count.ratio) { const num = V.lead.measures.find((m) => m.id === count.num), den = V.lead.measures.find((m) => m.id === count.den); out.push(el("p", {}, el("b", {}, "Analysis. "), `${num.name} divided by ${lower(den.name)}, worked out after adding up, never by averaging shares.`)); out.push(el("p", {}, el("b", {}, "What it cannot tell you. "), count.cannot)); return out; }
  out.push(el("p", {}, el("b", {}, "What it counts. "), count.def || count.name));
  if (count.cannot && count.cannot.length) { out.push(el("p", {}, el("b", {}, "What it cannot tell you:"))); out.push(el("ul", {}, [].concat(count.cannot).map((c) => el("li", {}, c)))); }
  return out;
}
function drawOnlyPick() {
  const box = $("#cx-only-pick"), cube = V.lead, lv = filterField ? cube.L.get(filterField) : null;
  if (!lv) { box.hidden = true; box.replaceChildren(); return; }
  const cur = new Set(S.only.filter((p) => p[0] === lv.id).map((p) => p[1]));
  const vals = axisOf(lv.id, V.cubes.length ? V.cubes : [cube]);
  box.hidden = false;
  box.replaceChildren(el("p", { class: "cb-why" }, `Tick the values of ${lower(lv.name)} to keep. None ticked means all.`),
    el("div", { class: "cx-ticks", role: "group", "aria-label": lv.name }, vals.map((v) => el("label", { class: lv.party ? "party p-" + v.key : null }, el("input", { type: "checkbox", checked: cur.has(v.key), on: { change: (e) => {
      const rest = S.only.filter((p) => !(p[0] === lv.id && p[1] === v.key));
      go({ only: e.target.checked ? [...rest, [lv.id, v.key]] : rest }, { replace: true });
    } } }), el("span", {}, v.label)))),
    el("button", { type: "button", class: "cb-mini", on: { click: () => { filterField = ""; drawOnlyPick(); $("#cx-only-add").value = ""; } } }, "Done"));
}
function wire() {
  $("#cx-cube").addEventListener("change", (e) => go({ x: e.target.value, r: null, cl: null, n: null, open: [], only: [], z: [], s: "", sh: "n", at: null }));
  $("#cx-r").addEventListener("change", (e) => go({ r: e.target.value, open: [], z: [], s: "" }));
  $("#cx-cl").addEventListener("change", (e) => go({ cl: e.target.value, s: "" }));
  $("#cx-swap").addEventListener("click", () => go({ r: S.cl, cl: S.r, open: [], s: "", sh: S.sh === "col" ? "row" : S.sh === "row" ? "col" : "n" }));
  $("#cx-n").addEventListener("change", (e) => go({ n: e.target.value }));
  $("#cx-about").addEventListener("click", () => { const open = $("#cx-about").getAttribute("aria-expanded") !== "true"; $("#cx-about").setAttribute("aria-expanded", String(open)); $("#cx-def").hidden = !open; });
  $("#cx-at").addEventListener("change", (e) => go({ at: +e.target.value }));
  $("#cx-only-add").addEventListener("change", (e) => { filterField = e.target.value; drawOnlyPick(); });
  $("#cx-hl").addEventListener("change", (e) => go({ hl: +e.target.value, pin: S.pin === +e.target.value ? null : S.pin }));
  $("#cx-pin").addEventListener("change", (e) => go({ pin: e.target.value ? +e.target.value : null }));
  $("#cx-share").addEventListener("click", async () => {
    let said = "The address is in the bar above: copy it from there.";
    try { await navigator.clipboard.writeText(location.href); said = "Copied. The address holds your choices and nothing about you."; } catch (e) { /* no clipboard */ }
    $("#cx-share-said").textContent = said;
  });
  // the Congress chips, handed over by the first way in while this way is showing
  document.addEventListener("cbc:congresses", (e) => {
    if (!S) return;
    const d = e.detail, A = avail();
    if (d.what === "toggle") {
      const on = S.c.includes(d.n);
      if (on && S.c.length === 1) { say("At least one Congress stays on the page."); return; }
      const c = on ? S.c.filter((x) => x !== d.n) : [...S.c, d.n];
      go({ c, hl: c.includes(S.hl) ? S.hl : null, pin: c.includes(S.pin) ? S.pin : null });
    } else if (d.what === "all") go({ c: A });
    else if (d.what === "two") go({ c: A.slice(-2), hl: A[A.length - 1], pin: S.g === "tree" || S.g === "map" ? A[A.length - 2] : null });
    else if (d.what === "keep") { window.__cbc.keep(S.c); controls(); }
    else if (d.what === "forget") controls();
  });
  // the sheets: on phones and tablets the rail moves into one, and exact figures rise in another
  const sheet = $("#cx-sheet");
  $("#cx-open-sheet").addEventListener("click", () => { placeRail(true); sheet.showModal(); });
  $("#cx-close-sheet").addEventListener("click", () => sheet.close());
  sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
  sheet.addEventListener("close", () => placeRail());
  const isheet = $("#cx-isheet");
  $("#cx-close-isheet").addEventListener("click", () => isheet.close());
  isheet.addEventListener("click", (e) => { if (e.target === isheet) isheet.close(); });
  isheet.addEventListener("close", () => { picked = null; markPicked(); });
  matchMedia("(min-width:1080px)").addEventListener("change", () => { if (WIDE() && sheet.open) sheet.close(); placeRail(); });
  placeRail();
  let rt = 0, lastW = 0;
  new ResizeObserver((es) => {
    const w = Math.round(es[0].contentRect.width);
    if (!w || w === lastW) return;
    const first = !lastW; lastW = w;
    if (first || !V) return;
    clearTimeout(rt); rt = setTimeout(() => { if (window.__cbc.fieldsWay() && V) picture(); }, 140);
  }).observe($("#cx-card"));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#cx-tip").hidden) hideTip(); });
}
function placeRail(inSheet) {
  const rail = $("#cx-rail");
  const target = (inSheet || $("#cx-sheet").open) && !WIDE() ? $("#cx-sheet-body") : $("#cx-rail-home");
  if (rail.parentElement !== target) target.append(rail);
}
function say(t) { const l = $("#cx-live"); l.textContent = ""; setTimeout(() => { l.textContent = t; }, 30); }
function download(text, name) {
  const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" })), download: name });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ------------------------------------------------------------------------------------------------ starting points
// The cubes as a row of names, and under it the starting views the cube being looked at brings with it. A starting view
// is an address like any other; it keeps the Congresses already on the page.
function starts() {
  const cubes = MAN.cubes || [];
  const cur = S ? S.x : (cubes[0] && cubes[0].id);
  const here = (S ? `&c=${ranges(S.c)}&hl=${S.hl}` : "");
  $("#cx-cubes").replaceChildren(...cubes.map((c) => el("a", { class: "cx-cube", role: "listitem", href: `#way=fields&x=${c.id}${here}`, "aria-current": c.id === cur ? "true" : null, title: c.about || null }, c.name)));
  const views = ((cubes.find((c) => c.id === cur) || {}).views || []);
  $("#cx-starts").hidden = !cubes.length;
  $("#cx-starts-row").replaceChildren(...views.map((v) => {
    const g = (v.q.match(/(?:^|&)g=(\w+)/) || [])[1] || "heat";
    return el("a", { class: "cx-start", role: "listitem", "data-g": g, href: `#way=fields&x=${cur}&${v.q}${here}` }, icon(g), el("span", {}, el("b", {}, v.name), el("small", {}, G_NAME[g] || "")));
  }));
}
function icon(g) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 32 24"); s.setAttribute("aria-hidden", "true");
  s.innerHTML = g === "map" ? '<path fill="currentColor" opacity=".8" d="M2 6l5-2 6 1 5-2 6 2 5-1 1 6-2 5-4 2-3 5-5-2-4 2-5-3-3 1-2-6z"/>' : g === "tree" ? '<g fill="currentColor"><rect x="1" y="1" width="17" height="13" rx="1.5" opacity=".9"/><rect x="20" y="1" width="11" height="8" rx="1.5" opacity=".55"/><rect x="20" y="11" width="11" height="12" rx="1.5" opacity=".35"/><rect x="1" y="16" width="9" height="7" rx="1.5" opacity=".45"/><rect x="12" y="16" width="6" height="7" rx="1.5" opacity=".25"/></g>'
    : g === "matrix" ? '<g fill="none" stroke="currentColor" stroke-width="1.6"><rect x="1" y="1" width="30" height="22" rx="2"/><path d="M1 8h30M1 15.500h30M11 1v22M21 1v22"/></g>'
    : '<g fill="currentColor"><rect x="1" y="1" width="6.500" height="6.500" rx="1" opacity=".25"/><rect x="9" y="1" width="6.500" height="6.500" rx="1" opacity=".6"/><rect x="17" y="1" width="6.500" height="6.500" rx="1" opacity=".95"/><rect x="25" y="1" width="6" height="6.500" rx="1" opacity=".4"/><rect x="1" y="9" width="6.500" height="6.500" rx="1" opacity=".7"/><rect x="9" y="9" width="6.500" height="6.500" rx="1" opacity=".3"/><rect x="17" y="9" width="6.500" height="6.500" rx="1" opacity=".5"/><rect x="25" y="9" width="6" height="6.500" rx="1" opacity=".85"/><rect x="1" y="17" width="6.500" height="6" rx="1" opacity=".45"/><rect x="9" y="17" width="6.500" height="6" rx="1" opacity=".9"/><rect x="17" y="17" width="6.500" height="6" rx="1" opacity=".2"/><rect x="25" y="17" width="6" height="6" rx="1" opacity=".6"/></g>';
  return s;
}

// ------------------------------------------------------------------------------------------------ the grid (heat map, matrix table)
function visibleRows() {
  // the rows on the page, in order: each open row is followed by the rows inside it
  const out = [];
  const sortKey = S.s ? S.s.split("~") : null;
  const order = (rows) => {
    if (!sortKey) return rows;
    const col = sortKey[0] === "*" ? null : V.cols.find((c) => c.key === sortKey[0]);
    const val = (r) => { const x = col ? shown(r, col) : null; const t = col ? null : total(r, null, "row"); const v = col ? (x.gap ? null : x.show) : (t ? t.v : null); return v; };
    const sign = sortKey[1] === "a" ? 1 : -1;
    return [...rows].sort((a, b) => { const x = val(a), y = val(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return sign * (x - y); });
  };
  const walk = (rows) => { for (const r of order(rows)) { out.push(r); if (r.isOpen && r.kidsLevel && V.tree) walk(V.tree.walk(r.kidsLevel, r.key, r.depth + 1, r.path, r.label)); } };
  walk(V.top);
  return out;
}
function drawGrid() {
  const pic = $("#cx-pic");
  const every = visibleRows(), cols = V.cols, matrix = S.g === "matrix";
  const rows = allRows || every.length <= ROW_CAP ? every : every.slice(0, 100);
  const strip = !matrix && V.colField.kind === "congress";        // on a phone: the row's name above a strip of cells
  const cells = rows.map((r) => cols.map((c) => shown(r, c)));
  const pct = S.sh !== "n" || (V.count.ratio && V.count.unit === "percent" && V.rowField.kind !== "set" && V.colField.kind !== "set");
  // one scale for the whole grid; but where each column (or row) is a different count, each is shaded on its own scale,
  // or the largest count ("Introduced") would leave every other one pale
  const vals = (list) => list.filter((x) => !x.gap && x.show != null).map((x) => x.show);
  const own = V.colField.kind === "set" ? "col" : V.rowField.kind === "set" ? "row" : null;
  const each = own === "col" ? cols.map((_, ci) => breaksFor(vals(cells.map((r) => r[ci])), pct)) : own === "row" ? rows.map((_, ri) => breaksFor(vals(cells[ri]), pct)) : null;
  const breaks = each ? [] : breaksFor(vals(cells.flat()), pct);
  const breaksAt = (ri, ci) => each ? each[own === "col" ? ci : ri] : breaks;
  V.breaks = breaks; V.rowsShown = rows; V.cellsShown = cells; V.pct = pct;
  V.anyAway = cells.some((r) => r.some((x) => x.away));
  const withTotals = matrix;
  const rowTot = withTotals && V.colField.kind !== "set" && S.sh !== "col";
  const colTot = V.rowField.kind !== "set" && S.sh !== "row";
  // on a phone a column is as wide as the longest word of its name needs (the styles use --cw only there), so names never run into each other
  const longest = Math.max(0, ...cols.map((c) => Math.max(...String(c.short || c.label).split(/[\s-]+/).map((w) => w.length))));
  const t = el("table", { class: `cx-t ${matrix ? "cx-matrix" : "cx-heat"}${strip ? " cx-strip" : ""}`, role: "table", style: `--n:${cols.length};--cw:${Math.round(Math.min(110, Math.max(48, longest * 6.6 + 8)))}px` });
  t.append(el("caption", { class: "cb-vh" }, `${titleWords()}. ${cutWords().line}`));
  // head
  const hr = el("tr", { role: "row" });
  hr.append(el("th", { role: "columnheader", scope: "col", class: "cx-corner" }, V.rowField.kind === "set" ? V.rowField.name : V.rowField.name));
  cols.forEach((c, ci) => {
    const sorted = S.s && S.s.split("~")[0] === c.key ? S.s.split("~")[1] : null;
    const label = [c.party ? el("i", { class: "cx-pty p-" + c.key, "aria-hidden": "true" }) : null, el("span", { class: "lg" }, c.label), el("span", { class: "sm", "aria-hidden": "true" }, c.short || c.label), c.sub ? el("small", {}, c.sub + (c.open ? ", so far" : "")) : null];
    const attrs = { role: "columnheader", scope: "col", class: "cx-ch" + (c.cong === S.hl && V.colField.kind === "congress" ? " hl" : "") + (c.open ? " open" : ""), "data-ci": ci };
    if (sorted) attrs["aria-sort"] = sorted === "a" ? "ascending" : "descending";
    let inner;
    if (matrix) inner = el("button", { type: "button", class: "cx-chb", "aria-label": `${c.label}: sort the rows by this column`, on: { click: () => go({ s: !sorted ? c.key + "~d" : sorted === "d" ? c.key + "~a" : "" }, { replace: true }) } }, label);
    else if (c.cong != null) inner = el("button", { type: "button", class: "cx-chb", "aria-label": `Pick out the ${ord(c.cong)} Congress`, on: { click: () => go({ hl: c.cong, pin: S.pin === c.cong ? null : S.pin }, { replace: true }) } }, label);
    else inner = el("span", { class: "cx-chb" }, label);
    hr.append(el("th", attrs, inner));
  });
  if (rowTot) {
    const sorted = S.s && S.s.split("~")[0] === "*" ? S.s.split("~")[1] : null;
    const a = { role: "columnheader", scope: "col", class: "cx-ch cx-tot" }; if (sorted) a["aria-sort"] = sorted === "a" ? "ascending" : "descending";
    hr.append(el("th", a, el("button", { type: "button", class: "cx-chb", "aria-label": "All: sort the rows by their total", on: { click: () => go({ s: !sorted ? "*~d" : sorted === "d" ? "*~a" : "" }, { replace: true }) } }, V.colField.kind === "congress" ? "All shown" : "All")));
  }
  t.append(el("thead", { role: "rowgroup" }, hr));
  // body
  const hlCol = cols.findIndex((c) => c.cong === S.hl);
  const body = el("tbody", { role: "rowgroup" });
  rows.forEach((r, ri) => {
    const tr = el("tr", { role: "row", "data-depth": r.depth, class: r.depth ? "kid" : null });
    const name = [r.party ? el("i", { class: "cx-pty p-" + r.key, "aria-hidden": "true" }) : null, el("span", { class: "cx-rn" }, r.label), r.sub ? el("small", {}, r.sub + (r.open ? ", so far" : "")) : null];
    const head = el("th", { role: "rowheader", scope: "row", class: "cx-rh", style: `--d:${r.depth}` });
    if (r.kidsLevel && V.tree) {
      const kidName = lower(V.lead.L.get(r.kidsLevel).name);
      head.append(el("button", { type: "button", class: "cx-exp", "aria-expanded": String(!!r.isOpen), "aria-label": `${r.isOpen ? "Hide" : "Show"} each ${kidName} inside ${r.label}`,
        on: { click: () => go({ open: r.isOpen ? S.open.filter((p) => p.join(".") !== r.rk) : [...S.open, [r.level, r.key]] }, { replace: true }) } },
        el("i", { "aria-hidden": "true" }), name));
    } else head.append(el("span", { class: "cx-leaf" }, name));
    if (strip && hlCol >= 0) head.append(el("span", { class: "cx-rv" }, el("small", {}, `${ord(S.hl)} `), fmtShown(cells[ri][hlCol])));
    tr.append(head);
    cols.forEach((c, ci) => {
      const x = cells[ri][ci];
      const cls = x.away ? "qa" : x.gap ? "qx" : classOf(x.show, breaksAt(ri, ci));
      tr.append(el("td", { role: "cell", class: cls + (c.cong === S.hl && V.colField.kind === "congress" ? " hl" : "") },
        el("button", { type: "button", class: "cx-cell", tabindex: ri === 0 && ci === 0 ? "0" : "-1", "data-ri": ri, "data-ci": ci, "aria-label": cellLabel(r, c, x) }, el("span", {}, fmtShown(x)))));
    });
    if (rowTot) { const tt = total(r, null, "row"); tr.append(el("td", { role: "cell", class: "cx-tot" }, tt && tt.v != null ? (S.sh === "row" ? fmt(tt.v) : fmtTotal(tt)) : "")); }
    body.append(tr);
  });
  t.append(body);
  if (colTot) {
    const fr = el("tr", { role: "row", class: "cx-totrow" });
    const allName = V.rowField.kind === "congress" ? "these Congresses" : (V.lead.L.get(S.r) && V.lead.L.get(S.r).many) || "rows";
    fr.append(el("th", { role: "rowheader", scope: "row", class: "cx-rh" }, el("span", { class: "cx-leaf" }, el("span", { class: "cx-rn" }, S.sh === "col" ? "Each column's whole (100%)" : `All ${allName}`)),
      strip && hlCol >= 0 ? el("span", { class: "cx-rv" }, el("small", {}, `${ord(S.hl)} `), (() => { const tt = total(null, cols[hlCol], "col"); return tt ? fmtTotal(tt) : ""; })()) : null));
    cols.forEach((c) => { const tt = c.missing ? null : total(null, c, "col"); fr.append(el("td", { role: "cell", class: "cx-tot" }, tt && tt.v != null ? fmtTotal(tt) : "")); });
    if (rowTot) fr.append(el("td", { role: "cell", class: "cx-tot" }, ""));
    t.append(el("tfoot", { role: "rowgroup" }, fr));
  }
  t.classList.toggle("many", cols.length > 14);
  t.classList.toggle("cong", V.colField.kind === "congress");
  const wrap = el("div", { class: "cx-gridwrap" + (matrix || !strip ? " scroll" : "") }, t);
  const across = V.colField.kind === "congress" ? null : el("p", { class: "cx-across" }, el("span", { class: "cb-lab-inline" }, "Across: "), V.colField.name,
    cols.length > 14 ? " (short names here; each cell gives the full one)" : "");
  pic.replaceChildren(...[across, wrap].filter(Boolean));
  if (rows.length < every.length) pic.append(el("p", { class: "cb-note cx-more" }, `The first ${fmt(rows.length)} of ${fmt(every.length)} rows are shown, in the table's own order. `,
    el("button", { type: "button", class: "cb-mini", on: { click: () => { allRows = true; picture(); } } }, `Show all ${fmt(every.length)} rows`), " Narrowing by a field under Only makes a shorter table."));
  const setField = V.rowField.kind === "set" ? V.rowField : V.colField.kind === "set" ? V.colField : null;
  $("#cx-legend").replaceChildren(each
    ? el("div", { class: "cx-leg" }, el("span", { class: "cx-leg-t" }, `Each ${own === "col" ? "column" : "row"} is shaded on its own scale, from its smallest figure to its largest`), el("ol", {}, el("li", {}, el("i", { class: "q0" }), "0"), el("li", {}, [1, 2, 3, 4, 5, 6].map((q) => el("i", { class: "q" + q })), "fewer to more")))
    : legend(breaks, pct, S.sh !== "n" && !(V.count.ratio && !setField) ? { name: S.sh === "col" ? "Share of the column" : "Share of the row", ratio: true } : V.count));
  const hint = el("p", { class: "cb-note cx-slide", hidden: true }, "More columns to the side: slide the table sideways.");
  pic.append(hint);
  requestAnimationFrame(() => { hint.hidden = !(wrap.scrollWidth > wrap.clientWidth + 4); });
  // whether the cells are wide enough to print their figures
  requestAnimationFrame(() => { const c = t.querySelector(".cx-cell"); if (c) t.classList.toggle("nums", matrix || c.getBoundingClientRect().width >= 44); });
  wireGrid(t, rows, cols, cells);
  $("#cx-help").textContent = matrix ? "Press a column's name to sort the rows by it; press again to turn the order round, and a third time to put the rows back as they were. Press a figure for what is behind it."
    : "Point at a cell for its figure. Press it for what is behind it. With the keyboard: Tab to the grid, then the arrow keys; Enter opens a cell.";
}
function fmtTotal(tt) { return V.count.ratio && V.rowField.kind !== "set" && V.colField.kind !== "set" ? (V.count.unit === "percent" ? fmt(tt.v, 1) + "%" : fmt(tt.v, 1)) : fmt(tt.v); }
function cellLabel(r, c, x) {
  const where = `${r.path ? r.path.join(", ") : r.label}; ${c.label}${c.cong != null ? " Congress" : ""}`;
  if (x.away) return `${where}: not in that Congress's figures.`;
  if (x.gap) return `${where}: no record.`;
  const base = fmtFigure(x.count, x.f);
  return `${where}: ${S.sh !== "n" && !x.count.ratio ? `${fmtShown(x)} of the ${S.sh === "col" ? "column" : "row"}, ${base}` : base}.`;
}
function wireGrid(t, rows, cols, cells) {
  const cellAt = (ri, ci) => t.querySelector(`.cx-cell[data-ri="${ri}"][data-ci="${ci}"]`);
  const info = (b) => { const ri = +b.dataset.ri, ci = +b.dataset.ci; return { ri, ci, r: rows[ri], c: cols[ci], x: cells[ri][ci] }; };
  t.addEventListener("pointerover", (e) => { const b = e.target.closest(".cx-cell"); if (b && e.pointerType === "mouse") { const i = info(b); tipFor(b, i.r, i.c, i.x); } });
  t.addEventListener("pointerout", (e) => { if (e.target.closest(".cx-cell")) hideTip(); });
  t.addEventListener("focusin", (e) => { const b = e.target.closest(".cx-cell"); if (b) { t.querySelectorAll('.cx-cell[tabindex="0"]').forEach((o) => o.setAttribute("tabindex", "-1")); b.setAttribute("tabindex", "0"); const i = info(b); if (b.matches(":focus-visible")) tipFor(b, i.r, i.c, i.x); } });
  t.addEventListener("focusout", (e) => { if (e.target.closest(".cx-cell")) hideTip(); });
  t.addEventListener("click", (e) => { const b = e.target.closest(".cx-cell"); if (!b) return; const i = info(b); hideTip(); inspect({ kind: "cell", ri: i.ri, ci: i.ci, row: i.r, col: i.c }); });
  t.addEventListener("keydown", (e) => {
    const b = e.target.closest(".cx-cell"); if (!b) return;
    let { ri, ci } = info(b);
    if (e.key === "ArrowRight") ci = Math.min(cols.length - 1, ci + 1);
    else if (e.key === "ArrowLeft") ci = Math.max(0, ci - 1);
    else if (e.key === "ArrowDown") ri = Math.min(rows.length - 1, ri + 1);
    else if (e.key === "ArrowUp") ri = Math.max(0, ri - 1);
    else if (e.key === "Home") ci = 0;
    else if (e.key === "End") ci = cols.length - 1;
    else return;
    e.preventDefault();
    const nb = cellAt(ri, ci); if (nb) nb.focus();
  });
}
function tipFor(node, r, c, x) {
  const tip = $("#cx-tip");
  const lines = [];
  if (x.away) lines.push(el("p", {}, "Not in that Congress's figures: no row there, which is not a zero."));
  else if (x.gap) lines.push(el("p", {}, "No record for this Congress."));
  else {
    lines.push(el("p", { class: "big" }, fmtFigure(x.count, x.f)));
    if (!x.count.ratio) {
      const ct = total(r, c, "col"), rt = total(r, c, "row");
      if (ct && ct.v) lines.push(el("p", {}, `${fmt(100 * x.f.v / ct.v, 1)}% of ${c.cong != null ? "the " + c.label + "'s" : "this column's"} ${fmt(ct.v)}`));
      if (rt && rt.v && V.colField.kind !== "congress") lines.push(el("p", {}, `${fmt(100 * x.f.v / rt.v, 1)}% of this row's ${fmt(rt.v)}`));
    }
  }
  tip.replaceChildren(el("h4", {}, `${r.label} · ${c.label}${c.cong != null ? " Congress" : ""}`), ...lines);
  tip.hidden = false;
  const card = $("#cx-card").getBoundingClientRect(), b = node.getBoundingClientRect();
  let left = b.left - card.left + b.width / 2 - tip.offsetWidth / 2;
  left = Math.max(8, Math.min(left, card.width - tip.offsetWidth - 8));
  let top = b.top - card.top - tip.offsetHeight - 8;
  if (top < 4) top = b.bottom - card.top + 8;
  tip.style.left = left + "px"; tip.style.top = top + "px";
}
function hideTip() { $("#cx-tip").hidden = true; }

// ------------------------------------------------------------------------------------------------ the tree map
function squarify(items, x, y, w, h) {
  // items: [{v}], laid out in the order given; returns [{it, x, y, w, h}] (Bruls, Huizing and van Wijk's squarified layout)
  const out = [], total = items.reduce((s, i) => s + i.v, 0);
  if (!(total > 0) || w <= 0 || h <= 0) return out;
  const scale = (w * h) / total, areas = items.map((i) => i.v * scale);
  let start = 0;
  while (start < items.length) {
    const side = Math.min(w, h);
    let end = start, sum = 0, best = Infinity, mx = 0, mn = Infinity;
    while (end < items.length) {
      const a = areas[end], s2 = sum + a, m1 = Math.max(mx, a), m2 = Math.min(mn, a);
      const worst = Math.max((side * side * m1) / (s2 * s2), (s2 * s2) / (side * side * m2));
      if (end > start && worst > best) break;
      sum = s2; mx = m1; mn = m2; best = worst; end++;
    }
    const thick = sum / side;
    let off = 0;
    for (let k = start; k < end; k++) {
      const len = areas[k] / thick;
      out.push(w >= h ? { it: items[k], x, y: y + off, w: thick, h: len } : { it: items[k], x: x + off, y, w: len, h: thick });
      off += len;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    start = end;
  }
  return out;
}
let measurer = null;
function textW(s, weight = 600, size = 12.5) {
  if (!measurer) measurer = document.createElement("canvas").getContext("2d");
  measurer.font = `${weight} ${size}px ${getComputedStyle(ROOT).getPropertyValue("--font-ui") || "sans-serif"}`;
  return measurer.measureText(s).width;
}
// the lines of a label that fit a box, or null when the name does not fit (it then steps aside into the key)
function fitName(name, w, h, withValue, size = 12.5) {
  const lh = Math.round(size * 1.2), maxLines = Math.floor((h - 7 - (withValue ? lh : 0)) / lh);
  if (maxLines < 1 || w < 30) return null;
  const room = w - 13, words = name.split(/\s+/), lines = []; let cur = "";
  for (const wd of words) {
    const tryLine = cur ? cur + " " + wd : wd;
    if (textW(tryLine, 600, size) <= room) cur = tryLine;
    else { if (!cur || textW(wd, 600, size) > room) return null; lines.push(cur); cur = wd; }
  }
  lines.push(cur);
  return lines.length <= maxLines ? lines : null;
}
// a name in a box: at the usual size with its figure, or without it, or a size smaller; null when it must step aside
function fitBlock(name, w, h) {
  for (const size of [12.5, 11]) for (const withV of [true, false]) { const lines = fitName(name, w, h, withV, size); if (lines) return { lines, withV, small: size < 12 }; }
  return null;
}
function treeData(n) {
  // frames (the level in view) and the blocks inside each, with this Congress's figures
  const lead = V.lead, chain = V.rowLevels;
  const zoomAt = S.z.length;                         // how many levels deep the reader has gone
  const frameLv = chain[Math.min(zoomAt, chain.length - 1)];
  const parent = S.z.length && zoomAt < chain.length ? S.z[S.z.length - 1] : null;
  const atLeaf = zoomAt >= chain.length;
  const val = (rk, ck = "*") => { const f = figure(n, rk, ck, V.count); return f && f.v ? f.v : 0; };
  let frames = axisOf(frameLv, V.cubes).filter((v) => atLeaf ? v.key === S.z[S.z.length - 1][1] : (!parent || v.parentKey === parent[1]));
  const kidLv = atLeaf ? null : lead.L.get(frameLv).child;
  const inner = V.colField.kind === "level" ? S.cl : null;
  // inside a frame: the second field's values when one is chosen ("Inside each block"), else the level below
  return frames.map((f, fi) => {
    const rk = frameLv + "." + f.key;
    const into = kidLv ? { level: frameLv, lkey: f.key, label: f.label } : null;         // where "look inside" goes
    let blocks = [];
    if (inner) blocks = axisOf(inner, V.cubes).map((b) => ({ key: rk + "/" + b.key, rk, ck: b.key, label: b.label, level: inner, lkey: b.key, v: val(rk, b.key), zoom: into, party: lead.L.get(inner).party ? b.key : null }));
    else if (kidLv) blocks = axisOf(kidLv, V.cubes).filter((b) => b.parentKey === f.key).map((b) => ({ key: kidLv + "." + b.key, rk: kidLv + "." + b.key, ck: "*", label: b.label, level: kidLv, lkey: b.key, v: val(kidLv + "." + b.key),
      zoom: lead.L.get(kidLv).child ? { level: kidLv, lkey: b.key, label: b.label } : null, party: lead.L.get(kidLv).party ? b.key : null }));
    return { key: rk, rk, ck: "*", label: f.label, level: frameLv, lkey: f.key, v: val(rk), blocks, fi, zoom: into, party: lead.L.get(frameLv).party ? f.key : null };
  });
}
function drawTree() {
  const pic = $("#cx-pic");
  const shownN = [S.hl, S.pin].filter((n) => n && CUBES.get(S.x + "|" + n));
  const data = new Map(shownN.map((n) => [n, treeData(n)]));
  const totals = new Map(shownN.map((n) => [n, data.get(n).reduce((s, f) => s + f.v, 0)]));
  const maxT = Math.max(...totals.values(), 0);
  // one order for both Congresses: the picked-out Congress's, largest first, so a block keeps its place from one to the other
  const lead = data.get(S.hl) || [];
  const fOrder = [...lead].sort((a, b) => b.v - a.v).map((f) => f.key);
  const bOrder = new Map(lead.map((f) => [f.key, [...f.blocks].sort((a, b) => b.v - a.v).map((b) => b.key)]));
  const rank = (list, key) => { const i = list.indexOf(key); return i < 0 ? 1e6 : i; };
  const two = shownN.length > 1;
  const boxW = Math.max(240, Math.floor(pic.clientWidth / (two && !PHONE() && pic.clientWidth > 720 ? 2 : 1)) - (two && !PHONE() && pic.clientWidth > 720 ? 10 : 0));
  const boxH = Math.round(PHONE() ? Math.min(560, boxW * 1.25) : Math.min(520, Math.max(340, boxW * (two ? 0.78 : 0.56))));
  const wrap = el("div", { class: "cx-trees", "data-n": shownN.length });
  V.treeIndex = [];
  shownN.forEach((n) => {
    const c = congress(n), T = totals.get(n);
    const k = maxT ? Math.sqrt(T / maxT) : 1;
    const W = Math.max(60, Math.round(boxW * k)), H = Math.max(60, Math.round(boxH * k));
    const fig = el("figure", { class: "cx-tree" + (n === S.hl ? " hl" : " pin") });
    fig.append(el("figcaption", {}, el("b", {}, `${ord(n)} Congress`), ` ${c.complete || S.at !== "whole" ? "" : "so far · "}${fmt(T)} ${V.count.unit || ""}${S.z.length ? " in this part" : ""}`));
    const tm = el("div", { class: "cx-tm", style: `width:${W}px;height:${H}px`, role: "group", "aria-label": `${ord(n)} Congress: ${V.count.name}, ${fmt(T)} ${V.count.unit || ""}, as blocks. Arrow keys move between blocks; Enter opens one.` });
    const frames = data.get(n).filter((f) => f.v > 0).sort((a, b) => rank(fOrder, a.key) - rank(fOrder, b.key));
    let marker = 0; const small = [], tiny = [];
    for (const fr of squarify(frames, 0, 0, W, H)) {
      const f = fr.it, tint = "g" + (f.fi % 6);
      const hasHead = f.blocks.some((b) => b.v > 0) && fr.w >= 70 && fr.h >= 46;
      const headH = hasHead ? 19 : 0;
      const blocks = f.blocks.filter((b) => b.v > 0).sort((a, b) => rank(bOrder.get(f.key) || [], a.key) - rank(bOrder.get(f.key) || [], b.key));
      const put = (b, x, y, w, h, isFrame) => {
        const share = T ? 100 * b.v / T : 0;
        const fit = fitBlock(b.label, w, h), lines = fit && fit.lines, withV = fit && fit.withV;
        const btn = el("button", { type: "button", class: `cx-bl ${tint}${b.party ? " party p-" + b.party : ""}${isFrame ? " whole" : ""}`, tabindex: "-1", "data-k": b.key, "data-n": n,
          style: `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${Math.max(0, w - 1).toFixed(1)}px;height:${Math.max(0, h - 1).toFixed(1)}px`,
          "aria-label": `${isFrame ? "" : f.label + ", "}${b.label}: ${fmt(b.v)} ${V.count.unit || ""}, ${fmt(share, 1)}% of the ${ord(n)} Congress's${S.z.length ? " in this part" : ""}.` });
        if (lines) { btn.append(el("span", { class: "nm" + (fit.small ? " s" : "") }, lines.map((l, i) => [i ? el("br") : null, l]))); if (withV) btn.append(el("span", { class: "vv" + (fit.small ? " s" : "") }, fmt(b.v))); }
        else if (w >= 20 && h >= 17) { marker++; btn.append(el("span", { class: "mk" }, String(marker))); small.push({ m: marker, b, f }); }
        else tiny.push({ b, f });
        tm.append(btn);
        V.treeIndex.push({ n, key: b.key, node: btn, x: x + w / 2, y: y + h / 2, block: b, frame: f, isFrame });
      };
      if (blocks.length) {
        tm.append(el("div", { class: `cx-fr ${tint}`, style: `left:${fr.x.toFixed(1)}px;top:${fr.y.toFixed(1)}px;width:${Math.max(0, fr.w - 1).toFixed(1)}px;height:${Math.max(0, fr.h - 1).toFixed(1)}px` },
          !hasHead ? null : f.zoom ? el("button", { type: "button", class: "cx-frh", tabindex: "-1", "aria-label": `${f.label}: ${fmt(f.v)} ${V.count.unit || ""}. Look inside.`, on: { click: () => zoomTo(f.zoom) } }, el("b", {}, f.label), el("span", {}, " " + fmt(f.v)))
            : el("div", { class: "cx-frh" }, el("b", {}, f.label), el("span", {}, " " + fmt(f.v)))));
        for (const br of squarify(blocks, fr.x + 2, fr.y + headH + 2, Math.max(0, fr.w - 5), Math.max(0, fr.h - headH - 5))) put(br.it, br.x, br.y, br.w, br.h, false);
      } else put(f, fr.x, fr.y, fr.w, fr.h, true);
    }
    fig.append(tm);
    if (small.length || tiny.length) {
      const key = el("div", { class: "cx-key" });
      if (small.length) key.append(el("p", {}, "Blocks too small for their names, by number:"), el("ol", {}, small.map((s) => el("li", { value: s.m }, `${s.b.label}${s.f !== s.b && s.f.label !== s.b.label ? " (" + s.f.label + ")" : ""}: ${fmt(s.b.v)}`))));
      if (tiny.length) key.append(el("p", {}, "Too small to mark at this size: ", tiny.map((s) => `${s.b.label} ${fmt(s.b.v)}`).join("; "), "."));
      fig.append(key);
    }
    wrap.append(fig);
  });
  pic.replaceChildren(wrap);
  if (two) wrap.append(el("p", { class: "cb-note cx-scale" }, `One scale: the same area stands for the same number in both. The ${ord(totals.get(S.hl) >= totals.get(S.pin) ? S.pin : S.hl)}'s box is smaller because it holds fewer. A block keeps the place it has in the ${ord(S.hl)}.`));
  $("#cx-legend").replaceChildren();
  drawCrumbs();
  wireTree(wrap);
  $("#cx-help").textContent = "Press a block for its exact figures. Press a heading, or Enter on a block, to look inside it. With the keyboard: Tab to a map, then the arrow keys.";
}
function zoomTo(node) {
  if (!V.rowLevels.includes(node.level)) return;
  const depth = V.rowLevels.indexOf(node.level);
  const path = [];
  // the node's own path: its ancestors, then itself
  let key = node.lkey, lvId = node.level;
  for (let d = depth; d >= 0; d--) {
    path.unshift([lvId, key]);
    const lv = V.lead.L.get(lvId);
    if (!lv.parent || d === 0) break;
    const i = lv.keys.indexOf(key); key = V.lead.L.get(lv.parent).keys[lv.of[i]]; lvId = lv.parent;
  }
  // the path starts at the row field; when zoomed already, keep what is above
  const full = [...S.z.slice(0, depth - (path.length - 1)), ...path];
  go({ z: full });
}
function drawCrumbs() {
  const box = $("#cx-crumbs");
  if (S.g !== "tree" || !S.z.length) { box.hidden = true; box.replaceChildren(); return; }
  const parts = [el("a", { href: hrefFor({ z: [] }) }, `All ${lower(V.rowField.name)}s`)];
  S.z.forEach((p, i) => { const lv = V.lead.L.get(p[0]); const label = lv.values[lv.keys.indexOf(p[1])]; parts.push(el("span", { "aria-hidden": "true" }, " › ")); parts.push(i === S.z.length - 1 ? el("b", { "aria-current": "true" }, label) : el("a", { href: hrefFor({ z: S.z.slice(0, i + 1) }) }, label)); });
  box.hidden = false;
  box.replaceChildren(el("span", { class: "cb-lab-inline" }, "Looking inside: "), ...parts);
}
function wireTree(wrap) {
  const idx = V.treeIndex;
  const first = idx.find((i) => i.n === S.hl); if (first) first.node.setAttribute("tabindex", "0");
  wrap.addEventListener("click", (e) => { const b = e.target.closest(".cx-bl"); if (!b) return; const i = idx.find((q) => q.node === b); hideTip(); inspect({ kind: "block", n: i.n, key: i.key, block: i.block, frame: i.frame }); });
  wrap.addEventListener("dblclick", (e) => { const b = e.target.closest(".cx-bl"); if (!b) return; const i = idx.find((q) => q.node === b); if (i.block.zoom) zoomTo(i.block.zoom); });
  wrap.addEventListener("pointerover", (e) => { const b = e.target.closest(".cx-bl"); if (b && e.pointerType === "mouse") blockTip(idx.find((q) => q.node === b)); });
  wrap.addEventListener("pointerout", (e) => { if (e.target.closest(".cx-bl")) hideTip(); });
  wrap.addEventListener("focusin", (e) => { const b = e.target.closest(".cx-bl"); if (!b) return; wrap.querySelectorAll('.cx-bl[tabindex="0"]').forEach((o) => { if (o.dataset.n === b.dataset.n) o.setAttribute("tabindex", "-1"); }); b.setAttribute("tabindex", "0"); if (b.matches(":focus-visible")) blockTip(idx.find((q) => q.node === b)); });
  wrap.addEventListener("focusout", (e) => { if (e.target.closest(".cx-bl")) hideTip(); });
  wrap.addEventListener("keydown", (e) => {
    const b = e.target.closest(".cx-bl"); if (!b) return;
    const me = idx.find((q) => q.node === b);
    if (e.key === "Enter" && me.block.zoom) { e.preventDefault(); zoomTo(me.block.zoom); return; }
    if ((e.key === "Escape" || e.key === "Backspace") && S.z.length) { e.preventDefault(); go({ z: S.z.slice(0, -1) }); return; }
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!dir) return;
    e.preventDefault();
    let best = null, bd = Infinity;
    for (const q of idx) {
      if (q.n !== me.n || q === me) continue;
      const dx = q.x - me.x, dy = q.y - me.y, along = dx * dir[0] + dy * dir[1], across = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
      if (along <= 1) continue;
      const d = along + across * 2.2;
      if (d < bd) { bd = d; best = q; }
    }
    if (best) best.node.focus();
  });
}
function blockTip(i) {
  if (!i) return;
  const tip = $("#cx-tip"), T = V.treeIndex.filter((q) => q.n === i.n).reduce((s, q) => s + q.block.v, 0);
  tip.replaceChildren(el("h4", {}, `${i.isFrame || i.frame.label === i.block.label ? "" : i.frame.label + " · "}${i.block.label} · ${ord(i.n)}`), el("p", { class: "big" }, `${fmt(i.block.v)} ${V.count.unit || ""}`), el("p", {}, `${fmt(T ? 100 * i.block.v / T : 0, 1)}% of the blocks shown`));
  tip.hidden = false;
  const card = $("#cx-card").getBoundingClientRect(), b = i.node.getBoundingClientRect();
  let left = Math.max(8, Math.min(b.left - card.left + b.width / 2 - tip.offsetWidth / 2, card.width - tip.offsetWidth - 8));
  let top = b.top - card.top - tip.offsetHeight - 8; if (top < 4) top = b.top - card.top + Math.min(b.height, 40) + 8;
  tip.style.left = left + "px"; tip.style.top = top + "px";
}
function treeTwin() {
  // the table behind the picture: every frame and block, for each Congress shown
  const shownN = [S.hl, S.pin].filter((n) => n && CUBES.get(S.x + "|" + n));
  const data = new Map(shownN.map((n) => [n, treeData(n)]));
  const lead = data.get(S.hl) || [];
  const t = el("table");
  t.append(el("caption", {}, `${titleWords()}. ${cutWords().line} Rows are in the record's own order, not by size.`));
  t.append(el("thead", {}, el("tr", {}, el("th", { scope: "col" }, V.rowField.name), ...shownN.flatMap((n) => [el("th", { scope: "col" }, `${ord(n)}: ${lower(V.count.name)}`), el("th", { scope: "col" }, `${ord(n)}: share`)]))));
  const body = el("tbody");
  const totals = new Map(shownN.map((n) => [n, data.get(n).reduce((s, f) => s + f.v, 0)]));
  const rowFor = (label, depth, get) => el("tr", { class: depth ? "kid" : null }, el("th", { scope: "row", style: `padding-left:${10 + depth * 18}px` }, label), ...shownN.flatMap((n) => { const v = get(n); const T = totals.get(n); return [el("td", {}, fmt(v)), el("td", {}, T ? fmt(100 * v / T, 1) + "%" : "")]; }));
  lead.forEach((f, fi) => {
    if (!shownN.some((n) => data.get(n)[fi].v)) return;
    body.append(rowFor(f.label, 0, (n) => data.get(n)[fi].v));
    f.blocks.forEach((b, bi) => { if (shownN.some((n) => data.get(n)[fi].blocks[bi] && data.get(n)[fi].blocks[bi].v)) body.append(rowFor(b.label, 1, (n) => (data.get(n)[fi].blocks[bi] || { v: 0 }).v)); });
  });
  t.append(body, el("tfoot", {}, el("tr", { class: "cx-totrow" }, el("th", { scope: "row" }, "All shown"), ...shownN.flatMap((n) => [el("td", {}, fmt(totals.get(n))), el("td", {}, "100%")]))));
  $("#cx-twin").replaceChildren(t);
  $("#cx-twin-note").textContent = "The picture sizes each block by these counts. Nothing here is in order of size, and no row is numbered.";
}

// ------------------------------------------------------------------------------------------------ the map
// A fourth picture, for any field whose values are places on a map the page holds (a level with "map": the states, by
// postal code). One Congress, or two side by side on one scale of shades; every place is a button; places too small to
// name at this size, and places with no outline (the territories), are tiles under the map. Arrow keys go from one
// place to the next in the table's own order (state by state), not by any figure.
const MAPS = new Map();
async function getMap(id) {
  if (MAPS.has(id)) return MAPS.get(id);
  let m = null;
  try { const r = await fetch("data/" + MAN.maps[id].file); if (r.ok) m = await r.json(); } catch (e) { m = null; }
  MAPS.set(id, m);
  return m;
}
function mapData() {
  const shownN = [S.hl, S.pin].filter((n) => n && CUBES.get(S.x + "|" + n));
  const places = axisOf(S.r, V.cubes);
  const fig = (n, key) => figure(n, S.r + "." + key, "*", V.count);
  return { shownN, places, fig };
}
function drawMap() {
  const pic = $("#cx-pic");
  const lv = V.lead.L.get(S.r), shapes = MAPS.get(lv.map);
  $("#cx-legend").replaceChildren();
  drawCrumbs();
  if (!shapes) { pic.replaceChildren(el("p", { class: "cb-note" }, "The map's outlines could not be read just now. The table below has every figure.")); return; }
  const { shownN, places, fig } = mapData();
  const pct = V.count.ratio && V.count.unit === "percent";
  const val = (n, key) => { const f = fig(n, key); return f ? f.v : null; };
  const breaks = breaksFor(shownN.flatMap((n) => places.map((p) => val(n, p.key))).filter((v) => v != null), pct);
  V.breaks = breaks; V.places = [];
  const two = shownN.length > 1 && !PHONE() && pic.clientWidth > 720;
  const W = Math.max(260, Math.floor(pic.clientWidth / (two ? 2 : 1)) - (two ? 10 : 0));
  const [bx, by, bw, bh] = shapes.box, k = W / bw;                // screen pixels to one unit of the map
  const NS = "http://www.w3.org/2000/svg";
  const wrap = el("div", { class: "cx-maps", "data-n": shownN.length });
  for (const n of shownN) {
    const c = congress(n);
    const figEl = el("figure", { class: "cx-map" + (n === S.hl ? " hl" : " pin") });
    figEl.append(el("figcaption", {}, el("b", {}, `${ord(n)} Congress`), ` ${c.complete ? "" : "so far · "}${V.count.name}`));
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `${bx} ${by} ${bw} ${bh}`); svg.setAttribute("role", "group");
    svg.setAttribute("aria-label", `${ord(n)} Congress: ${V.count.name}, ${lower(lv.name)} by ${lower(lv.name)}. Arrow keys go from one to the next; Enter opens one.`);
    const mine = [];
    for (const p of places) {
      const f = fig(n, p.key), v = f ? f.v : null, shape = shapes.shapes[p.key];
      const rec = { n, key: p.key, place: p, v, cls: v == null ? "qx" : classOf(v, breaks), label: `${p.label}: ${v == null ? "no figure" : fmtFigure(V.count, f)}.`,
        roomy: !!shape && shape.w * k >= 30 && shape.h * k >= 17, node: null, tile: null };
      if (shape) {
        const path = document.createElementNS(NS, "path");
        path.setAttribute("d", shape.d); path.setAttribute("class", `cx-st ${rec.cls}`);
        path.setAttribute("tabindex", "-1"); path.setAttribute("role", "button"); path.setAttribute("aria-label", rec.label);
        path.dataset.k = p.key; path.dataset.n = n;
        svg.append(path);
        rec.node = path;
      }
      mine.push(rec);
    }
    // the names, over every outline, on the states with room for one
    for (const q of mine.filter((q) => q.node && q.roomy)) {
      const s = shapes.shapes[q.key], t = document.createElementNS(NS, "text");
      t.setAttribute("x", s.c[0]); t.setAttribute("y", s.c[1]); t.setAttribute("class", `cx-stn ${q.cls}`);
      t.setAttribute("font-size", (11 / k).toFixed(1)); t.setAttribute("aria-hidden", "true");
      t.textContent = q.key;
      svg.append(t);
    }
    figEl.append(svg);
    const aside = mine.filter((q) => !q.roomy);
    if (aside.length) {
      const strip = el("div", { class: "cx-tiles", role: "group", "aria-label": "Places too small to name on the map at this size, and places with no outline on it" });
      for (const q of aside) {
        q.tile = el("button", { type: "button", class: `cx-tile ${q.cls}`, tabindex: "-1", "data-k": q.key, "data-n": n, "aria-label": q.label, title: q.place.label },
          el("b", {}, q.key), el("span", {}, q.v == null ? "–" : fmtShown({ show: q.v, pct })));
        if (!q.node) q.node = q.tile;
        strip.append(q.tile);
      }
      figEl.append(el("p", { class: "cb-note cx-tiles-h" }, "Too small to name on the map at this size, or not on it:"), strip);
    }
    V.places.push(...mine);
    wrap.append(figEl);
  }
  pic.replaceChildren(wrap);
  if (shownN.length > 1) wrap.append(el("p", { class: "cb-note cx-scale" }, "One scale of shades for both maps."));
  $("#cx-legend").replaceChildren(legend(breaks, pct, V.count));
  wireMap(wrap);
  $("#cx-help").textContent = `Point at a ${lower(lv.name)} for its figure. Press it for what is behind it. With the keyboard: Tab to a map, then the arrow keys go from one ${lower(lv.name)} to the next in the table's order; Enter opens one.`;
}
function wireMap(wrap) {
  const recs = V.places;
  const of = (node) => recs.find((q) => q.node === node || q.tile === node);
  const hit = (e) => e.target.closest(".cx-st, .cx-tile");
  const first = recs.find((q) => q.n === S.hl && q.node); if (first) first.node.setAttribute("tabindex", "0");
  wrap.addEventListener("click", (e) => { const t = hit(e); if (!t) return; hideTip(); inspectPlace(of(t)); });
  wrap.addEventListener("pointerover", (e) => { const t = hit(e); if (t && e.pointerType === "mouse") placeTip(of(t), t); });
  wrap.addEventListener("pointerout", (e) => { if (hit(e)) hideTip(); });
  wrap.addEventListener("focusin", (e) => {
    const t = hit(e); if (!t) return;
    const q = of(t);
    recs.forEach((o) => { if (o.n === q.n) { if (o.node) o.node.setAttribute("tabindex", "-1"); if (o.tile) o.tile.setAttribute("tabindex", "-1"); } });
    t.setAttribute("tabindex", "0");
    if (t.matches(":focus-visible")) placeTip(q, t);
  });
  wrap.addEventListener("focusout", (e) => { if (hit(e)) hideTip(); });
  wrap.addEventListener("keydown", (e) => {
    const t = hit(e); if (!t) return;
    const q = of(t), mine = recs.filter((o) => o.n === q.n && o.node);
    let i = mine.indexOf(q);
    if (e.key === "Enter" || e.key === " ") { if (t.tagName !== "BUTTON") { e.preventDefault(); inspectPlace(q); } return; }
    if (e.key === "ArrowRight" || e.key === "ArrowDown") i = Math.min(mine.length - 1, i + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") i = Math.max(0, i - 1);
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = mine.length - 1;
    else return;
    e.preventDefault();
    mine[i].node.focus();
  });
}
function placeTip(q, node) {
  if (!q) return;
  const tip = $("#cx-tip");
  tip.replaceChildren(el("h4", {}, `${q.place.label} · ${ord(q.n)} Congress`), el("p", { class: "big" }, q.v == null ? "No figure" : fmtFigure(V.count, mapData().fig(q.n, q.key))));
  tip.hidden = false;
  const card = $("#cx-card").getBoundingClientRect(), b = node.getBoundingClientRect();
  const left = Math.max(8, Math.min(b.left - card.left + b.width / 2 - tip.offsetWidth / 2, card.width - tip.offsetWidth - 8));
  let top = b.top - card.top - tip.offsetHeight - 8; if (top < 4) top = b.bottom - card.top + 8;
  tip.style.left = left + "px"; tip.style.top = top + "px";
}
function inspectPlace(q) {
  const lv = V.lead.L.get(S.r);
  const row = V.top.find((r) => r.key === q.key && r.level === S.r) || { key: q.key, rk: S.r + "." + q.key, level: S.r, levelName: lv.name, label: q.place.label, depth: 0, path: [q.place.label], kidsLevel: null };
  inspect({ kind: "place", n: q.n, key: q.key, row, col: { key: "*", label: ord(q.n), cong: q.n } });
}
function mapTwin() {
  const { shownN, places, fig } = mapData();
  const lv = V.lead.L.get(S.r);
  const t = el("table");
  t.append(el("caption", {}, `${titleWords()}. ${cutWords().line} Rows are in the order of the ${lower(lv.many || "rows")}' names, not by any figure.`));
  t.append(el("thead", {}, el("tr", {}, el("th", { scope: "col" }, lv.name), ...shownN.map((n) => el("th", { scope: "col" }, `${ord(n)}: ${lower(V.count.name)}`)))));
  t.append(el("tbody", {}, places.map((p) => el("tr", {}, el("th", { scope: "row" }, p.label), ...shownN.map((n) => { const f = fig(n, p.key); return el("td", {}, f && f.v != null ? fmtFigure(V.count, f) : "no figure"); })))));
  $("#cx-twin").replaceChildren(t);
  $("#cx-twin-note").textContent = "The map shades each place by these figures. Nothing here is in order of size, and no row is numbered.";
}

// ------------------------------------------------------------------------------------------------ exact figures, and what is behind them
function markPicked() {
  ROOT.querySelectorAll(".cx-cell.on, .cx-bl.on, .cx-st.on, .cx-tile.on").forEach((n) => n.classList.remove("on"));
  if (!picked) return;
  const sel = picked.kind === "cell" ? `.cx-cell[data-ri="${picked.ri}"][data-ci="${picked.ci}"]`
    : picked.kind === "place" ? `:is(.cx-st, .cx-tile)[data-k="${CSS.escape(picked.key)}"][data-n="${picked.n}"]` : `.cx-bl[data-k="${CSS.escape(picked.key)}"][data-n="${picked.n}"]`;
  ROOT.querySelectorAll(sel).forEach((node) => node.classList.add("on"));
}
function inspect(p) {
  picked = p;
  markPicked();
  const parts = p.kind === "block" ? inspectBlock(p) : inspectCell(p);
  const phone = PHONE();
  const box = phone ? $("#cx-isheet-body") : $("#cx-inspect");
  box.replaceChildren(...parts);
  if (phone) { $("#cx-inspect").hidden = true; if (!$("#cx-isheet").open) $("#cx-isheet").showModal(); }
  else { placeInspect(p); $("#cx-inspect").hidden = false; $("#cx-inspect").scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" }); }
}
// In a table the panel opens right under the row that was pressed (a table of fifty states is long); in a picture, or a
// table that slides sideways, it sits under the picture. It is moved back there before any redraw, so it is never lost.
let inspectHome = null;
function homeInspect() {
  const box = $("#cx-inspect");
  if (inspectHome && box.previousSibling !== inspectHome) inspectHome.after(box);
  ROOT.querySelectorAll(".cx-insrow").forEach((r) => r.remove());
}
function placeInspect(p) {
  const box = $("#cx-inspect");
  if (!inspectHome) { inspectHome = document.createComment("exact figures"); box.before(inspectHome); }
  homeInspect();
  if (p.kind !== "cell") return;
  const cell = ROOT.querySelector(`.cx-cell[data-ri="${p.ri}"][data-ci="${p.ci}"]`), wrap = cell && cell.closest(".cx-gridwrap");
  if (!cell || !wrap || wrap.scrollWidth > wrap.clientWidth + 4) return;
  const tr = cell.closest("tr");
  const host = el("tr", { class: "cx-insrow", role: "row" }, el("td", { role: "cell", colspan: tr.children.length }));
  tr.after(host);
  host.firstChild.append(box);
}
function closeInspect() { picked = null; markPicked(); homeInspect(); $("#cx-inspect").hidden = true; if ($("#cx-isheet").open) $("#cx-isheet").close(); }
function inspectHead(title, sub) {
  return el("div", { class: "cx-ih" }, el("div", {}, PHONE() ? null : el("p", { class: "cb-lab" }, "Exact figures"), el("h3", { tabindex: "-1" }, title), sub ? el("p", { class: "cb-why" }, sub) : null),
    PHONE() ? null : el("button", { type: "button", class: "cb-mini", on: { click: closeInspect } }, "Close"));
}
function constraintsOf(row, col, extraLevelKey) {
  // what a figure is limited to, as [level id, key] pairs: its row, its column, and the "Only" choices
  const out = [];
  if (row && row.level) out.push([row.level, row.key]);
  if (col && V.colLevel && col.key !== "*" && !col.measure && col.cong == null) out.push([V.colLevel, col.key]);
  if (extraLevelKey) out.push(extraLevelKey);
  return { pairs: out, only: V.filters };
}
function inspectCell(p) {
  const { row, col } = p, x = shown(row, col), a = at(row, col);
  const out = [inspectHead(`${row.path ? row.path.join(" › ") : row.label} · ${col.label}${col.cong != null ? " Congress" : ""}`, [`${ord(a.n)} Congress`, cutWords().kick, onlyWords() ? "only " + onlyWords() : ""].filter(Boolean).join(" · "))];
  if (x.away) { out.push(el("p", {}, `${row.cong != null ? col.label : row.label} is not in the ${ord(a.n)} Congress's figures at all: there is no row there, which is not the same as a zero.`)); return out; }
  if (x.gap) { out.push(el("p", {}, "No record for this Congress in these figures.")); return out; }
  const dl = el("dl", { class: "cx-dl" });
  const add = (k, v, note) => dl.append(el("dt", {}, k), el("dd", {}, v, note ? el("small", {}, note) : null));
  add(a.count.name, fmtFigure(a.count, x.f), a.count.ratio ? "Analysis" : null);
  if (!a.count.ratio) {
    const ct = total(row, col, "col"), rt = p.kind === "place" ? null : total(row, col, "row");
    if (ct && ct.v) add(col.cong != null ? `Share of the ${col.label}'s ${fmt(ct.v)}` : `Share of the column (${fmt(ct.v)})`, fmt(100 * x.f.v / ct.v, 1) + "%");
    if (rt && rt.v) add(V.colField.kind === "congress" ? `Share of the row across these Congresses (${fmt(rt.v)})` : `Share of the row (${fmt(rt.v)})`, fmt(100 * x.f.v / rt.v, 1) + "%");
  }
  out.push(dl);
  if (a.count.ratio) out.push(el("p", { class: "cx-cannot" }, el("b", {}, "Analysis. What it cannot tell you: "), a.count.cannot));
  else if (a.count.cannot && a.count.cannot.length) out.push(el("p", { class: "cx-cannot" }, el("b", {}, "What it cannot tell you: "), [].concat(a.count.cannot)[0]));
  // the rows inside this one (a state's members, a group's topics), in the field's own order
  if (row.kidsLevel && V.tree) {
    const kids = V.tree.walk(row.kidsLevel, row.key, row.depth + 1, row.path, row.label);
    if (kids.length) out.push(el("div", { class: "cx-kids" }, el("p", { class: "cb-lab" }, `Inside ${row.label}, each ${lower(kids[0].levelName)}`),
      foldList("ul", kids.map((k) => () => el("li", {}, el("span", {}, k.label), el("b", {}, fmtShown(shown(k, col))))), 14),
      kids.length > 3 ? el("p", { class: "cb-why" }, `In the field's own order, not by the figure.`) : null));
  }
  const cons = constraintsOf(row.level ? row : null, col);
  out.push(listBox(a.n, a.count, cons));
  out.push(behindBox(a.n, a.count, cons));
  return out;
}
// a list that shows its first few and a button for the rest
function foldList(tag, makers, first) {
  const list = el(tag, {}, makers.slice(0, first).map((m) => m()));
  if (makers.length <= first) return list;
  const more = el("button", { type: "button", class: "cb-mini", on: { click: () => { list.append(...makers.slice(first).map((m) => m())); more.remove(); } } }, `Show all ${fmt(makers.length)}`);
  return [list, more];
}
// What is behind a figure, from another cube: the members who sponsored the measures in a cell. A cube names where to
// look ("behind": the cube, the field to list, and how its counts and fields are called there); the engine narrows that
// cube to the cell and lists the field's values with the same count, in that cube's own order (state, then family name).
function behindBox(n, count, cons) {
  const box = el("div", { class: "cx-list" });
  const spec = V.lead.behind;
  if (!spec || count.ratio || !entry(spec.cube) || !has(spec.cube, n)) return box;
  if (cons.pairs.some(([lv]) => lv === spec.field)) return box;
  const mid = spec.measures ? spec.measures[count.id] : count.id;
  if (!mid) return box;
  const name = spec.name || "members";
  if (S.at !== "whole" && V.lead.dayDim >= 0) {
    box.append(el("p", { class: "cb-why" }, `The ${name} behind a figure are kept for each Congress whole, not by day. Choose Whole Congress under Compare at to list them.`));
    return box;
  }
  box.append(el("p", { class: "cb-why" }, `Looking up the ${name} behind this figure…`));
  getCube(spec.cube, n).then((cube) => {
    box.replaceChildren();
    const lv = cube && cube.L.get(spec.field);
    if (!cube || !lv || !cube.mi.has(mid)) return;
    const called = spec.dims || {};
    const want = [...cons.pairs.map(([id, key]) => ({ lv: called[id] || id, keys: [key], from: id })), ...cons.only.map((f) => ({ lv: called[f.lv] || f.lv, keys: f.keys, from: f.lv }))];
    const cant = want.filter((w) => !cube.L.get(w.lv));
    if (cant.length) { box.append(el("p", { class: "cb-why" }, `The ${name} behind this figure cannot be narrowed by ${cant.map((w) => lower(V.lead.L.get(w.from).name)).join(" or ")}, so they are not listed here.`)); return; }
    const t = tally(cube, { rows: [spec.field], col: null, filters: want.map((w) => ({ lv: w.lv, keys: w.keys })), at: null });
    const mi = cube.mi.get(mid), up = lv.parent ? cube.L.get(lv.parent) : null;
    const items = lv.keys.map((k, i) => ({ label: lv.values[i], where: up ? up.values[lv.of[i]] : "", v: ((t.get(spec.field + "." + k + "|*") || [])[mi]) || 0 })).filter((x) => x.v);
    const sum = items.reduce((s, x) => s + x.v, 0);
    box.append(el("p", { class: "cb-lab" }, `${plural(items.length, name.replace(/s$/, ""), name)} behind this figure`));
    if (!items.length) { box.append(el("p", { class: "cb-why" }, "None on record.")); return; }
    box.append(...[].concat(foldList("ol", items.map((x) => () => el("li", {}, el("span", {}, x.label, x.where ? el("small", {}, " " + x.where) : null), el("b", {}, fmt(x.v)))), 10)));
    box.append(el("p", { class: "cb-why" }, `In the record's own order${spec.order ? " (" + spec.order + ")" : ""}, never by the figure. Their counts add up to ${fmt(sum)}`
      + (count.unit ? ` ${count.unit}` : "") + (spec.note ? ". " + spec.note : ".")));
  }).catch(() => { box.replaceChildren(el("p", { class: "cb-why" }, "The list could not be read just now.")); });
  return box;
}
function inspectBlock(p) {
  const b = p.block, f = p.frame;
  const shownN = [S.hl, S.pin].filter((n) => n && CUBES.get(S.x + "|" + n));
  const title = f === b || f.label === b.label ? b.label : `${f.label} › ${b.label}`;
  const out = [inspectHead(title, [cutWords().kick, onlyWords() ? "only " + onlyWords() : ""].filter(Boolean).join(" · "))];
  const dl = el("dl", { class: "cx-dl" });
  for (const n of shownN) {
    const fg = figure(n, b.rk, b.ck || "*", V.count), all = figure(n, S.z.length ? S.z[S.z.length - 1].join(".") : "*", "*", V.count);
    dl.append(el("dt", {}, `${ord(n)} Congress`), el("dd", {}, fmtFigure(V.count, fg), all && all.v ? el("small", {}, `${fmt(100 * (fg ? fg.v : 0) / all.v, 1)}% of ${fmt(all.v)}${S.z.length ? " in this part" : ""}`) : null));
  }
  out.push(dl);
  if (V.count.cannot && V.count.cannot.length) out.push(el("p", { class: "cx-cannot" }, el("b", {}, "What it cannot tell you: "), [].concat(V.count.cannot)[0]));
  if (b.zoom) out.push(el("p", {}, el("button", { type: "button", class: "cb-btn", on: { click: () => { const z = b.zoom; closeInspect(); zoomTo(z); } } }, `Look inside ${b.zoom.label}`)));
  const pairs = [[b.level, b.lkey]]; if (b.rk !== b.key && f.level !== b.level) pairs.push([f.level, f.lkey]);
  out.push(listBox(p.n, V.count, { pairs, only: V.filters }));
  out.push(behindBox(p.n, V.count, { pairs, only: V.filters }));
  return out;
}
// the list behind a figure (the laws behind "became law"), when the cube names one for the measure
function listBox(n, count, cons) {
  const box = el("div", { class: "cx-list" });
  const id = count.list;
  const file = id && MAN.lists && MAN.lists[id] && MAN.lists[id][String(n)];
  if (!file || count.ratio) return box;
  box.append(el("p", { class: "cb-why" }, "Looking up what is behind this figure…"));
  const k = id + "|" + n;
  const ready = LISTS.has(k) ? Promise.resolve(LISTS.get(k)) : fetch("data/" + file.file).then((r) => r.json()).then((d) => { LISTS.set(k, d); return d; });
  ready.then((list) => {
    const cube = CUBES.get(S.x + "|" + n);
    if (!cube || (list.of && list.of.cube !== S.x)) { box.replaceChildren(); return; }
    const want = [...cons.pairs.map(([lv, key]) => ({ lv: cube.L.get(lv), keys: [key] })), ...cons.only.map((f) => ({ lv: cube.L.get(f.lv), keys: f.keys }))].filter((w) => w.lv);
    // a field the list does not carry cannot narrow it: say so instead of showing too much
    const cant = want.filter((w) => !(w.lv.dim in list.dims) && !w.lv.ends);
    const cut = S.at === "whole" ? Infinity : S.at;
    const priv = count.id !== (list.of.measures || [])[0];
    const rows = list.rows.filter((r) => r[list.day] <= cut && (!priv || r[list.cols.indexOf("private")] === 1) && want.every((w) => {
      if (w.lv.ends) {            // a part of the Congress: the part the law's own day falls in
        let bi = w.lv.ends.findIndex((e) => e != null && r[list.day] <= e); if (bi < 0) bi = w.lv.ends.length - 1;
        return w.keys.includes(w.lv.keys[bi]);
      }
      const pos = list.dims[w.lv.dim]; if (pos == null) return true;
      return w.keys.includes(w.lv.keys[w.lv.up[r[pos]]]);
    }));
    box.replaceChildren();
    if (cant.length) { box.append(el("p", { class: "cb-why" }, `The list cannot be narrowed by ${cant.map((w) => lower(w.lv.name)).join(" or ")}, so it is not shown for this figure.`)); return; }
    const ci = (name) => list.cols.indexOf(name);
    const item = (r) => {
      const type = r[ci("type")], num = r[ci("number")], law = r[ci("law")];
      const url = (list.url.other && list.url.other[law]) || `${list.url.base}${list.url.slug[type]}/${num}`;
      const date = longDate(addDays(list.start, r[list.day] - 1));
      return el("li", {}, el("a", { href: url, rel: "noopener" }, `${r[ci("private")] ? "Private Law" : "Public Law"} ${law}`), " ", el("b", {}, `${list.labels[type] || type} ${num}`), " ", el("span", {}, r[ci("title")]), el("small", {}, `${date} · ${list.areas[r[ci("area")]]}`));
    };
    const FIRST = 8;
    const ul = el("ol", { class: "cx-laws" }, rows.slice(0, FIRST).map(item));
    box.append(el("p", { class: "cb-lab" }, `${plural(rows.length, "law")} behind this figure`), rows.length ? ul : el("p", { class: "cb-why" }, "None."));
    if (rows.length > FIRST) box.append(el("button", { type: "button", class: "cb-mini", on: { click: (e) => { ul.append(...rows.slice(FIRST).map(item)); e.target.remove(); } } }, `Show all ${fmt(rows.length)}`));
    if (rows.length) box.append(el("p", { class: "cb-why" }, "In the order the laws were numbered. Each link opens the Library of Congress's own page for the measure."));
  }).catch(() => { box.replaceChildren(el("p", { class: "cb-why" }, "The list could not be read just now.")); });
  return box;
}

// ------------------------------------------------------------------------------------------------ the download, the notes, the sources
const csvCell = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function viewCSV() {
  const meta = [["view", titleWords()], ["compare_at", S.at === "whole" ? "whole Congress" : "day " + S.at], ["only", onlyWords() || "everything"], ["method", `${V.lead.notes.method}`], ["source", V.lead.notes.source]];
  const out = [];
  if (S.g === "map") {
    const { shownN, places, fig } = mapData();
    out.push([lower(V.rowField.name).replace(/\W+/g, "_"), "key", ...shownN.map((n) => `congress_${n}`), "count", "unit", ...meta.map((m) => m[0])].join(","));
    for (const p of places) out.push([p.label, p.key, ...shownN.map((n) => { const f = fig(n, p.key); return f && f.v != null ? +f.v.toFixed(4) : ""; }), V.count.name, V.count.unit || "", ...meta.map((m) => m[1])].map(csvCell).join(","));
    return out.join("\n") + "\n";
  }
  if (S.g === "tree") {
    const shownN = [S.hl, S.pin].filter((n) => n && CUBES.get(S.x + "|" + n));
    const data = new Map(shownN.map((n) => [n, treeData(n)]));
    out.push(["block", "inside", ...shownN.map((n) => `congress_${n}`), "count", "unit", ...meta.map((m) => m[0])].join(","));
    (data.get(S.hl) || []).forEach((f, fi) => {
      out.push([f.label, "", ...shownN.map((n) => data.get(n)[fi].v), V.count.name, V.count.unit || "", ...meta.map((m) => m[1])].map(csvCell).join(","));
      f.blocks.forEach((b, bi) => out.push([b.label, f.label, ...shownN.map((n) => (data.get(n)[fi].blocks[bi] || { v: 0 }).v), V.count.name, V.count.unit || "", ...meta.map((m) => m[1])].map(csvCell).join(",")));
    });
    return out.join("\n") + "\n";
  }
  const rows = V.rowsShown, cols = V.cols;
  const share = S.sh !== "n" && !(V.count.ratio);
  out.push([lower(V.rowField.name).replace(/\W+/g, "_"), "level", ...cols.flatMap((c) => share ? [c.label, c.label + " share %"] : [c.label]), "count", "numbers", ...meta.map((m) => m[0])].map(csvCell).join(","));
  rows.forEach((r, ri) => out.push([r.path ? r.path.join(" > ") : r.label, r.levelName || V.rowField.name, ...cols.flatMap((c, ci) => { const x = V.cellsShown[ri][ci]; const raw = x.gap || !x.f || x.f.v == null ? "" : +x.f.v.toFixed(4); return share ? [raw, x.show == null ? "" : +x.show.toFixed(2)] : [raw]; }),
    (V.rowField.kind === "set" || V.colField.kind === "set") ? "each named" : V.count.name, S.sh === "n" ? "as counted" : S.sh === "col" ? "share of column" : "share of row", ...meta.map((m) => m[1])].map(csvCell).join(",")));
  return out.join("\n") + "\n";
}
function face() {
  const cw = cutWords();
  $("#cx-kick").textContent = `${V.lead.name} · ${cw.kick}${onlyWords() ? " · only " + onlyWords() : ""}`;
  $("#cx-title").textContent = titleWords();
  $("#cx-cutline").textContent = cw.line;
  const f = [];
  const open = V.scope.map(congress).filter((c) => c && !c.complete);
  if (open.length && S.at === "whole" && V.scope.length > 1) f.push(el("p", { class: "cx-warn" }, el("b", {}, `The ${ord(open[0].n)} is not over. `), "Next to finished Congresses its figures are short by everything still to come, and a Congress does much of its enacting in its last weeks. ", V.lead.dayDim >= 0 && sameDay(V.lead, V.scope) != null ? el("a", { href: hrefFor({ at: sameDay(V.lead, V.scope) }) }, "Compare at the same day instead") : null));
  const setOn = V.rowField.kind === "set" || V.colField.kind === "set";
  if (V.count.ratio && !setOn) f.push(el("p", { class: "cx-analysis" }, el("span", { class: "cb-k v" }, "Analysis"), " ", el("b", {}, V.count.name + ". "), "What it cannot tell you: ", V.count.cannot));
  if (S.sh !== "n" && !V.count.ratio) f.push(el("p", { class: "cx-analysis" }, el("span", { class: "cb-k v" }, "Analysis"), " ", `Each cell is its share of ${S.sh === "col" ? "its column" : "its row"}. A share of a small number moves a lot: press a cell for the count behind it.`));
  for (const s of V.faces) f.push(el("p", { class: "cx-scope" }, s));
  if (V.missing.length) f.push(el("p", { class: "cx-warn" }, `No figures of this kind for the ${V.missing.map(ord).join(", ")}: ${V.missing.length > 1 ? "they are" : "it is"} left out, never counted as zero.`));
  $("#cx-face").replaceChildren(...f);
}
function notes() {
  const n = [];
  // each cube's own caveats; one that only some Congresses carry is named with them
  const by = new Map();
  for (const cube of V.cubes) for (const c of (cube.notes.caveats || [])) { if (!by.has(c)) by.set(c, []); by.get(c).push(cube.congress); }
  for (const [text, list] of by) {
    if (/is not over: it is counted through/.test(text)) continue;        // said on the face of the view
    n.push([list.length === V.cubes.length ? "" : "gap", list.length === V.cubes.length ? text : `${list.sort((a, b) => a - b).map(ord).join(", ")} Congress: ${text}`]);
  }
  if (S.g !== "tree" && S.g !== "map" && V.anyAway) n.push(["", "An empty cell means no row in that Congress's figures at all (a member who did not serve in it), which is not a zero."]);
  if (V.hidden) n.push(["", `${plural(V.hidden, "row")} with nothing in ${V.hidden === 1 ? "it" : "them"} ${V.hidden === 1 ? "is" : "are"} not listed.`]);
  if (V.hiddenCols) n.push(["", `${plural(V.hiddenCols, "column")} with nothing in ${V.hiddenCols === 1 ? "it" : "them"} ${V.hiddenCols === 1 ? "is" : "are"} not shown.`]);
  if (S.g !== "tree" && S.g !== "map" && V.rowLevels.length > 1) n.push(["", "A row with an arrow opens onto the rows inside it. Shades are on one scale for every row, so a group is darker than its parts."]);
  $("#cx-notes").replaceChildren(...n.map(([c, t]) => el("p", { class: c || null }, t)));
  // in words
  const parts = [el("b", {}, "In words: "), `${titleWords()}. `];
  if (S.g !== "tree" && S.g !== "map" && V.rowField.kind !== "set") {
    const bits = V.cols.filter((c) => !c.missing).map((c) => { const tt = total(null, c, "col"); return tt && tt.v != null ? `${c.label} ${fmtTotal(tt)}` : null; }).filter(Boolean);
    if (bits.length && bits.length <= 14) parts.push(`${V.count.ratio && V.colField.kind !== "set" ? "Over all rows" : "Each column's total"}: ${bits.join("; ")}. `);
  }
  parts.push("Every figure is one press away, and the table can be downloaded as it stands.");
  $("#cx-summary").replaceChildren(...parts);
  $("#cx-foot").replaceChildren(
    el("button", { type: "button", class: "cb-mini", id: "cx-csv", on: { click: () => download(viewCSV(), `congress-by-congress-${S.x}-${S.g}-${S.n}.csv`) } }, "Download exactly these numbers (CSV)"),
    el("span", { class: "cx-method" }, `Method ${V.lead.notes.method}. `, el("a", { href: "#cx-src-card", on: { click: (e) => { e.preventDefault(); $("#cx-src-card").scrollIntoView({ behavior: still() ? "auto" : "smooth" }); $("#cx-src-h").focus({ preventScroll: true }); } } }, "Sources and how we count")));
}
function sources() {
  const cube = V.lead, parts = [];
  parts.push(el("p", {}, `${cube.about || cube.name} Every figure is counted from the public record and labelled Analysis because the counting is ours. Method `, el("b", {}, cube.notes.method), "."));
  parts.push(el("p", {}, cube.notes.source));
  const src = (cube.notes.sources || []).map((id) => MAN.sources[id]).filter(Boolean);
  if (src.length) parts.push(el("ul", { class: "cb-list cb-src" }, src.map((s) => el("li", {}, el("a", { href: s.url, rel: "noopener" }, s.name), ` (${s.kind === "official" ? "official" : "secondary, kept from official records"})`))));
  parts.push(el("h3", {}, "The fields"));
  parts.push(el("ul", { class: "cb-list" }, fieldsOf(cube).filter((f) => f.kind === "level").map((f) => { const lv = cube.L.get(f.id); return el("li", {}, el("b", {}, `${lv.name}. `), lv.about || `${plural(lv.values.length, "value")}.`); })));
  parts.push(el("h3", {}, "What can be counted"));
  parts.push(el("ul", { class: "cb-list" }, countables(cube).map((m) => el("li", {}, el("b", {}, `${m.name}. `), m.ratio ? `Analysis: ${lower(cube.measures.find((q) => q.id === m.num).name)} over ${lower(cube.measures.find((q) => q.id === m.den).name)}, worked out after adding up. What it cannot tell you: ${m.cannot}` : (m.def || "")))));
  parts.push(el("h3", {}, "The Congresses in these figures"));
  const t = el("table");
  t.append(el("thead", {}, el("tr", {}, ...["Congress", "Read through", "Size of its figures"].map((h) => el("th", { scope: "col" }, h)))));
  t.append(el("tbody", {}, avail().filter((n) => has(S.x, n)).reverse().map((n) => { const c = congress(n); return el("tr", {}, el("td", {}, `${ord(n)}`), el("td", {}, c.complete ? "the whole Congress" : `day ${c.as_of_day} of ${c.days} (${longDate(c.as_of)})`), el("td", {}, `${fmt(entry(S.x).files[String(n)].bytes / 1000)} KB`)); })));
  parts.push(el("div", { class: "cb-table-wrap" }, t));
  if (MAN.skipped && MAN.skipped.length) parts.push(el("p", {}, `Congresses whose record is still being loaded or checked: ${MAN.skipped.map((s) => ord(s.n)).join(", ")}. They appear here once their check passes.`));
  const gaps = MAN.congresses.filter((c) => (c.gaps || []).length && S.c.includes(c.n));
  if (gaps.length) { parts.push(el("h3", {}, "What a chamber itself does not publish")); parts.push(el("ul", { class: "cb-list" }, gaps.flatMap((c) => c.gaps.map((g) => el("li", {}, el("b", {}, `${ord(c.n)}: `), g.words))))); }
  parts.push(el("h3", {}, "How these views are kept fair"));
  parts.push(el("ul", { class: "cb-list" }, [
    "Every figure here adds back, exactly, to the figures of the Day by day view: the same counts by the same rules, filed by field.",
    "At the same day: every Congress is cut at the same 30-day mark of its own term. Whole: each to its end, and an unfinished one says so on the face of the view.",
    "A share is worked out after adding up, never by averaging shares, and the counts it rests on are one press away.",
    "A table opens in the record's own order. You may sort it; no row is numbered and nothing is marked out for being large or small.",
    "Red and blue appear only on a party's own name. Everything else is green, brass and ink, with a figure or a label wherever a shade carries meaning.",
    "Nothing about you leaves this device. The address holds only your choices.",
  ].map((x) => el("li", {}, x))));
  $("#cx-src").replaceChildren(...parts);
}

// ------------------------------------------------------------------------------------------------ route and draw
function picture() {
  hideTip();
  homeInspect();
  $("#cx-card").dataset.g = S.g;
  if (S.g === "map") { drawMap(); mapTwin(); $("#cx-twin-card").hidden = false; }
  else if (S.g === "tree") { drawTree(); treeTwin(); $("#cx-twin-card").hidden = false; }
  else { drawGrid(); $("#cx-twin-card").hidden = true; drawCrumbs(); }
  markPicked();
}
async function route() {
  if (!MAN || !window.__cbc.fieldsWay()) return;
  const my = ++turn;
  const box = $("#cx");
  if (!(MAN.cubes || []).length) { $("#cx-title").textContent = "The figures for these views are not here yet."; return; }
  const s = await normalize(parse());
  if (my !== turn) return;
  if (!s) { $("#cx-title").textContent = "The figures for this view could not be loaded."; return; }
  const sameView = S && toHash(S).replace(/&(open|s)=[^&]*/g, "") === toHash(s).replace(/&(open|s)=[^&]*/g, "");
  S = s;
  const want = toHash(S);
  if (want !== location.hash) history.replaceState(null, "", want);
  box.dataset.state = "loading";
  const lead = CUBES.get(S.x + "|" + S.hl);
  await Promise.all([...scopeOf(S).filter((n) => has(S.x, n)).map((n) => getCube(S.x, n)),
    S.g === "map" && lead ? getMap(lead.L.get(S.r).map) : null]);
  if (my !== turn) return;
  if (!sameView) { picked = null; allRows = false; $("#cx-inspect").hidden = true; }
  starts();
  build();
  controls();
  face();
  picture();
  notes();
  sources();
  box.dataset.state = "ready";
  // exact figures that were open stay open when only the rows' order or what is opened changed
  if (picked && sameView && picked.kind === "cell" && V.rowsShown && !PHONE()) {
    const ri = V.rowsShown.findIndex((r) => r.key === picked.row.key && r.level === picked.row.level), ci = V.cols.findIndex((c) => c.key === picked.col.key);
    if (ri >= 0 && ci >= 0) inspect({ kind: "cell", ri, ci, row: V.rowsShown[ri], col: V.cols[ci] }); else closeInspect();
  }
}
function begin() {
  MAN = window.__cbc.MAN;
  wire();
  starts();
  window.addEventListener("hashchange", route);
  new MutationObserver(() => { if (window.__cbc.fieldsWay() && V) picture(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-contrast", "data-scale", "data-face"] });
  route();
}
if (window.__cbc) begin(); else document.addEventListener("cbc:ready", begin, { once: true });
