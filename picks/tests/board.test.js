import test from 'node:test'
import assert from 'node:assert/strict'
import {archive,prior} from '../src/archive.js'
import {finals} from '../src/history.js'
import {decimal,report,normalized,evaluate,threshold,distance,et} from '../src/math.js'
import {analyze} from '../src/ratings.js'
import {locate} from '../src/travel.js'
import {fetchGames} from '../src/feeds.js'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import {assemble} from '../scripts/assemble.mjs'
const get=id=>archive.find(g=>g.id===id)
test('45 unique listings and 2 watch conditions, no false missing-data zeros',()=>{
 assert.equal(new Set(archive.map(x=>x.id)).size,45)
 assert.deepEqual(['Watch','Pass','Unrated'].map(s=>archive.filter(x=>x.status===s).length),[2,11,32])
 assert.equal(archive.filter(g=>g.quotes.length>0).length,41)
 for(const g of archive){
  assert.equal(et(g.start),'2026-12-29')
  for(const q of g.quotes)assert(decimal(q[2])>1)
 }
})
test('same book, same market and line, include draw, no partial market',()=>{
 const b=get('bha-tot'),v=get('uva-clem'),f=b.extra,t=get('tamucc-hou')
 assert.equal(normalized(b.quotes,b,b.quotes[0]),null)
 assert.equal(normalized(t.quotes,t,t.quotes[0]),null)
 const prices=f.quotes.filter(q=>q[0].endsWith(' ML')||q[0]==='Draw')
 assert.equal(prices.length,3)
 assert(Math.abs(prices.map(q=>normalized(prices,f,q).p).reduce((a,x)=>a+x)-1)<1e-9)
 assert.equal(normalized(v.quotes,v,v.quotes[0]).p.toFixed(3),'0.511')
 let incomplete=structuredClone(v.quotes);incomplete[1][0]='Over 140.5'
 assert.equal(normalized(incomplete,v,incomplete[0]),null)
 assert.equal(normalized([v.quotes[0],v.quotes[1],v.quotes[1]],v,v.quotes[0]),null)
})
test('break even, sensitivity, net payouts, thresholds',()=>{
 assert.equal(decimal(-99),null)
 assert(Math.abs(decimal(150,.02)-2.47)<1e-12)
 assert.equal(evaluate(-110,.55,0,.05).ev.toFixed(2),'0.05')
 assert(evaluate(-110,.55,0,.05).low<0)
 assert.equal(threshold(.5),101)
 for(let p of [.1,.3,.49,.501,.75,.81])assert(evaluate(threshold(p),p).ev>0)
 const r=report(prior)
 assert.equal(r.roi.toFixed(3),'0.320');assert.equal(r.net.toFixed(2),'0.96')
 assert.equal(r.dd,1);assert.equal(r.brier,null);assert.equal(r.clv,null)
 const o=report([{stamp:'2026',data:{units:3,status:'Open'}}]);assert.equal(o.roi,null)
})
test('historical test replicated from the available completed games',()=>{
 for(const [league,n,total] of [['NBA',118,196],['NHL',111,198]]){
 assert.equal(finals[league].length,total)
 assert.equal(finals[league].filter(r=>et(r.start)>='2026-12-29').length,0)
 let g=archive.find(x=>x.league===league)
 let {validation:v}=analyze(finals[league],g.away,g.home,g.start,league)
 assert.equal(v.n,n);assert.equal(v.brier<v.baseline,league==='NBA')
 }
 assert.equal(locate({home:'Chicago Bulls',neutral:true}),null)
 assert.equal(distance(null,null),null)
})
test('provider fixtures stay in Eastern day and preserve quote time uncertainty',async()=>{
 const original=globalThis.fetch
 const item={id:'123456',date:'2026-12-30T02:00Z',status:{type:{state:'pre'}},competitions:[{competitors:[{homeAway:'away',team:{displayName:'A'}},{homeAway:'home',team:{displayName:'B'}}],odds:[{provider:{name:'Book'},moneyline:{home:{close:{odds:'-180'}},away:{close:{odds:'+160'}}}}]}]}
 globalThis.fetch=async()=>Response.json({events:[item]})
 try{const [g]=await fetchGames('NBA','2026-12-29');assert.equal(g.quotes[0][3],'Time unknown');assert.equal((await fetchGames('NBA','2026-12-30')).length,0)}finally{globalThis.fetch=original}
})
test('picks remain private, immutable, deduplicated and locked at start',async()=>{
 const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(assemble()).toString('base64'))
 const db=new DatabaseSync(':memory:')
 for(const filename of readdirSync('drizzle').filter(s=>s.endsWith('.sql')))db.exec(readFileSync('drizzle/'+filename,'utf8'))
 const DB={prepare(sql){let s=db.prepare(sql);return {bind(...args){return {first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:s.run(...args)})}}}}}
 const send=(payload,user='owner')=>worker.fetch(new Request('https://example.org/api/records',{method:payload?'POST':'GET',headers:{'oai-authenticated-user-id':user,'content-type':'application/json'},body:payload?JSON.stringify(payload):null}),{DB,resolveSession:async()=>user})
 const data={start:new Date(Date.now()+86400000).toISOString(),play:'Side A ML',book:'Test',league:'NBA',away:'Side A',home:'Side B',odds:150,p:.44,units:1,fee:0}
 const spoofed=new Request('https://example.org/api/records',{headers:{'oai-authenticated-user-id':'owner'}})
 assert.equal((await worker.fetch(spoofed,{DB})).status,401)
 const id='pick:test'
 assert.equal((await send({action:'pick',id,data})).status,200)
 assert.equal((await send({action:'pick',id,data})).status,409)
 assert.equal((await send({action:'pick',id:'pick:bad',data:{...data,start:'2020-01-01'}})).status,400)
 assert.equal((await send({action:'grade',id,data:{status:'Win'}})).status,400)
 assert.deepEqual(await (await send(null,'other')).json(),[])
 assert.equal((await send(null,'')).status,401)
 const oldNow=Date.now;Date.now=()=>oldNow()+2*86400000
 try{assert.equal((await send({action:'grade',id,data:{status:'Loss',close:142}})).status,200)
 assert.equal((await send({action:'grade',id,data:{status:'Win'}})).status,409)}finally{Date.now=oldNow}
 const [entry]=await (await send()).json()
 assert.equal(entry.data.status,'Loss');assert.equal(entry.data.close,142)
})
