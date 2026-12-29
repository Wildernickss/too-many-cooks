# Too Many Cooks, One Kitchen — toomanycooks.xyz

The public site for the Too Many Cooks Discord: the live record (the Pick Facts label), today's board, how a pick gets made, the brigade, every graded result, and Join VIP (Whop, $4.99/month).

Open picks are VIP-only: the public sees graded picks and a count of today's open ones. VIP members get picks in #the-pass on Discord. Signed in with the admin password (Kitchen login in the footer) you can post and grade picks.

Runs on Cloudflare Workers with a SQLite-backed Durable Object for picks. Separate from Wildernickss Bets.

## The kitchen stations (Discord)

| Station | What it does | Posts in | When |
| --- | --- | --- | --- |
| Expo | Posts each new pick, and each result once graded | #the-pass (picks), #the-tab (results) | The moment a pick is posted or graded |
| Dishwasher | Grades pending picks from final scores, posts the daily record | #the-tab | Grades hourly, record at 8am ET |
| Line Cook | Opening line vs current line, big moves | #the-line | Every two hours, 9am to 9pm ET |
| Garde Manger | Weather for outdoor football, rest and travel notes | #garde-manger (or #the-line until its webhook is set) | 10am ET |

Auto-grading covers moneyline, spread and game totals (`ML`, `+3.5`, `-2`, `o45.5`, `u210`) in NFL, college football, NBA and men's college basketball. Props stay pending for a manual grade.

## Every post is the same graphic card

One file, `public/cards.js`, draws every card: the Kitchen page uses it when a pick is posted or graded by hand, the site's results show the same result cards, and the scheduled posts (line moves, the prep sheet, automatic grades, the daily tab) use it too.

Scheduled posts wait in a short queue. Right after a station runs, the site opens its own `/plate.html` in a browser Cloudflare lends the Worker (the `BROWSER` binding, `src/plate.js`), draws each waiting card and the page sends the picture straight back to be posted. A card that can't be drawn is tried again every five minutes, and after 25 minutes it goes out as text with the same facts, so nothing is lost. Set a `PLATING` variable to `off` in Cloudflare to post text right away instead.

Each graded pick saves the all-time record as it stood (`rec`), so its card says the same thing in Discord and on the site.

To check the drawing by hand: Actions tab, "Plate the cards", Run workflow. It does a dry run that posts nothing, then draws whatever is waiting. It needs no secrets; the site checks a token GitHub signs for that workflow (`src/github.js`). GitHub's own schedule proved unreliable (it never fired), which is why the site draws the cards itself.

## Old Quant runs (Kitchen login only)

`/quant-old` (`public/quant-old.html`, `public/quant.js`; it was `/quant` until Dec 29, 2026) is a research terminal for the kitchen: game analysis, props, a market scanner, a news feed, calculators, a simulated pick ledger and a log of research runs. The page itself is an empty shell; all of its data comes from `/api/quant/*` (`src/quant.js`), which needs the admin password.

Runs and the ledger are kept as notes in the pick book. History is permanent: a run is written once, the list of runs only grows, and a ledger pick's play, book, price and stamp can never change (only its closing price and grade are filled in later). Until the first write the page shows the seed, `src/quant-seed.json` (the first run, Dec 19 2026).

Writing: `PUT /api/quant/run/<id>` (id like `2026-12-19T11:12`) and `PUT /api/quant/ledger`, with the admin password or an `x-quant-key` header matching the optional `QUANT_KEY` secret. That key opens nothing else on the site.

The ledger is simulated. No probability on the page is a model output unless a run supplies one; market numbers are sportsbook prices with the margin removed.

## Quant Dashboard (/quant/)

`/quant/` (the Kitchen bar's 📈 Quant Dashboard button; `/picks/` redirects here) is the men's college basketball research board (version 3 of the board first built at too-many-cooks-picks.latteranole1.chatgpt.site): every D-I game on ESPN's scoreboard, the three CBB models (spread, total, moneyline), price checks against DraftKings via ESPN, Covers injury reports, line movement, travel, Lean of the Day / Other Leans, saved games, an odds calculator and the historical tests. Pick of the Day stays **Pass** by design: every base model lost money in the historical test, so the board never promotes a lean to an official pick.

- Source: `picks/` (its own README and START-HERE). Change the board there, run `npm test` and then `npm run site` from `picks/`, which rebuilds `src/picks-board.js` (generated; never edit it by hand).
- Serving: `src/picks.js`. Requests to `/quant/*` go to a separate instance of the pick book's Durable Object class, named `picks-board`, whose own SQLite database caches the public game data; the real pick book (`main`) is never touched. Saved games and paper picks stay in the visitor's browser; the board's server-side records route is off.
- Refresh: `GET /quant/api/cbb?view=summary` advances the day's collection (repeat while `pending` or `missingDays` falls), `GET /quant/api/cbb?view=status` reads the saved report, `GET /quant/api/cbb` returns the whole board, `GET /quant/api/cbb/results.csv` the historical test rows.

## Secrets (Cloudflare > Worker > Settings > Variables and Secrets)

- `ADMIN_PASSWORD` — your Kitchen login password
- `DISCORD_WEBHOOK_PASS`, `DISCORD_WEBHOOK_LINE`, `DISCORD_WEBHOOK_TAB` — Discord webhook URLs for #the-pass, #the-line, #the-tab
- `DISCORD_WEBHOOK_LADDER` — webhook URL for #lucky-7-ladder. Without it the Kitchen still draws the ladder card to save; it just can't post it

- `QUANT_KEY` — optional. Lets a research run store its results on the Quant Dashboard without the admin password

A station with no webhook stays quiet.

## Brand kit

Logo rules and every logo file are in `brand/`. Read `brand/README.md` before making any graphic: every pan has a handle, and logo files are built with `python3 brand/make.py`, never drawn by hand.

## Lucky 7 Ladder

A ladder challenge: seven plays in a row, the whole roll riding on each ($300 into about $5K at -200 a play). The Kitchen login has a **🪜 Lucky 7 Ladder** button: start a ladder, type the day's play (one leg per line, a league tag like `CBB` as the last word, and one price for the whole play), then mark it hit or busted. The card is drawn by `public/cards.js` (station `ladder`) and **Post to Discord** sends it to #lucky-7-ladder; **Save picture** keeps a copy for X. The dollar amounts on each rung come from the real prices. The ladder lives in `src/ladder.js`, apart from picks: its plays never count in the units record and are not shown on the public site.
