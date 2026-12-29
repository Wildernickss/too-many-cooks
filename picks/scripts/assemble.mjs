import {mkdirSync,readFileSync as read,readdirSync,writeFileSync as write} from 'node:fs'
export function assemble() {
 const assets={}
 for (let f of readdirSync('src',{recursive:true})) {
   let ext=f.split('.').pop(), type=({html:'text/html',css:'text/css',js:'text/javascript',woff:'font/woff',svg:'image/svg+xml',txt:'text/plain',json:'application/json'})[ext]
   if(!type || f==='service.js')continue
   assets['/'+f]=[type,read('src/'+f,ext==='woff'?'base64':'utf8')]
 }
 const bundle=f=>read(f,'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'')
 const college=[
   'const season='+read('data/season.json','utf8')+';',
   'const csvArchive='+JSON.stringify(read('data/backtest.b64','utf8'))+';',
   'const availability=(()=>{'+bundle('server/availability.js')+'\nreturn availability})()',
   'const distance=(()=>{'+bundle('src/math.js')+'\nreturn distance})()',
   ...['src/college-model.js','src/college-pricing.js','src/college-tests.js','server/research.js','server/cache.js'].map(bundle)
 ].join('\n')
 return 'const assets='+JSON.stringify(assets)+';\n'+ read('src/feeds.js','utf8')+'\nconst college=(()=>{\n'+college+'\nreturn boardApi})()\n'+read('src/service.js','utf8')
}
if (process.argv[1]?.endsWith('assemble.mjs')) {
 mkdirSync('worker',{recursive:true})
 write('worker/index.js',assemble())
}
