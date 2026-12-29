/**
 * Men's college basketball, full game including overtime.
 * All fits use prior Eastern dates, no odds and no result from the target day.
 * Rows are immutable from the caller's point of view. Prediction objects
 * contain only numbers/strings/plain objects and are safe to serialize.
 */
const DAY = 86400000;
const TEAM = 5, VENUE = 20, REST = 80;
const logistic = x => 1 / (1 + Math.exp(-x));
const validID = x => typeof x === 'string' && x.trim() !== '' || Number.isSafeInteger(x);
const dateNumber = d => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return NaN;
  const ms = Date.parse(d);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10) === d ? ms / DAY : NaN;
};
function clean(rows) {
  const map = new Map(), dates = new Map();
  for (const g of rows) {
    if (!g || !validID(g.home) || !validID(g.away) || g.home === g.away ||
        !Number.isSafeInteger(g.a) || !Number.isSafeInteger(g.h) ||
        g.a < 0 || g.h < 0 || g.a === g.h) continue;
    if (!dates.has(g.date)) dates.set(g.date, dateNumber(g.date));
    const date = dates.get(g.date);
    if (!Number.isFinite(date)) continue;
    const poss = Number.isFinite(g.poss) && g.poss >= 30 && g.poss <= 130 ? g.poss : null;
    const key = JSON.stringify([date, g.away, g.home]);
    const signature = JSON.stringify([date,g.away,g.home,g.a,g.h,!!g.n,poss]);
    if (map.has(key)) {
      // A conflicting full-game score cannot be resolved from input order.
      if (map.get(key)?.signature !== signature) map.set(key, null);
      continue;
    }
    map.set(key, { key, signature, date, away:g.away, home:g.home, a:g.a, h:g.h,
      venue:g.n ? 0 : 1, poss });
  }
  return [...map.values()].filter(Boolean).sort((a,b) =>
    a.date - b.date || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
function empty() {
  return { teams:new Map(), games:[], signatures:[], cal:[], count:0, sumTotal:0,
    sumPace:0, sumRatings:0, withPace:0, venueN:0, rest2:0, cross:0, venueY:0, restY:0,
    adv:0, restRate:0, baseTotal:0, basePace:0, baseEff:0, btHome:0, btRest:0,
    slope:1, correction:0, errMargin:0, errTotal:0, coldMargin:0, coldTotal:0,
    coldN:0, marginSD:null, totalSD:null };
}
function team(id) {
  return { id, n:0, for:0, against:0, last:null, opponents:[], parent:null, size:1,
    venue:0, rest:0, nP:0, sumPace:0, scored100:0, against100:0, venue100:0,
    rest100:0, power:0, total:0, tempo:0, off:0, def:0, bt:0, grad:0 };
}
function root(t) {
  while (t.parent) t = t.parent;
  return t;
}
function unite(t,u) {
  let a=root(t), b=root(u);
  if (a === b) return;
  if (a.size < b.size) [a,b]=[b,a];
  b.parent=a;
  a.size+=b.size;
}
const offDays = (t,d) => t.last === null ? null : Math.max(0,d-t.last-1);
// Four full off days exhaust this linear feature. Missing rest is never
// interpreted as a back-to-back.
function restDifference(h,a,date) {
  const x=offDays(h,date), y=offDays(a,date);
  return x===null || y===null ? 0 : Math.min(x,4)-Math.min(y,4);
}
function record(t,opp,g,sign,rest) {
  const pf=sign>0 ? g.h : g.a, pa=sign>0 ? g.a : g.h;
  t.n++; t.for+=pf; t.against+=pa; t.last=g.date;
  t.venue+=sign*g.venue; t.rest+=sign*rest;
  t.opponents.push({other:opp, hasPoss:g.poss!==null});
  if (g.poss!==null) {
    t.nP++; t.sumPace+=g.poss;
    t.scored100+=100*pf/g.poss;
    t.against100+=100*pa/g.poss;
    t.venue100+=sign*50*g.venue/g.poss;
    t.rest100+=sign*50*rest/g.poss;
  }
}
function add(s,g,pre) {
  for (const id of [g.home,g.away]) if (!s.teams.has(id)) s.teams.set(id,team(id));
  const h=s.teams.get(g.home), a=s.teams.get(g.away);
  const y=g.h-g.a, total=g.h+g.a, v=g.venue, r=pre.r;
  const result=Number(g.h>g.a);
  if (pre.eligible) {
    s.errMargin+=(y-pre.margin)**2;
    s.errTotal+=(total-pre.total)**2;
    s.cal.push({x:pre.rawLogit, v, result});
  }
  if (pre.total!==null) {
    s.coldMargin+=(y-pre.margin)**2;
    s.coldTotal+=(total-pre.total)**2;
    s.coldN++;
  }
  unite(h,a);
  record(h,a,g,1,r);
  record(a,h,g,-1,r);
  s.count++;
  s.sumTotal+=total;
  s.venueN+=v; s.rest2+=r*r; s.cross+=v*r;
  s.venueY+=v*y; s.restY+=r*y;
  if (g.poss!==null) {
    s.withPace++; s.sumPace+=g.poss; s.sumRatings+=100*total/g.poss;
  }
  s.games.push({h,a,v,r,result});
  s.signatures.push(g.signature);
}

// Coordinate descent. The margin response is home score minus away score.
// Totals and pace use additive team effects. Efficiency uses the offense of
// one team plus the opposing defensive allowance, per 100 possessions.
// All team effects have a five-game ridge penalty centered on league average.
function fitScores(s) {
  const teams=[...s.teams.values()];
  if (!s.baseTotal) s.baseTotal=s.sumTotal/s.count;
  if (s.withPace && !s.basePace) {
    s.basePace=s.sumPace/s.withPace;
    s.baseEff=s.sumRatings/(2*s.withPace);
  }
  for (let k=0;k<22;k++) {
    let vy=s.venueY, ry=s.restY, ty=s.sumTotal, py=s.sumPace, ey=s.sumRatings;
    for (const t of teams) {
      let margin=t.for-t.against-s.adv*t.venue-s.restRate*t.rest;
      let total=t.for+t.against-s.baseTotal*t.n;
      let pace=t.sumPace-s.basePace*t.nP;
      const correction=s.adv*t.venue100+s.restRate*t.rest100;
      let off=t.scored100-s.baseEff*t.nP-correction;
      let def=t.against100-s.baseEff*t.nP+correction;
      for (const {other:o,hasPoss} of t.opponents) {
        margin+=o.power;
        total-=o.total;
        if (hasPoss) {
          pace-=o.tempo;
          off-=o.def;
          def-=o.off;
        }
      }
      t.power=margin/(t.n+TEAM);
      t.total=total/(t.n+TEAM);
      t.tempo=pace/(t.nP+TEAM);
      t.off=off/(t.nP+TEAM);
      t.def=def/(t.nP+TEAM);
      vy-=t.power*t.venue;
      ry-=t.power*t.rest;
      ty-=t.total*t.n;
      py-=t.tempo*t.nP;
      ey-=(t.off+t.def)*t.nP;
    }
    s.adv=(vy-s.restRate*s.cross)/(s.venueN+VENUE);
    s.restRate=(ry-s.adv*s.cross)/(s.rest2+REST);
    s.baseTotal=ty/s.count;
    if (s.withPace) {
      s.basePace=py/s.withPace;
      s.baseEff=ey/(2*s.withPace);
    }
  }
}

// A separate Bradley-Terry fit sees only wins, losses, location and rest.
// Two preconditioned gradient blocks, with p(1-p) bounded above by 1/4.
function fitWins(s) {
  const teams=[...s.teams.values()];
  for (let k=0;k<24;k++) {
    for (const t of teams) t.grad=-TEAM*.25*t.bt;
    for (const g of s.games) {
      const err=g.result-logistic(g.h.bt-g.a.bt+s.btHome*g.v+s.btRest*g.r);
      g.h.grad+=err; g.a.grad-=err;
    }
    for (const t of teams) t.bt+=2*t.grad/(TEAM+t.n);
    let gv=-VENUE*.25*s.btHome, gr=-REST*.25*s.btRest;
    for (const g of s.games) {
      const err=g.result-logistic(g.h.bt-g.a.bt+s.btHome*g.v+s.btRest*g.r);
      gv+=g.v*err; gr+=g.r*err;
    }
    s.btHome+=2*gv/(VENUE+s.venueN);
    s.btRest+=2*gr/(REST+s.rest2);
  }
  // Logistic recalibration fits only logits issued BEFORE those games.
  // Regularize toward identity. A neutral court has no intercept, preserving
  // complementarity when team orientation is reversed.
  for (let i=0;i<8;i++) {
    let aa=10, ab=0, bb=10, gx=10*(1-s.slope), gv=-10*s.correction;
    for (const {x,v,result} of s.cal) {
      const p=logistic(s.slope*x+s.correction*v), w=p*(1-p);
      gx+=x*(result-p);
      gv+=v*(result-p);
      aa+=x*x*w; ab+=x*v*w; bb+=v*v*w;
    }
    const det=aa*bb-ab*ab;
    const da=(gx*bb-gv*ab)/det, db=(gv*aa-gx*ab)/det;
    s.slope=Math.max(0,s.slope+da);
    s.correction+=db;
    if (Math.max(Math.abs(da),Math.abs(db))<1e-7) break;
  }
}
function fit(s) {
  fitScores(s);
  fitWins(s);
  const eligible=s.cal.length>=30;
  const n=eligible ? s.cal.length : s.coldN;
  s.marginSD=n ? Math.sqrt((eligible ? s.errMargin : s.coldMargin)/n) : null;
  s.totalSD=n ? Math.sqrt((eligible ? s.errTotal : s.coldTotal)/n) : null;
}
function project(s,h,a,day,v) {
  const r=restDifference(h,a,day);
  const rawLogit=h.bt-a.bt+v*s.btHome+r*s.btRest;
  const margin=h.power-a.power+v*s.adv+r*s.restRate;
  const direct=s.baseTotal+h.total+a.total;
  const overlap=Math.min(h.nP,a.nP);
  const pace=overlap ? s.basePace+h.tempo+a.tempo : null;
  const efficiencyWeight=overlap ?
    Math.min(h.nP/h.n,a.nP/a.n)*overlap/(overlap+TEAM) : 0;
  const efficiencyTotal=pace===null ? null :
    pace*(2*s.baseEff+h.off+h.def+a.off+a.def)/100;
  const total=s.count ? direct*(1-efficiencyWeight)+(efficiencyTotal||0)*efficiencyWeight : null;
  const connected=root(a)===root(h) && a!==h;
  const eligible=s.count>=30 && h.n>=3 && a.n>=3 && connected;
  return { r,rawLogit,margin,total,pace,efficiencyWeight,connected,eligible };
}
function details(t,s,day) {
  const average=value=>t.n ? value/t.n : null;
  let schedule=0;
  for (const item of t.opponents) schedule+=item.other.power;
  return {
    games:t.n, possGames:t.nP, pf:average(t.for), pa:average(t.against),
    rest:offDays(t,day), rating:t.n ? t.power : null, sos:average(schedule),
    pace:t.nP ? s.basePace+t.tempo : null, offense:t.nP ? s.baseEff+t.off : null,
    defense:t.nP ? s.baseEff+t.def : null
  };
}
function quote(s,g,day) {
  const h=s.teams.get(g.home)||team(g.home), a=s.teams.get(g.away)||team(g.away);
  const v=g.n ? 0 : 1;
  const p=project(s,h,a,day,v);
  const both=!!(h.n && a.n && h!==a && Number.isFinite(day));
  const reason=!both ? 'Missing team history' :
    s.count<30 ? 'Fewer than 30 prior games' :
    h.n<5 || a.n<5 ? 'Fewer than five games for one or both teams' :
    !p.connected ? 'Schedules are disconnected' :
    s.cal.length<30 ? 'Fewer than 30 held-out forecasts' :
    !(s.marginSD>0 && s.totalSD>0) ? 'Unresolved residual scale' : '';
  return {
    margin:both ? p.margin : null, total:both ? p.total : null,
    pace:both ? p.pace : null, paceEstimated:both && p.pace!==null,
    efficiencyWeight:both ? p.efficiencyWeight : 0,
    homeWin:both ? logistic(s.slope*p.rawLogit+s.correction*v) : null,
    awayGames:a.n, homeGames:h.n, historyN:s.count,
    ready:!reason, reason, connected:p.connected, calibratedN:s.cal.length,
    marginSD:s.marginSD, totalSD:s.totalSD,
    homeAdvantage:v*s.adv, restEdge:s.restRate*p.r,
    away:details(a,s,day),home:details(h,s,day)
  };
}

// A verified prefix cache accelerates a chronological backtest issuing a
// slate each day. A revised result, earlier cutoff or extended same-day
// batch invalidates the cache. Market inputs intentionally never enter it.
let previous=null;
export function forecastSlate(history,slate) {
  if (!Array.isArray(slate) || !slate.length) return [];
  const rows=clean(Array.isArray(history)?history:[]);
  const todo=slate.map((g,i)=>({g:g||{},i,day:dateNumber(g?.date)}));
  const out=Array(slate.length);
  const valid=todo.filter(t=>Number.isFinite(t.day)).sort((a,b)=>a.day-b.day);
  for (const t of todo) if (!Number.isFinite(t.day)) out[t.i]=quote(empty(),t.g,t.day);
  if (!valid.length) return out;
  let s=previous;
  if (!s || !s.count || s.count>rows.length || rows[s.count-1].date>=valid[0].day ||
      rows[s.count]?.date===rows[s.count-1].date ||
      !s.signatures.every((sig,i)=>rows[i].signature===sig)) s=empty();
  for (const target of valid) {
    while (s.count<rows.length && rows[s.count].date<target.day) {
      const day=rows[s.count].date;
      const pending=[];
      for (let i=s.count;i<rows.length && rows[i].date===day;i++) {
        const g=rows[i];
        const h=s.teams.get(g.home)||team(g.home), a=s.teams.get(g.away)||team(g.away);
        pending.push([g,project(s,h,a,day,g.venue)]);
      }
      for (const [g,pre] of pending) add(s,g,pre);
      fit(s);
    }
    out[target.i]=quote(s,target.g,target.day);
  }
  previous=s;
  return out;
}
const clamp=x=>Math.max(0,Math.min(1,x));
function normal(z) {
  if (z===0) return .5;
  const x=Math.abs(z), t=1/(1+.2316419*x);
  const tail=.3989422804014327*Math.exp(-.5*x*x)*t*
    (.319381530+t*(-.356563782+t*(1.781477937+t*(-1.821255978+1.330274429*t))));
  return z>0 ? 1-tail : tail;
}
/** Home spread uses signed home line (e.g. -3.5), total uses the Over,
 *  ml uses home outright. To price the other side swap win/loss, keep push.
 *  Provisional odds must be gated on forecast.ready by downstream callers. */
export function probabilities(forecast,type,line) {
  const invalid={win:null,loss:null,push:null};
  if (!forecast) return invalid;
  if (type==='ml') {
    const p=forecast.homeWin;
    return Number.isFinite(p) && p>=0 && p<=1 ? {win:p,loss:1-p,push:0} : invalid;
  }
  const spread=type==='spread';
  if ((!spread && type!=='total') || !Number.isFinite(line)) return invalid;
  const cut=spread ? -line : line;
  const center=spread ? forecast.margin : forecast.total;
  const sd=spread ? forecast.marginSD : forecast.totalSD;
  if (!Number.isFinite(center) || !Number.isFinite(sd) || sd<=0) return invalid;
  const raw=k=>normal((k+.5-center)/sd);
  // Full games cannot end in a tie, and totals must be positive.
  const excluded=spread ? raw(0)-raw(-1) : raw(0);
  if (!(excluded<1)) return invalid;
  const cdf=k=>clamp((raw(k)-(k>=0 ? excluded : 0))/(1-excluded));
  const loss=cdf(Math.ceil(cut)-1);
  const push=Number.isInteger(cut) && cut!==0 ? clamp(cdf(cut)-loss) : 0;
  return {win:clamp(1-loss-push),loss,push};
}
