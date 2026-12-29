// Portable Node 24 adapter. It serves only the dashboard, never the project root.
import {createServer} from 'node:http'
import {readFileSync,readdirSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {assemble} from './assemble.mjs'

const development=process.argv.includes('--dev')
const host=process.env.HOST||'127.0.0.1'
const port=Number(process.env.PORT||4173)
const basePath=(process.env.BASE_PATH||'').replace(/\/+$/,'')
if(!/^(?:\/[a-zA-Z0-9_-]+)*$/.test(basePath))throw Error('BASE_PATH must use simple path segments such as /picks')
const dir=resolve(process.env.DATA_DIR||'.runtime')
mkdirSync(dir,{recursive:true})
const connection=new DatabaseSync(resolve(dir,'cache.sqlite'))
connection.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
if(!connection.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='decisions'").get()){
  for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())connection.exec(readFileSync('drizzle/'+f,'utf8'))
}
const DB={prepare(query){
 const stmt=connection.prepare(query)
 return {bind(...params){return {
  first:()=>stmt.get(...params),all:()=>({results:stmt.all(...params)}),run:()=>({meta:stmt.run(...params)})
 }}}
}}
let module,last
async function load(){
 if(module&&!development)return module
 const source=assemble()
 if(source!==last){
  const next=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
  module=next.default;last=source
 }
 return module
}
await load()
const app=createServer(async (req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost')
  if(basePath&&url.pathname===basePath){
    res.writeHead(308,{location:basePath+'/'});res.end();return
  }
  if(!url.pathname.startsWith(basePath+'/')){res.writeHead(404);res.end('Unknown route');return}
  if(req.method!=='GET'&&req.method!=='HEAD'){
   res.writeHead(405,{Allow:'GET, HEAD'});res.end();return
  }
  url.pathname=url.pathname.slice(basePath.length)
  const entry=await load()
  const response=await entry.fetch(new Request(url.href,{method:'GET'}),{DB})
  let data=Buffer.from(await response.arrayBuffer())
  // Rewrite the app's fixed root paths only when serving under a subdirectory.
  // The rewrite never changes returned JSON, user input or foreign URLs.
  if(basePath&&response.ok&&['/','/index.html','/style.css','/app.js','/college-view.js'].includes(url.pathname)){
    data=Buffer.from(data.toString('utf8').replace(/(["'(])\/(?=api\/|fonts\/|college-snapshot\.json|app\.js|style\.css|mark\.svg)/g,'$1'+basePath+'/'))
  }
  res.writeHead(response.status,{...Object.fromEntries(response.headers),'X-Content-Type-Options':'nosniff','Content-Length':data.length})
  res.end(req.method==='HEAD'?undefined:data)
 }catch(err){
   console.error('Dashboard request failed',err.message)
   if(!res.headersSent)res.writeHead(500)
   res.end('Dashboard service unavailable')
 }
})
app.listen(port,host,()=>console.log(`Dashboard listening on http://${host}:${port}${basePath}/`))
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>app.close(()=>connection.close()))

