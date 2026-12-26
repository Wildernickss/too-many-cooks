// Read a bet slip screenshot (DraftKings, FanDuel, Kalshi, ...) with Cloudflare's own AI and turn it
// into the fields of a pick form. Nothing is posted from here: the Kitchen page fills the form and a
// chef checks it before sending. The screenshot is not kept; only the bet fields leave this file.

// Tried in order. The first is the stronger reader; the second is the fallback if the first refuses.
export const READERS = [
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
  "price_cents": number or null,   // Kalshi single contract only: the price per contract in cents (1-99). null for a combo, and never the dollar cost
  "stake": number or null,         // dollars risked: Wager, Stake, Bet Amount, or Cost on Kalshi
  "payout": number or null,        // total dollars returned if it wins, stake included: Payout, Total Payout, Max Payout
  "to_win": number or null,        // profit only if it wins, when the slip shows that instead: To Win, Winnings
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

Rules: one leg per selection on the slip, in the order shown. A single bet has exactly one leg. Copy names and numbers exactly as written; never guess a value that is not on the slip. Ignore balances, account names, bonus offers and promotions. On a Kalshi combo the per-leg multipliers (2.59x) are not the price of the whole bet: leave \"odds\" empty and fill stake (Cost) and payout (Max Payout).`;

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
// A player leg's line is only its number: "10+", "5.5". The reader sometimes writes the stat in here as
// well ("10+ receiving yards"), which then showed up twice on the ticket, cut short ("o10+ receiving ya receiving yards").
const propLine = (v) => {
  const m = str(v, 60).replace(/[−–]/g, "-").match(/\d+(?:\.\d+)?\s*\+?/);
  return m ? m[0].replace(/\s+/g, "") : "";
};
// A team leg whose pick already ends with its line ("Over 48.5" + "48.5") says the line once.
const dropLine = (selection, line) => {
  if (!line || selection.length <= line.length) return selection;
  return selection.toLowerCase().endsWith(" " + line.toLowerCase()) ? selection.slice(0, -line.length).trim() : selection;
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
    const line = kind === "player" ? propLine(l.line) : lineOf(l.line);
    return { kind, selection: kind === "team" ? dropLine(selection, line) : selection, line, market: str(l.market, 40), side, team: str(l.team, 40), game: str(l.game, 60), sport: sportOf(l.sport) };
  }).filter(Boolean);
  if (!legs.length) return null;
  const book = ["DraftKings", "FanDuel", "Kalshi"].find((b) => b.toLowerCase() === str(raw.book, 20).toLowerCase()) || "";
  // What the money says: cost and payout give the true price of the whole bet. Kalshi shows a combo
  // only this way ($99.94 to pay $1,340.48 is 13.41x, +1241), so there the money always decides. On a
  // sportsbook the printed odds come first and the money fills in when no odds were read.
  const dollars = (v) => { const n = Number(String(v ?? "").replace(/[$,\s]/g, "")); return n > 0 && n < 1e8 ? n : 0; };
  const stake0 = dollars(raw.stake), stake = stake0 && stake0 < 1e6 ? Math.round(stake0 * 100) / 100 : null;
  const pay = dollars(raw.payout), win = dollars(raw.to_win);
  const dec = stake && pay > stake ? pay / stake : stake && win ? 1 + win / stake : 0;
  const fromMoney = dec ? decimalToOdds(dec) : "";
  const cents = book === "Kalshi" || raw.price_cents ? centsToOdds(raw.price_cents) : "";
  const printed = american(raw.odds);
  // A Kalshi combo prints a multiplier beside each leg, never one for the whole bet: without the money, leave the odds blank.
  const odds = book === "Kalshi" ? fromMoney || (legs.length === 1 ? printed || cents : "") : printed || fromMoney || cents;
  const usedMoney = !!fromMoney && odds === fromMoney && printed !== fromMoney;
  const usd = (n) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sports = [...new Set(legs.map((l) => l.sport).filter(Boolean))];
  const sport = sportOf(raw.sport) || sports[0] || "";
  // How the slip showed the price, when that isn't American odds: "1.43x", or the money it was worked out from.
  const shown = usedMoney ? `${usd(stake)} to pay ${usd(pay > stake ? pay : stake + win)}` : str(raw.odds, 16);
  // Kalshi words a side as a yes/no question. Say it the way a bettor would:
  // "Iowa to win" + ML is "Iowa ML"; "No · Texas wins by over 27.5 points" in Boise St. at Texas is "Boise St. +27.5".
  const teamText = (l) => {
    const raw0 = [l.selection, l.line].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    let m = raw0.match(/^(?:(yes|no)\b[\s\u00b7:,-]*)?(.+?) wins? by (?:over|more than) (\d+(?:\.\d+)?)(?: points?)?(?: \3)?$/i);
    if (m) {
      const no = (m[1] || "").toLowerCase() === "no", team = m[2].trim(), n = m[3];
      if (!no) return `${team} -${n}`;
      const sides = String(l.game || "").split(/\s+(?:at|vs\.?|v\.?|@)\s+/i).map((t) => t.trim()).filter(Boolean);
      const other = sides.length === 2 ? sides.find((t) => t.toLowerCase() !== team.toLowerCase()) : "";
      return other && sides.some((t) => t.toLowerCase() === team.toLowerCase()) ? `${other} +${n}` : raw0;
    }
    if ((m = raw0.match(/^(?:yes\b[\s\u00b7:,-]*)?(.+?) to win(?: ML)?$/i))) return m[1].trim() + " ML";
    return raw0;
  };
  const pickText = (l) => (l.kind === "player"
    // "10+" is already an over, so it reads "Noah Gray 10+ receiving yards"; a plain number gets o or u ("o5.5").
    ? [l.selection, l.side === "yes" || !l.line ? "" : /\+$/.test(l.line) ? l.line : (l.side === "under" ? "u" : "o") + l.line, l.market].filter(Boolean).join(" ")
    : teamText(l));
  // plain: every leg as one line of text with its sport, whatever the form (the Lucky 7 Ladder uses this).
  const base = { book, odds, ...(shown && odds && shown.replace(/[−–]/g, "-") !== odds ? { oddsShown: shown } : {}), stake, legs: legs.length,
    plain: legs.map((l) => ({ pick: pickText(l).slice(0, 80), sport: l.sport || sport || "" })) };
  // One team leg: the single-play form.
  if (legs.length === 1 && legs[0].kind === "team") {
    const l = legs[0];
    return { ...base, form: "single", sport: sport || "Other", team: /^ML$/i.test(l.line) ? l.selection.replace(/\s+to win$/i, "") : l.selection, line: l.line, matchup: l.game };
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
