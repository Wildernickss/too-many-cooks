/*
 * Transparent, experimental score-only ratings. Team IDs must be consistent
 * within one league. Supply completed games only. Dates are kickoff times.
 * No odds, future results, projected lineups or betting labels enter this fit.
 */
const MONEYLINE = new Set(['NBA', 'NHL', 'CBB', 'NFL', 'CFB']);
const MIN_GAMES = 30, MIN_TEAM = 5, TEAM_PRIOR = 5, VENUE_PRIOR = 20;
const DAY = 86400000, DELAY = 8 * 3600000;
const eastern = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric'
});
function day(ms) {
  const d = {};
  for (const p of eastern.formatToParts(ms)) d[p.type] = Number(p.value);
  return Date.UTC(d.year, d.month - 1, d.day) / DAY;
}
function time(t) {
  if (typeof t === 'number') return new Date(t).getTime();
  if (typeof t !== 'string') return NaN;
  return Date.parse(/^\d{4}-\d\d-\d\d$/.test(t) ? t + 'T17:00:00Z' : t);
}
function score(value) {
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) value = Number(value);
  return Number.isSafeInteger(value) && value >= 0 ? value : NaN;
}
const teamID = value => typeof value === 'string' && value.trim() !== '';
const mean = (s, n) => n ? s / n : null;

// A single compact cache per source array. Re-check inputs to pick up score
// corrections or appended games while sharing fits across a day's slate.
const cache = new WeakMap();
const keys = ['away', 'home', 'a', 'h', 'start', 'league', 'neutral', 'lat', 'lon'];
function sameInput(input, copy) {
  if (input.length !== copy.length) return false;
  for (let i = 0; i < input.length; i++) {
    const row = input[i], saved = copy[i];
    for (const k of keys) if (!Object.is(row?.[k], saved[k])) return false;
  }
  return true;
}
function data(games, league) {
  const cached = cache.get(games);
  if (cached?.league === league && sameInput(games, cached.copy)) return cached;
  const unique = new Map(), copy = [];
  for (const g of games) {
    const saved = {};
    for (const k of keys) saved[k] = g?.[k];
    copy.push(saved);
    if (!g || (g.league && g.league !== league) || !teamID(g.away) ||
        !teamID(g.home) || g.away === g.home) continue;
    const a = score(g.a), h = score(g.h), ms = time(g.start);
    if (![a, h, ms].every(Number.isFinite)) continue;
    const key = JSON.stringify([ms, g.away, g.home]);
    const neutral = g.neutral === true;
    if (unique.has(key)) {
      // A contradictory final score is unsafe to use, even once.
      const prior = unique.get(key);
      if (prior && (a !== prior.a || h !== prior.h || neutral !== prior.neutral))
        unique.set(key, null);
      continue;
    }
    unique.set(key, { ...saved, a, h, neutral, ms, day: day(ms) });
  }
  const rows = [...unique.values()].filter(Boolean).sort((a, b) =>
    a.ms - b.ms || (a.away < b.away ? -1 : a.away > b.away ? 1 :
      a.home < b.home ? -1 : a.home > b.home ? 1 : 0));
  const result = { rows, league, copy };
  cache.set(games, result);
  return result;
}

function team(id) {
  return { id, games: [], pf: 0, pa: 0, w: 0, l: 0, d: 0, rivals: new Map(),
    rating: 0, venue: 0, parent: null, size: 1 };
}
function root(t) {
  while (t.parent) t = t.parent;
  return t;
}
function connect(a, b) {
  let x = root(a), y = root(b);
  if (x === y) return;
  if (x.size < y.size) [x, y] = [y, x];
  y.parent = x;
  x.size += y.size;
}
function add(t, other, game, home) {
  const scored = home ? game.h : game.a, allowed = home ? game.a : game.h;
  const result = scored > allowed ? 'w' : scored < allowed ? 'l' : 'd';
  t[result]++;
  t.pf += scored;
  t.pa += allowed;
  if (!game.neutral) t.venue += home ? -1 : 1;
  t.games.push(game);
  let head = t.rivals.get(other);
  if (!head) t.rivals.set(other, head = { n: 0, w: 0, l: 0, d: 0 });
  head.n++;
  head[result]++;
}
function stats(t, today) {
  const n = t.games.length;
  let total = 0, wins = 0, covered = 0;
  // Count a repeat opponent once per appearance. Strip the entire head-to-head
  // series from that opponent's record to avoid using our own losses as SOS.
  for (const [other, head] of t.rivals) {
    const remaining = other.games.length - head.n;
    if (!remaining) continue;
    covered += head.n;
    total += head.n * remaining;
    wins += head.n * (other.w - head.l + (other.d - head.d) / 2);
  }
  const last = t.games.slice(-5).reverse().map(g => {
    const designatedHome = g.home === t.id;
    const entry = {
      opponent: designatedHome ? g.away : g.home,
      scored: designatedHome ? g.h : g.a,
      allowed: designatedHome ? g.a : g.h,
      start: g.start, atHome: designatedHome && !g.neutral, neutral: g.neutral
    };
    if (Number.isFinite(g.lat) && Number.isFinite(g.lon)) {
      entry.lat = g.lat;
      entry.lon = g.lon;
    }
    return entry;
  });
  return { n, w: t.w, l: t.l, d: t.d, pf: mean(t.pf, n), pa: mean(t.pa, n),
    sos: mean(wins, total), sosCoverage: covered,
    rest: n ? Math.max(0, today - t.games[n - 1].day - 1) : null, last };
}

// Coordinate descent on squared errors of away margin minus
// (away rating - home rating - venue advantage), with zero-centred ridge
// penalties on all ratings and the venue term. Neutral sites have no term.
function solve(s) {
  for (let iter = 0; iter < 32; iter++) {
    let change = 0, venueSum = s.homeMargin;
    for (const t of s.teams.values()) {
      let sum = t.pf - t.pa + s.adv * t.venue;
      for (const [other, head] of t.rivals) sum += other.rating * head.n;
      const r = sum / (t.games.length + TEAM_PRIOR);
      change = Math.max(change, Math.abs(r - t.rating));
      t.rating = r;
      venueSum += r * t.venue;
    }
    const adv = venueSum / (s.nonNeutral + VENUE_PRIOR);
    change = Math.max(change, Math.abs(adv - s.adv));
    s.adv = adv;
    if (change < 1e-7) break;
  }
}
function predict(s, away, home, neutral) {
  const a = s.teams.get(away), h = s.teams.get(home);
  const margin = (a?.rating || 0) - (h?.rating || 0) - (neutral ? 0 : s.adv);
  const sd = s.n ? Math.sqrt(s.sse / s.n) : 0;
  if (!s.binary || s.n < MIN_GAMES || !a || !h || a === h ||
      a.games.length < MIN_TEAM || h.games.length < MIN_TEAM ||
      root(a) !== root(h) || sd < 1e-6) return { margin, forecast: null };
  // Approximate integer margins by a logistic distribution scaled to past
  // walk-forward RMS errors. Remove the interval [-0.5, 0.5] for a tie.
  const scale = sd * Math.sqrt(3) / Math.PI;
  const win = 1 / (1 + Math.exp((0.5 - margin) / scale));
  const loss = 1 / (1 + Math.exp((0.5 + margin) / scale));
  const p = win / (win + loss);
  const forecast = Number.isFinite(p) ? {
    p, margin, games: s.n, sd, homeAdvantage: neutral ? 0 : s.adv
  } : null;
  return { margin, forecast };
}
function ingest(s, g, pre) {
  for (const id of [g.away, g.home]) if (!s.teams.has(id)) s.teams.set(id, team(id));
  const a = s.teams.get(g.away), h = s.teams.get(g.home);
  add(a, h, g, false);
  add(h, a, g, true);
  connect(a, h);
  s.n++;
  if (!g.neutral) {
    s.homeMargin += g.h - g.a;
    s.nonNeutral++;
    if (g.a !== g.h) {
      s.awayWins += Number(g.a > g.h);
      s.decisions++;
    }
  }
  s.sse += (g.a - g.h - pre.margin) ** 2;
  if (pre.forecast && g.a !== g.h) {
    const y = Number(g.a > g.h);
    s.tested++;
    s.brier += (y - pre.forecast.p) ** 2;
    s.base += (y - pre.baseline) ** 2;
  }
}
function train(rows, end, league) {
  const s = { teams: new Map(), n: 0, nonNeutral: 0, adv: 0, homeMargin: 0,
    decisions: 0, awayWins: 0, tested: 0, brier: 0, base: 0, sse: 0,
    binary: MONEYLINE.has(league) };
  const pending = [];
  let seen = 0;
  for (let first = 0; first < end;) {
    // Freeze the fit before the first start of each Eastern day. The extra
    // embargo keeps late starts from entering an early next-day forecast.
    while (seen < first && rows[seen].ms <= rows[first].ms - DELAY) {
      ingest(s, rows[seen], pending[seen]);
      seen++;
    }
    if (s.binary) solve(s);
    const baseline = (s.awayWins + 1) / (s.decisions + 2);
    const date = rows[first].day;
    while (first < end && rows[first].day === date) {
      const g = rows[first++];
      const pre = predict(s, g.away, g.home, g.neutral);
      pre.baseline = g.neutral ? 0.5 : baseline;
      pending.push(pre);
    }
  }
  while (seen < end) {
    ingest(s, rows[seen], pending[seen]);
    seen++;
  }
  if (s.binary) solve(s);
  return s;
}

/** pf/pa are per-game. sos is a 0–1 fraction with draws counting half.
 *  sosCoverage counts the team's games whose opponents have other results.
 *  Validation is league-wide and chronological, not a betting return.
 *  The model requires a connected schedule, 30 finals and five per team.
 */
export function analyze(games, away, home, start, league, neutral = false) {
  const ms = time(start);
  if (!Array.isArray(games) || !Number.isFinite(ms)) {
    return { away: stats(team(away), 0), home: stats(team(home), 0),
      forecast: null, validation: null };
  }
  const today = day(ms);
  const dataset = data(games, league);
  const { rows } = dataset;
  let end = rows.length;
  while (end && (rows[end - 1].day >= today || rows[end - 1].ms > ms - DELAY)) end--;
  if (dataset.end !== end) {
    dataset.state = train(rows, end, league);
    dataset.end = end;
  }
  const s = dataset.state;
  const validation = s.tested ? { n: s.tested, brier: s.brier / s.tested,
    baseline: s.base / s.tested } : null;
  return { away: stats(s.teams.get(away) || team(away), today),
    home: stats(s.teams.get(home) || team(home), today),
    forecast: predict(s, away, home, neutral).forecast, validation };
}
