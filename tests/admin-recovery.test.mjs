// Admin password recovery: request link, reset page, new password, expired links
// (desktop + 390px mobile). Supabase is MOCKED inside the browser (CDP Fetch
// interception of the project URL from .env): no real emails, accounts or network calls.
// All emails/passwords below are fake test values.
// Run with `npm test` (starts a private Vite server and passes TEST_BASE).
import { spawn } from "node:child_process"; import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.TEST_BASE || "http://localhost:5173/", OUT = process.argv[2] || join(ROOT, "tests", "output");
const ORIGIN = new URL(BASE).origin;
const SUPA = (readFileSync(join(ROOT, ".env"), "utf8").match(/^VITE_SUPABASE_URL=(.+)$/m) || [])[1]?.trim().replace(/\/$/, "");
if (!SUPA) { console.error("VITE_SUPABASE_URL missing in .env"); process.exit(1); }

// ---------- fake Supabase ----------
const START_PW = "old-password-1";
const ADMIN = { email: "admin@test.local", id: "11111111-1111-4111-8111-111111111111", password: START_PW, role: "admin" };
const mock = { revoked: new Set(), recoverRequests: [], updates: [], logouts: [], weak: false, rateLimit: false, calls: [] };
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
// amr records how the session was created: "recovery" for reset links, "password" for normal sign-in.
const jwt = (method, issued = Math.floor(Date.now() / 1000)) => `${b64u({ alg: "HS256", typ: "JWT" })}.${b64u({ sub: ADMIN.id, email: ADMIN.email, role: "authenticated", aud: "authenticated", exp: issued + 3600, iat: issued, amr: [{ method, timestamp: issued }], session_id: "s-" + method + issued })}.sig`;
const claims = (auth) => { try { return JSON.parse(Buffer.from((auth || "").replace(/^Bearer /i, "").split(".")[1], "base64url").toString()); } catch { return null; } };
const userObj = () => ({ id: ADMIN.id, aud: "authenticated", role: "authenticated", email: ADMIN.email, email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "GET,POST,PUT,PATCH,DELETE,OPTIONS" }];
function respond(req) {
  const u = new URL(req.url), path = u.pathname, H = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), v]));
  mock.calls.push(`${req.method} ${path}`);
  if (req.method === "OPTIONS") return [204, ""];
  const c = claims(H.authorization);
  const live = c && c.sub === ADMIN.id && !mock.revoked.has(c.session_id) && c.exp > Date.now() / 1000;
  if (path === "/auth/v1/recover" && req.method === "POST") {
    if (mock.rateLimit) return [429, { code: 429, error_code: "over_email_send_rate_limit", msg: "email rate limit exceeded" }];
    mock.recoverRequests.push({ email: JSON.parse(req.postData || "{}").email, redirectTo: u.searchParams.get("redirect_to") });
    return [200, {}]; // Supabase answers the same whether or not the account exists
  }
  if (path === "/auth/v1/token" && u.searchParams.get("grant_type") === "password") {
    const { email, password } = JSON.parse(req.postData || "{}");
    if (email !== ADMIN.email || password !== ADMIN.password) return [400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }];
    return [200, { access_token: jwt("password"), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r-pw", user: userObj() }];
  }
  if (path === "/auth/v1/user" && req.method === "GET") {
    if (!live) return [403, { code: 403, error_code: "session_not_found", msg: "Session not found" }];
    return [200, userObj()];
  }
  if (path === "/auth/v1/user" && req.method === "PUT") {
    if (!live) return [403, { code: 403, error_code: "session_not_found", msg: "Session not found" }];
    const { password } = JSON.parse(req.postData || "{}");
    mock.updates.push({ password, method: c.amr?.[0]?.method });
    if (password === ADMIN.password) return [422, { code: 422, error_code: "same_password", msg: "New password should be different from the old password." }];
    if (mock.weak) return [422, { code: 422, error_code: "weak_password", msg: "Password is known to be weak", weak_password: { reasons: ["pwned"] } }];
    ADMIN.password = password;
    return [200, userObj()];
  }
  if (path === "/auth/v1/logout") { mock.logouts.push(u.searchParams.get("scope") || "global"); if (c) mock.revoked.add(c.session_id); return [204, ""]; }
  if (path === "/rest/v1/admin_roles") {
    const want = (u.searchParams.get("user_id") || "").replace(/^eq\./, "");
    const rows = live && want === ADMIN.id ? [{ role: ADMIN.role }] : [];
    if ((H.accept || "").includes("vnd.pgrst.object")) return rows.length ? [200, rows[0]] : [406, { code: "PGRST116", message: "0 rows" }];
    return [200, rows];
  }
  return [404, { message: "not mocked: " + path }];
}

// ---------- Chrome / CDP ----------
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9343", "--hide-scrollbars", `--user-data-dir=${mkdtempSync(join(tmpdir(), "r-"))}`, "--window-size=1440,900", "about:blank"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const P = new Map(), consoleLines = [], errors = [];
for (let i = 0; i < 40; i++) { try { const t = (await (await fetch("http://127.0.0.1:9343/json")).json()).find((x) => x.type === "page"); ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); break; } catch { await sleep(250); } }
const send = (method, params = {}) => new Promise((r) => { const i = ++id; P.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && P.has(d.id)) { P.get(d.id)(d); P.delete(d.id); }
  if (d.method === "Fetch.requestPaused") {
    const [code, body] = respond(d.params.request);
    send("Fetch.fulfillRequest", { requestId: d.params.requestId, responseCode: code, responseHeaders: [...CORS, { name: "Content-Type", value: "application/json" }], body: Buffer.from(typeof body === "string" ? body : JSON.stringify(body)).toString("base64") });
  }
  if (d.method === "Runtime.consoleAPICalled") consoleLines.push(d.params.type + ": " + d.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
  if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.text + " " + (d.params.exceptionDetails.exception?.description || ""));
};
const ev = async (e) => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true })).result.result.value;
const until = async (expr, ms = 6000) => { for (let t = 0; t < ms; t += 100) { try { if (await ev(expr)) return true; } catch {} await sleep(100); } return false; };
// Always a full page load (a URL that only differs in #fragment would not reload).
const go = async (u) => { await send("Page.navigate", { url: "about:blank" }); await sleep(50); await send("Page.navigate", { url: BASE + u }); await sleep(300); await until(`document.readyState==='complete' && location.href!=='about:blank'`); };
const here = () => ev(`location.pathname+location.search+location.hash`);
const stored = () => ev(`Object.keys(localStorage).filter(k=>k.startsWith('sb-')).length`);
const visible = (sel) => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});return !!e && !e.closest('[hidden]') && getComputedStyle(e).display!=='none'})()`;
const text = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.textContent.trim()`);
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(OUT, name), Buffer.from(r.result.data, "base64")); };
mkdirSync(OUT, { recursive: true });
const R = []; const ok = (n, c, i = "") => { R.push(`${c ? "PASS" : "FAIL"}  ${n}${i ? "  — " + i : ""}`); if (process.env.DEBUG) console.error(R.at(-1)); };

const reset = async () => {
  await go("admin/login.html"); await ev(`localStorage.clear();sessionStorage.clear()`); await go("admin/forgot-password.html"); await ev(`localStorage.clear()`);
  Object.assign(mock, { recoverRequests: [], updates: [], logouts: [], weak: false, rateLimit: false, calls: [] }); mock.revoked.clear(); ADMIN.password = START_PW;
};
// What Supabase appends to redirectTo after a user clicks the email link (implicit flow).
const recoveryLink = (token = jwt("recovery")) => `admin/reset-password.html#access_token=${token}&expires_at=${Math.floor(Date.now() / 1000) + 3600}&expires_in=3600&refresh_token=r-rec&token_type=bearer&type=recovery`;
const openValidLink = async () => { await go(recoveryLink()); return until(visible("#resetForm"), 8000); };
const fill = (a, b) => ev(`(()=>{document.getElementById('newPassword').value=${JSON.stringify(a)};document.getElementById('confirmPassword').value=${JSON.stringify(b)};document.getElementById('submitBtn').click()})()`);

await send("Page.enable"); await send("Runtime.enable");
await send("Fetch.enable", { patterns: [{ urlPattern: SUPA + "/*" }] });

for (const mode of ["desktop", "mobile"]) {
  if (mode === "mobile") await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  const T = `[${mode}] `;

  // ---- login page links to recovery ----
  await reset(); await go("admin/login.html");
  ok(T + "login page has 'Forgot password?' → forgot-password.html", await ev(`(()=>{const a=document.querySelector('.field-link');return a&&a.textContent.trim()==='Forgot password?'&&a.getAttribute('href')==='forgot-password.html'})()`));
  await ev(`document.querySelector('.field-link').click()`);
  ok(T + "link opens the request page", await until(`location.pathname==='/admin/forgot-password.html'`));

  // ---- request a reset email ----
  await until(`!!document.getElementById('forgotForm') && document.readyState==='complete'`);
  await ev(`(()=>{document.getElementById('email').value='not-an-email';document.getElementById('submitBtn').click()})()`); await sleep(200);
  ok(T + "request: invalid email rejected locally", await text("#formError") === "Enter a valid email address." && mock.recoverRequests.length === 0);
  await ev(`(()=>{document.getElementById('email').value='  admin@test.local ';document.getElementById('submitBtn').click()})()`);
  await until(visible("#notice"));
  const req = mock.recoverRequests[0] || {};
  ok(T + "request: resetPasswordForEmail called once with trimmed email", mock.recoverRequests.length === 1 && req.email === "admin@test.local", JSON.stringify(mock.recoverRequests));
  ok(T + "request: redirectTo = origin + /admin/reset-password.html", req.redirectTo === ORIGIN + "/admin/reset-password.html", req.redirectTo);
  ok(T + "request: neutral confirmation, form hidden", (await text("#notice")).startsWith("If that email belongs to an admin account") && !(await ev(visible("#forgotForm"))));
  await go("admin/forgot-password.html");
  await ev(`(()=>{document.getElementById('email').value='nobody@test.local';document.getElementById('submitBtn').click()})()`); await until(visible("#notice"));
  ok(T + "request: unknown email gets the identical message (no account probing)", (await text("#notice")).startsWith("If that email belongs to an admin account"));
  await go("admin/forgot-password.html"); mock.rateLimit = true;
  await ev(`(()=>{document.getElementById('email').value='admin@test.local';document.getElementById('submitBtn').click()})()`); await until(visible("#formError"));
  ok(T + "request: rate limit explained", (await text("#formError")).startsWith("Too many reset requests"));
  mock.rateLimit = false;
  if (mode === "mobile") { await go("admin/forgot-password.html"); await shot("mobile-admin-forgot.png"); }

  // ---- valid recovery link ----
  await reset();
  ok(T + "valid recovery link shows the new-password form", await openValidLink());
  ok(T + "form names the account", await text("#resetEmail") === ADMIN.email);
  ok(T + "tokens removed from the address bar", !(await ev(`location.hash`)) && await here() === "/admin/reset-password.html", await here());
  ok(T + "recovery session cannot open the admin dashboard", await (async () => { await go("admin/index.html"); return until(`location.pathname==='/admin/reset-password.html'`); })(), await here());
  ok(T + "already-established recovery session: form shown again on reload", await until(visible("#resetForm"), 8000));
  await shot(`${mode}-admin-reset-form.png`);

  // ---- validation ----
  mock.updates = [];
  await fill("short", "short"); await sleep(150);
  ok(T + "too short rejected locally", await text("#formError") === "Use at least 8 characters." && mock.updates.length === 0);
  await fill("new-password-2", "new-password-3"); await sleep(150);
  ok(T + "mismatch rejected locally, nothing sent", await text("#formError") === "The passwords don't match." && mock.updates.length === 0 && await ev(`document.getElementById('confirmPassword').getAttribute('aria-invalid')`) === "true");
  await fill("x".repeat(73), "x".repeat(73)); await sleep(150);
  ok(T + "over 72 characters rejected locally", await text("#formError") === "Use at most 72 characters." && mock.updates.length === 0);
  await fill(START_PW, START_PW); await until(visible("#formError"));
  ok(T + "same as old password → server error shown", await until(`document.getElementById('formError').textContent==='Choose a password different from your current one.'`), await text("#formError"));
  mock.weak = true; await fill("password123", "password123"); await sleep(400);
  ok(T + "weak password → server error shown", (await text("#formError")).startsWith("That password is too weak"), await text("#formError"));
  mock.weak = false;
  await shot(`${mode}-admin-reset-error.png`);

  // ---- successful update ----
  mock.updates = []; mock.logouts = [];
  await fill("brand-new-pass-9", "brand-new-pass-9");
  await until(visible("#success"));
  ok(T + "success message shown, form cleared", (await text("#success")).startsWith("Your password has been changed") && !(await ev(visible("#resetForm"))) && await ev(`document.getElementById('newPassword').value===''`));
  ok(T + "updateUser sent once, with the recovery session", mock.updates.length === 1 && mock.updates[0].method === "recovery", JSON.stringify(mock.updates.map((x) => x.method)));
  ok(T + "signed out everywhere afterwards", await until(`Object.keys(localStorage).filter(k=>k.startsWith('sb-')).length===0`) && mock.logouts.includes("global"), mock.logouts.join());
  ok(T + "redirected to login with confirmation", await until(`location.pathname==='/admin/login.html'`, 5000) && (await here()) === "/admin/login.html?reason=password-updated" && await until(`document.getElementById('notice').textContent==='Your password has been changed. Sign in with your new password.'`), await here());

  // ---- normal login still works (with the new password) ----
  await ev(`(()=>{document.getElementById('email').value=${JSON.stringify(ADMIN.email)};document.getElementById('password').value=${JSON.stringify(START_PW)};document.getElementById('submitBtn').click()})()`);
  ok(T + "old password no longer works", await until(`document.getElementById('formError').textContent==='Incorrect email or password.'`));
  await ev(`(()=>{document.getElementById('email').value=${JSON.stringify(ADMIN.email)};document.getElementById('password').value='brand-new-pass-9';document.getElementById('submitBtn').click()})()`);
  ok(T + "normal login + role check still work", await until(`location.pathname==='/admin/index.html' && !document.documentElement.classList.contains('auth-pending')`, 8000) && await text("#adminRole") === "Admin", await here());

  // ---- normal (non-recovery) session on the reset page ----
  await go("admin/reset-password.html");
  ok(T + "signed in normally: reset form refused", await until(visible("#invalid")) && !(await ev(visible("#resetForm"))) && (await text("#invalidMsg")).startsWith("Open the reset link from your email"));
  ok(T + "…and that session is left intact", await stored() === 1 && await (async () => { await go("admin/index.html"); return until(`location.pathname==='/admin/index.html' && !document.documentElement.classList.contains('auth-pending')`); })());

  // ---- expired / invalid / missing links ----
  await reset();
  await go("admin/reset-password.html#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
  ok(T + "expired link (otp_expired) → clear message + new-link button", await until(visible("#invalid")) && (await text("#invalidMsg")).startsWith("This reset link has expired") && await ev(`document.querySelector('#invalid a').getAttribute('href')`) === "forgot-password.html");
  ok(T + "expired link: no form, error removed from URL", !(await ev(visible("#resetForm"))) && !(await ev(`location.hash`)));
  await shot(`${mode}-admin-reset-expired.png`);
  await go("admin/reset-password.html#error=access_denied&error_code=bad_jwt&error_description=Invalid");
  ok(T + "other link error → invalid message", await until(visible("#invalid")) && (await text("#invalidMsg")).startsWith("This reset link is invalid"));
  const dead = jwt("recovery"); mock.revoked.add(claims("Bearer " + dead).session_id);
  await go(recoveryLink(dead));
  ok(T + "revoked/used token in link → invalid, no form", await until(visible("#invalid")) && (await text("#invalidMsg")).startsWith("This reset link is invalid") && !(await ev(visible("#resetForm"))) && !(await ev(`location.hash`)));
  ok(T + "…and nothing stored", await stored() === 0);
  await go(recoveryLink("not-a-jwt"));
  ok(T + "malformed token → invalid", await until(visible("#invalid")) && !(await ev(visible("#resetForm"))));
  await reset(); await go("admin/reset-password.html");
  ok(T + "no link at all → 'open the link from your email'", await until(visible("#invalid")) && (await text("#invalidMsg")).startsWith("Open the reset link from your email"));
  // session expires between opening the link and submitting
  await reset(); await openValidLink();
  const c = claims("Bearer " + (await ev(`JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('sb-')))).access_token`)));
  mock.revoked.add(c.session_id);
  await fill("another-pass-11", "another-pass-11");
  ok(T + "session expired before submit → link-expired message", await until(visible("#invalid")) && (await text("#invalidMsg")).startsWith("This reset link has expired") && ADMIN.password === START_PW);

  // ---- layout ----
  await reset(); await openValidLink();
  const L = await ev(`(()=>({ow:document.documentElement.scrollWidth>innerWidth,h:Math.round(document.getElementById('newPassword').getBoundingClientRect().height),fs:getComputedStyle(document.getElementById('newPassword')).fontSize,ac:document.getElementById('newPassword').autocomplete+'/'+document.getElementById('confirmPassword').autocomplete,noindex:document.querySelector('meta[name=robots]').content}))()`);
  ok(T + "reset layout: no overflow, 44px+ fields, 16px text, new-password autocomplete, noindex", !L.ow && L.h >= 44 && L.fs === "16px" && L.ac === "new-password/new-password" && L.noindex === "noindex, nofollow", JSON.stringify(L));
}

const secrets = [START_PW, "brand-new-pass-9", "new-password-2", "another-pass-11", "access_token", "refresh_token", "eyJ", ADMIN.email];
const leaks = consoleLines.filter((l) => secrets.some((s) => l.includes(s)));
ok("console never shows passwords, tokens or emails", leaks.length === 0, leaks.slice(0, 3).join(" | "));
ok("no uncaught JS errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(R.join("\n")); console.log(`\n${R.filter((x) => x.startsWith("PASS")).length}/${R.length} passed`);
ws.close(); chrome.kill(); process.exit(R.some((x) => x.startsWith("FAIL")) ? 1 : 0);
