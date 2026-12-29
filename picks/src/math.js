export const valid=x=>Number.isInteger(x)&&Math.abs(x)>=100&&Math.abs(x)<=100000
export const decimal=(x,fee=0)=>valid(x)&&Number.isFinite(fee)&&fee>=0&&fee<1?1+(x>0?x/100:100/-x)*(1-fee):null
export const sign=n=>n>0?'+'+n:String(n)
export const pct=(p,n=1)=>Number.isFinite(p)?(100*p).toFixed(n)+'%':'—'
export const signedPct=(n,d=1)=>n==null?'—':(n>0?'+':'')+pct(n,d)
export const minutes=d=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}).format(new Date(d))
export const et=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d))
export const soccer=g=>['EPL','La Liga'].includes(g.league)
export const kind=s=>/^(Under|Over) /.test(s)?'Total':s==='Draw'||s.endsWith(' ML')?'Moneyline':/ [+-]?\d+(\.\d+)?$/.test(s)?'Spread':'Other'
export function normalized(quotes,game,q) {
 if (!q) return null
 const [play,book,o,time]=q
 if(!valid(o)||/exchange/i.test(book))return null
 const rows=quotes.filter(row=>row[1]===book&&row[3]===time)
 let selection=[]
 if(kind(play)==='Moneyline'){
    selection=[game.away+' ML',game.home+' ML']
    if(soccer(game))selection.push('Draw')
    else if(rows.some(r=>r[0]==='Draw'))return null
 }else if(kind(play)==='Total'){
   const n=play.split(' ')[1]; selection=['Over '+n,'Under '+n]
 }else if(kind(play)==='Spread'){
   const side=[game.away,game.home].find(s=>play.startsWith(s+' '));if (!side)return null
   const point=Number(play.slice(side.length).trim())
   if(!Number.isFinite(point))return null
   selection=[play,(side===game.away?game.home:game.away)+' '+sign(-point)]
 }else return null
 if(!selection.includes(play))return null
 const implied=selection.map(x=>{const r=rows.filter(row=>row[0]===x);return r.length===1&&valid(r[0][2])?1/decimal(r[0][2]):null})
 if(implied.some(x=>!x))return null
 const sum=implied.reduce((a,b)=>a+b)
 return {p:1/decimal(o)/sum,margin:sum-1}
}
export function evaluate(o,p,fee=0,buffer=0){
 const dec=decimal(o,fee)
 if(!dec||!Number.isFinite(p)||p<=0||p>=1||buffer<0||buffer>1||!Number.isFinite(buffer)) return null
 return {ev:p*dec-1,breakeven:1/dec,edge:p-1/dec,low:Math.max(0,p-buffer)*dec-1,high:Math.min(1,p+buffer)*dec-1}
}
export function profit(r){return r.status==='Win'?r.units*(decimal(r.odds,r.fee||0)-1):r.status==='Loss'?-r.units:0}
export function report(records){
 let curve=[0],net=0,high=0,dd=0,risk=0,w=0,l=0,open=0,push=0,n=0,brier=0,clv=0,nc=0
 const rows=records.slice().sort((a,b)=>(a.data.graded||a.stamp).localeCompare(b.data.graded||b.stamp))
 for(const {data:r} of rows){
   if(r.status==='Open'){open++;continue}
   if(r.status==='Void')continue
   if(r.status==='Win')w++;else if(r.status==='Loss')l++;else push++
   risk+=r.units;net+=profit(r);curve.push(net);high=Math.max(high,net);dd=Math.max(dd,high-net)
   if(r.p&&['Win','Loss'].includes(r.status)){brier+=(r.p-(r.status==='Win'?1:0))**2;n++}
   if(valid(r.close)){clv+=decimal(r.odds,r.fee||0)/decimal(r.close,r.fee||0)-1;nc++}
 }
 return {curve,net,dd,risk,roi:risk?net/risk:null,w,l,open,push,n,brier:n?brier/n:null,nc,clv:nc?clv/nc:null}
}
export function distance(a,b){
 if(![a?.lat,a?.lon,b?.lat,b?.lon].every(Number.isFinite))return null
 const rad=v=>v*Math.PI/180
 const h=Math.sin(rad(a.lat-b.lat)/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(a.lon-b.lon)/2)**2
 return Math.round(7918*Math.asin(Math.sqrt(Math.min(1,h))))
}

export function threshold(p) {
 if(!(p>0&&p<1))return null
 const american=p>.5?-100*p/(1-p):100*(1-p)/p
 let x=Math.floor(american)+1
 if(x>-100&&x<100)x=101
 return valid(x)?x:null
}
