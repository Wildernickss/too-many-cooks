import { DurableObject } from "cloudflare:workers";
import SEED from "./seed.json";
import { adoptPost, postedStations, etDate, expoPick, expoResult, runScheduled, dishwasherGrade, dishwasherRecap, lineCook, gardeManger, prepPick, prepData, postStation, clearPrep, ladderToTab, stationsFor, STATIONS, gradeReport, recordWith, plateQueue, platePost, plateSweep, ladderConnected, postLadder, announceConnected, postAnnounce } from "./kitchen.js";
import { fromOurWorkflow } from "./github.js";
import { readSlip } from "./slip.js";
import { plateNow, redrawPicks, hasPlateTicket, SAMPLE } from "./plate.js";
import { getLadder, changeLadder, ladderDone } from "./ladder.js";
import { quantApi } from "./quant.js";
import { bakedinApi } from "./bakedin.js";
import { mothesisApi } from "./mothesis.js";
import { picksRoute, picksFetch } from "./picks.js";

const RESULTS = ["pending", "win", "loss", "push"];
const str = (v, n) => (v == null ? "" : String(v)).trim().slice(0, n);

// The Executive Chefs (the Discord role, Dec 18 2026). Every pick is tagged with the chef who posted it,
// chosen from this list on the pick form. Since Dec 24 the chef signs the pick ticket in Discord (the
// VIP rooms); the public site and the result cards still never carry it. Keep it in step
// with the Executive Chef role in Discord when someone joins or leaves.
export const CHEFS = ["Wildernickss", "acandrew77", "chewy", "Cryptocowboy", "Ctbro93", "fitzcarlton1993", "Skillz25", "Smacked247", "stanielnotdaniel69", "Spoonie Luv", "maudddi"];
const publicPick = ({ chef, ...p }) => p; // what the public sees: no chef

// Clean a pick before it is stored. Returns null when it is not a valid pick.
function clean(d, old) {
  if (!d || typeof d !== "object") return null;
  const m = { ...(old || {}), ...d };
  const date = str(m.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const type = ["bonus", "longshot", "prop"].includes(m.type) ? m.type : "potd";
  const units = Number(m.units);
  if (!(units > 0 && units <= 10)) return null;
  // Long shots (the Pitmaster) carry one or more legs, team sides or player props, and their odds.
  let legs = [], odds = "";
  if (type === "longshot") {
    legs = (Array.isArray(m.legs) ? m.legs : []).slice(0, 15).map((l) => ({
      kind: l && l.kind === "player" ? "player" : "team",
      sport: str(l && l.sport, 24) || "Other",
      pick: str(l && l.pick, 60),
      game: str(l && l.game, 60),
      team: l && l.kind === "player" ? str(l.team, 40) : "",
    })).filter((l) => l.pick);
    odds = str(m.odds, 8).replace(/^(?=\d)/, "+");
    if (!legs.length || !/^[+-]\d{3,6}$/.test(odds)) return null; // any parlay price, plus or minus money
  }
  // Props (the Pastry Chef): one or more legs, each one player, one stat, over/under/yes.
  // One leg is a straight prop; two or more is a prop parlay, which needs its odds.
  let props = null, podds = "";
  if (type === "prop") {
    const raw = Array.isArray(m.props) ? m.props : m.prop ? [m.prop] : [];
    props = raw.slice(0, 10).map((q) => {
      q = q || {};
      const side = ["over", "under", "yes"].includes(q.side) ? q.side : "";
      return { player: str(q.player, 40), team: str(q.team, 30), market: str(q.market, 40), side, num: side === "yes" ? "" : str(q.num, 8) };
    });
    if (!props.length || props.some((q) => !q.player || !q.market || !q.side || (q.side !== "yes" && !/^\d+(\.\d)?$/.test(q.num)))) return null;
    podds = str(m.odds, 6);
    if (props.length > 1 ? !/^[+-]\d{3,5}$/.test(podds) : podds && !/^[+-]\d{3,5}$/.test(podds)) return null;
  }
  // Singles (Chef's Special, Side dish) carry the price they were bet at, so a win pays what it paid.
  // Optional, because picks posted before the form asked for it have none.
  let sodds = "";
  if (type === "potd" || type === "bonus") {
    sodds = str(m.odds, 6).replace(/\u2212/g, "-");
    if (sodds && !(/^[+-]\d{3,5}$/.test(sodds) && Number(sodds.slice(1)) >= 100)) return null;
  }
  const team = (props && (props.length === 1 ? props[0].player : props.length + "-leg prop parlay")) || str(m.team, 40) || (type === "longshot" ? (legs.length === 1 ? legs[0].pick.slice(0, 40) : legs.length + "-leg parlay") : "");
  if (!team) return null;
  const sports = [...new Set(legs.map((l) => l.sport))];
  return {
    date,
    type,
    sport: type === "longshot" ? (sports.length === 1 ? sports[0] : "Multi-sport") : str(m.sport, 24) || "Other",
    team,
    line: type === "longshot" ? odds : props ? (props.length > 1 ? podds : props[0].side === "yes" ? "yes" : props[0].side[0] + props[0].num) : str(m.line, 16),
    units,
    matchup: str(m.matchup, 60),
    note: str(m.note, 600),
    ...(type === "longshot" ? { legs, odds } : {}),
    ...(props ? { props, odds: podds } : {}),
    ...(sodds ? { odds: sodds } : {}),
    ...(CHEFS.includes(m.chef) ? { chef: m.chef } : {}),
    result: RESULTS.includes(m.result) ? m.result : "pending",
    final: str(m.final, 40),
    // The all-time record when this pick was graded (set by the server, shown on its result card).
    ...(RESULTS.includes(m.result) && m.result !== "pending" && m.rec ? { rec: str(m.rec, 40) } : {}),
    createdAt: str(m.createdAt, 30) || new Date().toISOString(),
  };
}

// Test picks to remove from the record (the Nov 30 Bucs -3.5 test).
const REMOVED = ["cbba006b-8c3f-4ed2-8d5b-89f3cf00598f"];

// One small SQLite-backed object holds every pick.
export class PickBook extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS picks (id TEXT PRIMARY KEY, data TEXT NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)");
    // Each seed pick is added once, so picks added to seed.json later also land, and a pick
    // deleted on the site is never brought back.
    for (const { id, ...p } of SEED) {
      if (sql.exec("SELECT v FROM meta WHERE k = ?", "seed:" + id).toArray().length) {
        // A grade added to seed.json later fills in a pick that is still pending, nothing else.
        if (p.result && p.result !== "pending") {
          const row = sql.exec("SELECT data FROM picks WHERE id = ?", id).toArray()[0];
          const cur = row && JSON.parse(row.data);
          if (cur && cur.result === "pending")
            sql.exec("UPDATE picks SET data = ? WHERE id = ?", JSON.stringify({ ...cur, result: p.result, final: p.final || cur.final }), id);
        }
        continue;
      }
      const c = clean(p);
      if (c) sql.exec("INSERT OR IGNORE INTO picks (id, data) VALUES (?, ?)", id, JSON.stringify(c));
      sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES (?, '1')", "seed:" + id);
    }
    // Picks removed for good (tests that should never count), once per id.
    for (const id of REMOVED) {
      if (sql.exec("SELECT v FROM meta WHERE k = ?", "removed:" + id).toArray().length) continue;
      sql.exec("DELETE FROM picks WHERE id = ?", id);
      sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES (?, '1')", "removed:" + id);
    }
  }
  // Only the "picks-board" instance gets requests here: the Quant Dashboard board (src/picks.js).
  fetch(request) {
    return picksFetch(this.ctx.storage.sql, request);
  }
  list() {
    return this.ctx.storage.sql.exec("SELECT id, data FROM picks").toArray().map((r) => ({ id: r.id, ...JSON.parse(r.data) }));
  }
  get(id) {
    const r = this.ctx.storage.sql.exec("SELECT data FROM picks WHERE id = ?", id).toArray()[0];
    return r ? JSON.parse(r.data) : null;
  }
  put(id, data) {
    this.ctx.storage.sql.exec("INSERT INTO picks (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data", id, JSON.stringify(data));
    return { id, ...data };
  }
  remove(id) {
    this.ctx.storage.sql.exec("DELETE FROM picks WHERE id = ?", id);
  }
  // Small notes the kitchen stations keep (what was already posted, cached city locations).
  metaGet(k) {
    const r = this.ctx.storage.sql.exec("SELECT v FROM meta WHERE k = ?", k).toArray()[0];
    return r ? r.v : null;
  }
  metaSet(k, v) {
    this.ctx.storage.sql.exec("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, String(v));
  }
  // Every note whose key starts with a prefix, oldest key first (the plating queue).
  metaList(prefix) {
    return this.ctx.storage.sql.exec("SELECT k, v FROM meta WHERE k >= ? AND k < ? ORDER BY k LIMIT 50", prefix, prefix + "\uffff").toArray().map((r) => ({ k: r.k, v: r.v }));
  }
  // Read a note and remove it in one step, so two callers can never both get it.
  metaTake(k) {
    const r = this.ctx.storage.sql.exec("DELETE FROM meta WHERE k = ? RETURNING v", k).toArray()[0];
    return r ? r.v : null;
  }
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}
async function isAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const h = request.headers.get("authorization") || "";
  if (!h.startsWith("Bearer ")) return false;
  return sameSecret(h.slice(7), env.ADMIN_PASSWORD);
}
async function body(request) {
  try { return await request.json(); } catch { return null; }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // The Quant Dashboard: the daily picks board (src/picks.js, built from picks/), its own pages and
    // data under /quant/ (/picks/ redirects there). The earlier research-run page is /quant-old.
    const p0 = url.pathname;
    if (p0 === "/quant" || p0.startsWith("/quant/") || p0 === "/picks" || p0.startsWith("/picks/")) return picksRoute(request, env);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    // Which deploy is live, so an open Kitchen page can tell it is out of date.
    if (url.pathname === "/api/version") return json({ v: (env.CF_VERSION && env.CF_VERSION.id) || "dev" });
    const book = env.BOOK.get(env.BOOK.idFromName("main"));
    const path = url.pathname.replace(/\/+$/, "");
    const method = request.method;

    // Open picks are for VIP members in Discord. The public gets graded picks and a count of
    // today's open ones; signed in as admin you see everything.
    if (path === "/api/picks" && method === "GET") {
      const all = await book.list(), ladder = await getLadder(book);
      if (await isAdmin(request, env)) return json({ picks: all, admin: true, chefs: CHEFS, ladder });
      const today = etDate();
      return json({
        picks: all.filter((p) => p.result !== "pending").map(publicPick),
        locked: all.filter((p) => p.result === "pending" && p.date === today).length,
        // The Lucky 7 Ladder shows to everyone when it is a free ladder or once it is over; a ladder
        // that is not free stays with the Kitchen login while it is still climbing, like open picks.
        ladder: ladder && (ladder.free || ladderDone(ladder)) ? ladder : null,
      });
    }

    if (path === "/api/login" && method === "POST") {
      if (!env.ADMIN_PASSWORD) return json({ error: "Posting is not set up yet. Add the ADMIN_PASSWORD secret in Cloudflare." }, 503);
      const b = await body(request);
      if (b && typeof b.password === "string" && (await sameSecret(b.password, env.ADMIN_PASSWORD))) return json({ ok: true });
      await new Promise((r) => setTimeout(r, 800));
      return json({ error: "Wrong password." }, 401);
    }

    // The Quant Dashboard (src/quant.js): research runs and the simulated ledger. Reading needs the
    // Kitchen login; a research run may also write with the QUANT_KEY secret, or as the repo's own
    // "Quant runs" GitHub job (.github/workflows/quant.yml, OIDC, no secret), which opens nothing else.
    if (path.startsWith("/api/quant/")) {
      const admin = await isAdmin(request, env);
      const key = request.headers.get("x-quant-key") || "";
      const canWrite = admin || (!!env.QUANT_KEY && !!key && (await sameSecret(key, env.QUANT_KEY))) || (await fromOurWorkflow(request, env, undefined, "quant.yml"));
      return quantApi({ path, method, request, book, json, admin, canWrite });
    }

    // Dr. Mothesis's bot (src/mothesis.js): his reports come in with the MOTHESIS_KEY secret; reading needs the Kitchen login.
    if (path === "/api/mothesis" || path.startsWith("/api/mothesis/")) {
      const bot = !!env.MOTHESIS_KEY && (await sameSecret(request.headers.get("x-bot-key") || "", env.MOTHESIS_KEY));
      return mothesisApi({ path, method, request, book, json, admin: await isAdmin(request, env), bot });
    }

    // BakedIn (src/bakedin.js): everything that is not sports, with its own plays and its own units book.
    // The public reads closed plays; posting and open plays need the Kitchen login.
    if (path === "/api/bakedin" || path.startsWith("/api/bakedin/"))
      return bakedinApi({ path, method, request, url, env, book, json, admin: await isAdmin(request, env) });

    // The plating queue: scheduled posts waiting to be drawn as cards. The site draws them itself
    // in a browser Cloudflare lends it (src/plate.js); that page sends each picture back here with
    // a short-lived pass. Also open to the Kitchen login and to this repo's manual GitHub check.
    const pq = path.match(/^\/api\/kitchen\/queue(?:\/([a-z0-9-]{1,40}))?$/);
    if (pq) {
      const sending = pq[1] && method === "POST" && (await hasPlateTicket(request, env));
      if (!(sending || (await isAdmin(request, env)) || (await fromOurWorkflow(request, env)))) return json({ error: "Not allowed." }, 401);
      if (!pq[1] && method === "GET") return json({ items: await plateQueue(book) });
      if (pq[1] && method === "POST") {
        const png = await request.arrayBuffer();
        const b = new Uint8Array(png, 0, Math.min(8, png.byteLength));
        if (png.byteLength > 8e6 || b[0] !== 0x89 || b[1] !== 0x50) return json({ error: "That isn't a PNG card." }, 400);
        const ok = await platePost(env, book, pq[1], png);
        return ok === null ? json({ gone: true }, 404) : json({ ok: !!ok }, ok ? 200 : 502);
      }
      return json({ error: "Not found." }, 404);
    }

    // Draw now: POST /api/kitchen/plate draws whatever is waiting; /api/kitchen/draw-test is a dry
    // run that draws a sample and posts nothing. Kitchen login or this repo's manual GitHub check.
    const pn = path.match(/^\/api\/kitchen\/(plate|draw-test|grade-now|redraw|clear-prep|ladder-tab|status)$/);
    if (pn && method === "POST") {
      if (!((await isAdmin(request, env)) || (await fromOurWorkflow(request, env)))) return json({ error: "Not allowed." }, 401);
      const t0 = Date.now();
      // redraw?type=prop&station=expo: after a card design changes, redraw the open picks' posts
      // (station=result redraws graded picks' result cards in #the-tab instead)
      // that are already up in Discord and swap them in place.
      if (pn[1] === "redraw") {
        try {
          // type=all takes every pick type; date=YYYY-MM-DD keeps it to one day's picks.
          const type = (url.searchParams.get("type") || "").replace(/^all$/, ""), day = url.searchParams.get("date") || "", want = (url.searchParams.get("station") || "expo").split(",");
          const jobs = [];
          for (const p of (await book.list()).filter((x) => (x.result === "pending" || want.includes("result")) && (!type || x.type === type) && (!day || x.date === day))) {
            const up = (await postedStations(book, p.id)).filter((st) => want.includes(st));
            if (up.length) jobs.push({ pick: p, stations: up }); // the ticket carries the chef; the result card never draws him
          }
          return json({ ok: true, redrawn: await redrawPicks(env, jobs), ms: Date.now() - t0 });
        } catch (e) { return json({ ok: false, error: String((e && e.message) || e).slice(0, 300) }, 502); }
      }
      // ladder-tab: send any graded Lucky 7 play that isn't in #the-tab yet. status: when the morning tab last ran.
      if (pn[1] === "ladder-tab") {
        try { const n = await ladderToTab(env, book, await getLadder(book)); return json({ ok: true, sent: n, ms: Date.now() - t0 }); }
        catch (e) { return json({ ok: false, error: String((e && e.message) || e).slice(0, 300) }, 502); }
      }
      if (pn[1] === "status") return json({ ok: true, recap: await book.metaGet("recap"), waiting: (await plateQueue(book)).map((q) => ({ id: q.id, station: q.station, at: new Date(q.at).toISOString() })) });
      // clear-prep: delete the Butcher, Weather Manager and Line Cook posts of props and parlays (tickets stay).
      if (pn[1] === "clear-prep") {
        try { return json({ ok: true, ...(await clearPrep(env, book)), ms: Date.now() - t0 }); }
        catch (e) { return json({ ok: false, error: String((e && e.message) || e).slice(0, 300) }, 502); }
      }
      // grade-now: the same grading pass the clock runs every hour, with a note on each open pick first.
      if (pn[1] === "grade-now") {
        try {
          const before = await gradeReport(book);
          const graded = await dishwasherGrade(env, book);
          const drawn = env.BROWSER && env.PLATING !== "off" ? await plateNow(env, await plateQueue(book)).catch((e) => String(e.message || e)) : [];
          return json({ ok: true, before, graded, drawn, ms: Date.now() - t0 });
        } catch (e) { return json({ ok: false, error: String((e && e.message) || e).slice(0, 300) }, 502); }
      }
      try { return json({ ok: true, drawn: await plateNow(env, pn[1] === "plate" ? await plateQueue(book) : [SAMPLE]), ms: Date.now() - t0 }); }
      catch (e) { return json({ ok: false, error: String((e && e.message) || e).slice(0, 300), ms: Date.now() - t0 }, 502); }
    }

    // Everything below changes picks and needs the admin password. The one exception is the site's
    // own plating page, which may read a pick's prep and swap a card that is already posted.
    const swapping = (method === "GET" && /^\/api\/picks\/[A-Za-z0-9_.-]{1,80}\/prep$/.test(path))
      || (method === "POST" && /^\/api\/picks\/[A-Za-z0-9_.-]{1,80}\/post\/[a-z]+$/.test(path) && url.searchParams.get("edit") === "1");
    if (!((await isAdmin(request, env)) || (swapping && (await hasPlateTicket(request, env))))) return json({ error: "Not allowed." }, 401);

    // The Lucky 7 Ladder (src/ladder.js): read it, change it, post its card to the ladder channel.
    if (path === "/api/ladder" && method === "GET") return json({ ladder: await getLadder(book), connected: ladderConnected(env) });
    if (path === "/api/ladder" && method === "POST") {
      const out = await changeLadder(book, await body(request), etDate());
      // A play graded hit or bust also goes to #the-tab as a result card (once per play).
      if (!out.error && out.ladder) ctx.waitUntil(ladderToTab(env, book, out.ladder).then((n) => n && env.BROWSER && env.PLATING !== "off" ? plateQueue(book).then((q) => plateNow(env, q)) : 0).catch(() => {}));
      return out.error ? json({ error: out.error }, 400) : json({ ladder: out.ladder, connected: ladderConnected(env) });
    }
    if (path === "/api/ladder/post" && method === "POST") {
      if (!ladderConnected(env)) return json({ error: "The ladder channel isn't connected yet. Add the DISCORD_WEBHOOK_LADDER secret in Cloudflare." }, 503);
      const png = await request.arrayBuffer();
      const b = new Uint8Array(png, 0, Math.min(8, png.byteLength));
      if (png.byteLength > 8e6 || b[0] !== 0x89 || b[1] !== 0x50) return json({ error: "That isn't a PNG card." }, 400);
      const ok = await postLadder(env, png).catch(() => false);
      return json({ ok: !!ok }, ok ? 200 : 502);
    }

    // #announcements: a post from X, pasted as a link, goes up with or without an @everyone ping.
    if (path === "/api/announce" && method === "GET") return json({ connected: announceConnected(env) });
    if (path === "/api/announce" && method === "POST") {
      const b = (await body(request)) || {};
      const out = await postAnnounce(env, book, b.link, { everyone: b.everyone !== false, again: b.again === true });
      return out.error ? json({ error: out.error, dup: !!out.dup }, out.status) : json(out);
    }

    if (path === "/api/picks" && method === "POST") {
      const raw = await body(request);
      const c = clean(raw);
      if (!c) return json({ error: "That pick is missing a date, a team or valid units." }, 400);
      if (!c.chef) return json({ error: "Pick which chef is posting." }, 400);
      const pick = await book.put(crypto.randomUUID(), c);
      // With graphics on, the site draws each chef's card and sends them one by one (below).
      // Otherwise the chefs post text right away, each on his own.
      if (!(raw && raw.graphics))
        ctx.waitUntil((async () => {
          await Promise.resolve(expoPick(env, pick)).catch(() => {});
          if (pick.type !== "longshot") await prepPick(env, book, pick).catch(() => {});
        })());
      return json({ pick, stations: stationsFor(pick) }, 201);
    }
    // Everything the chefs found for one pick, as data for the cards.
    const pp = path.match(/^\/api\/picks\/([A-Za-z0-9_.-]{1,80})\/prep$/);
    if (pp && method === "GET") {
      const pick = await book.get(pp[1]);
      if (!pick) return json({ error: "That pick no longer exists." }, 404);
      try { return json({ data: await prepData(book, pick) }); }
      catch (e) { return json({ data: { found: false }, error: String(e.message || e) }); }
    }
    // Which of a pick's Discord posts the site can fix in place.
    const pd = path.match(/^\/api\/picks\/([A-Za-z0-9_.-]{1,80})\/posted$/);
    if (pd && method === "GET") return json({ posted: await postedStations(book, pd[1]) });
    // A bet slip screenshot in the body: Cloudflare's AI reads it and the Kitchen page fills the pick
    // form with what it found. Nothing is saved or posted here, and the picture is not kept.
    if (path === "/api/slip" && method === "POST") {
      const type = (request.headers.get("content-type") || "").split(";")[0].trim();
      if (type !== "image/jpeg" && type !== "image/png") return json({ error: "Send a JPEG or PNG screenshot." }, 400);
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.length < 500 || bytes.length > 3_000_000) return json({ error: "That picture is too small or too big." }, 400);
      const got = await readSlip(env, bytes, type);
      return got.slip ? json({ slip: got.slip }) : json({ error: got.error }, 422);
    }
    // One chef's post: a PNG card in the body, or nothing for the text version.
    const ps = path.match(/^\/api\/picks\/([A-Za-z0-9_.-]{1,80})\/post\/([a-z]+)$/);
    if (ps && method === "POST") {
      const [, id, station] = ps;
      if (!STATIONS[station]) return json({ error: "No such station." }, 404);
      const pick = await book.get(id);
      if (!pick) return json({ error: "That pick no longer exists." }, 404);
      let png = null;
      if ((request.headers.get("content-type") || "").startsWith("image/png")) {
        png = await request.arrayBuffer();
        const b = new Uint8Array(png, 0, Math.min(8, png.byteLength));
        if (png.byteLength > 8e6 || b[0] !== 0x89 || b[1] !== 0x50) return json({ error: "That isn't a PNG card." }, 400);
      }
      const edit = url.searchParams.get("edit") === "1"; // fix the post that is already up, don't send a new one
      const ok = await postStation(env, book, station, { id, ...pick }, { png, edit, all: station === "result" ? await book.list() : undefined }).catch(() => false);
      return json({ ok: !!ok }, ok ? 200 : 502);
    }
    // Run a station by hand: POST /api/kitchen/grade | recap | line | prep
    const k = path.match(/^\/api\/kitchen\/(grade|recap|line|prep|sweep)$/);
    if (k && method === "POST") {
      const job = { grade: dishwasherGrade, recap: dishwasherRecap, line: lineCook, prep: gardeManger, sweep: (e, b) => plateSweep(e, b, 0) }[k[1]];
      try { return json({ ok: true, result: await job(env, book) }); }
      catch (e) { return json({ error: String(e.message || e) }, 502); }
    }
    const m = path.match(/^\/api\/picks\/([A-Za-z0-9_.-]{1,80})$/);
    if (m) {
      const id = m[1];
      if (method === "DELETE") { await book.remove(id); return json({ ok: true }); }
      if (method === "PUT" || method === "PATCH") {
        const old = await book.get(id);
        if (!old) return json({ error: "That pick no longer exists." }, 404);
        const raw = await body(request);
        if (raw && typeof raw === "object") delete raw.rec; // the record is the server's to stamp
        const discord = raw && typeof raw.discord === "string" ? raw.discord : "";
        const c = clean(raw, method === "PATCH" ? old : { createdAt: old.createdAt, rec: old.rec });
        if (!c) return json({ error: "That pick is missing a date, a team or valid units." }, 400);
        const all = await book.list();
        // Graded just now: stamp the record as it stands with this pick in it. A changed grade restamps.
        if (c.result !== "pending" && (old.result !== c.result || !c.rec)) c.rec = recordWith(all, { id, ...c });
        const pick = await book.put(id, c);
        if (old.result === "pending" && pick.result !== "pending" && !(raw && raw.graphics))
          ctx.waitUntil(Promise.resolve(expoResult(env, pick, all)).catch(() => {}));
        if (discord && !(await adoptPost(env, book, pick, discord))) return json({ pick, posted: await postedStations(book, id), error: "Saved, but that doesn't look like a Discord message link." });
        // Which of this pick's Discord posts the site can fix in place after an edit.
        return json({ pick, posted: await postedStations(book, id) });
      }
    }
    return json({ error: "Not found." }, 404);
  },
  async scheduled(controller, env, ctx) {
    const book = env.BOOK.get(env.BOOK.idFromName("main"));
    // Run the station, then draw whatever is waiting. A card that can't be drawn stays queued: the
    // next five-minute tick tries again, and after 25 minutes it posts as text.
    ctx.waitUntil((async () => {
      const sweep = controller.cron === "*/5 * * * *";
      if (!sweep) await runScheduled(controller.cron, env, book).catch(() => {});
      if (env.BROWSER && env.PLATING !== "off") await plateQueue(book).then((q) => plateNow(env, q)).catch(() => {});
      if (sweep) await runScheduled(controller.cron, env, book).catch(() => {});
    })());
  },
};
