import {bench} from './college-tests.js'
import {pct,signedPct,sign,minutes} from './math.js'
import {labelsC} from './college-pricing.js'
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const n=x=>Number.isFinite(x)?x.toFixed(1):'—'
const u=x=>sign(+x.toFixed(2))+'u'
const metric=(k,v)=>`<div><small>${k}</small><b>${v}</b></div>`
const abbr=(g,s)=>e(g[s+'Abbr']||g[s+'School']||g[s])
export function ribbon(s){
 if(!s)return ''
 return `<section class="cbar panel" aria-label="College basketball coverage">
 <button data-a="coverage"><span class="liveball"></span> Men's D1 <small>Coverage ↗</small></button>
 ${metric('Games reviewed',s.reviewed+' / '+(s.games+s.unparsed))}${metric('Three projections',s.modeled)}${metric('Spread prices',s.spread)}${metric('Total prices',s.total)}${metric('Moneylines',s.ml)}
 <button class="auditlink" data-a="bench">Research only <small>See backtests →</small></button></section>`
}
export function coverageText(s){
 if(!s)return ''
 return `<h3>Men’s Division I · ${s.day}</h3><p>ESPN’s Division I scoreboard lists games involving a Division I team, including opponents from other divisions. Each listing goes through schedule, opponent, price and availability checks. All counts below refer to the entire slate before filters.</p>
 ${[['Matchup reports',s.reviewed+' / '+(s.games+s.unparsed)],['Forecasts across three markets',s.modeled],['At least one posted quote',s.priced],['Forecasts with a price pair',s.compared],['Spread / total / moneyline pairs',s.spread+' / '+s.total+' / '+s.ml],['Injury source matched',s.teamsChecked+' / '+(2*s.games)+' teams'],['Both injury reports matched',s.twoTeamsChecked+' games'],['Covers report read',s.injuryReadAt?minutes(s.injuryReadAt)+' ET':'Unavailable'],['Last injury check',s.injuryIssue?e(s.injuryIssue):s.injurySource?'Available':'Missing'],['Travel estimates',s.trips+' / '+(2*s.games)+' trips'],['Earlier D1 finals',s.training],['Last D1 result',s.through||'Unavailable'],['Missing scoreboard days',s.missingDays],['Recent boxes pending',s.pending],['Recent boxes missing',s.missingBoxes],['Unrecognized or out-of-day listings',s.unparsed]].map(([k,v])=>`<div class="spread"><span>${k}</span><b>${v}</b></div>`).join('')}
 <p>Read at ${minutes(s.readAt)} ET. ${s.backup?'This is the saved morning snapshot.':s.stale?'Latest refresh failed. Showing the previous read.':'The daily board can reuse a recent read for 15 minutes.'} A read time says when we checked the feed. Individual quote timestamps are unavailable.</p>
 <div class="links"><a href="https://www.espn.com/mens-college-basketball/scoreboard/_/date/${s.day.replaceAll('-','')}/group/50" target="_blank" rel="noreferrer">ESPN scoreboard</a><a href="https://www.covers.com/sport/basketball/ncaab/injuries" target="_blank" rel="noreferrer">Covers injuries</a></div>`
}
export function projection(g){
 const {forecast:f,reason,offers,evidence,checked,warnings}=g.cbb
 const home=abbr(g,'home'),away=abbr(g,'away')
 const note=`<div class="newsline"><span>${checked}/2 injury reports · ${warnings} player listings${g.cbb.injuryIssue&&checked?' · Earlier read':''}</span><button class="textlink" data-a="jumpnews">Team news ↓</button></div>`
 if(reason)return `<div class="project"><div class="eyebrow">Model coverage</div><p>${e(reason)} Projections withheld.</p>${note}</div>`
 const side=(f.margin>=0?home:away),p=f.homeWin,win=p>.5?home:away
 const points=(v)=>n((f.total+v*f.margin)/2)
 const cells=[['Margin',side+' by '+n(Math.abs(f.margin))],['Total',n(f.total)+' pts'],['Win chance',win+' '+pct(Math.max(p,1-p),0)]]
 return `<div class="project">
 <div class="scorehead"><span>Projected score</span><b>${away} ${points(-1)} &nbsp;·&nbsp; ${home} ${points(1)}</b></div>
 <div class="projgrid">${cells.map(r=>metric(...r)).join('')}</div>
 <div class="mlscale"><span style="width:${(100*(1-p)).toFixed(3)}%"></span></div>
 <div class="mllegend"><span>${away} ${pct(1-p)}</span><span>Outright win</span><span>${home} ${pct(p)}</span></div>${note}</div>`
}
export function priceCompare(g){
 const {offers}=g.cbb
 if(!offers.length)return '<p>No paired market with an eligible forecast is available.</p>'
 return `<div class="tablebox"><table><thead><tr><th>Outcome</th><th>Model</th><th>No vig</th><th>Break-even</th><th>Push</th></tr></thead><tbody>
 ${[...offers].sort((a,b)=>Object.keys(labelsC).indexOf(a.type)-Object.keys(labelsC).indexOf(b.type)||a.i-b.i).map(x=>`<tr><td>${e(x.play)}<small>${e(x.book)} · ${sign(x.odds)}</small></td><td>${pct(x.p)}</td><td>${pct(x.fair)}</td><td>${pct(x.be)}</td><td>${pct(x.push)}</td></tr>`).join('')}</tbody></table></div><p class="muted">Model percentages exclude pushes. No vig removes the book’s margin. Break-even includes the posted price. A gap is a research signal only. All three historical tests lost money.</p><button class="textlink" data-a="bench">Review historical returns →</button>`
}
export function availabilityText(g){
 return `<p class="muted">Covers · ${g.cbb.injuryReadAt?minutes(g.cbb.injuryReadAt)+' ET':'Read time unavailable'}${g.cbb.injuryIssue?' · Latest check failed. Using earlier data when available.':''}</p>`+g.cbb.evidence.map((v,i)=>`<h3>${e(i?g.home:g.away)}</h3>${v.injury===null?'<p>No matching report.</p>':v.injury.length?v.injury.map(z=>`<p>${e(z)}</p>`).join(''):'<p>No injuries listed.</p>'}`).join('')+'<p class="muted">Covers reports may include older entries. Confirm active lineups separately.</p>'
}
export function recentC(g){
 const f=g.cbb.forecast
 return `<p>${f.historyN.toLocaleString()} earlier D1 finals. Team and opponent strength are estimated points above or below average. Rest counts full days since the last D1 matchup. Travel uses straight-line distance from the previous listed game’s host city. Actual itineraries can differ.</p>
 ${g.cbb.evidence.map((x,i)=>`<h3>${e(i?g.home:g.away)} · ${x.miles==null?'Trip unknown':x.miles+' mi'}</h3>${x.last.length?x.last.map(r=>`<div class="spread"><small>${r.date.slice(5)}</small><span>${r.at} ${e(r.name)}${!r.d1?' *':''}</span><b class="${r.pf>r.pa?'mint':''}">${r.pf}–${r.pa}</b></div>`).join(''):'<p>No prior games in this feed.</p>'}`).join('')}
 <p class="muted">* Outside the two-D1-team training sample. The last five games can include other opponents.</p>${!g.cbb.reason?`<p>Estimated home advantage ${n(f.homeAdvantage)} pts. Home rest adjustment ${n(f.restEdge)} pts. Prior model errors averaged ${n(f.marginSD)} points on margins and ${n(f.totalSD)} on totals by root mean squared error.</p>`:''}<button class="textlink" data-a="methods">How the models work</button>`
}
export const methodText=`<h3>College basketball · three models</h3>
<p>Men’s Division I forecasts use earlier Eastern dates in the same season. Both teams need at least five prior D1 games, shared opponents directly or through a chain of teams, 30 league results and 30 earlier calibration forecasts. All forecasts include overtime.</p>
<p><b>Spread</b> estimates home margin using opponent-adjusted team ratings, venue and rest. Regularization pulls ratings with small samples toward average. Neutral games remove home advantage.</p>
<p><b>Total</b> combines a model of combined scores with estimated possessions and opponent-adjusted offense and defense per 100 possessions. Box scores contribute field goal attempts minus offensive rebounds plus turnovers plus 0.475 times free throw attempts. Earlier scores carry more weight if possession data is thin.</p>
<p>Both point models convert forecast errors to approximate normal distributions. Whole points can push. The spread model excludes tied finals.</p>
<p><b>Moneyline</b> uses a separate Bradley–Terry win/loss model adjusted for venue and rest, recalibrated using earlier out-of-sample predictions. It can disagree with the projected score.</p>
<p>Prices, injury reports and travel are displayed separately. A watch requires a five-point probability advantage, a positive historical return in each season, a positive lower interval bound and better probability accuracy than the market. No CBB model has cleared that test.</p>`


function trend(values){
 const max=Math.max(...values,0),min=Math.min(...values,0)
 const y=x=>8+68*(max-x)/((max-min)||1)
 const path=values.map((v,i)=>(i?'L':'M')+(5+i*310/(values.length-1)).toFixed(2)+' '+y(v).toFixed(2)).join(' ')
 return `<svg class="returnplot" viewBox="0 0 320 86" role="img" aria-label="Simulated cumulative profit in units, by date, ending at ${n(values.at(-1))}"><path d="M5 ${y(0)} H315" stroke="#737d8a" stroke-dasharray="4 4"/><path d="${path}" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="315" cy="${y(values.at(-1))}" r="3" fill="currentColor"/></svg>`
}
const total=(rows,k)=>rows.reduce((a,b)=>a+b[k],0)
export function benchView(which){
 const list=which==='Combined'?bench.seasons:bench.seasons.filter(x=>x.season===which)
 const runs=which==='Combined'?bench.totals:list[0].tests
 return `<div class="bench panel performance"><div class="benchhead"><div><div class="eyebrow">Men’s D1 · Historical test</div><h2>College basketball returns</h2></div>
 <a class="button" href="/api/cbb/results.csv" download>Export test CSV ↓</a></div>
 <div class="ledgernav">${['Combined',...bench.seasons.map(x=>x.season)].map(v=>`<button data-a="cbbperiod" data-val="${v}" class="${which===v?'active':''}">${v}</button>`).join('')}</div>
 <p>${total(list,'matched').toLocaleString()} games had eligible forecasts and paired closing prices out of ${total(list,'finals').toLocaleString()} finals. Each model lost money. Automatic CBB picks are off.</p>
 <div class="betcards">${runs.map(t=>`<article><div class="benchhead"><h2>${labelsC[t.type]}</h2><b class="${t.roi>0?'mint':'loss'}">${signedPct(t.roi,2)} ROI</b></div><div class="microcopy">${t.count.toLocaleString()} simulated entries · ${t.n.toLocaleString()} markets tested</div>
 ${trend(t.curve)}
 <div class="microcopy">Cumulative units by betting day</div>
 ${[['Net profit',u(t.net)],['Wins / losses / pushes',[t.w,t.l,t.push].join(' / ')],['Max drawdown',n(t.dd)+'u'],['95% ROI interval',pct(t.lo)+' to '+pct(t.hi)],['Brier · model / market',t.model.toFixed(4)+' / '+t.baseline.toFixed(4)]].map(([k,v])=>`<div class="spread"><span>${k}</span><b>${v}</b></div>`).join('')}</article>`).join('')}</div>
 <p>Lower Brier scores mean more accurate probabilities. The market estimate removes the book’s margin. Each comparison includes all eligible, non-push outcomes, even when the simulation passed.</p>
 <details><summary>Lean of the day · exploratory replay</summary><div class="body"><p>${which==='Combined'?bench.lean.count:list[0].lean.count} selections at recorded closing prices · ${signedPct((which==='Combined'?bench.lean:list[0].lean).roi,2)} ROI in this view. The CSV marks each qualifying selection.</p>${leanRules}</div></details>
 <details><summary>Test rules, dates and missing prices</summary><div class="body">
 ${list.map(l=>`<p><b>${l.season}</b> · ${l.first} through ${l.last}. Paired quotes on ${l.priced.toLocaleString()} of ${l.finals.toLocaleString()} games. The first eligible comparison was ${l.firstTest}. ${l.poss.toLocaleString()} finals had possession estimates.</p>`).join('')}
 <p>Each season starts from scratch. For each date, only earlier results enter the forecasts. We use DraftKings closing fields via ESPN. One unit goes to the side with the larger advantage if its model probability, conditional on a decision, exceeds break-even by at least five percentage points. At most one side per game per market qualifies. Pushes return the stake and count toward total risk. ROI divides net profit by units risked. The quoted odds include the book’s margin.</p>
 <p>Intervals resample full betting days 2,000 times. They describe sampling variability and cannot account for changing team rosters, line availability, or selection bias. Closing times were unavailable. This retrospective test excludes slippage, taxes and extra fees. Injury and travel data were not used to train the models.</p>
 <div class="links"><a target="_blank" rel="noreferrer" href="https://www.espn.com/mens-college-basketball/scoreboard/_/date/20260212/group/50">ESPN scores</a><a target="_blank" rel="noreferrer" href="https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_mens_college_basketball_team_boxscores">Box scores</a><button class="textlink" data-a="methods">Model details</button></div>
 </div></details></div>`
}


export function dailyList(s){
 const a=s?.shortlist
 if(!a)return ''
 const entry=(x,title)=>`<button data-a="researchgame" data-id="${e(x.id)}"><small>${title}</small><strong>${e(x.play)} <span>${sign(x.odds)} ↗</span></strong></button>`
 return `<section id="shortlist" class="panel">
 ${a.lean?entry(a.lean,'Lean of the day · research'):'<div><small>Lean of the day</small><strong>No qualifying lean</strong></div>'}
 <button data-a="bench"><small>Pick of the day</small><strong class="amber">Pass · See results ↗</strong></button>
 <button data-a="others"><small>Other leans</small><strong>${a.others.length} for review ↗</strong></button>
 <button data-a="leanrules" class="textlink">How it ranks</button>
 </section>`
}
export function listText(s){
 const list=s?.shortlist?.others||[]
 return `<p>These are unvalidated spread comparisons. The two winner estimates agree and the line moved in their favor or stayed flat. The pick of the day remains a pass.</p>${list.map(x=>`<button class="leancard" data-a="researchgame" data-id="${e(x.id)}"><b>${e(x.play)} · ${sign(x.odds)} ↗</b><small>${e(x.away)} at ${e(x.home)} · ${minutes(x.start)} ET</small><small>${e(x.book)} · ${n(x.move)} pt move · ${x.checked}/2 injury reports · ${x.listings} listings</small></button>`).join('')||'<p>No other games meet the criteria.</p>'}`
}
export const leanRules=`<h3>Lean of the day</h3><p>The spread and moneyline models must agree on the outright winner. Its estimated cover probability must beat the posted break-even rate by five percentage points or more, and the spread must have moved toward that team since opening. The largest qualifying gap ranks first. Other leans can include unchanged lines. Always check player availability and the exact current price.</p>
<p>This is an exploratory ranking. Across both seasons, the closing-line replay selected one team on ${bench.lean.count} days and returned ${signedPct(bench.lean.roi,2)}. Its 95% interval ran from ${pct(bench.lean.lo)} to ${pct(bench.lean.hi)}. The first season lost money. It uses closing lines, so it cannot verify a morning lean.</p>
<h3>Pick of the day</h3><p>All three base models failed the return and probability accuracy tests. No pick qualifies. Research leans can change as prices move or games start.</p>`

