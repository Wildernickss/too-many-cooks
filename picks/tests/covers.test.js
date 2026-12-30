import test from 'node:test'
import assert from 'node:assert/strict'
import {coversFrom} from '../src/feeds.js'
import {assemble} from '../scripts/assemble.mjs'

// ESPN-shaped finals. homeLine is the home team's closing spread (negative = home favored).
const ev=(id,away,a,home,h,odds,extra={})=>({id,date:'2026-12-29T23:00:00Z',season:{type:2},competitions:[{
 status:{type:{state:'post',completed:true,name:'STATUS_FINAL'}},
 competitors:[{homeAway:'away',score:String(a),team:{displayName:away}},{homeAway:'home',score:String(h),team:{displayName:home}}],
 odds,...extra}]})
const line=(homeLine,favHome,book='ESPN BET')=>[{provider:{name:book},spread:homeLine,pointSpread:{home:{open:{line:String(homeLine)},close:{line:(homeLine>0?'+':'')+homeLine,odds:'-110'}}},homeTeamOdds:{favorite:favHome},awayTeamOdds:{favorite:!favHome}}]
const board={events:[
 ev('1','Away A',70,'Home A',80,line(-7.5,true)),   // home fav by 10, -7.5: favorite covers
 ev('2','Away B',75,'Home B',72,line(-4.5,true)),   // home fav loses outright: dog covers + upset
 ev('3','Away C',68,'Home C',60,line(6.5,false)),   // away fav by 8, home +6.5: favorite covers
 ev('4','Away D',70,'Home D',74,line(-4,true)),     // push
 ev('5','Away E',70,'Home E',71,line(0,false)),     // pick'em
 ev('6','Away F',60,'Home F',90,[]),                // no line
 ev('7','Away G',60,'Home G',64,line(-3,false)),    // sign disagrees with favorite flag
 ev('8','Away H',81,'Home H',77,[{provider:{name:'Feed'},spread:-2.5}]), // legacy field only: dog covers + upset
 ev('1','Away A',70,'Home A',80,line(-7.5,true)),   // duplicate listing is ignored
]}

test('favorites and underdogs against the closing spread, nothing guessed',()=>{
 const r=coversFrom(board,'CBB','2026-12-29')
 assert.equal(r.finals,8)
 assert.deepEqual([r.favorites,r.underdogs,r.pushes,r.pickem,r.noLine,r.conflicts,r.upsets],[2,2,1,1,1,1,2])
 assert.equal(r.lined,5)
 const g=Object.fromEntries(r.games.map(x=>[x.home,x]))
 assert.equal(g['Home A'].result,'Favorite covered');assert.equal(g['Home A'].kind,'Close');assert.equal(g['Home A'].book,'ESPN BET')
 assert.equal(g['Home B'].result,'Underdog covered');assert.equal(g['Home B'].upset,true)
 assert.equal(g['Home C'].favorite,'Away C')
 assert.equal(g['Home H'].kind,'Last shown')
 assert.equal(g['Home G'].result,'Line unverified')
})

test('games on other dates, unfinished or postponed games are excluded',()=>{
 const live=ev('9','X',10,'Y',12,line(-3,true));live.competitions[0].status.type={state:'in'}
 const ppd=ev('10','X',0,'Y',0,line(-3,true));ppd.competitions[0].status.type={state:'post',name:'STATUS_POSTPONED',description:'Postponed'}
 const other=ev('11','X',70,'Y',60,line(-3,true));other.date='2026-12-28T23:00:00Z'
 const r=coversFrom({events:[live,ppd,other]},'NBA','2026-12-29')
 assert.equal(r.finals,0)
 assert.throws(()=>coversFrom({},'NBA','2026-12-29'))
})

test('covers route: defaults to yesterday ET, rejects today, isolates a failing league',async()=>{
 const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(assemble()).toString('base64'))
 const now=Date.now,fetch=globalThis.fetch,seen=[]
 Date.now=()=>Date.parse('2026-12-30T13:00:00Z')
 globalThis.fetch=async url=>{seen.push(url);if(url.includes('/nhl/'))return new Response('no',{status:503});return Response.json(board)}
 try{
  const get=q=>worker.fetch(new Request('https://example.org/api/covers'+q),{})
  const r=await (await get('?league=CBB')).json()
  assert.equal(r.day,'2026-12-29');assert.equal(r.leagues[0].underdogs,2)
  assert(seen[0].includes('dates=20261229')&&seen[0].includes('groups=50'))
  assert.equal((await get('?date=2026-12-30')).status,400)
  assert.equal((await get('?league=XFL')).status,400)
  const all=await (await get('?date=2026-12-28')).json()
  assert.equal(all.leagues.length,7)
  assert(all.leagues.find(x=>x.league==='NHL').error)
 }finally{Date.now=now;globalThis.fetch=fetch}
})
