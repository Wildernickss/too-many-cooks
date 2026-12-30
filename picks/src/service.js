const validOdds=v=>Number.isInteger(v)&&Math.abs(v)>=100&&Math.abs(v)<=100000
const json=(data, status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
const failure=(message,status=400)=>json({message},status)
const leaguesList=['NBA','NHL','CBB','CFB','NFL','EPL','La Liga']
const isText=(s,n=110)=>typeof s==='string'&&s.trim().length>0&&s.length<=n
// Yesterday's covers (favorites vs underdogs against the closing spread), per league.
// Finals only change rarely after the night ends, so a short per-isolate cache is enough.
const coverCache=new Map()
const etDay=ms=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/New_York'}).format(new Date(ms))
async function covers(params){
 const today=etDay(Date.now())
 const yesterday=etDay(Date.parse(today+'T12:00:00Z')-86400000)
 const date=params.get('date')||yesterday, league=params.get('league')||'All'
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||date>=today)return failure('Choose a finished Eastern date before today.')
 if(league!=='All'&&!leaguesList.includes(league))return failure('Invalid league')
 const wanted=league==='All'?leaguesList:[league]
 const leagues=await Promise.all(wanted.map(async lg=>{
   const key=lg+'|'+date,hit=coverCache.get(key)
   if(hit&&Date.now()-hit.at<600000)return hit.value
   try{
     const value={...await fetchCovers(lg,date),readAt:new Date().toISOString()}
     coverCache.set(key,{at:Date.now(),value})
     return value
   }catch{return {league:lg,day:date,error:'ESPN did not return this scoreboard.'}}
 }))
 return json({day:date,readAt:new Date().toISOString(),leagues})
}
async function handleApi(req,env,url) {
 // Never use browser-provided identity headers. By default, the browser
 // handles personal saves. Only a server-side verified session may set an owner.
 const owner=typeof env.resolveSession==='function'?await env.resolveSession(req):null
 const {pathname,searchParams:params}=url
 if(pathname==='/api/cbb'||pathname==='/api/cbb/results.csv')return college(req,env,url)
 if(pathname==='/api/covers'&&req.method==='GET') return covers(params)
 if(pathname==='/api/feed'&&req.method==='GET') {
   const league=params.get('league'),date=params.get('date'),type=params.get('type'),event=params.get('event')
   if(!leaguesList.includes(league)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||!['history','slate','injuries','team'].includes(type))return failure('Invalid scoreboard request')
   if(type==='injuries'&&!/^\d{4,15}$/.test(event))return failure('Invalid event')
   try{
     const items=type==='team'?await teamResults(league,event,date):type==='injuries'?await getInjuries(league,event):await fetchGames(league,date,type)
     return json({items,readAt:new Date().toISOString()})
   }catch{return failure('The provider did not return this feed.',502)}
 }
 if(!owner)return failure('Sign in to access your picks.',401)
 if(!env.DB)return failure('Storage unavailable',503)
 const db=env.DB
 if(pathname!=='/api/records')return failure('Unknown route',404)
 if(req.method==='GET'){
    const {results}=await db.prepare('SELECT id,kind,data,stamp FROM decisions WHERE owner=? ORDER BY stamp DESC').bind(owner).all()
    return json(results.map(row=>({...row,data:JSON.parse(row.data)})))
 }
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json')||req.headers.get('sec-fetch-site')==='cross-site')return failure('Invalid submission',403)
 const raw=await req.text()
 if(raw.length>45000)return failure('Record too large')
 const {action,id,data}=JSON.parse(raw)
 if(!isText(id,180)||!/^[a-zA-Z0-9:. _-]+$/.test(id))return failure('Invalid ID')
 const stamp=new Date().toISOString()
 if(action==='unsave'&&id.startsWith('save:')){
    await db.prepare("DELETE FROM decisions WHERE owner=? AND id=? AND kind='saved'").bind(owner,id).run()
 }else if(action==='save'&&id.startsWith('save:')&&isText(data.away)&&isText(data.home)&&leaguesList.includes(data.league)){
    await db.prepare("INSERT OR REPLACE INTO decisions(owner,id,kind,data,stamp) VALUES(?,?,'saved',?,?)").bind(owner,id,JSON.stringify(data),stamp).run()
 }else if(action==='pick'&&id.startsWith('pick:')){
   if(!leaguesList.includes(data.league)||!isText(data.play)||!isText(data.book,60)||!isText(data.away)||!isText(data.home)||!validOdds(data.odds)||!Number.isFinite(data.units)||data.units<=0||data.units>100||!(data.p===null||Number.isFinite(data.p)&&data.p>0&&data.p<1)||!(data.fee>=0&&data.fee<1&&Number.isFinite(data.fee)))return failure('Check your odds, stake, book and forecast.')
   if(!(Date.parse(data.start)>Date.now()))return failure('The game has started. New picks are locked.')
   const clean={...data,status:'Open',close:null,graded:null}
   const inserted=await db.prepare("INSERT OR IGNORE INTO decisions(owner,id,kind,data,stamp) VALUES(?,?,'pick',?,?)").bind(owner,id,JSON.stringify(clean),stamp).run()
   if(!inserted.meta.changes)return failure('This selection is already in your ledger.',409)
 }else if(action==='grade'&&id.startsWith('pick:')){
   const row=await db.prepare("SELECT data FROM decisions WHERE owner=? AND id=? AND kind='pick'").bind(owner,id).first()
   if(!row)return failure('Pick not found',404)
   const pick=JSON.parse(row.data)
   if(pick.status!=='Open')return failure('This pick is already settled.',409)
   if(Date.now()<Date.parse(pick.start))return failure('You can grade after the game starts.')
   if(!['Win','Loss','Push','Void'].includes(data.status)||(data.close!=null&&!validOdds(data.close)))return failure('Check the result and closing price.')
   const result={...pick,status:data.status,graded:stamp,close:data.close??null}
   const update=await db.prepare("UPDATE decisions SET data=? WHERE owner=? AND id=? AND data=?").bind(JSON.stringify(result),owner,id,row.data).run()
   if(!update.meta.changes)return failure('Already graded.',409)
 }else return failure('Invalid action.')
 return json({ok:true,stamp})
}
export default {
 async fetch(req,env) {
   const url=new URL(req.url), key=url.pathname==='/'?'/index.html':url.pathname
   if (key.startsWith('/api/')) {
     try{return await handleApi(req,env,url)}catch{return failure('The request failed. Your entries remain unchanged.',500)}
   }
   if(!Object.hasOwn(assets,key))return new Response('Missing resource',{status:404})
   const [type,body]=assets[key],font=type==='font/woff'
   return new Response(font?Uint8Array.from(atob(body),c=>c.charCodeAt(0)):body,{headers:{'Content-Type':type+(font?'':'; charset=utf-8'),'Cache-Control':font?'private, max-age=86400':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}})
 }
}
