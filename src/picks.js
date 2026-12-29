// The Too Many Cooks Quant Dashboard at /quant/: the daily picks board (men's college basketball first).
// (It first went live at /picks/, which now redirects here. The earlier research-run page is /quant-old.)
// The board itself lives in picks/ (its own README) and is built into src/picks-board.js
// with `node scripts/site.mjs` from picks/. Nothing here changes the board's models or rules.
//
// Requests to /quant/* go to their own instance of the site's Durable Object class, named
// "picks-board". Each instance has its own SQLite database, so the board's public-data cache
// never touches the pick book ("main"). (That instance also gets the class's usual seed picks
// table on creation; nothing ever reads it.) The board's private-records route stays disabled (no session is given).
import board from "./picks-board.js";

const BASE = "/quant";
// Same rewrite the board's own Node adapter uses under a base path: only these documents,
// only the board's own root paths, never JSON, user input or outside URLs.
const REWRITE = new Set(["/", "/index.html", "/style.css", "/app.js", "/college-view.js"]);
const ROOT_PATHS = /(["'(])\/(?=api\/|fonts\/|college-snapshot\.json|app\.js|style\.css|mark\.svg)/g;

const SCHEMA =
  "CREATE TABLE IF NOT EXISTS decisions (owner text NOT NULL, id text NOT NULL, kind text NOT NULL, data text NOT NULL, stamp text NOT NULL, PRIMARY KEY(owner, id))";

// Runs the board against one SQLite database (a Durable Object's storage.sql).
export async function picksFetch(sql, request) {
  sql.exec(SCHEMA);
  // The prepare/bind/first/all/run shape the board expects from its database.
  const db = {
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
  const url = new URL(request.url);
  const inner = new URL(url.pathname.slice(BASE.length) + url.search, "https://board.local");
  const response = await board.fetch(new Request(inner.href, { method: "GET" }), { DB: db });
  if (!response.ok || !REWRITE.has(inner.pathname)) return response;
  const text = (await response.text()).replace(ROOT_PATHS, "$1" + BASE + "/");
  return new Response(text, { status: response.status, headers: response.headers });
}

// Called by the site's fetch handler for /quant, /quant/*, /picks and /picks/*.
export async function picksRoute(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/picks" || url.pathname.startsWith("/picks/"))
    return Response.redirect(url.origin + BASE + "/" + url.pathname.replace(/^\/picks\/?/, "") + url.search, 301);
  if (url.pathname === BASE) return Response.redirect(url.origin + BASE + "/" + url.search, 308);
  if (request.method !== "GET" && request.method !== "HEAD")
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  const stub = env.BOOK.get(env.BOOK.idFromName("picks-board"));
  const res = await stub.fetch(new Request(url.href, { method: "GET" }));
  const headers = new Headers(res.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(request.method === "HEAD" ? null : res.body, { status: res.status, headers });
}
