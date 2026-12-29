// Exact full school + mascot matching only. An uncovered school must never
// become "no injuries" by matching a shared school word or mascot.
const teamKey = value => String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
const aliases = new Map([
  ['Delaware Blue Hens', "Delaware Fightin' Blue Hens"],
  ['Long Island University Sharks', 'LIU Sharks'],
  ['Nicholls Colonels', 'Nicholls State Colonels'],
  ['UAlbany Great Danes', 'University at Albany Great Danes'],
  ['Seattle U Redhawks', 'Seattle Redhawks'],
  ['Fairleigh Dickinson Knights', 'FDU Knights'],
  ['Central Connecticut Blue Devils', 'Central Connecticut State Blue Devils'],
  ['UNLV Rebels', "UNLV Runnin' Rebels"],
  ['Pennsylvania Quakers', 'Penn Quakers'],
  ['LSU New Orleans Privateers', 'New Orleans Privateers'],
  ['Miami Hurricanes', 'Miami (FL) Hurricanes'],
  ['NC State Wolfpack', 'North Carolina State Wolfpack'],
  ['Utah Utes', "Utah Runnin' Utes"],
  ['Ole Miss Rebels', 'Mississippi Rebels'],
  ['UT Martin Skyhawks', 'Tennessee-Martin Skyhawks'],
  ['Southern Jaguars', 'Southern University Jaguars'],
  ['Queens University of Charlotte Royals', 'Queens University Royals'],
  ['FIU Panthers', 'Florida International Panthers'],
  ['UL Monroe Warhawks', 'Louisiana-Monroe Warhawks'],
  ['SC Upstate Spartans', 'USC Upstate Spartans'],
].map(([a,b])=>[teamKey(a),teamKey(b)]));
const entities={amp:'&',quot:'"',apos:"'",nbsp:' ',rsquo:'’',lsquo:'‘',ndash:'–',mdash:'—'};
function clean(s) {
  return s.replace(/<[^>]*>/g,' ').replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi,(_,code)=>{
    const name=code.toLowerCase();
    if (name[0]==='#') {
      const n=name[1]==='x'?parseInt(name.slice(2),16):Number(name.slice(1));
      if (n>=32 && n<=0x10ffff && n!==60 && n!==62) return String.fromCodePoint(n);
    }
    if (Object.hasOwn(entities,name)) return entities[name];
    throw Error('Unrecognized injury report character');
  }).replace(/\s+/g,' ').trim();
}
const months='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const weekdays='Sun Mon Tue Wed Thu Fri Sat'.split(' ');
function iso(year,month,day) {
  const m=months.indexOf(month.slice(0,3)), d=Number(day);
  const date=new Date(Date.UTC(year,m,d));
  if(m<0 || date.getUTCMonth()!==m || date.getUTCDate()!==d) throw Error('Invalid injury date');
  return date.toISOString().slice(0,10);
}
function playerDate(day,weekday,month,date) {
  let year=Number(day.slice(0,4));
  let stamp=iso(year,month,date);
  if (stamp>day) stamp=iso(--year,month,date);
  if (weekdays[new Date(stamp).getUTCDay()]!==weekday.slice(0,3))
    throw Error('Inconsistent injury date');
  return month.slice(0,3)+' '+Number(date)+', '+year;
}
function player(row, day) {
  const cols=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>m[1]);
  if (cols.length!==4 || !/\bplayer-link\b/.test(cols[0])) throw Error('Malformed injury fields');
  const name=clean(cols[0]), pos=clean(cols[1]);
  const parts=cols[2].match(/^\s*<b>([^<>]+)<\/b>\s*<br\s*\/?>\s*\(\s*([A-Za-z]+),\s*([A-Za-z]+)\s+(\d{1,2})\s*\)\s*$/i);
  if (!parts || !name || name.length>90 || pos.length>12) throw Error('Malformed player status');
  const status=clean(parts[1]);
  if (!status || status.length>80) throw Error('Malformed injury status');
  const date=playerDate(day,parts[2],parts[3],parts[4]);
  return name+(pos?' ('+pos+')':'')+' · '+status.replace(/\s+-\s+/,', ')+' · '+date;
}

/**
 * day must be the requested YYYY-MM-DD in US Eastern time.
 * Returns a lookup by ESPN team.displayName. null = not covered, [] = the
 * matched table explicitly says no injuries. Player dates are listing dates,
 * not confirmation that a player will participate in a particular game.
 */
export function availability(html,day) {
  if (typeof html!=='string' || typeof day!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(day))
    throw Error('Invalid injury report input');
  const title=html.match(/<title>\s*College Basketball Injuries\s+\d{4}[-–]\d{4}\s*[-–]\s*Full Report for\s+([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s*<\/title>/i);
  if (!title || iso(Number(title[3]),title[1],title[2])!==day)
    throw Error('Injury report date does not match the Eastern slate');
  if (!/<\/html>\s*$/i.test(html)) throw Error('Truncated injury report');
  const teams=new Map();
  const headers=(html.match(/covers-CoversSeasonInjuries-teamNameColumn/g)||[]).length;
  for (const [section] of html.matchAll(/<section\b[^>]*>[\s\S]*?<\/section>/gi)) {
    if (!section.includes('covers-CoversSeasonInjuries-teamNameColumn')) continue;
    const team=section.match(/<td\b[^>]*covers-CoversSeasonInjuries-teamNameColumn[^>]*>([\s\S]*?)<\/td>/i);
    const count=section.match(/<td\b[^>]*covers-CoversSeasonInjuries-injuryCountColumn[^>]*>\s*\((\d+)\)\s*<\/td>/i);
    const bodies=[...section.matchAll(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/gi)];
    if (!team || !count || bodies.length!==2 || !/<br\s*\/?>/i.test(team[1]))
      throw Error('Malformed team injury section');
    const key=teamKey(clean(team[1]));
    if (!key || teams.has(key)) throw Error('Ambiguous injury team');
    const body=bodies[1][1], expected=Number(count[1]);
    const none=expected===0 && /^No injuries to report\.?$/i.test(clean(body));
    const items=[];
    for (const [row] of body.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)) {
      if (row.includes('player-link')) items.push(player(row,day));
    }
    if ((expected===0)!==none || expected!==items.length)
      throw Error('Inconsistent injury count');
    teams.set(key,items);
  }
  if (!headers || headers!==teams.size ||
      (html.match(/covers-CoversSeasonInjuries-injuryCountColumn/g)||[]).length!==headers)
    throw Error('Incomplete injury coverage');
  return displayName=>{
    const key=teamKey(displayName), other=aliases.get(key);
    if (other && other!==key && teams.has(other) && teams.has(key)) return null;
    const list=teams.get(key)??teams.get(other);
    return list ? list.slice() : null;
  };
}
