// Too Many Cooks earlier Quant Dashboard (public/quant-old.html, at /quant-old). Kitchen login only: it reads the stored research
// runs and the simulated ledger from /api/quant/* (src/quant.js) with the same admin password as the
// main site. Every probability, edge and ledger figure is worked out here from that data.
const S = { index: null, run: null, prev: null, ledger: null, sport: 'All', q: '', tier: 'All', rel: 'All', sort: 'edge', watch: new Set(), sel: null, saved: false, w: 25, call: 'All', spr: {} };
const $ = id => document.getElementById(id);
const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const imp = a => a < 0 ? -a / (-a + 100) : 100 / (a + 100);
const dec = a => a < 0 ? 1 + 100 / -a : 1 + a / 100;
const toAm = p => p >= .5 ? Math.round(-100 * p / (1 - p)) : Math.round(100 * (1 - p) / p);
const am = a => a == null ? '' : (a > 0 ? '+' + a : '' + a);
const pc = (p, d = 1) => p == null || isNaN(p) ? 'n/a' : (p * 100).toFixed(d) + '%';
const sg = (x, d = 1) => (x > 0 ? '+' : '') + x.toFixed(d);
const src = k => { const s = S.run.sources[k]; return !s ? '' : s.u ? `<a href="${e(s.u)}">${e(s.n)}</a>` : e(s.n); };
const TIERS = { official: 'Official', credible: 'Credible report', analysis: 'Independent analysis', sentiment: 'Public sentiment' };
const TIER_RANK = { official: 0, credible: 1, analysis: 2, sentiment: 3 }, REL_RANK = { high: 0, med: 1, low: 2 };
const STATUS = { ok: 'Working', partial: 'Partial', unavailable: 'Not published', not_connected: 'Not connected', not_built: 'Not built', failed: 'Failed' };

try { S.watch = new Set(JSON.parse(localStorage.getItem('tmc-quant-watch') || '[]')); } catch (x) {}
const saveWatch = () => { try { localStorage.setItem('tmc-quant-watch', JSON.stringify([...S.watch])); } catch (x) {} };

// ---------- market math ----------
function market(g) {
  // Soccer is a three-way market (home, draw, away): only quotes that carry a draw price are used.
  const ml = (g.odds || []).filter(o => o.m === 'ml' && o.live && (!g.three || o.d != null));
  const pairs = ml.filter(o => o.a[1] != null && o.h[1] != null).map(o => { const a = imp(o.a[1]), h = imp(o.h[1]), d = o.d != null ? imp(o.d) : 0, t = a + h + d; return { b: o.b, fa: a / t, fh: h / t, fd: d / t, hold: t - 1 }; });
  const out = { n: pairs.length, pairs, sides: {} }, mean = xs => xs.reduce((x, y) => x + y, 0) / xs.length;
  if (pairs.length) { out.fairA = mean(pairs.map(p => p.fa)); out.fairH = mean(pairs.map(p => p.fh)); if (g.three) out.fairD = mean(pairs.map(p => p.fd)); }
  for (const k of ['a', 'h']) {
    const qs = ml.filter(o => o[k][1] != null), fs = pairs.map(p => k === 'a' ? p.fa : p.fh);
    const best = qs.reduce((b, o) => !b || dec(o[k][1]) > dec(b[k][1]) ? o : b, null);
    const worst = qs.reduce((b, o) => !b || dec(o[k][1]) < dec(b[k][1]) ? o : b, null);
    const fair = out.n ? (k === 'a' ? out.fairA : out.fairH) : null;
    out.sides[k] = { name: k === 'a' ? g.away : g.home, best, worst, fair, lo: out.n ? Math.min(...fs) : null, hi: out.n ? Math.max(...fs) : null, be: best ? imp(best[k][1]) : null,
      edge: best && fair != null ? (fair - imp(best[k][1])) * 100 : null, gap: best && worst ? (imp(worst[k][1]) - imp(best[k][1])) * 100 : null, books: qs.length };
  }
  if (g.three && out.n) { const qs = ml.filter(o => o.d != null), best = qs.reduce((b, o) => !b || dec(o.d) > dec(b.d) ? o : b, null), fs = pairs.map(p => p.fd); out.draw = { best, fair: out.fairD, lo: Math.min(...fs), hi: Math.max(...fs), be: imp(best.d), edge: (out.fairD - imp(best.d)) * 100 }; }
  out.fav = out.n ? (out.fairA >= out.fairH ? 'a' : 'h') : null;
  return out;
}
function lineSpread(g, m) { // different numbers across live books for spread or total
  const qs = (g.odds || []).filter(o => o.m === m && o.live), vals = qs.map(o => o.h[0]);
  if (vals.length < 2) return null; const lo = Math.min(...vals), hi = Math.max(...vals);
  return hi > lo ? { lo, hi, books: qs } : null;
}
function ledgerStats(L) {
  const g = L.picks.filter(p => p.result), n = g.length; let units = 0, staked = 0, peak = 0, dd = 0, clv = [], curve = [], brier = 0, bn = 0;
  for (const p of g) {
    const u = p.units ?? 1, pl = p.result === 'win' ? u * (dec(p.price) - 1) : p.result === 'loss' ? -u : 0;
    units += pl; staked += u; peak = Math.max(peak, units); dd = Math.max(dd, peak - units); curve.push(units);
    if (p.close_price != null) clv.push(dec(p.price) / dec(p.close_price) - 1);
    if (p.model_prob != null && p.result !== 'push') { brier += (p.model_prob - (p.result === 'win' ? 1 : 0)) ** 2; bn++; }
  }
  const buckets = Array.from({ length: 10 }, (_, i) => ({ lo: i * 10, n: 0, w: 0, sum: 0 }));
  for (const p of g) if (p.model_prob != null && p.result !== 'push') { const b = buckets[Math.min(9, Math.floor(p.model_prob * 10))]; b.n++; b.sum += p.model_prob; if (p.result === 'win') b.w++; }
  return { n, open: L.picks.length - n, units, roi: staked ? units / staked : null, dd, clv: clv.length ? clv.reduce((a, b) => a + b) / clv.length : null, curve, brier: bn ? brier / bn : null, bn, buckets };
}

// ---------- filters ----------
const hit = (...parts) => !S.q || parts.join(' ').toLowerCase().includes(S.q.toLowerCase());
const games = () => S.run.games.filter(g => (S.sport === 'All' || g.sport === S.sport) && hit(g.away, g.home, g.sport, g.verdict_note, JSON.stringify(g.factors || {})));
const gname = id => { const g = S.run.games.find(x => x.id === id); return g ? `${g.away} at ${g.home}` : ''; };

// ---------- small charts ----------
function lineChart(h) {
  const v = h.pts.map(p => p.v), lo = Math.min(...v), hi = Math.max(...v), W = 340, H = 110, x = i => 30 + i * (W - 60) / Math.max(1, v.length - 1), y = t => hi === lo ? H / 2 : 22 + (hi - t) * (H - 50) / (hi - lo);
  let d = ''; h.pts.forEach((p, i) => { d += (i ? ` H${x(i)} V${y(p.v)}` : `M${x(0)} ${y(p.v)}`); });
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:420px;height:auto" role="img" aria-label="${e(h.m)} line history"><path d="${d}" fill="none" stroke="#6E93F5" stroke-width="2"/>` +
    h.pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="${i === v.length - 1 ? 5 : 3.5}" fill="${i === v.length - 1 ? '#9FE3CF' : '#6E93F5'}"/><text x="${x(i)}" y="${y(p.v) - 9}" fill="#FFFDF8" font-size="11" font-weight="600" text-anchor="middle">${e(p.v)}</text><text x="${x(i)}" y="${H - 6}" fill="#B9B1A6" font-size="10" text-anchor="middle">${e(p.t)}</text>`).join('') + '</svg>';
}
function calChart(st) {
  const X = p => 50 + p * 290, Y = p => 190 - p * 170, pts = st.buckets.filter(b => b.n);
  return `<svg viewBox="0 0 360 230" style="width:100%;height:auto" role="img" aria-label="Calibration chart"><g stroke="#3A352F"><line x1="50" y1="20" x2="50" y2="190"/><line x1="50" y1="190" x2="340" y2="190"/><line x1="50" y1="105" x2="340" y2="105"/><line x1="50" y1="20" x2="340" y2="20"/></g><line x1="50" y1="190" x2="340" y2="20" stroke="#9FE3CF" stroke-width="2" stroke-dasharray="6 5"/>` +
    pts.map(b => `<circle cx="${X(b.sum / b.n)}" cy="${Y(b.w / b.n)}" r="${Math.min(10, 3 + b.n)}" fill="#FFC93C"><title>${b.n} plays, predicted ${pc(b.sum / b.n)}, won ${pc(b.w / b.n)}</title></circle>`).join('') +
    `<g fill="#B9B1A6" font-size="11"><text x="42" y="194" text-anchor="end">0%</text><text x="42" y="109" text-anchor="end">50%</text><text x="42" y="24" text-anchor="end">100%</text><text x="50" y="207" text-anchor="middle">0%</text><text x="195" y="207" text-anchor="middle">50%</text><text x="340" y="207" text-anchor="end">100%</text><text x="195" y="224" text-anchor="middle">Predicted</text></g>${pts.length ? '' : '<text x="195" y="96" text-anchor="middle" fill="#FFFDF8" font-size="13" font-weight="600">No graded plays yet</text>'}</svg>`;
}
function curveChart(c) {
  if (!c.length) return '<p class="empty">No graded plays yet. The units curve draws itself from the ledger.</p>';
  const lo = Math.min(0, ...c), hi = Math.max(0, ...c), W = 360, H = 150, x = i => 20 + i * (W - 40) / Math.max(1, c.length - 1), y = v => hi === lo ? H / 2 : 15 + (hi - v) * (H - 30) / (hi - lo);
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Cumulative units"><line x1="20" x2="${W - 20}" y1="${y(0)}" y2="${y(0)}" stroke="#3A352F"/><path d="${c.map((v, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v)).join(' ')}" fill="none" stroke="#9FE3CF" stroke-width="2"/><circle cx="${x(c.length - 1)}" cy="${y(c[c.length - 1])}" r="5" fill="#9FE3CF"/></svg>`;
}

// ---------- alerts: latest run against the one before it ----------
function alerts() {
  if (!S.prev) return null; const out = [];
  for (const g of S.run.games) {
    const p = S.prev.games.find(x => x.id === g.id); if (!p) continue;
    const a = market(g), b = market(p);
    if (a.n && b.n && Math.abs(a.fairA - b.fairA) >= .03) out.push(`${g.away} at ${g.home}: fair probability for ${g.away} moved ${sg((a.fairA - b.fairA) * 100)} points since the previous run.`);
    for (const m of ['sp', 'tot']) { const q = o => (o.odds || []).filter(x => x.m === m && x.live).map(x => x.h[0]), A = q(g), B = q(p); if (A.length && B.length) { const d = A[0] - B[0]; if (Math.abs(d) >= 1) out.push(`${g.away} at ${g.home}: ${m === 'sp' ? 'spread' : 'total'} moved ${sg(d)} since the previous run.`); } }
    if (g.verdict !== p.verdict) out.push(`${g.away} at ${g.home}: status changed from ${p.verdict} to ${g.verdict}.`);
  }
  const old = new Set(S.prev.intel.map(i => i.title));
  for (const i of S.run.intel) if (!old.has(i.title) && i.rel === 'high' && TIER_RANK[i.tier] <= 1) out.push(`New ${TIERS[i.tier].toLowerCase()}: ${i.title}.`);
  return out;
}

// ---------- sections ----------
const V = {};
V.command = () => {
  const gs = games(), c = v => gs.filter(g => g.verdict === v), st = ledgerStats(S.ledger), al = alerts();
  const rows = scanRows().slice(0, 5), mine = S.run.games.filter(g => S.watch.has(g.id));
  return `<div class="strip"><div class="tile" style="border-left-color:var(--good)"><b>${c('qualified').length}</b><span>Qualified plays</span></div><div class="tile" style="border-left-color:var(--warn)"><b>${c('watch').length}</b><span>Watchlist</span></div><div class="tile" style="border-left-color:var(--bad)"><b>${c('rejected').length}</b><span>Rejected</span></div><div class="tile" style="border-left-color:var(--cobalt)"><b>${gs.filter(g => market(g).n).length}</b><span>Games priced</span></div><div class="tile"><b>${sg(st.units)}u</b><span>Simulated ledger</span></div></div>
  <div class="banner">${e(S.run.summary)}</div>
  <div class="grid2"><div class="card"><h2>Alerts since the previous run</h2><p class="sub">Fair probability moves of 3 points or more, line moves of 1 point or more, status changes, and new high-relevance official or credible news.</p>${al === null ? '<p class="empty">Needs two stored runs. This is the first one, so there is nothing to compare yet.</p>' : al.length ? `<ul class="items">${al.map(a => `<li class="watch">${e(a)}</li>`).join('')}</ul>` : '<p class="empty">No material changes.</p>'}</div>
  <div class="card"><h2>Watchlist</h2><p class="sub">The run's own watch items, then games you starred on this device.</p><ul class="items">${c('watch').map(g => `<li class="watch"><b>${e(g.away)} at ${e(g.home)}, ${e(g.start)}</b>${e(g.verdict_note)}<div class="meta"><span class="chip">${e(g.trigger || '')}</span></div></li>`).join('')}${mine.map(g => `<li><b>${e(g.away)} at ${e(g.home)}</b>Starred by you.<div class="meta"><a href="#games" data-sel="${e(g.id)}">Open in Game Analysis</a></div></li>`).join('')}</ul>${c('watch').length + mine.length ? '' : '<p class="empty">Nothing on watch.</p>'}</div></div>
  <div class="card"><h2>Closest prices to the bar</h2><p class="sub">Best available moneyline against the no-vig market consensus. A play needs ${S.index.threshold_pts} points and support beyond the market itself.</p>${scanTable(rows)}</div>
  <div class="grid2"><div class="card"><h2>Rejected</h2><ul class="items">${c('rejected').map(g => `<li class="rejected"><b>${e(g.away)} at ${e(g.home)}</b>${e(g.verdict_note)}</li>`).join('') || '<li>None.</li>'}</ul></div>
  <div class="card"><h2>Coverage</h2>${covTable()}</div></div>`;
};
const covTable = () => `<div class="scroll"><table><thead><tr><th>Sport</th><th>Slate</th><th>Priced</th><th>Note</th></tr></thead><tbody>${S.run.coverage.map(c => `<tr><td><b>${e(c.sport)}</b></td><td>${c.slate ?? 'n/a'}</td><td>${c.priced}</td><td class="dimt">${e(c.note || '')}</td></tr>`).join('')}</tbody></table></div>`;

function probTable(g, mk) {
  const tp = g.third_party || [];
  return `<div class="scroll"><table><thead><tr><th>Side</th><th>Best price</th><th>Sportsbook implied</th><th>No-vig consensus</th><th>Uncertainty</th><th>Independent model</th><th>Third-party model</th><th>Edge vs consensus</th><th>Expected value</th></tr></thead><tbody>${['a', 'h'].map(k => {
    const s = mk.sides[k], t = tp.filter(m => m.side !== 'draw').map(m => `${pc((m.side === (k === 'a' ? 'away' : 'home') ? m.prob : 100 - m.prob) / 100)} ${e(m.name)}`).join(', ');
    const mp = g.model ? (g.model.side === (k === 'a' ? 'away' : 'home') ? g.model.prob : 1 - g.model.prob) : null;
    return `<tr><td><b>${e(s.name)}</b></td><td>${s.best ? `${am(s.best[k][1])} <span class="dimt">${e(s.best.b)}</span>` : 'n/a'}</td><td>${pc(s.be)}</td><td>${s.fair != null ? `${pc(s.fair)} <span class="dimt">fair ${am(toAm(s.fair))}</span>` : 'n/a'}</td><td>${s.fair != null ? (mk.n > 1 ? `${pc(s.lo)} to ${pc(s.hi)}, ${mk.n} books` : '1 book, no range') : 'n/a'}</td><td>${mp != null ? pc(mp) : '<span class="chip not_built">Not built</span>'}</td><td>${t || '<span class="dimt">None seen</span>'}</td><td class="${s.edge > 0 ? 'pos' : 'neg'}">${s.edge != null ? sg(s.edge) + ' pts' : 'n/a'}</td><td>${mp != null && s.best ? `<span class="${mp * dec(s.best[k][1]) - 1 > 0 ? 'pos' : 'neg'}">${sg((mp * dec(s.best[k][1]) - 1) * 100)}%</span>` : '<span class="dimt">Needs a model</span>'}</td></tr>`;
  }).join('')}${mk.draw ? `<tr><td><b>Draw</b></td><td>${am(mk.draw.best.d)} <span class="dimt">${e(mk.draw.best.b)}</span></td><td>${pc(mk.draw.be)}</td><td>${pc(mk.draw.fair)} <span class="dimt">fair ${am(toAm(mk.draw.fair))}</span></td><td>${mk.n > 1 ? `${pc(mk.draw.lo)} to ${pc(mk.draw.hi)}, ${mk.n} books` : '1 book, no range'}</td><td><span class="chip not_built">Not built</span></td><td>${tp.filter(m => m.side === 'draw').map(m => `${m.prob}% ${e(m.name)}`).join(', ') || '<span class="dimt">None seen</span>'}</td><td class="${mk.draw.edge > 0 ? 'pos' : 'neg'}">${sg(mk.draw.edge)} pts</td><td><span class="dimt">Needs a model</span></td></tr>` : ''}</tbody></table></div>`;
}
function oddsTable(g) {
  const L = { ml: 'Moneyline', sp: 'Spread', tot: 'Total', pm: 'Prediction market' }, f = (o, k) => o.m === 'pm' ? (o[k] != null ? o[k] + '%' : '') : `${o[k][0] != null ? (o.m === 'tot' ? (k === 'a' ? 'o' : 'u') + o[k][0] : (o[k][0] > 0 ? '+' : '') + o[k][0]) + ' ' : ''}${am(o[k][1])}`;
  if (!(g.odds || []).length) return '<p class="empty">No odds recorded this run.</p>';
  return `<div class="scroll"><table><thead><tr><th>Market</th><th>Book</th><th>${e(g.away)} / Over</th><th>${e(g.home)} / Under</th>${g.three ? '<th>Draw</th>' : ''}<th>Hold</th><th>Read</th><th>Source</th></tr></thead><tbody>${g.odds.map(o => {
    const two = o.m !== 'pm' && o.a[1] != null && o.h[1] != null;
    return `<tr${o.live ? '' : ' class="dimt"'}><td>${L[o.m]}</td><td>${e(o.b)}</td><td>${f(o, 'a')}</td><td>${f(o, 'h')}</td>${g.three ? `<td>${o.m === 'pm' ? (o.d != null ? o.d + '%' : '') : am(o.d)}</td>` : ''}<td>${two && !(g.three && o.m === 'ml' && o.d == null) ? pc(imp(o.a[1]) + imp(o.h[1]) + (o.d != null ? imp(o.d) : 0) - 1) : ''}</td><td>${e(o.t)}${o.live ? '' : ' <span class="chip">Earlier quote</span>'}</td><td>${src(o.s)}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
const handleTable = hs => !hs.length ? '<p class="empty">No handle figures published for this game.</p>' : `<div class="scroll"><table><thead><tr><th>Market</th><th>Side</th><th>Book</th><th>Money</th><th>Bets</th><th>Gap</th><th>Source</th></tr></thead><tbody>${hs.map(h => `<tr><td>${e(h.m)}</td><td><b>${e(h.side)}</b></td><td>${e(h.b)}</td><td>${h.money}%</td><td>${h.bets != null ? h.bets + '%' : 'n/a'}</td><td>${h.bets != null ? sg(h.money - h.bets, 0) : ''}</td><td>${src(h.s)}${h.note ? `<div class="dimt">${e(h.note)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
const xOn = () => { const d = (S.run.data_sources || []).find(x => /^X via/.test(x.name)); return d && (d.status === 'ok' || d.status === 'partial'); };
const NEED = ['Opponent-adjusted statistics', 'Schedule strength', 'Advanced efficiency statistics'];
// Scoring baseline (not a model): each team's scoring average is paired with the other team's
// average allowed, for the season and for the recent games, then the two are blended by weight w.
function baseline(g) {
  const m = g.matchup; if (!m || !m.compare || !m.recent) return null;
  const row = l => m.compare.find(c => c[0] === l), pf = row('Points'), pa = row('Points allowed'); if (!pf || !pa) return null;
  const avg = (xs, i) => xs.reduce((s, x) => s + x[i], 0) / xs.length, ra = m.recent.a, rh = m.recent.h; if (!ra.length || !rh.length) return null;
  const season = (pf[1] + pa[2]) / 2 - (pf[2] + pa[1]) / 2;
  const recent = (avg(ra, 3) + avg(rh, 4)) / 2 - (avg(rh, 3) + avg(ra, 4)) / 2;
  return { season, recent, at: w => season * (1 - w) + recent * w };
}
const by = (g, v) => Math.abs(v) < .05 ? 'Even' : `${e(v > 0 ? g.away : g.home)} by ${Math.abs(v).toFixed(1)}`;
function marketSpread(g) { // median home line across current books
  const v = (g.odds || []).filter(o => o.m === 'sp' && o.live && o.h[0] != null).map(o => o.h[0]).sort((a, b) => a - b);
  return v.length ? v[Math.floor((v.length - 1) / 2)] : null;
}
// The board call for a game (owner's ChatGPT draft, Dec 20): a matchup opinion (lean / watch / pass) when the
// run wrote one, otherwise the market verdict. "Qualified" stays the only call that means a play.
const CALLS = { qualified: 'Qualified', lean: 'Lean', watch: 'Watch', pass: 'Pass', none: 'No view' };
const callOf = g => g.verdict === 'qualified' ? 'qualified' : (g.matchup && CALLS[g.matchup.call] && g.matchup.call) || (g.verdict === 'rejected' ? 'pass' : g.verdict === 'watch' ? 'watch' : 'none');
const callChip = c => `<span class="chip ${c === 'pass' ? 'rejected' : c === 'lean' ? 'lean' : e(c)}">${CALLS[c]}</span>`;
const sideName = (g, m) => m && (m.side_team === 'a' || m.side_team === 'h') ? (m.side_team === 'a' ? g.away : g.home) : null;
const lineTxt = l => l == null || isNaN(l) ? '' : l === 0 ? 'pk' : (l > 0 ? '+' : '') + l;
const sideTxt = (g, m) => { const n = sideName(g, m); return n ? `${n} ${lineTxt(m.line)}`.trim() : ''; };
function coverWords(l) {
  if (l == null || isNaN(l)) return '';
  const whole = Math.abs(l % 1) < 1e-9;
  if (l > 0) return `Can win outright or lose by up to ${whole ? l - 1 : Math.floor(l)}.${whole ? ` A ${l} point loss pushes.` : ''}`;
  if (l < 0) return `Must win by ${whole ? -l + 1 : Math.ceil(-l)} or more.${whole ? ` A ${-l} point win pushes.` : ''}`;
  return 'Must win outright. A tie pushes.';
}
// Spread check: each window's scoring margin for the chosen side, plus the line. Positive = covers in that sample.
function spreadCheck(g, line) {
  const m = g.matchup, b = baseline(g), k = m.side_team, f = v => k === 'a' ? v : -v, out = [];
  if (b) { out.push(['Season', f(b.season) + line]); out.push(['Last five', f(b.recent) + line]); }
  const v = m.venue; if (v && v.a && v.h) out.push(['Venue', f((v.a[0] + v.h[1]) / 2 - (v.h[0] + v.a[1]) / 2) + line]);
  return out;
}
function spreadHtml(g) {
  const m = g.matchup; if (!m || !sideName(g, m) || m.line == null) return '';
  const line = S.spr[g.id] ?? m.line, rows = spreadCheck(g, line); if (!rows.length) return '';
  const yes = rows.filter(r => r[1] > 0).length, name = sideName(g, m);
  return `<div class="card" id="sprCard"><div class="art-head" style="margin:0"><h2>Does the case hold at your spread?</h2><button data-sprreset="${e(g.id)}">Reset</button></div>
  <div class="fw"><label for="spr" class="eyebrow">${e(name)} spread</label><input id="spr" type="number" step="0.5" value="${line}" data-g="${e(g.id)}" style="width:90px"></div>
  <p id="sprTxt"><b>${e(name)} ${lineTxt(line)}</b> · ${coverWords(line)} ${yes} of ${rows.length} comparison${rows.length === 1 ? '' : 's'} support${rows.length === 1 && yes === 1 ? 's' : ''} this side.</p>
  <div class="strip" id="sprRows">${rows.map(r => `<div class="tile"><span>${r[0]}</span><b class="${r[1] > 0 ? 'pos' : r[1] < 0 ? 'neg' : ''}">${sg(r[1], 1)} pts</b></div>`).join('')}</div>
  <p class="sub" style="margin:8px 0 0">Each number shows points above or below the spread after adding your line to the scoring margin. These overlapping samples are sensitivity checks, not win probabilities.</p>
  <p class="sub" style="margin:4px 0 0">${m.line_ref ? e(m.line_ref) + ' · ' : ''}Lines are snapshots. Editing the spread tests a scenario and leaves the original opinion intact.</p></div>`;
}
// Factor scorecard (owner's rule, Dec 20): a play qualifies on all the factors together, not price alone.
const FACTORS = { price: 'Price vs consensus', line_move: 'Line movement', handle: 'Money handle', injury: 'Injuries and lineups', rest_travel: 'Rest and travel', matchup: 'Matchup stats vs line', ratings: 'Ratings and public models', form: 'Recent form', weather: 'Weather', sentiment: 'X and cappers' };
const RULE_DEFAULT = 'Qualifies when the factor total is 5 or more, at least 3 different factors are positive, no factor is -2, price is not negative, and no material news is pending. 5-6 = 1u, 7-8 = 2u, 9+ = 3u.';
function scoreCheck(sc) {
  const f = sc.factors || [], tot = f.reduce((a, x) => a + (x.pts || 0), 0), pos = f.filter(x => x.pts > 0).length, worst = f.some(x => x.pts <= -2), pr = f.find(x => x.k === 'price');
  const fails = []; if (tot < 5) fails.push(`total ${tot} is under 5`); if (pos < 3) fails.push(`${pos} positive factor${pos === 1 ? '' : 's'}, needs 3`); if (worst) fails.push('a factor is at -2'); if (pr && pr.pts < 0) fails.push('price is worse than consensus'); if (!pr) fails.push('no price factor');
  return { tot, pos, fails, units: tot >= 9 ? 3 : tot >= 7 ? 2 : tot >= 5 ? 1 : 0 };
}
function scoreHtml(g) {
  const sc = g.score; if (!sc || !(sc.factors || []).length) return `<div class="card"><h2>Factor scorecard</h2><p class="empty">Not scored in this run. Runs from Dec 20 7:12 AM on score every priced game.</p></div>`;
  const c = scoreCheck(sc), q = g.verdict === 'qualified';
  return `<div class="card"><div class="art-head" style="margin:0"><h2>Factor scorecard · ${e(sc.selection || '')}</h2>${q ? `<span class="chip qualified">Qualified · ${sc.units ?? c.units}u</span>` : callChip(callOf(g))}</div>
  <p class="sub">Each factor scored -2 to +2 for this side, with its source. Total <b>${sg(c.tot, 0)}</b> from ${(sc.factors || []).length} factors, ${c.pos} positive.${!q && c.fails.length ? ' Not qualified: ' + c.fails.join('; ') + '.' : ''}</p>
  <div class="scroll"><table><thead><tr><th>Factor</th><th>Score</th><th style="min-width:140px"></th><th>Why</th><th>Source</th></tr></thead><tbody>${sc.factors.map(x => `<tr><td><b>${e(FACTORS[x.k] || x.k)}</b></td><td class="${x.pts > 0 ? 'pos' : x.pts < 0 ? 'neg' : ''}"><b>${sg(x.pts, 0)}</b></td><td><div class="pts">${[-2, -1, 0, 1, 2].map(v => `<i class="${v === 0 ? 'z' : ''} ${(x.pts > 0 && v > 0 && v <= x.pts) ? 'p' : (x.pts < 0 && v < 0 && v >= x.pts) ? 'n' : ''}"></i>`).join('')}</div></td><td>${e(x.note)}</td><td>${x.s ? src(x.s) : ''}</td></tr>`).join('')}</tbody></table></div>
  <p class="sub" style="margin:8px 0 0">${e(S.index.qualify_rule || RULE_DEFAULT)}</p></div>`;
}
const HOWTO = () => `<details class="card howto"><summary><b>How to read the board</b></summary><ul class="sub" style="margin:8px 0 0;padding-left:18px">
<li><b>Qualified</b> is the only call that means a play. Every factor is scored for the side (price, line movement, money handle, injuries, rest, matchup stats, ratings, form, weather, X), and the play qualifies on all of them together: ${e(S.index ? (S.index.qualify_rule || RULE_DEFAULT) : RULE_DEFAULT)}</li>
<li><b>Lean</b> is a factor total of 3-4: a side worth a look, not a play, not in the ledger.</li>
<li><b>Watch</b> means something could change the call (a price, an injury, a lineup). <b>Pass</b> means no case on either side.</li>
<li>The spread check and the recent form weight are scoring baselines, not models. They are not backtested.</li></ul></details>`;
function matchupHtml(g) {
  const m = g.matchup; if (!m) return `<div class="card"><h2>Matchup research</h2><p class="empty">Not collected for this game in this run. Team comparison, game logs and player form need a stats snapshot.</p></div>`;
  const duo = c => { const t = c[1] + c[2], w = t ? c[1] / t * 100 : 50; return `<div class="duo"><div class="duo-h"><b class="a">${c[1]}</b><span>${e(c[0])}</span><b class="h">${c[2]}</b></div><div class="duo-b"><i style="width:${w.toFixed(1)}%"></i><em></em></div></div>`; };
  const log = (name, xs) => { const n = xs.length, w = xs.filter(x => x[2] === 'W').length, s = i => (xs.reduce((a, x) => a + x[i], 0) / n).toFixed(1); return `<div><b>${e(name)} · ${w} win${w === 1 ? '' : 's'} in ${n}</b><div class="dimt">${s(3)} scored · ${s(4)} allowed</div><table class="log"><tbody>${xs.map(x => `<tr><td class="dimt">${e(x[0])}</td><td>${e(x[1])}</td><td class="${x[2] === 'W' ? 'pos' : 'neg'}" style="text-align:right"><b>${e(x[2])} ${x[3]}–${x[4]}</b></td></tr>`).join('')}</tbody></table></div>`; };
  const pl = (name, xs) => `<div><b class="${name === g.away ? 'ta' : 'th'}">${e(name)}</b>${xs.map(p => `<div class="pl"><b>${e(p[0])}</b> <span class="dimt">· ${p[1]} GP</span><div class="dimt">${e(p[2])}</div><div class="rec">Recent · ${e(p[3])}</div>${p[4] ? `<div><span class="chip watch">${e(p[4])}</span></div>` : ''}</div>`).join('')}</div>`;
  const b = baseline(g), sp = marketSpread(g), w = S.w / 100;
  const side = sideTxt(g, m), c = callOf(g);
  return `<div class="card brief"><div class="brief-top"><span class="eyebrow">${e(g.away)} at ${e(g.home)} · ${CALLS[c]}</span><span class="chip watch">${side ? 'Pregame opinion' : 'Research only'}</span></div><h2 class="brief-h">${side ? e(side) + ' · ' : ''}${e(m.head)}</h2><p>${e(m.body)}</p><hr><b class="change">${side ? 'What could beat this side' : 'What could change the read'}</b><p>${e(m.change)}</p></div>
  ${spreadHtml(g)}
  <div class="card"><h2>Team comparison</h2><p class="sub">Season, per game. Snapshot dated ${e(m.asof)}.</p><div class="duo-h" style="margin-bottom:4px"><b class="a">${e(g.away)}</b><span>Record</span><b class="h">${e(g.home)}</b></div>${m.records.map(x => `<div class="duo-h"><b class="a">${e(x[1])}</b><span>${e(x[0])}</span><b class="h">${e(x[2])}</b></div>`).join('')}<div style="margin-top:12px">${m.compare.map(duo).join('')}</div><p class="sub" style="margin:8px 0 0">Bars compare volume. Lower allowed values favor the defense.</p></div>
  <div class="card"><h2>Last five available games</h2><p class="sub">Newest first. Scores show the named team first.${m.recent_note ? ' ' + e(m.recent_note) : ''}</p><div class="two">${log(g.away, m.recent.a)}${log(g.home, m.recent.h)}</div></div>
  <div class="card"><h2>Player form</h2><p class="sub">Season averages per game. Recent covers the last ${m.window} appearances in the source. Check availability before using these figures.</p><div class="two">${pl(g.away, m.players.a)}${pl(g.home, m.players.h)}</div></div>
  ${b ? `<div class="card"><h2>Does recent form change the outlook?</h2><p class="sub">Season averages suggest ${by(g, b.season)}. Using just the five games above gives ${by(g, b.recent)}.</p><div class="fw"><label for="fw">Recent form weight</label><b id="fwPct">${S.w}%</b></div><input type="range" id="fw" min="0" max="100" step="5" value="${S.w}" data-g="${e(g.id)}" style="width:100%;padding:0"><div class="fw-out" id="fwOut">${by(g, b.at(w))}</div><p class="sub" style="margin:6px 0 0">Scoring baseline only, not a model. Each team's scoring average is paired with the opponent's average allowed, then the two windows are blended. They overlap. No adjustment for schedule strength, injuries or venue. Not backtested, and it says nothing about how often a team wins or covers.${sp != null ? ` Market spread for comparison: ${e(g.home)} ${sp > 0 ? '+' : ''}${sp}.` : ''}</p></div>` : ''}`;
}
V.games = () => {
  const all = games(), cnt = k => k === 'saved' ? all.filter(g => S.watch.has(g.id)).length : k === 'All' ? all.length : all.filter(g => callOf(g) === k).length;
  let gs = S.call === 'All' ? all : S.call === 'saved' ? all.filter(g => S.watch.has(g.id)) : all.filter(g => callOf(g) === S.call);
  const ord = { qualified: 0, lean: 1, watch: 2, pass: 3, none: 4 }; gs = [...gs].sort((a, b) => ord[callOf(a)] - ord[callOf(b)]);
  const day = (S.run.label || '').split(',')[0];
  const chip = `<div class="board-h"><div><h1 style="margin:0">${e(day)} board</h1><div class="dimt">${all.length} game${all.length === 1 ? '' : 's'} · ${all.filter(g => g.matchup).length} with matchup research · ${cnt('qualified')} qualified · run ${e(S.run.label)}</div></div></div>
  <div class="filters">${['All', 'qualified', 'lean', 'watch', 'pass', 'saved'].map(k => `<button data-set="call" data-v="${k}" class="${S.call === k ? 'on' : ''}">${k === 'All' ? 'All' : k === 'saved' ? 'Saved' : CALLS[k]} <span class="dimt">${cnt(k)}</span></button>`).join('')}</div>${HOWTO()}`;
  if (!gs.length) return chip + `<p class="empty">${S.call === 'saved' ? 'No saved matchups. Open a game and choose Save matchup.' : 'No games in this group.'}</p>`;
  const g = gs.find(x => x.id === S.sel) || gs[0], mk = market(g), F = g.factors || {}, m = g.matchup;
  const list = gs.map(x => { const st = (x.score && x.score.selection) || sideTxt(x, x.matchup), sp = marketSpread(x); return `<button class="gbtn ${x.id === g.id ? 'on' : ''}" data-sel="${e(x.id)}">${callChip(callOf(x))}${callOf(x) === 'qualified' && x.score ? ` <span class="chip qualified">${x.score.units ?? scoreCheck(x.score).units}u</span>` : ''}<span class="dimt" style="float:right">${e(x.start.replace(/^(Sat|Sun|Mon|Tue|Wed|Thu|Fri) /, ''))}</span><b>${e(x.away)} at ${e(x.home)}</b><span class="dimt">${e(x.sport)}${S.watch.has(x.id) ? ' · ★' : ''}${st ? ' · <span class="side">' + e(st) + '</span>' : sp != null ? ` · ${e(x.home)} ${lineTxt(sp)}` : ''}</span></button>`; }).join('');
  return chip + `<div class="md"><div class="hs"><button class="hs-btn l" data-hs="-1" aria-label="Earlier games">‹</button><aside class="glist">${list}</aside><button class="hs-btn r" data-hs="1" aria-label="More games">›</button></div><article>
  <div class="art-head"><div><h1>${e(g.away)} at ${e(g.home)}</h1><div class="dimt">${e(g.sport)} · ${e(g.start)}${g.venue ? ' · ' + e(g.venue) : ''}</div></div><button class="star ${S.watch.has(g.id) ? 'on' : ''}" data-star="${e(g.id)}">${S.watch.has(g.id) ? '★ Saved' : '☆ Save matchup'}</button></div>
  ${scoreHtml(g)}
  ${matchupHtml(g)}
  <div class="card"><h2>Market check · <span class="chip ${e(g.verdict)}">${g.verdict === 'none' ? 'No view' : e(g.verdict)}</span></h2><p class="sub">${e(g.verdict_note || '')}${g.trigger ? ' ' + e(g.trigger) : ''}</p><h3>Probabilities, three sources kept apart</h3>${mk.sides.a.best || mk.sides.h.best ? probTable(g, mk) : '<p class="empty">No moneyline recorded.</p>'}</div>
  <div class="card"><h2>Sportsbook comparison</h2>${oddsTable(g)}</div>
  <div class="card"><h2>Line history</h2>${(g.history || []).length ? `<div class="two">${g.history.map(h => `<div><div class="dimt">${e(h.m)} · ${src(h.s)}</div>${lineChart(h)}</div>`).join('')}</div>` : '<p class="empty">No earlier numbers recorded. History builds as runs accumulate.</p>'}</div>
  <div class="card"><h2>Money handle</h2>${handleTable(g.handle || [])}</div>
  <div class="card"><h2>Research notes</h2>${Object.keys(F).length ? Object.entries(F).map(([k, items]) => `<div style="margin-bottom:10px"><b>${e(k)}</b><ul class="items" style="margin-top:5px">${items.map(i => `<li class="${e(i.tier)}">${e(i.x)}<div class="meta"><span class="chip ${e(i.tier)}">${TIERS[i.tier]}</span>${src(i.s)}</div></li>`).join('')}</ul></div>`).join('') : '<p class="empty">Nothing collected for this game.</p>'}</div>
  <div class="card"><h2>Sources and gaps</h2><p class="sub">${m ? `Stats snapshot dated ${e(m.asof)}. Later games may be missing. ${e(m.gaps || '')}` : 'No stats snapshot for this game.'} ${e(S.run.read_note)} No live odds feed.${xOn() ? ' X was read this run.' : ' X was not read this run.'}</p><p class="sub">Not collected: ${NEED.join(', ')}.</p>${m ? `<div>${src(m.s)}</div>` : ''}</div>
  </article></div>`;
};
V.props = () => {
  const ps = S.run.props.filter(p => { const g = S.run.games.find(x => x.id === p.game); return (S.sport === 'All' || (g && g.sport === S.sport)) && hit(p.player, p.team, p.market, gname(p.game)); });
  return `<div class="card"><h2>Player and team props</h2><p class="sub">Posted prices with break-even and, where both sides are posted, the no-vig probability. No independent projections exist, so no expected value is shown.</p>${ps.length ? `<div class="scroll"><table><thead><tr><th>Player</th><th>Game</th><th>Market</th><th>Line</th><th>Over / Yes</th><th>Under</th><th>Break-even</th><th>No-vig over</th><th>Usage and streak</th><th>Book, read</th><th>Source</th></tr></thead><tbody>${ps.map(p => {
    const two = p.under != null, o = imp(p.over);
    return `<tr><td><b>${e(p.player)}</b><div class="dimt">${e(p.team)}</div></td><td>${e(gname(p.game))}</td><td>${e(p.market)}</td><td>${p.line ?? ''}</td><td>${am(p.over)}</td><td>${am(p.under)}</td><td>${pc(o)}</td><td>${two ? pc(o / (o + imp(p.under))) : '<span class="dimt">One side posted, margin included</span>'}</td><td class="dimt">${e(p.note || 'Not collected')}</td><td>${e(p.book)}<div class="dimt">${e(p.t)}</div></td><td>${src(p.s)}</td></tr>`;
  }).join('')}</tbody></table></div>` : '<p class="empty">No props match the filter.</p>'}</div>
  <div class="card"><h2>What a real prop view still needs</h2><p class="sub">Player usage, snap and minute shares, game logs and opponent-adjusted rates come from the historical stats database, which is not connected. Until then this table is a price board only.</p></div>`;
};
function scanRows() {
  const rows = []; for (const g of games()) { const mk = market(g); if (!mk.n) continue; for (const k of ['a', 'h']) { const s = mk.sides[k]; if (s.best) rows.push({ g, k, s, n: mk.n }); } }
  const key = { edge: r => -r.s.edge, gap: r => -(r.s.gap || 0), fair: r => -r.s.fair, game: r => r.g.away }[S.sort] || (r => -r.s.edge);
  return rows.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
}
const scanTable = rows => !rows.length ? '<p class="empty">No two-sided moneylines recorded.</p>' : `<div class="scroll"><table><thead><tr><th data-sort="game">Game</th><th>Side</th><th>Best price</th><th>Book</th><th>Break-even</th><th data-sort="fair">No-vig consensus</th><th>Books</th><th data-sort="edge">Edge</th><th data-sort="gap">Price gap across books</th><th>Flag</th></tr></thead><tbody>${rows.map(r => `<tr><td>${e(r.g.away)} at ${e(r.g.home)}</td><td><b>${e(r.s.name)}</b></td><td>${am(r.s.best[r.k][1])}</td><td>${e(r.s.best.b)}</td><td>${pc(r.s.be)}</td><td>${pc(r.s.fair)}</td><td>${r.n}</td><td class="${r.s.edge > 0 ? 'pos' : 'neg'}">${sg(r.s.edge)} pts</td><td>${r.s.books > 1 ? r.s.gap.toFixed(1) + ' pts' : '<span class="dimt">1 quote</span>'}</td><td>${r.s.edge >= S.index.threshold_pts ? '<span class="chip qualified">Clears the bar</span>' : r.s.edge > 0 ? '<span class="chip watch">Above fair</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`;
V.scanner = () => {
  const ls = []; for (const g of games()) for (const m of ['sp', 'tot']) { const d = lineSpread(g, m); if (d) ls.push({ g, m, d }); }
  const hs = games().flatMap(g => (g.handle || []).map(h => ({ ...h, game: `${g.away} at ${g.home}` })));
  const agg = {}; for (const h of hs) { const k = h.game + '|' + h.m + '|' + h.side.replace(/ [-+]?[\d.]+$/, ''); (agg[k] = agg[k] || []).push(h); }
  return `<div class="card"><h2>Moneyline scanner</h2><p class="sub">Every side with a current price. Edge is the no-vig consensus minus the break-even of the best price. Click a column heading to sort.</p>${scanTable(scanRows())}</div>
  <div class="card"><h2>Line discrepancies</h2><p class="sub">Games where current books post different spread or total numbers.</p>${ls.length ? `<div class="scroll"><table><thead><tr><th>Game</th><th>Market</th><th>Range</th><th>Books at each end</th></tr></thead><tbody>${ls.map(x => `<tr><td>${e(x.g.away)} at ${e(x.g.home)}</td><td>${x.m === 'sp' ? 'Spread, ' + e(x.g.home) : 'Total'}</td><td><b>${x.d.lo} to ${x.d.hi}</b></td><td>${x.d.books.filter(o => o.h[0] === x.d.lo).map(o => e(o.b)).join(', ')} at ${x.d.lo}; ${x.d.books.filter(o => o.h[0] === x.d.hi).map(o => e(o.b)).join(', ')} at ${x.d.hi}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">None found.</p>'}</div>
  <div class="card"><h2>Money handle, aggregated</h2><p class="sub">Plain average of the books that published a figure. Books do not publish dollar totals, so it cannot be weighted.</p>${Object.keys(agg).length ? `<div class="scroll"><table><thead><tr><th>Game</th><th>Market</th><th>Side</th><th>Aggregate money</th><th></th><th>Books reporting</th><th>Per book</th></tr></thead><tbody>${Object.values(agg).map(a => { const m = a.reduce((x, h) => x + h.money, 0) / a.length; return `<tr><td>${e(a[0].game)}</td><td>${e(a[0].m)}</td><td><b>${e(a[0].side)}</b></td><td><b>${m.toFixed(0)}%</b></td><td style="min-width:120px"><div class="track"><i style="width:${m}%"></i></div></td><td>${a.length}</td><td class="dimt">${a.map(h => `${e(h.b)} ${h.money}% money${h.bets != null ? ', ' + h.bets + '% bets' : ''}`).join('; ')}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="empty">No handle figures this run.</p>'}</div>`;
};
V.intel = () => {
  const xs = S.run.intel.filter(i => (S.sport === 'All' || i.sport === S.sport) && (S.tier === 'All' || i.tier === S.tier) && (S.rel === 'All' || i.rel === S.rel) && hit(i.title, i.body, gname(i.game))).sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || REL_RANK[a.rel] - REL_RANK[b.rel]);
  const btn = (k, v, l) => `<button data-set="${k}" data-v="${v}" class="${S[k] === v ? 'on' : ''}">${l}</button>`;
  return `<div class="filters"><span class="dimt">Reliability</span>${btn('tier', 'All', 'All')}${Object.entries(TIERS).map(([k, l]) => btn('tier', k, l)).join('')}<span class="dimt" style="margin-left:10px">Relevance</span>${['All', 'high', 'med', 'low'].map(r => btn('rel', r, r === 'All' ? 'All' : r === 'med' ? 'Medium' : r[0].toUpperCase() + r.slice(1))).join('')}</div>
  <p class="sub">Sorted by reliability, then relevance. ${xOn() ? 'X was read this run through the owner\'s Chrome; capper picks are public sentiment, self-reported and unchecked.' : 'X was not read this run, so no item here comes from X.'}</p>
  <ul class="items">${xs.map(i => `<li class="${e(i.tier)}"><b>${e(i.title)}</b>${e(i.body)}<div class="meta"><span class="chip ${e(i.tier)}">${TIERS[i.tier]}</span><span class="chip">${i.rel === 'med' ? 'Medium' : e(i.rel)} relevance</span><span>${e(i.sport)} · ${e(gname(i.game))}</span><span>${e(i.at)}</span>${src(i.s)}</div></li>`).join('')}</ul>${xs.length ? '' : '<p class="empty">No items match the filters.</p>'}`;
};
V.lab = () => {
  const st = ledgerStats(S.ledger), tp = S.run.games.flatMap(g => (g.third_party || []).filter(m => m.side !== 'draw').map(m => { const mk = market(g), k = m.side === 'away' ? 'a' : 'h'; return { g, m, fair: mk.n ? mk.sides[k].fair : null, name: mk.sides[k].name }; }));
  return `<div class="card"><h2>Model registry</h2><p class="sub">Independent models owned by this system. Market-derived numbers never appear in this list.</p><p class="empty"><span class="chip not_built">Not built</span> No model exists. Building one needs the historical stats database, then a chronological out-of-sample backtest before any probability is shown as a model output.</p></div>
  <div class="grid2"><div class="card"><h2>Model accuracy</h2><p class="sub">Computed from graded ledger plays that carried a model probability.</p>${st.bn ? `<table><tbody><tr><td>Plays scored</td><td><b>${st.bn}</b></td></tr><tr><td>Brier score</td><td><b>${st.brier.toFixed(3)}</b></td></tr></tbody></table>` : '<p class="empty">No scored plays yet.</p>'}</div>
  <div class="card"><h2>Third-party models against the market</h2><p class="sub">Public models seen this run, as a benchmark. They are not ours.</p>${tp.length ? `<table><thead><tr><th>Game</th><th>Model</th><th>Side</th><th>Model</th><th>No-vig market</th><th>Difference</th></tr></thead><tbody>${tp.map(x => `<tr><td>${e(x.g.away)} at ${e(x.g.home)}</td><td>${e(x.m.name)}</td><td>${e(x.name)}</td><td>${x.m.prob}%</td><td>${pc(x.fair)}</td><td>${x.fair != null ? sg(x.m.prob - x.fair * 100) + ' pts' : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">None seen.</p>'}</div></div>`;
};
V.ledger = () => {
  const L = S.ledger, st = ledgerStats(L);
  return `<div class="banner" style="border-color:var(--cherry);background:#33201f"><span class="chip sim">Simulated</span> ${e(L.unit_note)} Rows are stamped before the game starts and never edited. Units only, no win-loss record.</div>
  <div class="strip"><div class="tile"><b>${sg(st.units)}u</b><span>Net units</span></div><div class="tile"><b>${st.n}</b><span>Graded</span></div><div class="tile"><b>${st.open}</b><span>Open</span></div><div class="tile"><b>${st.roi == null ? 'n/a' : sg(st.roi * 100) + '%'}</b><span>ROI</span></div><div class="tile"><b>${st.clv == null ? 'n/a' : sg(st.clv * 100) + '%'}</b><span>Closing line value</span></div><div class="tile"><b>${st.dd.toFixed(1)}u</b><span>Max drawdown</span></div></div>
  <div class="grid2"><div class="card"><h2>Cumulative units</h2>${curveChart(st.curve)}</div><div class="card"><h2>Calibration</h2><p class="sub">Predicted probability against how often those plays won, in 10-point buckets.</p>${calChart(st)}</div></div>
  <div class="card"><h2>Plays</h2>${L.picks.length ? `<div class="scroll"><table><thead><tr><th>Stamped</th><th>Sport</th><th>Event</th><th>Selection</th><th>Book</th><th>Price</th><th>Units</th><th>Score</th><th>Close</th><th>Closing line value</th><th>Result</th></tr></thead><tbody>${L.picks.filter(p => hit(p.event, p.selection, p.sport)).map(p => `<tr><td>${e(p.stamped_at)}</td><td>${e(p.sport)}</td><td>${e(p.event)}</td><td><b>${e(p.selection)}</b></td><td>${e(p.book)}</td><td>${am(p.price)}</td><td>${p.units ?? 1}u</td><td>${p.score_total != null ? sg(p.score_total, 0) : ''}</td><td>${am(p.close_price)}</td><td>${p.close_price != null ? sg((dec(p.price) / dec(p.close_price) - 1) * 100) + '%' : ''}</td><td>${p.result ? e(p.result) : 'Open'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No plays have qualified yet.</p>'}</div>
  <div class="card"><h2>Day log</h2><table><thead><tr><th>Date</th><th>Run</th><th>Note</th></tr></thead><tbody>${L.days.map(d => `<tr><td>${e(d.date)}</td><td>${e(d.run_id)}</td><td>${e(d.note)}</td></tr>`).join('')}</tbody></table></div>`;
};
function nextRuns() {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).replace(/^24/, '00');
  const sch = S.index.schedule_et, later = sch.filter(t => t > p), fmt = t => { const [h, m] = t.split(':').map(Number); return `${(h + 11) % 12 + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  return [...later.map(t => ({ t: fmt(t), d: 'Today' })), ...sch.filter(t => t <= p).map(t => ({ t: fmt(t), d: 'Tomorrow' }))];
}
const INTEG = [
  ['X posts', 'Claude in Chrome on a computer that stays on. Turn on "Require this computer" for the scheduled task in the Claude desktop app, with Chrome signed in to X.', 'Chosen, waiting on that switch'],
  ['Timestamped odds and line history across books', 'An odds API key (The Odds API or a similar feed), called by the site on a timer and stored per snapshot.', 'Not connected'],
  ['Historical results, trends, opponent adjustments', 'A stats source per sport: nflverse for NFL, CollegeFootballData for college football, NBA stats, MoneyPuck for NHL, Bart Torvik for college basketball, football-data.co.uk for EPL and La Liga.', 'Not connected'],
  ['Independent model and backtests', 'Built on the stats source above, tested out of sample in date order before use.', 'Not built'],
  ['Permanent storage and admin login', 'Live on this site: runs and the ledger are stored in the pick book and can only be added to.', 'Working'],
  ['Scheduled runs writing to this site', 'A QUANT_KEY secret in Cloudflare, and a route for the research runs to send each run to PUT /api/quant/run/<id> and the ledger to PUT /api/quant/ledger with that key.', 'Not connected'],
  ['Automated grading', 'Done by the 11:12 PM run from final scores. The page computes units, ROI, closing line value, drawdown and calibration from the ledger file.', 'Working, no plays yet']
];
V.agent = () => {
  const r = S.run, ok = [...S.index.runs].reverse().find(x => true), nx = nextRuns();
  return `<div class="strip"><div class="tile" style="border-left-color:var(--good)"><b style="font-size:20px">${e(ok.label)}</b><span>Last successful run</span></div><div class="tile"><b>${S.index.runs.length}</b><span>Runs stored</span></div><div class="tile" style="border-left-color:var(--cobalt)"><b style="font-size:20px">${e(nx[0].d)} ${e(nx[0].t)} ET</b><span>Next scheduled run</span></div><div class="tile" style="border-left-color:${r.errors.length ? 'var(--bad)' : 'var(--good)'}"><b>${r.errors.length}</b><span>Errors this run</span></div></div>
  <div class="grid2"><div class="card"><h2>Upcoming runs</h2><p class="sub">From the schedule. A run that has not happened is never shown as done.</p><table><tbody>${nx.map(n => `<tr><td>${e(n.d)}</td><td><b>${e(n.t)} ET</b></td></tr>`).join('')}</tbody></table></div>
  <div class="card"><h2>Run history</h2><p class="sub">Every stored run. Pick one in the top bar to view it as it was.</p><table><thead><tr><th>Run</th><th>Kind</th><th></th></tr></thead><tbody>${[...S.index.runs].reverse().map(x => `<tr><td><b>${e(x.label)}</b></td><td>${e(x.kind)}</td><td>${x.id === r.id ? '<span class="chip ok">Viewing</span>' : ''}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="card"><h2>Data sources this run</h2><div class="scroll"><table><thead><tr><th>Source</th><th>Status</th><th>Note</th></tr></thead><tbody>${r.data_sources.map(d => `<tr><td><b>${e(d.name)}</b></td><td><span class="chip ${e(d.status)}">${STATUS[d.status] || e(d.status)}</span></td><td class="dimt">${e(d.note)}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="grid2"><div class="card"><h2>Sports coverage</h2>${covTable()}</div><div class="card"><h2>Errors and missing information</h2>${r.errors.length ? `<ul class="items">${r.errors.map(x => `<li class="rejected">${e(x)}</li>`).join('')}</ul>` : '<p class="empty">No errors.</p>'}<ul class="items">${r.missing.map(x => `<li class="watch">${e(x)}</li>`).join('')}</ul></div></div>
  <div class="card"><h2>Integrations needed</h2><div class="scroll"><table><thead><tr><th>For</th><th>What it takes</th><th>State</th></tr></thead><tbody>${INTEG.map(i => `<tr><td><b>${e(i[0])}</b></td><td>${e(i[1])}</td><td>${e(i[2])}</td></tr>`).join('')}</tbody></table></div></div>`;
};

// ---------- shell ----------
const route = () => { const h = location.hash.slice(1); return V[h] ? h : 'command'; };
function render() {
  const r = route(); document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + r));
  const sports = ['All', ...new Set(S.run.coverage.map(c => c.sport))];
  $('sportFilter').innerHTML = sports.map(s => `<button data-set="sport" data-v="${e(s)}" class="${S.sport === s ? 'on' : ''}">${e(s)}</button>`).join('') + `<span class="dimt" style="margin-left:8px">${e(S.run.read_note)}</span>`;
  const open = new Set([...document.querySelectorAll('details.game[open]')].map(d => d.dataset.g));
  $('view').innerHTML = V[r](); $('labStatic').hidden = r !== 'lab';
  document.querySelectorAll('details.game').forEach(d => { if (open.has(d.dataset.g)) d.open = true; });
  if (r === 'lab') calc();
  hsInit(); document.querySelector('#nav a.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); document.querySelector('.gbtn.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
// Sideways scrollers (section tabs, the game list on a phone): show an arrow on the side that has more.
const hsEl = w => w.querySelector('nav, .glist');
function hsUpdate(w) { const s = hsEl(w), side = s.scrollWidth - s.clientWidth > 4; w.classList.toggle('can-l', side && s.scrollLeft > 4); w.classList.toggle('can-r', side && s.scrollLeft < s.scrollWidth - s.clientWidth - 4); }
function hsInit() { document.querySelectorAll('.hs').forEach(w => { const s = hsEl(w); if (!s.dataset.hs) { s.dataset.hs = 1; s.addEventListener('scroll', () => hsUpdate(w), { passive: true }); } hsUpdate(w); }); }
addEventListener('resize', hsInit);
function calc() {
  const n = id => parseFloat($(id).value), bad = '<span class="dimt">Enter a price of +100 or more, or -100 or less.</span>', okp = a => !isNaN(a) && Math.abs(a) >= 100;
  const a1 = n('c1a'); $('c1o').innerHTML = okp(a1) ? `Decimal <b>${dec(a1).toFixed(3)}</b> · break-even <b>${pc(imp(a1), 2)}</b> · profit on 1 unit <b>${(dec(a1) - 1).toFixed(3)}u</b>` : bad;
  const a = n('c2a'), b = n('c2b');
  if (okp(a) && okp(b)) { const pa = imp(a), pb = imp(b), fa = pa / (pa + pb); $('c2o').innerHTML = `Margin <b>${pc(pa + pb - 1, 2)}</b><br>Side A fair <b>${pc(fa)}</b>, fair price <b>${am(toAm(fa))}</b><br>Side B fair <b>${pc(1 - fa)}</b>, fair price <b>${am(toAm(1 - fa))}</b>`; } else $('c2o').innerHTML = bad;
  const p = n('c3p') / 100, a3 = n('c3a'), u = (n('c3u') || 0) / 100;
  if (okp(a3) && p > 0 && p < 1) { const d = dec(a3), ev = q => q * d - 1, k = (p * d - 1) / (d - 1); $('c3o').innerHTML = `Expected value <b class="${ev(p) > 0 ? 'pos' : 'neg'}">${sg(ev(p) * 100)}%</b> per unit, range ${sg(ev(p - u) * 100)}% to ${sg(ev(p + u) * 100)}%<br>Break-even <b>${pc(imp(a3))}</b>, edge <b>${sg((p - imp(a3)) * 100)} pts</b>, fair price <b>${am(toAm(p))}</b><br>Kelly stake <b>${k > 0 ? pc(k) : '0%'}</b> of bankroll, quarter Kelly <b>${k > 0 ? pc(k / 4) : '0%'}</b>${ev(p - u) < 0 && ev(p) > 0 ? '<br><span class="dimt">The low end of your range is negative, so this is not a clear edge.</span>' : ''}`; } else $('c3o').innerHTML = '<span class="dimt">Enter a probability between 0 and 100 and a valid price.</span>';
}
let token = null; try { token = localStorage.getItem('tmc_admin'); } catch (x) {}
async function api(what) {
  const r = await fetch('/api/quant/' + what, { headers: token ? { authorization: 'Bearer ' + token } : {}, cache: 'no-store' });
  if (r.status === 401) { const err = new Error('login'); err.login = true; throw err; }
  if (!r.ok) throw new Error('The site answered ' + r.status + ' for ' + what);
  return r.json();
}
const runUrl = id => 'run/' + encodeURIComponent(id);
async function loadRun(id) {
  const i = S.index.runs.findIndex(r => r.id === id);
  S.run = await api(runUrl(id)); S.prev = i > 0 ? await api(runUrl(S.index.runs[i - 1].id)).catch(() => null) : null; render();
}
document.addEventListener('click', ev => {
  const s = ev.target.closest('[data-star]'); if (s) { ev.preventDefault(); const id = s.dataset.star; S.watch.has(id) ? S.watch.delete(id) : S.watch.add(id); saveWatch(); render(); return; }
  const hb = ev.target.closest('[data-hs]'); if (hb) { const s = hsEl(hb.parentElement); s.scrollBy({ left: +hb.dataset.hs * s.clientWidth * .7, behavior: 'smooth' }); return; }
  const g = ev.target.closest('[data-sel]'); if (g) { S.sel = g.dataset.sel; render(); document.querySelector('article')?.scrollIntoView({ block: 'nearest' }); return; }
  const rs = ev.target.closest('[data-sprreset]'); if (rs) { delete S.spr[rs.dataset.sprreset]; render(); return; }
  const tg = ev.target.closest('[data-toggle]'); if (tg) { S[tg.dataset.toggle] = !S[tg.dataset.toggle]; render(); return; }
  const b = ev.target.closest('[data-set]'); if (b) { S[b.dataset.set] = b.dataset.v; render(); return; }
  const t = ev.target.closest('th[data-sort]'); if (t) { S.sort = t.dataset.sort; render(); }
});
addEventListener('hashchange', render);
function sprPaint(g) { const c = document.getElementById('sprCard'); if (!c) return; const t = document.createElement('div'); t.innerHTML = spreadHtml(g); const n = t.firstElementChild; ['sprTxt', 'sprRows'].forEach(id => c.querySelector('#' + id).replaceWith(n.querySelector('#' + id))); }
document.addEventListener('input', ev => {
  if (ev.target.id === 'spr') { const v = parseFloat(ev.target.value), g = S.run.games.find(x => x.id === ev.target.dataset.g); if (!isNaN(v) && Math.abs(v) <= 60) { S.spr[g.id] = v; sprPaint(g); } return; }
  if (ev.target.id !== 'fw') return; S.w = +ev.target.value;
  const g = S.run.games.find(x => x.id === ev.target.dataset.g), b = baseline(g);
  $('fwPct').textContent = S.w + '%'; $('fwOut').innerHTML = by(g, b.at(S.w / 100));
});
$('q').addEventListener('input', ev => { S.q = ev.target.value.trim(); render(); });
$('runPick').addEventListener('change', ev => loadRun(ev.target.value));
['c1a', 'c2a', 'c2b', 'c3p', 'c3a', 'c3u'].forEach(id => $(id).addEventListener('input', calc));
async function boot() {
  try {
    [S.index, S.ledger] = await Promise.all([api('index'), api('ledger')]);
    $('login').hidden = true; $('view').hidden = false; $('sportFilter').hidden = false;
    $('runPick').innerHTML = [...S.index.runs].reverse().map(r => `<option value="${e(r.id)}">${e(r.label)}</option>`).join('');
    await loadRun(S.index.runs[S.index.runs.length - 1].id);
  } catch (x) {
    if (x.login) { $('login').hidden = false; $('view').hidden = true; $('sportFilter').hidden = true; $('labStatic').hidden = true; return; }
    $('view').innerHTML = `<div class="card"><h2>The stored runs did not load</h2><p class="sub">${e(x.message)}. Reload the page.</p></div>`;
  }
}
$('login').addEventListener('submit', async ev => {
  ev.preventDefault(); const pw = $('pw').value; $('loginErr').textContent = '';
  const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }) }).catch(() => null);
  if (!r || !r.ok) { $('loginErr').textContent = r && r.status === 401 ? 'Wrong password.' : 'Could not reach the site. Try again.'; return; }
  token = pw; try { localStorage.setItem('tmc_admin', pw); } catch (x) {} $('pw').value = ''; boot();
});
boot();
