import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import vm from 'node:vm'
import {shortlist} from '../src/college-pricing.js'
test('the Markdown website import accepts the original JSON format and rejects stale results',async()=>{
 const folder=mkdtempSync(join(tmpdir(),'handoff-')),path=join(folder,'preview.html'),md=join(folder,'code.md')
 try{
  execFileSync(process.execPath,['scripts/standalone.mjs',path])
  execFileSync(process.execPath,['scripts/claude.mjs',path,md])
  const text=readFileSync(md,'utf8'),html=text.split('\u0060\u0060\u0060html\n').at(-1).split('\n\u0060\u0060\u0060')[0],code=html.split('<script>')[1].split('</script>')[0]
  const sample=JSON.parse(readFileSync('src/college-snapshot.json','utf8'))
  const at=Date.parse(sample.readAt)+2000
  sample.status.shortlist=shortlist(sample.items,at)
  sample.status.backup=false
  for(const isOld of [false,true]){
   const slots=new Map(),listeners={},errors=[]
   const element=id=>{if(!slots.has(id))slots.set(id,{innerHTML:'',textContent:'',style:{},classList:{add(){},remove(){}}});return slots.get(id)}
   const document={querySelector:element,getElementById:k=>element('#'+k),querySelectorAll:()=>[],addEventListener:(key,cb)=>{listeners[key]=cb}}
   const fetch=async input=>{
    assert.equal(input.href,'https://example.org/picks/api/cbb')
    return Response.json(sample)
   }
   class Clock extends Date{static now(){return at+(isOld?3600000:0)}}
   await vm.runInNewContext(code,{document,Date:Clock,URL,fetch,AbortSignal,location:{protocol:'https:',href:'https://example.org/picks/index.html'},window:{scrollTo(){}},localStorage:{getItem(){return null}},setInterval(){},console:{error(err){errors.push(String(err))}}})
   assert.deepEqual(errors,[])
   if(isOld){
    assert.match(element('#main').innerHTML,/No verified live data/)
    assert.doesNotMatch(element('#main').innerHTML,/Lean of the day/)
   }else{
    assert.equal(element('#workspace').innerHTML.match(/data-a="select"/g).length,77)
    assert.match(element('#main').innerHTML,/Pick of the day/)
    assert.match(element('#detail').innerHTML,/Projected score/)
    await listeners.click({target:{closest:()=>({dataset:{a:'bench'}})}})
    assert.match(element('#main').innerHTML,/5,954/)
   }
  }
 }finally{rmSync(folder,{recursive:true,force:true})}
})
