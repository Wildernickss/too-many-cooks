# Men’s Division I basketball, 2025–26

This is a retrospective research sample. ESPN publishes the prices as opening and closing quotes without individual quote timestamps. It does not establish what price a bettor could obtain at a particular time, the available limits, or the cost of execution.

## Data sources

* [ESPN scoreboard header for Feb 12, 2026](https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=basketball&league=mens-college-basketball&dates=20260212&groups=50&limit=300) illustrates the event source. The collection uses the same template for every date from Nov 3, 2025 through Apr 6, 2026, inclusive. Of the 155 requested dates, 147 returned events. Eight quiet days returned no event array. Every game ID in the season’s hoopR team box file was present in these ESPN feeds.
* [hoopR team box scores via SportsDataverse](https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_mens_college_basketball_team_boxscores/team_box_2026.parquet) supplied paired team box scores for possessions. The ESPN event ID, team IDs and final scores matched for all retained games. [hoopR data dictionary](https://github.com/sportsdataverse/hoopR-mbb-data/blob/main/docs/datasets/team_box.md).
* [2026–27 team box scores](https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_mens_college_basketball_team_boxscores/team_box_2027.parquet) supplied a separate table of possessions for 2,793 game IDs dated Nov 2 through Dec 28, 2026. That lookup includes all opponents and must be joined only to games otherwise eligible.

## Selection and validation

The ESPN feed returned 6,318 distinct events. Four were canceled, 14 postponed, and 548 final games had a team in group 51 or without an identified conference. Excluding those leaves 5,752 final games between 365 teams, including 700 neutral-site games. There were no duplicate ESPN event IDs, duplicate dates with the same two opponents, or duplicate team appearances on a given Eastern date. The games are sorted by Eastern date followed by event ID. Forecasts for one date should use only earlier dates. Team scores and possessions refer to the completed game, including overtime.

For each team, estimated possessions equal field goal attempts minus offensive rebounds plus total turnovers plus 0.475 times free throw attempts. The game estimate is the mean of the two team values. The optional current-season lookup maps event IDs to the same estimate.

## Odds

All retained quotes are DraftKings via ESPN. The first priced date was Nov 24, 2025. Across 5,752 games, 4,807 had at least one complete market, 4,621 had all three, and 945 had no complete price pair. Of those without prices, 911 preceded the first priced date. Unpriced games are retained for lagged statistics.

| Market | Paired opening and closing quotes | Array order |
| --- | ---: | --- |
| Spread | 4,764 | Signed home spread, home price, away price |
| Total | 4,786 | Total points, over price, under price |
| Moneyline | 4,651 | Home price, away price |

The `market` field uses `odds.pointSpread`, `odds.total` and `odds.moneyline` from each side’s `close` field. The `open` field uses each side’s `open` values. Prices are American odds. Missing or OFF offers were omitted. Spreads must be opposite signs at the same magnitude and totals must match. Closing spreads, totals, total prices and moneyline prices agreed with the corresponding ESPN summary fields.

Three opening moneyline pairs had a combined implied probability below 100%. The raw opening prices are preserved for audit. Exclude these pairs when estimating performance at open. The affected ESPN game IDs are 401812357, 401819875 and 401827278. All paired closing markets had combined implied probabilities of at least 100%.

The fee or margin of a displayed sportsbook price is already reflected in its payout. A comparison to a margin-adjusted reference probability is separate from the offered price required for break-even. No additional fees or rebates were supplied.

## Daily board and 2026–27 historical data

The same paired prices and possession definitions apply to 2026–27. Men’s D1 training includes 2,243 games between ESPN active teams. The 2,794 finals in season.json also include games outside that fit for travel and recent opponent context. The 57 daily scoreboards include 4 postponed and 3 canceled games excluded from final scores. Active-team matching leaves one game without either price pair and one without possessions. See scripts/collect-2026.py. The original Nov 2 to Dec 28 results are frozen. ESPN summary and header closing prices matched on all 357 independently read summary events.

Current availability uses the dated Covers men’s college basketball injury report. Team-name matching is conservative and unreported teams are marked missing. The trip estimate uses approximate city locations matched to ESPN venue addresses using the US Cities Database (https://github.com/kelvins/US-Cities-Database). Unknown or unmatched cities yield no estimate.
