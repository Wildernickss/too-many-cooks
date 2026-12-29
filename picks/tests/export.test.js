import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import vm from 'node:vm'

test('portable board renders the dated sample and the backtest page without a server',async()=>{
 const folder=mkdtempSync(join(tmpdir(),'boardcheck-')),path=join(folder,'board.html')
 try{
  execFileSync(process.execPath,['scripts/standalone.mjs',path])
  const html=readFileSync(path,'utf8')
  const payload=html.match(/id="board-data">([^<]+)/)[1],code=html.split('<script>')[1].split('</script>')[0]
  const slots=new Map(),listeners={},errors=[]
  const element=id=>{if(!slots.has(id))slots.set(id,{innerHTML:'',textContent:'',style:{},classList:{add(){},remove(){}}});return slots.get(id)}
  element('#board-data').textContent=payload
  const document={querySelector:element,getElementById:k=>element('#'+k),querySelectorAll:()=>[],addEventListener:(key,cb)=>{listeners[key]=cb}}
  await vm.runInNewContext(code,{document,atob,Blob,Response,DecompressionStream,URL,location:{protocol:'file:'},window:{scrollTo(){}},localStorage:{getItem(){return null}},setInterval(){},console:{error(err){errors.push(String(err))}}})
  assert.deepEqual(errors,[])
  assert.match(element('#main').innerHTML,/Dated preview/)
  assert.match(element('#main').innerHTML,/Lean of the day/)
  assert.match(element('#main').innerHTML,/Pick of the day/)
  assert.match(element('#main').innerHTML,/Other leans/)
  assert.equal(element('#workspace').innerHTML.match(/data-a="select"/g).length,77)
  assert.match(element('#detail').innerHTML,/Projected score/)
  await listeners.click({target:{closest:()=>({dataset:{a:'bench'}})}})
  assert.match(element('#main').innerHTML,/College basketball returns/)
  assert.match(element('#main').innerHTML,/5,954/)
 }finally{rmSync(folder,{recursive:true,force:true})}
})
