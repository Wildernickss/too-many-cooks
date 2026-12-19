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

## Secrets (Cloudflare > Worker > Settings > Variables and Secrets)

- `ADMIN_PASSWORD` — your Kitchen login password
- `DISCORD_WEBHOOK_PASS`, `DISCORD_WEBHOOK_LINE`, `DISCORD_WEBHOOK_TAB` — Discord webhook URLs for #the-pass, #the-line, #the-tab
- `DISCORD_WEBHOOK_LADDER` — webhook URL for #lucky-7-ladder. Without it the Kitchen still draws the ladder card to save; it just can't post it

A station with no webhook stays quiet.

## Brand kit

Logo rules and every logo file are in `brand/`. Read `brand/README.md` before making any graphic: every pan has a handle, and logo files are built with `python3 brand/make.py`, never drawn by hand.

## Lucky 7 Ladder

A ladder challenge: seven plays in a row, the whole roll riding on each ($300 into about $5K at -200 a play). The Kitchen login has a **🪜 Lucky 7 Ladder** button: start a ladder, type the day's play (one leg per line, a league tag like `CBB` as the last word, and one price for the whole play), then mark it hit or busted. The card is drawn by `public/cards.js` (station `ladder`) and **Post to Discord** sends it to #lucky-7-ladder; **Save picture** keeps a copy for X. The dollar amounts on each rung come from the real prices. The ladder lives in `src/ladder.js`, apart from picks: its plays never count in the units record and are not shown on the public site.
