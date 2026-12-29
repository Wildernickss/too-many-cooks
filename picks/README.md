# Too Many Cooks · Portable dashboard

Read START-HERE.md for the Claude integration brief. This is a copy of version 3 of the sports board, with a Node adapter and browser-local saves. Use a new directory and your own staging environment. It does not connect to an existing ledger. The source website remains unchanged.

## Start locally

Use Node 24 or newer with SQLite and the standard fetch APIs. Run these commands inside the unzipped TooManyCooks directory. The dashboard, tests, build and backtest have no npm install step. The optional development dependencies are only for editing the Drizzle schema.

```sh
npm test
npm run build
npm run validate
npm start
```

Open [the local board](http://127.0.0.1:4173/). For source edits, use `npm run dev` instead of `npm start` and reload the page after changing a file. Run `npm run update` in a second terminal against the running app to refresh earlier results and verify the current report. If a source is unavailable the board can show an earlier report with an explicit warning. The standalone preview needs no server.

## Website setup

- Default HOST is 127.0.0.1 and PORT is 4173. Keep the app behind the destination's HTTPS reverse proxy. A container can use HOST=0.0.0.0 if required by the host.
- To serve inside a website set BASE_PATH=/picks and forward the same prefix to the server. Open the page at /picks/. Use an isolated document to avoid global CSS and ID collisions. The default is the root path.
- Set DATA_DIR to a writable, persistent path outside the website's static files. The default is .runtime inside the project. Use one Node process per database. The adapter serves only selected application routes. The SQL cache contains public sports data. A fresh database is set up automatically.
- User-specific favorites and simulated picks stay in the visitor’s browser. Browser settings can prevent persistence, and clearing site data can remove saved records. No production credentials, account records, live database, social integrations, authentication cookies or hosting configuration are included.
- For shared account-backed records, implement and test the destination's verified server-side session, record ownership checks, allowed write routes, request limits and CSRF protection before enabling account saves. Never trust a client-supplied user ID. Public reads and model computation should be rate-limited by the host.
- This export contains working code, not a deployment to your other website. The standalone HTML defaults to a dated preview with paper entry disabled. Open the full application for other dates and full features.

## Daily operations

Use your existing scheduler. No jobs are installed with this copy. The portable independent server can be refreshed with the following command after the destination goes live. Replace the example origin with the actual one.

```sh
BOARD_URL=https://example.org/picks/ npm run update
```

An automation that uses HTTP directly can follow src/daily-run.txt using the destination base URL. A same-origin forwarding integration using the original hosted service should keep its existing scheduler pointed at the original service. An external schedule is not included. Only switch over after verifying the new board and readback.

| Endpoint relative to the board | Behavior |
| --- | --- |
| api/cbb | Reads or refreshes the full Eastern-day report |
| api/cbb?view=summary | Advances pending data collection and reports counts and shortlist |
| api/cbb?view=status | Reads the last persisted report without updating |
| api/cbb/results.csv | Downloads one row per paired market tested |
| api/feed | Other schedules, results and team requests |
| api/records | Private records are disabled by default |

ESPN's men's D1 scoreboard is the slate source. The board retains games with unpriced or lower-division opponents. An individual read can add three missing dates and twelve earlier box scores. The refresh command checks for incomplete runs. Missing possession data can reduce model accuracy. Line movement, travel and availability are contextual. The Covers report may be missing or earlier than the board timestamp. Empty and unavailable sources have different meanings. Confirm the freshness of lineups and prices before using any comparison.

## Code map

| Path | Purpose |
| --- | --- |
| src/index.html, src/style.css, src/app.js | Layout, interactions, filters, local saves and ledger |
| src/college-view.js | Coverage, daily shortlist, game comparisons, charts and explanations |
| src/college-model.js | Three chronological models with margin, total, and moneyline probabilities |
| src/college-pricing.js | Matching quotes, pushes, paper settlement and lean ranking |
| src/feeds.js | ESPN feed normalization |
| server/research.js, server/availability.js, server/cache.js | Matchup reports, injury matching and cache refresh |
| src/service.js, scripts/start.mjs | Fetch handler and Node SQLite adapter |
| data/ | Frozen inputs, names, current season seed and compressed test export |
| scripts/cbb-bench.mjs | Rebuild historical reports with npm run backtest |
| tests/ | Model, API, ledger, snapshot and Markdown regression tests |

## Historical limits

Historical scores and paired DraftKings prices via ESPN cover the 2025–26 season and part of 2026–27 through December 28, 2026. The historical file is fixed even as the daily slate advances. The baseline has 7,995 D1 finals, 5,954 games with at least one eligible market, and 17,592 tested market rows. The separate lean analysis uses closing lines, with 103 qualifying days. It cannot establish how morning leans would perform. All three base models lost money in this test. The shortlist returns a null official pick by design. Re-running the same test alone does not enable picks. Review data/SOURCES.md for definitions.

To reproduce the historical test run `npm run backtest` and restart the server. To regenerate the HTML and transferable text from this snapshot run `node scripts/standalone.mjs` followed by `node scripts/claude.mjs`. These commands use the packaged public sample, never the private browser ledger. The optional Python data collector is separate from the daily runtime and is capped at the historical cutoff. Use an isolated folder as its working directory.

The original platform-specific build manifest, repository history and hosting bindings are excluded. The original hosted board remains a reference link. The slim HTML and Claude page point to its historical CSV. Their live mode uses your own same-origin route for current CBB reports. The full portable app serves its own CSV and computes the daily reports itself. Review source terms before any public redistribution of third-party content, including logos. Font licenses are under src/fonts.

