import {forecastSlate} from '../src/college-model.js'
import {pairs} from '../src/college-pricing.js'
import {bench} from '../src/college-tests.js'
import {distance} from '../src/math.js'
export const coversUrl='https://www.covers.com/sport/basketball/ncaab/injuries'
const qty=x=>Number.isFinite(x)?+x.toFixed(1):null
const label=(g,i)=>g[i+'School']||g[i+'Abbr']||g[i]
const benchmark=t=>bench.totals.find(r=>r.type===t)
function permitted(t) {
 const test=benchmark(t)
 return test&&test.lo>0&&test.model<test.baseline&&bench.seasons.every(s=>s.tests.find(r=>r.type===t)?.roi>0)
}
export function research(seed,slate,day,readAt,report,extra=[]){
 const year=Number(day.slice(0,4))-(+day.slice(5,7)<7?1:0)
 const history=[...seed.history,...extra].filter(g=>g.date>=year+'-07-01'&&g.date<day)
 const train=history.filter(g=>g.d1)
 const fs=forecastSlate(train,slate.map(g=>({id:g.eventId,date:day,away:g.awayId,home:g.homeId,n:g.neutral})))
 const names={...seed.names}
 for(const g of extra){names[g.home]=g.hn;names[g.away]=g.an}
 const geo=loc=>{const p=seed.cities[loc];return p?{lat:p[0],lon:p[1]}:null}
 const recent=(id,g)=>{
   const list=history.filter(r=>r.home===id||r.away===id).slice(-5).reverse()
   return {miles:distance(geo(g.loc),geo(list[0]?.loc)),last:list.map(r=>{
     const h=r.home===id,opp=h?r.away:r.home
     return {date:r.date,at:r.n?'vs':h?'Home vs':'at',name:names[opp]||'Team '+opp,pf:h?r.h:r.a,pa:h?r.a:r.h,d1:r.d1}
   })}
 }
 const items=slate.map((g,i)=>{
   const f=fs[i],a=label(g,'away'),h=label(g,'home')
   let reason=!g.d1?'One or both teams lack a confirmed Division I conference.':f.reason?f.reason+'.':''
   const evidence=['away','home'].map(side=>{
     let injury=report?.(g[side])??null
     return {...recent(g[side+'Id'],g),injury}
   })
   const offers=reason?[]:pairs(g,f).sort((a,b)=>b.edge-a.edge)
   const blocked=g.state!=='pre'||Date.parse(g.start)<=Date.parse(readAt)||g.notes.some(x=>x[0]==='Schedule alert')
   const picks=offers.filter(q=>q.edge>=.05&&permitted(q.type))
   const watch=!blocked&&picks.length>0
   const best=watch?picks[0]:offers.find(x=>x.type==='spread')||offers[0]
   const status=reason||!best?'Unrated':watch?'Watch':'Pass'
   const blockedReason=blocked?'Pregame window closed or game status changed.':''
   const detail=reason||(!best?'No complete two-sided price for comparison.':blockedReason||(watch?'Check the price and player availability before logging a paper entry.':'None of the three models passed the historical return and accuracy checks.'))
   const fav=f.margin>0?h:a
   const why=reason?reason+' This game stays visible for review.':`The margin model favors ${fav} by ${qty(Math.abs(f.margin))}. ${f.pace?'The total uses about '+qty(f.pace)+' possessions per side.':'The total uses earlier scores because possession data is missing.'} ${f.homeWin>=.5?h:a} has the higher outright win estimate.${f.margin*(f.homeWin-.5)<0?' The win and margin models disagree.':''}`
   const warnings=evidence.map(e=>e.injury?.length||0).reduce((a,b)=>a+b,0)
   const stats=g.stats.slice()
   const stat=(name,k,dir='none')=>stats.push([name,qty(f.away[k]),qty(f.home[k]),dir])
   stat('Earlier D1 games','games');stat('Adjusted offense / 100','offense','high');stat('Adjusted defense / 100','defense','low')
   stat('Possessions / game','pace');stat('Team strength · pts','rating','high');stat('Opponent strength · pts','sos','high')
   stat('Days off since D1 game','rest');stats.push(['Travel · est. miles',...evidence.map(e=>e.miles),'none'])
   const links=g.espnUrl?[['ESPN event',g.espnUrl]]:[]
   links.push(['Injury report',coversUrl])
   return {...g,readAt,stats,why,status,play:best?.play||'',odds:best?.odds??null,book:best?.book||'',links,models:[],trigger:detail,
    risk:`${warnings?warnings+' listed player updates. ':'Availability remains unconfirmed. '}Injuries, travel and line movement are shown as context. They do not change the fitted probabilities.`,
    cbb:{forecast:f,reason,offers,evidence,warnings,checked:evidence.filter(e=>e.injury!==null).length}}
 })
 return {day,readAt,items,training:train.length,through:train.at(-1)?.date||null,report:Boolean(report)}
}
export function coverage(data){
 const rows=data.items
 return {day:data.day,readAt:data.readAt,training:data.training,through:data.through,games:rows.length,
 reviewed:rows.filter(g=>g.cbb?.evidence.length===2).length,modeled:rows.filter(g=>!g.cbb.reason).length,
 priced:rows.filter(g=>g.quotes.length>0).length,compared:rows.filter(g=>g.cbb.offers.length).length,
 spread:rows.filter(g=>g.cbb.offers.some(o=>o.type==='spread')).length,
 total:rows.filter(g=>g.cbb.offers.some(o=>o.type==='total')).length,
 ml:rows.filter(g=>g.cbb.offers.some(o=>o.type==='ml')).length,
 twoTeamsChecked:rows.filter(g=>g.cbb.checked===2).length,
 teamsChecked:rows.reduce((n,g)=>n+g.cbb.checked,0),injurySource:data.report,
 trips:rows.flatMap(g=>g.cbb.evidence).filter(e=>e.miles!=null).length,
 unparsed:data.unparsed||0,pending:data.pending||0,missingDays:data.missingDays||0,
 missingBoxes:data.missingBoxes||0,watch:rows.filter(g=>g.status==='Watch').length}
}
