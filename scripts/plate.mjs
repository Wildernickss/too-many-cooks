// Draws every card waiting in the site's plating queue and sends each one back to be posted.
// Runs in GitHub Actions (see .github/workflows/plate.yml). The drawing is done by the live
// site's own cards.js in a real browser, so these cards are the same as every other card.
import puppeteer from "puppeteer-core";

const SITE = process.env.SITE || "https://toomanycooks.xyz";

async function idToken() {
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, tok = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !tok) throw new Error("No GitHub identity token available (needs permissions: id-token: write).");
  const r = await fetch(url + "&audience=" + encodeURIComponent(SITE), { headers: { authorization: "bearer " + tok } });
  if (!r.ok) throw new Error("GitHub token request failed: " + r.status);
  return (await r.json()).value;
}

const auth = { authorization: "Bearer " + (process.env.KITCHEN_TOKEN || (await idToken())) };
const q = await fetch(SITE + "/api/kitchen/queue", { headers: auth });
if (!q.ok) throw new Error("Queue: " + q.status + " " + (await q.text()).slice(0, 200));
const { items = [] } = await q.json();
console.log(items.length + " waiting");
if (!items.length) process.exit(0);

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
let failed = 0;
try {
  const page = await browser.newPage();
  await page.goto(SITE + "/plate.html", { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction("window.TMCCards && typeof TMCCards.render === 'function'", { timeout: 30000 });
  for (const it of items) {
    try {
      const b64 = await page.evaluate(async (station, card) => {
        const blob = await TMCCards.render(station, card), a = new Uint8Array(await blob.arrayBuffer());
        let s = ""; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
        return btoa(s);
      }, it.station, it.card);
      const r = await fetch(SITE + "/api/kitchen/queue/" + it.id, { method: "POST", headers: { ...auth, "content-type": "image/png" }, body: Buffer.from(b64, "base64") });
      console.log(it.station, it.id, r.status === 404 ? "already posted" : r.ok ? "posted" : "failed " + r.status);
      if (!r.ok && r.status !== 404) failed++;
    } catch (e) {
      failed++; // left in the queue: the site posts the text version once it has waited long enough
      console.error(it.station, it.id, String(e && e.message || e));
    }
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
