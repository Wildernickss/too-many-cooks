# Too Many Cooks | Website handoff

## Instructions for Claude

Integrate the attached Too Many Cooks sports dashboard into my existing website. Start by inspecting my site's framework, routes, authentication and deployment environment. Preserve my existing pages, navigation, user records and data. Place this board on my picks page, using /picks/ if there is no existing route. Preserve the mobile layout. Leave my original hosted board and existing schedule intact during testing.

Keep men's college basketball as the default. I use Lean of the Day, Pick of the Day and Other Leans to review the full daily slate. Show all games, including unpriced games. Preserve the actual models, price checks, injury timestamps, coverage counts, confidence limits, decision rules and historical tests. Use the supplied data and code. Never promote a research lean to an official pick. The official pick is explicitly disabled in this version. Keep Pass until the owner approves a subsequently validated strategy.

Use the full source if attached. Otherwise use the HTML and the same-origin adapter below. Do not turn the dated example into a current board. Contain the dashboard CSS so it cannot change the rest of my website. Keep game data separate from private records. Do not make wagers, publish social content, add an automation or run database changes against my production site.

Test the staging route on desktop and mobile, open a game from the lean list, check the pass state, search, saved games, price calculator, historical results, missing feeds and the end-of-day transition. Compare game IDs with the men's Division I scoreboard for the Eastern date. Tell me the exact files changed, what is live, what remains a preview, and the URL to use for the updated schedule.

## What to use

- The [published reference](https://too-many-cooks-picks.latteranole1.chatgpt.site/) is version 3. Its original source commit was 9de1f75fefdc179c10cd3419b4e347fb72920f9a. This export adds a portable server and local saves.
- The complete ZIP contains the editable UI, score and price ingestion, daily cache, three CBB models, historical data, test runner, fonts, and SQL schema. Unzip into a separate project directory. Run the commands in README.md from that directory. No existing production database or user ledger is included.
- The standalone HTML defaults to a dated Dec 29, 2026 snapshot. It can be opened directly for visual reference. The full ZIP is best if you want to change the model or own the data pipeline.
- The code in the text handoff can be used without extracting a ZIP. It contains the CBB interface and model source. Live game reports come from a fixed public JSON endpoint through your website's server. This mode depends on the original hosted dashboard.

## Option A · Run the complete app

Use Node 24 or later with SQLite and persistent storage. Run `npm test`, `npm run build`, `npm run validate` and then `BASE_PATH=/picks PORT=4173 npm start`. Route requests for /picks/ to the process with the prefix preserved. No global CSS injection or shared authentication header is needed. Use a dedicated subdomain with an empty BASE_PATH if preferred. The server only exposes dashboard assets and routes. Do not expose the project directory, the SQL database, or the runtime cache as static files.

## Option B · Integrate only the CBB page

Serve the supplied HTML at `/picks/index.html` and use `/picks/index.html?live=1` for live mode. If using the HTML source embedded in the text handoff, live mode is already selected. Serve the following handler at `GET /picks/api/cbb`. Adapt the route syntax to the destination framework. The URL is fixed. Never forward browser cookies, credentials or arbitrary target URLs.

```js
// A framework with standard Request and Response support can use this GET handler.
export async function GET() {
  try {
    const upstream = await fetch(
      'https://too-many-cooks-picks.latteranole1.chatgpt.site/api/cbb',
      { headers: { Accept: 'application/json' }, cache: 'no-store',
        signal: AbortSignal.timeout(55000), redirect: 'error' }
    )
    if (!upstream.ok) throw Error('Upstream unavailable')
    const board = await upstream.json()
    if (!Array.isArray(board.items) || !board.status ||
        board.status.games !== board.items.length ||
        board.status.day !== board.day) throw Error('Unexpected data')
    return Response.json(board, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return Response.json({message: 'Board unavailable'}, {status: 502})
  }
}
```

To show the page within an existing layout, serve the dashboard as a distinct document and add this block to the page. Keep the enclosing page at a different URL so the frame cannot load itself.

```html
<iframe title="Too Many Cooks sports research"
        src="/picks/index.html?live=1"
        style="display:block;width:100%;height:92vh;min-height:740px;border:0"
        loading="lazy" referrerpolicy="no-referrer"></iframe>
```

The browser needs modern JavaScript and, for the snapshot, gzip decompression support. If the destination blocks inline scripts or styles, move them into dedicated local assets according to its security policy. A static host without an API route can use the dated preview or link to the hosted board. Do not label a static copy live.

## Check the connection

The live CBB data are at [the full board endpoint](https://too-many-cooks-picks.latteranole1.chatgpt.site/api/cbb). The fields `status.reviewed`, `status.games`, `status.modeled` and `status.teamsChecked` report different coverage levels. Use `status.shortlist.lean`, `status.shortlist.pick` and `status.shortlist.others` as supplied. Missing injury reports do not confirm availability. Only the full server runs the daily models independently. The slim page consumes already computed reports.

Keep the original external scheduler pointed at the original board for Option B. For Option A, change its target only after verifying the new deployment with `npm run update` and checking readback. Do not run a second scheduler.
