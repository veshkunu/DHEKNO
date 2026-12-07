// Admin authentication: login, role check, route protection, logout (desktop + 390px mobile).
// Supabase is MOCKED inside the browser (CDP Fetch interception of the project URL from
// .env), so this suite never contacts the real Supabase project and needs no real accounts.
// All emails/passwords below are fake test values. Only the project URL is read from .env.
// Run with `npm test` (starts a private Vite server and passes TEST_BASE).
import { spawn } from "node:child_process"; import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.TEST_BASE || "http://localhost:5173/", OUT = process.argv[2] || join(ROOT, "tests", "output");
const SUPA = (readFileSync(join(ROOT, ".env"), "utf8").match(/^VITE_SUPABASE_URL=(.+)$/m) || [])[1]?.trim().replace(/\/$/, "");
if (!SUPA) { console.error("VITE_SUPABASE_URL missing in .env"); process.exit(1); }

// ---------- fake Supabase ----------
const USERS = {
  "admin@test.local": { id: "11111111-1111-4111-8111-111111111111", password: "correct-horse-1", role: "admin" },
  "super@test.local": { id: "22222222-2222-4222-8222-222222222222", password: "correct-horse-2", role: "super_admin" },
  "viewer@test.local": { id: "33333333-3333-4333-8333-333333333333", password: "correct-horse-3", role: null },     // no admin_roles row
  "editor@test.local": { id: "44444444-4444-4444-8444-444444444444", password: "correct-horse-4", role: "editor" },  // unknown role
};
const mock = { revoked: new Set(), roleError: false, userError: false, userDelay: 0, calls: [] };
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwtFor = (u, email) => `${b64u({ alg: "HS256", typ: "JWT" })}.${b64u({ sub: u.id, email, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600, session_id: "s-" + u.id })}.sig`;
const userObj = (u, email) => ({ id: u.id, aud: "authenticated", role: "authenticated", email, email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
const decodeSub = (tok) => { try { return JSON.parse(Buffer.from(tok.split(".")[1], "base64url").toString()).sub; } catch { return null; } };
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "GET,POST,PATCH,DELETE,OPTIONS" }];
function respond(req) {
  const u = new URL(req.url), path = u.pathname, H = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), v]));
  mock.calls.push(`${req.method} ${path}`);
  if (req.method === "OPTIONS") return [204, ""];
  if (path === "/auth/v1/token" && u.searchParams.get("grant_type") === "password") {
    const { email, password } = JSON.parse(req.postData || "{}"); const usr = USERS[email];
    if (!usr || usr.password !== password) return [400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }];
    const access_token = jwtFor(usr, email);
    return [200, { access_token, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r-" + usr.id, user: userObj(usr, email) }];
  }
  if (path === "/auth/v1/user") {
    if (mock.userError) return [503, { message: "upstream unavailable" }];
    const sub = decodeSub((H.authorization || "").replace(/^Bearer /i, ""));
    const entry = Object.entries(USERS).find(([, x]) => x.id === sub);
    if (!entry || mock.revoked.has(sub)) return [403, { code: 403, error_code: "session_not_found", msg: "Session from session_id claim in JWT does not exist" }];
    return [200, userObj(entry[1], entry[0]), mock.userDelay];
  }
  if (path === "/auth/v1/logout") { const sub = decodeSub((H.authorization || "").replace(/^Bearer /i, "")); if (sub) mock.revoked.add(sub); return [204, ""]; }
  if (path === "/rest/v1/admin_roles") {
    if (mock.roleError) return [500, { code: "XX000", message: "internal error" }];
    const sub = decodeSub((H.authorization || "").replace(/^Bearer /i, ""));
    const want = (u.searchParams.get("user_id") || "").replace(/^eq\./, "");
    // Mirrors the expected RLS: a signed-in user can read only their own row.
    const entry = Object.values(USERS).find((x) => x.id === want && x.id === sub);
    const rows = entry && entry.role ? [{ role: entry.role }] : [];
    if ((H.accept || "").includes("vnd.pgrst.object")) return rows.length ? [200, rows[0]] : [406, { code: "PGRST116", message: "0 rows" }];
    return [200, rows];
  }
  return [404, { message: "not mocked: " + path }];
}

// ---------- Chrome / CDP ----------
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9341", "--hide-scrollbars", `--user-data-dir=${mkdtempSync(join(tmpdir(), "a-"))}`, "--window-size=1440,900", "about:blank"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const P = new Map(), W = [], consoleLines = [], errors = [];
for (let i = 0; i < 40; i++) { try { const t = (await (await fetch("http://127.0.0.1:9341/json")).json()).find((x) => x.type === "page"); ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); break; } catch { await sleep(250); } }
const send = (method, params = {}) => new Promise((r) => { const i = ++id; P.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
ws.onmessage = async (m) => {
  const d = JSON.parse(m.data);
  if (d.id && P.has(d.id)) { P.get(d.id)(d); P.delete(d.id); }
  if (d.method === "Fetch.requestPaused") {
    const [code, body, delay] = respond(d.params.request);
    if (delay) await sleep(delay);
    send("Fetch.fulfillRequest", { requestId: d.params.requestId, responseCode: code, responseHeaders: [...CORS, { name: "Content-Type", value: "application/json" }], body: Buffer.from(typeof body === "string" ? body : JSON.stringify(body)).toString("base64") });
  }
  if (d.method === "Runtime.consoleAPICalled") consoleLines.push(d.params.type + ": " + d.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
  if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.text + " " + (d.params.exceptionDetails.exception?.description || ""));
  if (d.method) W.filter((w) => w.m === d.method).forEach((w) => { w.r(d); W.splice(W.indexOf(w), 1); });
};
const ev = async (e) => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true })).result.result.value;
const until = async (expr, ms = 5000) => { for (let t = 0; t < ms; t += 100) { try { if (await ev(expr)) return true; } catch {} await sleep(100); } return false; };
const go = async (u) => { await send("Page.navigate", { url: BASE + u }); await sleep(300); await until(`document.readyState==='complete'`); };
const here = () => ev(`location.pathname+location.search`);
const stored = () => ev(`Object.keys(localStorage).filter(k=>k.startsWith('sb-')).length`);
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(OUT, name), Buffer.from(r.result.data, "base64")); };
mkdirSync(OUT, { recursive: true });
const R = []; const ok = (n, c, i = "") => { R.push(`${c ? "PASS" : "FAIL"}  ${n}${i ? "  — " + i : ""}`); if (process.env.DEBUG) console.error(R.at(-1)); };

async function login(email, password) {
  await go("admin/login.html");
  await until(`!!document.getElementById('loginForm')`);
  await ev(`(()=>{document.getElementById('email').value=${JSON.stringify(email)};document.getElementById('password').value=${JSON.stringify(password)};document.getElementById('submitBtn').click()})()`);
}
const reset = async () => { await go("admin/login.html"); await ev(`localStorage.clear()`); await go("admin/login.html"); await ev(`localStorage.clear()`); mock.revoked.clear(); mock.roleError = false; mock.userError = false; mock.userDelay = 0; mock.calls = []; };

await send("Page.enable"); await send("Runtime.enable");
await send("Fetch.enable", { patterns: [{ urlPattern: SUPA + "/*" }] });

for (const mode of ["desktop", "mobile"]) {
  if (mode === "mobile") await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  const T = `[${mode}] `;

  // ---- direct access without a session ----
  await reset();
  await go("admin/index.html");
  ok(T + "direct access, signed out → login page", await until(`location.pathname==='/admin/login.html'`) && await here() === "/admin/login.html?reason=signed-out", await here());
  ok(T + "signed-out notice shown", await ev(`document.getElementById('notice').textContent`) === "Your session has ended. Please sign in again.");
  const raw = await (await fetch(BASE + "admin/index.html")).text();
  ok(T + "protected page HTML starts hidden (auth-pending)", /<html lang="en" class="auth-pending">/.test(raw));
  mock.userDelay = 1500; await ev(`localStorage.clear()`);
  await login("admin@test.local", USERS["admin@test.local"].password);
  await until(`location.pathname==='/admin/index.html' && !document.documentElement.classList.contains('auth-pending')`, 10000);
  mock.userDelay = 1500;
  await ev(`window.__old=1`); await send("Page.reload");
  await until(`!window.__old && !!document.querySelector('.admin-shell')`, 3000);
  const hid = await ev(`document.documentElement.className+'|'+getComputedStyle(document.querySelector('.admin-shell')).display+'|'+getComputedStyle(document.querySelector('.admin-checking')).display+'|'+document.readyState+'|'+location.pathname`);
  ok(T + "content hidden while access is being checked", hid.startsWith("auth-pending|none|") && !hid.includes("|none|none|"), hid);
  await until(`!document.documentElement.classList.contains('auth-pending')`, 5000); mock.userDelay = 0;

  // ---- invalid credentials ----
  await reset();
  await login("admin@test.local", "wrong-password");
  await until(`!document.getElementById('formError').hidden`);
  ok(T + "invalid credentials → generic error", await ev(`document.getElementById('formError').textContent`) === "Incorrect email or password.");
  ok(T + "invalid credentials: stays on login, password cleared, no session", await here() === "/admin/login.html" && await ev(`document.getElementById('password').value`) === "" && await stored() === 0);
  await login("nobody@test.local", "whatever-123"); await until(`!document.getElementById('formError').hidden`);
  ok(T + "unknown email → same generic error (no account probing)", await ev(`document.getElementById('formError').textContent`) === "Incorrect email or password.");
  await go("admin/login.html"); mock.calls = []; await ev(`document.getElementById('submitBtn').click()`); await sleep(300);
  ok(T + "empty form → validation message, nothing sent", await ev(`document.getElementById('formError').textContent`) === "Enter your email and password." && !mock.calls.some((c) => c.includes("/token")), mock.calls.join(", "));

  // ---- authenticated user with no admin_roles row / unknown role ----
  for (const email of ["viewer@test.local", "editor@test.local"]) {
    await reset();
    await login(email, USERS[email].password);
    await until(`!document.getElementById('formError').hidden`);
    ok(T + `${email.split("@")[0]} (${USERS[email].role ?? "no role"}) → access refused`, await ev(`document.getElementById('formError').textContent`) === "This account doesn't have admin access." && await here() === "/admin/login.html");
    ok(T + `${email.split("@")[0]}: signed back out (session removed + logout sent)`, await stored() === 0 && mock.calls.includes("POST /auth/v1/logout"), mock.calls.join(", "));
    await go("admin/index.html"); await until(`location.pathname==='/admin/login.html'`);
    ok(T + `${email.split("@")[0]}: protected page still blocked`, (await here()).startsWith("/admin/login.html"));
  }

  // ---- successful login ----
  for (const [email, label] of [["admin@test.local", "Admin"], ["super@test.local", "Super admin"]]) {
    await reset();
    await login(email, USERS[email].password);
    const arrived = await until(`location.pathname==='/admin/index.html' && !document.documentElement.classList.contains('auth-pending')`, 8000);
    ok(T + `${label}: login → admin home`, arrived, await here());
    ok(T + `${label}: role label from database`, await ev(`document.getElementById('adminRole').textContent`) === label);
    ok(T + `${label}: role fetched for this user`, mock.calls.filter((c) => c === "GET /rest/v1/admin_roles").length >= 1 && mock.calls.includes("GET /auth/v1/user"));
  }
  ok(T + "email shown on desktop only", await ev(`getComputedStyle(document.getElementById('adminEmail')).display`) === (mode === "desktop" ? "inline" : "none"));
  await shot(`${mode}-admin-home.png`);

  // ---- session persists across reload and is re-verified ----
  mock.calls = []; await ev(`window.__old=1`); await send("Page.reload");
  await until(`!window.__old && document.readyState==='complete' && !document.documentElement.classList.contains('auth-pending')`);
  ok(T + "reload keeps access, re-verified with server", await here() === "/admin/index.html" && mock.calls.includes("GET /auth/v1/user") && mock.calls.includes("GET /rest/v1/admin_roles"), mock.calls.join(", "));
  // ---- signed-in visit to login skips the form ----
  await go("admin/login.html");
  ok(T + "already signed in: login page forwards to admin home", await until(`location.pathname==='/admin/index.html'`));

  // ---- browser-supplied role is ignored ----
  await reset();
  await login("viewer@test.local", USERS["viewer@test.local"].password); await until(`!document.getElementById('formError').hidden`);
  await ev(`localStorage.setItem('role','super_admin');localStorage.setItem('admin_role','super_admin')`);
  await go("admin/index.html?role=super_admin");
  ok(T + "role in localStorage / URL is ignored", await until(`location.pathname==='/admin/login.html'`), await here());

  // ---- forged / expired session token ----
  await reset();
  const forged = jwtFor({ id: "99999999-9999-4999-8999-999999999999" }, "x@test.local");
  const key = `sb-${new URL(SUPA).hostname.split(".")[0]}-auth-token`;
  await ev(`localStorage.setItem(${JSON.stringify(key)}, JSON.stringify({access_token:${JSON.stringify(forged)},token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'x',user:{id:'99999999-9999-4999-8999-999999999999',aud:'authenticated',email:'x@test.local'}}))`);
  await go("admin/index.html");
  ok(T + "forged/expired session rejected by server check → login", await until(`location.pathname==='/admin/login.html'`) && (await here()).includes("reason=signed-out"), await here());
  ok(T + "stale session removed from storage", await stored() === 0);

  // ---- role revoked / session revoked while the page is open ----
  await reset();
  await login("admin@test.local", USERS["admin@test.local"].password); await until(`location.pathname==='/admin/index.html' && !document.documentElement.classList.contains('auth-pending')`, 8000);
  USERS["admin@test.local"].role = null;
  await ev(`document.dispatchEvent(new Event('visibilitychange'))`);
  ok(T + "role removed mid-session → kicked out on next check", await until(`location.pathname==='/admin/login.html'`) && (await here()).includes("reason=not-authorized"), await here());
  USERS["admin@test.local"].role = "admin";
  await reset();
  await login("admin@test.local", USERS["admin@test.local"].password); await until(`location.pathname==='/admin/index.html' && !document.documentElement.classList.contains('auth-pending')`, 8000);
  mock.revoked.add(USERS["admin@test.local"].id);
  await ev(`document.dispatchEvent(new Event('visibilitychange'))`);
  ok(T + "session revoked elsewhere → back to login", await until(`location.pathname==='/admin/login.html'`) && (await here()).includes("reason=signed-out"), await here());
  mock.revoked.clear();

  // ---- role lookup failure denies safely ----
  await reset(); mock.roleError = true;
  await login("admin@test.local", USERS["admin@test.local"].password); await until(`!document.getElementById('formError').hidden`);
  ok(T + "role lookup error → access denied, not granted", await here() === "/admin/login.html" && await ev(`document.getElementById('formError').textContent`) === "Something went wrong. Check your connection and try again." && await stored() === 0);
  mock.roleError = false;

  // ---- Auth server unreachable: deny, but keep the session (no surprise logout) ----
  await reset();
  await login("admin@test.local", USERS["admin@test.local"].password); await until(`location.pathname==='/admin/index.html' && !document.documentElement.classList.contains('auth-pending')`, 8000);
  mock.userError = true;
  await go("admin/index.html");
  ok(T + "auth server error → denied with 'couldn't verify', session kept", await until(`location.pathname==='/admin/login.html'`) && (await here()).includes("reason=error") && await stored() === 1, await here());
  mock.userError = false;
  await go("admin/login.html");
  ok(T + "once the server is back, the kept session works again", await until(`location.pathname==='/admin/index.html'`));

  // ---- logout ----
  await reset();
  await login("admin@test.local", USERS["admin@test.local"].password); await until(`location.pathname==='/admin/index.html' && !document.documentElement.classList.contains('auth-pending')`, 8000);
  mock.calls = [];
  await ev(`document.getElementById('logoutBtn').click()`);
  ok(T + "logout → login page with confirmation", await until(`location.pathname==='/admin/login.html'`) && await here() === "/admin/login.html?reason=logged-out" && await until(`document.getElementById('notice').textContent==='You have signed out.'`), await here());
  ok(T + "logout clears session and revokes on server", await stored() === 0 && mock.calls.includes("POST /auth/v1/logout"), mock.calls.join(", "));
  await go("admin/index.html");
  ok(T + "after logout, protected page redirects again", await until(`location.pathname==='/admin/login.html'`));
  await send("Page.navigate", { url: BASE + "admin/login.html" }); await sleep(300);
  await ev(`history.back()`); await sleep(1500);
  ok(T + "Back after logout does not reveal the admin page", (await here()).startsWith("/admin/login.html") || await ev(`document.documentElement.classList.contains('auth-pending')`), await here());

  // ---- redirect target (next) is restricted to admin pages ----
  for (const bad of ["https://evil.example/", "//evil.example", "javascript:alert(1)", "../index.html"]) {
    await reset();
    await go("admin/login.html?next=" + encodeURIComponent(bad));
    await ev(`(()=>{document.getElementById('email').value='admin@test.local';document.getElementById('password').value=${JSON.stringify(USERS["admin@test.local"].password)};document.getElementById('submitBtn').click()})()`);
    ok(T + `next=${bad} ignored → admin home`, await until(`location.pathname==='/admin/index.html'`, 6000), await ev(`location.href`));
  }

  // ---- login page UX + layout ----
  await reset();
  ok(T + "password field: autocomplete + show/hide toggle", await ev(`(()=>{const p=document.getElementById('password');const a=p.autocomplete;document.getElementById('togglePassword').click();const shown=p.type;document.getElementById('togglePassword').click();return a+'|'+shown+'|'+p.type})()`) === "current-password|text|password");
  const L = await ev(`(()=>({ow:document.documentElement.scrollWidth>innerWidth,inp:Math.round(document.getElementById('email').getBoundingClientRect().height),btn:Math.round(document.getElementById('submitBtn').getBoundingClientRect().height),fs:getComputedStyle(document.getElementById('email')).fontSize,noindex:document.querySelector('meta[name=robots]').content}))()`);
  ok(T + "login layout: no overflow, 44px+ targets, 16px inputs, noindex", !L.ow && L.inp >= 44 && L.btn >= 44 && L.fs === "16px" && L.noindex === "noindex, nofollow", JSON.stringify(L));
  await shot(`${mode}-admin-login.png`);
  await login("admin@test.local", "wrong-password"); await until(`!document.getElementById('formError').hidden`);
  await shot(`${mode}-admin-login-error.png`);
}

// ---- public site never talks to Supabase or needs login ----
await send("Emulation.clearDeviceMetricsOverride");
mock.calls = [];
for (const p of ["index.html", "gear.html", "gear/product.html?id=bbg-motocross-red"]) { await go(p); await sleep(800); }
ok("public pages make no Supabase requests and show no login", mock.calls.length === 0 && !(await ev(`!!document.querySelector('input[type=password]')`)), mock.calls.join(", "));

// ---- nothing sensitive in the console ----
const secrets = [...Object.values(USERS).map((u) => u.password), "wrong-password", "access_token", "refresh_token", "eyJ", ...Object.keys(USERS)];
const leaks = consoleLines.filter((l) => secrets.some((s) => l.includes(s)));
ok("console never shows passwords, tokens or emails", leaks.length === 0, leaks.slice(0, 3).join(" | "));
ok("no uncaught JS errors", errors.length === 0, errors.slice(0, 3).join(" | "));

console.log(R.join("\n")); console.log(`\n${R.filter((x) => x.startsWith("PASS")).length}/${R.length} passed`);
ws.close(); chrome.kill(); process.exit(R.some((x) => x.startsWith("FAIL")) ? 1 : 0);
