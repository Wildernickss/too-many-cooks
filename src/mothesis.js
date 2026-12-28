// Dr. Mothesis's bot (public/mothesis.html): a private monitor, Kitchen login only.
// The bot runs on the owner's own computer and reports here once a minute with the MOTHESIS_KEY secret.
// The site keeps only his latest report and the off switch. It holds no exchange key and can't place an
// order: the most this page can do to the bot is tell it to stop, or let it go on.
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };

export async function mothesisApi({ path, method, request, book, json, admin, bot }) {
  const sub = path.slice("/api/mothesis".length);
  const off = async () => (await book.metaGet("mothesis:off")) === "1";
  // "Same bet?" answers for the arbitrage watcher: { pair id: true or false }, newest 200.
  const pairs = async () => parse((await book.metaGet("mothesis:pairs")) || "") || {};
  if (sub === "" && method === "PUT") {
    if (!bot) return json({ error: "Not allowed." }, 401);
    const text = await request.text();
    if (text.length > 400000) return json({ error: "That report is too big." }, 413);
    const d = parse(text);
    if (!d || typeof d !== "object" || !Array.isArray(d.open) || !Array.isArray(d.done) || !Array.isArray(d.curve)) return json({ error: "That isn't a bot report." }, 400);
    await book.metaSet("mothesis:report", JSON.stringify({ ...d, received: new Date().toISOString() }));
    return json({ ok: true, off: await off(), pairs: await pairs() });
  }
  if (!admin) return json({ error: "Not allowed." }, 401);
  if (sub === "" && method === "GET") {
    const d = parse((await book.metaGet("mothesis:report")) || "");
    return json({ ...(d || { empty: true }), off_wanted: await off(), said: await pairs() });
  }
  if (sub === "/off" && method === "POST") {
    const b = parse(await request.text());
    if (!b || typeof b.off !== "boolean") return json({ error: "Say off: true or false." }, 400);
    await book.metaSet("mothesis:off", b.off ? "1" : "0");
    return json({ off: b.off });
  }
  if (sub === "/pair" && method === "POST") {
    const b = parse(await request.text());
    if (!b || typeof b.ok !== "boolean" || typeof b.id !== "string" || !b.id || b.id.length > 300) return json({ error: "Say id and ok." }, 400);
    const all = Object.entries(await pairs()).filter(([id]) => id !== b.id);
    await book.metaSet("mothesis:pairs", JSON.stringify(Object.fromEntries([...all, [b.id, b.ok]].slice(-200))));
    return json({ ok: true });
  }
  return json({ error: "Not found." }, 404);
}
