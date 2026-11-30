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
| Garde Manger | Weather for outdoor football, rest and travel notes | #the-line | 10am ET |

Auto-grading covers moneyline, spread and game totals (`ML`, `+3.5`, `-2`, `o45.5`, `u210`) in NFL, college football, NBA and men's college basketball. Props stay pending for a manual grade.

## Secrets (Cloudflare > Worker > Settings > Variables and Secrets)

- `ADMIN_PASSWORD` — your Kitchen login password
- `DISCORD_WEBHOOK_PASS`, `DISCORD_WEBHOOK_LINE`, `DISCORD_WEBHOOK_TAB` — Discord webhook URLs for #the-pass, #the-line, #the-tab

A station with no webhook stays quiet.
