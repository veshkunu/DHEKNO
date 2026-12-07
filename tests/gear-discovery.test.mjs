// Gear page: category filter, search, sort, result count, empty states (desktop + 390px mobile).
// Uses the real products.json plus a served fixture (CDP Fetch interception) that covers
// several categories, hidden / missing / invalid prices and tied names and prices.
// Drives headless Chrome over the DevTools protocol — no dependencies.
// Run with `npm test`, which starts a private Vite server and passes its address as TEST_BASE.
import { spawn } from "node:child_process"; import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.TEST_BASE || "http://localhost:5173/", OUT = process.argv[2] || join(ROOT, "tests", "output");
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9338", "--hide-scrollbars", `--user-data-dir=${mkdtempSync(join(tmpdir(), "g-"))}`, "--window-size=1440,900", "about:blank"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0, fixture = null; const P = new Map(), W = [], errors = [];
for (let i = 0; i < 40; i++) { try { const t = (await (await fetch("http://127.0.0.1:9338/json")).json()).find((x) => x.type === "page"); ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); break; } catch { await sleep(250); } }
const send = (method, params = {}) => new Promise((r) => { const i = ++id; P.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && P.has(d.id)) { P.get(d.id)(d); P.delete(d.id); }
  if (d.method === "Fetch.requestPaused") {
    const rid = d.params.requestId;
    if (fixture) send("Fetch.fulfillRequest", { requestId: rid, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify(fixture)).toString("base64") });
    else send("Fetch.continueRequest", { requestId: rid });
  }
  if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.text + " " + (d.params.exceptionDetails.exception?.description || ""));
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push(d.params.args.map((a) => a.value ?? a.description).join(" "));
  if (d.method) W.filter((w) => w.m === d.method).forEach((w) => { w.r(d); W.splice(W.indexOf(w), 1); });
};
const waitFor = (m) => new Promise((r) => W.push({ m, r }));
const ev = async (e) => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true })).result.result.value;
const until = async (expr, ms = 3000) => { for (let t = 0; t < ms; t += 100) { if (await ev(expr)) return true; await sleep(100); } return false; };
const go = async (u) => { const w = waitFor("Page.loadEventFired"); await send("Page.navigate", { url: u }); await w; await until(`!!document.querySelector('#productGrid .product-card, #productGrid .empty')`); await sleep(150); };
const shot = async (name, full) => { const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: !!full }); writeFileSync(join(OUT, name), Buffer.from(r.result.data, "base64")); };
mkdirSync(OUT, { recursive: true });
const R = []; const ok = (n, c, i = "") => { R.push(`${c ? "PASS" : "FAIL"}  ${n}${i ? "  — " + i : ""}`); if (process.env.DEBUG) console.error(R.at(-1)); };

// ---- page helpers ----
const ids = () => ev(`[...document.querySelectorAll('#productGrid a.product-card')].map(a=>new URL(a.href).searchParams.get('id')).join(',')`);
const count = () => ev(`document.getElementById('resultsCount').textContent`);
const tabs = () => ev(`[...document.querySelectorAll('#filters .filter')].map(b=>b.firstChild.textContent.trim()+':'+b.querySelector('.count').textContent+(b.getAttribute('aria-pressed')==='true'?'*':'')).join(',')`);
const pickCat = (name) => ev(`[...document.querySelectorAll('#filters .filter')].find(b=>b.firstChild.textContent.trim()===${JSON.stringify(name)}).click()`);
const type = async (q) => { await ev(`(()=>{const i=document.getElementById('gearSearch');i.value=${JSON.stringify(q)};i.dispatchEvent(new Event('input',{bubbles:true}))})()`); await sleep(80); };
const sortBy = async (v) => { await ev(`(()=>{const s=document.getElementById('gearSort');s.value=${JSON.stringify(v)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await sleep(80); };
const prices = () => ev(`[...document.querySelectorAll('#productGrid .product-card')].map(c=>c.querySelector('.product-price')?.textContent||'-').join(',')`);

// ---- fixture: order in the file = "newest first" ----
const fx = {
  categories: [{ id: "gloves", name: "Riding Gloves" }, { id: "helmets", name: "Helmets" }, { id: "jackets", name: "Riding Jackets" }, { id: "boots", name: "Riding Boots" }],
  products: [
    { id: "f0", brand: "Axor", name: "Apex Helmet", category: "helmets", images: [], onlineStores: [{ name: "Amazon", url: "https://example.com/0", price: "₹5,000", showPrice: false }] },   // hidden price
    { id: "f1", brand: "Rynox", name: "Air GT Gloves", category: "gloves", images: [], onlineStores: [{ name: "Flipkart", url: "https://example.com/1", price: "₹2,499", showPrice: true }] },
    { id: "f2", brand: "Rynox", name: "Storm Jacket", category: "jackets", images: [], onlineStores: [{ name: "A", url: "https://example.com/2a", price: "₹8,000", showPrice: true }, { name: "B", url: "https://example.com/2b", price: "₹7,500", showPrice: true }] },
    { id: "f3", brand: "Alpinestars", name: "SMX-1 Gloves", category: "gloves", images: [], onlineStores: [] },                                                                      // no sellers
    { id: "f4", brand: "Viaterra", name: "Air GT Gloves", category: "gloves", images: [], onlineStores: [{ name: "Store", url: "https://example.com/4", price: "₹2,499", showPrice: true }] }, // same name + price as f1
    { id: "f5", brand: "Studds", name: "Zéro Helmet", category: "helmets", images: [], onlineStores: [{ name: "Store", url: "https://example.com/5", price: "Price on request", showPrice: true }] }, // not a number
    { id: "f6", brand: "Viaterra", name: "Bolt Jacket", category: "jackets", images: [], onlineStores: [{ name: "X", url: "https://example.com/6", price: "₹999–1,299", showPrice: true }, { name: "Y", url: "https://example.com/6y", price: "₹0", showPrice: true }] }, // range + zero
  ],
};
const REAL = JSON.parse(readFileSync(join(ROOT, "src", "data", "products.json"), "utf8")).products;

await send("Page.enable"); await send("Runtime.enable");
await send("Fetch.enable", { patterns: [{ urlPattern: "*products.json*" }] });

for (const mode of ["desktop", "mobile"]) {
  if (mode === "mobile") await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  const T = `[${mode}] `;

  // ===== real data =====
  fixture = null; await go(BASE + "gear.html");
  ok(T + "real: tabs generated from data (All Gear + categories with products)", await tabs() === "All Gear:4*,Riding Gloves:4", await tabs());
  ok(T + "real: default Newest First = products.json order", await ids() === REAL.map((p) => p.id).join(","), await ids());
  ok(T + "real: count shows 4 products", await count() === "4 products", await count());
  await sortBy("price-asc");
  ok(T + "real: price low→high puts the one displayable price first, hidden prices keep order after it",
    await ids() === "bbg-motocross-red,alpinestars-radar-magnet-neon-red,dsg-alpha-air-black-red,alpinestars-radar-2023-iron-camo", await ids());
  ok(T + "real: Amazon (showPrice false) prices never shown", await prices() === "₹999,-,-,-", await prices());
  await sortBy("price-desc");
  ok(T + "real: price high→low, hidden prices still last", (await ids()).startsWith("bbg-motocross-red,"), await ids());
  await sortBy("name-asc");
  ok(T + "real: name A–Z", await ids() === [...REAL].sort((a, b) => a.name.localeCompare(b.name)).map((p) => p.id).join(","), await ids());
  await sortBy("newest"); await pickCat("Riding Gloves");
  ok(T + "real: Riding Gloves filter", await ids() === REAL.map((p) => p.id).join(",") && (await tabs()).includes("Riding Gloves:4*"), await tabs());
  await type("dsg");
  ok(T + "real: brand search 'dsg' within category", await ids() === "dsg-alpha-air-black-red", await ids());

  // ===== fixture =====
  fixture = fx; await go(BASE + "gear.html");
  ok(T + "tabs: All Gear first, only categories with products, in data order", await tabs() === "All Gear:7*,Riding Gloves:3,Helmets:2,Riding Jackets:2", await tabs());
  ok(T + "default sort is Newest First (file order)", await ev(`document.getElementById('gearSort').value`) === "newest" && await ids() === "f0,f1,f2,f3,f4,f5,f6", await ids());
  ok(T + "count: all", await count() === "7 products", await count());

  // categories
  const path0 = await ev(`location.pathname`);
  for (const [name, want] of [["Riding Gloves", "f1,f3,f4"], ["Helmets", "f0,f5"], ["Riding Jackets", "f2,f6"]]) {
    await pickCat(name);
    const t = await tabs();
    ok(T + `category ${name}`, await ids() === want && t.split(",").filter((x) => x.endsWith("*")).length === 1 && t.includes(`${name}:`) && t.split(",").find((x) => x.startsWith(name)).endsWith("*"), `${await ids()} | ${t}`);
    ok(T + `category ${name}: count`, await count() === `${want.split(",").length} of 7 products in ${name}`, await count());
  }
  await ev(`window.__stay=1`); await pickCat("Helmets");
  ok(T + "category change stays on gear.html without reloading", await ev(`location.pathname`) === path0 && await ev(`window.__stay===1`) && (await ev(`location.search`)) === "?category=helmets", await ev(`location.search`));
  await pickCat("All Gear");
  ok(T + "All Gear resets the category", await ids() === "f0,f1,f2,f3,f4,f5,f6" && (await tabs()).startsWith("All Gear:7*") && await ev(`location.search`) === "", await tabs());
  const active = await ev(`(()=>{const a=document.querySelector('.filter[aria-pressed="true"]'),b=document.querySelector('.filter[aria-pressed="false"]');return getComputedStyle(a).backgroundColor+'|'+getComputedStyle(b).backgroundColor})()`);
  ok(T + "active category has a distinct visual state", active.split("|")[0] !== active.split("|")[1], active);

  // search
  await type("apex");
  ok(T + "search by product name", await ids() === "f0", await ids());
  await type("  APEX  ");
  ok(T + "search ignores case and spaces", await ids() === "f0", await ids());
  await type("rynox");
  ok(T + "search by brand", await ids() === "f1,f2", await ids());
  await type("rynox gloves");
  ok(T + "multi-word search across brand + name", await ids() === "f1", await ids());
  await type("zero");
  ok(T + "search ignores accents (Zéro)", await ids() === "f5", await ids());
  await type("gt");
  await pickCat("Riding Gloves");
  ok(T + "search + category combined", await ids() === "f1,f4" && await count() === "2 of 7 products in Riding Gloves matching “gt”", `${await ids()} | ${await count()}`);
  await sortBy("name-desc");
  ok(T + "search + category + sort combined (ties keep file order)", await ids() === "f1,f4", await ids());
  await pickCat("Helmets");
  ok(T + "search keeps applying after category change", await ids() === "" && await ev(`!!document.querySelector('.gear-empty')`));
  await pickCat("All Gear"); await sortBy("newest");
  ok(T + "clear button visible while searching", await ev(`!document.getElementById('gearSearchClear').hidden`));
  await ev(`document.getElementById('gearSearchClear').click()`); await sleep(80);
  ok(T + "clear button resets search", await ids() === "f0,f1,f2,f3,f4,f5,f6" && await ev(`document.getElementById('gearSearch').value===''&&document.getElementById('gearSearchClear').hidden&&document.activeElement.id==='gearSearch'`));
  await type("apex"); await ev(`document.getElementById('gearSearch').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await sleep(80);
  ok(T + "Escape clears search", await ids() === "f0,f1,f2,f3,f4,f5,f6");

  // empty state
  await type("zzzz");
  const empty = await ev(`(()=>{const e=document.querySelector('#productGrid .gear-empty');return e?e.textContent.replace(/\\s+/g,' ').trim():''})()`);
  ok(T + "empty search: helpful message + Clear search", empty.startsWith("No gear matches “zzzz”.") && empty.includes("Clear search") && await count() === "0 of 7 products matching “zzzz”", `${empty} | ${await count()}`);
  await ev(`document.querySelector('[data-reset="q"]').click()`); await sleep(80);
  ok(T + "empty state Clear search restores results", await ids() === "f0,f1,f2,f3,f4,f5,f6");
  await pickCat("Helmets"); await type("rynox");
  ok(T + "empty in category offers Show all gear", await ev(`!!document.querySelector('[data-reset="all"]')`) && (await ev(`document.querySelector('.gear-empty p').textContent`)).includes("in Helmets"));
  await ev(`document.querySelector('[data-reset="all"]').click()`); await sleep(80);
  ok(T + "Show all gear resets category + search", await ids() === "f0,f1,f2,f3,f4,f5,f6" && (await tabs()).startsWith("All Gear:7*"));
  await type("<img src=x onerror=window.__xss=1>"); await sleep(200);
  ok(T + "search text is escaped in the empty state", await ev(`!window.__xss && !document.querySelector('.gear-empty img')`));
  await type("");

  // sorting
  for (const [s, want] of [
    ["newest", "f0,f1,f2,f3,f4,f5,f6"],
    ["name-asc", "f1,f4,f0,f6,f3,f2,f5"],
    ["name-desc", "f5,f2,f3,f6,f0,f1,f4"],
    ["price-asc", "f1,f4,f2,f0,f3,f5,f6"],
    ["price-desc", "f2,f1,f4,f0,f3,f5,f6"],
  ]) { await sortBy(s); ok(T + `sort ${s}`, await ids() === want, await ids()); }
  ok(T + "sort options and labels", await ev(`[...document.querySelectorAll('#gearSort option')].map(o=>o.value+'='+o.textContent).join('|')`) ===
    "newest=Newest First|name-asc=Name: A–Z|name-desc=Name: Z–A|price-asc=Price: Low to High|price-desc=Price: High to Low");
  await sortBy("price-asc");
  ok(T + "card prices: lowest displayable, hidden never shown, non-numeric text kept",
    await prices() === "₹2,499,₹2,499,₹7,500,-,-,Price on request,₹999–1,299", await prices());
  ok(T + "hidden ₹5,000 price nowhere on the page", !(await ev(`document.querySelector('main').textContent.includes('5,000')`)));
  ok(T + "products without a usable price stay visible", (await ids()).split(",").length === 7);
  for (let i = 0; i < 3; i++) { await sortBy("name-asc"); await sortBy("price-desc"); }
  ok(T + "sorting is stable across repeated changes", await ids() === "f2,f1,f4,f0,f3,f5,f6", await ids());
  await sortBy("price-asc"); await pickCat("Riding Gloves"); await type("gloves");
  ok(T + "price sort + category + search together", await ids() === "f1,f4,f3", await ids());

  // URL state survives a product visit + Back
  ok(T + "state kept in URL", await ev(`location.search`) === "?category=gloves&q=gloves&sort=price-asc", await ev(`location.search`));
  { const w = waitFor("Page.loadEventFired"); await ev(`document.querySelector('#productGrid a.product-card').click()`); await w; await sleep(600); }
  ok(T + "card opens the correct detail page", await ev(`location.pathname+location.search`) === "/gear/product.html?id=f1", await ev(`location.pathname+location.search`));
  { const w = waitFor("Page.frameNavigated"); await ev(`history.back()`); await Promise.race([w, sleep(4000)]); // bfcache restores fire no load event
   await until(`location.pathname==='/gear.html'`); await until(`!!document.querySelector('#productGrid .product-card')`); await sleep(200); }
  ok(T + "Back restores category, search and sort", await ids() === "f1,f4,f3" && await ev(`document.getElementById('gearSearch').value`) === "gloves" && await ev(`document.getElementById('gearSort').value`) === "price-asc", await ids());
  ok(T + "every card links to its own detail page", await ev(`[...document.querySelectorAll('#productGrid a.product-card')].every(a=>a.getAttribute('href')==='gear/product.html?id='+new URL(a.href).searchParams.get('id'))`));
  fixture = null; await go(BASE + "gear.html?category=nope&sort=bogus");
  ok(T + "unknown URL values fall back to defaults", await ids() === REAL.map((p) => p.id).join(",") && (await tabs()).startsWith("All Gear:4*"), await ids());
  fixture = fx;

  // layout
  await go(BASE + "gear.html");
  const L = await ev(`(()=>{const r=s=>document.querySelector(s).getBoundingClientRect();const se=r('#gearSearch'),so=r('#gearSort'),f=r('#filters');
    return {overflow:document.documentElement.scrollWidth>innerWidth,vw:innerWidth,se:[Math.round(se.left),Math.round(se.right),Math.round(se.top),Math.round(se.height)],so:[Math.round(so.left),Math.round(so.right),Math.round(so.top),Math.round(so.height)],f:[Math.round(f.top),Math.round(f.height)],
    filterH:Math.round(document.querySelector('.filter').getBoundingClientRect().height),cols:getComputedStyle(document.getElementById('productGrid')).gridTemplateColumns.split(' ').length}})()`);
  ok(T + "no horizontal overflow", !L.overflow);
  ok(T + "search and sort fully on screen", L.se[0] >= 0 && L.so[1] <= L.vw && L.se[1] <= L.so[0], JSON.stringify(L));
  if (mode === "desktop") {
    ok(T + "desktop: chips, search and sort on one row", Math.abs(L.se[2] - L.f[0]) <= 4 && Math.abs(L.so[2] - L.se[2]) <= 2, JSON.stringify(L));
    ok(T + "desktop: 4-column grid", L.cols === 4, String(L.cols));
  } else {
    ok(T + "mobile: search + sort share one row under the chips", Math.abs(L.so[2] - L.se[2]) <= 2 && L.se[2] > L.f[0], JSON.stringify(L));
    ok(T + "mobile: controls are 44px touch targets", L.se[3] >= 44 && L.so[3] >= 44, `${L.se[3]} / ${L.so[3]}`);
    ok(T + "mobile: 16px input text (no iOS zoom)", await ev(`getComputedStyle(document.getElementById('gearSearch')).fontSize`) === "16px");
    ok(T + "mobile: 2-column grid", L.cols === 2, String(L.cols));
  }
  await shot(`${mode}-gear-discovery.png`, true);
  await type("zzzz"); await shot(`${mode}-gear-empty.png`); await type("");
}
ok("no JS errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(R.join("\n")); console.log(`\n${R.filter((x) => x.startsWith("PASS")).length}/${R.length} passed`);
ws.close(); chrome.kill(); process.exit(R.some((x) => x.startsWith("FAIL")) ? 1 : 0);
