import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {forecastSlate} from '../src/college-model.js'
import {settle,betLabel,labelsC,screen,rankLean} from '../src/college-pricing.js'
const read=f=>JSON.parse(readFileSync(f,'utf8'))
const types=Object.keys(labelsC)
const csv=[['season','ET_date','ESPN_event','away','home','away_points','home_points','venue_type','prior_away','prior_home','expected_home_margin','expected_total','pace','home_win','market','book','home_line_or_total','home_or_over_price','away_or_under_price','highest_edge_side','price','p_decision','push_probability','market_no_vig','break_even','edge','action','result','unit_net','research_lean']]
const round=(x,n=5)=>Number.isFinite(x)?+x.toFixed(n):''
function summarize(rows,type){
 const a=rows.filter(r=>r.type===type),b=a.filter(r=>r.selected),noPush=a.filter(r=>r.model!=null)
 const mean=k=>noPush.length?round(noPush.reduce((v,r)=>v+r[k],0)/noPush.length):null
 let net=0,peak=0,dd=0,w=0,l=0
 const days=new Map()
 for(const r of b) {
   net+=r.net;peak=Math.max(net,peak);dd=Math.max(dd,peak-net)
   if(r.result>0)w++
   if(r.result<0)l++
   const d=days.get(r.date)||{u:0,n:0};d.u+=r.net;d.n++;days.set(r.date,d)
 }
 let curve=[0],last=0
 for(const d of days.values())curve.push(round(last+=d.u,3))
 // Daily block bootstrap preserves correlation of picks from the same date.
 const blocks=[...days.values()],sample=[]
 let seed=8132
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 if(blocks.length>=10)for(let k=0;k<2000;k++){
  let n=0,u=0
  for(let j=0;j<blocks.length;j++){let b=blocks[Math.floor(random()*blocks.length)];n+=b.n;u+=b.u}
  sample.push(u/n)
 }
 sample.sort((a,b)=>a-b)
 return {type,n:a.length,count:b.length,decisions:noPush.length,w,l,push:b.length-w-l,net:round(net),dd:round(dd),roi:b.length?round(net/b.length):null,model:mean('model'),baseline:mean('baseline'),lo:sample.length?round(sample[49]):null,hi:sample.length?round(sample[1949]):null,curve}
}
const all=[],seasons=[]
for(const season of ['2025–26','2026–27']){
 const year=season.slice(0,4)
 if(!existsSync('data/'+year+'.json'))continue
 const games=read('data/'+year+'.json'),names=read('data/'+year+'-names.json')
 const rows=[],gamesByDay=Object.groupBy(games,g=>g.date),seen=new Set(),history=[]
 const count={ready:0,priced:0,matched:0,poss:0},books=new Set()
 for(const date of Object.keys(gamesByDay).sort()){
  const today=gamesByDay[date],candidates=[]
  const slate=today.map(({id,away,home,n})=>({id,away,home,n,date}))
  const fs=forecastSlate(history,slate)
  for(const [i,g] of today.entries()){
   assert(!seen.has(g.id));seen.add(g.id)
   assert(g.home!==g.away&&Number.isInteger(g.h)&&Number.isInteger(g.a)&&g.h!==g.a)
   const f=fs[i]
   if(g.poss)count.poss++
   if(g.market&&types.some(t=>g.market[t]))count.priced++
   if(!f?.ready)continue
   count.ready++
   const prev=rows.length
   for(const type of types){
    const market=g.market?.[type]
    if(!market)continue
    const s=settle(g,type,market,f)
    if(!s)continue
    books.add(g.market.book)
    const {side:x,selected,result,net}=s
    const sides={home:names[g.home]||g.home,away:names[g.away]||g.away}
    rows.push({...s,type,date})
    csv.push([season,date,g.id,sides.away,sides.home,g.a,g.h,g.n?'neutral':'home',f.awayGames,f.homeGames,round(f.margin),round(f.total),round(f.pace),round(f.homeWin),type,g.market.book,type==='ml'?'':x.line,...market.slice(-2),betLabel(sides,type,x.line,x.i),x.odds,round(x.p),round(x.push),round(x.fair),round(x.be),round(x.edge),selected?'paper':'pass',result>0?'win':result<0?'loss':'push',selected?round(net):0,''])
    const lean=screen(f,x,g.open?.spread?.[0])
    if(lean&&lean.move>0&&g.open.book===g.market.book)candidates.push({...lean,id:g.id,s,index:csv.length-1})
   }
   if(rows.length>prev)count.matched++
  }
  if(candidates.length){
    const top=candidates.sort(rankLean)[0]
    csv[top.index][csv[0].length-1]='lean'
    rows.push({...top.s,date,type:'lean'})
  }
  history.push(...today.map(({id,date,away,home,a,h,n,poss})=>({id,date,away,home,a,h,n,poss})))
 }
 all.push(...rows)
 const entry={season,first:history[0].date,last:history.at(-1).date,firstTest:rows[0]?.date,lastTest:rows.at(-1)?.date,finals:history.length,...count,books:[...books],tests:types.map(t=>summarize(rows,t)),lean:summarize(rows,"lean")}
 seasons.push(entry)
 console.log(season,JSON.stringify(entry,(k,v)=>['curve'].includes(k)?undefined:v))
}
const totals=types.map(t=>summarize(all,t))
console.log('total',JSON.stringify(totals,(k,v)=>k==='curve'?undefined:v))
const csvBody=csv.map(row=>row.map(v=>'"'+String(typeof v==='string'&&/^[\t\r =+@-]/.test(v)?"'"+v:v).replaceAll('"','""')+'"').join(',')).join('\r\n')
writeFileSync('src/college-tests.js','export const bench='+JSON.stringify({seasons,totals,lean:summarize(all,"lean")})+'\n')
writeFileSync('data/backtest.b64',gzipSync(csvBody,{level:9}).toString('base64'))

