import {snapshot} from './snapshot.js'
import {espnSnapshot} from './espn-snapshot.js'
export const archivedDay='2026-12-29'
export const source='https://claude.ai/artifact/5z67PnYxRauf78Zq2ze9no'
export const archive=snapshot.map(x=>({...x,archived:true}))
const g=id=>archive.find(x=>x.id===id)
const name=(t,n)=>t+' '+(n>0?'+':'')+n
function board(id,book,time,a,h,s,sa,sh,t,o,u){
 const x=g(id)
 const entries=[[x.away+' ML',a],[x.home+' ML',h],[name(x.away,s),sa],[name(x.home,-s),sh],['Over '+t,o],['Under '+t,u]]
 for(let [selection,price] of entries)if(price!=null)x.quotes.push([selection,book,price,time])
}
const current='Dec 29 · 7:02 AM ET'
board('chi-atl','BetOnline','Dec 28 · 6:01 PM ET',159,-190,4.5,-109,-110,231.5,-110,-110)
board('chi-atl','FanDuel','Dec 28 · 6:20 PM ET',156,-186)
board('orl-cha','bet365',current,-109,-111,1.5,-115,-105,205.5,-106,-114)
g('lac-ind').quotes=[];g('mil-okc').quotes=[]
board('lac-ind','Dimers · unnamed book',current,245,-257,6.5,-104,-115,224.5,100,-104)
board('mia-dal','bet365',current,-119,-101,-1.5,-111,-109,231.5,-114,-106)
board('mia-dal','BetOnline','Dec 28 · 7:01 PM ET',-117,-101,-1.5,-109,-111,231.5,-110,-110)
board('mia-dal','FanDuel','Dec 28 · 6:20 PM ET',-116,-102)
board('mil-okc','bet365',current,450,-600,12.5,-115,-105,224.5,-111,-109)
board('sas-mem','bet365',current,-188,158,-4.5,-109,-111,217.5,-111,-109)
g('phi-sac').quotes=[['Sacramento Kings +8','Fanatics',-105,'Dec 29 · 12:31 AM ET']]
g('mil-okc').quotes.push(['Milwaukee Bucks +11.5','BetRivers',-106,'Dec 29 · 12:31 AM ET'])
g('sas-mem').quotes.push(['San Antonio Spurs ML','Caesars',-193,'Dec 29 · 12:31 AM ET'])
board('okst-clem','Circa Sports','Dec 27 · 12:30 PM ET',null,null,2.5,-110,-110,51,-110,-110)
board('hou-ore','FanDuel','Dec 28 · ~9:53 PM ET',150,-182,3.5,-106,-114,59.5,-115,-105)
board('hou-ore','Circa Sports','Dec 27 · 2:30 PM ET',null,null,3,-105,-115,61,-110,-110)
for(const [id,recA,recH,a,b,c,d,x,y] of [
 ['okst-clem','8–4','8–4',41.8,20.9,30.9,19.4],
 ['hou-ore','9–3','8–4',34.6,34.2,24.3,20.5],
 ['chi-atl','13–18','18–13',115.5,113.4,118.7,112.1,'7–8','8–7'],
 ['mia-dal','20–12','19–11',117.6,114.4,117.6,111.8,'7–7','11–5']
]){
 g(id).stats=[['Season record',recA,recH,'none'],['Points per game',a,b,'high'],['Points allowed',c,d,'low']]
 if(x)g(id).stats.push(['Away / home',x,y,'none'])
}
g('hou-ore').stats.push(['Total yards',478.3,417.3,'high'])
g('chi-atl').notes.unshift(['Availability','The Dec 28 report listed Jalen Johnson, CJ McCollum, Mouhamed Gueye and Aaron Wiggins out for Atlanta, plus Jalen Smith out for Chicago. Corey Kispert and Nic Claxton were day to day.'])
g('mia-dal').notes.unshift(['Availability','The Dec 28 report listed Kyrie Irving, P.J. Washington, Dereck Lively II, Tobi Lawal and Jett Howard out for Dallas. Miami’s availability was unconfirmed.'])
g('orl-cha').notes.push(['Model revision','Dimers moved from favoring Charlotte at 12:31 AM to favoring Orlando at 7:02 AM.'])
for(const [id,...args] of [
 ['cbj-mtl',130,-155,1.5,-205,170,5.5,-125,105],['dal-ott',120,-142,1.5,-218,180,5.5,-108,-112],
 ['nsh-tbl',150,-180,1.5,-175,145,6.5,114,-135],['det-nyr',130,-155,1.5,-198,164,5.5,-125,105],
 ['car-pit',-205,170,-1.5,124,-148,6.5,-105,-115],['sj-cgy',105,-125,1.5,-238,195,6.5,-115,-105],
 ['vgk-chi',-185,154,-1.5,130,-155,6.5,-102,-118],['stl-col',170,-205,1.5,-142,120,6.5,-115,-105],
 ['nj-uta',-115,-105,-1.5,235,-290,6.5,-108,-112],['phi-sea',-125,105,-1.5,195,-238,6.5,-105,-115],
 ['tor-ana',102,null,1.5,-238,null,6.5,-118]
]) board(id,'DraftKings','Dec 28 · 7:08 PM ET',...args)
for(let [id,rows,time] of [
 ['tamucc-hou',[['Texas A&M-CC +35.5','BetRivers',-108],['Houston -35.5','BetMGM',-105],['Over 138.5','Caesars',-110],['Under 138.5','FanDuel',-105],['Texas A&M-CC ML','FanDuel',5500],['Houston ML','FanDuel',-100000]],'6:31'],
 ['bcu-cin',[['Cincinnati -24.5','BetMGM',-105],['Bethune-Cookman +24.5','Caesars',-110],['Over 147.5','Caesars',-110],['Under 147.5','BetMGM',-105],['Bethune-Cookman ML','DraftKings',2700],['Cincinnati ML','DraftKings',-7698]],'3:31']
]) g(id).quotes=rows.map(x=>[...x,'Dec 29 · '+time+' AM ET'])
for(const [id,play,book,odds,early] of [
 ['morg-aub','Morgan State +39.5','FanDuel',-108],['valpo-brad','Bradley +5.5','DraftKings',-113],['yale-usf','San Francisco -6.5','BetMGM',-102],['uic-mur','Over 149.5','BetMGM',-105],['ilst-evan','Illinois State ML','FanDuel',-265],['col-alb','Columbia -7.5','BetRivers',106],['etam-tex','East Texas A&M +36.5','BetMGM',-105],['den-col','Over 145.5','BetMGM',-105],['drake-ins','Indiana State +3.5','BetMGM',-102],['uni-bel','Northern Iowa +5.5','FanDuel',100],['alc-van','Alcorn State +49.5','DraftKings',-109,1],['mar-msm','Over 128.5','BetRivers',112,1],['liu-fla','LIU +41.5','BetRivers',-108,1],['mvsu-bay','Mississippi Valley State +37.5','FanDuel',-102,1]
])g(id).quotes.push([play,book,odds,early?'Dec 29 · 12:01 AM ET':'Dec 29 · 6:32 AM ET'])
for(const x of archive) {
 const feed=espnSnapshot.find(f=>f.league===x.league&&f.away.startsWith(x.away)&&f.home.startsWith(x.home)&&Date.parse(f.start)===Date.parse(x.start))
 if(feed){x.extra=feed;x.awayLogo=feed.awayLogo;x.homeLogo=feed.homeLogo}
 if (x.play && !x.odds){const q=x.quotes.find(row=>row[0]===x.play);if(q){x.odds=q[2];x.book=q[1];x.quoted=q[3]}}
}
export const prior=[
 {id:'tampa',data:{start:'2026-12-27',away:'Tampa Bay Buccaneers',home:'Atlanta Falcons',odds:-102,play:'Buccaneers -3.5',units:2,book:'BetMGM',status:'Win',league:'NFL'},stamp:'2026-12-27T07:31:00-05:00'},
 {id:'titans',data:{start:'2026-12-27',away:'Tennessee Titans',home:'Las Vegas Raiders',odds:-118,play:'Over 51.5',units:1,book:'DraftKings',status:'Loss',league:'NFL'},stamp:'2026-12-27T07:31:00-05:00'}
]
g('tamucc-hou').trigger='At −108 the spread needs 51.92% to break even. The single 56% forecast is 4.08 points above that threshold. Check its accuracy and the opposing price before relying on it.'
g('uva-clem').trigger='Check a named book for Under 139.5 or higher at −110 or better. The quoted −115 needs a 53.49% win rate. No forecast for the total was supplied.'
for(const x of archive) if(x.extra&&x.quotes.length===0) {
 const f=x.extra,replace=s=>s.replace(f.away,x.away).replace(f.home,x.home)
 x.quotes=f.quotes.map(([s,b,o])=>[replace(s),b,o,'Dec 29 · ESPN · time unknown'])
 x.moves=f.moves.map(([s,t,n])=>[replace(s),t,n])
 x.notes.push(['Price source','The archived pass comes from the original research. The price table uses a separate Dec 29 ESPN snapshot. The exact quote time is unknown.'])
 x.links.push(['ESPN',f.espnUrl]);x.espnPrice=true;x.extra={eventId:f.eventId}
}
