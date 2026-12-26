// BakedIn (public/bakedin.html): everything that is not sports. Its plays, its own units book and its
// own Discord room, kept apart from the sports picks on purpose (owner, Dec 26 2026). Plays are posted
// only from the BakedIn page, never from the Kitchen bar on the main page.
//
// The first kind of play is a leveraged position (a long or short with an entry, a stop, a target and
// a liquidation price). It is graded in units risked: one unit is what the play loses if the stop is
// hit, so a close at the target pays (target - entry) / (entry - stop) units per unit risked.
// Graded on price only, at the exit the chef posts; funding and fees are not counted.
//
// Everything is one note in the pick book ("baked:plays"). The public sees closed plays and a count of
// open ones (open plays are for VIP members in Discord, like open picks); the chef's name never
// leaves the Kitchen login and the Discord ticket.
import { READERS, parseReply } from "./slip.js";

// Who can sign a BakedIn play. Not the Executive Chef list: sports chefs don't post here.
export const BAKERS = ["Dr. Mothesis"];
const KEY = "baked:plays";
const str = (v, n) => (v == null ? "" : String(v)).replace(/\s+/g, " ").trim().slice(0, n);
const num = (v) => { const n = Number(String(v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : NaN; };
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };

async function readAll(book) { const v = await book.metaGet(KEY); const a = v && parse(v); return Array.isArray(a) ? a : []; }
const writeAll = (book, plays) => book.metaSet(KEY, JSON.stringify(plays));

// Clean a position before it is stored. Returns { play } or { error }.
export function cleanPlay(d, old) {
  if (!d || typeof d !== "object") return { error: "Send the play as JSON." };
  const m = { ...(old || {}), ...d };
  const date = str(m.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "The play needs a date." };
  const side = m.side === "short" ? "short" : m.side === "long" ? "long" : "";
  if (!side) return { error: "Pick long or short." };
  const asset = str(m.asset, 12).toUpperCase();
  if (!/^[A-Z0-9.$-]{1,12}$/.test(asset)) return { error: "The play needs an asset, like AAVE." };
  const leverage = num(m.leverage), entry = num(m.entry), stop = num(m.stop), target = num(m.target), units = num(m.units);
  const liq = m.liq === "" || m.liq == null ? null : num(m.liq);
  if (!(leverage >= 1 && leverage <= 50)) return { error: "Leverage must be between 1x and 50x." };
  if (!(entry > 0) || !(stop > 0) || !(target > 0)) return { error: "Entry, stop and target must all be prices above zero." };
  if (!(units > 0 && units <= 10)) return { error: "Units risked must be above 0 and at most 10." };
  const up = side === "long";
  if (up ? !(stop < entry && entry < target) : !(target < entry && entry < stop)) return { error: up ? "On a long the stop sits below the entry and the target above it." : "On a short the stop sits above the entry and the target below it." };
  if (liq != null) {
    if (!(liq > 0)) return { error: "The liquidation price must be above zero, or left empty." };
    // The stop has to be reached before the position is liquidated, or one unit is not the most it can lose.
    if (up ? !(liq < stop) : !(liq > stop)) return { error: "The stop has to sit between the entry and the liquidation price." };
  }
  const t = m.thesis && typeof m.thesis === "object" ? m.thesis : {};
  const play = {
    kind: "position", date, side, asset,
    venue: str(m.venue, 40) || "Kalshi perpetual",
    leverage: round(leverage, 1), entry, stop, target, liq,
    zone: str(m.zone, 24),
    units: round(units, 2),
    thesis: { line: str(t.line, 160), why: str(t.why, 500), trade: str(t.trade, 500), kills: str(t.kills, 240) },
    updates: (Array.isArray(m.updates) ? m.updates : []).slice(-30).map((u) => ({ at: str(u && u.at, 30), text: str(u && u.text, 300) })).filter((u) => u.text),
    ...(BAKERS.includes(m.chef) ? { chef: m.chef } : {}),
    status: m.status === "closed" ? "closed" : "open",
    createdAt: str(m.createdAt, 30) || new Date().toISOString(),
  };
  if (play.status === "closed") {
    const exit = num(m.exit);
    if (!(exit > 0)) return { error: "Closing a play needs the exit price." };
    play.exit = exit;
    play.closedAt = str(m.closedAt, 30) || new Date().toISOString();
    play.result = gradePlay(play);
    if (m.rec) play.rec = str(m.rec, 20);
  }
  return { play };
}

// Units won or lost at the exit price: the move from entry, measured in stop distances, times units risked.
export function gradePlay(p) {
  const risk = Math.abs(p.entry - p.stop);
  const move = p.side === "long" ? p.exit - p.entry : p.entry - p.exit;
  return round((move / risk) * p.units, 2);
}
export const rewardAtTarget = (p) => round((Math.abs(p.target - p.entry) / Math.abs(p.entry - p.stop)) * p.units, 2);
const signed = (n) => (n > 0 ? "+" : n < 0 ? "\u2212" : "") + Math.abs(n).toFixed(Math.abs(n * 10 - Math.round(n * 10)) > 1e-9 ? 2 : 1) + "u";

// The BakedIn book: closed plays only. Never added to the sports record.
export function bakedBoard(plays) {
  const closed = plays.filter((p) => p.status === "closed");
  const net = round(closed.reduce((s, p) => s + (p.result || 0), 0), 2);
  const risked = round(closed.reduce((s, p) => s + p.units, 0), 2);
  return { net, risked, roi: risked ? round((net / risked) * 100, 1) : null, closed: closed.length, open: plays.length - closed.length };
}

const publicPlay = ({ chef, ...p }) => p; // what the public sees: no chef

// ---------- Discord ----------
const HOOKS = { ticket: "DISCORD_WEBHOOK_BAKED", result: "DISCORD_WEBHOOK_TAB" };
const noteKey = (id, station) => "baked:m:" + id + ":" + station;
// The breakdown rides beside the ticket picture, for the VIP room.
export function breakdownText(p) {
  const t = p.thesis || {}, out = [];
  if (t.line) out.push("**" + t.line + "**");
  if (t.why) out.push("**Why now:** " + t.why);
  if (t.trade) out.push("**The trade:** " + t.trade);
  if (t.kills) out.push("**What kills it:** " + t.kills);
  for (const u of (p.updates || []).slice(-5)) out.push("**Update" + (u.at ? " " + u.at.slice(0, 10) : "") + ":** " + u.text);
  return out.join("\n").slice(0, 1900);
}
async function sendCard(env, book, play, station, png, edit) {
  const hook = env[HOOKS[station]];
  if (!hook) return { ok: false, missing: HOOKS[station] };
  const content = station === "ticket" ? breakdownText(play) : "";
  const form = new FormData();
  form.append("payload_json", JSON.stringify({ ...(edit ? {} : { username: "BakedIn" }), content, embeds: [], allowed_mentions: { parse: [] }, attachments: [{ id: 0, filename: "card.png" }] }));
  form.append("files[0]", new Blob([png], { type: "image/png" }), "card.png");
  const saved = parse((await book.metaGet(noteKey(play.id, station))) || "");
  if (edit) {
    if (!saved || !/^\d{5,25}$/.test(String(saved.id))) return { ok: false, error: "That card isn't up in Discord yet." };
    const u = new URL(hook);
    u.pathname = u.pathname.replace(/\/$/, "") + "/messages/" + saved.id;
    return { ok: (await fetch(u, { method: "PATCH", body: form })).ok };
  }
  const r = await fetch(hook + (hook.includes("?") ? "&" : "?") + "wait=true", { method: "POST", body: form });
  if (!r.ok) return { ok: false };
  const id = await r.json().then((j) => j && j.id).catch(() => null);
  if (typeof id === "string") await book.metaSet(noteKey(play.id, station), JSON.stringify({ id }));
  return { ok: true };
}
const postedOf = async (book, id) => { const out = []; for (const st of Object.keys(HOOKS)) if (await book.metaGet(noteKey(id, st))) out.push(st); return out; };

// ---------- reading a position screenshot ----------
const POSITION_PROMPT = `This image is a screenshot of an open leveraged position or an order ticket on a trading app (Kalshi perpetual futures or similar).
Read it and answer with ONE JSON object and nothing else. No markdown, no explanation.

{
  "venue": "the app or exchange if shown, e.g. Kalshi, else empty",
  "asset": "the ticker of what is traded, e.g. AAVE, BTC, ETH",
  "side": "long" | "short" | "",
  "leverage": number or null,          // 3 for 3x
  "entry_price": number or null,       // Entry, Avg entry, Avg price or Fill price
  "liquidation_price": number or null, // Liq. price, Liquidation
  "stop_price": number or null,        // Stop loss, SL, only if one is set
  "target_price": number or null       // Take profit, TP, only if one is set
}

Rules: copy numbers exactly as written, without the dollar sign or commas. Never guess a value that is not on the screenshot: use null. Buy or Long means "long"; Sell or Short means "short". Ignore balances, account names, profit and loss, mark price and funding.`;

export function shapePosition(raw) {
  if (!raw || typeof raw !== "object") return null;
  const n = (v) => { const x = num(v); return x > 0 && x < 1e9 ? x : null; };
  const side = /short|sell/i.test(str(raw.side, 10)) ? "short" : /long|buy/i.test(str(raw.side, 10)) ? "long" : "";
  const asset = str(raw.asset, 20).toUpperCase().replace(/[-_/ ]?(PERP|PERPETUAL|USD|USDT|USDC)$/g, "").replace(/^KX/, "").replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const lev = n(String(raw.leverage ?? "").replace(/x/i, ""));
  const out = { asset, side, leverage: lev && lev <= 50 ? lev : null, entry: n(raw.entry_price), liq: n(raw.liquidation_price), stop: n(raw.stop_price), target: n(raw.target_price), venue: str(raw.venue, 30) };
  return out.asset || out.entry ? out : null;
}
const b64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
async function readPosition(env, bytes, type) {
  if (!env.AI) return { error: "Screenshot reading is not set up on this site yet." };
  const dataUrl = "data:" + (type === "image/png" ? "image/png" : "image/jpeg") + ";base64," + b64(bytes);
  let last = "";
  for (const r of READERS) {
    try {
      const out = await env.AI.run(r.model, r.input(POSITION_PROMPT, dataUrl));
      const text = typeof out === "string" ? out : out && (typeof out.response === "string" ? out.response : out.response ? JSON.stringify(out.response) : "");
      const slip = shapePosition(parseReply(text));
      if (slip) return { slip };
      last = "The reader couldn't find a position on that screenshot.";
    } catch (e) {
      last = "The reader had a problem: " + String((e && e.message) || e).slice(0, 160);
    }
  }
  return { error: last || "Couldn't read that screenshot." };
}

// ---------- /api/bakedin ----------
export async function bakedinApi({ path, method, request, url, env, book, json, admin }) {
  const sub = path.slice("/api/bakedin".length);
  if (sub === "" && method === "GET") {
    const plays = (await readAll(book)).sort((a, b) => (b.closedAt || b.createdAt).localeCompare(a.closedAt || a.createdAt));
    const board = bakedBoard(plays);
    if (admin) {
      const posted = {};
      for (const p of plays) posted[p.id] = await postedOf(book, p.id);
      return json({ plays, board, admin: true, bakers: BAKERS, posted, connected: { ticket: !!env[HOOKS.ticket], result: !!env[HOOKS.result] } });
    }
    return json({ plays: plays.filter((p) => p.status === "closed").map(publicPlay), board });
  }
  if (!admin) return json({ error: "Not allowed." }, 401);

  if (sub === "/slip" && method === "POST") {
    const type = (request.headers.get("content-type") || "").split(";")[0].trim();
    if (type !== "image/jpeg" && type !== "image/png") return json({ error: "Send a JPEG or PNG screenshot." }, 400);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length < 500 || bytes.length > 3_000_000) return json({ error: "That picture is too small or too big." }, 400);
    const got = await readPosition(env, bytes, type);
    return got.slip ? json({ slip: got.slip }) : json({ error: got.error }, 422);
  }

  const body = async () => { try { return await request.json(); } catch { return null; } };
  if (sub === "/plays" && method === "POST") {
    const raw = (await body()) || {};
    const { play, error } = cleanPlay({ ...raw, status: "open", updates: [] });
    if (error) return json({ error }, 400);
    if (!play.chef) return json({ error: "Pick who is posting." }, 400);
    const plays = await readAll(book);
    const saved = { id: crypto.randomUUID(), ...play };
    plays.push(saved);
    await writeAll(book, plays);
    return json({ play: saved }, 201);
  }

  const one = sub.match(/^\/plays\/([A-Za-z0-9-]{1,60})(?:\/post\/(ticket|result))?$/);
  if (!one) return json({ error: "Not found." }, 404);
  const plays = await readAll(book), i = plays.findIndex((p) => p.id === one[1]);
  if (i < 0) return json({ error: "That play no longer exists." }, 404);
  const old = plays[i];

  // One card, drawn by the BakedIn page: the ticket goes to the BakedIn room, the result to #the-tab.
  if (one[2]) {
    if (method !== "POST") return json({ error: "Not found." }, 404);
    const png = await request.arrayBuffer();
    const b = new Uint8Array(png, 0, Math.min(8, png.byteLength));
    if (png.byteLength > 8e6 || b[0] !== 0x89 || b[1] !== 0x50) return json({ error: "That isn't a PNG card." }, 400);
    if (one[2] === "result" && old.status !== "closed") return json({ error: "That play is still open." }, 400);
    const out = await sendCard(env, book, old, one[2], png, url.searchParams.get("edit") === "1").catch(() => ({ ok: false }));
    if (out.missing) return json({ ok: false, error: "That Discord room isn't connected yet. Add the " + out.missing + " secret in Cloudflare." }, 503);
    return json({ ok: !!out.ok, ...(out.error ? { error: out.error } : {}) }, out.ok ? 200 : 502);
  }

  if (method === "DELETE") {
    plays.splice(i, 1);
    await writeAll(book, plays);
    return json({ ok: true });
  }
  if (method === "PATCH") {
    const raw = (await body()) || {};
    let next;
    if (typeof raw.note === "string") {
      // A dated update on an open play: stop moved, half taken off, and so on.
      const text = str(raw.note, 300);
      if (!text) return json({ error: "Write the update first." }, 400);
      next = cleanPlay({ updates: [...(old.updates || []), { at: new Date().toISOString(), text }] }, old);
    } else if (raw.close != null) {
      if (old.status === "closed") return json({ error: "That play is already closed." }, 400);
      next = cleanPlay({ status: "closed", exit: raw.close }, old);
    } else if (raw.reopen === true) {
      const { exit, closedAt, result, rec, ...rest } = old;
      next = cleanPlay({ status: "open" }, rest);
    } else {
      // An edit: the levels and the words. The grade, the dates and the updates stay the server's.
      const { status, exit, closedAt, result, rec, updates, createdAt, id, ...fields } = raw;
      next = cleanPlay(fields, old);
    }
    if (next.error) return json({ error: next.error }, 400);
    const saved = { id: old.id, ...next.play };
    plays[i] = saved;
    // Closed just now, or regraded by an edit: stamp the BakedIn record as it stands with this play in it.
    if (saved.status === "closed") saved.rec = signed(bakedBoard(plays).net);
    await writeAll(book, plays);
    return json({ play: saved, posted: await postedOf(book, saved.id) });
  }
  return json({ error: "Not found." }, 404);
}
