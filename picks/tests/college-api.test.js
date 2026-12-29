import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {assemble} from '../scripts/assemble.mjs'
import {settle,shortlist} from '../src/college-pricing.js'
import {bench} from '../src/college-tests.js'
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(assemble()).toString('base64'))
const db=new DatabaseSync(':memory:')
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')))db.exec(readFileSync('drizzle/'+f,'utf8'))
const DB={prepare(sql){let s=db.prepare(sql);return {bind(...args){return {first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:s.run(...args)})}}}}}
const api=(q,method='GET')=>worker.fetch(new Request('https://example.org/api/cbb'+q,{method}),{DB})
test('daily refresh and stored read are consistent, refresh ingests yesterday and rejects arbitrary writes',async()=>{
 const now=Date.now,fetch=globalThis.fetch
 const event=(id,date,state)=>({id,date:date+'T19:00:00Z',competitions:[{status:{type:{state}},neutralSite:false,competitors:['home','away'].map((homeAway,i)=>({homeAway,team:{id:i?'258':'228',isActive:true,conferenceId:'2',displayName:i?'Virginia Cavaliers':'Clemson Tigers'},score:i?'73':'66'}))}]})
 Date.now=()=>Date.parse('2026-12-30T13:00:00Z')
 globalThis.fetch=async url=>{
  if(url.includes('covers.com'))return new Response('unavailable',{status:502})
  if(url.includes('summary?'))return Response.json({header:{id:'10010'},boxscore:{teams:['228','258'].map(id=>({team:{id},statistics:['fieldGoalsMade-fieldGoalsAttempted','freeThrowsMade-freeThrowsAttempted','totalTurnovers','offensiveRebounds'].map((name,i)=>({name,displayValue:['22-53','10-17',14,6][i]}))}))}})
  const earlier=url.includes('20261229')
  return Response.json({events:earlier?[event('10010','2026-12-29','post')]:[event('10011','2026-12-30','pre')]})
 }
 try{
  assert.equal((await api('','POST')).status,405)
  assert.equal((await api('?view=status')).status,404)
  const data=await (await api('')).json(),s=await (await api('?view=status')).json()
  assert.equal(data.items.length,1);assert.equal(s.training,2244)
  assert.equal(s.reviewed,1);assert.equal(s.modeled,1);assert.equal(s.missingBoxes,0)
  assert.equal(s.day,'2026-12-30');assert.equal(s.readAt,data.readAt)
  assert.equal(s.injurySource,false);assert.equal(s.watch,0)
  assert.equal(data.items[0].cbb.evidence[0].last[0].pf,73)
 }finally{Date.now=now;globalThis.fetch=fetch}
})
test('push refunds, price signs, stale game exclusion and no cross-market filling',()=>{
 const f={margin:5,total:145,homeWin:.4,totalSD:17,marginSD:12}
 assert.equal(settle({a:70,h:75},'spread',[-5,-110,-110],f).net,0)
 assert.equal(settle({a:70,h:75},'total',[145,-110,-110],f).net,0)
 assert.equal(settle({a:80,h:75},'ml',[-150,130],f).net.toFixed(2),'1.30')
 assert.equal(settle({a:80,h:75},'ml',[-150,null],f),null)
 const data=JSON.parse(readFileSync('src/college-snapshot.json'))
 const list=shortlist(data.items,Date.parse(data.readAt))
 assert.ok(list.lean&&list.lean.move>0);assert.equal(list.pick,null)
 assert.equal(shortlist(data.items,Date.parse('2027-01-01')).lean,null)
 assert.equal(data.items.filter(g=>g.cbb.reason&&g.cbb.offers.length).length,0)
})
test('download reproduces totals from paired market rows, including the lean replay',async()=>{
 const res=await api('/results.csv')
 assert.equal(res.status,200)
 const lines=(await res.text()).split('\r\n').slice(1).map(row=>row.slice(1,-1).split('","'))
 assert.equal(lines.filter(x=>x.at(-1)==='lean').length,bench.lean.count)
 for(const b of bench.totals){
  const selected=lines.filter(r=>r[14]===b.type&&r[26]==='paper')
  assert.equal(selected.length,b.count)
  assert(Math.abs(selected.reduce((n,r)=>n+Number(r[28]),0)-b.net)<.01)
 }
})
