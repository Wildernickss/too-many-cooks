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

The server can't draw pictures on Cloudflare's free plan, so scheduled posts wait in a short queue. A GitHub job (`.github/workflows/plate.yml`, every five minutes) opens `/plate.html` on the live site, draws each waiting card and sends it back to be posted. It needs no secrets: the site checks a token GitHub signs for that workflow (`src/github.js`). A card nobody drew within 25 minutes goes out as text with the same facts, so nothing is lost. Set a `PLATING` variable to `off` in Cloudflare to post text right away instead.

Each graded pick saves the all-time record as it stood (`rec`), so its card says the same thing in Discord and on the site.

GitHub turns scheduled workflows off after 60 days with no commits to the repo; it emails first, and "Enable workflow" on the Actions tab turns it back on. Until then posts fall back to text.

## Secrets (Cloudflare > Worker > Settings > Variables and Secrets)

- `ADMIN_PASSWORD` — your Kitchen login password
- `DISCORD_WEBHOOK_PASS`, `DISCORD_WEBHOOK_LINE`, `DISCORD_WEBHOOK_TAB` — Discord webhook URLs for #the-pass, #the-line, #the-tab

A station with no webhook stays quiet.

## Brand kit

Logo rules and every logo file are in `brand/`. Read `brand/README.md` before making any graphic: every pan has a handle, and logo files are built with `python3 brand/make.py`, never drawn by hand.
