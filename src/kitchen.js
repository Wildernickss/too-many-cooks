// The automated stations of the kitchen.
//   Line Cook    - line movement (opening line vs current line, big moves)
//   Garde Manger - weather for outdoor games, rest and travel from the schedule
//   Dishwasher   - grades pending picks from final scores, keeps the record
//   Butcher      - injury report for both teams in a pick's game
//   Expo         - posts picks and results to Discord
// Data: ESPN's public scoreboard (scores, schedule, DraftKings lines) and Open-Meteo (weather).
// Posting: Discord channel webhooks, kept as secrets. A station whose webhook is not set stays quiet.

const ESPN = "https://site.api.espn.com/apis/site/v2/sports";

export const LEAGUES = {
  nfl: { path: "football/nfl", label: "NFL", football: true, spread: 1.5, total: 2 },
  cfb: { path: "football/college-football", label: "CFB", football: true, spread: 1.5, total: 2, all: "groups=80&limit=300" },
  nba: { path: "basketball/nba", label: "NBA", spread: 2, total: 3 },
  cbb: { path: "basketball/mens-college-basketball", label: "CBB", spread: 2, total: 3, all: "groups=50&limit=400" },
};

const WEBHOOKS = { pass: "DISCORD_WEBHOOK_PASS", pastry: "DISCORD_WEBHOOK_PASTRY", smoker: "DISCORD_WEBHOOK_SMOKER", line: "DISCORD_WEBHOOK_LINE", tab: "DISCORD_WEBHOOK_TAB", garde: "DISCORD_WEBHOOK_GARDE", ladder: "DISCORD_WEBHOOK_LADDER", announce: "DISCORD_WEBHOOK_ANNOUNCE" };
// Each kind of pick has its own room: props in #the-pastry-case, long shots in #the-smoker, the rest at #the-pass.
// A room with no webhook yet falls back to #the-pass.
export function pickChannel(env, p) {
  const ch = p && p.type === "prop" ? "pastry" : p && p.type === "longshot" ? "smoker" : "pass";
  return env[WEBHOOKS[ch]] ? ch : "pass";
}
const COLOR = { expo: 0xffd23f, line: 0x7df3ff, garde: 0x5cff9d, dish: 0xaeb6cc, win: 0x5cff9d, loss: 0xff6b7a, push: 0xaeb6cc };

// ---------- small helpers ----------

const etFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
export const etDate = (d = new Date()) => etFmt.format(d); // YYYY-MM-DD in Eastern time
const compact = (iso) => iso.replace(/-/g, "");
const addDays = (iso, n) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const kickoff = (iso) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) + " ET";
const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
const sign = (n) => (n > 0 ? "+" : "") + (Math.round(n * 10) / 10);
const units = (n) => sign(n) + "u";
const nz = (s) => String(s || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");

async function getJSON(url) {
  const r = await fetch(url, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).hostname}`);
  return r.json();
}

// Each chef posts under his own name and face.
const SITE = "https://toomanycooks.xyz";
const AVATAR = { Expo: "expo", Butcher: "butcher", "Weather Manager": "garde-manger", "Line Cook": "line-cook", Dishwasher: "dishwasher" };
const avatar = (name) => (AVATAR[name] ? `${SITE}/chefs/${AVATAR[name]}.png` : undefined);

// The Garde Manger's daily sheet has its own channel; until its webhook is set it posts in #the-line.
const hookFor = (env, channel) => env[WEBHOOKS[channel]] || (channel === "garde" ? env[WEBHOOKS.line] : undefined);

// Ask Discord to answer with the message it made, so its id can be kept and the post edited later.
const waitUrl = (hook) => hook + (hook.includes("?") ? "&" : "?") + "wait=true";
const sentId = async (r) => { if (!r.ok) return false; try { return (await r.json()).id || true; } catch (e) { return true; } };
// Where a pick's posts went: one note per pick and chef, so an edit on the site can fix the same post.
const postedKey = (pickId, station) => "m:" + pickId + ":" + station;
async function remember(book, pickId, station, channel, id) {
  if (book && pickId && typeof id === "string") await book.metaSet(postedKey(pickId, station), JSON.stringify({ channel, id }));
}
// A ticket posted before ids were kept can be adopted: paste its Discord message link (or id) once.
export async function adoptPost(env, book, pick, link) {
  const m = String(link || "").trim().match(/(\d{15,25})\/?$/);
  if (!m) return false;
  await remember(book, pick.id, "expo", pickChannel(env, pick), m[1]);
  return true;
}
export async function postedStations(book, pickId) {
  return (await book.metaList("m:" + pickId + ":")).map(({ k }) => k.split(":").pop());
}
// Take down the prep cards (Butcher, Weather Manager, Line Cook) of props and parlays in their rooms,
// leaving the tickets. Only posts whose ids were kept (Dec 18 on) can be found; the rest are counted.
export async function clearPrep(env, book) {
  const out = { deleted: 0, gone: 0, failed: 0, untracked: [] };
  for (const p of (await book.list()).filter((x) => x.type === "prop" || x.type === "longshot")) {
    const kept = await book.metaList("m:" + p.id + ":");
    const prep = kept.filter(({ k }) => ["butcher", "garde", "line"].includes(k.split(":").pop()));
    if (!kept.length) out.untracked.push(pickText(p));
    for (const { k, v } of prep) {
      const was = JSON.parse(v || "null"), hook = was && hookFor(env, was.channel);
      if (!hook || !/^\d{5,25}$/.test(String(was.id))) { out.failed++; continue; }
      const u = new URL(hook);
      u.pathname = u.pathname.replace(/\/$/, "") + "/messages/" + was.id;
      const r = await fetch(u, { method: "DELETE" });
      if (r.ok || r.status === 404) { await book.metaTake(k); r.ok ? out.deleted++ : out.gone++; } else out.failed++;
    }
  }
  return out;
}
// Change a picture post in place: the new card replaces the old one.
async function editImage(env, channel, messageId, png, content = "") {
  const hook = hookFor(env, channel);
  if (!hook || !/^\d{5,25}$/.test(String(messageId))) return false;
  const u = new URL(hook);
  u.pathname = u.pathname.replace(/\/$/, "") + "/messages/" + messageId;
  const form = new FormData();
  form.append("payload_json", JSON.stringify({ content, embeds: [], allowed_mentions: { parse: [] }, attachments: [{ id: 0, filename: "card.png" }] }));
  form.append("files[0]", new Blob([png], { type: "image/png" }), "card.png");
  const r = await fetch(u, { method: "PATCH", body: form });
  return r.ok;
}

async function post(env, channel, username, embed) {
  const hook = hookFor(env, channel);
  if (!hook) return false;
  const r = await fetch(waitUrl(hook), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, avatar_url: avatar(username), embeds: [embed], allowed_mentions: { parse: [] } }),
  });
  return sentId(r);
}

// A picture the site drew, posted as an attachment.
async function postImage(env, channel, username, png, content = "") {
  const hook = hookFor(env, channel);
  if (!hook) return false;
  const form = new FormData();
  form.append("payload_json", JSON.stringify({ username, avatar_url: avatar(username), content, allowed_mentions: { parse: [] }, attachments: [{ id: 0, filename: "card.png" }] }));
  form.append("files[0]", new Blob([png], { type: "image/png" }), "card.png");
  const r = await fetch(waitUrl(hook), { method: "POST", body: form });
  return sentId(r);
}

// The Lucky 7 Ladder card goes to its own channel (#lucky-7-ladder), a new post each time.
export const ladderConnected = (env) => !!hookFor(env, "ladder");
export const postLadder = (env, png) => postImage(env, "ladder", "Lucky 4s", png);

// #announcements: a post from X, pasted into the Kitchen login as a link (owner, Dec 22). Discord can't
// read X by itself and every forwarding service charges, so the chef pastes the link and picks whether
// it pings @everyone. Each X post goes up once (note "ann:<post id>").
export const announceConnected = (env) => !!hookFor(env, "announce");
export function tweetLink(v) {
  const m = String(v || "").trim().match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{5,25})(?:[/?#].*)?$/i);
  return m ? { id: m[2], url: `https://x.com/${m[1]}/status/${m[2]}` } : null;
}
export async function postAnnounce(env, book, link, { everyone = true, again = false } = {}) {
  const hook = hookFor(env, "announce");
  if (!hook) return { error: "The announcements channel isn't connected yet. Add the DISCORD_WEBHOOK_ANNOUNCE secret in Cloudflare.", status: 503 };
  const t = tweetLink(link);
  if (!t) return { error: "Paste the link to one post on X, like https://x.com/TooManyCooksBet/status/123…", status: 400 };
  if (!again && (await book.metaGet("ann:" + t.id))) return { error: "That post is already in #announcements.", dup: true, status: 409 };
  const r = await fetch(waitUrl(hook), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "Too Many Cooks on X", content: (everyone ? "@everyone " : "") + t.url, allowed_mentions: { parse: everyone ? ["everyone"] : [] } }),
  });
  const id = await sentId(r);
  if (!id) return { error: "Discord didn't take the post. Try again.", status: 502 };
  await book.metaSet("ann:" + t.id, id === true ? "1" : id);
  return { ok: true, url: t.url };
}

// ---------- the plating queue ----------
// The scheduled posts (line moves, the prep sheet, automatic grades, the daily tab) are drawn as the
// same graphic cards as everything else. Each post waits in a short queue; right after the station
// runs, the site opens its own /plate.html in a browser Cloudflare lends it, draws the card with
// cards.js and posts it (src/plate.js). Anything still waiting after PLATE_WAIT posts as text,
// so nothing is ever lost. Set the PLATING variable to "off" to post text right away instead.
const PLATE_WAIT = 25 * 60 * 1000;

// job: { channel, name, embed, station, card, said }
async function serve(env, book, job) {
  if (!hookFor(env, job.channel)) return false;
  if (env.PLATING === "off") return post(env, job.channel, job.name, job.embed);
  const id = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  await book.metaSet("q:" + id, JSON.stringify({ ...job, at: Date.now() }));
  return true;
}
// What is waiting to be drawn: only what the card needs, nothing about where it posts.
export async function plateQueue(book) {
  return (await book.metaList("q:")).map(({ k, v }) => { const j = JSON.parse(v); return { id: k.slice(2), station: j.station, card: j.card, at: j.at }; });
}
// One drawn card comes back: post it, or the text version if Discord turns the picture down.
export async function platePost(env, book, id, png) {
  const raw = await book.metaTake("q:" + id);
  if (!raw) return null; // already posted (as text, or by an earlier run)
  const j = JSON.parse(raw);
  const ok = await postImage(env, j.channel, j.name, png, j.said || "").catch(() => false);
  if (ok && j.station === "result" && j.card && j.card.pick) await remember(book, j.card.pick.id, "result", j.channel, ok);
  return ok || post(env, j.channel, j.name, j.embed);
}
// Anything that waited too long goes out as text.
export async function plateSweep(env, book, wait = PLATE_WAIT) {
  let n = 0;
  for (const { k, v } of await book.metaList("q:")) {
    if (Date.now() - (JSON.parse(v).at || 0) < wait) continue;
    const raw = await book.metaTake(k);
    if (!raw) continue;
    const j = JSON.parse(raw);
    await post(env, j.channel, j.name, j.embed).catch(() => false);
    n++;
  }
  return n;
}

// ---------- ESPN ----------

function shape(e, leagueKey) {
  const c = e.competitions[0];
  const side = (ha) => {
    const x = c.competitors.find((t) => t.homeAway === ha);
    return {
      id: x.team.id,
      abbr: x.team.abbreviation,
      name: x.team.displayName,
      names: [x.team.displayName, x.team.shortDisplayName, x.team.name, x.team.location, x.team.abbreviation].map(nz).filter(Boolean),
      score: Number(x.score),
      winner: x.winner === true,
    };
  };
  const o = (c.odds || [])[0];
  const num = (v) => (v == null || v === "" ? null : Number(String(v).replace(/^[ou]/i, "")));
  let lines = null;
  if (o && o.pointSpread && o.pointSpread.home) {
    lines = {
      provider: o.provider && o.provider.name,
      spreadOpen: num(o.pointSpread.home.open && o.pointSpread.home.open.line),
      spreadNow: num(o.pointSpread.home.close && o.pointSpread.home.close.line),
      totalOpen: num(o.total && o.total.over && o.total.over.open && o.total.over.open.line),
      totalNow: num(o.total && o.total.over && o.total.over.close && o.total.over.close.line),
    };
  }
  const v = c.venue || {};
  return {
    id: e.id,
    league: leagueKey,
    date: e.date,
    short: e.shortName,
    state: e.status.type.state, // pre | in | post
    done: e.status.type.completed === true,
    home: side("home"),
    away: side("away"),
    venue: { name: v.fullName, city: v.address && v.address.city, st: v.address && v.address.state, indoor: v.indoor },
    neutral: c.neutralSite === true,
    lines,
  };
}

// dates: "YYYYMMDD" or "YYYYMMDD-YYYYMMDD". all=true asks for every game, not only the featured ones.
export async function scoreboard(leagueKey, dates, all = false) {
  const L = LEAGUES[leagueKey];
  const q = `dates=${dates}` + (all && L.all ? `&${L.all}` : "") + (dates.includes("-") ? "&limit=400" : "");
  const d = await getJSON(`${ESPN}/${L.path}/scoreboard?${q}`);
  return (d.events || []).map((e) => shape(e, leagueKey));
}

// The last couple of weeks of games, one day at a time (ESPN's date-range query comes back empty).
async function recentGames(lg, endIso, days = 13) {
  const out = [];
  for (let i = 1; i <= days; i++) out.push(...(await scoreboard(lg, compact(addDays(endIso, -i))).catch(() => [])));
  return out;
}

// ---------- matching a pick to a game ----------

const ALIAS = {
  latech: "louisianatech", uconn: "connecticut", pitt: "pittsburgh", umass: "massachusetts", ucf: "ucf", ole: "olemiss",
  // nicknames people actually type
  bucs: "buccaneers", niners: "49ers", sf49ers: "49ers", pats: "patriots", jags: "jaguars", phins: "dolphins", fins: "dolphins",
  cards: "cardinals", commies: "commanders", skins: "commanders", hawks: "seahawks", pack: "packers", gb: "packers", bolts: "chargers",
  sixers: "76ers", cavs: "cavaliers", mavs: "mavericks", wolves: "timberwolves", twolves: "timberwolves", blazers: "trailblazers",
  nugs: "nuggets", pels: "pelicans", grizz: "grizzlies", dubs: "warriors", dawgs: "georgia", bama: "alabama", nova: "villanova",
};

function teamScore(query, team) {
  let q = nz(query);
  q = ALIAS[q] || q;
  if (!q) return 0;
  if (team.names.includes(q)) return 3;
  if (q.length >= 4 && team.names.some((n) => n.startsWith(q))) return 2;
  if (q.length >= 4 && team.names.some((n) => n.length >= 4 && (n.includes(q) || q.includes(n)))) return 1;
  return 0;
}

export function leaguesFor(sport) {
  const s = String(sport || "").toLowerCase();
  if (/nfl/.test(s)) return ["nfl"];
  if (/nba/.test(s)) return ["nba"];
  if (/cfb|ncaaf|college f|fbs/.test(s)) return ["cfb"];
  if (/cbb|ncaab|ncaam|college b|hoops/.test(s)) return ["cbb"];
  return Object.keys(LEAGUES);
}

// What kind of bet a line is. Props and anything unusual return null and stay manual.
export function parseLine(line) {
  const s = String(line || "").trim().toLowerCase();
  if (!s || s === "ml" || s === "moneyline") return { kind: "ml" };
  let m = s.match(/^([+-]\d+(?:\.\d+)?)$/);
  if (m) return { kind: "spread", n: Number(m[1]) };
  if (s === "pk" || s === "pick" || s === "pick'em") return { kind: "spread", n: 0 };
  m = s.match(/^(o|u|over|under)\s*(\d+(?:\.\d+)?)$/);
  if (m) return { kind: "total", over: m[1][0] === "o", n: Number(m[2]) };
  return null;
}

export function findGame(pick, events) {
  const bet = parseLine(pick.line);
  let best = [], top = 0;
  for (const e of events) {
    let s, side = null;
    if (bet && bet.kind === "total") {
      const mu = nz(pick.matchup) + " " + nz(pick.team);
      s = [e.home, e.away].every((t) => t.names.some((n) => n.length >= 3 && mu.includes(n))) ? 2 : 0;
    } else {
      const h = teamScore(pick.team, e.home), a = teamScore(pick.team, e.away);
      s = Math.max(h, a);
      side = h > a ? "home" : a > h ? "away" : null;
      if (s && !side) s = 0;
    }
    if (s > top) { top = s; best = [{ e, side }]; }
    else if (s && s === top) best.push({ e, side });
  }
  return best.length === 1 ? best[0] : null; // none or ambiguous: leave it for a manual grade
}

export function gradeAgainst(pick, e, side) {
  const bet = parseLine(pick.line);
  if (!bet || !e.done) return null;
  const final = `${e.away.abbr} ${e.away.score} ${e.home.abbr} ${e.home.score}`;
  let diff;
  if (bet.kind === "total") {
    const sum = e.home.score + e.away.score;
    diff = bet.over ? sum - bet.n : bet.n - sum;
  } else {
    const me = e[side], them = e[side === "home" ? "away" : "home"];
    diff = me.score - them.score + (bet.kind === "spread" ? bet.n : 0);
    if (bet.kind === "ml" && diff === 0) return { result: "push", final };
  }
  return { result: diff > 0 ? "win" : diff < 0 ? "loss" : "push", final };
}

// ---------- the record ----------

// Units are what was risked. A loss costs the units; a win pays what the odds pay: 5u at -200 wins
// 2.5u, 2u at +150 wins 3u. That goes for singles as much as parlays. A pick with no odds on it
// (singles posted before odds were asked for) still counts a win as its units.
export const payout = (p) => {
  const o = Number(String(p.odds || "").replace("+", ""));
  return o ? Math.round(p.units * (o > 0 ? o : 10000 / -o)) / 100 : p.units;
};
export const profit = (p) => (p.result === "win" ? payout(p) : p.result === "loss" ? -p.units : 0);

export function tally(picks) {
  const t = { w: 0, l: 0, p: 0, u: 0 };
  for (const x of picks) {
    if (x.result === "win") t.w++;
    else if (x.result === "loss") t.l++;
    else if (x.result === "push") t.p++;
    t.u += profit(x);
  }
  return t;
}
const fmtU = (n) => (n > 0 ? "+" : n < 0 ? "\u2212" : "") + Math.abs(Math.round(n * 10) / 10).toFixed(1);
// One wording for the running total, on the site, on the cards and in text: +2.0u. Units only
// (owner's call, Dec 19): singles, props and parlays pay so differently that a win-loss count
// means nothing across them, so no win-loss record is shown anywhere.
const rec = (t) => `${fmtU(t.u)}u`;
// The all-time record as it stood the moment a pick was graded. It is saved on the pick, so the
// card in Discord and the card on the site always say the same thing.
export const recordWith = (all, pick) => rec(tally(all.filter((x) => x.id !== pick.id && x.result !== "pending").concat(pick.result !== "pending" ? [pick] : [])));
export const propText = (q) => `${q.player} ${q.side === "yes" ? q.market : `${q.side === "over" ? "Over" : "Under"} ${q.num} ${q.market}`}`;
const pickText = (p) =>
  p.type === "prop" && p.props ? (p.props.length === 1 ? propText(p.props[0]) : `${p.props.length}-leg prop parlay ${p.odds}`) : `${p.team}${p.line ? " " + p.line : ""}`;

function weekStart(iso) {
  const d = new Date(iso + "T12:00:00Z");
  return addDays(iso, -((d.getUTCDay() + 6) % 7)); // Monday
}

// ---------- Expo ----------

const SPORT_ICON = (s) => (/football|nfl|cfb/i.test(s) ? "🏈" : /basketball|nba|cbb/i.test(s) ? "🏀" : /nhl|hockey/i.test(s) ? "🏒" : /mlb|baseball/i.test(s) ? "⚾" : /soccer/i.test(s) ? "⚽" : "🎯");

// The chef who posted the pick signs its ticket in Discord (owner's call, Dec 24).
const byChef = (p) => (p.chef ? `Chef ${p.chef} · ` : "");
export function expoPick(env, p) {
  if (p.type === "prop" && p.props) {
    const one = p.props.length === 1, q = p.props[0];
    return post(env, pickChannel(env, p), "Expo", {
      color: 0xf472b6,
      title: one ? "ORDER UP: Pastry Chef 🧁 (prop)" : "ORDER UP: Pastry Chef 🧁 (prop parlay)",
      description: (one
        ? `**${propText(q)}**${p.odds ? `  ·  ${p.odds}` : ""}\n${p.units} unit${p.units === 1 ? "" : "s"}${q.team ? ` · ${q.team}` : ""}`
        : `**${p.props.length}-leg prop parlay · ${p.odds}**\n${p.units}u to win **${payout(p)}u**\n\n` + p.props.map((x, i) => `${i + 1}. ${SPORT_ICON(p.sport)} **${propText(x)}**${x.team ? ` · ${x.team}` : ""}`).join("\n"))
        + (p.note ? `\n\n${p.note}` : ""),
      footer: { text: `${byChef(p)}Pastry Chef · ${p.sport} · ${p.date} · Automated ticket` },
    });
  }
  if (p.type === "longshot") {
    const legs = (p.legs || []).map((l, i) => `${i + 1}. ${SPORT_ICON(l.sport)} **${l.pick}**${l.kind === "player" ? " _(player prop)_" : ""}${l.game ? ` · ${l.game}` : ""}`);
    return post(env, pickChannel(env, p), "Expo", {
      color: 0xff7a1a,
      title: "ORDER UP: Pitmaster 🔥 (parlay)",
      description: `**${p.team} · ${p.odds}**\n${p.units}u to win **${payout(p)}u**\n\n${legs.join("\n")}` + (p.note ? `\n\n${p.note}` : ""),
      footer: { text: `${byChef(p)}Pitmaster · ${p.sport} · ${p.date} · Automated ticket` },
    });
  }
  const title = { potd: "ORDER UP: Chef's Special", bonus: "ORDER UP: Side Dish", longshot: "ORDER UP: Pitmaster 🔥 (parlay)" }[p.type] || "ORDER UP";
  return post(env, "pass", "Expo", {
    color: p.type === "longshot" ? 0xff7a1a : COLOR.expo,
    title,
    description: `**${pickText(p)}**  ·  ${p.units} unit${p.units === 1 ? "" : "s"}` + (p.odds ? `  ·  ${p.odds} (to win ${payout(p)}u)` : "") + (p.matchup ? `\n${p.matchup}` : "") + (p.note ? `\n\n${p.note}` : ""),
    footer: { text: `${byChef(p)}${p.sport} · ${p.date} · Automated ticket` },
  });
}

const RESULT_WORD = { win: "CLEAN PLATE", loss: "SENT BACK", push: "COMPED" };
const resultSaid = (p) => `**${RESULT_WORD[p.result] || ""}** · ${pickText(p)} · ${fmtU(profit(p))}u`;
function resultEmbed(p, all) {
  return {
    color: COLOR[p.result],
    title: `${RESULT_WORD[p.result]}: ${pickText(p)}`,
    description: `${p.units}u  ·  **${fmtU(profit(p))}u**` + (p.final ? `\nFinal: ${p.final}` : "") + `\n\nAll time: ${p.rec || recordWith(all || [], p)}`,
    footer: { text: `${p.sport} · ${p.date} · Automated ticket` },
  };
}
export function expoResult(env, p, all) {
  if (!RESULT_WORD[p.result]) return false;
  return post(env, "tab", "Dishwasher", resultEmbed(p, all));
}

// ---------- Dishwasher ----------

// Why a pick has or hasn't graded: for each open single play, the game the grader found and where it stands.
export async function gradeReport(book) {
  const all = await book.list(), today = etDate(), out = [];
  for (const p of all.filter((x) => x.result === "pending")) {
    const row = { pick: pickText(p), date: p.date, sport: p.sport, type: p.type };
    if (p.type === "longshot" || p.type === "prop" || !parseLine(p.line)) { out.push({ ...row, why: "graded by hand (prop, parlay or no line to grade)" }); continue; }
    if (!(p.date <= today && p.date >= addDays(today, -4))) { out.push({ ...row, why: "outside the grading window (today back four days): " + today }); continue; }
    const leagues = leaguesFor(p.sport);
    if (!leagues.length) { out.push({ ...row, why: "no league matches that sport" }); continue; }
    let found = null; const seen = {};
    for (const lg of leagues) {
      const ev = await scoreboard(lg, compact(p.date), true).catch(() => null);
      seen[lg] = ev ? ev.length : "fetch failed";
      const hit = ev && findGame(p, ev);
      if (hit) { found = { league: lg, game: hit.e.short, side: hit.side, state: hit.e.state, done: hit.e.done, wouldGrade: gradeAgainst(p, hit.e, hit.side) || null }; break; }
    }
    out.push({ ...row, games: seen, found, why: found ? (found.wouldGrade ? "ready to grade" : "game found but not final yet") : "no single game matched that team on that date" });
  }
  return out;
}

export async function dishwasherGrade(env, book) {
  const all = await book.list();
  const today = etDate();
  const pending = all.filter((p) => p.result === "pending" && p.date <= today && p.date >= addDays(today, -4));
  const cache = new Map();
  const out = [];
  for (const p of pending) {
    if (p.type === "longshot" || p.type === "prop" || !parseLine(p.line)) continue; // long shots and props grade by hand
    for (const lg of leaguesFor(p.sport)) {
      const key = lg + p.date;
      if (!cache.has(key)) cache.set(key, await scoreboard(lg, compact(p.date), true).catch(() => []));
      const hit = findGame(p, cache.get(key));
      if (!hit) continue;
      const g = gradeAgainst(p, hit.e, hit.side);
      if (g) {
        const { id, ...data } = p;
        const graded = { ...data, ...g };
        const saved = await book.put(id, { ...graded, rec: recordWith(all, { id, ...graded }) });
        const i = all.findIndex((x) => x.id === id);
        all[i] = saved;
        // The same result card as a hand grade: the pick as saved, with its record.
        await serve(env, book, { channel: "tab", name: "Dishwasher", embed: resultEmbed(saved, all), station: "result", card: { pick: (({ chef, ...rest }) => rest)(saved), record: saved.rec }, said: resultSaid(saved) });
        out.push({ id, ...g });
      }
      break;
    }
  }
  return out;
}

// The Lucky 7 Ladder in #the-tab: every graded play gets a Dishwasher card (Clean Plate on a hit,
// Sent Back on a bust), the same as a pick. A ladder play is in dollars and never touches the units
// record. Each play is sent once (kept as lad:tab:<ladder>:<play>), so this is safe to run again.
const ladDec = (o) => { const n = Number(String(o).replace("+", "")); return n < 0 ? 1 + 100 / -n : 1 + n / 100; };
export async function ladderToTab(env, book, ladder) {
  if (!ladder || !Array.isArray(ladder.plays)) return 0;
  let roll = ladder.start, hits = 0, sent = 0;
  for (let i = 0; i < ladder.plays.length; i++) {
    const p = ladder.plays[i];
    if (p.status !== "hit" && p.status !== "bust") break;
    const from = roll, to = Math.round(from * ladDec(p.odds));
    if (p.status === "hit") { hits++; roll = to; }
    // Lucky 4s keys are apart from the old Lucky 7 ones, so Lucky 4s #1 isn't mistaken for Lucky 7 #1.
    const key = (ladder.len === 4 ? "lad:tab4:" : "lad:tab:") + ladder.n + ":" + (i + 1);
    if (await book.metaGet(key)) { if (p.status === "bust") break; continue; }
    const r = p.status === "hit" ? "win" : "loss";
    const card = { pick: { id: (ladder.len === 4 ? "lucky4s-" : "ladder-") + ladder.n + "-" + (i + 1), type: "ladder", result: r, odds: p.odds, legs: p.legs, date: p.date,
      ladder: { n: ladder.n, len: ladder.len === 4 ? 4 : 7, play: i + 1, from: Math.round(from), to, hits } } };
    const head = `${ladder.len === 4 ? "Lucky 4s" : "Lucky 7 Ladder"} #${ladder.n} \u00b7 Play ${i + 1}`;
    const word = r === "win" ? "CLEAN PLATE" : "SENT BACK", money = (v) => "$" + Math.round(v).toLocaleString("en-US");
    const line = r === "win" ? `${money(from)} \u2192 ${money(to)}` : `${money(from)} \u2192 $0`;
    if (await serve(env, book, {
      channel: "tab", name: "Dishwasher", station: "result", card,
      said: `**${word}** \u00b7 ${head} \u00b7 ${line}`,
      embed: { color: r === "win" ? COLOR.win : COLOR.loss, title: `${word}: ${head}`, description: p.legs.map((l) => "\u2022 " + l.pick).join("\n") + `\n${line} at ${p.odds}`, footer: { text: "Ladders are tracked in dollars, not units." } },
    })) { await book.metaSet(key, "1"); sent++; }
    if (p.status === "bust") break;
  }
  return sent;
}

// The game under each recap row (owner's call, Dec 20): the matchup box, unless the team box already
// names it, plus a period tag ("1Q", "1P", "1st half"...) when the note is just that.
const PERIOD = /^(?:[1-4](?:q|p|h)|(?:1st|2nd|3rd|4th) (?:quarter|period|half)|first (?:quarter|period|half))$/i;
function recapGame(p) {
  const m = String(p.matchup || "").trim(), note = String(p.note || "").trim();
  const game = m && !String(p.team || "").toLowerCase().includes(m.toLowerCase()) ? m : "";
  const per = PERIOD.test(note) ? note.toUpperCase().replace(/^([1-4])P$/, "$1P") : "";
  return [game, per].filter(Boolean).join(" · ");
}

export async function dishwasherRecap(env, book) {
  const all = (await book.list()).filter((p) => p.result !== "pending");
  const today = etDate(), yday = addDays(today, -1);
  const since = (d) => all.filter((p) => p.date >= d && p.date <= today);
  const y = all.filter((p) => p.date === yday);
  if (!y.length || (await book.metaGet("recap")) === today) return false; // nothing plated, or already posted
  // One set of rows and totals feeds the card and the text version.
  const rows = y.slice(0, 12).map((p) => ({ result: p.result, text: pickText(p), game: recapGame(p), units: p.units, profit: Math.round(profit(p) * (Math.round(p.units * 100) % 10 ? 100 : 10)) / (Math.round(p.units * 100) % 10 ? 100 : 10) }));
  const stats = [["Yesterday", rec(tally(y))], ["This week", rec(tally(since(weekStart(today))))], ["This month", rec(tally(since(today.slice(0, 8) + "01")))], ["All time", rec(tally(all))]];
  const day = dayFmt.format(new Date(yday + "T17:00:00Z"));
  await book.metaSet("recap", today);
  return serve(env, book, {
    channel: "tab", name: "Dishwasher", station: "recap",
    card: { data: { day, rows, more: y.length - rows.length, stats } },
    said: `**The Tab** · ${day} · ${stats[0][1]}`,
    embed: {
      color: COLOR.dish,
      title: `The Tab: ${day}`,
      description: rows.map((r) => `${{ win: "✅", loss: "❌", push: "➖" }[r.result]} ${r.text}${r.game ? ` · ${r.game}` : ""} (${r.units}u) ${fmtU(r.profit)}u`).join("\n") + (y.length > rows.length ? `\nand ${y.length - rows.length} more` : ""),
      fields: stats.map(([name, value]) => ({ name, value, inline: true })),
      footer: { text: "Units risked. A win pays its odds, a loss costs the units, a push is 0. Automated." },
    },
  });
}

// ---------- Line Cook ----------

const fav = (e, homeLine) =>
  homeLine === 0 ? "PK" : homeLine < 0 ? `${e.home.abbr} ${homeLine}` : `${e.away.abbr} ${-homeLine}`;

export async function lineCook(env, book) {
  const today = etDate();
  const pending = (await book.list()).filter((p) => p.result === "pending" && p.date === today && p.type !== "longshot" && p.type !== "prop");
  const rows = [];
  for (const lg of Object.keys(LEAGUES)) {
    const L = LEAGUES[lg];
    const ev = (await scoreboard(lg, compact(today)).catch(() => [])).filter((e) => e.state === "pre" && e.lines);
    const ours = new Set();
    for (const p of pending) if (leaguesFor(p.sport).includes(lg)) { const h = findGame(p, ev); if (h) ours.add(h.e.id); }
    for (const e of ev) {
      const x = e.lines;
      const ds = x.spreadOpen != null && x.spreadNow != null ? x.spreadNow - x.spreadOpen : 0;
      const dt = x.totalOpen != null && x.totalNow != null ? x.totalNow - x.totalOpen : 0;
      const mine = ours.has(e.id);
      if (!(Math.abs(ds) >= (mine ? 0.5 : L.spread) || Math.abs(dt) >= (mine ? 0.5 : L.total))) continue;
      const last = JSON.parse((await book.metaGet("lm:" + e.id)) || "null");
      if (last && Math.abs(last.s - x.spreadNow) < 1 && Math.abs(last.t - x.totalNow) < 1) continue; // already called out
      // One row of facts feeds the card and the text version.
      const row = {
        league: L.label, short: e.short, kickoff: kickoff(e.date), mine,
        spread: ds ? { open: fav(e, x.spreadOpen), now: fav(e, x.spreadNow), by: Math.abs(ds), toward: ds < 0 ? e.home.abbr : e.away.abbr } : null,
        total: dt ? { open: x.totalOpen, now: x.totalNow, by: Math.abs(dt), up: dt > 0 } : null,
      };
      rows.push({ e, row, size: Math.abs(ds) + Math.abs(dt) / 2 + (mine ? 100 : 0) });
    }
  }
  if (!rows.length) return 0;
  rows.sort((a, b) => b.size - a.size);
  const top = rows.slice(0, 8);
  const text = ({ row: r }) => `${r.mine ? "🎟️ " : ""}**${r.league} · ${r.short}** · ${r.kickoff}`
    + (r.spread ? `\nSpread ${r.spread.open} → **${r.spread.now}** (${r.spread.by} toward ${r.spread.toward})` : "")
    + (r.total ? `\nTotal ${r.total.open} → **${r.total.now}** (${r.total.up ? "up" : "down"} ${r.total.by})` : "");
  const ok = await serve(env, book, {
    channel: "line", name: "Line Cook", station: "lineboard",
    card: { data: { rows: top.map((r) => r.row), stamp: new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date()) + " ET" } },
    said: `**On the line** · ${top.length} big move${top.length === 1 ? "" : "s"} since open`,
    embed: {
      color: COLOR.line,
      title: "On the line: big moves since open",
      description: top.map(text).join("\n\n"),
      footer: { text: "Opening vs current line, DraftKings via ESPN. 🎟️ = a game on our ticket. Automated." },
    },
  });
  if (ok) for (const r of top) await book.metaSet("lm:" + r.e.id, JSON.stringify({ s: r.e.lines.spreadNow, t: r.e.lines.totalNow }));
  return top.length;
}

// ---------- Garde Manger ----------

const STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming" };

async function geocode(book, city, st, budget) {
  if (!city) return null;
  const key = "geo:" + nz(city) + ":" + nz(st);
  const hit = await book.metaGet(key);
  if (hit) return JSON.parse(hit);
  if (budget.left <= 0) return null;
  budget.left--;
  const d = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=10&language=en&format=json`).catch(() => null);
  const list = (d && d.results) || [];
  const want = STATES[String(st || "").toUpperCase()] || st;
  const r = list.find((x) => want && x.admin1 === want) || (want ? null : list[0]);
  if (!r) return null;
  const g = { lat: r.latitude, lon: r.longitude };
  await book.metaSet(key, JSON.stringify(g));
  return g;
}

function miles(a, b) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round((2 * R * Math.asin(Math.sqrt(h))) / 10) * 10;
}

export function weatherFlags(w) {
  const f = [];
  if (w.wind >= 15 || w.gust >= 25) f.push(`wind ${Math.round(w.wind)} mph, gusts ${Math.round(w.gust)}`);
  if (w.pop >= 50 || (w.pop >= 30 && w.precip >= 0.1)) f.push(`${Math.round(w.pop)}% chance of ${w.temp <= 34 ? "snow or ice" : "rain"}`);
  if (w.temp <= 25) f.push(`${Math.round(w.temp)}°F at kickoff`);
  else if (w.temp >= 90) f.push(`${Math.round(w.temp)}°F at kickoff`);
  return f;
}

async function weatherReport(book, budget, today) {
  const games = [];
  for (const lg of ["nfl", "cfb"]) {
    for (const e of await scoreboard(lg, compact(today)).catch(() => [])) {
      if (e.state !== "pre" || e.venue.indoor !== false) continue;
      const g = await geocode(book, e.venue.city, e.venue.st, budget);
      if (g) games.push({ e, g });
    }
  }
  if (!games.length) return null;
  const q = `latitude=${games.map((x) => x.g.lat).join(",")}&longitude=${games.map((x) => x.g.lon).join(",")}`;
  let d = await getJSON(`https://api.open-meteo.com/v1/forecast?${q}&hourly=temperature_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=GMT&forecast_days=3`);
  if (!Array.isArray(d)) d = [d];
  const flagged = [];
  games.forEach(({ e }, i) => {
    const h = d[i] && d[i].hourly;
    if (!h) return;
    const start = h.time.indexOf(e.date.slice(0, 13) + ":00");
    if (start < 0) return;
    const hrs = [0, 1, 2, 3].map((k) => start + k).filter((k) => k < h.time.length); // the game window
    const max = (arr) => Math.max(...hrs.map((k) => arr[k] ?? 0));
    const w = { temp: h.temperature_2m[start], wind: max(h.wind_speed_10m), gust: max(h.wind_gusts_10m), pop: max(h.precipitation_probability), precip: max(h.precipitation) };
    const f = weatherFlags(w);
    if (f.length) flagged.push({ league: LEAGUES[e.league].label, short: e.short, kickoff: kickoff(e.date), venue: e.venue.name || "", temp: Math.round(w.temp), flags: f });
  });
  return { checked: games.length, flagged };
}

async function restReport(book, budget, today) {
  const notes = [];
  // NFL: days since each team's last game.
  const nfl = (await scoreboard("nfl", compact(today)).catch(() => [])).filter((e) => e.state === "pre");
  if (nfl.length) {
    const prev = await recentGames("nfl", today);
    const last = (id) => prev.filter((e) => e.home.id === id || e.away.id === id).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    for (const e of nfl) {
      const info = ["away", "home"].map((s) => {
        const t = e[s], g = last(t.id);
        const days = g ? Math.round((new Date(e.date) - new Date(g.date)) / 864e5) : null;
        return { t, s, days, roadAgain: s === "away" && g && g.away.id === t.id };
      });
      const bits = [];
      for (const x of info) {
        if (x.days == null) bits.push(`${x.t.abbr} off a bye`);
        else if (x.days <= 5) bits.push(`${x.t.abbr} on a short week (${x.days} days)`);
        if (x.roadAgain) bits.push(`${x.t.abbr} on the road for a second straight week`);
      }
      const [a, h] = info;
      if (a.days != null && h.days != null && Math.abs(a.days - h.days) >= 3) bits.push(`rest edge ${a.days > h.days ? a.t.abbr : h.t.abbr} (${Math.max(a.days, h.days)} days vs ${Math.min(a.days, h.days)})`);
      if (bits.length) notes.push({ league: "NFL", short: e.short, bits });
    }
  }
  // NBA: back-to-backs, with the trip when the cities are known.
  const nba = (await scoreboard("nba", compact(today)).catch(() => [])).filter((e) => e.state === "pre");
  if (nba.length) {
    const yday = await scoreboard("nba", compact(addDays(today, -1))).catch(() => []);
    for (const e of nba) {
      const bits = [];
      for (const s of ["away", "home"]) {
        const t = e[s], g = yday.find((x) => x.home.id === t.id || x.away.id === t.id);
        if (!g) continue;
        let trip = "";
        if (g.venue.city && g.venue.city !== e.venue.city) {
          const a = await geocode(book, g.venue.city, g.venue.st, budget), b = await geocode(book, e.venue.city, e.venue.st, budget);
          trip = a && b ? `, ${miles(a, b)} miles from ${g.venue.city}` : `, in from ${g.venue.city}`;
        }
        bits.push(`${t.abbr} on a back-to-back${trip}`);
      }
      if (bits.length) notes.push({ league: "NBA", short: e.short, bits });
    }
  }
  return notes;
}

export async function gardeManger(env, book) {
  const today = etDate();
  if ((await book.metaGet("prep")) === today) return false;
  const budget = { left: 25 };
  const [wx, rest] = [await weatherReport(book, budget, today).catch(() => null), await restReport(book, budget, today).catch(() => [])];
  // The same rows feed the card and the text version (six weather flags, eight rest notes at most).
  const flagged = wx ? wx.flagged.slice(0, 6) : [], notes = rest.slice(0, 8);
  const fields = [];
  if (wx) fields.push({ name: `Weather (${wx.checked} outdoor game${wx.checked === 1 ? "" : "s"} checked)`, value: (flagged.map((g) => `**${g.league} · ${g.short}** · ${g.kickoff} · ${g.venue}\n${g.flags.join(" · ")}`).join("\n\n") || "Nothing to flag. Calm and dry at every outdoor kickoff.").slice(0, 1020) });
  if (notes.length) fields.push({ name: "Rest and travel", value: notes.map((n) => `**${n.league} · ${n.short}**: ${n.bits.join("; ")}`).join("\n").slice(0, 1020) });
  if (!fields.length) return false;
  const day = dayFmt.format(new Date(today + "T17:00:00Z"));
  const ok = await serve(env, book, {
    channel: "garde", name: "Weather Manager", station: "prepsheet",
    card: { data: { day, weather: wx ? { checked: wx.checked, flagged } : null, rest: notes } },
    said: `**Prep sheet** · ${day}`,
    embed: {
      color: COLOR.garde,
      title: `Prep sheet: ${day}`,
      fields,
      footer: { text: "Forecast: Open-Meteo, for the kickoff window. Schedule: ESPN. Automated." },
    },
  });
  if (ok) await book.metaSet("prep", today);
  return ok;
}

// ---------- the prep for one pick ----------
// prepData() gathers everything as plain data. The site turns it into graphic cards; if it can't,
// each chef posts the same data as text. Either way the Butcher, Garde Manger and Line Cook post
// separately, in that order, under the Expo's ticket in #the-pass.

async function findPickGame(pick) {
  for (const lg of leaguesFor(pick.sport)) {
    for (const d of [pick.date, addDays(pick.date, 1)]) {
      const ev = await scoreboard(lg, compact(d), true).catch(() => []);
      const hit = findGame(pick, ev.filter((e) => e.state !== "post"));
      if (hit) return hit;
    }
  }
  return null;
}

function gameInfo(e, side) {
  return {
    league: LEAGUES[e.league].label, football: !!LEAGUES[e.league].football, short: e.short, date: e.date,
    day: dayFmt.format(new Date(e.date)), kickoff: kickoff(e.date), venue: e.venue.name || "",
    home: { abbr: e.home.abbr, name: e.home.name }, away: { abbr: e.away.abbr, name: e.away.name }, side: side || null,
  };
}

const INJ_ORDER = ["out", "doubtful", "questionable", "day-to-day", "injured reserve"];
const injRank = (s) => { const i = INJ_ORDER.indexOf(String(s || "").toLowerCase()); return i < 0 ? 9 : i; };
function injRows(list) {
  const pos = (i) => (i.athlete && i.athlete.position && i.athlete.position.abbreviation) || "";
  // A healthy scratch ("Coach's Decision") is not an injury: it shows as inactive and never flags a QB.
  const scratch = (i) => /coach/i.test((i.details && i.details.type) || "");
  const now = list.filter((i) => injRank(i.status) < 4)
    .sort((a, b) => (scratch(a) ? 1 : 0) - (scratch(b) ? 1 : 0) || injRank(a.status) - injRank(b.status) || (pos(a) === "QB" ? 0 : 1) - (pos(b) === "QB" ? 0 : 1))
    .map((i) => ({ status: scratch(i) ? "Inactive" : i.status, pos: pos(i), name: (i.athlete && i.athlete.displayName) || "Unknown", what: scratch(i) ? "Coach's decision" : (i.details && i.details.type) || "", qb: !scratch(i) && pos(i) === "QB" && injRank(i.status) <= 2, inactive: scratch(i) }));
  const ir = list.filter((i) => injRank(i.status) >= 4).map((i) => (i.athlete && (i.athlete.shortName || i.athlete.displayName)) || "").filter(Boolean);
  return { now, ir };
}
// Full name, or same last name and first initial ("D. Johnson" never flags Tez Johnson).
function playerStatus(inj, player) {
  const me = nz(player), words = String(player).trim().split(/\s+/), first = nz(words[0])[0], last = nz(words.slice(1).join(""));
  const i = inj.find((x) => { const a = x.athlete || {}; return nz(a.displayName) === me || (last && nz(a.lastName) === last && nz(a.firstName || a.displayName)[0] === first); });
  return { player, status: i ? i.status : null, what: i && i.details ? i.details.type || "" : "" };
}

async function weatherData(book, e) {
  if (!LEAGUES[e.league].football) return null;
  if (e.venue.indoor !== false) return { indoor: true, venue: e.venue.name || "a dome" };
  const g = await geocode(book, e.venue.city, e.venue.st, { left: 3 });
  if (!g) return { indoor: false, venue: e.venue.name, unknown: true };
  const d = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&hourly=temperature_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=GMT&forecast_days=7`);
  const h = d.hourly, start = h.time.indexOf(e.date.slice(0, 13) + ":00");
  if (start < 0) return { indoor: false, venue: e.venue.name, unknown: true };
  const hrs = [0, 1, 2, 3].map((k) => start + k).filter((k) => k < h.time.length);
  const max = (arr) => Math.max(...hrs.map((k) => arr[k] ?? 0));
  const w = { temp: h.temperature_2m[start], wind: max(h.wind_speed_10m), gust: max(h.wind_gusts_10m), pop: max(h.precipitation_probability), precip: max(h.precipitation) };
  return { indoor: false, venue: e.venue.name, temp: Math.round(w.temp), wind: Math.round(w.wind), gust: Math.round(w.gust), pop: Math.round(w.pop), snow: w.temp <= 34, flags: weatherFlags(w) };
}

async function restData(book, e) {
  if (e.league === "nfl") {
    const prev = await recentGames("nfl", etDate(new Date(e.date)));
    return { kind: "nfl", teams: ["away", "home"].map((s) => {
      const t = e[s];
      const g = prev.filter((x) => x.home.id === t.id || x.away.id === t.id).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
      const days = g ? Math.round((new Date(e.date) - new Date(g.date)) / 864e5) : null;
      return { abbr: t.abbr, days, bye: days == null, short: days != null && days <= 5, roadAgain: !!(s === "away" && g && g.away.id === t.id) };
    }) };
  }
  if (e.league === "nba" || e.league === "cbb") {
    const yday = await scoreboard(e.league, compact(addDays(etDate(new Date(e.date)), -1)), true).catch(() => []);
    const teams = [];
    for (const s of ["away", "home"]) {
      const t = e[s], g = yday.find((x) => x.home.id === t.id || x.away.id === t.id);
      let milesAway = null, from = null;
      if (g && g.venue.city && g.venue.city !== e.venue.city) {
        from = g.venue.city;
        const a = await geocode(book, g.venue.city, g.venue.st, { left: 2 }), b = await geocode(book, e.venue.city, e.venue.st, { left: 2 });
        if (a && b) milesAway = miles(a, b);
      }
      teams.push({ abbr: t.abbr, b2b: !!g, miles: milesAway, from });
    }
    return { kind: "hoops", teams };
  }
  return null;
}

function lineData(pick, hit) {
  const x = hit.e.lines;
  if (!x) return { none: true };
  const bet = parseLine(pick.line), mine = (v) => (v == null ? null : hit.side === "away" ? -v : v);
  const out = { provider: x.provider || "", team: hit.side ? hit.e[hit.side].abbr : hit.e.home.abbr };
  if (x.spreadNow != null) out.spread = { open: hit.side ? mine(x.spreadOpen) : x.spreadOpen, now: hit.side ? mine(x.spreadNow) : x.spreadNow };
  if (x.totalNow != null) out.total = { open: x.totalOpen, now: x.totalNow };
  if (bet && bet.kind === "spread" && hit.side && out.spread) out.edge = { kind: "spread", ours: bet.n, market: out.spread.now, n: Math.round((bet.n - out.spread.now) * 10) / 10 };
  if (bet && bet.kind === "total" && out.total) out.edge = { kind: "total", ours: (bet.over ? "o" : "u") + bet.n, market: x.totalNow, n: Math.round((bet.over ? x.totalNow - bet.n : bet.n - x.totalNow) * 10) / 10 };
  return out;
}
function gameLineData(hit) {
  const x = hit.e.lines;
  if (!x) return { none: true };
  const out = { provider: x.provider || "", game: true };
  if (x.spreadNow != null) out.spread = { openText: fav(hit.e, x.spreadOpen ?? x.spreadNow), nowText: fav(hit.e, x.spreadNow) };
  if (x.totalNow != null) out.total = { open: x.totalOpen, now: x.totalNow };
  return out;
}

export async function prepData(book, pick) {
  if (pick.type === "longshot") return legsData(book, pick);
  const isProp = pick.type === "prop" && pick.props;
  if (isProp && pick.props.length > 1) return legsData(book, pick);
  const q = isProp && pick.props[0];
  if (isProp && !q.team) return { found: false };
  const hit = await findPickGame(isProp ? { team: q.team, sport: pick.sport, date: pick.date, line: "" } : pick);
  if (!hit) return { found: false };
  const e = hit.e;
  const sum = await getJSON(`${ESPN}/${LEAGUES[e.league].path}/summary?event=${e.id}`).catch(() => ({}));
  const inj = sum.injuries || [];
  const forTeam = (t) => (inj.find((x) => x.team && String(x.team.id) === String(t.id)) || { injuries: [] }).injuries || [];
  const order = hit.side === "away" ? ["away", "home"] : ["home", "away"];
  return {
    found: true, kind: isProp ? "prop" : "single", pick: pickText(pick), game: gameInfo(e, hit.side),
    butcher: {
      teams: order.map((s, i) => ({ abbr: e[s].abbr, name: e[s].name, role: hit.side ? (i === 0 ? (isProp ? "his team" : "our side") : "opponent") : "", ...injRows(forTeam(e[s])) })),
      players: isProp ? [playerStatus(inj.flatMap((x) => x.injuries || []), q.player)] : [],
    },
    weather: await weatherData(book, e).catch(() => null),
    rest: await restData(book, e).catch(() => null),
    line: isProp ? gameLineData(hit) : lineData(pick, hit),
  };
}

// The team or player name at the front of a leg: "Bucs -3.5" -> "Bucs", "Mike Evans o5.5 receptions" -> "Mike Evans".
const LEG_STOP = /^([+-]?\d|[ou]\d|over$|under$|ml$|moneyline$|pk$|pick|anytime$|first$|1st$|1h$|2h$|1q$|tt$|alt$|to$|\()/i;
export function legName(text) {
  const out = [];
  for (const w of String(text || "").trim().split(/\s+/)) { if (LEG_STOP.test(w)) break; out.push(w); }
  return out.join(" ").split(/\s*(?:\/|\bvs\.?\s|@|\bat\s)\s*/i)[0].trim();
}
const NOT_OURS = /nhl|hockey|mlb|baseball|soccer|mls|epl|ufc|mma|tennis|golf/i; // leagues the kitchen doesn't track

// Every leg of a parlay (the Pastry Chef's props or the Pitmaster's long shot), placed in its game.
async function legsData(book, pick) {
  const memo = new Map();
  const slate = (lg, d) => { const k = lg + d; if (!memo.has(k)) memo.set(k, scoreboard(lg, compact(d), true).catch(() => [])); return memo.get(k); };
  const find = async (team, sport) => {
    if (!team || NOT_OURS.test(sport || "")) return null;
    for (const lg of leaguesFor(sport)) for (const d of [pick.date, addDays(pick.date, 1)]) {
      const hit = findGame({ team, line: "" }, (await slate(lg, d)).filter((e) => e.state !== "post"));
      if (hit) return hit;
    }
    return null;
  };
  const legs = pick.type === "longshot"
    ? (pick.legs || []).map((l) => ({ kind: l.kind, text: l.pick, sport: l.sport, look: l.kind === "player" ? [l.team, legName(l.game)] : [legName(l.pick), legName(l.game)] }))
    : pick.props.map((q) => ({ kind: "prop", q, text: q.player, sport: pick.sport, look: [q.team] }));
  const games = new Map(), lost = [];
  for (const leg of legs) {
    let hit = null;
    for (const t of leg.look.filter(Boolean)) {
      // a game we already have saves a trip to ESPN
      const known = [...games.values()].find((g) => teamScore(t, g.hit.e.home) || teamScore(t, g.hit.e.away));
      if (known) { const h = teamScore(t, known.hit.e.home), a = teamScore(t, known.hit.e.away); hit = { e: known.hit.e, side: h > a ? "home" : a > h ? "away" : null }; break; }
      if (games.size < 6 && (hit = await find(t, leg.sport))) break;
    }
    if (!hit) { lost.push(leg.text); continue; }
    if (!games.has(hit.e.id)) games.set(hit.e.id, { hit, legs: [] });
    games.get(hit.e.id).legs.push({ ...leg, side: hit.side });
  }
  const out = [];
  for (const { hit, legs: here } of games.values()) {
    const e = hit.e;
    const sum = await getJSON(`${ESPN}/${LEAGUES[e.league].path}/summary?event=${e.id}`).catch(() => ({}));
    const byTeam = (t) => (((sum.injuries || []).find((x) => x.team && String(x.team.id) === String(t.id))) || { injuries: [] }).injuries || [];
    const inj = (sum.injuries || []).flatMap((x) => x.injuries || []);
    const players = here.map((leg) => {
      if (leg.kind === "prop") return playerStatus(inj, leg.q.player);
      if (leg.kind === "player") {
        // anyone on the report whose full name is in the leg
        const said = nz(leg.text), i = inj.find((x) => x.athlete && x.athlete.displayName && said.includes(nz(x.athlete.displayName)));
        const st = i ? { status: i.status, what: (i.details && i.details.type) || "" } : playerStatus(inj, legName(leg.text));
        return { player: leg.text, status: st.status, what: st.what };
      }
      const t = leg.side && e[leg.side];
      if (!t) return { player: leg.text, team: { abbr: "", out: 0, doubtful: 0, questionable: 0, qb: null, names: [] } };
      const rows = injRows(byTeam(t)).now.filter((i) => !i.inactive), is = (r, w) => r.status.toLowerCase() === w;
      const qb = rows.find((r) => r.qb);
      return { player: leg.text, team: { abbr: t.abbr, out: rows.filter((r) => is(r, "out")).length, doubtful: rows.filter((r) => is(r, "doubtful")).length, questionable: rows.filter((r) => is(r, "questionable")).length,
        qb: qb ? `${qb.name} (${qb.status})` : null, names: rows.filter((r) => is(r, "out") || is(r, "doubtful")).slice(0, 3).map((r) => `${r.pos} ${r.name}`) } };
    });
    out.push({ game: gameInfo(e, null), players, weather: await weatherData(book, e).catch(() => null), line: gameLineData(hit) });
  }
  if (!out.length && !lost.length) return { found: false };
  return { found: true, kind: "parlay", longshot: pick.type === "longshot", pick: pickText(pick), games: out, lost };
}

// ---------- the same data as text (when a card can't be drawn) ----------

const teamLegLine = (p) => { const t = p.team, n = t.out + t.doubtful;
  return `${t.qb ? "🚨" : n ? "⚠️" : "✅"} **${p.player}**: ${t.qb ? `QB ${t.qb}. ` : ""}${n || t.questionable ? `${t.out} out, ${t.doubtful} doubtful, ${t.questionable} questionable${t.names.length ? ` (${t.names.join(", ")})` : ""}` : "no key cuts on the report"}`; };
const statusLine = (p) => p.team ? teamLegLine(p) : (p.status ? `⚠️ **${p.player}**: ${p.status}${p.what ? ` (${p.what})` : ""}` : `✅ **${p.player}**: not on the injury report`);
function teamInjText(t) {
  if (!t.now.length && !t.ir.length) return "No one on the injury report.";
  const rows = t.now.slice(0, 10).map((i) => `${i.qb ? "🚨 " : ""}**${i.status}** · ${i.pos} ${i.name}${i.what ? ` (${i.what})` : ""}`);
  if (t.now.length > 10) rows.push(`+${t.now.length - 10} more`);
  if (t.ir.length) rows.push(`_${t.ir.length} on IR / long-term: ${t.ir.slice(0, 4).join(", ")}${t.ir.length > 4 ? "…" : ""}_`);
  return rows.join("\n");
}
function weatherText(w) {
  if (!w) return null;
  if (w.indoor) return `Indoors at ${w.venue}. Weather is not a factor.`;
  if (w.unknown) return `Outdoors at ${w.venue}. Kickoff is past the forecast window; check back closer to the game.`;
  const base = `${w.temp}°F, wind ${w.wind} mph (gusts ${w.gust}), ${w.pop}% chance of precipitation`;
  return w.flags.length ? `⚠️ **Flag:** ${w.flags.join(" · ")}\n${base} at ${w.venue}.` : `Clear to cook: ${base} at ${w.venue}.`;
}
function restText(r) {
  if (!r) return null;
  if (r.kind === "nfl") return r.teams.map((t) => `${t.abbr} ${t.bye ? "off a bye" : `on ${t.days} days rest${t.short ? " (short week)" : ""}`}${t.roadAgain ? ", on the road for a second straight week" : ""}`).join("\n");
  const b = r.teams.filter((t) => t.b2b);
  return b.length ? b.map((t) => `${t.abbr} on a back-to-back${t.miles ? `, ${t.miles} miles from ${t.from}` : t.from ? `, in from ${t.from}` : ""}`).join("\n") : "Neither team played yesterday.";
}
function lineText(l) {
  if (!l || l.none) return "No market line posted on ESPN yet.";
  const s = (v) => (v == null ? "?" : v === 0 ? "PK" : sign(v)), out = [];
  if (l.game) {
    if (l.spread) out.push(`Spread: ${l.spread.openText} at open → **${l.spread.nowText}** now`);
  } else if (l.spread) out.push(`Spread: ${l.team} ${s(l.spread.open)} at open → **${s(l.spread.now)}** now`);
  if (l.edge) out.push(l.edge.n > 0 ? `✅ We got ${l.edge.n} better than the market.` : l.edge.n < 0 ? `⚠️ The market is ${-l.edge.n} better than our ticket right now.` : "Our number matches the market.");
  if (l.total) out.push(`Total: ${l.total.open ?? "?"} at open → **${l.total.now}** now`);
  return out.join("\n") + (l.provider ? `\n_${l.provider}_` : "");
}
const gameHead = (g) => `**${g.league} · ${g.short}** · ${g.day}, ${g.kickoff}`;

export function stationEmbed(station, d) {
  if (!d || !d.found) return null;
  const foot = (t) => ({ text: `${t} Automated.` });
  if (d.kind === "parlay") {
    if (station === "butcher") return { color: 0xb91c1c, title: `🔪 The Butcher's block: ${d.pick}`, description: [...d.games.map((g) => `${gameHead(g.game)}\n${g.players.map(statusLine).join("\n")}`), d.lost.length ? `❔ Couldn't place in a game we track: ${d.lost.join(", ")}` : ""].filter(Boolean).join("\n\n").slice(0, 4000), footer: foot("Injuries: ESPN.") };
    if (station === "garde") { const w = d.games.filter((g) => g.weather); return w.length ? { color: COLOR.garde, title: "🌦️ Weather Manager: the forecast", description: w.map((g) => `${gameHead(g.game)}\n${weatherText(g.weather)}`).join("\n\n").slice(0, 4000), footer: foot("Weather: Open-Meteo.") } : null; }
    if (station === "line") return !d.games.length ? null : { color: COLOR.line, title: "📈 Line Cook: the games", description: d.games.map((g) => `${gameHead(g.game)}\n${lineText(g.line)}`).join("\n\n").slice(0, 4000), footer: foot("Lines: ESPN (DraftKings).") };
    return null;
  }
  const head = gameHead(d.game);
  if (station === "butcher") {
    const fields = d.butcher.players.map((p) => ({ name: `🔪 ${p.player}`, value: p.status ? `⚠️ **${p.status}**${p.what ? ` (${p.what})` : ""}. Check his status before lock.` : "✅ Not on the injury report." }));
    for (const t of d.butcher.teams) fields.push({ name: `${t.abbr} injuries${t.role ? ` (${t.role})` : ""}`, value: teamInjText(t).slice(0, 1020) });
    return { color: 0xb91c1c, title: `🔪 The Butcher's block: ${d.pick}`, description: head, fields, footer: foot("Injuries: ESPN.") };
  }
  if (station === "garde") {
    const fields = [];
    const w = weatherText(d.weather), r = restText(d.rest);
    if (w) fields.push({ name: "🌦️ Weather", value: w.slice(0, 1020) });
    if (r) fields.push({ name: "🧳 Rest and travel", value: r.slice(0, 1020) });
    return fields.length ? { color: COLOR.garde, title: `🌦️ Weather Manager: ${d.pick}`, description: head, fields, footer: foot("Weather: Open-Meteo for the game window. Schedule: ESPN.") } : null;
  }
  if (station === "line") return { color: COLOR.line, title: `📈 Line Cook: ${d.pick}`, description: `${head}\n\n${lineText(d.line)}`, footer: foot("Lines: ESPN (DraftKings).") };
  return null;
}

// ---------- who posts what, in order ----------

export const STATIONS = {
  expo: { name: "Expo", channel: "pass" },
  butcher: { name: "Butcher", channel: "pass" },
  garde: { name: "Weather Manager", channel: "pass" },
  line: { name: "Line Cook", channel: "pass" },
  result: { name: "Dishwasher", channel: "tab" },
};
// Single plays are just the play: #the-pass gets the ticket and nothing else.
// Props and long shots still get the injury, weather and line cards in their own rooms.
export const isSinglePlay = (p) => !(p && (p.type === "prop" || p.type === "longshot"));
// Owner's call (Dec 19): props and parlays post the ticket only for now. Butcher, Weather Manager and
// Line Cook cards are paused in #the-pastry-case and #the-smoker. Set to true to bring them back.
export const PREP_CARDS = false;
const ticketOnly = (p) => isSinglePlay(p) || !PREP_CARDS;
export const stationsFor = (p) => (ticketOnly(p) ? ["expo"] : ["expo", "butcher", "garde", "line"]);

// Post one station's part: the picture the site drew, or the text version.
export async function postStation(env, book, station, pick, { png, data, all, edit } = {}) {
  const st = STATIONS[station];
  if (!st) return false;
  const channel = station === "result" ? st.channel : pickChannel(env, pick);
  const said = station === "expo" ? `**ORDER UP** · ${pickText(pick)} · ${pick.units}u` + (pick.chef ? ` · Chef ${pick.chef}` : "")
    : station === "result" ? resultSaid(pick) : "";
  // A pick was edited on the site: redraw the same Discord post in place. Only posts we kept the id of.
  if (edit) {
    const was = JSON.parse((await book.metaGet(postedKey(pick.id, station))) || "null");
    if (!was || !png) return false;
    return editImage(env, was.channel || channel, was.id, png, said);
  }
  if (ticketOnly(pick) && station !== "expo" && station !== "result") return false; // ticket only: no prep cards
  let sent;
  if (png) sent = await postImage(env, channel, st.name, png, said);
  else if (station === "expo") sent = await expoPick(env, pick);
  else if (station === "result") sent = await expoResult(env, pick, all || [pick]);
  else {
    const embed = stationEmbed(station, data || (await prepData(book, pick)));
    sent = embed ? await post(env, channel, st.name, embed) : false;
  }
  await remember(book, pick.id, station, channel, sent);
  return sent;
}

// The text path: each chef posts on his own, one after the other.
export async function prepPick(env, book, pick) {
  if (ticketOnly(pick)) return { found: false }; // ticket only: single plays always, props and parlays while paused
  const data = await prepData(book, pick);
  if (!data.found) return { found: false };
  for (const station of ["butcher", "garde", "line"]) {
    const embed = stationEmbed(station, data);
    if (embed) await post(env, pickChannel(env, pick), STATIONS[station].name, embed);
  }
  return { found: true };
}

// ---------- the clock ----------

export async function runScheduled(cron, env, book, now = new Date()) {
  if (cron === "*/5 * * * *") return plateSweep(env, book); // cards nobody drew in time go out as text
  if (cron === "0 13 * * *") return dishwasherRecap(env, book);
  if (cron === "0 15 * * *") return gardeManger(env, book);
  await dishwasherGrade(env, book);
  const h = now.getUTCHours();
  if (h % 2 === 0 && (h >= 14 || h <= 2)) await lineCook(env, book); // every two hours, 9am to 9pm ET
}
