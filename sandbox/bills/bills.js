/* Bills: the clerk's corner. One page, three objects: the board (time), the catalog (finding), the desk (one bill).
   Routes: "" the front; "board[&v=moved&k=laws|floor|cmte|new]" the board's page; "following[&try=<keys>&seen=<n>]";
   "bill=<key>&vote=<H|S><roll>" opens a vote sheet; "catalog[&g=&t=&s=&f=&sort=&mine=1]"; "bill=<key>[&seen=<n>][&step=<n>]" (seen: a
   try-out of "new since you last looked"; step: arrive with that step open); "calendar", "vote=<id>", "member=<id>". Search words stay
   in memory and never go in the address. Alerts, posted items, follows and reminders come only from window.tcaCongress.
   On the device: one key, tca.bills.v1 = {d: [days], s: {key: steps}, m: the reader's state, only if they ask}. */
const D = document, root = D.querySelector("#bl .bl-root");
const $ = (s, r = root) => r.querySelector(s), $$ = (s, r = root) => [...r.querySelectorAll(s)];
const US = "../../us/", KEY = "tca.bills.v1";
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4"/></svg>';
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>';
const TRACKS = '<svg class="bl-tracks" viewBox="0 0 44 16" aria-hidden="true" fill="currentColor"><ellipse cx="5" cy="11" rx="3.2" ry="2" transform="rotate(-20 5 11)"/><ellipse cx="17" cy="5" rx="3.2" ry="2" transform="rotate(-20 17 5)"/><ellipse cx="28" cy="11" rx="3.2" ry="2" transform="rotate(-20 28 11)"/><ellipse cx="39" cy="5" rx="3.2" ry="2" transform="rotate(-20 39 5)"/></svg>';
const STATUS = [["law", "Became law"], ["pres", "Waiting on the President"], ["both", "Passed both, not final"], ["house", "Passed the House"], ["senate", "Passed the Senate"], ["adopted", "Adopted"],
  ["vetoed", "Vetoed"], ["failed", "Failed a floor vote"], ["tabled", "Tabled (set aside)"], ["reported", "Reported by committee"], ["committee", "In committee"], ["intro", "Introduced"]];
const FLAGS = [["rv", "Has a recorded vote", "recorded_vote"], ["up", "Coming up", "coming_up"], ["rated", "Rated", "rated"]];
/* each chamber's final vote to pass the text (card.passage), with the federal page's own meanings (browseOK there) */
const KINDS = [["both", "Both parties’ majorities yes"], ["party", "Party-line"], ["close", "Close (10 points or less)"], ["voice", "No tally (voice vote or unanimous consent)"]];
const SUP_STEPS = [0, 50, 60, 70, 80, 90, 95, 100];
const supWords = i => (i === 0 ? "Any share yes" : SUP_STEPS[i] === 100 ? "Every vote yes" : `${SUP_STEPS[i]}% or more yes`);
const TYPES = {hr: "H.R.", s: "S.", hres: "H.Res.", sres: "S.Res.", hjres: "H.J.Res.", sjres: "S.J.Res.", hconres: "H.Con.Res.", sconres: "S.Con.Res."};
const CH = {H: "House", S: "Senate"};

/* ---------- small tools ---------- */
function h(tag, attrs, ...kids) {
  const e = D.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else if (k === "html") e.innerHTML = v;
    else if (k === "style") e.style.cssText = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false && c !== "") e.append(c.nodeType ? c : D.createTextNode(String(c)));
  return e;
}
/* replaceChildren with h()'s rule: nothing drawn for null, false or "" (replaceChildren would print "null") */
const put = (el, ...k) => el.replaceChildren(...k.flat(9).filter(c => c != null && c !== false && c !== ""));
const day = (s, yr = true) => { if (!s) return ""; const [y, m, d] = s.slice(0, 10).split("-").map(Number); return `${MO[m - 1]} ${d}${yr ? ", " + y : ""}`; };
const ymd = t => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
const num = n => Number(n).toLocaleString("en-US");
const dot = s => (s && !/[.!?]$/.test(s) ? s + "." : s || "");
const numberOf = key => { const m = /^([a-z]+)(\d+)-/.exec(key || ""); return m ? `${TYPES[m[1]] || m[1].toUpperCase()} ${m[2]}` : key; };
const api = () => window.tcaCongress || null;
const store = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* the device said no: nothing is kept */ } },
  clear() { try { localStorage.removeItem(KEY); } catch { /* nothing to forget */ } }
};
function still() {
  try {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    const d = D.documentElement.dataset;
    if (d.motion === "reduced" || d.calm === "on") return true;
    if (localStorage.getItem("motion") === "off") return true;
  } catch { /* fall through */ }
  return false;
}
const setStill = () => root.classList.toggle("bl-still", still());
setStill();
new MutationObserver(setStill).observe(D.documentElement, {attributes: true, attributeFilter: ["data-motion", "data-calm"]});
function replay(el, cls) { if (still()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
/* the page's own sentence with its plain-words twin (Reading & access: plain words, and the Beginner level) */
const say = (std, plain) => [h("span", {class: "say-std", text: std}), h("span", {class: "say-plain", text: plain})];
/* terms of art the page itself uses, each with its twin; tw(words) gives both when there is one. To add a twin, add a line here */
const TWINS = {"Reported by committee": "Approved by a committee (reported)", "Tabled (set aside)": "Set aside (tabled)", "Pro forma": "Formal only (pro forma)", "Cloture": "End debate",
  "No tally (voice vote or unanimous consent)": "No count taken (by voice, or with no one objecting)", "A pro forma session": "A short formal session (pro forma)", "Report": "Committee report"};
const tw = w => (TWINS[w] ? say(w, TWINS[w]) : w);
/* the version a summary describes, in plain words beside the record's own */
const verPlain = v => v.replace(/^Engrossed in (House|Senate)$/, "passed by the $1 (engrossed)").replace(/^Reported (?:to|in) (House|Senate)$/, "approved by a $1 committee (reported)").replace(/^Enrolled Bill$/, "final, as sent to the President (enrolled)");
/* many votes under one step: the deciding vote, then the rest behind a fold */
const votesOf = list => (list.length > 3 ? [voteBox(list[0]), h("details", {class: "bl-fold", "data-open-lv": "5"}, h("summary", {text: `${list.length - 1} more recorded votes under this step`}), list.slice(1).map(voteBox))] : list.map(voteBox));

/* ---------- follows (the shell's, kept on the device) ---------- */
const mem = new Set();
const fol = {
  list() { try { const a = api(); if (a && a.follows) return (a.follows.list() || []).map(x => (typeof x === "string" ? x : x && x.key)).filter(Boolean); } catch { /* use memory */ } return [...mem]; },
  has(k) { try { const a = api(); if (a && a.follows) return !!a.follows.has(k); } catch { /* use memory */ } return mem.has(k); },
  toggle(k) { try { const a = api(); if (a && a.follows) { a.follows.toggle(k); onFollows(); return; } } catch { /* use memory */ } mem.has(k) ? mem.delete(k) : mem.add(k); onFollows(); }
};
function star(key, number, wide) {
  const on = fol.has(key);
  return h("button", {class: wide ? "bl-btn pri" : "bl-star", type: "button", "data-star": key, "data-n": number, "aria-pressed": String(on), "aria-label": wide ? null : (on ? "Following " : "Follow ") + number,
    html: STAR + (wide ? `<span>${on ? "Following" : "Follow"}</span>` : ""), onclick: e => { e.preventDefault(); fol.toggle(key); }});
}
function onFollows() {
  for (const b of $$("[data-star]")) {
    const on = fol.has(b.dataset.star); b.setAttribute("aria-pressed", String(on));
    const sp = b.querySelector("span"); if (sp) sp.textContent = on ? "Following" : "Follow"; else b.setAttribute("aria-label", (on ? "Following " : "Follow ") + b.dataset.n);
  }
  const n = fol.list().length, badge = $("#bl-nfollow"); badge.textContent = n; badge.hidden = !n;
  if (DATA) { followBox(); if (S.mine && !$("#bl-catalog").hidden) results(); if (root.dataset.view === "following") following(parse().p); }
}

/* ---------- state and routes ---------- */
let DATA = null, lastCat = "#catalog", firstRoute = true;
addEventListener("bl:cat", e => { const d = e.detail; if (d.set) lastCat = d.set; d.was = lastCat; });      /* the tour asks, and gives back */
const BD = window.blData, CARDS = BD.cards, FULL = BD.full, openCabs = new Set();      /* the record, through the data layer */
const S = {q: "", g: "", t: "", s: "", f: new Set(), sort: "voted", mine: false, vk: "", sup: 0, ch: ""};
function parse() {
  let raw = location.hash.replace(/^#/, ""); try { raw = decodeURIComponent(raw); } catch { /* keep it raw */ }
  const parts = raw.split("&"), head = parts.shift() || "", p = {};
  for (const x of parts) { const i = x.indexOf("="); if (i > 0) p[x.slice(0, i)] = x.slice(i + 1); }
  if (head.startsWith("bill=")) return {view: "bill", key: head.slice(5).replace(/[^a-z0-9-]/g, ""), p};
  if (head === "catalog") return {view: "catalog", p};
  if (head === "board" || head === "following" || head === "calendar") return {view: head, p};
  if (/^(vote|member)=/.test(head)) return {view: head.split("=")[0], id: head.slice(head.indexOf("=") + 1).replace(/[^A-Za-z0-9_.-]/g, ""), p};
  return {view: "front", anchor: head, p};
}
function catHash(over = {}) {
  const s = {g: S.g, t: S.t, s: S.s, f: [...S.f], sort: S.sort, mine: S.mine, vk: S.vk, sup: S.sup, ch: S.ch, ...over};
  return "#catalog" + (s.g ? "&g=" + s.g : "") + (s.t ? "&t=" + s.t : "") + (s.s ? "&s=" + s.s : "") + (s.f.length ? "&f=" + s.f.join(",") : "")
    + (s.vk ? "&vk=" + s.vk : "") + (s.sup ? "&sup=" + s.sup : "") + (s.ch ? "&ch=" + s.ch : "") + (s.sort && s.sort !== "voted" ? "&sort=" + s.sort : "") + (s.mine ? "&mine=1" : "");
}
function takeCat(p) {
  const ok = v => (/^[a-z0-9]+$/.test(v || "") ? v : "");
  S.g = ok(p.g); S.t = ok(p.t); S.s = ok(p.s); S.sort = ["voted", "recent", "number"].includes(p.sort) ? p.sort : "voted"; S.mine = p.mine === "1";
  S.f = new Set((p.f || "").split(",").filter(x => FLAGS.some(f => f[0] === x)));
  S.vk = KINDS.some(k => k[0] === p.vk) ? p.vk : ""; S.sup = /^[1-7]$/.test(p.sup || "") ? +p.sup : 0; S.ch = p.ch === "H" || p.ch === "S" ? p.ch : "";
}
const bigText = () => /^(150|200)$/.test(D.documentElement.dataset.scale || "");
const midWidth = () => innerWidth > 700 && innerWidth < 1280 && !bigText();      /* a bill beside its list; large text gets the bill as a page */
/* a phone gives the screen to the page: the section's row tucks away on the way down and returns on the way up */
let lastY = 0;
addEventListener("scroll", () => {
  const y = scrollY; if (Math.abs(y - lastY) < 10) return;
  root.classList.toggle("bl-tucked", innerWidth <= 700 && y > lastY && y > 240 && root.dataset.view !== "front" && !$(".bl-nav").contains(D.activeElement)); lastY = y;
}, {passive: true});
/* a small tablet's bill sheet is fixed: it starts just under the top bar, wherever the bar stands (a banner above it scrolls away) */
function sheetTop() {
  if (root.dataset.view !== "bill" || innerWidth <= 700 || innerWidth >= 800) return;
  const t = D.querySelector(".tca-top"), y = Math.max(0, t ? t.getBoundingClientRect().bottom : 62) + 10;
  if (root._st !== y) root.style.setProperty("--sheet-top", (root._st = y) + "px");
}
addEventListener("scroll", sheetTop, {passive: true}); addEventListener("resize", sheetTop);
let shown = "", routeN = 0;
/* the tour is a file of its own: read when asked for (#tour), for its one offer on a first visit, or when a reader left it mid-way (t in the key) */
function tour(go) {
  import("./bills-tour.js").then(m => m.default(go)).catch(e => { console.error(e); if (go) { history.replaceState(null, "", "#"); for (const a of $$('[href="#tour"]')) a.textContent = "The tour could not load"; } });
}
function route() {      /* the files a route needs are read first; only the newest route draws */
  const T = /^#tour/.test(location.hash), o = store.get().t; if (T || (o ? o.s != null && !o.off : !location.hash[1])) tour(T);
  const r = parse(), n = ++routeN, w = BD.need(r), keep = r.view === "bill" && shown === `bill|${r.key}|${r.p.seen || ""}`;
  if (!w) return draw(r);
  const t = setTimeout(() => n === routeN && !keep && BD.busy(r), 250);
  w.then(() => { clearTimeout(t); if (n === routeN) draw(parse()); });
}
function draw(r) {
  const v = r.view;
  root.dataset.view = v;
  const on = {"bl-hero": v === "front", "bl-strip": v !== "front", "bl-front": v === "front", "bl-catalog": v === "catalog", "bl-desk": v === "bill", "bl-boardpage": v === "board", "bl-following": v === "following", "bl-page": /^(calendar|vote|member)$/.test(v)};
  for (const id of Object.keys(on)) D.getElementById(id).hidden = !on[id];
  const cur = v === "following" || (v === "catalog" && r.p.mine === "1") ? "following" : /^(calendar|board|catalog|bill)$/.test(v) ? v.replace("bill", "catalog") : "";
  root.classList.remove("bl-tucked");
  for (const a of $$("[data-nav]")) a.dataset.nav === cur ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  /* a change that only opens or closes a vote sheet, or turns the board's switch, leaves the page where it is */
  const sig = v === "bill" ? `bill|${r.key}|${r.p.seen || ""}` : v, same = sig === shown && /^(bill|board|calendar|member)$/.test(v);
  if (v === "catalog") { takeCat(r.p); lastCat = catHash(); catalog(); if (shown !== "catalog") replay($("#bl-results"), "bl-deal"); if (r.p.sheet === "1" && !$("#bl-rail").firstChild && !$("#bl-sheet").open) { homeFocus($("#bl-open-sheet")); $("#bl-sheet").showModal(); } }
  if (v === "bill" && !same) { catalog(r.key); desk(r.key, r.p); }
  if (v === "board") boardPage(r.p, false);
  if (v === "following") following(r.p);
  if (v === "calendar") calendarPage(r.p);
  if (v === "vote") votePage(r.id);
  if (v === "member") memberPage(r.id, r.p);
  if (v === "calendar") daySheet(r.p); else voteSheet(v === "bill" ? r.key : "", r.p.vote);
  const m = FULL.get(r.key) || CARDS.get(r.key) || {};
  D.title = ({calendar: "The calendar of Congress · ", vote: "A recorded vote · ", member: "A member’s votes · ", bill: (m.number || "A measure") + " · ", catalog: "The catalog · ", board: "The board · ", following: "What you follow · "}[v] || "") + "Bills · The Civic Archive";
  if (!firstRoute && !same) {
    const keep = v === "bill" && midWidth();
    if (!keep) scrollTo(0, 0);
    const hd = {catalog: "#bl-cat-h", bill: "#bl-dk-t", board: "#bl-bp-h", following: "#bl-fw-h", calendar: "#bl-pg-h", vote: "#bl-pg-h", member: "#bl-pg-h"}[v], el = hd && $(hd);
    if (el && !D.activeElement.matches("input,select,.bl-drawer,.bl-chip,.bl-on a,.bl-seg a")) el.focus({preventScroll: true});
    if (keep) $("#bl-desk").scrollTop = 0;
  }
  shown = sig; firstRoute = false; sheetTop(); roomFit();
}

/* ---------- index cards ---------- */
function card(c, tag = "li") {
  return h(tag, {class: "bl-ic", "data-key": c.key},
    h("div", {class: "bl-ic-top"}, h("span", {class: "bl-ic-n", text: c.number}), h("span", {class: "bl-st " + c.status_class}, tw(c.status))),
    h("a", {class: "bl-ic-t", href: "#bill=" + c.key, text: c.title}),
    c.nickname && h("p", {class: "bl-ic-aka", text: "Also known as " + c.nickname}),
    c.vote_line && h("p", {class: "bl-ic-v", text: dot(c.vote_line)}),
    h("p", {class: "bl-ic-m"}, h("span", null, h("b", {text: c.topic_name || "Not labelled yet"})), c.law && h("span", {text: c.law}),
      c.sponsor && h("span", {text: `${c.sponsor.name} (${c.sponsor.seat})`}), c.latest && h("span", {text: "Latest action " + day(c.latest.date)})),
    star(c.key, c.number));
}

/* ---------- THE BOARD ---------- */
const START = Date.UTC(2025, 0, 3), DAYS = Math.round((Date.UTC(2027, 0, 3) - START) / 864e5);
function easternNow() { const p = {}; for (const x of new Intl.DateTimeFormat("en-US", {timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric"}).formatToParts(new Date())) p[x.type] = +x.value; return p; }
const dayN = () => { const e = easternNow(); return Math.min(DAYS, Math.max(1, Math.round((Date.UTC(e.year, e.month - 1, e.day) - START) / 864e5) + 1)); };
function boardHead() {
  const n = dayN();
  for (const el of $$('[data-bd="day"]')) el.replaceChildren(h("small", {text: "Day"}), num(n), h("small", {text: "of " + DAYS}));
  for (const el of $$('[data-bd="prog"]')) el.style.transform = `scaleX(${(n / DAYS).toFixed(4)})`;
  const clock = new Intl.DateTimeFormat("en-US", {timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}).format(new Date()) + " ET";
  for (const el of $$('[data-bd="clock"]')) el.textContent = clock;
}
function ownCountdown(iso) {
  const ms = Date.parse(iso) - Date.now(), m = Math.round(ms / 6e4), hr = Math.round(ms / 36e5);
  if (ms < -36e5) return "earlier"; if (ms < 0) return "now"; if (m < 60) return `in ${Math.max(1, m)} min`; if (hr < 24) return `in ${hr} hour${hr === 1 ? "" : "s"}`;
  return hr < 48 ? "tomorrow" : `in ${Math.round(hr / 24)} days`;
}
const several = list => (list.length > 3 ? list.slice(0, 3).join(", ") + ` and ${list.length - 3} more` : list.join(", "));
const billHref = (keys, fallback) => (keys && keys.length === 1 ? "#bill=" + keys[0] : fallback);
/* a posted floor item the record has since acted on: a passage, failure or agreement for one of its measures in that chamber, inside the last 8 days */
function actedOn(keys, ch) {
  if (!keys || !keys.length) return null;
  const a = api(), since = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10), key = x => { try { return (/bill=([a-z]+\d+-\d+)/.exec(a.link(x)) || [])[1]; } catch { return ""; } };
  const all = (a && bpLive.alerts || []).map(x => ({k: x.k, ch: x.ch, when: x.dt || (x.t || "").slice(0, 10), key: key(x)})).concat(DATA.moving.map(m => ({k: m.kind, ch: m.chamber, when: m.when, key: m.bill})));
  return all.find(x => ["pass", "fail", "agree"].includes(x.k) && x.ch === ch && x.when >= since && keys.includes(x.key)) || null;
}
function comingRows() {
  const a = api(), W = {hf: "House floor", sf: "Senate floor", hc: "House committee", sc: "Senate committee"};
  const row = (id, floor, ch, cd, long, title, sub, keys, src, item) => {
    const d = floor && actedOn(keys, ch);
    return {id, floor, cd: d ? () => TAGS[d.k] : cd, kind: d ? day(d.when, false) : CH[ch] || "", long: d ? day(d.when, false) : long || CH[ch] || "", done: !!d, title, sub, keys, href: billHref(keys, ""), src, item};
  };
  if (a && bpLive.items) return bpLive.items.filter(i => { if (i.st === "gone") return false; try { return !a.countdown(i).past; } catch { return true; } }).map(i => {
    const nums = (i.b || []).map((k, j) => (i.d && i.d[j]) || numberOf(k));
    return row(i.id, /^(hf|sf)/.test(i.k || i.id || ""), i.ch, () => a.countdown(i).words, W[i.k], i.cm || i.ti || "Posted", nums.length ? several(nums) : i.cm ? i.ti : "", i.b, i.src, i);
  });
  return DATA.coming.posted.map(p => row(p.id, /floor/i.test(p.kind), p.chamber, () => ownCountdown(p.when), p.kind, p.committee || p.title, p.numbers.length ? several(p.numbers) : p.committee ? p.title : "", p.bills, p.official, null));
}
const frontComing = () => { let rows; try { rows = comingRows(); } catch { bpLive.items = null; rows = comingRows(); } fillBoth("coming", rows.slice(0, 5).map(r => ({...r, kind: r.long, href: r.href || US + "#coming"}))); };
function toHref(r) {
  const m = /bill=([a-z]+\d+-\d+)/.exec(r || "");
  return m ? "#bill=" + m[1] : US + "#moving";
}
const eastDay = t => { try { return new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York"}).format(new Date(t)); } catch { return ""; } };
const movedDay = (k, dt, t) => ((k === "chg" || k === "sched") && t && eastDay(t)) || dt || (t || "").slice(0, 10);
/* a moved row, from the record's own list and from a live alert (each alert has a rising number) */
const mvRec = m => ({id: "a" + m.n, n: m.n, when: movedDay(m.kind, m.when, m.posted), k: m.kind, kind: CH[m.chamber] || "", title: m.title, sub: m.sentence, href: m.bill ? toHref("bill=" + m.bill) : US + "#moving"});
const mvLive = x => { const [title, sub] = BD.texts(x); return {id: "a" + x.n, n: x.n, when: movedDay(x.k, x.dt, x.t), k: x.k, kind: CH[x.ch] || "", title, sub, href: toHref(api().link(x))}; };
function fillRows(ol, rows, coming, wall) {
  const was = ol._sig || {}, sig = {}, first = !ol._sig, cells = ol._cd = [];
  ol.replaceChildren(...rows.map((r, i) => {
    const t = h("span", {class: "bl-flap t"}, coming ? r.cd() : day(r.when, false), r.kind && h("small", {text: r.kind}));
    const li = h("li", {class: r.done ? "done" : null}, h("a", {class: "bl-bd-row", href: r.href, tabindex: wall ? "-1" : null}, t, h("span", {class: "bl-flap"}, h("b", {text: r.title}), r.sub && h("span", {text: r.sub}))));
    sig[r.id] = r.title + "|" + r.sub;
    if (!still() && (first || was[r.id] !== sig[r.id])) for (const f of li.querySelectorAll(".bl-flap")) { f.classList.add("bl-flip"); f.style.setProperty("--i", i); }
    if (coming && !r.done) cells.push({el: t, fn: r.cd});
    return li;
  }));
  if (!rows.length) ol.append(h("li", null, h("span", {class: "bl-flap", text: coming ? "Nothing is posted right now." : "No steps to show yet."})));
  ol._sig = sig;
}
/* the working board and the wall board show the same rows */
function fillBoth(which, rows) {
  const coming = which === "coming";
  fillRows($("#bl-bd-" + which), rows, coming); fillRows($("#bl-wbd-" + which), rows, coming, true);
  if (RM.on) wallRows(...RM.n);
}
function board() {
  boardHead();
  frontComing(); fillBoth("moved", DATA.moving.slice(0, 5).map(mvRec));
  $("#bl-bd-foot").textContent = `Times are Eastern. The board shows what each chamber has posted and what the record shows; nothing is predicted. Record through ${DATA.asof.record_through}.`;
  const live = () => {
    const a = api(); if (!a) return;
    Promise.resolve(a.items()).then(x => { if (Array.isArray(x) && x.length) { bpLive.items = x; bpAgain(); frontComing(); } }).catch(() => {});
    Promise.resolve(a.alerts("new")).then(x => { if (Array.isArray(x) && x.length) { bpLive.alerts = x; bpAgain(); frontComing(); fillBoth("moved", x.slice(0, 5).map(mvLive)); } }).catch(() => {});
  };
  if (api()) live();
  addEventListener("tca:congress-ready", () => { live(); onFollows(); });
  addEventListener("tca:congress", e => { const w = e.detail && e.detail.what; if (w === "alerts" || w === "items") live(); if (w === "follows") onFollows(); });
  setInterval(() => {
    boardHead();
    for (const c of [...$$(".bl-bd-rows").flatMap(o => o._cd || []), ...cdPage]) { let w = ""; try { w = c.fn(); } catch { continue; } if (c.el.firstChild && c.el.firstChild.nodeValue !== w) { c.el.firstChild.nodeValue = w; replay(c.el, "bl-flip"); } }
  }, 30000);
}

/* ---------- the room (the front): the photograph of the clerk's corner, the live board on the photographed one ----------
   media/corners.json gives each picture's board corners, rim and plate area; the rules are DESIGN.md section 6. With the file or
   a picture missing, or no room for the plate, the front is flat: the picture's top as a band, the plate, the working board. */
const RM = {on: false, bad: false, key: "", raf: 0};      /* c: the corners once read (null when there are none) */
const CORNERS = fetch("media/corners.json", {credentials: "same-origin"}).then(r => (r.ok ? r.json() : null)).catch(e => { console.error("The room's corners could not be read:", e); return null; });
const edge = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function quadCSS(w, hh, q) {      /* the w by hh box onto the quad q (TL, TR, BR, BL, px), in two parts, as the home page lays its paper: the board
     carries a plain 2D part (how it lies at its middle, so its type is drawn sharp, with true edges), its wrapper the rest, a perspective that barely stretches */
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3,
    den = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (sx * dy2 - dx2 * sy) / den / w, k = (dx1 * sy - sx * dy1) / den / hh,
    a = (x1 - x0) / w + g * x1, b = (x3 - x0) / hh + k * x3, d = (y1 - y0) / w + g * y1, f = (y3 - y0) / hh + k * y3,
    cx = w / 2, cy = hh / 2, Z = g * cx + k * cy + 1, X = (a * cx + b * cy + x0) / Z, Y = (d * cx + f * cy + y0) / Z,
    j = [(a - X * g) / Z, (b - X * k) / Z, (d - Y * g) / Z, (f - Y * k) / Z], dj = j[0] * j[3] - j[1] * j[2] || 1e-12, i = [j[3] / dj, -j[1] / dj, -j[2] / dj, j[0] / dj], n = v => +v.toFixed(9);
  return [`matrix(${n(j[0])},${n(j[2])},${n(j[1])},${n(j[3])},${n(-j[0] * cx - j[1] * cy)},${n(-j[2] * cx - j[3] * cy)})`,
    `matrix3d(${n((a * i[0] + b * i[2]) / Z)},${n((d * i[0] + f * i[2]) / Z)},0,${n((g * i[0] + k * i[2]) / Z)},${n((a * i[1] + b * i[3]) / Z)},${n((d * i[1] + f * i[3]) / Z)},0,${n((g * i[1] + k * i[3]) / Z)},0,0,1,0,${n(X)},${n(Y)},0,1)`];
}
function roomOff() {
  const hero = $("#bl-hero");
  RM.on = false; RM.key = ""; hero.classList.remove("room", "fit", "tight", "tagged", "two"); $("#bl-wall").hidden = true; $("#bl-room-tag").hidden = true;
  D.documentElement.classList.remove("bl-glass");
}
function wallRows(a, b) {      /* the wall board shows the rows that fit (a coming up, b moved); every row is on the working board below */
  $$("#bl-wbd .bl-bd-rows").forEach((ol, x) => { const n = x ? b : a; ol.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`; [...ol.children].forEach((li, i) => (li.hidden = i >= n)); });
}
function roomFit() {
  const html = D.documentElement;
  if (root.dataset.view !== "front") { html.classList.remove("bl-glass"); RM.key = ""; return; }
  const hero = $("#bl-hero"), wall = $("#bl-wall"), plate = $(".bl-plate", hero), tag = $("#bl-room-tag"), set = (k, v) => hero.style.setProperty(k, v + "px");
  const P = RM.c && RM.c[matchMedia("(orientation:portrait)").matches ? "tall" : "wide"];
  if (RM.c === undefined) return;      /* still being read: the opening keeps the room's shape, so nothing jumps */
  if (!P || RM.bad) return roomOff();
  const top = D.querySelector(".tca-top"), bar = top ? top.offsetHeight : 62, rem = parseFloat(getComputedStyle(html).fontSize) || 16;
  hero.classList.add("room"); hero.classList.remove("tight", "tagged");
  if (scrollY < 4 || !RM.on) set("--room-top", Math.round(hero.getBoundingClientRect().top + scrollY));
  set("--room-h", 9999); tag.hidden = false;
  const W = hero.clientWidth, A = hero.clientHeight, g = W > 700 ? 28 : 14, tw = tag.offsetWidth, th = tag.offsetHeight;
  const xs = P.board.map(p => p[0]), ys = P.board.map(p => p[1]), Z = P.plate || [0, P.h * .55, P.w, P.h], y0 = Math.min(...ys);
  /* the picture at the window's width, anchored to its top under the glass bar. It comes down only as far as the board's frame needs to
     clear the bar (and, on the tall picture, the sign needs to stand over the board); when a zoom of a tenth or less fills the screen, it fills it */
  let s = W / P.w, oy = 0, over = false;
  for (let i = 0; i < 3; i++) {
    const up = bar + s * ((P.rim || 0) - y0), sign = up + 18 + th;
    over = P.h > P.w && tw <= W - 2 * g && sign <= bar;
    oy = Math.max(0, Math.min(bar, Math.ceil(Math.max(up + 8, over ? sign : 0))));
    const z = (A - oy) / P.h / (W / P.w);
    s = W / P.w * (z > 1 && z <= 1.1 ? z : 1);
  }
  const rim = s * (P.rim || 0), ox = (W - s * P.w) / 2;
  set("--oy", oy); set("--ox", ox.toFixed(2)); set("--iw", (s * P.w).toFixed(2)); set("--room-h", Math.floor(oy + s * P.h));
  const H = hero.clientHeight, bx0 = ox + s * Math.min(...xs) - rim, bx1 = ox + s * Math.max(...xs) + rim, by0 = oy + s * y0 - rim, by1 = oy + s * Math.max(...ys) + rim;
  if (by1 + 8 > H) return roomOff();      /* the board would be cut */
  /* the live board on the photographed one, corner for corner, when it is wide enough to read; else the photographed board stays blank */
  const q = P.board.map(([x, y]) => [ox + s * x, oy + s * y]), qw = (edge(q[0], q[1]) + edge(q[3], q[2])) / 2, qh = (edge(q[0], q[3]) + edge(q[1], q[2])) / 2, k = Math.max(1, qw / 760), W0 = qw / k, H0 = qh / k, wbd = $("#bl-wbd");
  let live = qw >= 11.5 * rem, n = 0, n2 = 0;
  wall.hidden = !live;
  if (live) {
    const [tIn, tOut] = quadCSS(W0, H0, q);
    wall.style.transform = tOut; wbd.style.cssText = `width:${W0.toFixed(2)}px;height:${H0.toFixed(2)}px;transform:${tIn}`;
    const cols = W0 >= 27.5 * rem;      /* two lists side by side; under 18.75rem (a phone) only the day and the next thing posted */
    wbd.classList.toggle("mini", W0 < 18.75 * rem); wbd.classList.toggle("cols", cols); $(".bl-bd-cols", wbd).lastElementChild.hidden = !cols;
    const area = $("#bl-wbd-coming").clientHeight;
    n = Math.min(5, Math.floor((area + 3) / (2.3 * rem + 3))); n2 = cols ? n : 0;
    live = n > 0 && area / n * k >= 30;
    if (live) { wallRows(n, n2); wbd.classList.toggle("roomy", area / n >= 3.15 * rem); } else wall.hidden = true;
  }
  RM.n = [n, n2];
  /* the plate in the area kept for it, its foot on that area's foot; if it would touch the board it drops its deck, then the room gives way */
  const zx0 = Math.max(g, ox + s * Z[0]), zx1 = Math.min(W - g, ox + s * Z[2]), zy1 = Math.min(H - (W > 700 ? 22 : 12), oy + s * Z[3]), c = (Z[0] + Z[2]) / 2 / P.w;
  const mid = c > .45 && c < .55, two = mid && W - 2 * g >= 720, pw = Math.min(W - 2 * g, Math.max(300, Math.min(zx1 - zx0, two ? 760 : 520))), px = Math.max(g, Math.min(W - g - pw, mid ? (W - pw) / 2 : c > .5 ? zx1 - pw : zx0));
  hero.classList.toggle("two", two);      /* a wide plate at the foot of the tall picture is low, so the desk shows over it */
  set("--px", px.toFixed(1)); set("--pw", pw.toFixed(1)); set("--pb", (H - zy1).toFixed(1));
  /* the small sign: at the left when the board leaves room beside or above it, else to the right of the board; with no room for it the plate keeps its own kicker */
  const tx = g + tw + 12 < bx0 || over ? g : bx1 + 24, pt = () => zy1 - plate.offsetHeight;
  set("--tx", tx); hero.classList.add("tagged");
  if (!two && pt() < oy + s * Z[1] - 24) hero.classList.add("tight");      /* taller than the area kept for it: the plate drops its deck */
  if (tx + tw > W - g + 2 || (tx + tw > px && pt() < bar + 20 + th)) { tag.hidden = true; hero.classList.remove("tagged"); }
  if ((px < bx1 + 10 && px + pw > bx0 - 10 && pt() < by1 + 10) || pt() < bar + 4) return roomOff();
  hero.classList.add("fit"); RM.on = true; roomScroll();
}
function roomScroll() {
  RM.raf = 0;
  if (!RM.on || root.dataset.view !== "front") return;
  const hero = $("#bl-hero"), y0 = hero.offsetTop, H = hero.offsetHeight, y = scrollY;
  D.documentElement.classList.toggle("bl-glass", y < y0 + H - 90);
  /* the room lingers a little as the working page comes up over it; nothing moves under Motion off, Calm or reduced motion */
  hero.style.setProperty("--par", still() || y <= y0 ? "0px" : (Math.min(H, y - y0) * .22).toFixed(1) + "px");
  /* the hand-over: once a third of the working board is in view, the wall board's flaps turn blank and the working board's turn over */
  const w = $("#bl-wall"), r = $("#bl-board-sec .bl-board").getBoundingClientRect(), on = !still() && y > 8 && r.top < innerHeight - Math.min(r.height * .35, 160);
  if (on !== w.classList.contains("gone")) { w.classList.toggle("gone", on); if (on) for (const f of $$("#bl-bd .bl-flap")) replay(f, "bl-flip"); }
}
function roomWire() {
  const img = $("#bl-hero img"), again = () => { RM.key = ""; roomFit(); };
  img.addEventListener("load", () => { RM.bad = false; again(); }); img.addEventListener("error", () => { RM.bad = true; roomOff(); });
  if (img.complete && !img.naturalWidth) RM.bad = true;      /* it failed before this script ran */
  addEventListener("resize", again);
  addEventListener("scroll", () => { if (!RM.raf) RM.raf = requestAnimationFrame(roomScroll); }, {passive: true});
  /* a banner above the page that opens or closes moves the room: fit again, but only at the top of the page */
  new ResizeObserver(() => { if (root.dataset.view !== "front" || scrollY > 4) return; const k = `${innerWidth}|${innerHeight}|${Math.round($("#bl-hero").getBoundingClientRect().top)}`; if (k !== RM.key) { roomFit(); RM.key = `${innerWidth}|${innerHeight}|${Math.round($("#bl-hero").getBoundingClientRect().top)}`; } }).observe(D.body);
  new MutationObserver(() => { again(); if (root.dataset.view === "catalog") placeFilters(); }).observe(D.documentElement, {attributes: true, attributeFilter: ["data-scale", "data-face", "data-space", "data-motion", "data-calm"]});
  if (D.fonts && D.fonts.ready) D.fonts.ready.then(again);
  CORNERS.then(c => {
    const ok = p => p && p.w > 0 && p.h > 0 && Array.isArray(p.board) && p.board.length === 4 && p.board.every(x => Array.isArray(x) && x.length === 2);
    RM.c = c && (ok(c.wide) || ok(c.tall)) ? {wide: ok(c.wide) ? c.wide : null, tall: ok(c.tall) ? c.tall : null} : null; again();
  });
}

/* ---------- the front: today, drawers, what you follow, the session ---------- */
function daysBox() {
  const st = store.get(), today = ymd(new Date()), d = Array.isArray(st.d) ? st.d.filter(x => /^\d{4}-\d\d-\d\d$/.test(x)) : [];
  const fresh = !d.includes(today);
  if (fresh) { d.push(today); st.d = d.slice(-60); store.set(st); }
  const box = $("#bl-days"), last = d.slice(-7);
  box.replaceChildren(h("p", {class: "bl-k", text: d.length === 1 ? "Your first day here" : `You have come by on ${d.length} days`}),
    h("ol", {"aria-label": "The days you came by"}, last.map((x, i) => h("li", {class: "bl-pm" + (x === today ? " today" + (fresh && !still() ? " bl-land" : "") : ""), style: `--tilt:${[-5, 3, -2, 6, -4, 2, -3][i % 7]}deg`}, h("span", null, MO[+x.slice(5, 7) - 1], h("b", {text: +x.slice(8)}))))),
    h("p", {class: "bl-note"}, "A stamp for each day you came back, kept on this device only. It never leaves it. ",
      h("button", {type: "button", text: "Forget", onclick: () => { store.clear(); box.replaceChildren(h("p", {class: "bl-note", text: "Forgotten. Nothing about your visits is kept on this device now."})); }})));
}
const tc = (x, k = BD.counts().topics) => (k ? k[x.id] || 0 : x.count);
function cabinet(g, inFilter, fold) {
  const drawer = (id, name, count, over, on) => h("li", null, h("a", {class: "bl-drawer", href: catHash({g: "", t: "", ...over}), "aria-current": on ? "true" : null}, h("span", {text: name}), h("small", {text: num(count)})));
  const head = [h("span", {text: g.name}), h("small", {text: num(tc(g))})];
  const list = h("ul", null, inFilter && drawer(g.id, "All of " + g.name, tc(g), {g: g.id}, S.g === g.id), g.topics.map(t => drawer(t.id, t.name, tc(t), {t: t.id}, S.t === t.id)));
  if (!inFilter && !fold) return h("div", {class: "bl-cab"}, h("h3", {class: "bl-cab-h"}, head), list);
  const open = openCabs.has(g.id) || (inFilter && (S.g === g.id || g.topics.some(t => t.id === S.t)));
  return h("details", {class: "bl-cab", open, ontoggle: e => (e.target.open ? openCabs.add(g.id) : openCabs.delete(g.id))}, h("summary", {class: "bl-cab-h"}, head), list);
}
function followBox() {
  const keys = fol.list(), box = $("#bl-follow");
  if (!keys.length) { box.replaceChildren(h("p", {class: "bl-empty", text: "Nothing yet. Tap the star on any card and it is kept here, on this device only."})); return; }
  const have = keys.filter(k => CARDS.has(k)).slice(0, 4), rest = keys.filter(k => !CARDS.has(k));
  put(box, h("ol", {class: "bl-results"}, have.map(k => card(CARDS.get(k)))),
    rest.length ? h("p", {class: "bl-links"}, rest.slice(0, 12).map(k => h("a", {href: "#bill=" + k, text: numberOf(k)}))) : null,
    h("a", {class: "bl-a", href: "#following", text: `All ${keys.length} you follow, and what changed`}));
}
function front() {
  const c = BD.counts(), t = DATA.today;
  $("#bl-deck").replaceChildren(`${num(c.measures)} bills and resolutions of the 119th Congress, ${num(c.laws)} of them law.`, h("span", {class: "bl-x-wide", text: " Where each stands, how it got there, and who voted."}));
  $("#bl-today-d").textContent = day(t.date);
  const b = CARDS.get(t.bill_of_the_day);
  $("#bl-botd").replaceChildren(h("p", {class: "bl-k", style: "margin-bottom:8px", text: "Bill of the day"}), b ? card(b, "div") : "");
  const q = t.question;
  if (q) $("#bl-qc").replaceChildren(h("p", {class: "bl-k", text: "A question from the record"}), h("p", {class: "bl-qq", text: q.q}),
    h("details", {ontoggle: e => { replay($("#bl-qc"), "bl-qflip"); e.target.firstChild.textContent = e.target.open ? "Turn it back" : "Turn the card over"; }}, h("summary", {text: "Turn the card over"}), h("div", {class: "bl-qa"}, h("p", {text: q.a}), q.more && h("p", {text: q.more}),
      q.source && h("a", {class: "bl-a", href: "../../" + q.source.href, text: q.source.t}))));
  daysBox();
  const narrow = matchMedia("(max-width:700px)"), cabs = () => $("#bl-cabs").replaceChildren(...DATA.topics.map(g => cabinet(g, false, narrow.matches)));      /* a phone: a cabinet opens at a tap, the first one open */
  cabs(); narrow.addEventListener("change", cabs);
  const tl = DATA.coming.calendar_tiles, rows = [["days_in_session", "full days in session", x => x.full], ["recorded_votes", "recorded votes", x => x], ["hours_on_the_floor", "hours on the floor", x => Math.round(x)]];
  $("#bl-tiles").replaceChildren(...rows.flatMap(([k, w, f]) => ["House", "Senate"].map(chm => h("li", null, h("em", {text: chm}), h("b", {text: num(f(tl[chm][k]))}), h("span", {text: w})))));
  $("#bl-tiles-n").textContent = `Through ${day(tl.through)}. Hours leave out the recesses each chamber lists.`;
  followBox();
}

/* ---------- THE CATALOG ---------- */
function filters(wide) {
  const K = BD.counts(), by = K.by_status, H = wide ? "h2" : "h3";
  const chip = (text, count, href, on, off) => h("a", {class: "bl-chip", href: off ? null : href, "aria-current": on ? "true" : null, "aria-disabled": off ? "true" : null}, text, count != null && h("small", {text: num(count)}));
  const fl = f => { const s = new Set(S.f); s.has(f) ? s.delete(f) : s.add(f); return [...s]; };
  return h("div", {class: "bl-fl"},
    h("div", null, h(H, {text: "Topic drawers"}), h("div", {class: "bl-fl", style: "gap:8px"}, DATA.topics.map(g => cabinet(g, true)),
      h("div", {class: "bl-fl-chips"}, chip(DATA.topics_extra.none.name, tc({...DATA.topics_extra.none, id: "none"}), catHash({g: "", t: "none"}), S.t === "none")))),
    h("div", null, h(H, {text: "Status"}), h("div", {class: "bl-fl-chips"}, chip("All", K.measures, catHash({s: ""}), !S.s), STATUS.filter(x => by[x[1]]).map(([id, w]) => chip(tw(w), by[w], catHash({s: id}), S.s === id)))),
    h("div", null, h(H, {text: "Final votes"}),
      h("p", {class: "bl-note", style: "margin-bottom:8px", text: "Each chamber’s final vote to pass the measure, with every yes and no counted."}),
      h("div", {class: "bl-fl-chips"}, KINDS.map(([id, w]) => chip(tw(w), null, catHash({vk: S.vk === id ? "" : id}), S.vk === id))),
      h("div", {class: "bl-range"},
        h("label", {for: "bl-sup"}, "Share voting yes", h("output", {id: "bl-sup-o", "aria-hidden": "true", text: supWords(S.sup)})),
        h("input", {type: "range", id: "bl-sup", min: "0", max: "7", step: "1", value: String(S.sup), "aria-label": "Share voting yes", "aria-valuetext": supWords(S.sup),
          oninput: e => { const w = supWords(+e.target.value); $("#bl-sup-o").textContent = w; e.target.setAttribute("aria-valuetext", w); },
          onchange: e => { const i = +e.target.value; location.hash = catHash({sup: i, vk: S.vk === "voice" && i ? "" : S.vk}); }}),
        h("p", {class: "bl-range-k", "aria-hidden": "true"}, ["Any", "50", "60", "70", "80", "90", "95", "All"].map(x => h("span", {text: x})))),
      h("p", {class: "bl-seg", style: "margin-top:12px"}, [["", "Either chamber"], ["H", "House"], ["S", "Senate"]].map(([id, w]) => h("a", {href: catHash({ch: id}), "aria-current": S.ch === id ? "true" : null, text: w})))),
    h("div", null, h(H, {text: "Also"}), h("div", {class: "bl-fl-chips"}, FLAGS.map(([id, w]) => chip(w, null, catHash({f: fl(id)}), S.f.has(id))))),
    h("a", {class: "bl-a", href: "#catalog", text: "Clear all"}));
}
const rail = () => 43.75 * (parseFloat(getComputedStyle(D.documentElement).fontSize) || 16);      /* the catalog's own width from which the drawers stand beside the cards: 43.75rem, as in the stylesheet's container query, so it follows the text size */
function placeFilters() {
  const wide = $("#bl-catalog").clientWidth >= rail() && root.dataset.view === "catalog", sheet = $("#bl-sheet");
  if (wide && sheet.open) sheet.close();
  const onRange = D.activeElement && D.activeElement.id === "bl-sup";
  (wide ? $("#bl-rail") : $("#bl-sheet-b")).replaceChildren(filters(wide));
  if (onRange && $("#bl-sup")) $("#bl-sup").focus({preventScroll: true});
  if (wide) $("#bl-sheet-b").replaceChildren(); else $("#bl-rail").replaceChildren();
}
const matches = () => BD.list(S, S.mine ? new Set(fol.list()) : null);      /* keys, in order: the Congress page's search, filters and sorts */
function results(current) {
  const list = matches(), ol = $("#bl-results");
  BD.more(ol, list, k => { const li = card(CARDS.get(k)); if (k === current) li.setAttribute("aria-current", "true"); return li; });
  if (!list.length) ol.append(h("li", {class: "bl-empty", style: "grid-column:1/-1"}, S.mine && !fol.list().length ? "You follow nothing yet. Tap the star on any card." : "Nothing fits. Try fewer words, or clear a filter."));
  $("#bl-count").replaceChildren(h("b", {text: num(list.length)}), BD.countWords());
  $("#bl-sheet-show").textContent = `Show ${num(list.length)} result${list.length === 1 ? "" : "s"}`;
  const on = [], topic = S.t && (S.t === "none" ? DATA.topics_extra.none : DATA.topics.flatMap(g => g.topics).find(t => t.id === S.t)), group = S.g && DATA.topics.find(g => g.id === S.g);
  if (S.mine) on.push(["Following", catHash({mine: false})]);
  if (group) on.push([group.name, catHash({g: ""})]); if (topic) on.push([topic.name, catHash({t: ""})]);
  if (S.s) on.push([(STATUS.find(x => x[0] === S.s) || [])[1], catHash({s: ""})]);
  for (const f of S.f) on.push([FLAGS.find(x => x[0] === f)[1], catHash({f: [...S.f].filter(x => x !== f)})]);
  if (S.vk) on.push([KINDS.find(x => x[0] === S.vk)[1], catHash({vk: ""})]);
  if (S.sup) on.push([supWords(S.sup), catHash({sup: 0})]);
  if (S.ch) on.push([CH[S.ch] + " votes", catHash({ch: ""})]);
  put($("#bl-open-sheet"), h("span", {class: "bl-df-l", text: "Drawers and filters"}), h("span", {class: "bl-df-s", "aria-hidden": "true", text: "Filters"}), on.length ? " · " + on.length : "");
  $("#bl-on").replaceChildren(...on.map(([w, href]) => h("a", {href, "aria-label": "Remove the filter " + w, text: w})));
  $("#bl-on").hidden = !on.length;
}
function catalog(current) {
  $("#bl-sort").value = S.sort; if ($("#bl-q").value !== S.q) $("#bl-q").value = S.q;
  $("#bl-cat-h").textContent = S.mine ? "What you follow" : "The catalog";
  BD.catNote($("#bl-cat-note"));
  placeFilters(); results(current);
}

/* ---------- THE DESK ---------- */
function split(parties, count) {
  const order = Object.keys(parties || {}).sort((a, b) => "DRI".indexOf(a) - "DRI".indexOf(b)); if (!order.length) return null;
  const total = count ? order.reduce((s, p) => s + parties[p], 0) : 0;
  return h("div", {class: "bl-split"}, order.map(p => {
    const v = parties[p], share = count ? v / (total || 1) : v.yes / ((v.yes + v.no) || 1);
    return h("span", {class: "bl-sp " + (p === "D" ? "d" : p === "R" ? "r" : "o")}, count ? `${p} ${v}` : `${p}  ${v.yes} yes · ${v.no} no`, h("span", {class: "bl-spb"}, h("i", {style: `width:${(share * 100).toFixed(1)}%`})));
  }));
}
function voteBox(v) {
  const tally = v.yeas != null && v.nays != null && (v.roll || v.method === "Recorded vote" || v.number);
  return h("div", {class: "bl-vote"},
    h("p", {class: "bl-vote-h"}, tally && h("b", {text: `${v.yeas}–${v.nays}`}), h("span", {text: [v.question, v.result].filter(Boolean).join(": ") || "Recorded vote"}),
      h("span", {class: "bl-sub", text: [v.chamber, v.method, v.date && day(v.date), v.roll || v.number ? "roll call " + (v.roll || v.number) : ""].filter(Boolean).join(" · ")})),
    split(v.parties),
    h("p", {class: "bl-links"}, voteId(v) && deskKey && h("a", {href: `#bill=${deskKey}&vote=${voteId(v)}`, text: `Vote ${v.yeas}–${v.nays}: open it`}), v.official && h("a", {href: v.official, rel: "noopener", text: "The official roll call"}), v.map_route && h("a", {href: US + v.map_route, text: "State by state, on the vote map"})));
}
function stampClass(p) { return p.ahead ? "ahead" : p.bad ? "bad" : "sul".includes(p.kind) || p.kind === "o" ? "law" : "icre".includes(p.kind) ? "quiet" : ""; }
function voteId(v) { const n = v && (v.roll || v.number); return n && v.yeas != null && v.nays != null ? (v.chamber || "")[0] + n : ""; }
function slip(b, newFrom, land) {
  const rows = {H: 1, S: 2, P: 3, T: 4}, names = {H: "House", S: "Senate", P: "President", T: "The states"}, lanes = ["H", "S", "P"].concat(b.path.some(p => p.lane === "T") ? ["T"] : []);
  let done = -1;
  const steps = b.path.map((p, i) => {
    if (!p.ahead) done++;
    const isNew = newFrom != null && !p.ahead && done >= newFrom, firstNew = isNew && done === newFrom;
    const shaky = p.kind === "o" && !p.bad && b.path.slice(i + 1).some(x => x.kind === "o" && x.lane === p.lane && x.bad);   /* a builder bug upstream: see DESIGN.md */
    const st = h("span", {class: "bl-stamp " + (shaky ? "quiet" : stampClass(p)) + (land && !p.ahead && (newFrom == null || isNew) ? " bl-land" : ""), style: `--tilt:${[-2, 1.5, -1, 2, -1.5][i % 5]}deg;--i:${i}`, text: p.short});
    const v = (p.votes || []).find(x => voteId(x)) || (voteId(p.roll) ? p.roll : null), span = p.date_end && p.date_end !== p.date ? "to " + day(p.date_end) : "";
    const jump = () => { const li = D.getElementById("bl-p-" + i); if (!li) return; li.scrollIntoView({behavior: still() ? "auto" : "smooth", block: "center"}); for (const x of $$(".bl-list .hit")) x.classList.remove("hit"); li.classList.add("hit"); };
    const more = h("div", {class: "bl-step-x", hidden: true}), all = p.votes && p.votes.length ? p.votes : p.roll ? [p.roll] : [];
    const open = () => {      /* the wide slip leads to the list below; the narrow one opens the step where it stands */
      if (getComputedStyle(g).display === "grid") return jump();
      if (!more.firstChild) more.append(h("p", null, p.words, p.how ? ` (${p.how})` : ""), (p.committees && p.committees.length || p.report) ? h("p", {class: "bl-sub", "data-lv": "2", text: [p.committees && p.committees.join("; "), p.report].filter(Boolean).join(" · ")}) : "", ...votesOf(all));
      more.hidden = !more.hidden; btn.setAttribute("aria-expanded", String(!more.hidden));
    };
    const btn = h("button", {class: "bl-step-b", type: "button", onclick: open}, firstNew && h("span", {html: TRACKS}), st,
      h("span", {class: "bl-step-d"}, h("em", {text: p.lane_name + " "}), h("b", {text: p.ahead ? "Still ahead" : day(p.date)}), v ? span : p.how || span),
      isNew && h("span", {class: "bl-new", text: "New since you last looked"}));
    const link = v && h("a", {class: "bl-step-v", href: `#bill=${b.key}&vote=${voteId(v)}`, "aria-label": `Open the vote, ${v.yeas} to ${v.nays}`, text: `Vote ${v.yeas}–${v.nays}`});
    return h("div", {class: "bl-step" + (p.ahead ? " ahead" : "") + (p.bad ? " bad" : "") + (shaky ? " shaky" : ""), role: "listitem", style: `--c:${i + 1};--r:${rows[p.lane] || 1}`},
      h("span", {class: "bl-step-l", "aria-hidden": "true"}, ["H", "S", "P"].map(l => h("i", {class: l === p.lane || (p.lane === "T" && l === "P") ? "on" : ""}))),
      h("div", {class: "bl-step-c"}, btn, link), more);
  });
  const g = h("div", {class: "bl-slip-g", role: "list", style: `--n:${b.path.length}`, tabindex: "0", "aria-label": "The path so far, step by step"},
    lanes.map(l => h("div", {class: "bl-lane", "aria-hidden": "true", style: `grid-row:${rows[l]}`}, h("span", {text: names[l]}))), steps);
  g.insertAdjacentHTML("afterbegin", '<svg class="bl-slip-wire" aria-hidden="true" focusable="false"><path/><path class="ahead"/></svg>');
  const slide = dir => g.scrollBy({left: dir * g.clientWidth * 0.7, behavior: still() ? "auto" : "smooth"});
  return h("section", {class: "bl-slip", "aria-labelledby": "bl-slip-t"},
    h("div", {class: "bl-slip-h"}, h("b", {id: "bl-slip-t"}, say("Routing slip", "The path so far")), h("span", {text: b.journey_note || b.status})), g,
    h("p", {class: "bl-slip-key", "aria-hidden": "true"}, h("span", {text: "H"}), h("span", {text: "S"}), h("span", {text: "P"})),
    h("p", {class: "bl-slip-more"}, h("button", {class: "bl-btn", type: "button", text: "‹ Earlier", onclick: () => slide(-1)}), h("button", {class: "bl-btn", type: "button", text: "Later ›", onclick: () => slide(1)}),
      "The slip is longer than the desk. Slide it sideways."));
}
/* the line through every stamp on the wide slip (straight within a lane, an elbow where the measure changes hands) */
function drawWire(sl) {
  const g = sl.querySelector(".bl-slip-g"), svg = g.querySelector("svg"); if (!svg || !sl.isConnected) return;
  const wide = getComputedStyle(svg).display !== "none", end = () => sl.classList.toggle("at-end", g.scrollLeft + g.clientWidth >= g.scrollWidth - 6);
  sl.classList.toggle("scrolls", wide && g.scrollWidth > g.clientWidth + 6); end();
  if (!g._end) { g._end = true; g.addEventListener("scroll", end, {passive: true}); }
  if (!wide) return;
  const box = g.getBoundingClientRect(), pts = [...g.querySelectorAll(".bl-step")].map(x => {
    const r = x.querySelector(".bl-stamp").getBoundingClientRect();
    return [Math.round(r.left + r.width / 2 - box.left + g.scrollLeft), Math.round(r.top + r.height / 2 - box.top + g.scrollTop), x.classList.contains("ahead")];
  });
  svg.setAttribute("width", g.scrollWidth); svg.setAttribute("height", g.scrollHeight);
  let solid = "", dashed = "";
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1, ahead] = pts[i], mx = Math.round((x0 + x1) / 2);
    const seg = Math.abs(y0 - y1) < 3 ? `M${x0} ${y0}H${x1}` : `M${x0} ${y0}H${mx}V${y1}H${x1}`;
    if (ahead) dashed += seg; else solid += seg;
  }
  const paths = svg.querySelectorAll("path"); paths[0].setAttribute("d", solid); paths[1].setAttribute("d", dashed);
}
function pathList(b) {
  return h("ol", {class: "bl-list"}, b.path.map((p, i) => {
    const votes = p.votes && p.votes.length ? p.votes : p.roll ? [p.roll] : [];
    return h("li", {id: "bl-p-" + i},
      h("p", {class: "bl-k" + (p.ahead ? "" : " v")}, h("span", {text: p.lane_name}), h("span", {text: p.ahead ? "Still ahead" : day(p.date) + (p.date_end && p.date_end !== p.date ? " to " + day(p.date_end) : "")})),
      h("p", null, h("b", {text: p.short + ". "}), p.words, p.how ? ` (${p.how})` : ""),
      (p.committees && p.committees.length || p.report) && h("p", {class: "bl-sub", "data-lv": "2", text: [p.committees && p.committees.join("; "), p.report].filter(Boolean).join(" · ")}),
      votesOf(votes));
  }));
}
function committees(line) {
  return (line || "").split(" || ").map(part => {
    const m = /^([HS])-([^:]+):\s*(.*)$/.exec(part.replace(/\[[^\]]*\]/g, "").trim()); if (!m) return null;
    const acts = m[3].split(" -> ").map(a => /^(.*?)\s+(\d{4}-\d\d-\d\d)$/.exec(a.trim())).filter(a => a && !/^unknown$/i.test(a[1])).map(a => `${a[1]}, ${day(a[2])}`);
    return h("li", null, h("p", null, h("b", {text: `${CH[m[1]]}: ${m[2].trim()}`})), acts.length ? h("p", {class: "bl-sub", text: acts.join(" · ")}) : null);
  }).filter(Boolean);
}
function ratings(b) {
  const out = [h("p", {class: "bl-rlabel", text: b.rating_label || "A rating is a judgment that shows its evidence."})];
  const pct = v => ((Math.max(-100, Math.min(100, v)) + 100) / 2).toFixed(1), sg = v => (v > 0 ? "+" : "") + (Math.round(v * 10) / 10);
  for (const r of Object.values(b.ratings || {})) {
    const hasRange = typeof r.low === "number" && typeof r.high === "number", txt = v => typeof v === "string" && v;
    out.push(h("div", {class: "bl-rate", "data-lv": txt(r.label) || txt(r.plain) ? null : "2"},
      h("div", {class: "bl-rate-h"}, h("h3", {text: r.axis_name}), typeof r.position === "number" && h("span", {"data-lv": "2", text: "Position " + sg(r.position) + (hasRange ? ` (range ${sg(r.low)} to ${sg(r.high)})` : "")}),
        txt(r.label) && h("span", {text: r.label}), txt(r.grade) && h("span", {"data-lv": "2", text: "Evidence grade " + r.grade}), typeof r.confidence === "number" && h("span", {"data-lv": "2", text: `Confidence ${Math.round(r.confidence * 100)}%`})),
      typeof r.position === "number" && h("div", {class: "bl-scale", "aria-hidden": "true"}, hasRange && h("i", {style: `left:${pct(r.low)}%;width:${(pct(r.high) - pct(r.low)).toFixed(1)}%`}), h("b", {style: `left:${pct(r.position)}%`})),
      typeof r.position === "number" && h("p", {class: "bl-scale-k", "aria-hidden": "true"}, h("span", {text: "−100"}), h("span", {text: "0"}), h("span", {text: "+100"})),
      txt(r.plain) && h("p", {text: r.plain}),
      h("details", {class: "bl-fold lvl-detail", "data-lv": "2", "data-open-lv": "4"}, h("summary", {text: "The reasoning and the evidence"}), txt(r.justification) && h("p", {text: r.justification}), txt(r.magnitude) && h("p", {text: r.magnitude}),
        Array.isArray(r.sources) && r.sources.length ? h("ul", null, r.sources.map(s => h("li", {text: typeof s === "string" ? s : [s.type, s.ref || s.title || s.url].filter(Boolean).join(": ")}))) : null,
        h("p", {class: "bl-sub", text: [txt(r.rater_words) || txt(r.rater), txt(r.rated_at) && "rated " + day(r.rated_at), txt(r.rubric) && "rubric " + r.rubric].filter(Boolean).join(" · ")}))));
  }
  return out;
}
function liveItemFor(key) { const a = api(); if (!a) return Promise.resolve(null); return Promise.resolve(a.items()).then(x => (x || []).find(i => i.st !== "gone" && Array.isArray(i.b) && i.b.includes(key)) || null).catch(() => null); }
function asideBox(b, key, newCount) {
  const from = new Date(Date.parse(DATA.asof.newest_action + "T12:00:00Z") - 30 * 864e5).toISOString().slice(0, 10), list = h("ul", {class: "bl-list", style: "margin-top:10px"}), old = h("ul", {class: "bl-list lvl-extra", "data-lv": "2", style: "margin-top:10px"});
  if (newCount) list.append(h("li", null, h("p", null, h("span", {html: TRACKS}), ` ${newCount} new step${newCount === 1 ? "" : "s"} since you last looked. The tracks on the slip lead to the first.`)));
  for (const c of b.coming_up || []) {
    const li = h("li", null, h("p", {class: "bl-k"}, h("span", {text: "Coming up"}), h("span", {class: "bl-cd", text: ownCountdown(c.when)})),
      h("p", null, h("b", {text: c.what}), `, ${CH[c.chamber] || ""}${c.room ? ", " + c.room : ""}`), h("p", {class: "bl-links"}, c.official && h("a", {href: c.official, rel: "noopener", text: "As posted"})));
    list.append(li);
    liveItemFor(key).then(item => {
      const a = api(); if (!item || !a) return;
      try { li.querySelector(".bl-cd").textContent = a.countdown(item).words; } catch { /* keep ours */ }
      const rem = h("button", {class: "bl-btn", type: "button", "aria-pressed": String(!!a.reminders.get(item.id)), text: "Remind me an hour before", onclick: () => { a.reminders.get(item.id) ? a.reminders.clear(item.id) : a.reminders.set(item, 60); rem.setAttribute("aria-pressed", String(!!a.reminders.get(item.id))); }});
      li.append(h("p", {class: "bl-plate-btns", style: "margin-top:6px"}, rem, h("button", {class: "bl-btn", type: "button", text: "Add to my calendar", onclick: () => a.addToCalendar(item)})));
    });
  }
  for (const a of b.alerts || []) if (a.when >= from) list.append(h("li", null, h("p", {class: "bl-k v"}, h("span", {text: day(a.when)})), h("p", null, h("b", {text: a.title})), h("p", {class: "bl-sub", text: a.sentence})));
  for (const w of b.whats_new || []) {      /* a placement comes as its date with a calendar's letter, or a chamber's letter with its date */
    const parts = [w.date].concat(w.detail || []).filter(x => typeof x === "string" && x), when = parts.find(x => /^\d{4}-\d\d-\d\d$/.test(x)), c = parts.find(x => /^[UHS]$/.test(x)); if (!when) continue;
    const more = !c ? "" : /^Latest calendar/.test(w.what) ? {U: " The Union Calendar, in the House.", H: " The House Calendar.", S: " The Senate’s calendar."}[c] : ` In the ${CH[c] || "House"}.`;
    (when >= from ? list : old).append(h("li", null, h("p", {class: "bl-k v"}, h("span", {text: day(when)})), h("p", {text: dot(w.what) + more})));
  }
  const fresh = list.children.length, firsts = old.children.length;
  return h("div", {class: "bl-box", "data-lv": !fresh && firsts ? "2" : null}, h("h2", {class: "bl-k", text: fresh || !firsts ? "What is new" : "Firsts on record"}),
    fresh ? list : firsts ? old : h("p", {class: "bl-note", style: "margin-top:8px", text: "Nothing new is posted for this measure."}),
    fresh && firsts ? [h("h3", {class: "bl-k lvl-extra", "data-lv": "2", style: "margin-top:14px", text: "Firsts on record"}), old] : null);
}
const behind = (sp, co) => [sp && h("li", null, h("p", {class: "bl-k"}, h("span", {text: "Sponsor"})), h("p", null, h("a", {class: "bl-a", href: memHref(sp.id), text: sp.name}), ` (${sp.seat})`)),
  h("li", null, h("p", {class: "bl-k"}, h("span", {text: "Cosponsors"})), h("p", {text: co.total ? `${num(co.total)} member${co.total === 1 ? "" : "s"} signed on${co.both_parties ? ", from both parties" : ""}.` : "No cosponsors on record."}), co.total ? split(co.by_party, true) : null)];
const factsDl = list => h("dl", null, list.filter(x => x && x[1] != null && x[1] !== "" && x[1] !== false).map(([a, b]) => h("div", null, h("dt", {text: a}), h("dd", null, b))));
const seenOf = (st, key) => { const v = st.s && st.s[key]; return Array.isArray(v) ? v : typeof v === "number" ? [v, "", ""] : null; };
let deskKey = "";
function desk(key, p) {
  deskKey = key;
  const b = FULL.get(key), c = CARDS.get(key), m = b || c, host = $("#bl-desk");
  const back = [h("a", {class: "bl-back", href: lastCat, text: "‹ The catalog"}), h("a", {class: "bl-btn bl-close", href: lastCat, text: "Close"})];
  if (!m) { host.replaceChildren(...back, h("h1", {class: "bl-dk-t", id: "bl-dk-t", tabindex: "-1", text: BD.why(key)}), h("p", {class: "bl-note", style: "margin-top:10px"}, h("a", {class: "bl-a", href: US + "#bill=" + key, text: "Open it on today’s page"}))); return; }
  /* what changed since the reader last looked (kept on the device) */
  const st = store.get(), seen = st.s && typeof st.s === "object" ? st.s : {}, done = b ? b.path.filter(x => !x.ahead).length : 0;
  const demo = p && /^\d+$/.test(p.seen || "") ? +p.seen : null, rec = seenOf(st, key), was = demo != null ? demo : rec ? rec[0] : null;
  const newFrom = b && was != null && was < done ? was : null, land = b && (was == null || newFrom != null);
  if (demo == null) { seen[key] = [done, (m.latest && m.latest.date) || "", ymd(new Date())]; const ks = Object.keys(seen); if (ks.length > 200) delete seen[ks[0]]; st.s = seen; store.set(st); }
  const cutShort = b && /(…|\.\.\.)\s*$/.test(b.name || "") && b.official_title, title = b ? (cutShort ? b.official_title : b.name) : c.title, sp = m.sponsor, co = m.cosponsors || {};
  const shareBtn = h("button", {class: "bl-btn", type: "button", text: "Share", onclick: async () => {
    try { if (navigator.share) await navigator.share({title: `${m.number}: ${title}`, url: location.href}); else { await navigator.clipboard.writeText(location.href); shareBtn.textContent = "Link copied"; setTimeout(() => (shareBtn.textContent = "Share"), 2000); } } catch { /* the reader closed it */ } }});
  const head = h("header", {class: "bl-dk-head"},
    h("div", null, h("p", {class: "bl-k", text: [m.number, b && b.kind, m.topic_name].filter(Boolean).join(" · ")}), h("h1", {class: "bl-dk-t" + (title.length > 90 ? " long" : ""), id: "bl-dk-t", tabindex: "-1", text: title}),
      m.nickname && h("p", {class: "bl-dk-aka", text: "Also known as " + m.nickname}), b && b.official_title && b.official_title !== title && h("p", {class: "bl-dk-off lvl-detail", "data-lv": "2", text: b.official_title}),
      !b && c.vote_line && h("p", {class: "bl-dk-off", text: dot(c.vote_line)})),
    h("div", {class: "bl-dk-facts"}, h("span", {class: "bl-stamp big " + ({law: "law", failed: "bad", intro: "quiet"}[m.status_class] || "") + (land ? " bl-land" : ""), text: m.status}),
      factsDl([sp && ["Sponsor", [h("a", {href: memHref(sp.id), text: sp.name}), ` (${sp.seat})`]], ["Law", m.law && (/^\d+-\d+$/.test(m.law) ? "Public Law " + m.law : m.law)],
        ["Introduced", day(m.introduced)], m.latest && ["Latest action", `${day(m.latest.date)}: ${m.latest.words}`]]),
      h("div", {class: "bl-acts"}, star(key, m.number, true), shareBtn, h("button", {class: "bl-btn", type: "button", "data-tca-notify": "congress", text: "Notify me"}))));
  if (!b) {
    host.replaceChildren(...back, head, h("div", {class: "bl-short"},
      h("div", {class: "bl-box"}, h("h2", {class: "bl-k"}, say("The routing slip", "The path so far")), h("p", {style: "margin-top:8px", text: BD.shortWords(key)}),
        h("p", {class: "bl-links"}, c.official && h("a", {href: c.official, rel: "noopener", text: "Its page on Congress.gov"}), h("a", {href: US + "#bill=" + key, text: "This measure on today’s page"}))),
      h("div", {class: "bl-box"}, h("h2", {class: "bl-k", text: "Who is behind it"}), h("ul", {class: "bl-list", style: "margin-top:10px"}, behind(sp, co)))));
    return;
  }
  const secs = [], nav = [], add = (id, name, kids) => { nav.push([id, name]); secs.push(h("section", {class: "bl-sec" + (id === "bl-s-path" ? " bl-x-path" : ""), id, "aria-labelledby": id + "-h"}, h("h2", {class: "bl-slug", id: id + "-h", text: name}), kids)); };
  const su = b.summary;
  if (su && su.text) {
    const cut = su.text.length > 760 ? su.text.lastIndexOf(". ", 700) + 1 : su.text.length, para = t => t.split(/\n+/).filter(x => x.trim()).map(x => h("p", {text: x.trim()}));
    add("bl-s-sum", "Summary", [h("div", {class: "bl-prose"}, para(su.text.slice(0, cut)), cut < su.text.length && h("details", null, h("summary", {text: "Read more of the summary"}), para(su.text.slice(cut)))),
      h("p", {class: "bl-note", style: "margin-top:10px"}, "Summary of the ", su.version && verPlain(su.version) !== su.version ? say(su.version, verPlain(su.version)) : su.version || "latest", ` version${su.date ? ", " + day(su.date) : ""}, by the ${su.by}. `, su.full_length > su.text.length && b.links && h("a", {class: "bl-a", href: b.links.congress_gov, rel: "noopener", text: "The whole summary is on Congress.gov"}))]);
  }
  add("bl-s-path", "The path, step by step", pathList(b));
  if (b.other_votes && b.other_votes.length) add("bl-s-votes", "Other recorded votes", b.other_votes.map(voteBox));
  add("bl-s-people", "Who is behind it", h("ul", {class: "bl-list"}, behind(sp, co),
    b.committees && h("li", {class: "lvl-detail", "data-lv": "2"}, h("p", {class: "bl-k"}, h("span", {text: "Committees"})), h("ul", null, committees(b.committees)))));
  if (b.ratings && Object.keys(b.ratings).length) add("bl-s-rate", "Ratings", ratings(b));
  const L = b.links || {};
  add("bl-s-src", "Sources", [h("p", {class: "bl-links"}, [["congress_gov", "Its page on Congress.gov"], ["text", "The text"], ["all_actions", "Every action"], ["cosponsors", "Cosponsors"], ["committees", "Committees"], ["latest_text_pdf", "The latest text (PDF)"]]
    .filter(([k]) => L[k]).map(([k, w], i) => h("a", {href: L[k], rel: "noopener", "data-lv": i ? "2" : null, text: w})), h("a", {href: US + "#bill=" + key, text: "This measure on today’s page"})),
    h("p", {class: "bl-note", text: "Every date, count and vote here is from the official record: Congress.gov, the Clerk of the House and the Senate."})]);
  const go = (id, e) => { e.preventDefault(); const t = D.getElementById(id); if (t) { t.scrollIntoView({behavior: still() ? "auto" : "smooth"}); t.querySelector("h2").setAttribute("tabindex", "-1"); t.querySelector("h2").focus({preventScroll: true}); } };
  host.replaceChildren(...back, head, slip(b, newFrom, land && !still()),
    h("div", {class: "bl-dk-body"},
      h("nav", {class: "bl-secnav", "aria-label": "On this desk"}, h("ul", null, nav.map(([id, name]) => h("li", {class: id === "bl-s-path" ? "bl-x-path" : null}, h("a", {href: location.hash, text: name.replace("The path, step by step", "Path").replace("Who is behind it", "People").replace("Other recorded votes", "Votes"), onclick: e => go(id, e)}))))),
      h("aside", {class: "bl-dk-aside", "aria-label": "What is new, and firsts on record"}, asideBox(b, key, newFrom != null ? done - newFrom : 0)),
      h("div", {class: "bl-secs"}, secs)));
  const at = p && /^\d+$/.test(p.step || "") && $$(".bl-step-b", host)[+p.step]; if (at) at.click();      /* &step=<n>: arrive with that step open */
  const sl = $(".bl-slip", host); drawWire(sl); new ResizeObserver(() => drawWire(sl)).observe(sl);
  setTimeout(() => drawWire(sl), 700); if (D.fonts && D.fonts.ready) D.fonts.ready.then(() => drawWire(sl));      /* measured again once the stamps have landed and the type has arrived */
}

/* ---------- a recorded vote, as a sheet ---------- */
const PARTY = {D: "Democrats", R: "Republicans", I: "Independents"};
/* a result with the record's own note in brackets ("Passed (50-50, Vice President ... voted Yea)"): the stamp keeps the short word, the whole of it follows as a sentence */
const resShort = r => (r || "").replace(/\s*\(.*$/, "") || r;
const resSays = r => (resShort(r) !== r ? h("p", {class: "bl-says"}, "The record’s words: ", h("b", {text: dot(r)})) : null);
function findVote(b, id) {
  if (!b || !id) return null;
  const all = b.path.flatMap(p => [...(p.votes || []), p.roll]).concat(b.other_votes || []).filter(Boolean);
  return all.find(v => voteId(v) === id && v.question) || all.find(v => voteId(v) === id) || null;
}
function voteSheet(key, id) {
  const dlg = $("#bl-vote"), b = FULL.get(key), v = findVote(b, id);
  if (!v) {   /* no such vote on this measure: close the sheet, and take the stray vote out of the address */
    if (dlg.open) dlg.close(); else if (id && /&vote=/.test(location.hash)) history.replaceState(history.state, "", location.hash.replace(/&vote=[^&]*/, ""));
    return;
  }
  const all = v.yeas + v.nays, order = Object.keys(v.parties || {}).sort((a, c) => "DRI".indexOf(a) - "DRI".indexOf(c)), page = v.map_route || (v.id ? "#vote=" + v.id.replace(/\|/g, "_") : "");
  const W = whole(v);
  const bar = (yes, total) => h("i", {style: `width:${(total ? yes / total * 100 : 0).toFixed(1)}%`});
  $("#bl-vote-k").textContent = [v.chamber, "roll call " + (v.roll || v.number), v.date && day(v.date)].filter(Boolean).join(" · ");
  put($("#bl-vote-b"),
    h("p", {class: "bl-k v", text: `${b.number} · ${v.method || "Recorded vote"}`}),
    h("h2", {class: "bl-vt", id: "bl-vote-t", tabindex: "-1", text: v.question || "Recorded vote"}),
    h("p", {class: "bl-tally"}, h("b", {text: `${v.yeas}–${v.nays}`}), h("span", {text: `${v.yeas} yes, ${v.nays} no` + (W ? `, ${W.totals.present} present, ${W.totals.not_voting} not voting` : "")}), v.result && h("span", {class: "bl-stamp" + (/^(Failed|Rejected|Not )/.test(v.result) ? " bad" : ""), text: resShort(v.result)})),
    resSays(v.result),
    h("span", {class: "bl-allbar", "aria-hidden": "true"}, bar(v.yeas, all)),
    W && finder(W, "h3"),
    partyRows(W ? W.parties : v.parties),
    h("p", {class: "bl-note", text: "Each bar is the share of the yes and no votes that were yes." + (W ? "" : " Members who did not vote are not in these figures.")}),
    W && h("ul", {class: "bl-tiles bl-x-pane"}, POSN.map((w, i) => h("li", null, h("b", {text: num(W.totals[["yes", "no", "present", "not_voting"][i]])}), h("span", {text: w})))),
    h("p", {class: "bl-links"}, v.official && h("a", {href: v.official, rel: "noopener", text: "The official roll call"}), W ? h("a", {href: "#vote=" + wid(W), text: "Every member’s vote"}) : page && h("a", {href: US + page, text: "Every member’s vote, on today’s page"})));
  if (!dlg.open) { homeFocus($$(`#bl a[href*="vote=${id}"]`).find(a => a.getClientRects().length) || $("#bl h1:not([hidden])")); dlg.showModal(); }
}
/* a sheet opened by its address has no opener; give it one, so that closing it puts focus somewhere on the page, not on nothing */
function homeFocus(el) {
  const a = D.activeElement;
  if (el && (!a || a === D.body || !a.closest("#bl"))) { if (!el.matches("a[href],button,input,select,[tabindex]")) el.setAttribute("tabindex", "-1"); el.focus({preventScroll: true}); }
}

/* ---------- the board's own page ---------- */
const MOVE_KINDS = [["", "All"], ["laws", "Laws", ["pres", "law", "veto", "over"]], ["floor", "Floor", ["pass", "fail", "agree", "amend", "conf", "disagree", "tabled", "vote", "clo", "cal"]],
  ["cmte", "Committees", ["cmte", "rept", "sched", "chg"]], ["new", "New", ["new", "cos"]]];
const TAGS = {law: "Law", pres: "To the President", veto: "Veto", over: "Override", pass: "Passed", fail: "Failed", agree: "Agreed", amend: "Changed", conf: "Conference", disagree: "Disagreed", tabled: "Tabled", vote: "Vote",
  clo: "Cloture", cal: "Calendar", cmte: "Committee", rept: "Report", sched: "Posted", chg: "Moved", new: "New", cos: "Cosponsors"};
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const bpLive = {items: null, alerts: null};
let cdPage = [];
const bellOpen = new Set();      /* the rows whose bell is open: kept across a redraw, so a refresh of the live files closes nothing */
const bpAgain = () => { if (DATA && root.dataset.view === "board") boardPage(parse().p, true); };
function bpMoved() {
  /* the record's recent steps, with anything newer the page API has heard of laid on top */
  const base = DATA.moving.map(mvRec);
  if (!(api() && bpLive.alerts)) return base;
  const live = bpLive.alerts.map(mvLive), have = new Set(live.map(r => r.n));
  return [...live, ...base.filter(r => !have.has(r.n))].sort((x, y) => (y.when || "").localeCompare(x.when || "") || (y.n || 0) - (x.n || 0));
}
function bpActs(r) {
  const a = api(), kids = [];
  if (a && r.item && a.reminders) {
    const can = m => { try { return typeof a.reminders.can !== "function" || a.reminders.can(r.item, m); } catch { return false; } }, m = [60, 15, 1440].find(can);
    const on = () => { try { return !!a.reminders.get(r.item.id); } catch { return false; } };
    if (m) {
      const w = {60: "an hour before", 15: "15 minutes before", 1440: "a day before"}[m], b = h("button", {class: "bl-btn", type: "button", "aria-pressed": String(on()), "aria-label": "Remind me " + w, text: on() ? "Reminder set" : "Remind me"});
      b.addEventListener("click", () => { try { on() ? a.reminders.clear(r.item.id) : a.reminders.set(r.item, m); } catch { /* no reminder could be set */ } b.setAttribute("aria-pressed", String(on())); b.textContent = on() ? "Reminder set" : "Remind me"; });
      kids.push(b);
    }
    if (typeof a.addToCalendar === "function") kids.push(h("button", {class: "bl-btn", type: "button", text: "Add to my calendar", onclick: () => { try { a.addToCalendar(r.item); } catch { /* no file */ } }}));
  }
  if (r.src) kids.push(h("a", {class: "bl-btn", href: r.src, rel: "noopener", text: "As posted"}));
  return kids.length ? h("p", {class: "bl-bd-acts"}, kids) : null;
}
function bpRow(r, i, coming, quiet) {
  const t = h("span", {class: "bl-flap t"}, coming ? r.cd() : tw(TAGS[r.k] || "Step"), r.kind && h("small", {text: r.kind})), text = h("span", {class: "bl-flap"}, h("b", {text: r.title}), r.sub && h("span", {text: r.sub}));
  if (!quiet && !still()) for (const f of [t, text]) { f.classList.add("bl-flip"); f.style.setProperty("--i", Math.min(i, 6)); }
  const li = h("li", {class: r.done ? "done" : null}, r.href ? h("a", {class: "bl-bd-row", href: r.href}, t, text) : h("div", {class: "bl-bd-row"}, t, text));
  if (!coming) return li;
  if (!r.done) cdPage.push({el: t, fn: r.cd});
  const acts = bpActs(r);
  if (acts) {      /* one small bell: Remind me, Add to my calendar, As posted */
    const open = bellOpen.has(r.id), bell = h("button", {class: "bl-bell", type: "button", "aria-expanded": String(open), "aria-label": "Reminder, calendar and the posting: " + r.title, html: BELL,
      onclick: () => { acts.hidden = !acts.hidden; bell.setAttribute("aria-expanded", String(!acts.hidden)); acts.hidden ? bellOpen.delete(r.id) : bellOpen.add(r.id); }});
    acts.hidden = !open; li.classList.add("belled"); li.dataset.row = r.id; li.append(bell, acts);
  }
  return li;
}
function boardPage(p, quiet) {
  const show = p.v === "moved" ? "moved" : "coming", k = MOVE_KINDS.some(x => x[0] === p.k) ? p.k : "";
  const hash = o => { const x = {v: show, k, ...o}; return "#board" + (x.v === "moved" ? "&v=moved" : "") + (x.k ? "&k=" + x.k : ""); };
  const n = dayN(), left = DAYS - n;
  $("#bl-bp-day").replaceChildren(`Day ${num(n)} of ${DAYS}`, h("small", {text: `of the 119th Congress · ${left} day${left === 1 ? "" : "s"} to go`}));
  $("#bl-bp").dataset.show = show;
  const fli = D.activeElement && D.activeElement.closest && D.activeElement.closest("#bl-bp li[data-row]"), fat = fli && [fli.dataset.row, [...fli.querySelectorAll("button,a")].indexOf(D.activeElement)];
  $("#bl-bp-switch").replaceChildren(...[["coming", "Coming up"], ["moved", "What moved"]].map(([id, w]) => h("a", {href: hash({v: id}), "aria-current": show === id ? "true" : null, text: w})));
  let coming, moved;
  try { coming = comingRows(); } catch { bpLive.items = null; coming = comingRows(); }
  try { moved = bpMoved(); } catch { bpLive.alerts = null; moved = bpMoved(); }
  cdPage = [];
  const part = (title, rows) => [h("h3", {class: "bl-bd-sub", text: title}), rows.length ? h("ol", {class: "bl-bd-rows"}, rows.map((r, i) => bpRow(r, i, true, quiet))) : h("p", {class: "bl-bd-foot", style: "margin-top:0", text: "Nothing is posted right now."})];
  const hw = DATA.coming.house_week, sn = DATA.coming.senate_next;
  $("#bl-bp-coming").replaceChildren(...part("On the floor", coming.filter(r => r.floor)), ...part("In committee", coming.filter(r => !r.floor)),
    h("p", {class: "bl-bd-foot"}, sn && `The Senate’s next meeting, as posted: ${sn.day}. ${dot(sn.line)} `, hw && !hw.current && `The newest week the House has posted began ${day(hw.week_of)}; nothing later is posted.`));
  $("#bl-bp-kinds").replaceChildren(...MOVE_KINDS.map(([id, w, kinds]) => h("a", {href: hash({v: "moved", k: id}), "aria-current": k === id ? "true" : null}, w, h("small", {text: kinds ? moved.filter(r => kinds.includes(r.k)).length : moved.length}))));
  const kinds = MOVE_KINDS.find(x => x[0] === k)[2], list = kinds ? moved.filter(r => kinds.includes(r.k)) : moved, out = [];
  let last = null, ol = null, i = 0;
  for (const r of list) {
    if (r.when !== last) { last = r.when; ol = h("ol", {class: "bl-bd-rows"}); const [y, mo, d] = (r.when || "").split("-").map(Number); out.push(h("h3", {class: "bl-bd-sub", text: (y ? WD[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()] + ", " : "") + day(r.when)}), ol); }
    ol.append(bpRow(r, i++, false, quiet));
  }
  if (!list.length) out.push(h("p", {class: "bl-bd-foot", style: "margin-top:0", text: "Nothing of this kind in the days shown."}));
  $("#bl-bp-moved").replaceChildren(...out, h("p", {class: "bl-bd-acts"}, h("a", {class: "bl-btn", href: US + "#moving", text: "Every step, on today’s page"})));
  if (fat) { const li = $$("#bl-bp li[data-row]").find(x => x.dataset.row === fat[0]), el = li && li.querySelectorAll("button,a")[fat[1]]; if (el) el.focus({preventScroll: true}); }
  $("#bl-bp-foot").textContent = `Reminders arrive an hour before a posted time (15 minutes before when less is left), while a page of this site or the app is open. Times are Eastern. The board shows what each chamber has posted and what the record shows; nothing is predicted. Record through ${DATA.asof.record_through}.`;
}

/* ---------- what the reader follows, and what changed since they last looked ---------- */
function following(p) {
  const tryKeys = (p.try || "").split(",").filter(k => /^[a-z]+\d+-\d+$/.test(k)), keys = tryKeys.length ? tryKeys : fol.list(), st = store.get(), box = $("#bl-fw");
  if (!keys.length) {
    const three = DATA.cards.filter(c => c.latest_floor_vote).sort((a, b) => b.latest_floor_vote.localeCompare(a.latest_floor_vote) || b.latest.date.localeCompare(a.latest.date)).slice(0, 3);
    box.replaceChildren(
      h("p", {class: "bl-fw-empty", text: "Tap the star on any bill and it is kept here, with what has changed since you last looked. The list stays on this device and is sent nowhere."}),
      h("h2", {class: "bl-slug", text: "Three to start with"}), h("ol", {class: "bl-results"}, three.map(c => card(c))),
      h("p", {class: "bl-note", style: "margin-top:12px", text: "These are the three measures with the newest floor votes on record. That is the whole rule; it says nothing about their merit."}),
      h("p", {class: "bl-links", style: "margin-top:6px"}, h("a", {href: "#catalog", text: "Find more in the catalog"})));
    return;
  }
  const demo = /^\d+$/.test(p.seen || "") ? +p.seen : null;
  const item = k => {
    const c = CARDS.get(k), b = FULL.get(k);
    if (!c) return h("li", {class: "bl-fw-item"}, h("div", {class: "bl-ic"}, h("div", {class: "bl-ic-top"}, h("span", {class: "bl-ic-n", text: numberOf(k)})), h("a", {class: "bl-ic-t", href: "#bill=" + k, text: "Open it"}), star(k, numberOf(k))),
      h("p", {class: "bl-chg", text: BD.why(k) + "."}));
    const rec = demo != null ? [demo, "", ""] : seenOf(st, k), done = b ? b.path.filter(x => !x.ahead) : [];
    let chg;
    if (!rec) chg = h("p", {class: "bl-chg", text: "You have not opened this one here yet."});
    else if (b && rec[0] < done.length) {
      const fresh = done.slice(rec[0]);
      chg = h("p", {class: "bl-chg new"}, h("span", {html: TRACKS}), h("b", {text: `${fresh.length} new step${fresh.length === 1 ? "" : "s"} since you last looked:`}), fresh.map(x => `${x.short} (${x.lane_name}, ${day(x.date)})`).join("; ") + ".");
    } else if (rec[1] && c.latest && c.latest.date > rec[1]) chg = h("p", {class: "bl-chg new"}, h("span", {html: TRACKS}), h("b", {text: "New since you last looked:"}), `${day(c.latest.date)}: ${dot(c.latest.words)}`);
    else chg = h("p", {class: "bl-chg", text: "Nothing new since you last looked" + (rec[2] ? ` (${day(rec[2])}).` : ".")});
    return h("li", {class: "bl-fw-item"}, card(c, "div"), chg);
  };
  box.replaceChildren(
    h("p", {class: "bl-note", style: "margin-top:8px", text: `${keys.length} measure${keys.length === 1 ? "" : "s"}, kept on this device only. “Since you last looked” counts from the last time you opened a measure’s desk here.`}),
    h("ol", {class: "bl-fw-list"}, keys.map(item)),
    h("p", {class: "bl-plate-btns", style: "margin-top:16px"}, h("a", {class: "bl-btn", href: "#catalog", text: "Find more in the catalog"}), h("button", {class: "bl-btn", type: "button", "data-tca-notify": "congress", text: "Notify me"})));
}

/* ---------- shared by the vote sheet and a vote's page ---------- */
const whole = v => (DATA.votes || []).find(x => x.chamber === v.chamber && x.number === (v.roll || v.number) && (!v.date || x.date === v.date));
const wid = W => W.site_page.split("vote=")[1];
const memHref = id => "#member=" + id;
function partyRows(ps, tag = "h3") {
  const ks = Object.keys(ps || {}).sort((a, c) => "DRI".indexOf(a[0]) - "DRI".indexOf(c[0]));
  if (!ks.length) return null;
  return h("div", {class: "bl-pr"}, h(tag, {class: "bl-k", style: "margin-bottom:10px", text: "How each party voted"}), h("div", {class: "bl-split"}, ks.map(k => {
    const x = ps[k], t = x.yes + x.no, words = `  ${x.yes} yes · ${x.no} no` + (x.present != null ? ` · ${x.present} present · ${x.not_voting} not voting` : "");
    return h("div", {class: "bl-sp " + ({D: "d", R: "r"}[k[0]] || "o")}, h("span", null, h("b", {text: PARTY[k] || k}), words), h("span", {class: "bl-spb"}, h("i", {style: `width:${(t ? x.yes / t * 100 : 0).toFixed(1)}%`})));
  })));
}
const STATES = "AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming|DC District of Columbia|PR Puerto Rico|GU Guam|VI Virgin Islands|AS American Samoa|MP Northern Mariana Islands".split("|").map(x => [x.slice(0, 2), x.slice(3)]);
const POSN = ["Yes", "No", "Present", "Not voting"];
const memRow = (m, house, P, pos) => h("li", null, h("i", {class: "bl-pty " + m[1].toLowerCase(), "aria-hidden": "true"}), h("span", null, m[P + 1] ? h("a", {href: memHref(m[P + 1]), text: m[0]}) : m[0]),
  h("small", {text: `${m[1]} · ${m[2]}${house ? "-" + (m[3] === "at large" ? "AL" : m[3]) : ""}`}), pos && h("b", {class: "bl-pos " + ({Yes: "yes", No: "no"}[m[P]] || "other"), text: m[P]}));
/* "Find your member": a name or a state. The state is kept on the device only when the reader ticks the box (tca.bills.v1, m); Forget clears it */
function finder(W, H = "h2") {
  const house = W.member_columns.includes("district"), P = house ? 4 : 3, out = h("div", {class: "bl-found", role: "status"});
  const inp = h("input", {class: "bl-inp", type: "search", autocomplete: "off", placeholder: "A name or a state", "aria-label": "Find your member by name or state"});
  const box = h("input", {type: "checkbox"}), keep = h("label", {class: "bl-keep", hidden: true}, box, "Keep my state on this device");
  let code = "";
  const show = () => {
    const q = inp.value.trim().toLowerCase(), hit = q.length > 1 && (STATES.find(([c, n]) => c.toLowerCase() === q || n.toLowerCase() === q) || (q.length > 3 && STATES.find(([, n]) => n.toLowerCase().startsWith(q))));
    code = hit && W.members.some(m => m[2] === hit[0]) ? hit[0] : "";
    const rows = code ? W.members.filter(m => m[2] === code) : q.length > 1 ? W.members.filter(m => m[0].toLowerCase().includes(q)) : [];
    keep.hidden = !code; box.checked = !!code && store.get().m === code;
    put(out, q.length > 1 && h("p", {class: "bl-note"}, h("b", {text: code ? hit[1] : `${rows.length} found`}), rows.length ? ": " + POSN.map(x => [x, rows.filter(m => m[P] === x).length]).filter(x => x[1]).map(x => `${x[0]} ${x[1]}`).join(" · ") : ". Try a family name, or a state."),
      rows.length ? h("ul", {class: "bl-ts-l"}, rows.slice(0, 60).map(m => memRow(m, house, P, true))) : null, rows.length > 60 && h("p", {class: "bl-note", text: `${rows.length - 60} more: type more of the name.`}));
  };
  inp.addEventListener("input", show);
  box.addEventListener("change", () => { const st = store.get(); if (box.checked) st.m = code; else delete st.m; store.set(st); });
  const mine = STATES.find(x => x[0] === store.get().m); if (mine) { inp.value = mine[1]; show(); }
  return h("div", {class: "bl-find"}, h(H, {class: "bl-k", text: "Find your member"}), h("div", {class: "bl-ctl"}, inp, keep), out,
    h("p", {class: "bl-note", "data-lv": "2", text: "What you type stays in this page. Your state is kept, on this device only, while the box is ticked; Forget on the Bills front clears it too."}));
}
const notHere = (text, href) => $("#bl-page").replaceChildren(h("h1", {class: "bl-h2", id: "bl-pg-h", tabindex: "-1", text}),
  h("p", {class: "bl-note", style: "margin-top:10px"}, h("a", {class: "bl-a", href, text: "Open it on today’s page"})));

/* ---------- a recorded vote's own page: every member, as a tally sheet ---------- */
function votePage(id) {
  const v = (DATA.votes || []).find(x => wid(x) === id);
  if (!v) return notHere(BD.why(id, "vote"), US + "#vote=" + id);
  const house = v.member_columns.includes("district"), P = house ? 4 : 3, T = v.totals, f = {st: "", pa: ""};
  const list = h("div", {class: "bl-ts"}), count = h("p", {class: "bl-note", role: "status"});
  const draw = () => {
    const rows = v.members.filter(m => (!f.st || m[2] === f.st) && (!f.pa || m[1] === f.pa));
    count.textContent = `${rows.length} of ${v.members.length} members shown.`;
    put(list, POSN.map(pos => {
      const g = rows.filter(m => m[P] === pos).sort((a, b) => "DRI".indexOf(a[1]) - "DRI".indexOf(b[1]));
      return g.length ? h("section", null, h("h3", {class: "bl-ts-h"}, pos, h("small", {text: g.length})), h("ul", null, g.map(m => memRow(m, house, P)))) : null;
    }));
  };
  const sel = (label, key, opts) => h("label", {class: "bl-sel"}, h("span", {text: label}), h("select", {"aria-label": label, onchange: e => { f[key] = e.target.value; draw(); }}, opts.map(([val, w]) => h("option", {value: val, text: w}))));
  put($("#bl-page"),
    h("a", {class: "bl-back", href: "#bill=" + v.measure_key, text: "‹ " + v.measure}),
    h("p", {class: "bl-k v", text: `${v.chamber} · ${house ? "roll call" : "vote"} ${v.number} · ${day(v.date)}`}),
    h("h1", {class: "bl-dk-t", id: "bl-pg-h", tabindex: "-1", text: `${v.question}: ${v.measure}`}),
    h("p", {class: "bl-dk-off", text: v.measure_name}),
    h("p", {class: "bl-tally", style: "margin:16px 0 10px"}, h("b", {text: `${T.yes}–${T.no}`}), h("span", {text: `${T.yes} yes, ${T.no} no, ${T.present} present, ${T.not_voting} not voting`}), h("span", {class: "bl-stamp big" + (/^(Failed|Rejected|Not )/.test(v.result) ? " bad" : ""), text: resShort(v.result)})),
    resSays(v.result),
    v.record_says && h("p", {class: "bl-note lvl-detail", "data-lv": "2", style: "margin-bottom:18px", text: "The record says: " + v.record_says}),
    finder(v),
    h("div", {class: "bl-two"}, partyRows(v.parties, "h2"), h("div", null, h("p", {class: "bl-note", text: "Each bar is the share of the yes and no votes that were yes. A party is the member’s party on the day of the vote."}),
      h("p", {class: "bl-links"}, h("a", {href: v.official, rel: "noopener", text: "The official roll call"}), h("a", {href: US + "#vote=" + id, text: "State by state, on the vote map"})))),
    h("h2", {class: "bl-slug", text: "The tally sheet"}),
    h("div", {class: "bl-ctl"}, sel("State", "st", [["", "Every state"], ...[...new Set(v.members.map(m => m[2]))].sort().map(x => [x, x])]), sel("Party", "pa", [["", "Every party"], ["D", "Democrats"], ["R", "Republicans"], ["I", "Independents"]])),
    count, list);
  draw();
}

/* ---------- a member's votes: the roster's facts, then the ledger; never a description ---------- */
function memberPage(id, p) {
  const m = DATA.member;
  if (!m || m.id !== id) return notHere(BD.why(id, "member"), US + "#member=" + id);
  const POS = [["", "All"], ["yes", "Yes"], ["no", "No"], ["present", "Present"], ["nv", "Not voting"]], pick = (POS.find(x => x[0] === p.p) || POS[0]), list = m.votes_newest.filter(v => !pick[0] || v.position === pick[1]);
  const keep = D.activeElement && D.activeElement.dataset && D.activeElement.dataset.f;
  const row = v => {
    const vid = (v.site_page || "").split("vote=")[1];
    return h("li", null, h("span", {class: "bl-led-d", text: day(v.date)}), h("b", {class: "bl-pos " + ({Yes: "yes", No: "no"}[v.position] || "other"), text: v.position}),
      h("p", null, h("a", {class: "bl-a", href: "#bill=" + v.measure_key, text: v.measure}), " " + v.measure_name),
      h("p", {class: "bl-sub", text: `${v.question}: ${v.result}, ${v.yes}–${v.no}.`}),
      h("p", {class: "bl-sub"}, h("span", {class: "bl-led-k", text: "How most of each party voted: "}), Object.keys(v.party_majorities || {}).map(k => `${k} ${v.party_majorities[k]}`).join(", ") + "."),
      h("p", {class: "bl-links"}, vid && h("a", {href: "#vote=" + vid, text: "Every member’s vote"}), v.official && h("a", {href: v.official, rel: "noopener", text: "The official roll call"})));
  };
  const sp = h("ol", {class: "bl-results"}, h("li", {class: "bl-note", role: "status", style: "grid-column:1/-1", text: "Reading the record…"}));
  const facts = [["Seat", [m.chamber, m.state, m.district && "district " + m.district].filter(Boolean).join(", ")], ["Party", {Democrats: "Democratic", Republicans: "Republican", Independents: "Independent"}[m.party] || m.party], ["In Congress since", m.service_began && day(m.service_began) + ", as the roster gives it"], ["Terms", m.terms]];
  $("#bl-page").replaceChildren(
    h("p", {class: "bl-k v", text: "A member’s votes"}), h("h1", {class: "bl-dk-t", id: "bl-pg-h", tabindex: "-1", text: m.name}),
    h("div", {class: "bl-mem"},
      h("aside", {class: "bl-mem-side", "aria-label": "Roster facts, and which votes to show"}, h("div", {class: "bl-dk-facts"}, factsDl(facts)),
        h("p", {class: "bl-links"}, h("a", {href: US + "#member=" + m.id, text: "Their full page on today’s site"})),
        h("p", {class: "bl-k", style: "margin:14px 0 8px", text: "Votes to show"}),
        h("p", {class: "bl-seg"}, POS.map(([k, w]) => h("a", {href: "#member=" + m.id + (k ? "&p=" + k : ""), "data-f": "p" + k, "aria-current": pick[0] === k ? "true" : null}, w, h("small", {text: k ? m.votes_newest.filter(v => v.position === w).length : m.votes_newest.length})))),
        h("p", {class: "bl-note bl-led-n", text: "Party on each vote is the party that day, as the record has it."})),
      h("div", null, h("h2", {class: "bl-slug", text: `Recorded votes on measures, newest first (${m.votes_newest.length})`}),
        h("p", {class: "bl-led-h", "aria-hidden": "true"}, ["Date", "Vote", "Measure", "Question and result", "Most of each party"].map(x => h("span", {text: x}))),
        list.length ? BD.more(h("ol", {class: "bl-led"}), list, row) : h("p", {class: "bl-empty", style: "margin-top:12px", text: "None among the votes shown."}))),
    h("h2", {class: "bl-slug", text: "Measures they sponsor"}), sp);
  BD.sponsored(m.id).then(ks => { if (!sp.isConnected) return; ks = ks.length ? ks : (m.cards_sponsored || []).filter(k => CARDS.has(k));
    if (ks.length) BD.more(sp, ks, k => card(CARDS.get(k))); else sp.replaceChildren(h("li", {class: "bl-empty", style: "grid-column:1/-1", text: BD.ready === "all" ? "None on record." : "They could not be read just now."})); });
  const el = keep && $(`#bl-page [data-f="${keep}"]`); if (el) el.focus({preventScroll: true});
}

/* ---------- the calendar of Congress: plan against record, and what was posted; never why ---------- */
const KC = {full: "f", brief: "f", "pro forma": "p", "called off": "o", "called off; a pro forma session was held": "o", away: "a", "planned ahead: in session": "u", "planned ahead: pro forma": "u", "planned ahead: away": "a"};
const KW = [["f", "In session"], ["p", "Pro forma"], ["o", "Called off"], ["a", "Away"], ["u", "Planned ahead"]];
const clock = t => { const [H, m] = t.split(":").map(Number); return `${H % 12 || 12}:${String(m).padStart(2, "0")} ${H < 12 ? "a.m." : "p.m."}`; };
const hm = m => `${Math.floor(m / 60)} h ${m % 60} min`;
const wday = d => WD[new Date(d + "T12:00:00Z").getUTCDay()];
function calDays(mo, n) {   /* a chamber's days in a month: the data's rows, then weekdays away as scheduled */
  const C = DATA.calendar, by = {};
  for (const r of (C.days[mo] || {})[n] || []) by[r.date] = r;
  for (const sp of C.away_spans) if (sp.chamber === n) for (let t = Date.parse(sp.from + "T12:00:00Z"); t <= Date.parse(sp.to + "T12:00:00Z"); t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10), wd = new Date(t).getUTCDay();
    if (d.slice(0, 7) === mo && wd % 6 && !by[d]) by[d] = {date: d, kind: "away", plan: sp.label};
  }
  return by;
}
function calState(p) {
  const C = DATA.calendar, now = C.through.slice(0, 7), ks = /^[fpoau]+$/.test(p.k || "") ? p.k : "fpoau";
  const st = {ch: p.ch === "H" || p.ch === "S" ? p.ch : "", k: ks, m: C.days[p.m] ? p.m : now};
  st.hash = o => { const x = {...st, ...o}; return "#calendar" + (x.ch ? "&ch=" + x.ch : "") + (x.k !== "fpoau" && x.k ? "&k=" + x.k : "") + (x.m !== now ? "&m=" + x.m : "") + (x.d ? `&d=${x.d}&c=${x.c}` : ""); };
  return st;
}
function calendarPage(p) {
  const C = DATA.calendar, st = calState(p), mo = st.m, chs = (st.ch ? [st.ch] : ["H", "S"]).map(x => CH[x]), keep = D.activeElement && D.activeElement.dataset && D.activeElement.dataset.f;
  const tiles = n => {
    const t = C.tiles[n], d = t.days_in_session;
    const rows = [[d.full, say(`days in session in full; ${d.pro_forma} more pro forma` + (d.brief ? `, ${d.brief} brief` : ""), `full days in session; ${d.pro_forma} more short formal sessions (pro forma)` + (d.brief ? `, ${d.brief} brief` : ""))],
      [t.planned_days_called_off, `planned days called off${n === "Senate" ? " (whole weeks only)" : ""}; ${t.weekdays_away_as_scheduled} weekdays away as scheduled`],
      [Math.round(t.hours_on_the_floor), `hours on the floor; ${num(Math.round(t.hours_with_recesses))} counting recesses`],
      [t.recorded_votes, `recorded votes, on ${t.days_with_recorded_votes} days; ${t.votes_per_full_day} for each full day`]];
    return h("div", null, h("h3", {class: "bl-k", style: "margin-bottom:6px", text: n}), h("ul", {class: "bl-tiles"}, rows.map(([b, w]) => h("li", null, h("b", {text: num(b)}), h("span", null, w)))));
  };
  const months = Object.keys(C.month_totals), now = C.through.slice(0, 7), mname = m => `${MO[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
  const segs = t => [["f", t.full + t.brief], ["p", t.pro_forma], ["o", t.called_off], ["a", t.away], ["u", t.planned_ahead]].filter(x => x[1]);
  /* a month the Record has not reached: the days each chamber plans to sit, counted from its day rows (the totals' "planned ahead" also counts planned days away) */
  const plan = (m, n) => { const k = ((C.days[m] || {})[n] || []).filter(r => /^planned ahead: (in session|pro forma)/.test(r.kind)).length; return k ? `planned: ${k} day${k === 1 ? "" : "s"} in session` : ""; };
  const ahead = (t, m) => m > now && !(t.full + t.brief + t.pro_forma);
  const sums = (t, m, n) => (ahead(t, m) ? [plan(m, n), "not yet in the Record"].filter(Boolean).join("; ")
    : `${t.full} full · ${t.pro_forma} pro forma · ${t.called_off} called off · ${t.away} away · ${num(Math.round(t.minutes_without_recesses / 60))} h · ${t.recorded_votes} votes` + (t.planned_ahead ? ` · ${t.planned_ahead} planned ahead` : ""));
  const ycell = m => h("li", null, h("a", {class: "bl-ym", href: C.days[m] ? st.hash({m}) : `${US}#calendar&from=${m}&to=${m}`, "data-f": "m" + m, "aria-current": m === mo ? "true" : null}, h("b", {text: MO[+m.slice(5) - 1]}),
    chs.map(n => { const t = C.month_totals[m][n]; if (!t || t.full == null) return null; const sg = segs(t);
      return [h("span", {class: "bl-mbar", "aria-hidden": "true"}, sg.length ? sg.map(([k, c]) => h("i", {class: "k-" + k, style: "flex:" + c})) : h("i", {class: "k-n", style: "flex:1"})),
        h("small", null, h("em", {text: n + ": "}), ahead(t, m) ? plan(m, n) || "not yet" : `${t.full + t.brief} in session, ${t.recorded_votes} votes`)]; })));
  const [Y, M] = mo.split("-").map(Number), first = new Date(Date.UTC(Y, M - 1, 1)).getUTCDay(), len = new Date(Date.UTC(Y, M, 0)).getUTCDate();
  const month = n => {
    const by = calDays(mo, n), cells = [], t = C.month_totals[mo][n];
    let run = null;      /* quiet weekdays in a row (away, pro forma): one line on a phone's agenda, which opens */
    for (let i = 0; i < len; i++) {
      const d = `${mo}-${String(i + 1).padStart(2, "0")}`, r = by[d], k = r ? KC[r.kind] || "u" : "", show = r && st.k.includes(k), wd = (first + i) % 7;
      const words = r && [wday(d), r.kind, r.convened && r.adjourned && `${clock(r.convened)} to ${clock(r.adjourned)}`, r.recorded_votes ? `${r.recorded_votes} recorded vote${r.recorded_votes === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
      const li = h("li", {class: show ? "has" : "", style: i ? null : `grid-column-start:${first + 1}`}, show
        ? h("a", {class: "bl-cday", href: st.hash({d, c: n[0]}), "data-f": `d${d}${n[0]}`}, h("i", {class: "bl-sw k-" + k}), h("b", {text: i + 1}), h("span", {text: words}), r.recorded_votes ? h("small", {"aria-hidden": "true", text: r.recorded_votes}) : null)
        : h("span", {class: "bl-cday"}, h("b", {text: i + 1})));
      if (show && (k === "a" || k === "p")) { if (!run) cells.push(run = {days: []}); run.days.push([i + 1, d, li, k]); }
      else if (show || wd % 6) run = null;
      cells.push(li);
    }
    return h("div", null, h("h3", {class: "bl-k", style: "margin-bottom:2px", text: n}), t && t.full != null && h("p", {class: "bl-note", style: "margin-bottom:8px", text: sums(t, mo, n)}),
      h("ol", {class: "bl-cgrid"}, WD.map(w => h("li", {class: "wd", "aria-hidden": "true", text: w})), cells.map(c => {
        if (c.nodeType) return c;
        if (c.days.length < 3) return null;
        for (const x of c.days) x[2].classList.add("inrun");
        const a = c.days[0], b = c.days[c.days.length - 1], na = c.days.filter(x => x[3] === "a").length, np = c.days.length - na;
        const btn = h("button", {class: "bl-cday", type: "button", "aria-expanded": "false", onclick: () => { const on = btn.getAttribute("aria-expanded") !== "true"; btn.setAttribute("aria-expanded", String(on)); for (const x of c.days) x[2].classList.toggle("shown", on); }},
          h("i", {class: "bl-sw k-" + (na ? "a" : "p")}), h("b", {text: `${a[0]}–${b[0]}`}), h("span", {text: `${wday(a[1])} to ${wday(b[1])} · ` + [na && `${na} weekday${na === 1 ? "" : "s"} away`, np && `${np} pro forma`].filter(Boolean).join(", ")}));
        return h("li", {class: "has run"}, btn);
      })));
  };
  const posted = C.posted.filter(x => x.date.slice(0, 7) === mo && chs.includes(x.chamber));
  const tog = k => { const x = st.k.includes(k) ? st.k.replace(k, "") : st.k + k; return [..."fpoau"].filter(c => x.includes(c)).join("") || "fpoau"; };
  const hrs = x => num(Math.round(x / 60));
  const at = months.indexOf(mo), hop = (m, w) => m && h("a", {href: st.hash({m}), "data-f": "hop" + w, text: w === "a" ? "‹ " + mname(m) : mname(m) + " ›"});
  const years = [...new Set(months.map(m => m.slice(0, 4)))].reverse();
  put($("#bl-page"),
    h("p", {class: "bl-k v bl-x-wide", text: "Time"}), h("h1", {class: "bl-h2", id: "bl-pg-h", tabindex: "-1", text: "The calendar of Congress"}),
    h("div", {class: "bl-ctl"}, h("p", {class: "bl-seg"}, [["", "Both chambers"], ["H", "House"], ["S", "Senate"]].map(([k, w]) => h("a", {href: st.hash({ch: k}), "data-f": "ch" + k, "aria-current": st.ch === k ? "true" : null, text: w})))),
    h("h2", {class: "bl-slug", id: "bl-cal-m"}, `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][M - 1]} ${Y}, day by day`, h("span", {class: "bl-hops"}, hop(months[at - 1], "a"), hop(months[at + 1], "b"))),
    h("div", {class: "bl-ctl", role: "group", "aria-label": "Kinds of day"}, KW.map(([k, w]) => h("a", {class: "bl-chip k", href: st.hash({k: tog(k)}), "data-f": "k" + k, "aria-current": st.k.includes(k) ? "true" : null}, h("i", {class: "bl-sw k-" + k}), tw(w)))),
    h("div", {class: "bl-two"}, chs.map(month)),
    posted.length ? h("h2", {class: "bl-slug", text: "What was posted about these days"}) : null,
    posted.length ? h("ul", {class: "bl-list"}, posted.map(x => h("li", null, h("p", {class: "bl-k"}, h("span", {text: `${wday(x.date)}, ${day(x.date)}`}), h("span", {text: x.chamber})), h("p", {text: x.words}),
      h("p", {class: "bl-sub"}, `${x.by}, posted ${day(x.posted)}. `, x.url && h("a", {class: "bl-a", href: x.url, rel: "noopener", text: "As posted"}))))) : null,
    h("h2", {class: "bl-slug", text: "The Congress, month by month"}),
    h("p", {class: "bl-note", style: "margin-bottom:8px"}, say(`From ${day(C.from)}. The Record is read through ${day(C.through)}; the chambers’ plans run to ${day(C.plans_to)}. Plan against record, and what was posted: the page never says why a day went as it did.`,
      `Which days the House and the Senate met, and which planned days were dropped, from ${day(C.from)} on. The official record is read through ${day(C.through)}. This page does not say why a day went as it did.`)),
    years.map(y => [h("h3", {class: "bl-k", style: "margin:12px 0 6px", text: y}), h("ol", {class: "bl-yr"}, months.filter(m => m.startsWith(y)).map(ycell))]),
    h("p", {class: "bl-note", style: "margin-top:8px", text: "Each bar is a month’s days by kind, the House above the Senate. A plain grey bar is a month the Record has not reached."}),
    h("h2", {class: "bl-slug", text: "The Congress so far"}), h("div", {class: "bl-two"}, chs.map(tiles)),
    h("details", {class: "bl-fold lvl-detail", "data-lv": "2", "data-open-lv": "5", style: "margin-top:26px"}, h("summary", {text: "Sources and how we count"}), h("p", {text: C.how_a_day_is_read}), h("p", {text: C.month_totals_rule}),
      h("p", null, h("b", {text: "What these figures cannot tell you"})), h("ul", null, C.cannot_tell.map(t => h("li", {text: t}))),
      h("p", null, h("b", {text: "The Record’s own count, beside this page’s"})), h("p", {text: C.control.note}),
      C.control.sessions.map(x => h("ul", null, h("li", null, `Session ${x.session}, ${day(x.from)} to ${day(x.to)}. `, x.url ? h("a", {class: "bl-a", href: x.url, rel: "noopener", text: x.printed_in}) : x.printed_in),
        ["House", "Senate"].map(n => { const a = x.the_record[n], b = x.this_page[n]; return h("li", {text: `${n}. The Record: ${a.days} days, ${hrs(a.minutes)} hours, ${a.recorded_votes} recorded votes. This page: ${b.days} days, ${hrs(b.minutes_without_recesses)} hours (${hrs(b.minutes)} counting recesses), ${b.recorded_votes} recorded votes.`}); }))),
      h("p", null, h("b", {text: "Sources"})), h("ul", null, C.sources.map(x => h("li", null, x.url ? h("a", {class: "bl-a", href: x.url, rel: "noopener", text: x.name}) : x.name, x.note ? ". " + x.note : "")))),
    h("p", {class: "bl-links", style: "margin-top:12px"}, h("a", {href: US + "#calendar", text: "Every day of the Congress, on today’s full calendar page"})));
  const el = keep && $(`#bl-page [data-f="${keep}"]`); if (el) el.focus({preventScroll: true});
}
function daySheet(p) {
  const dlg = $("#bl-vote"), st = calState(p), n = CH[p.c], d = /^\d{4}-\d\d-\d\d$/.test(p.d || "") ? p.d : "", r = n && d ? calDays(d.slice(0, 7), n)[d] : null;
  if (!r) { if (dlg.open) dlg.close(); return; }
  const C = DATA.calendar, posted = C.posted.filter(x => x.date === d && x.chamber === n);
  const facts = [["The plan said", r.plan], ["Convened", r.convened && clock(r.convened)], ["Adjourned", r.adjourned && clock(r.adjourned)],
    ["On the floor", r.minutes_without_recesses != null && hm(r.minutes_without_recesses) + (r.minutes !== r.minutes_without_recesses ? ` (${hm(r.minutes)} counting recesses)` : "")], ["Recorded votes", r.recorded_votes]].filter(x => x[1] || x[1] === 0);
  $("#bl-vote-k").textContent = `${n} · ${wday(d)}, ${day(d)}`;
  put($("#bl-vote-b"), h("h2", {class: "bl-vt", id: "bl-vote-t", tabindex: "-1", }, tw({full: "In session, in full", brief: "A brief session", "pro forma": "A pro forma session", "called off": "A planned day, called off", away: "Away, as scheduled"}[r.kind] || r.kind[0].toUpperCase() + r.kind.slice(1))),
    facts.length ? h("div", {class: "bl-dk-facts"}, factsDl(facts)) : null,
    r.record_says && h("p", null, h("b", {text: "The Record says: "}), r.record_says),
    posted.map(x => h("p", null, h("b", {text: "Posted: "}), `${x.words}. ${x.by}, ${day(x.posted)}. `, x.url && h("a", {href: x.url, rel: "noopener", text: "As posted"}))),
    h("p", {class: "bl-note", text: "What this cannot tell you: " + C.cannot_tell[0][0].toLowerCase() + C.cannot_tell[0].slice(1)}),
    h("p", {class: "bl-links"}, h("a", {href: `${US}#calendar&d=${d}`, text: "This day on today’s full calendar page"})));
  if (!dlg.open) { const op = $(`#bl-page [data-f="d${d}${p.c}"]`); if (op) op.focus({preventScroll: true}); dlg.showModal(); }
}

/* ---------- wiring ---------- */
function wire() {
  $("#bl-front-search").addEventListener("submit", e => { e.preventDefault(); S.q = e.target.q.value.trim(); location.hash = "#catalog"; });
  $("#bl-cat-search").addEventListener("submit", e => { e.preventDefault(); $("#bl-q").blur(); });
  let t = 0; $("#bl-q").addEventListener("input", e => { clearTimeout(t); t = setTimeout(() => { S.q = e.target.value.trim(); results(parse().key); }, 120); });
  $("#bl-q").addEventListener("focus", () => { if (innerWidth <= 700) { root.classList.add("bl-searching"); $("#bl-cat-search").scrollIntoView({block: "start"}); } });
  $("#bl-q").addEventListener("blur", () => root.classList.remove("bl-searching"));
  $("#bl-sort").addEventListener("change", e => { location.hash = catHash({sort: e.target.value}); });
  const sheet = $("#bl-sheet");
  $("#bl-open-sheet").addEventListener("click", () => { placeFilters(); sheet.showModal(); });
  sheet.addEventListener("click", e => { if (e.target === sheet || e.target.closest("[data-close]")) sheet.close(); });
  new ResizeObserver(() => { if (DATA && root.dataset.view === "catalog") { const wide = $("#bl-catalog").clientWidth >= rail(); if (wide !== !!$("#bl-rail").firstChild) placeFilters(); } }).observe($("#bl-catalog"));
  addEventListener("keydown", e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = e.target.matches && e.target.matches("input,textarea,select,[contenteditable]"), view = root.dataset.view;
    if (e.key === "/" && !typing) { e.preventDefault(); if (view === "front") $("#bl-front-search input").focus(); else if (view === "catalog" || midWidth()) $("#bl-q").focus(); else location.hash = lastCat; return; }
    if (e.key === "Escape" && view === "bill" && !sheet.open && innerWidth > 700 && innerWidth < 900) { location.hash = lastCat; return; }
    if (e.key === "Escape" && e.target.matches && e.target.matches(".bl-search input")) {
      e.preventDefault(); if (e.target.value) { e.target.value = ""; if (e.target.id === "bl-q") { S.q = ""; results(parse().key); } } else e.target.blur(); return; }
    if (typing || sheet.open) return;
    const down = e.key === "j" || e.key === "ArrowDown", up = e.key === "k" || e.key === "ArrowUp", onCard = e.target.matches && e.target.matches("#bl-results .bl-ic-t");
    if ((down || up) && (e.key.length > 1 ? onCard : view === "catalog" || view === "bill")) {
      const links = $$("#bl-results .bl-ic-t").filter(a => a.getClientRects().length); if (!links.length) return;
      const at = links.indexOf(D.activeElement), next = links[Math.max(0, Math.min(links.length - 1, at < 0 ? 0 : at + (down ? 1 : -1)))];
      e.preventDefault(); next.focus(); next.closest(".bl-ic").scrollIntoView({block: "nearest"});
    }
  });
  const vs = $("#bl-vote");
  vs.addEventListener("click", e => { if (e.target === vs || e.target.closest("[data-close]")) vs.close(); });
  vs.addEventListener("close", () => { if (/&(vote|d)=/.test(location.hash)) location.hash = location.hash.replace(/&(vote|d|c)=[^&]*/g, ""); });
  root.addEventListener("click", e => { const b = e.target.closest("[data-skip]"), t = b && D.getElementById(b.dataset.skip); if (t) { t.setAttribute("tabindex", "-1"); if (b.closest(".bl-room-tag")) { t.scrollIntoView({behavior: still() ? "auto" : "smooth", block: "start"}); t.focus({preventScroll: true}); } else t.focus(); } });
  addEventListener("hashchange", route);
  addEventListener("bl:data", e => { const v = root.dataset.view, L = e.detail.what === "lists" && BD.ready === "all"; followBox(); if (L && !front.d) front(front.d = 1);      /* the counts, now from every measure read */
    if (v === "catalog" || (v === "bill" && midWidth())) { BD.catNote($("#bl-cat-note")); results(parse().key); if (L && v === "catalog" && !D.activeElement.closest("#bl-rail,#bl-sheet")) placeFilters(); } });
}
fetch("media/placeholders.json", {credentials: "same-origin"}).then(r => r.json()).then(p => {
  const d = (p[matchMedia("(orientation:portrait)").matches ? "hero-tall.webp" : "hero-wide.webp"] || {}).data; if (d) $("#bl-stage").style.backgroundImage = `url("${d}")`;
  const s = (p["strip.webp"] || p.strip || {}).data; if (s) $("#bl-strip").style.backgroundImage = `url("media/strip.webp"), url("${s}")`;      /* the blur under the strip until it loads */
}).catch(() => {});
fetch("data/sample.json", {credentials: "same-origin"}).then(r => r.json()).then(d => {
  DATA = d; BD.init(d); for (const c of d.cards) CARDS.set(c.key, c); for (const b of d.bills) FULL.set(b.key, b);
  openCabs.add(d.topics[0].id); wire(); roomWire(); front(); board(); onFollows(); route();
}).catch(e => { console.error(e); roomOff(); $("#bl-deck").textContent = "The record could not be read just now. Please try again."; });
