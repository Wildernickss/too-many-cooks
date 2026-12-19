// Read a bet slip screenshot (DraftKings, FanDuel, Kalshi, ...) with Cloudflare's own AI and turn it
// into the fields of a pick form. Nothing is posted from here: the Kitchen page fills the form and a
// chef checks it before sending. The screenshot is not kept; only the bet fields leave this file.

// Tried in order. The first is the stronger reader; the second is the fallback if the first refuses.
const READERS = [
  {
    model: "@cf/meta/llama-4-scout-17b-16e-instruct",
    input: (prompt, dataUrl) => ({
      messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: dataUrl } }] }],
      max_tokens: 900, temperature: 0,
    }),
  },
  {
    model: "@cf/meta/llama-3.2-11b-vision-instruct",
    input: (prompt, dataUrl) => ({ messages: [{ role: "user", content: prompt }], image: dataUrl, max_tokens: 900, temperature: 0 }),
  },
];

const PROMPT = `This image is a screenshot of a sports bet slip or a placed bet (DraftKings, FanDuel, Kalshi or similar).
Read it and answer with ONE JSON object and nothing else. No markdown, no explanation.

{
  "book": "DraftKings" | "FanDuel" | "Kalshi" | "other",
  "sport": "NFL" | "College Football" | "NBA" | "College Basketball" | "Other",
  "odds": "the odds or payout of the whole bet, copied exactly as the slip shows it: American (+150, -110), a multiplier (1.43x), decimal (2.50), a fraction (5/2) or a percent chance (62%). Empty if not shown",
  "price_cents": number or null,   // Kalshi only: the price paid per contract in cents (1-99)
  "stake": number or null,         // dollars risked, if shown
  "legs": [
    {
      "kind": "team" | "player",
      "selection": "team legs: the team picked, or Over / Under for a game total. player legs: the player's full name",
      "line": "team legs: the spread with its sign (-3.5), ML for moneyline, or the total number (44.5). player legs: the number (5.5), or empty for yes/no markets",
      "market": "player legs only: the stat, e.g. Receiving Yards, Points, Anytime TD",
      "side": "player legs only: over | under | yes",
      "team": "player legs only: the player's team if shown, else empty",
      "game": "the matchup if shown, e.g. Bills at Jets, else empty",
      "sport": "the sport of this leg, same choices as above"
    }
  ]
}

Rules: one leg per selection on the slip, in the order shown. A single bet has exactly one leg. Copy names and numbers exactly as written; never guess a value that is not on the slip. Ignore balances, account names, bonus offers and promotions.`;

const str = (v, n) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, n) : "");
const SPORTS = ["NFL", "College Football", "NBA", "College Basketball"];
const sportOf = (v) => {
  const s = str(v, 40).toLowerCase();
  if (/ncaaf|college football|cfb/.test(s)) return "College Football";
  if (/ncaab|ncaam|college basketball|cbb/.test(s)) return "College Basketball";
  return SPORTS.find((x) => x.toLowerCase() === s) || (s ? "Other" : "");
};
// Decimal odds or a payout multiplier (1.43x means $1 returns $1.43) as American odds.
export const decimalToOdds = (d) => {
  d = Number(d);
  if (!(d > 1.0001 && d < 100000)) return "";
  return d >= 2 ? "+" + Math.round((d - 1) * 100) : "-" + Math.round(100 / (d - 1));
};
// Whatever way the slip shows its price, as American odds: +150, 1.43x, 2.50, 5/2, 62%, 62c.
export const american = (v) => {
  const s = str(v, 16).replace(/[−–]/g, "-").replace(/,/g, "").toLowerCase();
  let m;
  if ((m = s.match(/^[+-]\d{3,6}$/))) return m[0];
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*x$/)) || (m = s.match(/^x\s*(\d+(?:\.\d+)?)$/))) return decimalToOdds(m[1]);
  if ((m = s.match(/^(\d+)\s*\/\s*(\d+)$/)) && +m[2] > 0) return decimalToOdds(1 + m[1] / m[2]);
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(%|c|¢|cents?)$/))) return centsToOdds(m[1]);
  if ((m = s.match(/^\d{1,3}\.\d{1,3}$/))) return decimalToOdds(m[0]);
  if ((m = s.match(/[+-]\d{3,6}/))) return m[0]; // American odds inside other words
  if ((m = s.match(/(\d+(?:\.\d+)?)\s*x\b/))) return decimalToOdds(m[1]);
  return "";
};
// A Kalshi price is a probability in cents. 60c pays like -150, 25c like +300.
export const centsToOdds = (c) => {
  const p = Number(c) / 100;
  if (!(p > 0 && p < 1)) return "";
  return p >= 0.5 ? "-" + Math.round((100 * p) / (1 - p)) : "+" + Math.round((100 * (1 - p)) / p);
};
const lineOf = (v) => {
  let s = str(v, 16).replace(/[−–]/g, "-");
  if (/^(ml|moneyline|money line)$/i.test(s)) return "ML";
  return s;
};

// Pull the first JSON object out of whatever the model wrote.
export function parseReply(text) {
  const t = String(text || "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
}

// The model's reply, cleaned and shaped like the three pick forms. Returns null when no bet was found.
export function shapeSlip(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.legs)) return null;
  const legs = raw.legs.slice(0, 12).map((l) => {
    if (!l || typeof l !== "object") return null;
    const kind = l.kind === "player" ? "player" : "team";
    const selection = str(l.selection, 60);
    if (!selection) return null;
    const side = ["over", "under", "yes"].includes(str(l.side, 8).toLowerCase()) ? str(l.side, 8).toLowerCase() : "";
    return { kind, selection, line: lineOf(l.line), market: str(l.market, 40), side, team: str(l.team, 40), game: str(l.game, 60), sport: sportOf(l.sport) };
  }).filter(Boolean);
  if (!legs.length) return null;
  const book = ["DraftKings", "FanDuel", "Kalshi"].find((b) => b.toLowerCase() === str(raw.book, 20).toLowerCase()) || "";
  const odds = american(raw.odds) || (book === "Kalshi" || raw.price_cents ? centsToOdds(raw.price_cents) : "");
  const stake = Number(raw.stake) > 0 && Number(raw.stake) < 1e6 ? Math.round(Number(raw.stake) * 100) / 100 : null;
  const sports = [...new Set(legs.map((l) => l.sport).filter(Boolean))];
  const sport = sportOf(raw.sport) || sports[0] || "";
  const shown = str(raw.odds, 16); // how the slip wrote it, when that isn't American odds (1.43x)
  const pickText = (l) => (l.kind === "player"
    ? [l.selection, l.side === "yes" ? "" : l.side === "under" ? "u" + l.line : "o" + l.line, l.market].filter(Boolean).join(" ")
    : [l.selection, l.line].filter(Boolean).join(" "));
  // plain: every leg as one line of text with its sport, whatever the form (the Lucky 7 Ladder uses this).
  const base = { book, odds, ...(shown && odds && shown.replace(/[−–]/g, "-") !== odds ? { oddsShown: shown } : {}), stake, legs: legs.length,
    plain: legs.map((l) => ({ pick: pickText(l).slice(0, 80), sport: l.sport || sport || "" })) };
  // One team leg: the single-play form.
  if (legs.length === 1 && legs[0].kind === "team") {
    const l = legs[0];
    return { ...base, form: "single", sport: sport || "Other", team: l.selection, line: l.line, matchup: l.game };
  }
  // Only player legs: the prop form (one leg is a straight prop, more is a prop parlay).
  if (legs.every((l) => l.kind === "player")) {
    return {
      ...base, form: "prop", sport: sport || "Other",
      props: legs.slice(0, 10).map((l) => ({ player: l.selection, team: l.team, market: l.market, side: l.side || (l.line ? "over" : "yes"), num: l.side === "yes" ? "" : l.line })),
    };
  }
  // Anything else with more than one leg: the long shot form.
  return {
    ...base, form: "longshot",
    longLegs: legs.map((l) => ({ kind: l.kind, sport: l.sport || sport || "Other", pick: pickText(l).slice(0, 80), game: l.game, team: l.kind === "player" ? l.team : "" })),
  };
}

const b64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };

// bytes: the screenshot (JPEG or PNG). Returns { slip } or { error }.
export async function readSlip(env, bytes, type) {
  if (!env.AI) return { error: "Slip reading is not set up on this site yet." };
  const dataUrl = "data:" + (type === "image/png" ? "image/png" : "image/jpeg") + ";base64," + b64(bytes);
  let last = "";
  for (const r of READERS) {
    try {
      const out = await env.AI.run(r.model, r.input(PROMPT, dataUrl));
      const text = typeof out === "string" ? out : out && (typeof out.response === "string" ? out.response : out.response ? JSON.stringify(out.response) : "");
      const slip = shapeSlip(parseReply(text));
      if (slip) return { slip, model: r.model };
      last = "The reader couldn't find a bet on that screenshot.";
    } catch (e) {
      last = "The reader had a problem: " + String((e && e.message) || e).slice(0, 160);
      console.log("slip reader failed", r.model, last);
    }
  }
  return { error: last || "Couldn't read that screenshot." };
}
