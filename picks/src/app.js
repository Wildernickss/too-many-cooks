import {dailyList,listText,leanRules,ribbon,coverageText,projection,priceCompare,availabilityText,recentC,methodText,benchView} from './college-view.js'
let coverageData=null,period='Combined',perf='CBB tests'
import {archive,prior,archivedDay,source} from './archive.js'
import {icon as I,ball} from './icon.js'
import {analyze} from './ratings.js'
import {valid,decimal,sign,pct,signedPct,minutes,et,soccer,kind,normalized,evaluate,profit,report,distance,threshold} from './math.js'
import {fetchGames,getInjuries,teamResults} from './feeds.js'

const $=q=>document.querySelector(q)
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt=(date,opt)=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',...opt}).format(new Date(date))
const short=d=>fmt(d,{month:'short',day:'numeric'})
const labels=['All sports','CBB','NBA','CFB','NFL','NHL','EPL','La Liga']
const displayDay=d=>fmt(d+'T12:00:00Z',{weekday:'short',month:'short',day:'numeric',year:'numeric'})
const today=()=>et(Date.now())
const dateShift=(s,d)=>new Date(Date.parse(s+'T12:00Z')+d*86400000).toISOString().slice(0,10)
const money=n=>Number.isFinite(n)?sign(n).replace('-','−'):'—'
const link=(name,url)=>/^https:\/\//.test(url)?`<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(name)}</a>`:''
const btn=(action,title,icon,extra='',classes='square')=>`<button class="${classes}" data-a="${action}" ${extra} aria-label="${esc(title)}" title="${esc(title)}">${I(icon,18)}</button>`
const codes={CBB:{'Virginia':258,'Clemson':228,'Texas A&M-CC':357,'Houston':248,'Cincinnati':2132,'Bethune-Cookman':2065,'Auburn':2,'Bradley':71,'Yale':43,'San Francisco':2539,'Murray State':93,'Illinois State':2287,'Evansville':339,'Columbia':171,'Texas':251,'Colorado':38,'Denver':2172,'Drake':2181,'Indiana State':282,'Northern Iowa':2460,'Belmont':2057,'Vanderbilt':238,'Marist':2368,'LIU':112358,'Florida':57,'Baylor':239,'Syracuse':183,'Florida State':52,'South Carolina':2579,'Alcorn State':2016,'Morgan State':2415,'Valparaiso':2674,'South Carolina State':2569,'Mississippi Valley State':2400,'Illinois-Chicago':82,'Albany':399,'East Texas A&M':2837,"Mount St. Mary's":116}}
const color={'Virginia':'#284881','Clemson':'#e55318','Brighton':'#2785d8','Tottenham':'#606d9e','East Carolina':'#7646b2','South Carolina':'#c3344e','Houston':'#da313e','Oregon':'#159c62','Oklahoma State':'#ff6900','Dallas Mavericks':'#1684da','Miami Heat':'#ca193c','Chicago Bulls':'#e53145','Atlanta Hawks':'#b22d44'}
const codeName=x=>({'Texas A&M-CC':'AMCC','Bethune-Cookman':'BCU','Cincinnati':'CIN','Leeds United':'LEE','Manchester City':'MCI','Illinois State':'ILST','Northern Iowa':'UNI','Columbia':'COL','Indiana State':'INST','LIU':'LIU','Bradley':'BRAD','East Texas A&M':'ETAM','Alcorn State':'ALCN','Morgan State':'MORG',Virginia:'UVA',Clemson:'CLEM',Brighton:'BHA',Tottenham:'TOT','South Carolina':'SC','East Carolina':'ECU','Oklahoma State':'OSU',Houston:'HOU',Oregon:'ORE'}[x]||x.split(' ').slice(0,3).map(y=>y[0]).join('').toUpperCase())
function logo(g,side,large=false){
 const t=g[side],key=g.id.split('-')[side==='away'?0:1]
 const lg=g.league,part=lg==='CBB'&&codes.CBB[t]?'ncaa/500/'+codes.CBB[t]:g.archived&&['NBA','NHL'].includes(lg)?lg.toLowerCase()+'/500/'+({tbl:'tb',sj:'sj',nj:'nj',uta:'uta',nsh:'nsh',vgk:'vgk'}[key]||key):null
 const src=g[side+'Logo']||(part?'https://a.espncdn.com/i/teamlogos/'+part+'.png':'')
 return `<span class="logo ${['Virginia','Tottenham','Tottenham Hotspur','Cincinnati','South Carolina'].includes(t)?'contrast':''} ${large?'large':''}" style="--team:${color[t]|| (side==='away'?'#526fa3':'#996645')}"><span>${esc(codeName(t).slice(0,3))}</span>${src?`<img alt="" loading="${large?'eager':'lazy'}" src="${esc(src)}">`:''}</span>`
}
document.addEventListener('error',e=>{if(e.target.matches?.('.logo img'))e.target.remove()},true)
let view='Board',pool=archive,day=archivedDay,league='CBB',query='',filter='All',order='Priority',market='All markets',selection='uva-clem',records=[],busy=false,local=true,notice='',lastRead='',miss=[],mode='Archive',ledgerTab='All',ledgerLeague='All sports',mob=false,focus=false
let timer,feedSerial=0,tabCache=new Map(),injuries=new Map(),history=new Map()
const savename=g=>'save:'+g.id
const saved=g=>records.some(r=>r.id===savename(g))
const savedGames=()=>records.filter(r=>r.kind==='saved').map(r=>r.data)
const byOrder=g=>({Watch:0,Pass:1,Unrated:2})[g.status]??2
const options=(values,current)=>values.map(x=>`<option ${x===current?'selected':''}>${esc(x)}</option>`).join('')
const rows=()=>view==='Saved'?savedGames():pool
function filtered(t=filter){
 return rows().filter(x=>(league===labels[0]||x.league===league)&&(t==='All'||x.status===t)&&(market==='All markets'||(x.cbb||(x.status!=='Watch'&&(!x.play||x.archived))||kind(x.play)===market)&&x.quotes.some(q=>kind(q[0])===market))&&(!query||[x.away,x.home,x.league,x.venue,x.play,...x.notes.flat(),...x.quotes.flat(),...(x.cbb?.evidence.flatMap(v=>v.injury||[])||[])].join(' ').toLowerCase().includes(query.toLowerCase().trim()))).slice().sort((a,b)=>(order==='Priority'?byOrder(a)-byOrder(b):order==='Sport'?a.league.localeCompare(b.league):0)||Date.parse(a.start)-Date.parse(b.start))
}
function getGame(){return rows().find(x=>x.id===selection)}
function toast(msg){clearTimeout(timer);$('#toast').textContent=msg;$('#toast').classList.add('visible');timer=setTimeout(()=>$('#toast').classList.remove('visible'),4500)}
function nav(){
 $('#nav').innerHTML=[['Board','grid'],['Saved','star'],['Performance','chart']].map(([name,icon])=>`<button class="${view===name?'on':''}" data-a="nav" data-val="${name}" ${view===name?'aria-current="page"':''}>${I(icon,17)}${name}${name==='Saved'&&savedGames().length?'<b>'+savedGames().length+'</b>':''}</button>`).join('')
 $('#tools').innerHTML=`<button class="txt" data-a="methods" aria-label="How it works">${I('help',19)}<span>How it works</span></button>${btn('calculator','Odds calculator','calc')}`
 $('#foot').innerHTML=`<span>Paper tracking only · All times Eastern${local?' · Saved on this device only':''}</span><button data-a="sources">Data & sources</button>`
}
function reset(){league=view==='Board'&&coverageData?'CBB':labels[0];filter='All';query='';market='All markets';order='Priority';mob=false;focus=false}
function render(){
 nav()
 if(view==='Performance'){performanceView();return}
 const save=view==='Saved'
 $('#main').innerHTML=`<section class="titlebar">
 <div class="heading"><h1>${save?'Saved games':league==='CBB'?'College basketball':'Daily slate'}</h1>${save?'':`<button data-a="sources" class="stamp">${I('clock',14)} ${mode==='Archive'?'Snapshot · 7:12 AM ET':'ESPN · Read '+minutes(lastRead)+' ET'}${I('info',14)}</button>`}</div>
 ${save?'<button class="button" data-a="nav" data-val="Board">Back to board</button>':`<div class="datebar">
 <div class="datepick">${btn('prev','Previous day','left')}<button data-a="date">${I('calendar',17)}${displayDay(day)}</button>${btn('next','Next day','right')}</div>
 <button class="button refresh" data-a="refresh" ${busy?'disabled':''}>${I('refresh',16)} ${busy?'Checking…':'Refresh'}</button></div>`}</section>
 ${notice&&!save?`<div class="notice">${I('info',17)}<span>${esc(notice)}</span>${btn('dismiss','Dismiss','x')}</div>`:''}
 <div class="filterline"><div class="sports">${labels.map(x=>`<button data-a="league" aria-pressed="${league===x}" data-val="${x}" class="${league===x?'active':''}">${I(ball(x),17)}${x}</button>`).join('')}</div>
 <div class="searchtools"><label class="search">${I('search')}<input type="search" id="query" aria-label="Search teams and players" placeholder="Search teams, players…" value="${esc(query)}"></label>${btn('settings','Filter markets and sort games','sliders','', 'square border '+(market!=='All markets'||order!=='Priority'?'set':''))}</div></div>
 ${!save&&league==='CBB'&&coverageData?ribbon(coverageData)+dailyList(coverageData):''}${save?'':'<section id="covers" class="panel covers" aria-label="Previous day against the spread"></section>'}<div id="workspace"></div>`
 board()
 if(!save)showCovers()
}
// Previous day's finals against the closing spread: did favorites or underdogs cover?
let coverData=new Map()
async function loadCovers(date){
 if(coverData.has(date))return
 coverData.set(date,'loading')
 try{
  const r=await fetch('/api/covers?'+new URLSearchParams({date,league:'All'}),{signal:AbortSignal.timeout(25000)})
  if(!r.ok)throw new Error()
  const data=await r.json();if(!Array.isArray(data.leagues))throw new Error()
  coverData.set(date,data)
 }catch{coverData.set(date,'failed')}
 showCovers()
}
function coverLine(x){
 if(x.error)return `<div class="coverrow"><span class="lg">${esc(x.league)}</span><span class="muted">${esc(x.error)}</span></div>`
 const decided=x.favorites+x.underdogs
 const lean=!decided?'No graded spreads':x.underdogs>x.favorites?'Underdogs covered more':x.favorites>x.underdogs?'Favorites covered more':'Even split'
 const share=decided?Math.round(100*x.underdogs/decided):null
 const extra=[x.pushes?x.pushes+' push'+(x.pushes>1?'es':''):'',x.pickem?x.pickem+" pick'em":'',x.noLine?x.noLine+' no line':'',x.conflicts?x.conflicts+' unverified':''].filter(Boolean).join(' · ')
 const games=x.games.map(g=>`<tr><td>${esc(g.away)} ${g.a} @ ${esc(g.home)} ${g.h}</td><td>${g.favorite?esc(g.favorite)+' '+(-Math.abs(g.line)):g.line===0?'PK':'—'}</td><td class="${g.result==='Underdog covered'?'dog':g.result==='Favorite covered'?'fav':''}">${esc(g.result)}${g.upset?' · won outright':''}</td><td class="muted">${g.book?esc(g.book)+' · '+esc(g.kind):''}</td></tr>`).join('')
 return `<details class="coverrow"><summary><span class="lg">${esc(x.league)}</span><span><b class="fav">${x.favorites}</b> favorite${x.favorites===1?'':'s'} covered</span><span><b class="dog">${x.underdogs}</b> underdog${x.underdogs===1?'':'s'} covered</span>${share!=null?`<span class="bar" title="${share}% of graded spreads went to the underdog"><i style="width:${share}%"></i></span>`:''}<span class="verdict">${lean}</span><span class="muted">${x.upsets} outright dog win${x.upsets===1?'':'s'} · ${x.finals} finals${extra?' · '+extra:''}</span></summary>
 <div class="covergames"><table><thead><tr><th>Final</th><th>Favorite · close</th><th>Against the spread</th><th>Line source</th></tr></thead><tbody>${games}</tbody></table></div></details>`
}
function showCovers(){
 const el=$('#covers');if(!el)return
 const date=dateShift(day,-1)
 if(date>=today()){el.innerHTML='';el.hidden=true;return}
 el.hidden=false
 const data=coverData.get(date)
 if(!data){loadCovers(date)}
 const head=`<div class="coverhead"><h2>${I('chart',16)} Against the spread · ${displayDay(date)}</h2><span class="muted">Closing lines as carried by ESPN on each final · research context, not a signal</span></div>`
 if(!data||data==='loading'){el.innerHTML=head+'<p class="muted">Checking yesterday’s finals…</p>';return}
 if(data==='failed'){el.innerHTML=head+'<p class="muted">Yesterday’s finals are unavailable right now.</p>';return}
 const rows=data.leagues.filter(x=>(league===labels[0]||x.league===league)&&(x.error||x.finals>0))
 el.innerHTML=head+(rows.length?rows.map(coverLine).join(''):'<p class="muted">No finals for this sport on that date.</p>')+`<p class="muted">Read ${minutes(data.readAt)} ET. A game ESPN shows without a line, or whose line disagrees with ESPN’s favorite flag, is counted but not graded.</p>`
}
const status=(s)=>`<span class="badge ${s.toLowerCase()}">${I(s==='Watch'?'watch':s==='Pass'?'pass':'dash',15)}${s}</span>`
const star=(g)=>`<button aria-label="${saved(g)?'Unsave':'Save'} ${esc(g.away)} at ${esc(g.home)}" aria-pressed="${saved(g)}" class="square favorite ${saved(g)?'lit':''}" data-a="save" data-id="${esc(g.id)}">${I('star',19,saved(g))}</button>`
function mainQuote(g){
 const quotes=g.quotes.filter(x=>market==='All markets'||kind(x[0])===market)
 return quotes.find(q=>q[0]===g.play&&q[1]===g.book&&q[2]===g.odds)||quotes.find(q=>q[0]===g.play)||quotes.find(q=>kind(q[0])==='Spread'&&q[0].endsWith('5')&&g.league!=='NHL')||quotes[0]||[]
}
function row(g){
 const [play,book,odds]=mainQuote(g)
 const label=side=>(g[side+'Abbr']||(['NHL','NBA'].includes(g.league)&&g.archived?g.id.split('-')[side==='away'?0:1].toUpperCase():codeName(g[side])))
 const teamPlay=play?.replace(g.away+' ',label('away')+' ').replace(g.home+' ',label('home')+' ')
 const time=minutes(g.start).split(' ')
 return `<div class="row ${selection===g.id?'chosen':''}"><button data-a="select" aria-pressed="${selection===g.id}" data-id="${esc(g.id)}" class="rowinner">
 <span class="timing"><span class="lg">${g.league}</span><span>${view==='Saved'?short(g.start):time.join(' ')}</span>${view==='Saved'?'<small>'+time.join(' ')+'</small>':''}</span>
 <span class="teams">${['away','home'].map(side=>`<span>${logo(g,side)}<span>${esc(g[side])}</span>${g.state&&g.state!=='pre'&&g[side==='away'?'a':'h']!=null?'<b>'+g[side==='away'?'a':'h']+'</b>':''}</span>`).join('')}</span>
 <span class="offer">${play?`<b>${esc(teamPlay)}</b><span>${money(odds)}</span>`:'<span>No quote</span>'}</span><span class="decision">${status(g.status)}</span></button>${star(g)}</div>`
}
function empty(title,msg,a,name){return `<div class="empty">${I(a==='clear'?'search':'star',32)}<h2>${title}</h2><p>${msg}</p><button class="button" data-a="${a}" data-val="Board">${name}</button></div>`}
function board(){
 const all=filtered('All'),list=filtered()
 if(!list.some(g=>g.id===selection)){selection=list[0]?.id;mob=false;focus=false}
 const selected=getGame(),emptySaved=view==='Saved'&&!savedGames().length
 const filters=['All','Watch','Pass','Unrated'].map(t=>`<button class="${filter===t?'current':''}" data-a="filter" data-val="${t}">${t==='All'?'All games':t}<span>${t==='All'?all.length:all.filter(x=>x.status===t).length}</span></button>`).join('')
 const emptyMsg=emptySaved?empty('No saved matchups yet','Star a game on the board to keep its research and prices here.','nav','Explore the board'):empty('No matching games','Choose another sport, market or status to see more games.','clear','Clear filters')
 $('#workspace').className=(mob?'mobileon ':'')+(focus?'expanded ':'')+(!selected?'nodetail':'')
 $('#workspace').innerHTML=`<div class="panel slate"><div class="tabs">${filters}</div>
 ${list.length?`<div class="colhead"><div><button data-a="sort">Time</button><span>Matchup</span><span>${market==='All markets'?'Line':market}</span><span>Status</span></div></div><div id="gamelist">${list.map(row).join('')}</div>`:emptyMsg}</div>${selected?'<aside class="panel" id="detail"></aside>':''}`
 if(selected)detail(selected)
}
function selectGame(id){
 selection=id;mob=true
 const pane=$('#workspace')
 pane.classList.add('mobileon')
 document.querySelectorAll('.rowinner').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.id===id);b.closest('.row').classList.toggle('chosen',b.dataset.id===id)})
 detail(getGame());$('#detail').scrollTop=0
 if(matchMedia('(max-width:960px)').matches)$('#detail').querySelector('button').focus()
}
function teamTitle(g,side){
 const rec=g.stats.find(x=>x[0].includes('record')||x[0]==='Season'||x[0].includes('draws'))
 const r=rec?.[side==='away'?1:2]
 return `<div class="team">${logo(g,side,true)}<strong>${esc(g[side])}</strong>${r?'<span>'+esc(r)+'</span>':''}</div>`
}
function disclosure(title,icon,content,open=false){return `<details ${open?'open':''}><summary>${I(icon)}${esc(title)}${I('down',16)}</summary><div class="body">${content}</div></details>`}
function compare(g,stats){
 if(!stats.length)return '<p>Team averages were missing. Load recent games below to check the available history.</p>'
 return `<div class="compared"><div class="key"><span><i></i>${esc(g.away)}</span><span>${esc(g.home)}<i></i></span></div>${stats.map(([n,a,b,dir])=>{
 const numeric=Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b>=0
 const adv=dir==='none'||!numeric||a===b?0:((dir==='low'?a<b:a>b)?1:2)
 const width=x=>Math.max(a,b)?(x*100/Math.max(a,b)).toFixed(1):0
 return `<div class="stat"><div><b class="${adv===1?'em1':''}">${esc(a??'—')}</b><span>${esc(n)}</span><b class="${adv===2?'em2':''}">${esc(b??'—')}</b></div>${numeric?`<div class="tracks"><i><u style="width:${width(a)}%"></u></i><i><u style="width:${width(b)}%"></u></i></div>`:''}</div>`}).join('')}</div>`
}
function quotes(g,rows=g.quotes){
 return rows.length?`<div class="tablebox"><table><thead><tr><th>Selection</th><th>Book</th><th>Odds</th><th>Break-even</th><th>No vig</th></tr></thead><tbody>${rows.map(q=>`<tr><td>${esc(q[0])}</td><td>${esc(q[1])}<small>${esc(q[3])}</small></td><td>${money(q[2])}</td><td>${/exchange/i.test(q[1])?'—':pct(1/decimal(q[2]))}</td><td>${pct(normalized(rows,g,q)?.p)}</td></tr>`).join('')}</tbody></table></div><p class="muted">No vig uses every outcome at the same book, line and observation. Incomplete markets and exchanges with unknown fees stay blank.</p>`:'<p>No price available for this matchup.</p>'
}
function moves(g){
 const sets=[...new Set(g.moves.map(r=>r[0]))]
 return sets.map(n=>{
 const list=g.moves.filter(x=>x[0]===n);const a=list[0],b=list.at(-1)
 if(list.length<2)return ''
 const show=num=>/total/i.test(n)?num:money(num)
 return `<div class="movement"><b>${esc(n)}</b><div><strong>${show(a[2])}</strong><span></span><strong>${show(b[2])}</strong></div><div><small>${esc(a[1])}</small><small>${esc(b[1])}</small></div></div>`}).join('')
}
function detail(g){
 if(!g)return
 const [play,book,price]=mainQuote(g)
 const watch=g.status==='Watch', extra=g.espnPrice?null:g.extra, picked=watch?g.play:play, odds=watch?g.odds:price
 const com=g.stats.filter(q=>!q[0].includes('record')&&q[0]!=='Season'&&!q[0].includes('draws'))
 
 const note=x=>`<p><strong>${esc(x[0])}</strong>${esc(x[1])}</p>`
 const trans=g.id==='uva-clem'?'#163961':color[g.away]||'#245683'
 const orange=color[g.home]||'#7e4836'
 const final=g.state==='post',now=g.state==='in',locked=Date.parse(g.start)<=Date.now()||final||now||g.notes.some(x=>x[0]==='Schedule alert')
 $('#detail').innerHTML=`<div class="detailtop"><button class="back" data-a="back">${I('left')} Board</button><div class="withicon">${I(ball(g.league),17)}${g.league}<span>·</span>${short(g.start)}<span>·</span>${minutes(g.start)} ET</div><div class="right">${star(g)}${btn(focus?'collapse':'expand',focus?'Return to board':'Expand report',focus?'x':'expand')}</div></div>
 <div class="match ${ball(g.league)}" style="--first:${trans};--second:${orange}">
 <div class="court"></div>${teamTitle(g,'away')}<div class="versus">${final?'FT':now?'LIVE':'VS'}</div>${teamTitle(g,'home')}</div>
 <div class="linecard"> <div><div class="eyebrow">${watch?'Selection':g.cbb?'Market line':g.espnPrice?'ESPN quote':'Market sample'}</div><strong>${esc(picked||'No line')}</strong></div><div><div class="eyebrow">${watch?'Listed':'Odds'}</div><strong>${money(odds)}</strong></div>
 <div><div class="eyebrow">${watch?g.archived||!result(g)?.forecast?'Target':'Min. price':'Break-even'}</div><strong class="${watch?'mint':''}">${watch?money(g.target):valid(odds)?pct(1/decimal(odds)):'—'}</strong></div>${status(g.status)}</div>
 ${g.cbb?projection(g):''}
 <div class="summary"><div class="withicon"><span class="mint">${I('file',18)}</span><h2>${watch?'Why it’s on watch':g.status==='Pass'?'Why it’s a pass':'What we know'}</h2></div>
 ${g.cbb?'':modelBar(g,picked,odds)}<p>${esc(g.why||'This matchup needs a full review.')}</p>
 ${g.trigger?`<div class="next">${I('target',18)}<div><b>${watch?'What to watch':g.cbb?'Decision':'Next check'}</b> ${esc(g.trigger)}</div></div>`:''}
 <div class="pair"><button data-a="check" class="button primary">${I('calc',17)}Check price</button><button data-a="pick" class="button" ${locked?'disabled':''}>${I(locked?'clock':'plus',17)}${locked?'Entry locked':'Log paper pick'}</button></div></div>
 ${g.cbb?disclosure('Three models vs. prices','target',priceCompare(g)):''}
 ${disclosure('Team comparison','chart',compare(g,com)+'<p class="muted">Bars show relative amounts. Color highlights the better number where a direction is clear. Lower points or goals allowed is better.</p>',com.length>0)}
 ${disclosure('Risks & team news','alert',`<div class="notes">${g.risk?note(['Main risk',g.risk]):''}${g.notes.map(note).join('')}</div>${g.cbb?availabilityText(g):''}<div id="injuryRead"></div>`,false)}
 ${disclosure('Lines & book prices','trend',moves(g)+(g.id==='uva-clem'?'<p>The spread moved one point toward Clemson. The total has only one reading.</p>':'')+quotes(g)+(extra?`<h3>Separate ESPN snapshot</h3><p>DraftKings · Dec 29 · Quote time unavailable. These prices are separate from the archived run.</p>${moves(extra)}${quotes(extra)}${link('ESPN game page',extra.espnUrl)}`:''),false)}
 ${disclosure('Opponents, travel & model','list','<div id="history"></div>',!com.length)}
 ${g.models.length?disclosure('Public forecasts','target',`<p>Each forecast belongs to the outcome shown. None is a verified house probability.</p>${g.models.map(([n,s,p])=>`<div class="spread"><span>${esc(n)} · ${esc(s)}</span><b>${p}%</b></div>`).join('')}`):''}
 ${disclosure('Sources & coverage','book',`<div class="notes">${g.venue?note(['Venue',g.venue]):''}${note(['Source',g.archived?'Dec 29, 2026 at 7:12 AM ET. Archived quotes may have been collected earlier.':'ESPN read '+short(g.readAt)+' at '+minutes(g.readAt)+' ET. Book update times are unavailable.'])}</div><div class="links">${[...g.links,...(g.archived?[['Original research run',source]]:[]),...(extra?[['ESPN',extra.espnUrl]]:[])].map(q=>link(...q)).join('')}</div>`)}
 <div class="endnote">${g.archived?'Archived research':'Scoreboard research'} · Prices may have changed</div>`
 showHistory(g);showInjuries(g)
 if(!g.cbb&&!g.archived&&g.eventId&&g.state==='pre'&&!injuries.has(g.eventId))checkNews(g)
 if(g.archived&&g.id==='uva-clem'&&!result(g)&&!g.scheduleFetched){g.scheduleFetched=true;loadTeam(g)}
 
}


const histKey=g=>g.league+et(g.start)
function result(g){return tabCache.get(g.id)}
function findTeam(name,games){
 const teams=[...new Set(games.flatMap(x=>[x.home,x.away]))]
 if(teams.includes(name))return name
 const matches=teams.filter(t=>t.startsWith(name+' '))
 return matches.length===1?matches[0]:name
}
function applyHistory(g,games){
 const a=findTeam(g.away,games),h=findTeam(g.home,games)
 if(g.lat==null)Object.assign(g,locate(g)||{})
 const res=analyze(games,a,h,g.start,g.league,g.neutral||!!g.extra?.neutral||/neutral/i.test(g.venue))
 tabCache.set(g.id,res)
 if(!g.archived&&g.state==='pre'&&Date.parse(g.start)>Date.now()&&res.forecast){
    const opportunities=g.quotes.filter(q=>kind(q[0])==='Moneyline'&&normalized(g.quotes,g,q)&&q[0]!=='Draw').map(q=>{
       const p=q[0]===g.away+' ML'?res.forecast.p:1-res.forecast.p
       return {q,p,...evaluate(q[2],p,0,.05)}
    }).sort((a,b)=>b.low-a.low)
    const top=opportunities[0],v=res.validation
    if(top){
     g.play=top.q[0];g.odds=top.q[2];g.book=top.q[1];g.target=threshold(top.p-.05)
     g.why=`The experimental model gives ${g.play} ${pct(top.p)}. The listed price needs ${pct(top.breakeven)} to break even. Reducing the estimate by five percentage points gives ${signedPct(top.low)} expected return before fees.`
     const good=v&&v.n>=50&&v.brier<v.baseline
     const eligible=good&&top.low>0&&g.target!==null&&!g.notes.some(x=>x[0]==='Schedule alert')
     g.status=eligible?'Watch':'Pass'
     g.trigger=eligible?'Recheck the price at the book, confirm lineups and compare another source. The model has no demonstrated betting return.':!good?'The model needs 50 prior forecasts and a lower Brier score than its baseline before it can flag a game.':'The five-point stress test erased the edge. A better price would be needed.'
    }
 }
}
function showHistory(g){
 const area=$('#history');if(!area)return
 if(g.cbb){area.innerHTML=recentC(g);return}
 const hist=history.get(histKey(g)),data=result(g)
 const load=`<button data-a="history" class="button" ${hist==='loading'?'disabled':''}>${I('refresh',16)} ${hist==='loading'?'Checking history…':'Load recent games'}</button>`
 if(!data){area.innerHTML=`<p>${hist==='failed'?'ESPN did not return usable finals. No model or schedule strength is available.':'Check earlier results for opponent strength, rest, travel and recent form. Prices and injury notes stay separate.'}</p>${load}${teamButton(g)}`;return}
 const a=data.away,b=data.home
 const metric=(label,key,d=1,dir='high')=>[label,...[a,b].map(t=>Number.isFinite(t[key])?+t[key].toFixed(d):null),dir]
 const stats=[metric('Games in sample','n',0,'none'),metric('Scored / game','pf'),metric('Allowed / game','pa',1,'low'),['Opponent win %',...[a,b].map(t=>t.sos==null?null:+(t.sos*100).toFixed(1)),'none'],metric('Full days off','rest',0,'none'),['Trip (mi)',distance(g,a.last[0]),distance(g,b.last[0]),'none']]
 area.innerHTML=`<p class="muted">${data.partial?'Team schedules · up to 15 previous finals per side. League comparisons unavailable.':(Array.isArray(hist)?hist.length:0)+' earlier finals · '+(['CFB','NFL'].includes(g.league)?90:30)+'-day window. Coverage may be partial.'}</p>${compare(g,stats)}<p class="muted">Opponent records exclude games against the team shown. Ties count half. Travel estimates use straight-line miles between host cities or reported venues, excluding unknown trips. They do not reflect actual routes. A dash means missing data.</p>
 ${[a,b].map((t,i)=>`<h3>${esc(i?g.home:g.away)} · ${t.w}W ${t.l}L${t.d?' '+t.d+'D':''}</h3>${t.last.map(l=>`<div class="spread"><small>${short(l.start)}</small><span>${l.neutral?'vs':l.atHome?'Home vs':'at'} ${esc(l.opponent)}</span><b class="${l.scored>l.allowed?'mint':''}">${l.scored}–${l.allowed}</b></div>`).join('')||'No recent finals.'}`).join('')}
 <h3>Experimental moneyline model</h3>${data.forecast?`<div class="spread">${esc(g.away)} <b>${pct(data.forecast.p)}</b></div><div class="spread">${esc(g.home)} <b>${pct(1-data.forecast.p)}</b></div><p>Estimated away margin ${sign(+data.forecast.margin.toFixed(1))}. Probabilities exclude ties. These are uncalibrated research estimates.</p>`:`<p>${soccer(g)?'Three-way soccer needs a draw model. No binary estimate is shown.':'The available results do not meet the minimum sample and schedule checks.'}</p>`}
 ${data.validation?`<p>Across ${data.validation.n} earlier league games, the model’s Brier score was ${data.validation.brier.toFixed(3)} versus ${data.validation.baseline.toFixed(3)} for the baseline. Lower is better. This tests forecast error only.</p>`:''}
 <button class="textlink" data-a="methods">Model details</button>`
}
function showInjuries(g){
 const id=g.eventId||g.extra?.eventId,area=$('#injuryRead')
 if(!area)return
 const report=injuries.get(id)
 if(!id){area.innerHTML='<p class="muted">For a new injury check, refresh the scoreboard and open the ESPN event when available.</p>';return}
 area.innerHTML=`<h3>ESPN injury report</h3>${Array.isArray(report)?report.map(([n,t])=>`<p><b>${esc(n)}</b> ${esc(t)}</p>`).join('')||'<p>No entries returned. Player availability is unconfirmed.</p>':report==='failed'?'<p>Report unavailable.</p>':''}<button class="button" data-a="injury" ${report==='loading'?'disabled':''}>${report==='loading'?'Checking…':'Check availability'}</button>`
}
async function feed(league,date,type,event=''){
 try {
  const response=await fetch('/api/feed?'+new URLSearchParams({league,date,type,event}),{signal:AbortSignal.timeout(15500)})
  if(!response.ok)throw new Error()
  const r=await response.json();if(!Array.isArray(r.items))throw new Error()
  return r.items
 }catch{
  return type==='team'?teamResults(league,event,date):type==='injuries'?getInjuries(league,event):fetchGames(league,date,type)
 }
}
async function loadHistory(g,batch=false){
 const key=histKey(g)
 if(history.get(key)==='loading')return
 history.set(key,'loading');if(view!=='Performance'&&selection===g.id)showHistory(g)
 try{
  const rows=await feed(g.league,et(g.start),'history')
  if(!rows.length)throw new Error()
  if(['NBA','NHL'].includes(g.league))for(const r of rows)if(r.lat==null)Object.assign(r,locate(r)||{})
  history.set(key,rows)
  for(const x of new Set([g,...pool.filter(x=>histKey(x)===key)]))applyHistory(x,rows)
 }catch{
   if(et(g.start)===archivedDay&&finals[g.league]) {
     history.set(key,finals[g.league])
     for(const x of new Set([g,...pool.filter(x=>histKey(x)===key)])) applyHistory(x,finals[g.league])
   } else history.set(key,'failed')
 }
 if(view!=='Performance'&&getGame()&&histKey(getGame())===key)showHistory(getGame())
 if(!batch&&!g.archived&&view==='Board')board()
}
async function dailyBoard(date){
 if(date!==today())return null
 const r=await fetch('/api/cbb',{signal:AbortSignal.timeout(48000)})
 if(!r.ok)throw Error('Daily board unavailable')
 const data=await r.json()
 if(!Array.isArray(data.items)||data.day!==date||!data.status)throw Error('Board date mismatch')
 return data
}
async function refresh(date,initial=false){
 if(busy)return
 let token=++feedSerial,oldLeague=league
 if(initial&&date===archivedDay){
   try{
    const b=await (await fetch('/college-snapshot.json')).json()
    if(token!==feedSerial)return
    if(b.day===date){coverageData=b.status;pool=[...b.items,...archive.filter(g=>g.league!=='CBB')];selection=null;lastRead=b.readAt;mode='ESPN'}
   }catch{}
 }
 busy=true;notice='Checking seven schedules for '+displayDay(date)+'…';render()
 const which=labels.slice(1)
 let daily=null
 const results=await Promise.allSettled(which.map(async l=>{
  if(l==='CBB'&&date===today()){
   try{daily=await dailyBoard(date);return daily.items}catch{
     if(coverageData&&day===date){daily={items:pool.filter(g=>g.cbb),status:{...coverageData,stale:true},readAt:lastRead};return daily.items}
   }
  }
  return feed(l,date,'slate')
 }))
 if(token!==feedSerial)return
 const slate=results.flatMap(r=>r.status==='fulfilled'?r.value:[])
 busy=false;miss=which.filter((x,i)=>results[i].status==='rejected')
 if(!slate.length&&!daily){notice=(miss.length?'No usable games returned. Unavailable feeds include '+miss.join(', ')+'.':'The feeds returned no games for this day.')+' Still showing '+displayDay(day)+'.';render();return}
 coverageData=daily?.status||null;lastRead=daily?.readAt||Date.now();mode='ESPN';day=date
 pool=slate.map(g=>g.cbb?g:({...g,readAt:Date.now(),status:'Unrated',play:'',models:[],links:g.espnUrl?[['View game on ESPN',g.espnUrl]]:[],why:g.state==='post'?'This game is final.':g.state==='in'?'This game is in progress.':g.quotes.length?'ESPN returned book prices with no quote timestamp. Verify the latest line before comparing it with a probability estimate.':'ESPN returned a matchup without a usable price.',risk:'The public feed can be delayed or incomplete. Confirm any price, injury and settlement rules at the source.',trigger:g.state==='pre'?'Check the full market, team availability and recent opponents before considering a paper pick.':''}))
 for(const item of pool)if(!item.cbb)originalWatch(item)
 if(!initial){reset();league=oldLeague;selection=null}
 if(coverageData?.shortlist){
   for(const x of [coverageData.shortlist.lean,...coverageData.shortlist.others].filter(Boolean)){
     const g=pool.find(g=>g.id===x.id)
     if(g&&!g.trigger.includes('lean. '))g.trigger=(x===coverageData.shortlist.lean?'Research lean. ':'Other lean. ')+g.trigger
   }
 }
 notice=`${pool.length} games across all sports. ${miss.length?'Unavailable leagues: '+miss.join(', ')+'. ':''}Checking prior results. Quote times are unknown.`
 render()
 let groups=[...new Set(pool.filter(g=>!g.cbb&&g.league!=='CBB').map(g=>g.league))]
 await Promise.all(groups.map(l=>loadHistory(pool.find(g=>g.league===l),true)))
 if(token!==feedSerial)return
 const c=coverageData
 notice=[miss.length?'Feeds unavailable for '+miss.join(', ')+'.':'',c?.backup?'Showing the saved CBB morning snapshot.':c?.stale?'College basketball refresh failed. Showing the previous read.':'',c?.missingDays||c?.pending||c?.unparsed?'Some CBB inputs are pending. Check coverage for details.':'',c&&!c.injurySource?'Injury source unavailable.':c?.injuryIssue?'Latest injury check failed. Showing the earlier report from '+minutes(c.injuryReadAt)+' ET.':'',!c&&pool.some(g=>g.league==='CBB')?'This schedule has no daily CBB model report. Choose Today in the calendar.':'',c&&!c.games?'The college feed has no listings for this date.':''].filter(Boolean).join(' ')
 if(view==='Board'){
 if(!$('#modal').open&&!mob&&!focus&&!query&&league!=='CBB')render()
 else {
 const status=$('.notice span');if(status)status.textContent=notice;if(!notice)status?.closest('.notice')?.remove()
 if(league!=='CBB'&&mob&&getGame())detail(getGame())
 }
 }
}
async function storage(payload){
 const key='tmc:portable:paper:1'
 if(!local){
  try{
   const response=await fetch('/api/records',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})
   const body=await response.json()
   if(!response.ok)throw new Error(body.message||'Storage unavailable')
   if(!payload){if(!Array.isArray(body))throw new Error('Invalid ledger response');records=body;return}
   await storage();return
  }catch(error){
    if(payload||records.length)throw error
    local=true
  }
 }
 let list
 try{list=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(list))list=[]}catch{list=records.slice()}
 if(payload){
   const {action,id,data}=payload
   if(action==='grade'){let row=list.find(x=>x.id===id);if(!row||row.data.status!=='Open'||Date.parse(row.data.start)>Date.now())throw Error('Cannot grade this pick.');Object.assign(row.data,data,{graded:new Date().toISOString()})}
   else {
    if(action==='pick'&&(list.find(x=>x.id===id)||Date.parse(data.start)<=Date.now()))throw Error('Already logged or started.')
    list=list.filter(x=>x.id!==id)
    if(action!=='unsave')list.unshift({id,kind:action==='save'?'saved':'pick',data,stamp:new Date().toISOString()})
   }
   try{localStorage.setItem(key,JSON.stringify(list))}catch{toast('Browser storage unavailable. Saved for this session only.')}
 }
 records=list
}
function modal(title,html,cls=''){
 let d=$('#modal');d.className=cls
 d.innerHTML=`<div class="modaltop"><h2>${title}</h2>${btn('close','Close dialog','x')}</div><div class="modalbody">${html}</div>`
 if(!d.open)d.showModal()
 d.scrollTop=0
}
const field=(name,label,placeholder='',value='',props='')=>`<label>${esc(label)}<input name="${name}" placeholder="${esc(placeholder)}" value="${esc(value)}" ${props}></label>`
const numberField=(name,label,value,placeholder,props='')=>field(name,label,placeholder,value,'type="number" step="any" '+props)
let activeGame=null
function priceForm(g,log=false){
 activeGame=g
 const [label,book,price]=g?mainQuote(g):[]
 const p=forecastP(g,label)
 modal(log?'Log a paper pick':g?'Check price':'Odds calculator',`<form id="priceform" data-log="${log}">
 ${g?`<b>${esc(g.away)} at ${esc(g.home)}</b><p>${displayDay(et(g.start))} · ${minutes(g.start)} ET</p>
 <label>Reference quote<select id="quote"><option value="-1">Custom selection</option>${g.quotes.map(([q,b,o],i)=>`<option value="${i}" ${q===label&&b===book&&o===price?'selected':''}>${esc(q)} · ${money(o)} · ${esc(b)}</option>`).join('')}</select></label>`:''}
 <div class="formgrid">
 ${g?field('play','Selection','Team, market and line',label||'','maxlength="110" required')+field('book','Book or exchange','e.g. DraftKings',book&&!/unnamed/i.test(book)?book:'','maxlength="60" '+(log?'required':'')):''}
 ${numberField('odds','American odds',price??(g?'':-110),'-110','required')}
 ${numberField('p','Win probability %',p??'','Your estimate','min="0.01" max="99.99"')}
 ${numberField('buffer','Stress test ± points',5,'5','min="0" max="100" required')}
 ${numberField('fee','Fee on winnings %',0,'0','min="0" max="99" required')}
 ${log?numberField('units','Paper units',1,'1','min="0.01" max="100" required')+field('reason','Reason (optional)','Identify your thesis','','maxlength="240"'):''}</div>
 <div id="math"></div><p class="muted" id="probnote">${p!=null?'Experimental estimate conditional on no push. Verify all inputs before logging.':'Use a probability for this exact selection, conditional on no push. Public forecasts are never filled in automatically.'}</p>
 ${log?`<label class="confirm"><input type="checkbox" name="verified" required>I checked the exact book, line, price and fees. This locks a simulated entry.</label><button class="button primary wide">Save paper pick</button>`:g&&Date.parse(g.start)>Date.now()&&!['post','in'].includes(g.state)&&!g.notes.some(x=>x[0]==='Schedule alert')?'<button type="button" class="button wide" data-a="tolog">Log this as a paper pick</button>':''}
 <div class="error" role="alert"></div></form>`)
 calc()
}
function forecastP(g,selection){
 if(g?.cbb){
   const q=g.cbb.offers.find(x=>x.play===selection)
   return q?+(q.p*100).toFixed(2):null
 }
 const forecast=g&&result(g)?.forecast
 if(!forecast)return null
 if(selection===g.away+' ML')return +(100*forecast.p).toFixed(2)
 if(selection===g.home+' ML')return +(100*(1-forecast.p)).toFixed(2)
 return null
}
const numeric=x=>x===''?NaN:Number(x)
function calc(){
 const f=$('#priceform'),v=Object.fromEntries(new FormData(f)),o=numeric(v.odds),p=numeric(v.p)/100,b=numeric(v.buffer)/100,fee=numeric(v.fee)/100
 const dec=decimal(o,fee),val=evaluate(o,p,fee,b)
 $('#math').innerHTML=dec?`<div class="micro"><div><small>Break-even</small><b>${pct(1/dec,2)}</b></div><div><small>Net decimal</small><b>${dec.toFixed(3)}</b></div><div><small>Expected return</small><b class="${val?.ev>0?'mint':val?'loss':''}">${signedPct(val?.ev,2)}</b></div></div>
 ${val?`<p>Edge ${sign(+(val.edge*100).toFixed(2))} pts · Stress range ${signedPct(val.low)} to ${signedPct(val.high)}.</p><p>${val.low>0?'Still positive in this scenario. Verify your probability independently.':val.ev>0?'A weaker estimate removes the apparent edge.':'The estimate does not clear the price.'} This tests sensitivity to assumptions.</p>`:'<p>Add a win estimate to test expected return.</p>'}`:'<p>Use whole American odds of −100 or below, or +100 or above. Check fees.</p>'
 return {v,o,p,b,fee,dec}
}
function summaryView(title,text){modal(title,`<div class="explain">${text}</div>`)}
function methods(){summaryView('How to read the board',`${methodText}<h3>Start with the status</h3><p><b>Watch</b> means a condition still needs checking. <b>Pass</b> means the review found a blocker. <b>Unrated</b> means there was too little evidence. A displayed line is an example from the price list. No game on the imported run qualified.</p>
<h3>Two independent views</h3><p>The Dec 29 snapshot preserves the original watch and pass decisions. Refresh fetches new ESPN games for the selected day. The daily CBB model replaces the old research flags. Other original watch conditions are rechecked only against a matching matchup and start time. A price match alone does not qualify a pick. To return to the snapshot, use the calendar.</p>
<h3>What gets compared</h3><p>Break-even is one divided by net decimal odds. Expected return equals your estimated win probability times net decimal odds, minus one. For ties that refund the stake, use probabilities conditional on a decision. The calculator assumes a fee on net winnings. It does not model order book depth or per-contract fees.</p>
<p>To remove the margin, we divide each implied probability by the sum for the same market. All sides must match by book, time and line. Soccer requires a draw. A spread forecast is never evaluated against a moneyline.</p>
<h3>Other leagues · experimental win model</h3><p>For leagues outside CBB, the model uses up to 1,000 available finals over 30 days, or 90 for football. It fits team strengths and a home advantage to scoring margins, with ridge penalties of 5 and 20 respectively. It needs 30 earlier games, five per team and a connected schedule. It excludes same-day starts and the previous eight hours.</p>
<p>A logistic distribution scaled by earlier forecast errors gives a win probability excluding ties. Soccer, player props, totals and spreads are outside this model. Injuries, rest and travel require separate review. The model can miss roster changes and differences in schedule quality.</p>
<h3>Watch conditions for other leagues</h3><p>For pregame moneylines with both sides, the model must beat the historical away-win baseline on Brier score across at least 50 earlier decisions. A five-point drop in the win estimate must still leave positive expected return before fees. Min. price is the first whole American quote that stays positive after the five-point reduction, before fees. These screening choices are provisional. A watch flag always requires a price and lineup check.</p>
<h3>Measuring performance</h3><p>Brier score is the mean squared probability error. Lower is better. The baseline uses the previous away-win rate with one added win and loss, or 50% at a neutral venue. Walk-forward accuracy cannot establish betting returns. Use the ledger to check profit, drawdown and same-line closing prices over many future games.</p>
<div class="links">${link('Calibration study','https://arxiv.org/abs/2303.06021')}${link('Margin calculation','https://www.pinnacle.com/betting-resources/en/betting-tools/margin-calculator')}</div>`)}
function sources(){summaryView('Data & coverage',`<h3>${mode==='Archive'?'Dec 29, 2026 · 7:12 AM ET':'ESPN · '+displayDay(day)}</h3>
<p>${pool.length} games listed. ${pool.filter(g=>g.quotes.length).length} have at least one displayed price. ${pool.filter(g=>g.status==='Unrated').length} are unrated.</p>
${labels.slice(1).map(l=>`<div class="spread"><b>${l}</b><span>${mode!=='Archive'&&miss.includes(l)?'Feed unavailable':pool.filter(g=>g.league===l&&g.quotes.length).length+' priced / '+pool.filter(g=>g.league===l).length+' listed'}</span></div>`).join('')}
<h3>Archived research</h3><p>The original shows 45 individual matchups. Two soccer games use supplemental ESPN prices, labeled in their reports. The original had six matchup briefs, two watch conditions, eleven passes and zero qualified plays. Some odds are from Dec 27 or 28. Public estimates and injury reports reflect the source at that time. The original 35 runs and research scheduler are not connected.</p>
<p>Six matchups have separate ESPN snapshots with opening and listed prices. No exact sportsbook timestamp was available. Other days use ESPN’s public schedules and prices where offered, which can be delayed, missing or incomplete. Refresh checks the selected day on demand.</p>
<p>Your saved games retain the prices and notes you starred. Paper picks are tracked independently. ${local?'Portable mode saves entries in this browser.':'Your private account stores the ledger and saved games.'}</p>
<div class="links">${link('Original dashboard',source)}${link('ESPN scoreboard','https://www.espn.com/')}</div>`)}


function drawCurve(r){
 if(!r.risk)return '<div class="blank">Your chart begins with your first graded pick.</div>'
 let v=r.curve,lo=Math.min(...v,0),hi=Math.max(...v,0)
 const x=i=>20+640*i/(v.length-1),y=n=>25+115*(hi-n)/((hi-lo)||1)
 const path=v.map((n,i)=>(i?'L':'M')+x(i)+' '+y(n)).join(' ')
 return `<svg viewBox="0 0 680 172" class="plot" role="img" aria-label="Cumulative simulated units ${v.map(n=>n.toFixed(2)).join(', ')}"><defs><linearGradient id="fill" x2="0%" y2="100%"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".02"/></linearGradient></defs>${[25,82,140].map(n=>`<path d="M20 ${n}H660" stroke="#303840" stroke-dasharray="4 5"/>`).join('')}<path d="${path} L660 154 H20Z" fill="url(#fill)"/><path d="${path}" fill="none" stroke="currentColor" stroke-width="3"/>${v.map((n,i)=>`<circle cx="${x(i)}" cy="${y(n)}" r="4.5" fill="currentColor" stroke="#13201f" stroke-width="2"><title>${i} · ${n.toFixed(2)}u</title></circle>`).join('')}</svg>`
}
const units=n=>(n>0?'+':'')+n.toFixed(2)+'u'
function ledgerRows(){return [...(ledgerTab!=='My picks'?prior:[]),...(ledgerTab!=='Imported'?records.filter(r=>r.kind==='pick'):[])].filter(r=>ledgerLeague==='All sports'||r.data.league===ledgerLeague)}
function performanceView(){
 const switcher=`<div class="ledgernav reportnav">${['CBB tests','Paper ledger'].map(v=>`<button class="${perf===v?'active':''}" data-a="perftab" data-val="${v}">${v}</button>`).join('')}</div>`
 if(perf==='CBB tests'){
   $('#main').innerHTML=`<section class="titlebar"><div class="heading"><h1>Performance</h1></div></section>${switcher}${benchView(period)}`
   return
 }
 const logs=ledgerRows(),r=report(logs),priorN=logs.filter(x=>prior.includes(x)).length
 const kpi=(n,v,sub)=>`<div class="metric"><small>${n}</small><strong>${v}</strong><span>${sub}</span></div>`
 $('#main').innerHTML=`<section class="titlebar"><div class="heading"><h1>Performance</h1><span class="stamp">Paper ledger</span></div><div class="datebar"><select id="ledgerLeague" aria-label="Filter sport">${options(labels,ledgerLeague)}</select><button class="button" data-a="export">${I('file',16)}Export CSV</button></div></section>
 ${switcher}<div class="ledgernav">${['All','My picks','Imported'].map(x=>`<button class="${ledgerTab===x?'active':''}" data-a="ledgerTab" data-val="${x}">${x}</button>`).join('')}</div>
 <div class="metrics panel">${kpi('Net units',units(r.net),r.risk.toFixed(2)+'u graded stake')}${kpi('Return on stake',pct(r.roi),r.w+r.l+r.push+' graded · '+r.open+' open')}${kpi('Record',r.w+'–'+r.l+'–'+r.push,'Wins · losses · pushes')}${kpi('Max drawdown',r.dd.toFixed(2)+'u','Peak to trough')}</div>
 <div class="perfgrid"><div class="panel performance"><h2>Cumulative units</h2>${drawCurve(r)}<p>${priorN?'Includes two simulated picks from the original ledger. The small sample cannot establish a profitable strategy.':'Stake-weighted results. Pushes return the stake. Voids and open entries are excluded.'}</p></div><div class="panel performance"><h2>Price & forecast quality</h2>
 <div class="spread"><span>Closing price value · ${r.nc} pairs</span><b>${signedPct(r.clv)}</b></div><div class="spread"><span>Brier score · ${r.n} forecasts</span><b>${r.brier?.toFixed(3)??'—'}</b></div><p>Price value compares net decimal entry odds to closing odds on the same line. A positive value means you took a better price. Brier measures probability error. Lower is better.</p></div></div>
 <div class="panel performance"><h2>Paper picks</h2>${logs.length?`<div class="tablebox"><table><thead><tr><th>Logged ET</th><th>Matchup</th><th>Selection</th><th>Book</th><th>Odds</th><th>Est.</th><th>Stake</th><th>Result</th><th>Net</th></tr></thead><tbody>${logs.sort((a,b)=>b.stamp.localeCompare(a.stamp)).map(({id,data:d,stamp})=>`<tr><td>${short(stamp)} · ${minutes(stamp)}<small>${d.league} · ${id.startsWith('pick:')?'My pick':'Imported'}</small></td><td>${esc(d.away)} at ${esc(d.home)}</td><td>${esc(d.play)}<small>${esc(d.reason)}</small></td><td>${esc(d.book)}</td><td>${money(d.odds)}${d.close?'<small>Close '+money(d.close)+'</small>':''}</td><td>${pct(d.p)}</td><td>${d.units}u</td><td>${d.status==='Open'?(Date.parse(d.start)>Date.now()?'Open':`<button class="button" data-a="grade" data-id="${esc(id)}">Grade</button>`):d.status}</td><td class="${profit(d)>0?'mint':profit(d)<0?'loss':''}">${d.status==='Open'?'—':units(profit(d))}</td></tr>`).join('')}</tbody></table></div>`:'<p>Log a paper pick from a matchup before the game starts. Grade it here after the result is final.</p>'}</div>
 <div class="panel performance"><h2>Model check · archived leagues</h2><p>Nov 29 to Dec 28, 2026 · A rolling test on available finals, separate from your paper picks. Each day uses only earlier results. Lower Brier scores are better.</p>
 <div class="tablebox"><table><thead><tr><th>League</th><th>Finals</th><th>Tested</th><th>Model Brier</th><th>Baseline</th><th>Result</th></tr></thead><tbody>${['NBA','NHL'].map(l=>{
 const v=result(archive.find(x=>x.league===l))?.validation
 return v?`<tr><td>${l}</td><td>${finals[l].length}</td><td>${v.n}</td><td>${v.brier.toFixed(3)}</td><td>${v.baseline.toFixed(3)}</td><td class="${v.brier<v.baseline?'mint':'amber'}">${v.brier<v.baseline?'Lower error':'Baseline better'}</td></tr>`:''}).join('')}</tbody></table></div><p>Earlier games build team ratings before forecasts become eligible. Historical sportsbook prices are missing, so this test cannot measure return.</p><div class="links">${link('NBA schedule',historySources[0])}${link('NHL schedule',historySources[1])}<button data-a="methods" class="textlink">Model details</button></div></div>`
}
function download(){
 const list=ledgerRows(),fields=['league','start','away','home','play','book','odds','fee','units','p','reason','status','graded','close']
 const protect=x=>'"'+String(typeof x==='string'&&/^[\s=+\-@]/.test(x)?"'"+x:x??'').replaceAll('"','""')+'"'
 const csv=[['logged_at','origin',...fields,'profit_units'],...list.map(r=>[r.stamp,prior.includes(r)?'Imported':'Personal',...fields.map(k=>r.data[k]),r.data.status==='Open'?'':+profit(r.data).toFixed(4)])].map(row=>row.map(protect).join(',')).join('\r\n')
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='TooManyCooks-PaperLedger.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function dateForm(){
 modal('Select a slate',`<form id="dateform"><label>Game date · Eastern time<input name="date" value="${day}" required type="date"></label><button class="button primary wide">Load ESPN schedule</button></form><div class="pair"><button class="button" data-a="today">Today</button><button class="button" data-a="tomorrow">Tomorrow</button></div><h3>Saved research</h3><button class="button wide" data-a="archive">Snapshot · Dec 29, 2026 · 7:12 AM ET</button><p class="muted">Scoreboard refreshes load available odds and previous results. The original snapshot stays available here.</p>`)
}
function settings(){
 modal('Filter & sort',`<form id="filters"><label>Market<select name="market">${options(['All markets','Moneyline','Spread','Total'],market)}</select></label><label>Sort games by<select name="sort">${options(['Priority','Start time','Sport'],order)}</select></label><p class="muted">Priority puts watch conditions first, followed by passes and unreviewed games. Within each group, games are ordered by start time.</p><div class="pair"><button type="button" class="button" data-a="clear">Reset all</button><button class="button primary">Apply filters</button></div></form>`)
}
function grade(id){
 const {data:d}=records.find(x=>x.id===id)
 modal('Grade paper pick',`<form id="gradeform" data-id="${esc(id)}"><b>${esc(d.play)} · ${money(d.odds)} · ${d.units}u</b><p>${esc(d.away)} at ${esc(d.home)} · ${esc(d.book)}</p>
 <label>Final result<select name="outcome" required><option value="">Select result</option>${options(['Win','Loss','Push','Void'],'')}</select></label>${numberField('close','Closing odds for this exact line (optional)','','-110')}<label class="confirm"><input type="checkbox" required>I verified the final outcome. This grade is permanent.</label><button class="button primary wide">Settle pick</button><div class="error" role="alert"></div></form>`)
}
function close(){$('#modal').close()}
document.addEventListener('input',e=>{
 const el=e.target
 if(el.id==='query'){query=el.value;board()}
 if(el.closest('#priceform')){
  const f=el.form
  if(el.id==='quote'){
   const q=activeGame.quotes[Number(el.value)]
   f.elements.play.value=q?.[0]||'';f.elements.book.value=q&&!/unnamed/i.test(q[1])?q[1]:''
   f.elements.odds.value=q?.[2]??'';f.elements.p.value=forecastP(activeGame,q?.[0])??''
  }
  if(el.name==='play'){f.elements.p.value='';$('#quote').value=-1}
  if(el.name==='play'||el.name==='p'||el.id==='quote')$('#probnote').textContent=el.id==='quote'&&f.elements.p.value?'Experimental estimate conditional on no push. Check your assumptions.':'Use your win estimate for the exact selection, conditional on no push.'
  if(el.name==='odds'||el.name==='book'){if($('#quote'))$('#quote').value=-1}
  calc()
 }
})
document.addEventListener('change',e=>{if(e.target.id==='ledgerLeague'){ledgerLeague=e.target.value;performanceView()}})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#modal').open&&(mob||focus)){mob=focus=false;$('#workspace')?.classList.remove('mobileon','expanded')}})
document.addEventListener('submit',async e=>{
 e.preventDefault()
 const form=e.target,v=Object.fromEntries(new FormData(form))
 if(form.id==='filters'){market=v.market;order=v.sort;close();render();return}
 if(form.id==='dateform'){close();refresh(v.date);return}
 try{
 if(form.id==='priceform'){
   if(form.dataset.log!=='true')return
   const {o,p,b,fee,dec}=calc(),g=activeGame
   if(!dec||!v.book.trim()||!v.play.trim()||/unnamed|unknown/i.test(v.book)||/smarkets · exchange/i.test(v.book)&&!fee)throw Error('Enter a named book and valid odds. Check exchange fees.')
   const data={league:g.league,away:g.away,home:g.home,start:g.start,play:v.play.trim(),book:v.book.trim(),odds:o,p:v.p===''?null:p,fee,buffer:b,units:Number(v.units),reason:v.reason,status:'Open',game:g.id}
   const id='pick:'+et(g.start)+':'+g.league+':'+(g.away+' '+g.home+' '+data.play.replace(/\+/g,'plus').replace(/-/g,'minus')).normalize('NFKD').toLowerCase().replace(/[^a-z0-9.]/g,'').slice(0,144)
   await storage({action:'pick',id,data});perf='Paper ledger';toast('Paper pick locked. View it in Performance.')
 }else if(form.id==='gradeform'){
   if(v.close&&!valid(+v.close))throw Error('Enter valid American closing odds or leave blank.')
   await storage({action:'grade',id:form.dataset.id,data:{status:v.outcome,close:v.close?+v.close:null}});toast('Grade recorded.');performanceView()
 }
 close()
 }catch(err){form.querySelector('.error').textContent=err.message}
})
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-a]')
 if(!el)return
 const {a,val,id}=el.dataset
 switch(a){
 case 'others':summaryView('Other leans',listText(coverageData));break
 case 'leanrules':summaryView('How the shortlist works',leanRules);break
 case 'researchgame':{
   if(!pool.some(g=>g.id===id&&Date.parse(g.start)>Date.now())||Date.now()-Date.parse(coverageData.readAt)>1800000){close();toast('Refresh the board for an updated shortlist.');break}
   close();reset();league='CBB';selection=id;render();selectGame(id)
   $('.row.chosen')?.scrollIntoView({block:'nearest'});break}
 case 'coverage':summaryView('Research coverage',coverageText(coverageData));break
 case 'jumpnews':{const d=$('#injuryRead')?.closest('details');if(d){d.open=true;d.scrollIntoView({block:'nearest'})}break}
 case 'bench':view='Performance';perf='CBB tests';render();window.scrollTo(0,0);break
 case 'perftab':perf=val;render();break
 case 'cbbperiod':period=val;performanceView();break
 case 'nav':view=val;reset();selection=null;render();window.scrollTo(0,0);break
 case 'league':league=val;filter='All';selection=null;render();document.querySelector('.sports .active')?.scrollIntoView({inline:'nearest',block:'nearest'});break
 case 'filter':filter=val;selection=null;board();break
 case 'clear':reset();league=labels[0];close();render();break
 case 'sort':order=order==='Start time'?'Priority':'Start time';render();toast('Sorted by '+order.toLowerCase());break
 case 'settings':settings();break
 case 'select':selectGame(id);break
 case 'back':mob=false;$('#workspace').classList.remove('mobileon');$('.row.chosen button')?.focus();break
 case 'expand':case 'collapse':focus=!focus;$('#workspace').classList.toggle('expanded',focus);detail(getGame());break
 case 'save':{
    const g=rows().find(x=>x.id===id),was=saved(g)
    el.disabled=true
    try{await storage({action:was?'unsave':'save',id:savename(g),data:g});nav()
    if(view==='Saved')board()
    else document.querySelectorAll('.favorite').forEach(b=>{if(b.dataset.id===id)b.outerHTML=star(g)})
    toast(was?'Removed from Saved':'Saved '+g.away+' at '+g.home)
    }catch(err){toast(err.message);el.disabled=false}break}
 case 'ledgerTab':ledgerTab=val;performanceView();break
 case 'export':download();break
 case 'grade':grade(id);break
 case 'methods':methods();break
 case 'sources':sources();break
 case 'close':close();break
 case 'check':priceForm(getGame());break
 case 'pick':priceForm(getGame(),true);break
 case 'calculator':priceForm(null);break
 case 'tolog':{
 const form=$('#priceform'),v=Object.fromEntries(new FormData(form)),n=$('#quote').value
 priceForm(activeGame,true);$('#quote').value=n
 for(const [k,x] of Object.entries(v))$('#priceform').elements[k].value=x
 calc();break}
 case 'date':dateForm();break
 case 'prev':case 'next':refresh(dateShift(day,a==='prev'?-1:1));break
 case 'refresh':refresh(day);break
 case 'today':case 'tomorrow':close();refresh(dateShift(today(),a==='today'?0:1));break
 case 'archive':coverageData=null;feedSerial++;busy=false;pool=archive;day=archivedDay;mode='Archive';notice='';reset();close();render();break
 case 'dismiss':notice='';el.closest('.notice').remove();break
 case 'team':await loadTeam(getGame());break
 case 'history':await loadHistory(getGame());break
 case 'injury':{
 await checkNews(getGame());break}
 }
})
import {finals,sources as historySources} from './history.js'
import {locate} from './travel.js'
for(const x of Object.values(finals).flat())Object.assign(x,locate(x)||{})
for(const g of archive)if(finals[g.league]){
 Object.assign(g,locate(g)||{})
 history.set(histKey(g),finals[g.league])
 applyHistory(g,finals[g.league])
}
render()
storage().then(()=>{nav();if(view==='Board'){document.querySelectorAll('.favorite').forEach(b=>{const g=rows().find(x=>x.id===b.dataset.id);if(g)b.outerHTML=star(g)})}else render()}).catch(()=>toast('Your saved picks could not be loaded.'))
refresh(today(),true)


function teamIDs(g){
 if(g.homeId&&g.awayId)return [g.awayId,g.homeId]
 if(g.league==='CBB'&&codes.CBB[g.away]&&codes.CBB[g.home])return [codes.CBB[g.away],codes.CBB[g.home]]
 if(g.extra&&g.awayLogo&&g.homeLogo)return [g.awayLogo,g.homeLogo].map(x=>x.split('/').at(-1).split('.')[0])
}
function teamButton(g){return teamIDs(g)?' <button class="button" data-a="team">Team schedules</button>':''}
async function loadTeam(g){
 const ids=teamIDs(g)
 if(!ids)return
 const area=$('#history')
 area.innerHTML='<p>Checking prior opponents…</p>'
 const reads=await Promise.allSettled(ids.map(id=>feed(g.league,et(g.start),'team',String(id))))
 const games=reads.flatMap(r=>r.status==='fulfilled'?r.value:[])
 const a=findTeam(g.away,games),b=findTeam(g.home,games)
 const data=analyze(games,a,b,g.start,g.league,g.neutral)
 if(!data.away.n&&!data.home.n){g.scheduleFetched=false;area.innerHTML='<p>Team schedules did not return matching results from before this game.</p>'+teamButton(g);return}
 data.partial=true;data.forecast=null;data.validation=null;data.away.sos=null;data.home.sos=null
 tabCache.set(g.id,data)
 if(selection===g.id)showHistory(g)
}


function originalWatch(g) {
 if(g.state!=='pre'||Date.parse(g.start)<=Date.now())return
 const src=archive.find(item=>item.status==='Watch'&&g.league===item.league&&Date.parse(g.start)===Date.parse(item.start)&&(g.away===item.away||g.away.startsWith(item.away+' '))&&(g.home===item.home||g.home.startsWith(item.home+' ')))
 if(!src)return
 const u=src.market==='Total'
 const q=g.quotes.find(row=>u?/^Under \d+(\.\d+)?$/.test(row[0]):row[0]===g.away+' ML')
 if(!q)return
 const points=u?Number(q[0].split(' ')[1]):null, meets=(!u||points>=src.line)&&decimal(q[2])>=decimal(src.target)
 g.notes.push(['Earlier watch condition',src.trigger],['7:12 AM research',src.why])
 g.links.push(['Original watchlist',source])
 if(!g.play){
  g.play=q[0];g.odds=q[2];g.book=q[1];g.target=src.target;g.status='Watch'
  g.why=`${q[1]} lists ${q[0]} at ${money(q[2])}. The earlier threshold was ${src.play}${u?' or higher':''} at ${money(src.target)} or better. ${meets?'The price condition is met.':'The full price condition is still unmet.'}`
  g.trigger=u?'Confirm the line and both rotations. The original research had no independent probability for this total.':'Confirm the lineups and draw price. The two-way model does not cover soccer.'
  g.risk=src.risk
 }
}
function modelBar(g,play,price){
 const p=forecastP(g,play)
 if(p==null||!valid(price))return ''
 const f=result(g)?.validation
 return `<div class="edgechart"><div><span>Model · ${p.toFixed(1)}%</span><span>Break-even · ${pct(1/decimal(price))}</span></div>
 <div class="gauge"><span style="width:${p}%"></span><i style="left:${100/decimal(price)}%"></i></div><small>Experimental · ${f?.n?f.n+' tests · '+(f.brier<f.baseline?'Lower error than baseline':'Baseline performed better'):'No eligible test results'}</small></div>`
}

async function checkNews(g){
 const event=g.eventId||g.extra?.eventId
 injuries.set(event,'loading');showInjuries(g)
 try{injuries.set(event,await feed(g.league,et(g.start),'injuries',event))}catch{injuries.set(event,'failed')}
 if(getGame()?.id===g.id)showInjuries(g)
}

setInterval(()=>{
 if(!coverageData?.shortlist||view!=='Board'||league!=='CBB')return
 const a=coverageData.shortlist
 if(Date.now()-Date.parse(coverageData.readAt)>1800000||[a.lean,...a.others].some(x=>x&&Date.parse(x.start)<=Date.now())){
   coverageData.shortlist=null
   const el=$('#shortlist')
   if(el)el.innerHTML='<button data-a="refresh">Refresh for current leans ↗</button>'
 }
},30000)
