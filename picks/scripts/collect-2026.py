"""Rebuild 2026-27 men's college basketball inputs from public ESPN data.

Python 3.10+, curl and pyarrow required. Run in a clean working directory
via python /path/to/collect.py. Files are cached locally by date and type.
Reruns reuse successful responses. Inputs are capped at Dec 28, 2026 (ET).
"""
from pathlib import Path as P
from collections import defaultdict,Counter
from zoneinfo import ZoneInfo
import datetime as dt
import json,math,re,subprocess,time
import pyarrow.parquet as pq

ET=ZoneInfo('America/New_York')
DAYS=[(dt.date(2026,11,2)+dt.timedelta(days=i)).strftime('%Y%m%d') for i in range(57)]
SCORE='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates={}&groups=50&limit=400'
HEADER='https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=basketball&league=mens-college-basketball&dates={}&groups=50&limit=300'
BOX='https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_mens_college_basketball_team_boxscores/team_box_2027.parquet'
def fetch(url,path):
 if path.exists():return
 path.parent.mkdir(parents=True,exist_ok=True)
 temp=path.with_suffix('.tmp')
 try:
  subprocess.run(['curl','-fsSL','--compressed','--max-time','45','-o',str(temp),url],check=True)
  if path.suffix=='.json':json.loads(temp.read_bytes())
  else:pq.read_schema(temp)
  temp.replace(path)
  time.sleep(.15)
 finally:temp.unlink(missing_ok=True)
def collect():
 for day in DAYS:
  fetch(SCORE.format(day),P('daily',day+'.json'))
  fetch(HEADER.format(day),P('header',day+'.json'))
 fetch(BOX,P('team_box_2027.parquet'))
def numeric(v):
 if v is None:return None
 val=str(v).strip().replace('−','-')
 if re.fullmatch(r'[+-]?\d+(?:\.\d+)?',val):
  n=float(val)
  if math.isfinite(n):return int(n) if n==int(n) else n
 return None
def price(p):
 if isinstance(p,str) and p.upper() in ('EVEN','EV','EVENS'):return 100
 val=numeric(p)
 if val is not None and abs(val)>=100 and isinstance(val,int):return val
 return None
def line(p):
 if p is None:return None
 if str(p).lower() in ('pk','pick',"pick'em"):return 0
 return numeric(re.sub('^[ou]','',str(p).strip().lower()))
def pair(p,market,stage):
 sides=['over','under'] if market=='total' else ['home','away']
 first,second=[((p.get(market) or {}).get(s) or {}).get(stage) or {} for s in sides]
 p1,p2=price(first.get('odds')),price(second.get('odds'))
 if p1 is None or p2 is None:return None
 if market=='moneyline':return [p1,p2]
 l1,l2=line(first.get('line')),line(second.get('line'))
 if l1 is None or l2 is None:return None
 if market=='pointSpread' and l1+l2!=0:return None
 if market=='total' and (l1!=l2 or l1<=0):return None
 return [l1,p1,p2]
def market(data,stage='close'):
 for pick in data.get('pickcenter') or []:
  name=pick.get('provider',{}).get('name')
  if not name:continue
  out={'book':name,**{k:pair(pick,t,stage) for k,t in [('ml','moneyline'),('spread','pointSpread'),('total','total')]}}
  if any(out[k] for k in ('ml','spread','total')):return out
 return None
def load_records():
 scores={};names={};active={};starts={};skipped=Counter()
 for file in [P('daily',day+'.json') for day in DAYS]:
  payload=json.load(open(file))
  for e in payload['events']:
   c=e['competitions'][0]
   typ=c['status']['type']
   if not typ.get('completed') or typ.get('name')!='STATUS_FINAL':
    skipped[typ.get('name')]+=1
    continue
   id=str(e['id']);date=dt.datetime.fromisoformat(e['date'].replace('Z','+00:00'))
   day=date.astimezone(ET).date().isoformat()
   assert '2026-11-02'<=day<='2026-12-28' and id not in scores
   teams={t['homeAway']:t for t in c['competitors']}
   A,H=teams['away'],teams['home']
   for t in teams.values():
    tm=t['team']
    assert t['id']==tm['id']
    names[t['id']]=tm['shortDisplayName']
    active[t['id']]=tm.get('isActive',False)
   a,h=int(A['score']),int(H['score'])
   assert a!=h and min(a,h)>0 and isinstance(c['neutralSite'],bool)
   if 'winner' in A:assert bool(A['winner'])==(a>h)
   starts[id]=date.isoformat()
   scores[id]={'id':id,'date':day,'away':A['id'],'home':H['id'],'a':a,'h':h,'n':c['neutralSite'],'poss':None,'market':None}
 return scores,names,active,starts,skipped
def save_json(filename,data):
 tmp=P(filename+'.new')
 tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
 tmp.replace(filename)
def load_boxes(records):
 fields='game_id team_id team_score field_goals_attempted offensive_rebounds total_turnovers free_throws_attempted'.split()
 boxes=defaultdict(dict)
 for t in pq.read_table('team_box_2027.parquet',columns=fields).to_pylist():
  id,team=str(t['game_id']),str(t['team_id'])
  if id not in records:continue
  if any(t[col] is None or t[col]<0 for col in fields[3:]):continue
  est=t['field_goals_attempted']-t['offensive_rebounds']+t['total_turnovers']+.475*t['free_throws_attempted']
  if not t['field_goals_attempted'] or not 20<est<170:continue
  assert team not in boxes[id]
  boxes[id][team]=(t['team_score'],est)
 for id,tm in boxes.items():
  row=records[id]
  if len(tm)!=2 or {k:v[0] for k,v in tm.items()}!={row['away']:row['a'],row['home']:row['h']}:continue
  row['poss']=round(sum(v[1] for v in tm.values())/2,4)
def compile_files():
 scores,names,active,starts,skipped=load_records()
 load_boxes(scores)
 opens={};diffs=[];matched=0
 byday=defaultdict(Counter)
 stats=Counter()
 for day in DAYS:
  data=json.load(open(P('header',day+'.json')))
  events=[e for s in data['sports'] for l in s['leagues'] if l['slug']=='mens-college-basketball' for e in l.get('events',[])]
  for event in events:
   id=str(event['id'])
   if id not in scores or event.get('status')!='post':continue
   row=scores[id]
   teams={t['homeAway']:t for t in event['competitors']}
   if any(str(teams[s]['id'])!=row[s] or int(teams[s]['score'])!=row[s[0]] for s in ['home','away']):
    diffs.append(id)
    continue
   matched+=1
   if not event.get('odds'):continue
   data={'pickcenter':[event['odds']]}
   mk=market(data)
   if row['market'] and row['market']!=mk:raise ValueError('Inconsistent duplicate game '+id)
   row['market']=mk
   op=market(data,'open')
   if op:opens[id]=op
 rows=sorted(scores.values(),key=lambda r:(r['date'],starts[r['id']],r['id']))
 for row in rows:
  d=byday[row['date']]
  for counters in [stats,d]:
   counters['finals']+=1
   counters['d1_pairs']+=int(active[row['away']] and active[row['home']])
   counters['poss']+=int(row['poss'] is not None)
   counters['neutral']+=int(row['n'])
   if not row['market']:continue
   counters['any_market']+=1
   counters[row['market']['book']]+=1
   for m in ('spread','total','ml'):counters[m]+=int(bool(row['market'][m]))
   counters['all_three']+=int(all(row['market'][m] for m in ('spread','total','ml')))
 status=dict(stats,header_matches=matched,mismatches=diffs,excluded=dict(skipped),byday=dict(byday))
 for file,value in [('names',names),('active',active),('starts',starts),('openers',opens),('games',rows),('coverage',status)]:
  save_json(file+'.json',value)
 print(dict(stats), 'Matched', matched,'Mismatches', diffs)
if __name__=='__main__':
 collect()
 compile_files()
