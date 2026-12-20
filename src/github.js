// The GitHub job that draws the scheduled cards proves who it is with a short-lived token GitHub
// signs for each run (OpenID Connect). Nothing is stored anywhere: no password, no key. The site
// checks GitHub's signature and that the run is this repo's own workflow on the main branch.

const ISSUER = "https://token.actions.githubusercontent.com";
export const AUDIENCE = "https://toomanycooks.xyz";
const REPO_ID = "1478484020"; // Wildernickss/too-many-cooks
const workflowRef = (file) => "/.github/workflows/" + file + "@refs/heads/main";

let keys = null, keysAt = 0;
async function jwks(fresh, getKeys) {
  if (!fresh && keys && Date.now() - keysAt < 3600e3) return keys;
  keys = await getKeys();
  keysAt = Date.now();
  return keys;
}
const fetchKeys = async () => {
  const r = await fetch(ISSUER + "/.well-known/jwks", { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error("jwks " + r.status);
  return (await r.json()).keys || [];
};

const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const parse = (s) => JSON.parse(new TextDecoder().decode(b64u(s)));

// True only for a token GitHub signed for this repo's given workflow (plate.yml by default) on main.
export async function fromOurWorkflow(request, env = {}, getKeys = fetchKeys, file = "plate.yml") {
  const h = request.headers.get("authorization") || "";
  if (!h.startsWith("Bearer ")) return false;
  const parts = h.slice(7).split(".");
  if (parts.length !== 3) return false;
  try {
    const head = parse(parts[0]), c = parse(parts[1]);
    if (head.alg !== "RS256" || !head.kid) return false;
    const now = Date.now() / 1000;
    if (c.iss !== ISSUER || c.aud !== AUDIENCE) return false;
    if (!(c.exp > now) || (c.nbf && c.nbf > now + 60)) return false;
    if (String(c.repository_id) !== String(env.GITHUB_REPO_ID || REPO_ID)) return false;
    if (c.ref !== "refs/heads/main" || !String(c.job_workflow_ref || "").endsWith(workflowRef(file))) return false;
    let jwk = (await jwks(false, getKeys)).find((k) => k.kid === head.kid);
    if (!jwk) jwk = (await jwks(true, getKeys)).find((k) => k.kid === head.kid); // GitHub rotated its keys
    if (!jwk || jwk.kty !== "RSA") return false;
    const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  } catch {
    return false;
  }
}
