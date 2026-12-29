import {probabilities} from './college-model.js'
export const labelsC={spread:'Spread',total:'Total',ml:'Moneyline'}
const dec=o=>o>0?1+o/100:1-100/o
const price=o=>Number.isInteger(o)&&Math.abs(o)>=100&&Math.abs(o)<=100000
const signedC=v=>v>0?'+'+v:String(v)
export function sides(f,type,raw) {
 if(!Array.isArray(raw)||raw.length!==(type==='ml'?2:3))return null
 const line=type==='ml'?0:raw[0],odds=raw.slice(-2)
 if(!odds.every(price)||!Number.isFinite(line)||!Number.isInteger(2*line)||(type==='total'&&line<=0))return null
 const {win,loss,push}=probabilities(f,type,line)
 if(![win,loss,push].every(Number.isFinite)||win+loss<=0)return null
 const sum=odds.reduce((a,o)=>a+1/dec(o),0)
 return odds.map((o,i)=>{
  const p=(i?loss:win)/(win+loss),be=1/dec(o)
  return {type,i,line,odds:o,p,be,fair:be/sum,push,edge:p-be,ev:(p*dec(o)-1)*(1-push)}
 })
}
export function betLabel(g,type,line,i){
 const team=i?g.away:g.home
 return type==='ml'?team+' ML':type==='total'?(i?'Under ':'Over ')+line:team+' '+signedC(i?-line:line)
}
export function pairs(g,f) {
 const out=[]
 for(const [label,book,quote,stamp] of g.quotes){
  let type,line
  if(label===g.home+' ML'){type='ml';line=0}
  else if(label.startsWith('Over ')){type='total';line=+label.slice(5)}
  else if(label.startsWith(g.home+' ')){type='spread';line=+label.slice(g.home.length+1)}
  else continue
  if(!Number.isFinite(line)||label!==betLabel(g,type,line,0))continue
  const opp=betLabel(g,type,line,1)
  const match=name=>g.quotes.filter(q=>q[0]===name&&q[1]===book&&q[3]===stamp)
  if(match(label).length!==1||match(opp).length!==1)continue
  const prices=[quote,match(opp)[0][2]]
  if(!prices.every(priceC=>price(priceC)))continue
  const pair=sides(f,type,type==='ml'?prices:[line,...prices])
  if(pair)out.push(...pair.map(v=>({...v,book,play:betLabel(g,type,line,v.i)})))
 }
 return out
}
export function settle(g,type,market,f){
 const pair=sides(f,type,market)
 if(!pair)return null
 const [x,y]=pair,side=x.edge>=y.edge?x:y
 const diff=type==='ml'?g.h-g.a:type==='total'?g.h+g.a-x.line:g.h-g.a+x.line
 const result=Math.sign(diff)*(side.i?-1:1)
 const net=result>0?dec(side.odds)-1:result<0?-1:0
 return {side,result,net,selected:side.edge>=.05,model:diff?(x.p-(diff>0?1:0))**2:null,baseline:diff?(x.fair-(diff>0?1:0))**2:null}
}

// A research shortlist, never a substitute for the pick validation gate.
// Positive change in the home line means the market moved toward the away team.
export function screen(f,side,homeOpen){
 if(!f?.ready||side?.type!=='spread'||side.edge<.05||!Number.isFinite(homeOpen))return null
 const direction=side.i?-1:1
 if(f.margin*direction<=0||(f.homeWin-.5)*direction<=0)return null
 const move=(homeOpen-side.line)*direction
 if(move<0)return null
 return {move,edge:side.edge}
}
export const rankLean=(a,b)=>Number(b.move>0)-Number(a.move>0)||b.edge-a.edge||a.id.localeCompare(b.id)
export function shortlist(items,now=Date.now()){
 const candidates=[]
 for(const g of items){
  if(g.state!=='pre'||Date.parse(g.start)<=now||!g.cbb||g.cbb.reason||g.notes.some(n=>n[0]==='Schedule alert'))continue
  const m=g.moves.find(row=>row[0]===g.away+' spread'&&row[1]==='Open')
  if(!m)continue
  for(const q of g.cbb.offers){
   if(q.book!==g.quotes[0]?.[1])continue
   const meta=screen(g.cbb.forecast,q,-m[2])
   if(meta)candidates.push({...meta,id:g.id,eventId:g.eventId,away:g.away,home:g.home,play:q.play,book:q.book,odds:q.odds,start:g.start,checked:g.cbb.checked,listings:g.cbb.warnings})
  }
 }
 candidates.sort(rankLean)
 const lean=candidates[0]?.move>0?candidates.shift():null
 return {lean,others:candidates.slice(0,3),pick:null}
}
