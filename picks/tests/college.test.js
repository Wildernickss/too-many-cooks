import assert from 'node:assert/strict';
import { forecastSlate as run, probabilities as probs } from '../src/college-model.js';
const date=n=>new Date(Date.UTC(2025,10,n)).toISOString().slice(0,10);
const fixture=(i,h,a,neutral=false)=>({date:date(i),id:String(i)+'-'+h+'-'+a,home:String(h),away:String(a),n:neutral});
const eq=(x,y,tol=1e-8)=>assert(Math.abs(x-y)<tol,`${x} vs ${y}`);
const input=[];
let seed=43843;
function u(){ seed=(seed*16807)%2147483647; return seed/2147483647; }
function league(days,teams) {
  const rows=[];
  const strength=t=>Math.cos(t/teams*2*Math.PI)*12;
  for(let i=1;i<=days;i++) {
    const ids=Array.from({length:teams},(_,j)=>j);
    for(let j=ids.length-1;j>0;j--) {
      const k=Math.floor(u()*(j+1));[ids[j],ids[k]]=[ids[k],ids[j]];
    }
    for(let j=0;j<ids.length;j+=2) {
      const x=ids[j],y=ids[j+1], n=u()<.10;
      const poss=Math.round(65+4*Math.sin(x)+3*Math.sin(y)+u()*8);
      const delta=strength(x)-strength(y)+(n ? 0:3);
      const h=Math.round(poss*1.03+delta/2+20*(u()-.5));
      let a=Math.round(poss*1.03-delta/2+20*(u()-.5));
      if (h===a) a++;
      rows.push({...fixture(i,x,y,n),a,h,poss,market:{book:'test',spread:[-3,-110,-110]}});
    }
  }
  return rows;
}
input.push(...league(60,66));
const target=fixture(61,0,33);
const neutral={...target,n:true};
const reverse=fixture(61,33,0,true);
console.time('1,980 games across 60 cumulative calls');
for(let i=1;i<=60;i++) run(input.slice(0,33*(i-1)),input.slice((i-1)*33,i*33));
console.timeEnd('1,980 games across 60 cumulative calls');
const [base,atNeutral,reverseNeutral]=run(input,[target,neutral,reverse]);
assert.equal(base.historyN,1980);
assert(base.ready);
assert.equal(base.homeGames,60);
assert.equal(base.home.rest,0);
assert.equal(base.home.possGames,60);
assert(base.calibratedN===57*33);
assert(base.homeAdvantage>0 && base.margin>0 && base.homeWin>.5 && base.total>100);
assert(base.home.offense>base.away.offense);
assert(base.home.defense<base.away.defense);
assert(Math.abs(base.pace-68)<10);
assert(base.marginSD>0 && base.totalSD>0);
assert(base.home.rating>base.away.rating);
eq(atNeutral.homeAdvantage,0);
eq(atNeutral.homeWin+reverseNeutral.homeWin,1);
eq(atNeutral.margin+reverseNeutral.margin,0);
eq(atNeutral.total,reverseNeutral.total);
eq(atNeutral.pace,reverseNeutral.pace);
for (const [kind,line] of [['ml',null],['spread',-5.5],['spread',3],['total',140],['total',138.5]]) {
  const p=probs(base,kind,line);
  assert(p.win>=0 && p.win<=1 && p.loss>=0 && p.loss<=1 && p.push>=0 && p.push<=1);
  eq(p.win+p.loss+p.push,1);
  if(kind==='ml') {eq(p.push,0);eq(p.win,base.homeWin)}
  else if (Number.isInteger(line)) assert(p.push>0);
  else eq(p.push,0);
}
eq(probs(base,'spread',0).push,0);
eq(probs(atNeutral,'spread',-5.5).win,probs(reverseNeutral,'spread',5.5).loss);
eq(probs(atNeutral,'spread',-3).push,probs(reverseNeutral,'spread',3).push);
assert(probs(base,'spread',-2.5).win>probs(base,'spread',-8.5).win);
assert(probs(base,'total',148.5).win<probs(base,'total',143.5).win);
assert.equal(probs(base,'total',null).win,null);
const p=probs({margin:0,total:140,marginSD:10,totalSD:10},'spread',0);
eq(p.win,.5);eq(p.loss,.5);eq(p.push,0);
const a=probs({total:140,totalSD:10},'total',140);
eq(a.win,a.loss);eq(a.push,.039877611,2e-6);
const cut=fixture(25,0,33);
const early=input.slice(0,33*24);
const asOf=run(early,[cut])[0];
assert.deepEqual(run(input,[target,cut])[1],asOf);
assert.deepEqual(run(input,[cut,target])[1],base);
const changed=input.map(g=>g.date>=cut.date?{...g,a:180,h:19,n:!g.n,poss:117}:g);
assert.deepEqual(run(changed,[cut])[0],asOf);
assert.deepEqual(run(input.slice().reverse(),[target])[0],base);
const changeOdds=input.map(g=>({...g,market:{book:'other',spread:[80,-250,230]}}));
assert.deepEqual(run(changeOdds,[target])[0],base);
assert.deepEqual(run([...input,input[0]],[target])[0],base);
const conflict=[...input,{...input[0],h:input[0].h+4}];
assert.equal(run(conflict,[target])[0].historyN,input.length-1);
assert.deepEqual(run(input,[target])[0],base);
const noPoss=run(input.map(g=>({...g,poss:null})),[target])[0];
assert.equal(noPoss.pace,null);
assert.equal(noPoss.home.offense,null);
assert.equal(noPoss.efficiencyWeight,0);
assert(noPoss.total>95 && noPoss.total<170 && noPoss.ready);
eq(noPoss.homeWin,base.homeWin);
eq(noPoss.margin,base.margin);
const modifiedMargins=input.map(g=>({...g,h:g.h+Math.sign(g.h-g.a)*5}));
const shifted=run(modifiedMargins,[target])[0];
eq(shifted.homeWin,base.homeWin);
assert.notEqual(shifted.margin,base.margin);
assert.equal(run(input,[fixture(61,'missing',33)])[0].ready,false);
const invalid=run(input,[{...target,date:'2025-02-30'}])[0];
assert.equal(invalid.ready,false);
assert.equal(invalid.total,null);
const small=[];
for(let d=1;d<=12;d++) {
  small.push({...fixture(d,1,2),h:81,a:72},{...fixture(d,3,4),h:79,a:71});
}
assert.equal(run(small,[fixture(14,1,3)])[0].connected,false);
assert.equal(run(small,[fixture(14,1,3)])[0].ready,false);
assert.equal(run(small,[fixture(14,1,2)])[0].home.rest,1);
assert.equal(run(small,[fixture(14,1,2)])[0].ready,false);
assert.equal(run([], [target])[0].margin,null);
assert.deepEqual(run(input,[]),[]);
console.log('All college model tests passed.');
