/* The tour: a short guided walk through a page, fetched only when a reader asks for it or for its one offer on a first
   visit. The ENGINE (tour(def)) serves any page; BILLS is the first list of steps. A step is data (TOUR.md explains each
   field). The page stays live under a light veil; nothing about the reader leaves the device. */
const D = document, H = D.documentElement;
const vis = e => e && e.getClientRects().length > 0;
const q = s => { for (const a of s.split(" || ")) { const e = [...D.querySelectorAll(a)].find(vis); if (e) return e; } return null; };
const el = (tag, cls, text) => { const e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (text, cls, fn) => { const b = el("button", "tt-btn " + cls, text); b.type = "button"; b.onclick = fn; return b; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const val = (v, c) => (typeof v === "function" ? v(c) : v);
const phone = () => innerWidth <= 700;
const plain = () => H.dataset.lang === "plain" || H.dataset.level === "1";
const still = () => { try { const d = H.dataset; return matchMedia("(prefers-reduced-motion: reduce)").matches || d.motion === "reduced" || d.calm === "on" || localStorage.getItem("motion") === "off"; } catch { return false; } };
const FOCUS = 'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])';

/* paper, ink, brass and verdigris, from the site's own tokens */
const CSS = `.tt,.tt-card{--p:var(--surface,#FFFDF8);--i:var(--ink,#1A1C20);--b:var(--brass,#A8762E);--bi:var(--brass-ink,#7A5418);--v:var(--verd,#2F6B5E);--o:var(--on-ink,#FFFDF8);--l:var(--line,#DDD7CA);--c:var(--ctl,#857D6E);--u:var(--font-ui,system-ui,sans-serif);--s:var(--fs-s,.875rem);--x:var(--fs-xs,.78rem);--h:var(--hit,44px);--dim:transparent;font:400 .95rem/1.45 var(--u);color:var(--i)}
.tt{position:fixed;inset:0;z-index:55;pointer-events:none}
.tt svg{position:absolute;inset:0;width:100%;height:100%}
.tt-veil{fill:var(--dim)}.tt-ring{fill:none;stroke:var(--b);stroke-width:2}:root[data-contrast="high"] .tt-ring{stroke-width:4}
.tt-line{fill:none;stroke:var(--b);stroke-width:2.5;stroke-dasharray:.1 7;stroke-linecap:round}
.tt-card *,.tt-chip *{box-sizing:border-box;margin:0}
.tt-card{position:absolute;box-sizing:border-box;pointer-events:auto;display:flex;flex-direction:column;width:min(23.5rem,calc(100vw - 32px));max-height:min(72vh,calc(100vh - 140px),var(--room,100vh));padding:12px 18px 14px;background:var(--p);border:1px solid var(--l);border-top:4px solid var(--b);border-radius:var(--radius-m,16px);box-shadow:var(--shadow-2,0 9px 30px #0004);outline:0;transition:opacity var(--dur-2,.2s)}
.tt-card.w{opacity:0}
:is(.tt-card,.tt-btn,.tt-x):focus-visible{outline:3px solid var(--focus,#2F6B5E);outline-offset:2px}
.tt-h{display:flex;align-items:center;justify-content:space-between;gap:8px}
.tt-k{font:700 var(--x)/1.3 var(--u);letter-spacing:.12em;text-transform:uppercase;color:var(--bi)}
.tt-x{min-width:var(--h);min-height:var(--h);margin:-10px -12px -8px 0;padding:0 8px;border:0;border-radius:8px;background:none;font:600 var(--s)/1 var(--u);color:var(--ink-2,#545961);text-decoration:underline;cursor:pointer}
.tt-t{font:var(--head-style,normal) var(--head-weight,400) var(--fs-xl,1.35rem)/1.15 var(--font-head,Georgia,serif);margin:2px 0 6px}
.tt-b{flex:1 1 auto;min-height:2.6em;overflow:auto}
.tt-b p+p{margin-top:6px}
.tt-b .tt-do{margin-top:9px;padding:7px 10px;border-left:3px solid var(--v);border-radius:0 8px 8px 0;background:var(--verd-soft,#E2EDE8);font-weight:600}
.tt-slip{display:flex;flex-wrap:wrap;gap:5px;list-style:none;padding:0;margin-top:11px}
.tt-slip li{position:relative;width:19px;height:19px;border:1.5px dashed var(--c);border-radius:3px}
.tt-slip li.c{border:2px solid var(--b)}
.tt-slip li.d{border:1.5px solid var(--v);background:var(--v);transform:rotate(-5deg)}
.tt-slip li.d::after{content:"";position:absolute;left:5.5px;top:1.5px;width:5px;height:10px;border:solid var(--o);border-width:0 2px 2px 0;transform:rotate(40deg)}
.tt-slip li.n{animation:tt-land var(--dur-3,.32s) var(--ease,ease-out) both}
@keyframes tt-land{0%{opacity:0;transform:scale(2.6) rotate(-16deg)}65%{opacity:1;transform:scale(.9) rotate(-5deg)}}
.tt-stamp{display:table;margin:6px 0 10px 2px;padding:6px 12px 5px;border:2px solid var(--v);outline:1px solid var(--v);outline-offset:2px;border-radius:4px;color:var(--v);font:700 var(--s)/1.25 var(--u);letter-spacing:.14em;text-transform:uppercase;transform:rotate(-3deg);animation:tt-press var(--dur-3,.32s) var(--ease,ease-out) .12s both}
.tt-stamp small{display:block;font:inherit;font-size:var(--x)}
@keyframes tt-press{0%{opacity:0;transform:scale(1.9) rotate(-11deg)}60%{opacity:1;transform:scale(.96) rotate(-3deg)}}
.tt-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.tt-btn{display:inline-flex;align-items:center;justify-content:center;min-width:var(--h);min-height:var(--h);padding:8px 18px;border-radius:999px;border:1px solid var(--c);background:var(--p);color:var(--i);font:650 var(--s)/1.15 var(--u);text-decoration:none;cursor:pointer}
.tt-btn.go{background:var(--v);border-color:var(--v);color:var(--o)}
.tt-tail{display:none;position:absolute;right:-8px;bottom:30px;width:14px;height:14px;background:var(--p);border:solid var(--l);border-width:1px 1px 0 0;transform:rotate(45deg)}
.tt[data-g="floor"] .tt-card.br .tt-tail,.tt-card.up .tt-tail{display:block}
.tt[data-g="floor"] .tt-card.foot :is(.tt-acts,.tt-slip){padding-right:calc(var(--dock-w,84px) + 6px)}
.tt-card.foot,.tt-card.head{width:auto;left:8px;right:8px;max-height:min(56vh,var(--room,56vh))}
.tt-card.offer{width:min(18.5rem,calc(100vw - 24px));padding-bottom:12px}
.tt-card.up .tt-tail{right:auto;left:var(--tx,50%);bottom:-8px;border-width:0 1px 1px 0}
.tt-card.dock{position:static;flex:none;width:auto;max-height:46vh;border-radius:0;border-width:4px 0 1px;box-shadow:none}
.tt-chip{position:absolute;display:none;gap:6px;pointer-events:auto}
.tt-chip .tt-btn{border-color:var(--b)}
.tt.away .tt-chip{display:flex}.tt.away svg,.tt.away .tt-card:not(.offer){display:none}
.tt-at{outline:2px solid var(--brass,#A8762E)!important;outline-offset:5px;border-radius:6px}
.tt-card.still,.tt-card.still *{animation:none!important;transition:none}`;

const HTML = `<svg aria-hidden="true"><defs><filter id="tt-f"><feGaussianBlur stdDeviation="4"/></filter><mask id="tt-m"><rect width="100%" height="100%" fill="#fff"/><g filter="url(#tt-f)"></g></mask></defs><rect class="tt-veil" width="100%" height="100%" mask="url(#tt-m)"/><g></g><path class="tt-line"/></svg>
<section class="tt-card w" role="region" tabindex="-1" aria-labelledby="tt-k tt-t" aria-describedby="tt-b"><div class="tt-h"><p class="tt-k" id="tt-k"></p><button class="tt-x" type="button" aria-label="Skip the tour">Skip</button></div><h2 class="tt-t" id="tt-t"></h2><div class="tt-b" id="tt-b"></div><ol class="tt-slip" aria-hidden="true"></ol><p class="tt-acts"></p><i class="tt-tail"></i></section><p class="tt-chip"></p>`;

/* ---------- the engine ---------- */
export function tour(def) {
  const S = def.steps, num = j => S.slice(0, j + 1).filter(s => !s.sub && !s.end).length, N = num(S.length - 1), ctx = {};
  const entry = n => S.findIndex((s, j) => !s.sub && num(j) === n + 1); /* where numbered step n (from 0) begins */
  let root, svg, card, chip, k, t, body, slip, acts, i = 0, on = false, away = false, tok = 0, els = [], seen = false, docked = null, opener = null,
    nav = null, sig = "", stamped = -1, size = "", offer = null, asked = false, busy = false, tick = 0, watch = null, plan = "";
  const st = () => S[i], here = s => !s.on || s.on(ctx), bars = def.bars || [];
  const mem = v => (v ? def.store.set({...def.store.get(), ...v}) : def.store.get());
  const go = hash => { if (location.hash !== hash && !(hash === "#" && !location.hash)) { nav = hash === "#" ? "" : hash; location.hash = hash; } };
  const find = s => { let a = val(s.at, ctx); if (a && !a.nodeType && !Array.isArray(a) && typeof a === "object") a = a[phone() ? "phone" : "wide"];
    return [].concat(val(a, ctx) || []).map(x => (typeof x === "string" ? q(x) : x)).filter(vis); };

  function build() {
    if (root) return;
    if (!D.getElementById("tt-css")) { const s = el("style"); s.id = "tt-css"; s.textContent = CSS; D.head.append(s); }
    root = el("div", "tt"); root.innerHTML = HTML;
    [svg, card, chip] = root.children; [k, t, body, slip, acts] = ["k", "t", "b", "slip", "acts"].map(c => card.querySelector(".tt-" + c));
    card.querySelector(".tt-x").onclick = () => end();
    chip.append(btn("", "", () => show(i)), btn("×", "", () => end())); chip.lastChild.setAttribute("aria-label", "End the tour");
    D.body.append(root);
    addEventListener("hashchange", onHash); addEventListener("keydown", onKey, true); D.addEventListener("click", onClick, true);
    addEventListener("scroll", track, {passive: true, capture: true}); tick = setInterval(track, 200);
    watch = new MutationObserver(() => { if (on && !away && !busy) { fill(); place(); } });
    watch.observe(H, {attributes: true, attributeFilter: ["data-lang", "data-level", "data-scale", "data-motion", "data-calm"]});
  }

  /* the words of a step, its little routing slip (one box a step, stamped as each is finished) and its buttons */
  function fill() {
    const s = st(), n = num(i), done = s.end ? N : s.sub ? n : n - 1, fresh = stamped >= 0 && done > stamped;
    card.classList.toggle("still", still());
    k.textContent = s.end ? def.kicker : `${def.kicker} · ${n} of ${N}`;
    t.textContent = val(s.t, ctx);
    body.replaceChildren(...[].concat(val((plain() && s.p) || s.b, ctx)).map(w => el("p", "", w)));
    if (s.do && (els.length || !s.at)) body.append(el("p", "tt-do", val(s.do.say, ctx)));
    if (s.end) { const m = el("p", "tt-stamp", def.stamp); m.append(el("small", "", new Date().toLocaleDateString("en-US", {dateStyle: "medium"}))); body.prepend(m); }
    slip.replaceChildren(...Array.from({length: N}, (_, j) => el("li", j < done ? "d" + (fresh && j === done - 1 ? " n" : "") : j === n - 1 ? "c" : "")));
    stamped = done;
    acts.replaceChildren();
    if (s.end) { for (const [w, h] of def.links || []) { const a = el("a", "tt-btn", w); a.href = h; a.onclick = () => end(true); acts.append(a); } acts.append(btn("Done", "go", () => end(true))); }
    else {
      if (i > 0) acts.append(btn("Back", "", back));
      acts.append(btn(S[i + 1].end ? "Finish" : "Next", "go", () => next()));
    }
    card.querySelector(".tt-x").hidden = !!s.end;
  }

  /* what stays on the screen: the top bar, a row of the page's own stuck under it, the phone's tab bar, the companion */
  function chrome() {
    const e = q(".tca-top"); let y = e ? Math.max(0, e.getBoundingClientRect().bottom) : 0;
    for (const s of bars) { const b = q(s), r = b && b.getBoundingClientRect(); if (r && r.top <= y + 4 && r.bottom > y) y = r.bottom; }
    return y;
  }
  const tabs = () => { const e = q(".tca-tabs"); return e ? Math.max(0, innerHeight - e.getBoundingClientRect().top) : 0; };
  function guide() {
    const d = q(".tca-dock") || q(".tca-bubble"); if (!d) return null;
    const c = getComputedStyle(d);
    return {floor: d.dataset.rest !== "perch", pal: d.matches(".tca-dock"), right: (parseFloat(c.right) || 0) + d.offsetWidth + 14};
  }
  /* the seats a card can take: a phone's foot or head; else the four corners, the companion's corner first */
  function seats(w, h) {
    const top = chrome() + 10, vw = innerWidth, vh = innerHeight, g = guide(), f = g && g.floor;
    if (phone()) return {foot: [8, vh - tabs() - 8 - h], head: [8, top]};
    const br = [vw - (f ? g.right : 16) - w, vh - 16 - h], tr = [vw - 16 - w, top + (g && !f ? 24 : 0)], o = {bl: [16, vh - 16 - h], tl: [16, top], mid: [(vw - w) / 2, Math.max(top, (vh - h) / 2)]};
    return g && !f ? {tr, br, ...o} : {br, tr, ...o};
  }
  const whole = rs => { const m = (f, k) => Math[f](...rs.map(r => r[k])), l = m("min", "left"), t = m("min", "top"), r = m("max", "right"), b = m("max", "bottom"); return {left: l, top: t, right: r, bottom: b, width: r - l, height: b - t}; };
  function rects() { /* where the step's things are now */
    let rs = els.map(e => e.getBoundingClientRect()).filter(r => r.width); if (st().one && rs.length > 1) rs = [whole(rs)];
    return rs.filter(r => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth);
  }
  function pick() { /* the first seat that does not cover what the step points at */
    const s = st(), w = card.offsetWidth, h = card.offsetHeight, all = seats(w, h), rs = rects();
    const order = [plan, ...(s.seat || "").split(" "), ...Object.keys(all)].filter((n, x, o) => n && all[n] && n !== "mid" && o.indexOf(n) === x);
    const clear = n => { const [x, y] = all[n]; return !rs.some(r => r.left - 14 < x + w && r.right + 14 > x && r.top - 14 < y + h && r.bottom + 14 > y); };
    return s.end && !phone() ? "mid" : order.find(clear) || order[0];
  }
  function dock() { /* a modal sheet takes the top layer: the card moves into its head, and out again when it closes */
    const m = D.querySelector("dialog:modal");
    if (m === docked && card.parentNode === (m || root)) return false;
    for (const e of D.querySelectorAll(".tt-at")) e.classList.remove("tt-at");
    docked = m; card.classList.toggle("dock", !!m);
    if (m) { const a = def.dockAfter && m.querySelector(def.dockAfter); a ? a.after(card) : m.prepend(card); card.style.cssText = ""; } else svg.after(card);
    return true;
  }
  function place() {
    if (!on || away) return;
    dock(); root.dataset.g = (g => (g && g.pal ? (g.floor ? "floor" : "perch") : ""))(guide());
    if (docked) for (const e of els) if (docked.contains(e)) e.classList.add("tt-at");
    if (!docked) {
      card.style.setProperty("--room", Math.max(150, innerHeight - chrome() - (phone() ? tabs() + 18 : 26)) + "px"); /* never under the bars */
      const first = phone() ? "foot" : "br"; card.classList.remove("foot", "head", "br", "tr", "bl", "tl", "mid"); card.classList.add(first);
      const n = pick(); card.classList.replace(first, n);
      const [x, y] = seats(card.offsetWidth, card.offsetHeight)[n];
      card.style.left = phone() ? "" : Math.max(8, x) + "px"; card.style.top = Math.max(4, y) + "px";
    }
    sig = ""; paint();
  }
  /* the veil with its soft openings, a brass ring round each, and a dotted line from the card to the first */
  function paint() {
    const s = st(), hid = card.classList.contains("w"), rs = docked || hid ? [] : rects(), c = card.getBoundingClientRect();
    const now = rs.map(r => [r.left, r.top, r.width, r.height].map(Math.round)) + "|" + [c.left, c.top, c.height].map(Math.round) + hid + innerWidth;
    if (now === sig) return; sig = now;
    const box = (r, pad, cls) => `<rect class="${cls}" x="${r.left - pad}" y="${r.top - pad}" width="${r.width + 2 * pad}" height="${r.height + 2 * pad}" rx="12"/>`;
    const hole = svg.querySelector("mask g"), [, veil, ring, line] = svg.children;
    svg.style.display = docked ? "none" : ""; veil.style.display = rs.length || (s.end && !hid) ? "" : "none";
    hole.innerHTML = rs.map(r => box(r, 9, "")).join(""); ring.innerHTML = rs.map(r => box(r, 7, "tt-ring")).join("");
    let d = "";
    if (rs.length) {
      const r = rs[0], cl = (v, a, b) => Math.max(a, Math.min(b, v)), px = cl(c.left + c.width / 2, r.left - 7, r.right + 7), py = cl(c.top + c.height / 2, r.top - 7, r.bottom + 7);
      const qx = cl(px, c.left, c.right), qy = cl(py, c.top, c.bottom);
      if (Math.hypot(px - qx, py - qy) > 14) d = `M${qx} ${qy}L${px} ${py}`;
    }
    line.setAttribute("d", d);
  }
  async function settle(e) { /* wait until a thing stops moving (a route drawing, a scroll, a sheet rising) */
    let a = "", same = 0;
    for (let n = 0; n < 16 && same < 2; n++) { const r = e.getBoundingClientRect(), b = [r.left, r.top, r.width, r.height].map(Math.round) + ""; same = b === a ? same + 1 : 0; a = b; await wait(90); }
  }
  /* go to a step: its route first, then wait for what it points at, bring that into view, and only then show the card */
  async function show(j) {
    i = Math.max(0, Math.min(S.length - 1, j)); const my = ++tok, s = st();
    on = true; away = false; seen = false; busy = true; els = []; plan = ""; root.classList.remove("away"); card.classList.add("w"); paint();
    mem(s.end ? {s: undefined, off: 2} : {s: num(i) - 1, off: 0}); /* off: 1 put away, 2 taken to the end */
    if (!s.end && !here(s)) go(val(s.route, ctx));
    for (let n = 0; n < 45; n++) {
      if (here(s) || s.end) { els = s.at ? find(s) : []; if (els.length || !s.at) break; }
      if (n === 22 && s.home) go(s.home);
      await wait(100); if (my !== tok) return;
    }
    if (els.length) { await settle(els[0]); if (my !== tok) return; els = find(s); }
    ctx.el = els[0] || null; fill(); dock();
    if (phone() && !docked && !card.matches(".foot,.head")) card.classList.add("foot");
    for (let n = 0; n < 2; n++) { /* twice: a page can still be settling when the card first shows */
     if (els.length && !docked) { /* into view, clear of the bars and of the card's own seat */
      const e = els[0], r = e.getBoundingClientRect(), u = whole(els.map(x => x.getBoundingClientRect())), h = card.offsetHeight + 12, tb = q(".tca-top"), pad = parseFloat(getComputedStyle(H).scrollPaddingTop) || 0;
      const up = 16 + Math.max(chrome(), bars.reduce((n, b) => { const x = q(b); return n + (x && getComputedStyle(x).position === "sticky" ? x.offsetHeight : 0); }, tb ? tb.offsetHeight : 0)), low = tabs() + 16;
 /* a phone: the card at the foot when the thing fits above it, else at the head with the thing starting under it */
      if (phone() && !n) plan = !/head/.test(s.seat) && u.height <= innerHeight - up - low - h ? "foot" : "head";
      const top = up + (plan === "head" ? h : 0), bot = low + (plan === "foot" ? h : 0);
      if (u.top < top || u.bottom > innerHeight - bot) {
        const y = e.style, a = y.scrollMarginTop, b = y.scrollMarginBottom; y.scrollMarginTop = Math.max(0, top - pad + r.top - u.top) + "px"; y.scrollMarginBottom = bot + u.bottom - r.bottom + "px";
        e.scrollIntoView({block: u.height > innerHeight - top - bot ? "start" : "nearest", inline: "nearest", behavior: still() ? "auto" : "smooth"});
        y.scrollMarginTop = a; y.scrollMarginBottom = b; await wait(120); await settle(e); if (my !== tok) return;
      }
     } else if (els[0]) els[0].scrollIntoView({block: "nearest"});
     if (n) return place();
     busy = false; nav = null; card.classList.remove("w"); place(); seen = rects().length > 0;
     card.focus({preventScroll: true});
     await wait(600); if (my !== tok || away) return;
    }
  }
  function next(did) { /* did: the reader did what the step asked. Next alone goes past a second beat when the step says skip */
    const s = st(); if (s.end) return end(true);
    let j = i + 1; if (!did && s.do && s.do.skip) while (S[j].sub) j++;
    show(j);
  }
  function back() { let j = i - 1; if (!st().sub) while (j > 0 && S[j].sub) j--; if (j >= 0) show(j); }
  function setAway() { /* the reader wandered off: the tour waits as a small chip, by the companion */
    away = true; root.classList.add("away"); chip.firstChild.textContent = `Back to the tour · ${num(i)} of ${N}`;
    const g = guide(), f = g && g.floor; chip.style.right = (f ? g.right - 4 : 12) + "px"; chip.style.bottom = tabs() + 12 + (f && phone() ? 58 : 0) + "px";
  }
  function down() {
    on = away = busy = false; tok++;
    for (const e of D.querySelectorAll(".tt-at")) e.classList.remove("tt-at");
    if (!root) return;
    root.remove(); card.remove(); clearInterval(tick); watch.disconnect();
    removeEventListener("hashchange", onHash); removeEventListener("keydown", onKey, true); D.removeEventListener("click", onClick, true);
    removeEventListener("scroll", track, true);
    root = docked = null; stamped = -1;
  }
  function putBack(last) { /* the page's own hook: what a step changed (a filter) goes back as the reader had it */
    const u = def.off && def.off(ctx, last);
    if (u && u !== location.hash) { nav = u; history.replaceState(history.state, "", u); dispatchEvent(new HashChangeEvent("hashchange")); }
  }
  function end(finished) { /* Skip, Escape, the chip's cross, or Done: focus goes back where it was */
    if (!on) return;
    if (!finished) mem({s: undefined, off: 1});
    const o = opener; opener = null; down(); putBack(1);
    const f = vis(o) && o !== D.body ? o : q(def.entry) || q("h1");
    if (f) { if (!f.matches(FOCUS)) f.tabIndex = -1; f.focus({preventScroll: f !== o}); }
  }

  /* what the reader does */
  function onHash() {
    if (!on) return;
    if (nav != null && location.hash === nav) { nav = null; return; } /* the tour's own step */
    nav = null; const s = st();
    if (s.end) return end(true);
    if (s.do && s.do.route && s.do.route.test(location.hash)) return next(true);
    if (here(s)) return away ? show(i) : 0; /* still at the step's place: the card stays as it is */
    if (s.sub && here(S[i + 1])) return next(true); /* they closed what the step opened: on to the next */
    let j = i - 1; while (j > 0 && S[j].sub) j--;
    if (j >= 0 && here(S[j])) return show(j); /* the browser's Back */
    tok++; busy = false; putBack(); setAway();
  }
  function onClick(e) {
    const c = on && !away && st().do && st().do.click, my = tok;
    if (c && e.target.closest && e.target.closest(c)) setTimeout(() => my === tok && next(true), 80);
  }
  function onKey(e) {
    const a = D.activeElement, key = e.key, stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (offer) {
      const f = offer.querySelector("button"), o = q(def.entry);
      if (key === "Tab" && f && (e.shiftKey ? a === f : a === o)) { stop(); (e.shiftKey ? o : f).focus(); }
      if (key === "Escape" && offer.contains(a)) { stop(); decline(); }
      return;
    }
    if (!on || e.altKey || e.ctrlKey || e.metaKey) return;
    const typing = a && a.matches("input,textarea,[contenteditable]"), mine = card.contains(a) || a === D.body;
    if (key === "Escape" && !typing && !D.querySelector("dialog:modal") && !(a && a.closest(".tca-panel,.tca-mega,.tca-sheet,.ln-root,[role=dialog]"))) { stop(); return end(); }
    if (away) return;
    if ((key === "Enter" && a === card) || (key === "ArrowRight" && mine)) { stop(); return next(); }
    if (key === "ArrowLeft" && mine) { stop(); return back(); }
    if (key === "Tab" && els[0] && !docked) { /* from the card's last button to the thing it points at, and back */
      const f = [...card.querySelectorAll(FOCUS)].filter(vis), z = f[f.length - 1], to = els[0].matches(FOCUS) ? els[0] : [...els[0].querySelectorAll(FOCUS)].find(vis);
      if (to && (e.shiftKey ? a === to : a === z)) { stop(); (e.shiftKey ? z : to).focus(); }
    }
  }
  function track() {
    if (offer) placeOffer();
    if (!on || busy || away) return;
    const s = st();
    if (dock()) place();
    if (s.at && (!els.length || els.some(e => !vis(e)))) { const f = find(s); if (f.length || els.length) { els = f; ctx.el = els[0] || null; place(); } }
    const z = [innerWidth, innerHeight, card.offsetHeight] + ""; if (size !== z) { size = z; place(); } /* the window or the card changed size */
    paint();
    if (els.length && !docked) { if (rects().length) seen = true; else if (seen) setAway(); }
  }

  /* the one offer, on a first visit: a small note pointing at the page's own way in */
  function propose() {
    const a = q(def.entry), o = def.offer; if (offer || on || !a) return;
    build(); card.remove(); svg.style.display = "none";
    offer = el("section", "tt-card offer w"); offer.setAttribute("role", "status"); root.append(offer);
    setTimeout(() => { if (!offer) return; /* filled a moment later, so a screen reader says it once, politely */
      const p = el("p", "tt-acts"); p.append(btn("Take the tour", "go", () => { shut(); opener = a; start(); }), btn("No thanks", "", decline));
      offer.classList.toggle("still", still()); offer.append(el("p", "", (plain() && o.p) || o.b), p, el("i", "tt-tail")); offer.classList.remove("w"); placeOffer(); }, 150);
    addEventListener("hashchange", leave);
  }
  function placeOffer() { /* above the way in, a tail pointing down at it; under it when there is no room */
    const a = q(def.entry), r = a && a.getBoundingClientRect(), w = offer.offsetWidth, h = offer.offsetHeight;
    if (!r || r.bottom < chrome() || r.top > innerHeight - tabs()) { offer.style.visibility = "hidden"; return; }
    const up = r.top - h - 14 >= chrome() + 6, x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w + 44));
    offer.classList.toggle("up", up); offer.style.cssText = `left:${x}px;top:${up ? r.top - h - 14 : r.bottom + 14}px;--tx:${Math.max(16, Math.min(w - 30, r.left + r.width / 2 - x - 7))}px`;
  }
  function shut() { if (!offer) return; offer.remove(); offer = null; removeEventListener("hashchange", leave); if (!on) down(); }
  function decline() { const f = offer.contains(D.activeElement), a = q(def.entry); mem({off: 1}); shut(); if (f && a) a.focus(); }
  function leave() { setTimeout(() => { if (offer && !def.offer.on(ctx)) decline(); }, 400); } /* they moved on: the offer is not made twice */

  function start(n) { /* n: a step's number from an address (#tour=3); else where the reader left off */
    shut();
    if (on && !away) return;
    opener = opener || D.activeElement; build(); if (def.begin) def.begin(ctx);
    show(entry(n ? Math.min(N, n) - 1 : mem().s || 0));
  }
  /* when nobody asked for the tour: the offer on a first visit, or the quiet chip when a reader left mid-way */
  function idle() {
    if (on || offer || asked) return; const m = mem(), o = def.offer;
    if (m.s != null && !m.off) { build(); on = true; i = entry(m.s); setAway(); }
    else if (m.off == null && m.s == null && o && o.on(ctx)) { asked = true; setTimeout(() => { asked = false; if (o.on(ctx) && mem().off == null) propose(); }, 1400); }
  }
  return {start, idle, end};
}

/* ---------- the Bills tour: the clerk's corner ---------- */
const KEY = "tca.bills.v1", view = () => D.querySelector("#bl .bl-root").dataset.view, at = v => () => view() === v, hash = () => location.hash;
const onBill = () => view() === "bill" && !/&vote=/.test(hash());
const bill = c => "#bill=" + ((/^#bill=([a-z0-9-]+)/.exec(hash()) || [])[1] || c.key || "hr1-119");
const voteHref = c => { const a = [c.el, q(".bl-slip .bl-step-v")].find(e => e && /&vote=/.test(e.hash)); return a ? a.hash : "#bill=hr1-119&vote=H145"; };
/* a measure that became law and passed on a counted vote, from the cards in the list */
function lawCard(c) {
  const M = (window.blData || {}).cards;
  for (const a of D.querySelectorAll("#bl-results .bl-ic-t")) {
    const k = a.hash.slice(6), d = M && M.get(k);
    if (vis(a) && d && d.law && Object.values(d.passage || {}).some(v => v.method === "r")) { c.key = k; return a.closest(".bl-ic"); }
  }
  return null;
}
const BILLS = {
  kicker: "The tour", stamp: "Tour complete", entry: '#bl [href="#tour"]', bars: ["#bl .bl-nav"], dockAfter: ".bl-sheet-h",
  store: {
    get() { try { return (JSON.parse(localStorage.getItem(KEY)) || {}).t || {}; } catch { return {}; } },
    set(t) { try { const o = JSON.parse(localStorage.getItem(KEY)) || {}; o.t = t; localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* the device said no: nothing is kept */ } }
  },
  offer: {on: at("front"), b: "New here? A short tour shows what the board, the catalog and the desk do. It takes about two minutes.", p: "New here? A short tour shows you around. Two minutes."},
  links: [["Open the catalog", "#catalog"], ["See the board", "#board"]],
  /* the catalog as the reader had it: asked of the page when the tour starts, given back when it ends or the reader leaves it (the
     page's "bl:cat" event); a catalog still showing either of the tour's two filters gets the reader's own address back */
  begin(c) { if (!c.cat) { const d = {}; dispatchEvent(new CustomEvent("bl:cat", {detail: d})); c.cat = d.was || "#catalog"; } },
  off(c, last) {
    const o = c.cat, h = hash(); if (!o) return null; if (last) c.cat = null;
    if (view() === "catalog") return [/&s=law\b/, /&f=([^&]*,)?rv\b/].some(r => r.test(h) && !r.test(o)) ? o : null;
    dispatchEvent(new CustomEvent("bl:cat", {detail: {set: o}})); return null;
  },
  steps: [
    {t: "Welcome to the clerk’s corner", route: "#", on: at("front"), get seat() { return innerWidth > innerHeight ? "bl" : ""; }, /* lower left on a wide screen: the board and the plate stay in view */
      b: ["Three things here do three jobs. The board keeps time. The catalog finds a bill. The desk holds one bill and its path.", "This takes about two minutes. You can stop at any step."],
      p: "The board keeps time. The catalog finds a bill. The desk holds one bill. This takes two minutes."},
    {t: "The board keeps time", route: "#", on: at("front"), one: 1, at: {phone: ["#bl-bd .bl-bd-head", "#bl-bd .bl-bd-cols>div"], wide: ["#bl-bd .bl-bd-head", "#bl-bd .bl-bd-cols"]},
      b: "The top line counts the days of this Congress. Coming up lists what each chamber has posted. What moved lists the newest steps on record.",
      p: "Coming up is what is posted. What moved is the newest steps."},
    {t: "The catalog finds a bill", route: "#catalog", on: at("catalog"), at: ["#bl-cat-search", "#bl-open-sheet || #bl-rail"],
      b: () => "Search by number, title, topic or member. " + (q("#bl-open-sheet") ? "Or press Drawers and filters to narrow the list by topic, by status or by how a vote went." : "Or narrow the list: the Topic drawers at the side hold the bills by topic, and the filters under them narrow it further."),
      p: "Search here. Or narrow the list by topic, status or votes."},
    {t: "Open a bill", route: "#catalog&s=law&f=rv", on: () => view() === "catalog" && /s=law/.test(hash()), at: lawCard, do: {say: "Tap the card with the ring.", route: /^#bill=/},
      b: "The tour turned on two filters: Became law, and Has a recorded vote. Each card is one bill. Next opens one for you.",
      p: "Two filters are on. Each card is one bill. Next opens one."},
    {t: "The desk holds one bill", route: bill, on: onBill, home: "#bill=hr1-119", one: 1, do: {say: "Tap a stamp to see what happened that day.", click: ".bl-step-b", skip: 1},
      at: {phone: () => [q(".bl-slip-h"), ...[...D.querySelectorAll(".bl-slip .bl-step")].slice(0, 4)], wide: ".bl-slip"},
      b: "The routing slip is the bill’s path. Each stamp is one step. A dashed stamp is a step still ahead.",
      p: "This is the bill’s path. Each stamp is one step."},
    {sub: 1, t: "What happened that day", route: bill, on: onBill, at: ".bl-step-x:not([hidden]) || .bl-list .hit || .bl-slip-h",
      b: "These are the record’s own words for that step. A step with a recorded vote also shows the count, and how each party voted.",
      p: "This is what the record says about that step."},
    {t: "A recorded vote", route: bill, on: onBill, home: "#bill=hr1-119", at: ".bl-slip .bl-step-v", do: {say: c => `Tap ${c.el ? c.el.textContent : "the vote"} to open it.`, route: /&vote=/},
      b: "When members voted one by one, the count is under the stamp.",
      p: "A count under a stamp is a recorded vote."},
    {sub: 1, t: "The tally", route: voteHref, on: () => view() === "bill" && /&vote=/.test(hash()), home: "#bill=hr1-119&vote=H145", at: "#bl-vote[open] .bl-find || #bl-vote[open] .bl-tally",
      b: "Yes and no, the result, and how each party voted. Under Find your member, type a name or a state to see how those members voted.",
      p: "The count, and how each party voted. Find your member shows one member’s vote."},
    {t: "Follow and Notify me", route: bill, on: onBill, at: ["#bl-desk .bl-acts", '#bl .bl-nav [data-nav="following"]'], do: {say: "Try it: tap Follow. Tap it again to stop."},
      b: "Follow keeps this bill under Following, and marks what is new since you last looked. Notify me turns on alerts while this site is open. Both are kept on this device. Nothing is sent anywhere.",
      p: "Follow keeps this bill under Following. Notify me turns on alerts. Both stay on this device."},
    {t: "The calendar", route: "#calendar", on: at("calendar"), at: {phone: "#bl-page .bl-ctl:nth-of-type(2) || #bl-page .bl-ctl", wide: "#bl-page .bl-two"},
      b: "Each day shows what a chamber did: In session, Pro forma, Called off, Away, or Planned ahead. Tap a day to see when it met and what it voted on.",
      p: "Each day shows what a chamber did. Tap a day to see more."},
    {end: 1, t: "That is the clerk’s corner",
      b: "To see this again, press Take the tour. It is on the Bills front, and at the foot of every Bills page.",
      p: "To see this again, press Take the tour."}
  ]
};
let T = null;
export default function (go) {
  T = T || tour(BILLS);
  if (!go) return T.idle();
  const m = /^#tour=(\d+)/.exec(location.hash);
  if (m || location.hash === "#tour") history.replaceState(history.state, "", location.pathname + location.search + "#");
  T.start(m ? +m[1] : 0);
}
