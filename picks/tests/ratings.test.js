import assert from 'node:assert/strict';
import {analyze} from '../src/ratings.js';

const iso = (d, h=18) => new Date(Date.UTC(2026,9,d,h)).toISOString();
const game = (away, home, d, a,h, neutral=false) => ({
  away,home,start:iso(d),a,h,neutral
});
const sample = [
  game('A','B',1,3,2),
  game('B','A',2,2,2),
  game('C','B',3,1,2),
  game('B','D',4,2,3),
  game('A','D',5,2,3,true),
  game('A','C',7,1,2),
  game('D','A',9,3,8)
];
const r = analyze(sample,'A','B',iso(7),'EPL');
assert.deepEqual([r.away.n,r.away.w,r.away.l,r.away.d],[3,1,1,1]);
assert.equal(r.away.sos,3/5);
assert.equal(r.away.sosCoverage,3);
assert.equal(r.away.pf,7/3);
assert.equal(r.away.pa,7/3);
assert.equal(r.away.rest,1);
assert.equal(r.home.rest,2);
assert.equal(r.away.last[0].neutral,true);
assert.equal(r.away.last[0].atHome,false);
assert.equal(r.away.last[1].atHome,true);
assert.equal(r.forecast,null);
assert.equal(r.validation,null);
assert.equal(analyze(sample.slice(0,2),'A','B',iso(7),'NBA').away.sos,null);
const clean = analyze([null, {}, sample[0],sample[0],game('A','C',2,null,2),
  game('A','B',2,1,2),game('A','B',2,3,1)],'A','B',iso(7),'NBA');
assert.equal(clean.away.n,1);
assert.equal(clean.away.pf,3);
assert.equal(clean.forecast,null);
assert.equal(analyze([game('A','B',2,2,2)],'A','B','invalid','NBA').away.n,0);
const overnight = [{...sample[0],start:'2026-10-01T22:00:00-04:00'}];
assert.equal(analyze(overnight,'A','B','2026-10-02T02:00:00-04:00','CBB').away.n,0);
assert.equal(analyze(overnight,'A','B','2026-10-02T06:00:00-04:00','CBB').away.n,1);
const league = [];
for (let i=0; i<25; i++) {
  const pattern = [['A','B','C','D'],['D','A','B','C'],['A','C','D','B']][i%3];
  for (let j=0; j<4; j+=2) {
    const [a,h] = pattern.slice(j,j+2);
    const pts = x => x==='A'?110:x==='C'?90:100;
    league.push(game(a,h,i+1,pts(a),pts(h)+2));
  }
}
const m = analyze(league,'A','C',iso(26),'NBA');
assert(m.forecast.p>.5 && m.forecast.p<=1);
assert(m.forecast.margin>0);
assert(m.forecast.games===50);
assert(m.forecast.homeAdvantage>0);
assert.equal(m.away.last.length,5);
assert.equal(m.validation.n,20);
assert(m.validation.brier>=0 && m.validation.brier<1);
assert(m.validation.baseline>=0 && m.validation.baseline<1);
assert.deepEqual(analyze(league.slice().reverse(),'A','C',iso(26),'NBA'),m);
const neutral = analyze(league,'A','C',iso(26),'NBA',true);
const reverse = analyze(league,'C','A',iso(26),'NBA',true);
assert(Math.abs(neutral.forecast.p+reverse.forecast.p-1)<1e-10);
assert(neutral.forecast.p>m.forecast.p);
assert.equal(analyze(league,'A','C',iso(26),'La Liga').forecast,null);
const warm = analyze(league,'A','C',iso(16),'NBA');
assert.equal(warm.validation,null);
assert.deepEqual(warm,analyze(league.slice(0,30),'A','C',iso(16),'NBA'));
const oneDay = analyze(league,'A','C',iso(17),'NBA');
const p1 = analyze(league,'A','B',iso(16),'NBA').forecast.p;
const p2 = analyze(league,'C','D',iso(16),'NBA').forecast.p;
assert.equal(oneDay.validation.n,2);
assert(Math.abs(oneDay.validation.brier-((1-p1)**2+p2**2)/2)<1e-10);
const ties = [...league,game('A','B',26,1,1)];
assert.equal(analyze(ties,'A','C',iso(27),'NHL').validation.n,20);
league[30].a = 50;
assert.notEqual(analyze(league,'A','C',iso(26),'NBA').validation.brier,m.validation.brier);
assert.deepEqual(analyze(league,'A','C',iso(16),'NBA'),warm);
const separate=[];
for (let i=1; i<=20; i++) separate.push(game('A','B',i,10,8),game('C','D',i,6,2));
assert.equal(analyze(separate,'A','C',iso(21),'NBA').forecast,null);
const large = Array.from({length:1000},(_,i)=>game('T'+(i%150),'T'+((i*17+1)%150),1+Math.floor(i/20),60+i%12,65+i%11));
console.time('50 games on a slate with 1000 prior results');
for (let i=0;i<50;i++) analyze(large,'T'+i,'T'+(i+1),iso(55),'CBB');
console.timeEnd('50 games on a slate with 1000 prior results');
console.log('All ratings tests passed.');
