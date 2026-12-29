// Run against an already running dashboard. Intended for your existing schedule.
const base=new URL(process.env.BOARD_URL||'http://127.0.0.1:4173/')
if(!['http:','https:'].includes(base.protocol)||base.username||base.password)throw Error('Use an HTTP(S) dashboard URL with no embedded secrets.')
if(!base.pathname.endsWith('/'))base.pathname+='/'
const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
async function read(view){
 const res=await fetch(new URL('api/cbb?view='+view,base),{signal:AbortSignal.timeout(95000),redirect:'error',cache:'no-store'})
 if(!res.ok)throw Error('Dashboard HTTP '+res.status)
 return res.json()
}
let last,stalled=0,summary
for(let i=0;i<40;i++){
 summary=await read('summary')
 const signature=[summary.pending,summary.missingDays,summary.unparsed].join('/')
 if(!summary.pending&&!summary.missingDays&&!summary.unparsed&&!summary.stale)break
 stalled=signature===last?stalled+1:0;last=signature
 if(stalled>1)break
}
const saved=await read('status')
if(saved.day!==day()||saved.readAt!==summary.readAt||saved.reviewed!==saved.games||saved.games!==summary.games||
 saved.pending||saved.missingDays||saved.unparsed||summary.stale||!Number.isFinite(Date.parse(saved.readAt))||
 Date.now()-Date.parse(saved.readAt)>1800000)throw Error('The refresh did not produce a complete current slate. Check source availability and retry.')
if(saved.injuryIssue||!saved.injurySource||saved.teamsChecked<saved.games*2)console.warn('Check injury coverage and listing dates independently.')
if(saved.missingBoxes)console.warn('Incomplete possession data for '+saved.missingBoxes+' recent games.')
console.log(JSON.stringify(saved,null,2))

