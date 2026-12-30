// Public, best-effort ESPN endpoints. The scoreboard timestamp is the event
// time. It is never used as the time of a quote or an injury confirmation.
const paths = {
  NBA: 'basketball/nba', NHL: 'hockey/nhl', NFL: 'football/nfl',
  CFB: 'football/college-football', CBB: 'basketball/mens-college-basketball',
  EPL: 'soccer/eng.1', 'La Liga': 'soccer/esp.1'
}
const base = 'https://site.api.espn.com/apis/site/v2/sports/'
const tz = new Intl.DateTimeFormat('en-CA', {
  year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/New_York'
})
const list = v => Array.isArray(v) ? v : []
const text = v => typeof v === 'string' ? v.trim().slice(0,200) : ''
const toDate = v => {
  const parts = Object.fromEntries(tz.formatToParts(new Date(v)).map(({type,value})=>[type,value]))
  return parts.year + '-' + parts.month + '-' + parts.day
}
function validate(league) {
  if(!Object.hasOwn(paths,league)) throw new Error('Unsupported ESPN league')
  return paths[league]
}
async function read(url,timeoutMs=8000) {
  const ctl = new AbortController()
  const timer = setTimeout(()=>ctl.abort(),timeoutMs)
  try {
    const res = await fetch(url,{signal:ctl.signal,headers:{Accept:'application/json'}})
    if(!res.ok) throw Object.assign(new Error('ESPN returned HTTP '+res.status), {status:res.status})
    const data = await res.json()
    if(!data || typeof data!=='object' || data.error || data.errors?.length) throw new Error('Invalid ESPN response')
    return data
  } catch(err) {
    if(ctl.signal.aborted) throw new Error('ESPN timed out')
    throw err
  } finally {
    clearTimeout(timer)
  }
}
function number(v) {
  const str = String(v??'').trim().replace('−','-')
  return /^[+-]?\d+(\.\d+)?$/.test(str) && Number.isFinite(+str) ? +str : null
}
function odds(v) {
  if(/^(even|evens|ev)$/i.test(String(v))) return 100
  const n = number(v)
  return Number.isInteger(n) && Math.abs(n)>=100 && Math.abs(n)<=1000000 ? n : null
}
const point = v => /^(pick|pk|pick'em)$/i.test(v) ? 0 : number(String(v??'').replace(/^[ou]\s*/i,''))
const signed = n => n>0?'+'+n:String(n)
const direct = obj => obj?.current ?? obj?.close ?? obj
function extractMarkets(raw,away,home) {
  const quotes=[],moves=[],books=[],opener=[]
  const used=new Set()
  for(const row of (Array.isArray(raw)?raw:[raw])) {
    const book = text(row?.provider?.name) || text(row?.provider?.displayName)
    if(!book || used.has(book.toLowerCase())) continue
    used.add(book.toLowerCase())
    const ml=row.moneyline ?? row.moneyLine
    const price = side => {
      const legacy = side==='draw' ? row.drawOdds : row[side+'TeamOdds']
      // Explicit OFF/suspended values supersede any legacy quote.
      return odds(direct(ml?.[side])?.odds ?? legacy?.moneyLine ?? row[side]?.moneyLine)
    }
    const current={book,away:price('away'),home:price('home'),draw:price('draw')}
    const open={book,away:odds(ml?.away?.open?.odds),home:odds(ml?.home?.open?.odds),draw:odds(ml?.draw?.open?.odds)}
    if([current.away,current.home,current.draw].some(x=>x!==null)) books.push(current)
    if([open.away,open.home,open.draw].some(x=>x!==null)) opener.push(open)
    const add = (label,p) => {
      if(p!==null) quotes.push([label,book,p,'Time unknown'])
    }
    // One provider per line chart. Never connect different books.
    const move = (name,before,after) => {
      if(used.size===1 && before!==null && after!==null) {
        moves.push([name,'Open',before],[name,'Feed',after])
      }
    }
    add(away+' ML',current.away)
    add(home+' ML',current.home)
    add('Draw',current.draw)
    move(away+' ML',open.away,current.away)
    const spread=row.pointSpread
    const oldHome = number(row.spread)
    for(const side of ['away','home']) {
      const team = side==='away'?away:home
      const old = row[side+'TeamOdds']
      const openLine=point(spread?.[side]?.open?.line)
      const cur=direct(spread?.[side])
      const line=cur?.line!=null ? point(cur.line) :
        oldHome==null ? null : side==='away' ? -oldHome : oldHome
      if(line!==null) add(team+' '+signed(line),odds(cur?.odds??old?.spreadOdds))
      if(side==='away') move(team+' spread',openLine,line)
    }
    for(const side of ['over','under']) {
      const cur=direct(row.total?.[side])
      const line=point(cur?.line ?? row.overUnder)
      if(line===null || line<=0) continue
      add((side==='over'?'Over ':'Under ')+line,odds(cur?.odds ?? row[side+'Odds']))
      if(side==='over') move('Total',point(row.total?.[side]?.open?.line),line)
    }
  }
  return {books,opener,quotes,moves}
}
function safe(val,hosts) {
  try {
    const url=new URL(val)
    return url.protocol==='https:' && hosts.includes(url.hostname) ? url.href : ''
  } catch { return '' }
}
const logo = c => safe(c.team?.logo || c.logo || c.team?.logos?.[0]?.href,['a.espncdn.com','a1.espncdn.com','a2.espncdn.com','a3.espncdn.com'])
const name = t => text(t?.team?.displayName) || text(t?.displayName)
function score(team) {
  const v=number(team?.score?.value ?? team?.score?.displayValue ?? team?.score)
  return v!==null && Number.isInteger(v) && v>=0 ? v : null
}
function normalize(event,league,history) {
  const c = event?.competitions?.[0] ?? event
  const eventId = String(event?.id ?? c?.id ?? '')
  const date = Date.parse(c?.date ?? event?.date)
  const sides = list(c?.competitors)
  const A=sides.find(t=>t.homeAway==='away'), H=sides.find(t=>t.homeAway==='home')
  const away=name(A), home=name(H)
  if(!away || !home || away===home || !Number.isFinite(date) || !/^\d+$/.test(eventId)) return null
  const status = c.status?.type ?? event.status?.type ?? event.fullStatus?.type ?? {}
  const state = status.state ?? event.status
  if(!['pre','in','post'].includes(state)) return null
  const invalid=/postpon|cancel|suspend|delay|aband|forfeit|covid/i.test([status.name,status.description,status.detail,event.summary].join(' '))
  const a=state==='pre'?null:score(A), h=state==='pre'?null:score(H)
  const start=new Date(date).toISOString()
  const venue = text(c.venue?.fullName) || text(c.venue?.displayName) || text(event.location)
  const neutral = c.neutralSite===true || event.neutralSite===true || /\sVS\.?\s/i.test(text(event.shortName))
  const result={away,home,start,a,h,neutral,venue}
  if(league==='CBB'){
    const address=c.venue?.address
    result.loc=text(address?.city).toLowerCase()+','+text(address?.state)
    result.d1=[A,H].every(t=>t.team?.isActive!==false && !!t.team?.conferenceId && String(t.team.conferenceId)!=='51')
    result.awaySchool=text(A.team?.shortDisplayName);result.homeSchool=text(H.team?.shortDisplayName)
  }
  const lat=number(c.venue?.latitude),lon=number(c.venue?.longitude)
  if(lat!=null && lon!=null && Math.abs(lat)<=90 && Math.abs(lon)<=180) Object.assign(result,{lat,lon})
  if(history) {
    if(state!=='post' || status.completed===false || invalid || a===null || h===null || date>=Date.now()) return null
    if([1,'1'].includes(event.season?.type ?? event.seasonType)) return null
    return {...result,eventId}
  }
  const notes=[],stats=[]
  if(invalid) notes.push(['Schedule alert',text(status.description)||text(event.summary)||'Confirm game status.'])
  if(neutral) notes.push(['Venue','Neutral site.'])
  const record = (t,key) => text(list(t.records).find(r=>r.type===key)?.summary)
  for(const [label,awayKey,homeKey] of [['Season record','total','total'],['Road / home','awayrecord','homerecord'],['In conference','vsconf','vsconf']]) {
    const left=record(A,awayKey),right=record(H,homeKey)
    if(left && right && !(neutral && label==='Road / home')) stats.push([label,left,right,'none'])
  }
  const links=list(event.links).filter(l=>list(l.rel).some(r=>['summary','gamecast','match','preview','game'].includes(r)))
  const espnUrl=safe(links[0]?.href ?? event.links?.[0]?.href ?? event.link,['www.espn.com','espn.com','www.espn.co.uk'])
  const markets = extractMarkets(state==='pre'&&!invalid ? c.odds : [],away,home)
  return {...result,id:'espn-'+league.replace(/\s/g,'').toLowerCase()+'-'+eventId,league,eventId,state,espnUrl,
    awayLogo:logo(A),homeLogo:logo(H),awayId:String(A.team?.id||A.id||""),homeId:String(H.team?.id||H.id||""),awayAbbr:text(A.team?.abbreviation),homeAbbr:text(H.team?.abbreviation),notes,stats,...markets}
}
const byDate=(a,b)=>a.start.localeCompare(b.start)
function asSlate(data,league,day) {
  if(!Array.isArray(data.events)) throw new Error('ESPN scoreboard missing events')
  const records=data.events.map(e=>normalize(e,league,false)).filter(Boolean)
  if(data.events.length && !records.length) throw new Error('Unrecognized ESPN scoreboard')
  return [...new Map(records.filter(e=>toDate(e.start)===day).map(e=>[e.id,e])).values()].sort(byDate)
}
function historyFrom(data,league,first,day) {
  const [sport,slug]=validate(league).split('/')
  const groups = list(data.sports).filter(s=>s.slug===sport).flatMap(s=>list(s.leagues)).filter(l=>l.slug===slug)
  const events=groups.length ? groups.flatMap(g=>list(g.events)) : data.events
  if(!Array.isArray(events)) throw new Error('ESPN history unavailable')
  const rows = events.map(e=>normalize(e,league,true)).filter(Boolean)
  const matches = rows.filter(e=>{ const key=toDate(e.start);return key>=first && key<day })
  if(events.length && !matches.length) throw new Error('ESPN history returned no usable finals in this date range')
  const unique = [...new Map(matches.map(e=>[e.eventId,e])).values()].sort(byDate).slice(-1000)
  return unique.map(({eventId,...record})=>record)
}
async function history(league,day) {
  const path=validate(league)
  const [sport,slug]=path.split('/')
  const days=league==='NFL'||league==='CFB'?90:30
  const first = new Date(Date.parse(day+'T12:00:00Z')-days*86400000).toISOString().slice(0,10)
  const end = new Date(Date.parse(day+'T12:00:00Z')-86400000).toISOString().slice(0,10)
  const range=(first+'-'+end).replace(/(\d{4})-(\d\d)-(\d\d)/g,'$1$2$3')
  const query=new URLSearchParams({sport,league:slug,dates:range,limit:'1000'})
  if(league==='CFB'||league==='CBB') query.set('groups',league==='CBB'?'50':'80')
  // The site v2 scoreboard does not reliably support a date range.
  // Use only range-aware feeds. Never substitute a different period.
  const urls=['https://site.web.api.espn.com/apis/personalized/v2/scoreboard/header?'+query,
    'https://sportscenter.api.espn.com/apis/v1/events?'+query]
  let failure
  for(const url of urls) {
    try {
      const records=historyFrom(await read(url,7000),league,first,day)
      if(records.length) return records
      if(!failure) failure=null
    } catch(e) {
      if(e.status===429 || e.status===403 || /timed out/.test(e.message)) throw e
      failure=e
    }
  }
  if(failure) throw failure
  return []
}
export async function fetchGames(league,day,mode='slate') {
  const path=validate(league)
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
    new Date(day).toISOString().slice(0,10)!==day) throw new Error('Expected an Eastern calendar date in YYYY-MM-DD format')
  if(mode==='history') return history(league,day)
  if(mode!=='slate') throw new Error('Invalid feed mode')
  const group=league==='CBB'?'&groups=50&limit=400':league==='CFB'?'&groups=80&limit=200':''
  const source=base+path+'/scoreboard'
  try {
    return asSlate(await read(source+'?dates='+day.replaceAll('-','')+group),league,day)
  } catch(e) {
    if(day!==toDate(Date.now()) || ![400,404,422].includes(e.status)) throw e
    const rows=asSlate(await read(source+(group?'?'+group.slice(1):'')),league,day)
    if(!rows.length) throw e
    return rows
  }
}
export async function getInjuries(league,eventId) {
  const path=validate(league)
  if(!/^\d{1,16}$/.test(String(eventId))) throw new Error('Invalid ESPN event')
  const data=await read(base+path+'/summary?event='+eventId)
  return injuryRows(data,eventId)
}
function injuryRows(data,eventId){
  if(data.header?.id!=null && String(data.header.id)!==String(eventId)) throw new Error('ESPN event mismatch')
  if(data.injuries!=null && !Array.isArray(data.injuries)) throw new Error('Invalid ESPN injury report')
  if(!data.header && !Array.isArray(data.injuries)) throw new Error('ESPN game summary unavailable')
  const notes=[]
  for(const team of list(data.injuries)) {
    const label=name(team)||'ESPN availability'
    const reports=[]
    for(const item of (team.athlete ? [team] : list(team.injuries))) {
      const player=text(item.athlete?.displayName)||text(item.athlete?.fullName)
      const status=text(item.status)||text(item.status?.description)||text(item.type?.description)
      if(!player || !status) continue
      const date=Date.parse(item.date)
      const detail=text(item.details?.type)||text(item.details?.location)
      const suffix=[detail,Number.isFinite(date)?toDate(date):''].filter(Boolean).join(', ')
      reports.push(player+' · '+status+(suffix?' ('+suffix+')':''))
    }
    if(reports.length) notes.push([label,[...new Set(reports)].join('. ')+'.'])
  }
  return notes
}

export async function teamResults(league,id,day){
 const path=validate(league)
 if(!/^\d{1,12}$/.test(String(id)))throw Error('Invalid team')
 const data=await read(base+path+'/teams/'+id+'/schedule')
 if(!Array.isArray(data.events))throw Error('No schedule')
 const rows=data.events.map(e=>normalize(e,league,true)).filter(g=>g&&toDate(g.start)<day)
 return rows.sort(byDate).slice(-15)
}

// Yesterday's covers: which side covered the closing spread in each final.
// The line is the one ESPN still carries on the finished event (its close when
// given, else the last line it showed). A game with no line, a pick'em, or a
// line whose sign disagrees with ESPN's favorite flag is counted, never guessed.
function closingLine(raw) {
  for(const row of (Array.isArray(raw)?raw:[raw])) {
    if(!row || typeof row!=='object') continue
    const book=text(row.provider?.name)||text(row.provider?.displayName)
    const ps=row.pointSpread?.home
    const fromClose=point(ps?.close?.line ?? ps?.current?.line)
    const line=fromClose ?? number(row.spread)
    if(line===null || Math.abs(line)>60) continue
    const favAway=row.awayTeamOdds?.favorite, favHome=row.homeTeamOdds?.favorite
    const flag=favHome===true&&favAway!==true?'home':favAway===true&&favHome!==true?'away':null
    return {line,book:book||'ESPN feed',kind:fromClose!==null&&ps?.close?.line!=null?'Close':'Last shown',flag}
  }
  return null
}
function coversFrom(data,league,day) {
  if(!Array.isArray(data?.events)) throw new Error('ESPN scoreboard missing events')
  const out={league,day,finals:0,lined:0,favorites:0,underdogs:0,pushes:0,pickem:0,noLine:0,conflicts:0,upsets:0,games:[]}
  const seen=new Set()
  for(const event of data.events) {
    const g=normalize(event,league,true)
    if(!g || seen.has(g.eventId) || toDate(g.start)!==day) continue
    seen.add(g.eventId)
    out.finals++
    const c=event?.competitions?.[0] ?? event
    const close=closingLine(c?.odds)
    const row={away:g.away,home:g.home,a:g.a,h:g.h,line:null,book:null,kind:null,favorite:null,result:'No line'}
    const margin=g.h-g.a
    if(!close){out.noLine++;out.games.push(row);continue}
    Object.assign(row,{line:close.line,book:close.book,kind:close.kind})
    if(close.line===0){out.pickem++;row.result="Pick'em";out.games.push(row);continue}
    const fav=close.line<0?'home':'away'
    if(close.flag && close.flag!==fav){out.conflicts++;row.result='Line unverified';out.games.push(row);continue}
    out.lined++
    row.favorite=fav==='home'?g.home:g.away
    const ats=margin+close.line // home side against the spread
    if(ats===0){out.pushes++;row.result='Push'}
    else if((ats>0)===(fav==='home')){out.favorites++;row.result='Favorite covered'}
    else {out.underdogs++;row.result='Underdog covered'}
    if(margin!==0 && (margin>0)!==(fav==='home')){out.upsets++;row.upset=true}
    out.games.push(row)
  }
  return out
}
export async function fetchCovers(league,day) {
  const path=validate(league)
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))) throw new Error('Expected YYYY-MM-DD')
  const group=league==='CBB'?'&groups=50&limit=400':league==='CFB'?'&groups=80&limit=200':''
  return coversFrom(await read(base+path+'/scoreboard?dates='+day.replaceAll('-','')+group,10000),league,day)
}

export {asSlate,injuryRows,extractMarkets,coversFrom}
