// The earlier Quant Dashboard (public/quant-old.html, at /quant-old): research runs and a simulated pick ledger, Kitchen login only.
// Everything is kept as notes in the pick book under "quant:". Until the first write, the seed
// (src/quant-seed.json: the first research run, Dec 19 2026) is what the page shows.
// History is permanent: a run is written once, the list of runs only grows, and a ledger pick's
// play, book, price and stamp can never change. Only its closing price and grade can be filled in.
import SEED from "./quant-seed.json";

const RUN_ID = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const FROZEN = ["stamped_at", "run_id", "sport", "event", "market", "selection", "book", "price", "units", "model_prob"];
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };

async function read(book, key, seed) {
  const v = await book.metaGet("quant:" + key);
  return (v && parse(v)) || seed || null;
}

// Why a new ledger can't replace the old one, or "" when it can.
export function ledgerProblem(old, next) {
  if (!next || !Array.isArray(next.picks) || !Array.isArray(next.days)) return "A ledger needs picks and days lists.";
  for (const p of old.picks) {
    const n = next.picks.find((x) => x.id === p.id);
    if (!n) return "Pick " + p.id + " is missing. Ledger picks are never removed.";
    for (const f of FROZEN) if (JSON.stringify(n[f] ?? null) !== JSON.stringify(p[f] ?? null)) return "Pick " + p.id + ": " + f + " can't change once stamped.";
    if (p.result && n.result !== p.result) return "Pick " + p.id + " is already graded.";
  }
  if (next.picks.some((p) => !p.id || !p.stamped_at || !p.selection || typeof p.price !== "number")) return "Every pick needs an id, a stamp, a selection and a price.";
  if (new Set(next.picks.map((p) => p.id)).size !== next.picks.length) return "Two picks share an id.";
  if (old.days.some((d) => !next.days.find((x) => x.date === d.date))) return "Day log entries are never removed.";
  return "";
}

// Handles /api/quant/*. Returns a Response, or null when the path isn't ours.
// canWrite: the Kitchen login, or a research run holding the QUANT_KEY secret.
export async function quantApi({ path, method, request, book, json, admin, canWrite }) {
  if (!path.startsWith("/api/quant/")) return null;
  const what = decodeURIComponent(path.slice("/api/quant/".length));
  if (method === "GET") {
    if (!admin && !canWrite) return json({ error: "Not allowed." }, 401);
    if (what === "index") return json(await read(book, "index", SEED.index));
    if (what === "ledger") return json(await read(book, "ledger", SEED.ledger));
    if (what.startsWith("run/") && RUN_ID.test(what.slice(4))) {
      const run = await read(book, "run:" + what.slice(4), SEED.runs[what.slice(4)]);
      return run ? json(run) : json({ error: "No such run." }, 404);
    }
    return json({ error: "Not found." }, 404);
  }
  if (method !== "PUT") return json({ error: "Not found." }, 404);
  if (!canWrite) return json({ error: "Not allowed." }, 401);
  const text = await request.text();
  if (text.length > 900000) return json({ error: "That is too big to store." }, 413);
  const data = parse(text);
  if (!data || typeof data !== "object") return json({ error: "Send JSON." }, 400);

  // One research run. Written once, then listed.
  if (what.startsWith("run/")) {
    const id = what.slice(4);
    if (!RUN_ID.test(id) || data.id !== id) return json({ error: "The run id must look like 2026-12-19T11:12 and match the address." }, 400);
    if (!Array.isArray(data.games) || !Array.isArray(data.intel) || !Array.isArray(data.coverage) || !Array.isArray(data.data_sources)) return json({ error: "A run needs games, intel, coverage and data_sources." }, 400);
    if (await read(book, "run:" + id, SEED.runs[id])) return json({ error: "That run is already stored. Runs are never overwritten." }, 409);
    const index = await read(book, "index", SEED.index);
    if (index.runs.length && id <= index.runs[index.runs.length - 1].id) return json({ error: "A new run must be later than the last one stored." }, 409);
    await book.metaSet("quant:run:" + id, JSON.stringify(data));
    index.runs.push({ id, label: String(data.label || id).slice(0, 60), kind: String(data.kind || "Scheduled").slice(0, 40) });
    await book.metaSet("quant:index", JSON.stringify(index));
    return json({ ok: true, runs: index.runs.length }, 201);
  }
  if (what === "ledger") {
    const why = ledgerProblem(await read(book, "ledger", SEED.ledger), data);
    if (why) return json({ error: why }, 409);
    await book.metaSet("quant:ledger", JSON.stringify({ ...data, simulated: true }));
    return json({ ok: true, picks: data.picks.length });
  }
  return json({ error: "Not found." }, 404);
}
