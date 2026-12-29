// The Too Many Cooks daily picks board at /picks/ (men's college basketball first).
// The board itself lives in picks/ (its own README) and is built into src/picks-board.js
// with `node scripts/site.mjs` from picks/. Nothing here changes the board's models or rules.
//
// Requests to /picks/* go to one PicksBoard Durable Object. It keeps the board's public-data
// cache in its own SQLite database, apart from the pick book, so game data never mixes with
// the site's records. The board's private-records route stays disabled (no session is given).
import { DurableObject } from "cloudflare:workers";
import board from "./picks-board.js";

const BASE = "/picks";
// Same rewrite the board's own Node adapter uses under a base path: only these documents,
// only the board's own root paths, never JSON, user input or outside URLs.
const REWRITE = new Set(["/", "/index.html", "/style.css", "/app.js", "/college-view.js"]);
const ROOT_PATHS = /(["'(])\/(?=api\/|fonts\/|college-snapshot\.json|app\.js|style\.css|mark\.svg)/g;

const SCHEMA =
  "CREATE TABLE IF NOT EXISTS decisions (owner text NOT NULL, id text NOT NULL, kind text NOT NULL, data text NOT NULL, stamp text NOT NULL, PRIMARY KEY(owner, id))";

export class PicksBoard extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec(SCHEMA);
    // The prepare/bind/first/all/run shape the board expects from its database.
    this.db = {
      prepare(query) {
        return {
          bind(...params) {
            return {
              first: async () => sql.exec(query, ...params).toArray()[0] ?? null,
              all: async () => ({ results: sql.exec(query, ...params).toArray() }),
              run: async () => {
                const c = sql.exec(query, ...params);
                c.toArray();
                return { meta: { changes: c.rowsWritten } };
              },
            };
          },
        };
      },
    };
  }
  async fetch(request) {
    const url = new URL(request.url);
    const inner = new URL(url.pathname.slice(BASE.length) + url.search, "https://board.local");
    const response = await board.fetch(new Request(inner.href, { method: "GET" }), { DB: this.db });
    if (!response.ok || !REWRITE.has(inner.pathname)) return response;
    const text = (await response.text()).replace(ROOT_PATHS, "$1" + BASE + "/");
    return new Response(text, { status: response.status, headers: response.headers });
  }
}

// Called by the site's fetch handler for /picks and /picks/*.
export async function picksRoute(request, env) {
  const url = new URL(request.url);
  if (url.pathname === BASE) return Response.redirect(url.origin + BASE + "/" + url.search, 308);
  if (request.method !== "GET" && request.method !== "HEAD")
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  const stub = env.PICKS.get(env.PICKS.idFromName("board"));
  const res = await stub.fetch(new Request(url.href, { method: "GET" }));
  const headers = new Headers(res.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(request.method === "HEAD" ? null : res.body, { status: res.status, headers });
}
