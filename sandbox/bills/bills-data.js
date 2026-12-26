/* Bills: the data layer. Everything the page shows beyond its first-paint bundle comes through here, read from the
   Congress page's own files beside the sandbox (../../us/data/) and the live files through window.tcaCongress, and
   decoded the way that page decodes them (its list rows, pv, nw, lv, the path steps [kind, lane, date, quick count,
   extras], filedVotes, the topics, statuses, nameHit search and the vote filters). Shapes out are the bundle's own, so the
   page draws a real record exactly as it draws the bundle's. Nothing is fetched until a route needs it; a file that cannot
   be read leaves the bundle in place and a plain sentence (why()). Loaded before the page's script, as window.blData. */
(() => {
const US = "../../us/", W = window;
let P = null, V = "0";                     /* the bundle (the page's DATA), the files' version */
const loads = {}, failed = new Set(), stats = {};

/* ---------- the Congress page's own tables ---------- */
const TOPICS = [
  {id: "money", subs: [["taxes", "Taxes", ["Taxation"]], ["budget", "Budget & the Economy", ["Economics and Public Finance"]], ["finance", "Banking & Finance", ["Finance and Financial Sector"]],
    ["trade", "Business & Trade", ["Commerce", "Foreign Trade and International Finance"]], ["jobs", "Jobs & Workers", ["Labor and Employment"]]]},
  {id: "people", subs: [["health", "Health", ["Health"]], ["education", "Education", ["Education"]], ["housing", "Housing", ["Housing and Community Development"]],
    ["families", "Families & Social Services", ["Families", "Social Welfare"]], ["rights", "Civil Rights", ["Civil Rights and Liberties, Minority Issues"]],
    ["culture", "Arts, Culture & Sports", ["Arts, Culture, Religion", "Sports and Recreation", "Social Sciences and History"]]]},
  {id: "safety", subs: [["crime", "Crime, Courts & Policing", ["Crime and Law Enforcement", "Law"]], ["immigration", "Immigration", ["Immigration"]],
    ["defense", "Defense & Veterans", ["Armed Forces and National Security"]], ["foreign", "Foreign Affairs", ["International Affairs"]], ["disasters", "Disasters & Emergencies", ["Emergency Management"]]]},
  {id: "land", subs: [["energy", "Energy", ["Energy"]], ["environment", "Environment & Public Lands", ["Environmental Protection", "Public Lands and Natural Resources", "Water Resources Development", "Animals"]],
    ["farms", "Farms & Food", ["Agriculture and Food"]], ["transport", "Transportation & Technology", ["Transportation and Public Works", "Science, Technology, Communications"]],
    ["government", "Government & Elections", ["Government Operations and Politics", "Congress"]], ["tribal", "Tribal Nations", ["Native Americans"]]]}];
const TOPIC_OF = {}, SUB_NAME = {}, SUB_PARENT = {};
TOPICS.forEach(g => g.subs.forEach(([id, name, areas]) => { SUB_NAME[id] = name; SUB_PARENT[id] = g.id; areas.forEach(a => { TOPIC_OF[a] = id; }); }));
const topicOf = pa => (pa ? TOPIC_OF[pa] || "other" : "none");
const PC = {hr: ["H.R.", "house-bill", "House"], s: ["S.", "senate-bill", "Senate"], hjres: ["H.J.Res.", "house-joint-resolution", "House"], sjres: ["S.J.Res.", "senate-joint-resolution", "Senate"],
  hconres: ["H.Con.Res.", "house-concurrent-resolution", "House"], sconres: ["S.Con.Res.", "senate-concurrent-resolution", "Senate"], hres: ["H.Res.", "house-resolution", "House"], sres: ["S.Res.", "senate-resolution", "Senate"]};
const TYPE_ORDER = {hr: 0, s: 1, hjres: 2, sjres: 3, hconres: 4, sconres: 5, hres: 6, sres: 7};
const KEY = /^([a-z]+)(\d+)-(\d+)$/;
const keyParts = k => { const m = KEY.exec(k); return m ? [+m[3], TYPE_ORDER[m[1]] ?? 9, +m[2]] : [0, 9, 0]; };
const numberOf = k => { const m = KEY.exec(k || ""); return m && PC[m[1]] ? `${PC[m[1]][0]} ${m[2]}` : k; };
const congressUrl = k => { const m = KEY.exec(k || ""); return m && PC[m[1]] && m[3] === "119" ? `https://www.congress.gov/bill/119th-congress/${PC[m[1]][1]}/${m[2]}` : ""; };
const LANE = {H: "House", S: "Senate", P: "President", T: "The states"};
const PARTY = {D: "Democrats", R: "Republicans", I: "Independents"};
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const METHOD = {r: "Recorded vote", v: "Voice vote", u: "Unanimous consent", d: "Deemed passed by a rule", o: "No tally"};
const STATUS = {law: "Became law", pres: "Waiting on the President", both: "Passed both, not final", house: "Passed the House", senate: "Passed the Senate", adopted: "Adopted",
  vetoed: "Vetoed", failed: "Failed a floor vote", tabled: "Tabled (set aside)", reported: "Reported by committee", committee: "In committee", intro: "Introduced"};
const FLAG = {rv: "rv", up: "up", rated: "rated"};
const SUP = [0, 50, 60, 70, 80, 90, 95, 100];
const fmtDate = s => { if (!s) return ""; const [y, m, d] = s.slice(0, 10).split("-").map(Number); return `${MON[m - 1]} ${d}, ${y}`; };
const pretty = s => String(s || "").replace(/\s*\[.*\]$/, "").replace(/^(Rep|Sen|Del|Res\. Comm|Rescom)\.\s*/, "").replace(/^([^,]+),\s*(.+)$/, "$2 $1");
const seatOf = s => { const m = /\[(.*?)\]$/.exec(s || ""); return m ? m[1] : ""; };
const byParty = s => { const o = {}; for (const m of String(s || "").matchAll(/\b([A-Z]+)\s+(\d+)/g)) o[m[1]] = +m[2]; return o; };
const splitParts = s => { const o = {}; for (const m of String(s || "").matchAll(/\b([A-Z])\s+(\d+)-(\d+)/g)) o[m[1]] = {yes: +m[2], no: +m[3]}; return o; };
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/* One rule for party figures (the record's Senate figures count independents with the Democrats; the member file, each
   member's party that day, separates them): independents apart, so the parties add up to the tally. SI: "date|yeas|nays" ->
   [independents yes, no]. A Senate vote with no entry keeps the record's figure under its true name, "D and I". */
const SI = new Map(), PW = {D: "Democrats", R: "Republicans", I: "Independents", "D and I": "Democrats and independents together"};
function sides(sp, ch, d, y, n) {
  const p = splitParts(sp);
  if ((ch === "S" || ch === "Senate") && p.D && !p.I) {
    const i = SI.get(`${d}|${y}|${n}`);
    if (!i) { p["D and I"] = p.D; delete p.D; } else { p.D = {yes: p.D.yes - i[0], no: p.D.no - i[1]}; if (i[0] || i[1]) p.I = {yes: i[0], no: i[1]}; }
  }
  const o = {}; for (const k of Object.keys(p).sort((a, b) => "DRI".indexOf(a[0]) - "DRI".indexOf(b[0]))) o[k] = p[k]; return o;
}
/* the senators tied and the Vice President decided: the record's own words */
function tieWords(sp, ch, y, n) {
  if (!(ch === "S" || ch === "Senate") || y == null || n == null || !sp) return "";
  let sy = 0, sn = 0; for (const x of Object.values(splitParts(sp))) { sy += x.yes; sn += x.no; }
  if (sy !== sn || !((y === sy + 1 && n === sn) || (y === sy && n === sn + 1))) return "";
  return ` (${sy}-${sn}, Vice President of the United States, voted ${y > sy ? "Yea" : "Nay"})`;
}

/* statusPill: [class, words] */
function statusWords(b) {
  const o = b.outcome || "", st = b.status || "";
  if (o.includes("became law")) return ["law", "Became law"];
  if (o.startsWith("Vetoed") || o.startsWith("Failed")) return ["failed", o.startsWith("Vetoed") ? "Vetoed" : "Failed a floor vote"];
  if (o.startsWith("Tabled")) return ["failed", "Tabled (set aside)"];
  if (o.startsWith("Adopted")) return ["adopted", "Adopted"];
  if (o.includes("passed one chamber")) return ["pending", "Passed " + (st.includes("House") ? "the House" : "the Senate")];
  if (o.includes("passed both")) return ["pending", "Passed both, not final"];
  if (o.includes("awaiting")) return ["pending", "Waiting on the President"];
  return ["intro", st.startsWith("Reported") ? "Reported by committee" : st === "In committee" ? "In committee" : "Introduced"];
}
/* passLine, as plain text */
function passLine(pv) {
  if (!pv) return "";
  const out = [];
  for (const c of ["H", "S"]) {
    const v = pv[c]; if (!v) continue;
    const [m, y, n, sp, d, res] = v, word = /fail|reject|not agreed|not passed/i.test(res || "") ? "rejected it" : "passed it";
    if (m !== "r") { out.push(`${LANE[c]} ${word} by ${{v: "voice vote", u: "unanimous consent", d: "a rule that deemed it passed"}[m] || "a vote with no tally"}, with no one's vote recorded`); continue; }
    const share = y + n ? y / (y + n) * 100 : 0, p = sides(sp, c, d, y, n);
    const each = p.R && (p.D || p["D and I"]) ? ": " + Object.entries(p).map(([k, x]) => `${PW[k]} ${x.yes}–${x.no}`).join(", ") : "";
    out.push(`${LANE[c]} ${word} ${y}–${n} (${share === 100 ? "every vote yes" : Math.round(share) + "% yes"})${each}${tieWords(sp, c, y, n)}`);
  }
  return out.join(" · ");
}
function passageOf(pv) {
  const out = {};
  for (const c of ["H", "S"]) {
    const v = (pv || {})[c]; if (!v) continue;
    const [m, y, n, sp, d, res] = v.concat([null, null, null, null, null, null]).slice(0, 6);
    out[c] = {method: m || "", method_words: METHOD[m] || "No tally", yeas: Number(y || 0), nays: Number(n || 0), parties: m === "r" ? sides(sp, c, d, y, n) : {}, date: d || "", result: (res || "") + (m === "r" && res ? tieWords(sp, c, y, n) : "")};
  }
  return out;
}

/* ---------- the path, as the Congress page tells it (stepsOf, ghostsOf, stepShort, stepSentence, filedVotes) ---------- */
const other = c => (c === "H" ? "S" : "H");
const andList = xs => (xs.length < 2 ? xs[0] || "" : xs.slice(0, -1).join(", ") + (xs.length > 2 ? "," : "") + " and " + xs[xs.length - 1]);
const committeesIn = (b, c) => String(b.committees || "").split(/\s*(?:\|\||;)\s*/).filter(x => x.startsWith(c + "-")).map(x => x.slice(2).replace(/:.*$/, "").trim()).filter((x, i, a) => x && a.indexOf(x) === i);
function journeyOf(b) {
  return b.journey || {at: b.status === "Introduced" ? 0 : 1, o: b.origin === "Senate" ? "S" : "H", am: /^Proposing an amendment to the Constitution/.test(b.title || "") ? 1 : 0, fail: null};
}
function ghosts(b, s) {
  const j = journeyOf(b), o = j.o || (b.origin === "Senate" ? "S" : "H"), K = new Set(s.map(t => t.k)), kind = b.kind || "";
  if (j.fail || K.has("f") || K.has("s") || K.has("u") || K.has("l") || (K.has("v") && !K.has("o"))) return [];
  const G = (k, c) => ({k, c, g: 1});
  if (/Simple resolution/i.test(kind)) return K.has("p") ? [] : [G("p", o)];
  const tail = /Concurrent resolution/i.test(kind) ? [] : j.am ? [G("t", "T")] : K.has("e") ? [G("s", "P")] : [G("e", "P"), G("s", "P")];
  if (K.has("e")) return tail;
  const passed = new Set(s.filter(t => t.k === "p").map(t => t.c)), last = [...s].reverse().find(t => t.k !== "r" && t.k !== "c") || {};
  if (passed.has("H") && passed.has("S")) { const open = (last.k === "p" && last.am) || last.k === "m" || last.k === "x"; return (open ? [G("a", other(last.c))] : []).concat(tail); }
  if (passed.size) return [G("p", passed.has(o) ? other(o) : o)].concat(tail);
  return [G("p", o), G("p", other(o))].concat(tail);
}
function stepsOf(b) {
  let s;
  if (b.path) s = b.path.map(([k, c, d, q, x]) => Object.assign({k, c, d}, q ? {q} : {}, x || {}));
  else { const o = b.origin === "Senate" ? "S" : "H"; s = b.introduced ? [{k: "i", c: o, d: b.introduced}] : []; if (b.status && b.status !== "Introduced") s.push({k: "c", c: o, d: b.referred || b.introduced}); }
  for (const t of s) if (t.k === "c" && !t.cm) t.cm = committeesIn(b, t.c);
  return s.concat(ghosts(b, s));
}
function stepShort(s) {
  if (s.g) return {p: `${LANE[s.c]} vote`, a: `${LANE[s.c]} agrees`, e: "To the President", s: "Law", t: "To the states"}[s.k] || "Next";
  return {i: "Introduced", c: "Committee", r: s.desk ? "Held at the desk" : "Received", p: s.am ? "Passed, changed" : "Passed", f: "Failed", a: "Accepted changes", m: "Changed it again",
    x: s.tbl ? "Set changes aside" : "Disagreed", k: "Final deal adopted", e: "To the President", s: "Signed into law", u: "Law, unsigned", v: s.pocket ? "Pocket veto" : "Vetoed",
    o: s.ok ? "Veto overridden" : "Override failed", l: "Became law"}[s.k] || s.k;
}
function stepSentence(b, s, S) {
  const L = LANE[s.c], O = LANE[other(s.c)] || "", law = s.law ? (String(s.law).startsWith("Private") ? "Private Law " + String(s.law).replace(/^Private /, "") : "Public Law " + s.law) : "";
  if (s.g) return {p: `Not yet: the ${L} has not voted on it.`, a: `Not yet: the ${L} has to accept the ${O}'s changes, or the two chambers have to settle them another way.`,
    e: "Not yet: once both chambers have passed the same text, it goes to the President.",
    t: "Not yet: a constitutional amendment goes to the states once both chambers pass it by two-thirds, and three-quarters of the states must ratify it.",
    s: "Not yet: it becomes law when the President signs it; when the President does not act on it within ten days (Sundays excepted) while Congress is in session; or when Congress overrides a veto."}[s.k] || "Not yet.";
  const i = S.indexOf(s), nxt = S.slice(i + 1).filter(t => !t.g).find(t => t.c === s.c);
  switch (s.k) {
    case "i": return `Introduced in the ${L}${b.sponsor ? ` by ${pretty(b.sponsor.name)}` : ""}.`;
    case "c": { const cm = (s.cm || []).map(x => String(x).replace(/^(House |Senate )?(Select |Special )?Committee on (the )?/, "").replace(/ Committee$/, ""));
      const to = cm.length ? `the ${L}'s ${andList(cm)} ${cm.length > 1 ? "committees" : "Committee"}` : `a ${L} committee`;
      const out = s.d2 ? (s.out === 2 ? ` The committee was discharged on ${fmtDate(s.d2)}, so the bill moved on without its report.` : ` Reported${s.chg ? " with changes" : ""} on ${fmtDate(s.d2)}${s.rp ? " (" + s.rp + ")" : ""}.`)
        : nxt && /[pf]/.test(nxt.k) ? " It went to the floor without a committee report." : " No committee report yet.";
      return `Sent to ${to}.${out}`; }
    case "r": return `Arrived in the ${L}${s.desk ? " and was held at the desk" : ""}.${nxt && /[pf]/.test(nxt.k) ? ` It went to the ${L} floor without going to a committee.` : ""}`;
    case "p": return `Passed the ${L}${s.am ? `, with changes, so it went back to the ${O}` : ""}.`;
    case "f": return `Failed in the ${L}.`;
    case "a": return `The ${L} accepted the ${O}'s changes, so both chambers had passed the same text.`;
    case "m": return `The ${L} accepted the ${O}'s changes with further changes of its own, so it went back to the ${O}.`;
    case "x": return s.tbl ? `The ${L} set the ${O}'s latest changes aside (a motion to table).` : `The ${L} did not accept the ${O}'s changes; the chambers had to settle them another way.`;
    case "k": return `The ${L} adopted the conference report, the version both chambers' negotiators agreed on.`;
    case "e": return "Sent to the President, who has ten days (Sundays excepted) to sign or veto it.";
    case "s": return `Signed by the President${law ? `; it became ${law}` : ""}.`;
    case "u": return `Became law${law ? ` (${law})` : ""} without the President's signature. A bill the President neither signs nor vetoes within ten days (Sundays excepted), while Congress is in session, becomes law.`;
    case "v": return s.pocket ? "Pocket vetoed: Congress had adjourned, so the President's not signing it counted as a veto." : "Vetoed by the President. Congress can override a veto with two-thirds of each chamber.";
    case "o": return `The ${L} voted on overriding the veto, and the override ${s.ok ? "passed" : "failed"}.`;
    case "l": return `Became ${law || "law"}.`;
  }
  return "";
}
const DECISIVE = {p: ["Passage"], f: ["Passage"], a: ["Resolve differences", "Passage"], m: ["Resolve differences"], x: ["Resolve differences"], k: ["Conference report", "Resolve differences"], o: ["Veto override"]};
function filedVotes(S, votes) {
  const out = S.map(() => []), main = new Set(), used = new Set(), lane = v => String(v.chamber || "").charAt(0);
  S.forEach((s, i) => {
    if (s.g || !DECISIVE[s.k]) return;
    const v = votes.find(v => !used.has(v.vote_id) && lane(v) === s.c && (s.r ? String(v.roll) === String(s.r) : v.date === s.d && DECISIVE[s.k].includes(v.category)));
    if (v) { out[i].push(v); main.add(i); used.add(v.vote_id); }
  });
  for (const v of votes.slice().sort((a, c) => cmp(a.date || "", c.date || ""))) {
    if (used.has(v.vote_id)) continue;
    let home = S.findIndex(s => !s.g && s.c === lane(v) && DECISIVE[s.k] && (s.d || "") >= (v.date || ""));
    if (home < 0) for (let i = S.length - 1; i >= 0; i--) if (!S[i].g && S[i].c === lane(v) && DECISIVE[S[i].k]) { home = i; break; }
    if (home >= 0) { out[home].push(v); used.add(v.vote_id); }
  }
  return [out, main, votes.filter(v => !used.has(v.vote_id))];
}
const voteOut = v => ({id: v.vote_id, chamber: v.chamber ?? null, date: v.date ?? null, question: v.category ?? null,
  result: v.result ? v.result + tieWords(v.split, v.chamber, v.yeas, v.nays) : v.result ?? null, method: v.method ?? null, roll: v.roll ?? null,
  yeas: v.yeas ?? null, nays: v.nays ?? null, parties: sides(v.split, v.chamber, v.date, v.yeas, v.nays), official: v.url || "", on_map: !!v.map, map_route: v.map ? "#vote=" + v.vote_id.replace(/\|/g, "_") : ""});
function pathOut(b) {
  const S = stepsOf(b), [F, main, rest] = filedVotes(S, b.votes || []);
  const steps = S.map((s, i) => {
    const vs = F[i], v = vs[0];
    const roll = main.has(i) && v && v.yeas != null ? {number: v.roll ?? null, chamber: v.chamber ?? null, yeas: v.yeas, nays: v.nays ?? null, parties: sides(v.split, v.chamber, v.date, v.yeas, v.nays), official: v.url || ""} : null;
    return {kind: s.k, lane: s.c, lane_name: LANE[s.c], date: s.d || "", date_end: s.d2 || "", short: stepShort(s), words: stepSentence(b, s, S), how: s.q || "", roll, ahead: !!s.g,
      bad: s.k === "f" || s.k === "v" || (s.k === "o" && !s.ok), committees: s.cm || [], report: s.rp || "", law: s.law || "", votes: vs.map(voteOut), deciding_vote_first: main.has(i)};
  });
  return [steps, rest.map(voteOut)];
}

/* ---------- a measure's card and its full record, in the bundle's shapes ---------- */
const UP = new Set(), SCHED = new Set();      /* measures the chambers have posted as coming up; the House's posted week */
function cardOf(b) {
  const [cls, words] = statusWords(b), sp = b.sponsor || null, nick = b.nick || {}, pv = b.pv || {}, nw = b.nw || {}, t = topicOf(b.policy_area), la = b.latest_action || "";
  const lead = nick.lead ? nick.name : b.short_title || b.title;
  return {key: b.key, number: b.id || numberOf(b.key), title: b.title || "", name: lead || "", short_name: b.short_title && b.short_title !== b.title ? b.short_title : "",
    nickname: nick.name || "", topic: t, topic_name: SUB_NAME[t] || (t === "none" ? "Not labelled yet" : "Other"), topic_group: SUB_PARENT[t] || "", policy_area: b.policy_area || "",
    status: words, status_class: cls, status_record: b.status || "", law: b.law || "",
    sponsor: sp && Object.keys(sp).length ? {id: sp.id || "", name: pretty(sp.name || ""), party: sp.party || "", state: sp.state || "", seat: seatOf(sp.name || "")} : null,
    introduced: b.introduced || "", latest: {date: b.latest_action_date || "", words: la.length <= 90 ? la : la.slice(0, 88).replace(/\s+\S*$/, "") + "…"},
    vote_line: passLine(pv), passage: passageOf(pv), latest_floor_vote: b.lv || "",
    cosponsors: {total: (b.cosponsors || {}).total || 0, by_party: byParty((b.cosponsors || {}).by_party), both_parties: !!b.bipartisan},
    flags: {law: !!b.law, vetoed: (b.outcome || "").startsWith("Vetoed"), recorded_vote: Object.values(pv).some(v => v[0] === "r") || (!!b.nvotes && !b._lite),
      coming_up: UP.has(b.key) || SCHED.has(b.key) || !!(nw.clo || nw.ready), rated: !!(b.ratings && Object.keys(b.ratings).some(a => a !== "backing"))},
    route: "#bill=" + b.key, official: congressUrl(b.key)};
}
const AXES = {income: "Who gains, by income", households_business: "Households vs. businesses", backing: "Who backed it", plain_language: "In plain words", timing: "When it hits", rights: "Your rights"};
function raterWords(who) {
  if (!who) return "Who made this rating was not recorded.";
  if (who.startsWith("computed:")) return "Worked out from the roll calls, by arithmetic. Nobody judged it.";
  if (who.startsWith("model:")) return "Made by an AI model in an automated run. Not yet reviewed by a person.";
  return "Applied by hand from the published rubric" + (/claude/i.test(who) ? " by Claude, an AI model made by Anthropic," : "") + " as a preview. Not yet reviewed by a person.";
}
function ratingsOut(r) {
  if (!r || !Object.keys(r).length) return null;
  const out = {};
  for (const [ax, x] of Object.entries(r)) out[ax] = {axis_name: AXES[ax] || ax, position: x.position ?? null, low: x.low ?? null, high: x.high ?? null, position2: x.position2 ?? null,
    label: (x.flags || {}).label || "", grade: x.grade ?? null, confidence: x.confidence ?? null, justification: (x.justification || "").slice(0, 600), magnitude: x.magnitude ?? null,
    sources: (x.sources || []).slice(0, 4), plain: x.plain && (typeof x.plain !== "object" || Object.keys(x.plain).length) ? x.plain : null, rater: x.rater || "", rater_words: raterWords(x.rater || ""), rated_at: String(x.rated_at || "").slice(0, 10), rubric: x.version || ""};
  return out;
}
const NW = {rp: "First approved by a committee", fl: "First on the House or Senate floor", cal: "Latest calendar placement", ready: "On a calendar with no floor action since", clo: "Senate cloture motion filed, no cloture vote since"};
const SUMMARY_CUT = 900;      /* the Congress page's files carry a summary's first 900 characters */
function summaryOf(b) {
  let t = b.summary || "";
  if (!t) return null;
  const cut = t.length >= SUMMARY_CUT;
  if (cut) { const end = Math.max(t.lastIndexOf(". "), t.lastIndexOf(".\n")); t = (end > SUMMARY_CUT / 2 ? t.slice(0, end + 1) : t.replace(/\s+\S*$/, "")) + " …"; }
  return {text: t, full_length: cut ? t.length + 1 : t.length, version: b.summary_desc || "", date: b.summary_date || "", by: "Congressional Research Service, Library of Congress"};
}
function fullOf(b, alerts, items) {
  const c = cardOf(b), [path, otherVotes] = pathOut(b), nw = b.nw || {}, home = congressUrl(b.key);
  const links = {congress_gov: home};
  if (home) Object.assign(links, {text: home + "/text", all_actions: home + "/all-actions", cosponsors: home + "/cosponsors", committees: home + "/committees"});
  if ((b.links || {}).pdf) links.latest_text_pdf = b.links.pdf;
  return {key: b.key, number: c.number, name: c.name, official_title: b.title || "", short_name: c.short_name, nickname: c.nickname, kind: b.kind || "", origin: b.origin || "",
    introduced: b.introduced || "", status: c.status, status_class: c.status_class, status_record: b.status || "", law: b.law || "", topic: c.topic, topic_name: c.topic_name,
    policy_area: b.policy_area || "", subjects: b.subjects || [], committees: b.committees || "", sponsor: c.sponsor, cosponsors: c.cosponsors, summary: summaryOf(b),
    latest: c.latest, vote_line: c.vote_line, journey_note: (b.journey || {}).note || "", path, other_votes: otherVotes, ratings: ratingsOut(b.ratings), rating_label: b.review || "",
    whats_new: Object.entries(nw).filter(([k]) => NW[k]).map(([k, v]) => ({what: NW[k], date: typeof v === "string" ? v : v[v.length - 1], detail: Array.isArray(v) ? v : ""})),
    alerts, coming_up: items.filter(i => (i.b || []).includes(b.key)).map(i => ({chamber: i.ch, when: i.at || i.day, what: i.cm || i.ti, room: i.room || "", official: i.src || ""})),
    links, route: "#bill=" + b.key};
}

/* ---------- the files ---------- */
function get(name) {
  if (loads[name]) return loads[name];
  const t0 = performance.now();
  return loads[name] = fetch(`${US}data/${name}.json?v=${V}`, {credentials: "same-origin"}).then(r => { if (!r.ok) throw new Error(r.status === 404 ? "gone" : "http"); return r.json(); })
    .then(d => { failed.delete(name); stats[name] = Math.round(performance.now() - t0); return d; })
    .catch(e => { delete loads[name]; failed.add(name); if (e.message === "gone") failed.add("gone:" + name); throw e; });
}
const api = () => W.tcaCongress || null;
const within = (p, ms, dflt) => Promise.race([Promise.resolve(p).catch(() => dflt), new Promise(r => setTimeout(() => r(dflt), ms))]);
const liveAlerts = () => { const a = api(); return a ? within(a.alerts("all"), 5000, []) : Promise.resolve([]); };
const liveItems = () => { const a = api(); return a ? within(a.items(), 4000, null) : Promise.resolve(null); };
/* An alert's words, as the site's own module writes them, with two things made to match this page: a Senate vote's party
   figures under the rule above, and any time stated in Eastern (the module states a time in the reader's own zone). */
const ETZ = {timeZone: "America/New_York", timeZoneName: "short"};
function texts(x) {
  const a = api(), q = /^(\d+)\s*[–-]\s*(\d+)/.exec(x.q || "");
  const y = x.ps && x.ch === "S" && q && !/\bI\s+\d/.test(x.ps) ? Object.assign({}, x, {ps: Object.entries(sides(x.ps, "S", x.dt, +q[1], +q[2])).map(([k, v]) => `${k} ${v.yes}-${v.no}`).join(", ")}) : x;
  const tt = a.texts(y), at = [];
  (function walk(o, depth) { if (o && typeof o === "object" && depth < 4) for (const v of Object.values(o)) if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d/.test(v)) at.push(v); else walk(v, depth + 1); })(x, 0);
  if (!at.length || typeof a.when !== "function") return tt;
  const lang = document.documentElement.lang || undefined;
  const swap = s => at.reduce((s, iso) => {
    const d = new Date(iso); if (isNaN(d)) return s;
    let f = "", t = ""; try { f = a.when(iso); t = a.when(iso, "time"); } catch { return s; }
    const F = new Intl.DateTimeFormat(lang, {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...ETZ}).format(d), T = new Intl.DateTimeFormat(lang, {hour: "numeric", minute: "2-digit", ...ETZ}).format(d);
    if (f) s = s.split(f).join(F);
    return t ? s.split(t).join(T) : s;
  }, s);
  return tt.map(s => (typeof s === "string" ? swap(s) : s));
}
const ping = what => dispatchEvent(new CustomEvent("bl:data", {detail: {what}}));

/* every measure: the full records' list, then the introduced-only rows, expanded as the Congress page expands them */
const R = new Map();          /* key -> the record, as the Congress page holds it */
let ORDER = [], sorted = {}, have = "none";      /* have: none, full (the full records), all (every measure) */
let FULLKEYS = null;
const MEMBER = {};
function addRecords(list) { for (const b of list) { if (!R.has(b.key)) ORDER.push(b); R.set(b.key, Object.assign(R.get(b.key) || {}, b)); } sorted = {}; }
const got = {full: false, lite: false};
const setHave = () => { have = got.full && got.lite ? "all" : got.full ? "full" : got.lite ? "lite" : "none"; };
function lists() {
  if (loads._lists) return loads._lists;
  const t0 = performance.now();
  const full = got.full ? Promise.resolve() : get("bills-list").then(B => { addRecords(B.bills || []); got.full = true; setHave(); stats.full_ready = Math.round(performance.now() - t0); ping("lists"); });
  const rest = got.lite ? Promise.resolve() : Promise.all([members(), get("lite"), full.catch(() => null)]).then(([, L]) => {
    const Dc = L.dict, rows = L.rows.map(r => liteRow(r, Dc));
    addRecords(rows); got.lite = true; setHave();
    stats.all_ready = Math.round(performance.now() - t0); ping("lists");
  });
  return loads._lists = Promise.allSettled([full, rest]).then(x => { if (x.some(y => y.status === "rejected")) { delete loads._lists; } });
}
/* an introduced-only row, expanded as the Congress page expands it */
function liteRow(r, Dc) {
  const [key, title, sp, ct, cp, bip, pol, subj, stc, intro, lad, la, lens, summ, cmt, ref] = r, m = KEY.exec(key) || [key, "", "", "0"], T = PC[m[1]] || [m[1].toUpperCase(), "", "House"], s = MEMBER[sp];
  return {key, id: `${T[0]} ${m[2]}`, congress: m[3], title, short_title: "", kind: "", introduced: intro, origin: T[2], sponsor: s ? {id: sp, name: s.name, party: s.party, state: s.state} : null,
    cosponsors: {total: ct, by_party: cp}, bipartisan: !!bip, policy_area: Dc.policy[pol] || "", subjects: subj.map(i => Dc.subject[i]), committees: Dc.committee[cmt] || "",
    status: Dc.status[stc] || "", outcome: "Pending", law: "", latest_action_date: lad, latest_action: Dc.action[la] || "", lens: lens.map(i => Dc.lens[i]), summary: summ,
    referred: ref || "", votes: [], pv: null, nw: null, lv: "", path: null, nick: null, ratings: null, _lite: 1};
}
let membersP = null;
function members() {
  return membersP || (membersP = get("members").then(M => { for (const m of M.members || []) MEMBER[m.id] = m; return M; }).catch(e => { membersP = null; throw e; }));
}
const isFull = k => (FULLKEYS ? FULLKEYS.has(k) : R.has(k) ? !R.get(k)._lite : null);

/* ---------- finding: the Congress page's rule (every word, any order; a measure whose number or name holds them first) ---------- */
let rowsOfPack = null;
function rowOf(b) {
  if (b._r) return b._r;
  const [, sw] = statusWords(b), t = topicOf(b.policy_area);
  return b._r = {k: b.key, t, g: SUB_PARENT[t] || "", sw, lv: b.lv || "", lad: b.latest_action_date || "", pv: b.pv || null, nw: b.nw || {},
    rv: Object.values(b.pv || {}).some(v => v[0] === "r") || (!!b.nvotes && !b._lite), rated: !!(b.ratings && Object.keys(b.ratings).some(a => a !== "backing")),
    hay: () => b._h || (b._h = [b.id, (b.id || "").replace(/[.\s]/g, ""), b.key, b.title, b.short_title, b.nick ? b.nick.name : "", b.policy_area, SUB_NAME[t] || "", (b.subjects || []).join(" "),
      b.sponsor ? b.sponsor.name : "", b.law ? "p.l. " + b.law : "", b.summary].join(" ").toLowerCase()),
    name: () => [b.id, (b.id || "").replace(/[.\s]/g, ""), b.title, b.short_title, b.nick ? b.nick.name : ""].join(" ").toLowerCase(), id: (b.id || "").toLowerCase()};
}
function packRow(c) {
  const pv = {};
  for (const [ch, v] of Object.entries(c.passage || {})) pv[ch] = [v.method, v.yeas, v.nays, Object.entries(v.parties || {}).map(([p, x]) => `${p} ${x.yes}-${x.no}`).join(", "), v.date, v.result];
  return {k: c.key, t: c.topic, g: c.topic_group, sw: c.status, lv: c.latest_floor_vote || "", lad: (c.latest || {}).date || "", pv, nw: {}, rv: !!c.flags.recorded_vote, rated: !!c.flags.rated,
    up0: !!c.flags.coming_up, hay: () => c._h || (c._h = [c.number, c.number.replace(/[.\s]/g, ""), c.key, c.title, c.name, c.short_name, c.nickname, c.policy_area, c.topic_name, c.sponsor && c.sponsor.name].join(" ").toLowerCase()),
    name: () => [c.number, c.number.replace(/[.\s]/g, ""), c.title, c.name, c.nickname].join(" ").toLowerCase(), id: c.number.toLowerCase()};
}
const SORTS = {voted: (a, b) => cmp(b.lv, a.lv) || cmp(b.lad, a.lad), recent: (a, b) => cmp(b.lad, a.lad),
  number: (a, b) => { const x = keyParts(a.k), y = keyParts(b.k); return y[0] - x[0] || x[1] - y[1] || x[2] - y[2]; }};
function rows(sort) {
  const real = have !== "none";
  const key = (real ? "r" : "p") + sort;
  if (sorted[key]) return sorted[key];
  const base = real ? ORDER.map(rowOf) : (rowsOfPack || (rowsOfPack = (P.cards || []).map(packRow)));
  return sorted[key] = base.slice().sort(SORTS[sort] || SORTS.voted);
}
function voteOK(r, S) {
  const pv = r.pv || {}, vs = (S.ch ? [S.ch] : ["H", "S"]).filter(c => pv[c]).map(c => pv[c]);
  if (!S.sup && !S.vk) return !S.ch || vs.length > 0;
  const min = SUP[S.sup] || 0;
  return vs.some(([m, y, n, sp]) => {
    if (S.vk === "voice") return m !== "r";
    if (m !== "r") return false;
    const all = y + n, share = all ? y / all * 100 : null;
    if (share == null || (min === 100 ? n !== 0 : share < min)) return false;
    const p = splitParts(sp), two = !!(p.D && p.R);
    return S.vk === "party" ? two && (p.D.yes > p.D.no) !== (p.R.yes > p.R.no) : S.vk === "close" ? Math.abs(y - n) / all * 100 <= 10 : S.vk === "both" ? two && p.D.yes > p.D.no && p.R.yes > p.R.no : true;
  });
}
function list(S, mine) {
  const t0 = performance.now(), words = (S.q || "").toLowerCase().split(/\s+/).filter(Boolean), q = words.join(" "), st = S.s && STATUS[S.s], fl = [...(S.f || [])].map(f => FLAG[f]).filter(Boolean);
  const up = r => (r.up0 || UP.has(r.k) || SCHED.has(r.k) || !!(r.nw.clo || r.nw.ready));
  const out = rows(S.sort).filter(r => (!S.t || r.t === S.t) && (!S.g || r.g === S.g) && (!st || r.sw === st) && (!mine || mine.has(r.k))
    && fl.every(f => (f === "up" ? up(r) : r[f])) && voteOK(r, S) && words.every(w => r.hay().includes(w)));
  let keys;
  if (words.length) {
    const rank = r => (r.id === q || r.id.replace(/[.\s]/g, "") === q.replace(/[.\s]/g, "") ? 2 : words.every(w => r.name().includes(w)) ? 1 : 0), B = [[], [], []];
    for (const r of out) B[2 - rank(r)].push(r.k);
    keys = B[0].concat(B[1], B[2]);
  } else keys = out.map(r => r.k);
  stats.filter_ms = Math.round((performance.now() - t0) * 10) / 10; stats.filter_n = have === "none" ? (P.cards || []).length : ORDER.length;
  return keys;
}

/* ---------- the cards and full records the page asks for by key ---------- */
const CARD = new Map(), FULL = new Map(), REAL = new Set();
const cards = {
  get(k) { if (CARD.has(k)) return CARD.get(k); const b = R.get(k); if (!b) return undefined; const c = cardOf(b); CARD.set(k, c); return c; },
  has(k) { return CARD.has(k) || R.has(k); },
  set(k, c) { CARD.set(k, c); return this; }
};
const full = {get: k => FULL.get(k), has: k => FULL.has(k), set(k, b) { FULL.set(k, b); return this; }, delete: k => FULL.delete(k)};
const billFile = k => get("bill/" + encodeURIComponent(k));
function makeFull(k, d) {
  const b = Object.assign({}, R.get(k) || {}, d);
  if (b.nvotes == null) b.nvotes = (b.votes || []).length;
  return Promise.all([liveAlerts(), liveItems()]).then(([A, I]) => {
    const mine = (A || []).filter(x => x.b === k).sort((x, y) => (y.n || 0) - (x.n || 0)).slice(0, 8).map(x => {
      let tt = ["", ""]; try { tt = texts(x); } catch { /* no words */ } return {n: x.n, when: x.dt || "", title: tt[0], sentence: tt[1]};
    });
    const items = I || (P.coming.posted || []).map(p => ({ch: p.chamber, at: p.when, cm: p.committee, ti: p.title, room: p.room, src: p.official, b: p.bills}));
    const f = fullOf(b, mine, items); FULL.set(k, f); REAL.add(k); CARD.set(k, cardOf(b)); return f;
  });
}
function needBill(k) {
  const f = isFull(k);
  if (f === false) {        /* introduced only: the short desk, from its row alone (the full records' list is not needed for it) */
    if (!REAL.has(k)) FULL.delete(k); if (CARD.has(k)) return null;
    return Promise.all([members(), get("lite")]).then(([, L]) => { const r = got.lite ? null : L.rows.find(x => x[0] === k); if (r) CARD.set(k, cardOf(liteRow(r, L.dict))); else return lists(); }).catch(() => lists());
  }
  if (REAL.has(k)) return null;
  return billFile(k).then(d => makeFull(k, d)).catch(() => (f === null && failed.has("gone:bill/" + encodeURIComponent(k)) ? (FULL.delete(k), lists()) : null));
}
function needCards(keys) {
  const want = keys.filter(k => KEY.test(k) && !CARD.has(k) && !R.has(k));
  if (!want.length) return null;
  if (want.some(k => isFull(k) === false) || want.length > 12) return lists();
  return Promise.all(want.map(k => billFile(k).then(d => makeFull(k, d)).catch(() => null)));
}

/* ---------- a recorded vote, every member; a member's votes ---------- */
let VOTES = null;
function votes() {
  if (VOTES) return Promise.resolve(VOTES);
  return Promise.all([get("votes"), members()]).then(([Vf, M]) => {
    const L = M.legislators || {}, byId = {}, bySite = {};
    for (const vm of Vf.vote_meta || []) { byId[vm.vote_id] = vm; bySite[siteId(vm)] = vm; }
    const C = (Vf.mv || {}).S;
    if (C) for (const vm of Vf.vote_meta || []) {
      const k = `${vm.date}|${vm.yeas}|${vm.nays}`, s = vm.chamber === "Senate" && C.votes[vm.vote_id]; if (!s || SI.has(k) || vm.yeas == null) continue;
      const po = vm.po || {}, i = [0, 0];
      for (let j = 0; j < s.length; j++) if ((s[j] === "Y" || s[j] === "N") && (po[String(j)] || (L[C.ids[j]] || {}).p) === "I") i[s[j] === "Y" ? 0 : 1]++;
      SI.set(k, i);
    }
    return VOTES = {V: Vf, L, byId, bySite};
  });
}
const siteId = vm => `${vm.bill_key}_${vm.chamber[0]}_${vm.date}_${vm.roll}`;
const POSN = {Y: "Yes", N: "No", P: "Present", X: "Not voting"};
function rollOut(vm) {
  const {V: Vf, L} = VOTES, C = Vf.mv[vm.chamber === "Senate" ? "S" : "H"], s = C.votes[vm.vote_id] || "", po = vm.po || {}, house = vm.chamber === "House", ms = [], parties = {};
  for (let i = 0; i < s.length; i++) {
    const pos = s[i]; if (pos === ".") continue;
    const id = C.ids[i], r = L[id] || {}, p = po[String(i)] || r.p || "";
    const t = parties[p] || (parties[p] = {yes: 0, no: 0, present: 0, not_voting: 0});
    t[{Y: "yes", N: "no", P: "present"}[pos] || "not_voting"]++;
    const m = {name: r.n || "", party: p, state: r.st || "", id};
    if (house) m.district = !r.d ? "at large" : String(r.d);
    m.position = POSN[pos] || pos; ms.push(m);
  }
  const dn = m => (/^\d+$/.test(m.district || "") ? +m.district : 0);
  ms.sort((a, b) => cmp(a.state, b.state) || dn(a) - dn(b) || cmp(a.name, b.name));
  const sid = siteId(vm), sum = x => Object.values(parties).reduce((n, t) => n + t[x], 0), P2 = {};
  for (const p of Object.keys(parties).sort(cmp)) P2[PARTY[p] || p] = parties[p];
  return {chamber: vm.chamber, number: vm.roll, date: vm.date, measure: vm.bill, measure_key: vm.bill_key, measure_name: vm.title || "", question: vm.category, result: (vm.result || "") + tieWords(vm.split, vm.chamber, vm.yeas, vm.nays),
    totals: {yes: vm.yeas, no: vm.nays, present: sum("present"), not_voting: sum("not_voting")}, parties: P2,
    member_columns: house ? ["name", "party", "state", "district", "position", "id"] : ["name", "party", "state", "position", "id"],
    members: ms.map(m => [m.name, m.party, m.state].concat(house ? [m.district] : [], [m.position, m.id])),
    official: vm.url || "", site_page: "/dev/us/#vote=" + sid, share_page: "/dev/us/v/" + sid + ".html"};
}
function putVote(v) {
  const id = v.site_page.split("vote=")[1], at = (P.votes || (P.votes = [])).findIndex(x => (x.site_page || "").split("vote=")[1] === id);
  if (at >= 0) P.votes[at] = v; else P.votes.push(v);
  return v;
}
function needVote(id) {
  if ((P.votes || []).some(x => x.member_columns && x.member_columns.includes("id") && x.site_page.split("vote=")[1] === id)) return null;
  return votes().then(() => { const vm = VOTES.bySite[id]; if (vm) putVote(rollOut(vm)); }).catch(() => null);
}
function needBillVotes(k) {
  return votes().then(() => { for (const vm of VOTES.V.vote_meta || []) if (vm.bill_key === k && !(P.votes || []).some(x => x.member_columns.includes("id") && x.site_page.split("vote=")[1] === siteId(vm))) putVote(rollOut(vm)); }).catch(() => null);
}
const majority = t => (t.yes > t.no ? "Yes" : t.no > t.yes ? "No" : "Tied");
function memberOut(mid, mfile) {
  const {V: Vf, L} = VOTES, r = L[mid], C = Vf.mv[r.ch === "House" ? "H" : "S"], i = C.ids.indexOf(mid), out = [];
  const rowsV = (Vf.vote_meta || []).filter(vm => vm.chamber === r.ch && vm.vote_id in C.votes).sort((a, b) => cmp(b.date, a.date) || (b.roll || 0) - (a.roll || 0));
  for (const vm of rowsV) {
    const pos = i < 0 ? "." : C.votes[vm.vote_id][i]; if (pos === "." || pos == null) continue;
    const maj = {}; for (const [p, t] of Object.entries(sides(vm.split, vm.chamber, vm.date, vm.yeas, vm.nays))) maj[PARTY[p] || p] = majority(t);
    out.push({date: vm.date, measure: vm.bill, measure_key: vm.bill_key, measure_name: vm.title || "", question: vm.category, position: POSN[pos] || pos,
      result: (vm.result || "") + tieWords(vm.split, vm.chamber, vm.yeas, vm.nays),
      yes: vm.yeas, no: vm.nays, party_majorities: maj, site_page: "/dev/us/#vote=" + siteId(vm), official: vm.url || ""});
  }
  const sv = (mfile || {}).service || {};
  return {id: mid, name: r.n, party: PARTY[r.p] || r.p, state: r.st, district: r.ch === "House" ? (!r.d ? "at large" : String(r.d)) : "", chamber: r.ch, service_began: r.f || "",
    terms: sv.terms ?? null, route: "#member=" + mid, site_page: "/dev/us/#member=" + mid, votes_newest: out, cards_sponsored: null, full_records_sponsored: null};
}
function needMember(id) {
  if (P.member && P.member.id === id && P.member.cards_sponsored === null) return null;
  return Promise.all([votes(), get("member/" + encodeURIComponent(id)).catch(() => ({}))]).then(([, mf]) => { if (VOTES.L[id]) P.member = memberOut(id, mf); }).catch(() => null);
}
function sponsored(id) {
  return lists().then(() => ORDER.filter(b => (b.sponsor || {}).id === id).sort((a, b) => cmp(b.latest_action_date || "", a.latest_action_date || "") || cmp(a.key, b.key)).map(b => b.key));
}

/* ---------- the calendar of Congress, every day of it (the packer's reading, from the first day on) ---------- */
const CHN = {h: "House", s: "Senate"}, CAL_KIND = {full: "full", proforma: "pro forma", brief: "brief"}, CAL_AHEAD = {session: "planned ahead: in session", proforma: "planned ahead: pro forma"};
const CAL_CANNOT = ["Why a day went as it did. The page shows the calendar, the Record and anything the chamber or its leaders posted, and stops there.",
  "What members did away from the floor: committee meetings, hearings and work in their states and districts are not in these days or hours.",
  "The Senate's schedule does not say which weekdays it will meet, and the Senate seldom meets on a Friday. A Friday without a meeting in a week the Senate met is shown as no session, not as called off."];
function calKind(c) {
  if (c.p === "off") return "called off" + (c.k ? "; a " + (CAL_KIND[c.k] || c.k) + " session was held" : "");
  if (c.k) return CAL_KIND[c.k] || c.k;
  if (c.p === "away") return "away";
  if (c.p === "ahead") return CAL_AHEAD[c.pw] || "planned ahead: away";
  return "";
}
/* Python's round(x, n): to the nearest, an exact tie to the even digit */
function pyRound(x, n) {
  const s = x.toFixed(80), dot = s.indexOf("."), rest = s.slice(dot + 1 + n);
  if (/^50*$/.test(rest)) { const lo = Number(s.slice(0, dot + 1 + n)), last = +s.charAt(dot + n); return last % 2 ? Number((lo + Math.sign(x) * 10 ** -n).toFixed(n)) : lo; }
  return Number(x.toFixed(n));
}
function totals(cal) {
  const out = {};
  for (const ch of "hs") {
    const t = {full: 0, pf: 0, brief: 0, off: 0, away: 0, min: 0, nmin: 0, vd: 0, rv: 0};
    for (const [iso, day] of Object.entries(cal.days)) {
      if (iso > cal.through) continue;
      const c = day[ch] || {}, k = c.k;
      if (k) { t[k === "full" ? "full" : k === "proforma" ? "pf" : "brief"]++; const m = c.m || 0; t.min += m; t.nmin += Math.max(0, m - (c.rm || 0)); }
      if (c.p === "off") t.off++; else if (c.p === "away") t.away++;
      const nv = ((cal.votes || {})[iso] || {})[ch] || 0; if (nv) { t.vd++; t.rv += nv; }
    }
    out[ch] = t;
  }
  const tiles = {};
  for (const ch of "hs") { const x = out[ch]; tiles[CHN[ch]] = {days_in_session: {full: x.full, pro_forma: x.pf, brief: x.brief}, planned_days_called_off: x.off, weekdays_away_as_scheduled: x.away,
    hours_on_the_floor: pyRound(x.nmin / 60, 1), hours_with_recesses: pyRound(x.min / 60, 1), days_with_recorded_votes: x.vd, recorded_votes: x.rv, votes_per_full_day: x.full ? pyRound(x.rv / x.full, 2) : null}; }
  tiles.through = cal.through; tiles.route = "#calendar";
  return tiles;
}
function calendarOut(cal) {
  const days = cal.days || {}, vts = cal.votes || {}, months = {}, spans = [], posted = [], run = {}, summary = {};
  let nPosted = 0;
  for (const iso of Object.keys(days).sort()) {
    for (const ch of ["h", "s"]) {
      const c = days[iso][ch]; if (!c || typeof c !== "object") continue;
      const kind = calKind(c), nv = (vts[iso] || {})[ch] || 0, N = CHN[ch];
      nPosted += (c.an || []).length;
      const mo = summary[iso.slice(0, 7)] || (summary[iso.slice(0, 7)] = {House: null, Senate: null});
      const t = mo[N] || (mo[N] = {full: 0, pro_forma: 0, brief: 0, called_off: 0, away: 0, planned_ahead: 0, minutes: 0, minutes_without_recesses: 0, recorded_votes: 0, days_with_recorded_votes: 0});
      if (iso > (cal.through || "")) t.planned_ahead += c.p === "ahead" ? 1 : 0;
      else {
        if (c.k) { t[{full: "full", proforma: "pro_forma"}[c.k] || "brief"]++; t.minutes += c.m || 0; t.minutes_without_recesses += Math.max(0, (c.m || 0) - (c.rm || 0)); }
        if (c.p === "off" || c.p === "away") t[c.p === "off" ? "called_off" : "away"]++;
        t.recorded_votes += nv; t.days_with_recorded_votes += nv ? 1 : 0;
      }
      for (const a of c.an || []) posted.push({date: iso, chamber: N, words: a.w || "", by: a.by || "", posted: a.on || "", url: a.u || ""});
      if (kind === "away" && !nv) {
        const r = run[ch];
        if (r && r.label === (c.pl || "")) { r.to = iso; r.weekdays++; } else { run[ch] = {chamber: N, from: iso, to: iso, weekdays: 1, label: c.pl || ""}; spans.push(run[ch]); }
        continue;
      }
      delete run[ch];
      if (!kind && !nv) continue;
      const row = {date: iso, kind: kind || "no session"};
      if (c.pl && (kind.startsWith("called off") || kind.startsWith("planned"))) row.plan = c.pl;
      if (c.cv) { row.convened = c.cv; row.adjourned = c.ad || ""; }
      if (c.m != null) { row.minutes = c.m; row.minutes_without_recesses = Math.max(0, c.m - (c.rm || 0)); }
      if (nv) row.recorded_votes = nv;
      if (c.q && [...c.q].length <= 90) row.record_says = c.q;
      (months[iso.slice(0, 7)] || (months[iso.slice(0, 7)] = {House: [], Senate: []}))[N].push(row);
    }
  }
  for (const s of spans) if (!s.label) delete s.label;
  for (const m of Object.keys(summary)) if (!months[m]) months[m] = {House: [], Senate: []};
  const sessions = (cal.control || []).map(c => ({session: c.session, from: c.start, to: c.end, printed_in: `Congressional Record, Daily Digest of ${c.issue}` + (c.page ? `, page ${c.page}` : ""), url: c.url,
    the_record: Object.fromEntries(["h", "s"].map(ch => [CHN[ch], {days: c.theirs[ch].days, minutes: c.theirs[ch].min, recorded_votes: c.theirs[ch].votes}])),
    this_page: Object.fromEntries(["h", "s"].map(ch => [CHN[ch], {days: c.ours[ch].days, minutes: c.ours[ch].min, minutes_without_recesses: c.ours[ch].net, recorded_votes: c.ours[ch].votes}]))}));
  const sources = (cal.sources || []).map(s => ({name: s.name, url: s.url, note: s.original ? "A capture of the Senate's own page, " + s.original + ", used to read the schedule as it was first published"
    : s.as_of ? (s.id === "record" ? "Issues through " : "As it stood ") + s.as_of : ""}));
  sources.push({name: "What passed each day, and the votes on bills and resolutions a day links to: the roll calls and actions this site already loads from the House Clerk, the Senate and the Library of Congress.", url: "", note: ""});
  return {through: cal.through, from: cal.start, plans_to: cal.end, route: "#calendar",
    kinds: ["full", "pro forma", "brief", "called off", "called off; a pro forma session was held", "away", "planned ahead: in session", "planned ahead: pro forma", "planned ahead: away", "no session"],
    tiles: totals(cal), month_totals: summary, days_from: cal.start,
    days_note: "Day by day for every month of the Congress, to the end of the plans. Weekdays away as scheduled are grouped into spans.",
    month_totals_rule: "Counted as the tiles count, through the Record's last day: what the Record shows (full, pro forma, brief, with their minutes) and what was planned (called off, away) apart, "
      + "so a called-off day on which a pro forma session was held counts in both. Days after the Record's last day count only as planned ahead.",
    days: months, away_spans: spans, posted, posted_in_all: nPosted,
    control: {note: "The Congressional Record prints a table of each session's activity, its Résumé of Congressional Activity. This page's figures for the same days, beside it. "
      + "Days differ because this page counts calendar days (a meeting past midnight is two days here); time differs because the Record's table does not say how it counts its hours.", sessions},
    how_a_day_is_read: `A day is a pro forma day only when the Record says so or the chamber's own program or calendar said the meeting would be one. A meeting of under ${cal.brief || 30} minutes that nothing calls pro forma is shown as a brief session, with its minutes.`,
    cannot_tell: CAL_CANNOT, sources};
}
let CAL0 = null;
function needCalendar() {
  if (P.calendar && P.calendar.days_from === P.calendar.from) return null;
  return get("calendar").then(c => { const cal = c.calendar || c; if (cal.days) { CAL0 = CAL0 || P.calendar; P.calendar = calendarOut(cal); } }).catch(() => null);
}

/* ---------- the page's way in ---------- */
let follows = () => [];
function need(r) {
  const v = r.view, p = r.p || {};
  if (v === "catalog") { lists(); return null; }
  if (v === "bill") {
    if (innerWidth > 700) lists();      /* two panes: the catalog stands beside the desk */
    const a = needBill(r.key), b = p.vote ? needBillVotes(r.key) : null;
    return a || b ? Promise.all([a, b]) : null;
  }
  if (v === "vote") return needVote(r.id);
  if (v === "member") return needMember(r.id);
  if (v === "calendar") return needCalendar();
  if (v === "following") { const k = (p.try || "").split(",").filter(x => KEY.test(x)); return needCards(k.length ? k : follows()); }
  return null;
}
/* the first moments of a slow read: the section the reader asked for, with one quiet line */
const SECTIONS = ["bl-hero", "bl-strip", "bl-front", "bl-catalog", "bl-desk", "bl-boardpage", "bl-following", "bl-page"];
function busy(r) {
  const host = r.view === "bill" ? "bl-desk" : r.view === "following" ? "bl-fw" : "bl-page", sec = r.view === "bill" ? "bl-desk" : r.view === "following" ? "bl-following" : "bl-page";
  for (const id of SECTIONS) { const el = document.getElementById(id); if (el) el.hidden = !(id === sec || id === "bl-strip"); }
  const el = document.getElementById(host); if (!el) return;
  const p = document.createElement("p"); p.className = "bl-note"; p.setAttribute("role", "status"); p.style.marginTop = "16px"; p.textContent = "Reading the record…";
  el.replaceChildren(p);
}
function why(id, what) {
  if (what === "vote") return VOTES ? "No recorded vote with this number is on record here" : "This vote could not be read just now";
  if (what === "member") return VOTES ? "No member with this number is on record here" : "This member’s votes could not be read just now";
  return (have === "all" || have === "lite") && !R.has(id) && !REAL.has(id) && isFull(id) !== true ? `${numberOf(id)} is not on record in the 119th Congress` : `${numberOf(id)} could not be read just now`;
}
function shortWords(k) {
  return isFull(k) === false ? "Introduced only: the record shows no step after its introduction and its referral to committee, and no recorded vote. Every action, word for word, is on Congress.gov."
    : "Its path, votes and sources could not be read just now. They are on today’s page.";
}
/* the counts the page prints (the deck, the drawers, the count line): from the site's own files once every measure is read, so a
   line never sets a count of the real list against the pack's older total; until then, or when they cannot be read, the pack's */
let CN = null;
function counts() {
  const pk = (P && P.asof && P.asof.counts) || {};
  if (have !== "all") return pk;
  if (CN && CN.n === ORDER.length) return CN.c;
  const by = {}, tp = {}, up = (o, k) => { if (k) o[k] = (o[k] || 0) + 1; }; let laws = 0;
  for (const b of ORDER) { const r = rowOf(b); up(by, r.sw); up(tp, r.t); up(tp, r.g); if (b.law) laws++; }
  CN = {n: ORDER.length, c: Object.assign({}, pk, {measures: ORDER.length, laws, by_status: by, topics: tp})};
  return CN.c;
}
function catNote(el) {
  const n = counts().measures || 0;
  el.textContent = have === "all" ? `All ${n.toLocaleString("en-US")} measures on record; the counts on the drawers are for the whole record.`
    : failed.has("bills-list") || failed.has("lite") || failed.has("members") ? "The whole record could not be read just now, so the list holds only the measures already at hand. "
    : `Reading the rest of the ${n.toLocaleString("en-US")} measures on record…`;
  if (have !== "all" && (failed.has("bills-list") || failed.has("lite") || failed.has("members"))) {
    const a = document.createElement("a"); a.className = "bl-a"; a.href = US + "#bills"; a.textContent = "Open the catalog on today’s page"; el.append(a);
  }
}
function countWords(n) {
  const all = have === "none" ? (P.cards || []).length : ORDER.length;
  return ` of the ${all.toLocaleString("en-US")} measures ${have === "all" ? "on record" : "read so far"}`;
}
/* a list drawn a page at a time: the first n now, then "Show more" adds n more and moves the focus to the first of them */
function more(ol, items, mk, n = 30) {
  const at = {i: 0}, pager = document.createElement("p");
  pager.className = "bl-plate-btns"; pager.style.marginTop = "16px";
  if (ol._more) ol._more.remove();
  ol._more = pager;
  const step = focus => {
    const from = at.i, part = items.slice(from, from + n).map(mk); at.i += part.length; ol.append(...part);
    pager.hidden = at.i >= items.length;
    if (!pager.hidden) btn.textContent = `Show ${Math.min(n, items.length - at.i)} more (${(items.length - at.i).toLocaleString("en-US")} left)`;
    if (focus && part[0]) { const a = part[0].querySelector("a[href]") || part[0]; if (a === part[0]) a.setAttribute("tabindex", "-1"); a.focus(); }
  };
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "bl-btn"; btn.addEventListener("click", () => step(true));
  pager.append(btn); ol.replaceChildren(); step(false);
  if (ol.parentNode) { ol.after(pager); return ol; }
  const f = document.createDocumentFragment(); f.append(ol, pager); return f;
}
function init(data) {
  P = data; V = encodeURIComponent(((data || {}).asof || {}).site_version || "0");
  const fk = data.full_keys;
  if (fk && fk.types) { FULLKEYS = new Set(); for (const [t, s] of Object.entries(fk.types)) { let n = 0; for (const g of String(s).split(" ")) if (g) FULLKEYS.add(`${t}${n += parseInt(g, 36)}-119`); } }
  for (const [k, v] of Object.entries(((data || {}).senate_independents || {}).votes || {})) SI.set(k, v);
  for (const p of (data.coming || {}).posted || []) for (const k of p.bills || []) UP.add(k);
  const hw = (data.coming || {}).house_week;
  if (hw && hw.current) for (const x of hw.items || []) if (x.bill) SCHED.add(x.bill);
  const a = api();
  follows = () => { try { const f = api() && api().follows; return f ? (f.list() || []).map(x => (typeof x === "string" ? x : x && x.key)).filter(Boolean) : []; } catch { return []; } };
  const live = () => liveItems().then(I => { if (Array.isArray(I)) { for (const i of I) for (const k of i.b || []) UP.add(k); for (const c of CARD.values()) if (UP.has(c.key)) c.flags.coming_up = true; } });
  const fol = () => { const w = needCards(follows().slice(0, 4)); if (w) w.then(() => ping("follows")); };
  if (a) { live(); fol(); }
  addEventListener("tca:congress-ready", () => { live(); fol(); });
  addEventListener("tca:congress", e => { const w = e.detail && e.detail.what; if (w === "items") live(); if (w === "follows") fol(); });
}
W.blData = {init, texts, need, busy, why, shortWords, catNote, countWords, counts, list, more, sponsored, cards, full, stats,
  get ready() { return have; },
  /* for the self-test: the decoders over one record, without the page */
  _t: {cardOf, fullOf, pathOut, statusWords, passLine, rollOut, memberOut, calendarOut, totals, pyRound, votes, lists, sides, tieWords, texts, SI, billFile, members, get: n => get(n), R, MEMBER, makeFull, VOTES: () => VOTES}};
})();
