// Home-market proxies, rounded to 0.1°. These are not venue coordinates.
// https://www.nba.com/news/all-30-nba-arenas-by-team
// https://en.wikipedia.org/wiki/List_of_National_Hockey_League_arenas
// No routes, departures, connecting flights, or team locations are inferred.
const places = {
  'Atlanta Hawks': [33.7,-84.4],
  'Boston Celtics': [42.4,-71.1],
  'Brooklyn Nets': [40.7,-74.0],
  'Charlotte Hornets': [35.2,-80.8],
  'Chicago Bulls': [41.9,-87.6],
  'Cleveland Cavaliers': [41.5,-81.7],
  'Dallas Mavericks': [32.8,-96.8],
  'Denver Nuggets': [39.7,-105.0],
  'Detroit Pistons': [42.3,-83.0],
  'Golden State Warriors': [37.8,-122.4], // San Francisco
  'Houston Rockets': [29.8,-95.4],
  'Indiana Pacers': [39.8,-86.2], // Indianapolis
  'LA Clippers': [34.0,-118.4], // Inglewood
  'Los Angeles Lakers': [34.1,-118.2],
  'Memphis Grizzlies': [35.1,-90.0],
  'Miami Heat': [25.8,-80.2],
  'Milwaukee Bucks': [43.0,-87.9],
  'Minnesota Timberwolves': [45.0,-93.3], // Minneapolis
  'New Orleans Pelicans': [30.0,-90.1],
  'New York Knicks': [40.8,-74.0],
  'Oklahoma City Thunder': [35.5,-97.5],
  'Orlando Magic': [28.5,-81.4],
  'Philadelphia 76ers': [40.0,-75.2],
  'Phoenix Suns': [33.4,-112.1],
  'Portland Trail Blazers': [45.5,-122.7],
  'Sacramento Kings': [38.6,-121.5],
  'San Antonio Spurs': [29.4,-98.5],
  'Toronto Raptors': [43.7,-79.4],
  'Utah Jazz': [40.8,-111.9], // Salt Lake City
  'Washington Wizards': [38.9,-77.0],
  'Anaheim Ducks': [33.8,-117.9],
  'Boston Bruins': [42.4,-71.1],
  'Buffalo Sabres': [42.9,-78.9],
  'Calgary Flames': [51.0,-114.1],
  'Carolina Hurricanes': [35.8,-78.6], // Raleigh
  'Chicago Blackhawks': [41.9,-87.6],
  'Colorado Avalanche': [39.7,-105.0], // Denver
  'Columbus Blue Jackets': [40.0,-83.0],
  'Dallas Stars': [32.8,-96.8],
  'Detroit Red Wings': [42.3,-83.0],
  'Edmonton Oilers': [53.5,-113.5],
  'Florida Panthers': [26.2,-80.3], // Sunrise
  'Los Angeles Kings': [34.1,-118.2],
  'Minnesota Wild': [44.9,-93.1], // Saint Paul
  'Montreal Canadiens': [45.5,-73.6],
  'Nashville Predators': [36.2,-86.8],
  'New Jersey Devils': [40.7,-74.2], // Newark
  'New York Islanders': [40.7,-73.7], // Elmont
  'New York Rangers': [40.8,-74.0],
  'Ottawa Senators': [45.3,-75.9], // Kanata, Ottawa
  'Philadelphia Flyers': [40.0,-75.2],
  'Pittsburgh Penguins': [40.4,-80.0],
  'San Jose Sharks': [37.3,-121.9],
  'Seattle Kraken': [47.6,-122.3],
  'St. Louis Blues': [38.6,-90.2],
  'Tampa Bay Lightning': [28.0,-82.5],
  'Toronto Maple Leafs': [43.7,-79.4],
  'Utah Mammoth': [40.8,-111.9], // Salt Lake City
  'Vancouver Canucks': [49.3,-123.1],
  'Vegas Golden Knights': [36.1,-115.2], // Paradise
  'Washington Capitals': [38.9,-77.0],
  'Winnipeg Jets': [49.9,-97.1]
}

export function locate(game) {
  if (!game || game.neutral || game.neutralSite || (game.league && !['NBA','NHL'].includes(game.league))) return null
  if (/neutral|Hinkle Fieldhouse|PSD Bank Dome/i.test(game.venue || '')) return null
  const home = game.home === 'St.Louis Blues' ? 'St. Louis Blues' : game.home
  if (typeof home !== 'string' || !Object.hasOwn(places,home)) return null
  const [lat,lon] = places[home]
  return {lat,lon}
}
