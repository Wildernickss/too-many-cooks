// Generate a self-contained, dated UI export. Live mode is explicitly opt-in.
import {readFileSync as read,writeFileSync as write,readdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {archive,prior,archivedDay,source} from '../src/archive.js'
import {finals,sources} from '../src/history.js'
import {bench} from '../src/college-tests.js'
import {shortlist} from '../src/college-pricing.js'
const get=f=>read('src/'+f,'utf8')
const fixture=JSON.parse(get('college-snapshot.json'))
fixture.status.backup=true
fixture.status.shortlist=shortlist(fixture.items,Date.parse(fixture.readAt))
const packed=gzipSync(JSON.stringify({fixture,archive,prior,archivedDay,source,finals,sources,bench}),{level:9}).toString('base64')
const home='https://too-many-cooks-picks.latteranole1.chatgpt.site/'
const modules=['math','icon','ratings','travel','college-model','college-pricing','college-view']
function transform(s){
 return s.replace(/^import \{(.+?)\} from '\.\/(.*?)\.js'$/gm,(_,names,name)=>'const {'+names.replaceAll(' as ',':')+'}=parts['+JSON.stringify(name)+']').replace(/^export /gm,'')
}
let code=`
/* The payload holds the dated public data. All model and interface code is readable below. */
(async function startBoard(){
 const payload=document.getElementById('board-data').textContent.trim()
 const compressed=Uint8Array.from(atob(payload),c=>c.charCodeAt(0))
 const data=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
 const parts={'archive':data,'history':data,'college-tests':data}
 const portal=${JSON.stringify(home)}
 const useServer=/^https?:$/.test(location.protocol)&&new URL(location.href).searchParams.get('live')==='1'
 let preview=true
`
for(const name of modules){
 let s=get(name+'.js')
 const names=[...s.matchAll(/^export (?:const|function) (\w+)/gm)].map(m=>m[1])
 if(name==='college-view')s=s.replace('href="/api/cbb/results.csv" download','href="'+home+'api/cbb/results.csv" target="_blank" rel="noreferrer"')
 code+='\n// src/'+name+'.js\nparts["'+name+'"]=(()=>{\n'+transform(s)+'\nreturn {'+names.join(',')+'}\n})()\n'
}
let app=get('app.js').replace(/^import .*?from '\.\/feeds\.js'$/m,'')
function section(a,b,insert){
 const i=app.indexOf(a),j=app.indexOf(b,i+1)
 if(i<0||j<0)throw Error('Missing '+a+' or '+b)
 app=app.slice(0,i)+insert+app.slice(j)
}
section(' <div class="datepick">','</div>`}</section>',` <span class="datepick" style="padding:8px 13px">\${displayDay(day)}</span>
 \${useServer?'<button data-a="refresh" class="button">Refresh</button>':''}
 <a href="${home}" target="_blank" rel="noopener noreferrer" class="button">Live dashboard ↗</a>`)
section('async function feed(','async function storage(payload)',`
function putBoard(b,isSnapshot){
 preview=isSnapshot
 coverageData=b.status
 day=b.day
 lastRead=b.readAt
 mode='ESPN'
 pool=isSnapshot?[...b.items,...archive.filter(g=>g.league!=='CBB')]:b.items
 if(!isSnapshot)labels.splice(2)
 selection=null
 notice=isSnapshot?'Dated preview · '+displayDay(b.day)+' · Prices and leans are historical. Open the live dashboard for today’s slate.':
  (b.status.injuryIssue?'Latest injury refresh failed. Check the dates in each report.':b.status.teamsChecked<2*b.items.length?'Some injury reports are unavailable.':'')
 render()
}
async function refresh(){
 if(!useServer||busy)return
 busy=true
 try{
   const res=await fetch(new URL('./api/cbb',location.href),{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(60000)})
   if(!res.ok)throw Error('Feed unavailable')
   const b=await res.json(),s=b.status
   if(!s||b.day!==today()||!Array.isArray(b.items)||b.items.length!==s.games||s.games!==s.reviewed||s.pending||s.missingDays||s.unparsed||s.stale||!Number.isFinite(Date.parse(s.readAt))||Date.now()-Date.parse(s.readAt)>1800000)throw Error('Unverified board')
   if(b.items.some(g=>g.league!=='CBB'||!g.cbb||!['Watch','Pass','Unrated'].includes(g.status)))throw Error('Invalid response')
   putBoard(b,false)
 }catch{
   preview=true
   if(coverageData)coverageData.shortlist=null
   notice='Current data could not be verified. Showing the last available report for '+displayDay(day)+'.'
   render()
 }finally{busy=false}
}
`)
section(' if(!local){',' let list\n','')
section('function showInjuries(g){','function putBoard(',`function showInjuries(g){}
function teamButton(){return ''}
function loadTeam(){}
function checkNews(){}
function loadHistory(){}
`)
section('function teamIDs(g){','function modelBar(g,play,price)','')
section('async function checkNews(g){','setInterval(()=>{','')
section('function dateForm(){','function settings(){','')
app=app.replace('const key=\'tmc:portable:paper:1\'',"const key='tmc:html:paper:1'")
 .replace('const load=`<button data-a="history"','const load=`<button disabled hidden data-a="history"')
 .replace('locked=Date.parse(g.start)','locked=preview||Date.parse(g.start)')
 .replace(':g&&Date.parse(g.start)>Date.now()',':!preview&&g&&Date.parse(g.start)>Date.now()')
 .replace("if(!pool.some(g=>g.id===id&&Date.parse(g.start)>Date.now())||Date.now()-Date.parse(coverageData.readAt)>1800000)","if(!preview&&(!pool.some(g=>g.id===id&&Date.parse(g.start)>Date.now())||Date.now()-Date.parse(coverageData.readAt)>1800000))")
 .replace("if(!coverageData?.shortlist||view","if(preview||!coverageData?.shortlist||view")
 .replace("mode==='Archive'?'Snapshot · 7:12 AM ET':'ESPN · Read '+minutes(lastRead)+' ET'","preview?'Preview · '+displayDay(day):'ESPN · Read '+minutes(lastRead)+' ET'")
 .replace("refresh(today(),true)","if(useServer)refresh()")
 .replace('\nrender()\nstorage().then','\nputBoard(data.fixture,true)\nstorage().then')
 .replace("const src=g[side+'Logo']||(part?", "const src=preview?'':g[side+'Logo']||(part?")
 .replace("esc(codeName(t).slice(0,3))","esc((g[side+'Abbr']||codeName(t)).slice(0,4))")
 .replace('Refresh fetches new ESPN games for the selected day.', 'This portable preview opens with a fixed date. The complete dashboard supports other days.')
 .replace('Refresh checks the selected day on demand.', 'Live coverage depends on a working server feed.')
 .replace("case 'date':dateForm();break","case 'date':break")
code+='\n// src/app.js\n'+transform(app)+'\n})().catch(err=>{console.error(err);document.getElementById("main").textContent="This preview needs a modern browser with JavaScript and gzip support. Open the full dashboard using the link above."})\n'
const svg='data:image/svg+xml;base64,'+read('src/mark.svg').toString('base64')
let css=get('style.css').replace(/url\(\/fonts\/([^)]+)\)/g,(_,f)=>'url(data:font/woff;base64,'+read('src/fonts/'+f).toString('base64')+')')
css+='\n.datebar a.button{text-decoration:none}.datebar .datepick{font-size:.88rem}.logo.large>span{font-size:1.15rem}.logo>span{font-size:.53rem}button[hidden]{display:none!important}\n'
const licenses=readdirSync('src/fonts').filter(f=>f.endsWith('.txt')).map(f=>get('fonts/'+f)).join('\n')
let html=get('index.html').replaceAll('/mark.svg',svg).replace(/<link rel="stylesheet".*?crossorigin>/,'<style>'+css+'</style>').replace('Too Many Cooks · Daily Picks','Too Many Cooks · Portable Dashboard')
 .replace('<main class="wrap" id="main"></main>','<main class="wrap" id="main"><p>Opening the saved board…</p><a href="'+home+'">Open the live dashboard</a></main>')
 .replace('<script type="module" src="/app.js"></script>',()=>'<script type="application/octet-stream" id="board-data">'+packed+'</script>\n<script>'+code.replace(/<\/script/gi,'<\\/script')+'</script>\n<script type="text/plain" id="font-licenses">'+licenses+'</script>')
write(process.argv[2]||'TooManyCooks.html',html)

