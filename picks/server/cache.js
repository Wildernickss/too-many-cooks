// Read-through cache of public sources. The caller cannot specify an event,
// date, feed, owner, model parameters or data to store.
const cacheKey=':cbb-public:v2:'
const nextDay=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10)
const snapshotId=d=>'board-'+d
async function cached(db,k){
 const row=await db.prepare('SELECT data FROM decisions WHERE owner=? AND id=? AND kind=?').bind(cacheKey,k,'college').first()
 return row?JSON.parse(row.data):null
}
async function cache(db,k,data){
 await db.prepare("INSERT INTO decisions(owner,id,kind,data,stamp) VALUES(?,?,'college',?,?) ON CONFLICT(owner,id) DO UPDATE SET data=excluded.data, stamp=excluded.stamp WHERE excluded.stamp>=decisions.stamp").bind(cacheKey,k,JSON.stringify(data),data.readAt).run()
}
async function scoreboard(d){
 const r=await read(base+paths.CBB+'/scoreboard?dates='+d.replaceAll('-','')+'&groups=50&limit=400',12000)
 if(!Array.isArray(r.events)||r.events.length>=400)throw Error('Incomplete scoreboard')
 const items=asSlate(r,'CBB',d)
 return {items,unparsed:r.events.length-items.length}
}
async function boxes(g){
 const d=await read(base+paths.CBB+'/summary?event='+g.id,10000)
 if(String(d.header?.id)!==g.id)return null
 const teams=d.boxscore?.teams
 if(teams?.length!==2||![g.home,g.away].every(id=>teams.some(t=>String(t.team?.id)===id)))return null
 const p=teams.map(team=>{
  const stats=Object.fromEntries(team.statistics.map(s=>[s.name,String(s.displayValue)]))
  const count=k=>Number(stats[k]?.split('-').at(-1))
  return count('fieldGoalsMade-fieldGoalsAttempted')-count('offensiveRebounds')+count(stats.totalTurnovers!=null?'totalTurnovers':'turnovers')+.475*count('freeThrowsMade-freeThrowsAttempted')
 })
 return p.every(x=>x>=30&&x<=130)?+(p[0]/2+p[1]/2).toFixed(4):null
}
async function roll(db,day,readAt){
 const start=Math.max(2026,+day.slice(0,4)-(+day.slice(5,7)<7?1:0))
 const from=start===2026?'2026-12-29':start+'-11-01'
 const {results}=await db.prepare("SELECT data FROM decisions WHERE owner=? AND id>=? AND id<? AND kind='college' ORDER BY id").bind(cacheKey,'final-'+from,'final-'+day).all()
 const days=new Map(results.map(r=>{const d=JSON.parse(r.data);return [d.day,d]}))
 const need=[]
 for(let d=from;d<day;d=nextDay(d,1))if(!days.has(d))need.push(d)
 // Fill recent missing dates first. A fresh request continues a partial pass.
 const changed=new Set()
 for(const d of need.slice(-3).reverse()){
  try{
   const score=await scoreboard(d)
   if(score.unparsed)continue
   const finals=score.items.filter(g=>g.state==='post'&&g.a!=null&&g.h!=null&&g.a!==g.h&&!g.notes.some(n=>n[0]==='Schedule alert'))
   const rows=finals.map(g=>({id:g.eventId,home:g.homeId,away:g.awayId,hn:g.homeSchool,an:g.awaySchool,h:g.h,a:g.a,date:d,n:g.neutral,d1:g.d1,loc:g.loc,poss:null,attempts:0}))
   days.set(d,{readAt,day:d,rows});changed.add(d)
  }catch{}
 }
 const rows=[...days.values()].sort((a,b)=>a.day.localeCompare(b.day)).flatMap(r=>r.rows)
 const pending=()=>rows.filter(g=>g.d1&&!g.poss&&g.attempts<2)
 const todo=pending().reverse().slice(0,12)
 for(let i=0;i<todo.length;i+=4)await Promise.all(todo.slice(i,i+4).map(async g=>{
   try{g.poss=await boxes(g)}catch{}
   g.attempts++;changed.add(g.date)
 }))
 for(const d of changed)await cache(db,'final-'+d,{...days.get(d),readAt})
 return {rows,pending:pending().length,missingDays:need.filter(d=>!days.has(d)).length,missingBoxes:rows.filter(g=>g.d1&&!g.poss).length}
}
async function injuriesFor(day){
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000)
 try{
   const r=await fetch(coversUrl,{signal:ctl.signal,headers:{Accept:'text/html,application/xhtml+xml'}})
   if(!r.ok)return {issue:'HTTP '+r.status}
   const body=await r.text()
   try{return {lookup:availability(body,day)}}catch(err){
     return {issue:err.message.includes('does not match')?'report date mismatch':'incomplete report'}
   }
 }catch{return {issue:ctl.signal.aborted?'timeout':'feed unavailable'}}
 finally{clearTimeout(timer)}
}
function previousNews(board){
 const news=new Map(board.items.flatMap(g=>[[g.away,g.cbb.evidence[0].injury],[g.home,g.cbb.evidence[1].injury]]))
 return t=>news.get(t)??null
}
function wrap(data,view,extra={}){
 const status={...coverage(data),injuryReadAt:data.injuryReadAt||null,injuryIssue:data.injuryIssue||null,...extra}
 const valid=!extra.stale&&!data.missingDays&&!data.pending&&!data.unparsed&&Date.now()-Date.parse(data.readAt)<30*60*1000
 status.shortlist=valid?shortlist(data.items):{lean:null,pick:null,others:[]}
 return view==='summary'||view==='status'?json(status):json({...data,status})
}
async function boardApi(req,env,url){
 if(req.method!=='GET')return failure('Only public research reads are supported',405)
 if(url.pathname==='/api/cbb/results.csv'){
   const compressed=Uint8Array.from(atob(csvArchive),c=>c.charCodeAt(0))
   return new Response(new Response(compressed).body.pipeThrough(new DecompressionStream('gzip')),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="CBB-historical-prices.csv"'}})
 }
 const view=url.searchParams.get('view'),day=toDate(Date.now()),db=env.DB,readAt=new Date().toISOString()
 if(!db)return failure('Cache unavailable',503)
 const last=await cached(db,snapshotId(day))
 if(view==='status')return last?wrap(last,view,{cached:true}):failure('No current snapshot',404)
 const fresh=last&&Date.now()-Date.parse(last.readAt)<15*60*1000
 if(fresh&&!last.pending&&!last.missingDays&&!last.unparsed&&last.revision===3&&((last.report&&!last.injuryIssue)||Date.now()-Date.parse(last.readAt)<60000))return wrap(last,view,{cached:true})
 try{
  const resume=fresh&&last.raw&&(last.pending||last.missingDays)&&!last.unparsed
  const [score,report,progress]=await Promise.all([
   resume?{items:last.raw,unparsed:0}:scoreboard(day),
   resume&&last.report?null:injuriesFor(day),roll(db,day,readAt)
  ])
  let lookup=report?.lookup,injuryReadAt=lookup?readAt:null,injuryIssue=report?.issue||null
  if(!lookup&&last?.report&&last.day===day){
    lookup=previousNews(last)
    injuryReadAt=last.injuryReadAt||last.readAt
    injuryIssue=injuryIssue||last.injuryIssue||null
  }
  if(!lookup){
    const backup=JSON.parse(assets['/college-snapshot.json'][1])
    if(backup.day===day&&backup.report){
       lookup=previousNews(backup)
       injuryReadAt=backup.injuryReadAt
    }
  }
  const data=research(season,score.items,day,resume?last.readAt:readAt,lookup,progress.rows)
  Object.assign(data,{revision:3,injuryReadAt,injuryIssue})
  for(const g of data.items)Object.assign(g.cbb,{injuryReadAt,injuryIssue})
  Object.assign(data,{pending:progress.pending,missingDays:progress.missingDays,missingBoxes:progress.missingBoxes,unparsed:score.unparsed})
  if(data.pending||data.missingDays)data.raw=score.items
  if(data.items.length===0&&last?.items.length)throw Error('Empty replacement')
  // A compact copy of the raw rows is only needed to resume box-score work.
  if(data.raw&&JSON.stringify(data).length>1650000)delete data.raw
  await cache(db,snapshotId(day),data)
  return wrap(data,view,{cached:false})
 }catch{
  return last?wrap(last,view,{cached:true,stale:true}):failure('No fresh college board available',502)
 }
}
