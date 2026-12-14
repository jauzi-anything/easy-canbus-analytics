// Smoke test for the production Nginx Docker container (health, SPA fallback, PWA, security & cache headers).
// Usage: BASE_URL=http://127.0.0.1:3000 node scripts/docker-smoke.mjs
const BASE = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function waitForHealth(timeoutMs = 15000) {
  const start = Date.now();
  let lastErr = null;
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/healthz`);
      if (r.status === 200) return r;
      lastErr = new Error(`/healthz returned ${r.status}`);
    } catch (e) {
      lastErr = e;
    }
    await new Promise((res) => setTimeout(res, 300));
  }
  throw new Error(`Container not ready at ${BASE}/healthz within ${timeoutMs} ms: ${lastErr}`);
}

function checkSecurityHeaders(path, headers) {
  assert(headers.get("cross-origin-opener-policy") === "same-origin", `${path}: missing COOP=same-origin`);
  assert(headers.get("cross-origin-embedder-policy") === "require-corp", `${path}: missing COEP=require-corp`);
  const csp = headers.get("content-security-policy") || "";
  assert(csp.includes("default-src 'self'") && csp.includes("font-src 'self' data:") && csp.includes("worker-src 'self' blob:"), `${path}: unexpected CSP (${csp})`);
  assert(headers.get("referrer-policy") === "no-referrer", `${path}: missing Referrer-Policy=no-referrer`);
  assert(headers.get("x-content-type-options") === "nosniff", `${path}: missing X-Content-Type-Options=nosniff`);
}

async function main() {
  const health = await waitForHealth();
  const healthBody = (await health.text()).trim();
  assert(healthBody === "ok", `/healthz expected "ok", got "${healthBody}"`);
  console.log("ok  GET /healthz -> 200 ok");

  const home = await fetch(`${BASE}/`);
  assert(home.status === 200, `/ expected 200, got ${home.status}`);
  assert((home.headers.get("content-type") || "").includes("text/html"), `/ expected text/html`);
  checkSecurityHeaders("/", home.headers);
  assert((home.headers.get("cache-control") || "").includes("no-cache"), `/ expected Cache-Control: no-cache`);
  const html = await home.text();
  assert(html.includes("<div id=\"root\">"), `/ body missing #root`);
  console.log("ok  GET / -> 200 + security headers + no-cache");

  const assetMatch = html.match(/\/assets\/[^"']+\.js/);
  assert(assetMatch, `Could not find /assets/*.js reference in index.html`);
  const assetPath = assetMatch[0];
  const asset = await fetch(`${BASE}${assetPath}`);
  assert(asset.status === 200, `${assetPath} expected 200, got ${asset.status}`);
  checkSecurityHeaders(assetPath, asset.headers);
  assert((asset.headers.get("cache-control") || "").includes("immutable"), `${assetPath} expected Cache-Control immutable`);
  console.log(`ok  GET ${assetPath} -> 200 + security headers + immutable`);

  const spa = await fetch(`${BASE}/analyses/sample`);
  assert(spa.status === 200, `/analyses/sample expected 200, got ${spa.status}`);
  assert((spa.headers.get("content-type") || "").includes("text/html"), `/analyses/sample expected SPA index.html`);
  checkSecurityHeaders("/analyses/sample", spa.headers);
  assert((spa.headers.get("cache-control") || "").includes("no-cache"), `/analyses/sample expected no-cache`);
  console.log("ok  GET /analyses/sample -> 200 SPA fallback + security headers");

  for (const p of ["/sw.js", "/manifest.webmanifest"]) {
    const res = await fetch(`${BASE}${p}`);
    assert(res.status === 200, `${p} expected 200, got ${res.status}`);
    checkSecurityHeaders(p, res.headers);
    assert((res.headers.get("cache-control") || "").includes("no-cache"), `${p} expected no-cache`);
    console.log(`ok  GET ${p} -> 200 + security headers + no-cache`);
  }

  const missing = await fetch(`${BASE}/assets/does-not-exist-404.js`);
  assert(missing.status === 404, `Missing asset expected 404, got ${missing.status}`);
  console.log("ok  GET /assets/does-not-exist-404.js -> 404");

  console.log("Docker smoke test passed.");
}

main().catch((err) => {
  console.error("Docker smoke test failed:", err.message || err);
  process.exit(1);
});
