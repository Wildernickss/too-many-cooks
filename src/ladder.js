// The Lucky 7 Ladder: seven plays in a row, the whole roll riding on each one. $300 into about $5K
// when every play is priced around -200. The Kitchen login runs it: start a ladder, add the day's
// play, mark it hit or busted. The card is drawn by cards.js (station "ladder") like every other
// post and goes to the ladder channel in Discord. A ladder is its own thing: its plays are not
// picks and never touch the units record.
const SPORTS = /^(CBB|CFB|NFL|NBA|NHL|MLB|WNBA|MLS|UFC|EPL|UCL|ATP|WTA|PGA|F1)$/i;
const str = (v, n) => (v == null ? "" : String(v)).trim().slice(0, n);
const KEY = "lad:cur";
// Each kind is numbered on its own: Lucky 4s #1, #2… (lad:n4); the retired Lucky 7 used lad:n.
const countKey = (len) => (len === 4 ? "lad:n4" : "lad:n");

// One leg per line: "Miami (OH) -3.5 CBB". A league tag as the last word becomes the small label.
export function parseLegs(text) {
  return String(text || "").split(/\r?\n/).map((line) => {
    let t = line.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s+/, "").replace(/\(([+-]?\d+(?:\.\d+)?)\)/g, "$1").replace(/\s+/g, " ").trim();
    if (!t) return null;
    let sport = "";
    const m = t.match(/^(.*\S)\s+\(?([A-Za-z0-9]{2,4})\)?$/);
    if (m && SPORTS.test(m[2])) { t = m[1]; sport = m[2].toUpperCase(); }
    return { pick: str(t, 44), sport };
  }).filter(Boolean).slice(0, 6);
}
const cleanLegs = (legs) => (Array.isArray(legs) ? legs : []).map((l) => ({ pick: str(l && l.pick, 44), sport: SPORTS.test(str(l && l.sport, 4)) ? str(l.sport, 4).toUpperCase() : "" })).filter((l) => l.pick).slice(0, 6);
export const cleanOdds = (v) => { const o = str(v, 7).replace(/\u2212/g, "-"); return /^[+-]\d{3,5}$/.test(o) && Number(o.slice(1)) >= 100 ? o : ""; };

// Two kinds: the Lucky 7 (7 plays, 7 days) and the Lucky 4s (4 plays, 4 days). A ladder saved before
// Dec 22 has no length and is a Lucky 7.
export const ladderLen = (l) => (l && l.len === 4 ? 4 : 7);
export const ladderName = (l) => (ladderLen(l) === 4 ? "Lucky 4s" : "Lucky 7 Ladder");
export const ladderDone = (l) => !!l && (l.plays.some((p) => p.status === "bust") || l.plays.filter((p) => p.status === "hit").length >= ladderLen(l));

export async function getLadder(book) {
  try { return JSON.parse((await book.metaGet(KEY)) || "null"); } catch (e) { return null; }
}

// One change to the ladder. Returns { ladder } or { error }.
export async function changeLadder(book, b, today) {
  const cur = await getLadder(book), last = cur && cur.plays[cur.plays.length - 1];
  const save = async (l) => { await book.metaSet(KEY, JSON.stringify(l)); return { ladder: l }; };
  const action = b && b.action;
  if (action === "start") {
    if (cur && !ladderDone(cur)) return { error: `Ladder #${cur.n} is still climbing. Finish it or scrap it first.` };
    const len = Number(b.len) === 7 ? 7 : 4; // the Lucky 4s is the ladder now (owner, Dec 22); 7 only if asked for
    const start = Math.round(Number(b.start) || (len === 4 ? 1000 : 300));
    if (!(start >= 10 && start <= 100000)) return { error: "Start with a dollar amount between 10 and 100,000." };
    const COUNT = countKey(len), n = (Number(await book.metaGet(COUNT)) || 0) + 1;
    if (cur) await book.metaSet((ladderLen(cur) === 4 ? "lad:old4:" : "lad:old:") + String(cur.n).padStart(4, "0"), JSON.stringify(cur));
    await book.metaSet(COUNT, n);
    return save({ n, len, start, free: !!b.free, plays: [], startedAt: today });
  }
  if (!cur) return { error: "No ladder yet. Start one first." };
  if (action === "scrap") { // a trial run: remove it and give its number back
    await book.metaTake(KEY);
    await book.metaSet(countKey(ladderLen(cur)), Math.max(0, cur.n - 1));
    return { ladder: null };
  }
  if (action === "play") {
    const legs = b.legs ? cleanLegs(b.legs) : parseLegs(b.text), odds = cleanOdds(b.odds);
    if (!legs.length) return { error: "Type the play, one leg per line." };
    if (!odds) return { error: "Add the price with its plus or minus, like -199." };
    const play = { legs, odds, status: "next", date: today };
    if (last && last.status === "next") { cur.plays[cur.plays.length - 1] = play; return save(cur); } // fixing today's play
    if (ladderDone(cur)) return { error: `Ladder #${cur.n} is finished. Start the next one.` };
    cur.plays.push(play);
    return save(cur);
  }
  // Edit (Dec 25): fix any play's legs or price, graded or not, without touching its grade or date;
  // or fix the starting amount and the free/VIP switch of the ladder itself.
  if (action === "edit") {
    const i = Number(b.i), p = Number.isInteger(i) ? cur.plays[i] : null;
    if (!p) return { error: "That play isn't on this ladder." };
    const legs = b.legs ? cleanLegs(b.legs) : parseLegs(b.text), odds = cleanOdds(b.odds);
    if (!legs.length) return { error: "Type the play, one leg per line." };
    if (!odds) return { error: "Add the price with its plus or minus, like -199." };
    p.legs = legs; p.odds = odds;
    return save(cur);
  }
  if (action === "setup") {
    const start = Math.round(Number(b.start));
    if (!(start >= 10 && start <= 100000)) return { error: "Start with a dollar amount between 10 and 100,000." };
    cur.start = start; cur.free = !!b.free;
    return save(cur);
  }
  if (action === "grade") {
    if (!last) return { error: "There is no play to grade yet." };
    if (!["hit", "bust", "next"].includes(b.result)) return { error: "Grade it hit or bust." };
    last.status = b.result;
    return save(cur);
  }
  return { error: "Unknown ladder action." };
}
