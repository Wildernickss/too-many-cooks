import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {bench} from '../src/college-tests.js'
// An independent website can use this version of the UI without binary assets.
let html=read(process.argv[2]||'TooManyCooks.html','utf8')
function replace(a,b,insert){
 const i=html.indexOf(a),j=html.indexOf(b,i+1)
 if(i<0||j<0)throw Error('Expected '+a+' and '+b)
 html=html.slice(0,i)+insert+html.slice(j)
}
replace('<style>',':root{','<style>\n')
replace('<script type="application/octet-stream"','<script>','')
replace('/* The payload',' const parts=',`(async function startBoard(){
 const data={fixture:null,archive:[],prior:[],archivedDay:'',source:'https://too-many-cooks-picks.latteranole1.chatgpt.site/',finals:{},sources:[],bench:${JSON.stringify(bench)}}
`)
replace(' const useServer=',' let preview='," const useServer=true\n")
replace('function methods(){','function drawCurve(r)',`function methods(){summaryView('How the models work',methodText+leanRules)}
function sources(){summaryView('Data and coverage',coverageData?coverageText(coverageData):'<p>The live feed is unavailable. Check the same-origin API route.</p>')}
`)
replace(' <div class="panel performance"><h2>Model check · archived leagues','function download()',"\u0060\n}\n")
replace('putBoard(data.fixture,true)','storage().then',`labels.splice(2)
day=today()
mode='ESPN'
lastRead=Date.now()
notice='Loading the current college board…'
render()
`)
replace('<script type="text/plain" id="font-licenses">','</body>','')
html=html.replace('if(useServer)refresh()','if(useServer)await refresh()')
 .replace("notice='Current data could not be verified. Showing the last available report for '+displayDay(day)+'.'", "notice=coverageData?'The update failed. Last report for '+displayDay(day)+'.':'No verified live data. Connect the same-origin api/cbb route and refresh.'")
 .replace("preview?'Preview · '+displayDay(day)", "preview?(coverageData?'Earlier report · '+displayDay(day):'Waiting for data')")
 .replace('This preview needs a modern browser with JavaScript and gzip support. Open the full dashboard using the link above.','Could not load the board. Check the browser console and the same-origin data route.')
 .replace('Opening the saved board…','Loading the current board…')
 .replaceAll('Barlow,','Impact, "Arial Narrow",')
 .replace("const key='tmc:html:paper:1'","const key='tmc:website:paper:1'")
const pre=read('START-HERE.md','utf8')
const intro='\n\n## Copyable CBB website source\\n\\nSave this block as the page in Option B. It requires the JSON handler above. The full project includes the independent daily research service, archive and fonts. The data-dependent code below intentionally has no fixture. It displays a connection notice until a complete current response arrives.\\n\\n'
write(process.argv[3]||'Claude-Import.md',pre+intro.replaceAll('\\n','\n')+'\u0060\u0060\u0060html\n'+html+'\n\u0060\u0060\u0060\n')
