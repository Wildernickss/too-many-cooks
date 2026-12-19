// The site draws its own scheduled cards. Cloudflare lends the Worker a real browser (the BROWSER
// binding); it opens this site's /plate.html, draws each waiting card with the same cards.js the
// Kitchen page uses, and the page sends each picture straight back to /api/kitchen/queue/:id.
// The Worker only steers; the pictures never pass through it, which keeps its own work tiny.

const SITE = "https://toomanycooks.xyz";
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

// A short-lived pass for the plating page, made from the admin password and the clock (ten-minute
// windows). Nothing is stored; the queue route accepts the current window and the one before.
export async function plateTicket(env, back = 0) {
  if (!env.ADMIN_PASSWORD) return "";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ADMIN_PASSWORD), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("plate:" + (Math.floor(Date.now() / 600e3) - back))));
}
export async function hasPlateTicket(request, env) {
  const t = request.headers.get("x-plate-ticket") || "";
  if (t.length !== 64) return false;
  return t === (await plateTicket(env)) || t === (await plateTicket(env, 1));
}

const cloudBrowser = async (binding) => (await import("@cloudflare/puppeteer")).default.launch(binding);

// Runs in the page: draw one card and hand it to the site. Returns the HTTP status and the size.
const drawAndSend = async (it, ticket) => {
  const blob = await TMCCards.render(it.station, it.card);
  const r = await fetch("/api/kitchen/queue/" + it.id, { method: "POST", headers: { "content-type": "image/png", "x-plate-ticket": ticket }, body: blob });
  return { status: r.status, bytes: blob.size };
};

// Draw and post everything in `items` (from plateQueue). Returns one line per item.
export async function plateNow(env, items, launch = cloudBrowser) {
  if (!items.length) return [];
  if (!env.BROWSER) throw new Error("No browser to draw with.");
  const ticket = await plateTicket(env), out = [];
  const browser = await launch(env.BROWSER);
  try {
    const page = await browser.newPage();
    await page.goto((env.SITE_URL || SITE) + "/plate.html", { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction("window.TMCCards && typeof TMCCards.render === 'function'", { timeout: 15000 });
    for (const it of items) {
      try { out.push({ id: it.id, station: it.station, ...(await page.evaluate(drawAndSend, { id: it.id, station: it.station, card: it.card }, ticket)) }); }
      catch (e) { out.push({ id: it.id, station: it.station, error: String((e && e.message) || e).slice(0, 200) }); }
    }
  } finally {
    await browser.close().catch(() => {});
  }
  return out;
}

// Runs in the page: redraw a pick's cards that are already up in Discord and swap them in place.
const redrawAndSwap = async (pick, stations, ticket) => {
  const h = { "x-plate-ticket": ticket }, base = "/api/picks/" + encodeURIComponent(pick.id), out = {};
  const prep = await fetch(base + "/prep", { headers: h, cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
  for (const st of stations) {
    try {
      const blob = await TMCCards.render(st, st === "result" ? { pick, record: pick.rec } : { pick, data: prep.data });
      out[st] = (await fetch(base + "/post/" + st + "?edit=1", { method: "POST", headers: { ...h, "content-type": "image/png" }, body: blob })).status;
    } catch (e) { out[st] = String((e && e.message) || e).slice(0, 120); }
  }
  return out;
};
// jobs: [{ pick (with id), stations }]. Used after a card design changes, to bring posts already up into line.
export async function redrawPicks(env, jobs, launch = cloudBrowser) {
  if (!jobs.length) return [];
  if (!env.BROWSER) throw new Error("No browser to draw with.");
  const ticket = await plateTicket(env), out = [];
  const browser = await launch(env.BROWSER);
  try {
    const page = await browser.newPage();
    await page.goto((env.SITE_URL || SITE) + "/plate.html", { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction("window.TMCCards && typeof TMCCards.render === 'function'", { timeout: 15000 });
    for (const j of jobs) out.push({ id: j.pick.id, pick: j.pick.team, swapped: await page.evaluate(redrawAndSwap, j.pick, j.stations, ticket).catch((e) => String((e && e.message) || e).slice(0, 200)) });
  } finally {
    await browser.close().catch(() => {});
  }
  return out;
}

// A dry run for checking the whole path without posting anywhere: draws a sample card and sends it
// to a queue id that doesn't exist, so the site answers "gone" (404) after accepting the pass and the picture.
export const SAMPLE = { id: "dry-run", station: "lineboard", card: { data: { stamp: "DRY RUN", rows: [{ league: "NBA", short: "AAA @ BBB", kickoff: "7:00 PM ET", mine: false, spread: { open: "BBB -2.5", now: "BBB -4.5", by: 2, toward: "BBB" }, total: { open: 220.5, now: 223.5, by: 3, up: true } }] } } };
