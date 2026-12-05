// Navigation, section order, data rendering, images, console errors (desktop + 390px mobile).
// Drives headless Chrome over the DevTools protocol — no dependencies.
// Needs the dev server on http://localhost:5173 (use `npm test`, which starts it).
// Screenshots go to tests/output/ (git-ignored). Override Chrome with CHROME_PATH.
import { spawn } from "node:child_process"; import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join, dirname } from "node:path";
import { mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE="http://localhost:5173/", OUT=process.argv[2]||join(ROOT,"tests","output");
const chrome=spawn(CHROME,["--headless=new","--remote-debugging-port=9336","--hide-scrollbars",`--user-data-dir=${mkdtempSync(join(tmpdir(),"t-"))}`,"--window-size=1440,900","about:blank"]);
const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let ws,id=0; const P=new Map(), W=[], errors=[];
for(let i=0;i<40;i++){try{const t=(await (await fetch("http://127.0.0.1:9336/json")).json()).find(x=>x.type==="page");ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);break}catch{await sleep(250)}}
ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&P.has(d.id)){P.get(d.id)(d);P.delete(d.id)}
 if(d.method==="Runtime.exceptionThrown")errors.push("exception: "+d.params.exceptionDetails.text+" "+(d.params.exceptionDetails.exception?.description||""));
 if(d.method==="Runtime.consoleAPICalled"&&d.params.type==="error")errors.push("console.error: "+d.params.args.map(a=>a.value??a.description).join(" "));
 if(d.method==="Log.entryAdded"&&d.params.entry.level==="error")errors.push("log: "+d.params.entry.text+" "+(d.params.entry.url||""));
 if(d.method)W.filter(w=>w.m===d.method).forEach(w=>{w.r(d);W.splice(W.indexOf(w),1)})};
const send=(method,params={})=>new Promise(r=>{const i=++id;P.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
const waitFor=m=>new Promise(r=>W.push({m,r}));
const ev=async e=>(await send("Runtime.evaluate",{expression:e,awaitPromise:true,returnByValue:true})).result.result.value;
const go=async u=>{const w=waitFor("Page.loadEventFired");await send("Page.navigate",{url:u});await w;await sleep(1200)};
mkdirSync(OUT,{recursive:true});
const R=[]; const ok=(n,c,i="")=>R.push(`${c?"PASS":"FAIL"}  ${n}${i?"  — "+i:""}`);
const sec=sid=>ev(`(()=>{const h=document.querySelector('.site-header').getBoundingClientRect().bottom,s=document.getElementById('${sid}'),t=s.getBoundingClientRect().top,hd=s.querySelector('h2');
 return {h:Math.round(h),top:Math.round(t),hd:hd&&Math.round(hd.getBoundingClientRect().top),hash:location.hash,path:location.pathname,active:[...document.querySelectorAll('#nav a.is-active')].map(a=>a.dataset.section).join(','),bottom:innerHeight+scrollY>=document.documentElement.scrollHeight-4}})()`);
await send("Page.enable");await send("Runtime.enable");await send("Log.enable");
const ORDER="about,gear,reviews,connect";
for(const mode of ["desktop","mobile"]){
 if(mode==="mobile")await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:2,mobile:true});
 const T=`[${mode}] `;
 await go(BASE+"index.html");
 ok(T+"homepage section order",await ev(`[...document.querySelectorAll('main > section[id], footer[id]')].map(s=>s.id).join(',')`)===ORDER, await ev(`[...document.querySelectorAll('main > section[id], footer[id]')].map(s=>s.id).join(',')`));
 ok(T+"About is first section after hero",await ev(`document.querySelector('.hero').nextElementSibling.id`)==="about");
 for(const p of ["index","gear","reviews"]){await go(BASE+p+".html");const o=await ev(`[...document.querySelectorAll('#nav a')].map(a=>a.textContent.trim().toLowerCase()+'>'+a.getAttribute('href')).join(',')`);
  ok(T+`nav order+targets on ${p}.html`,o==="about>index.html#about,gear>index.html#gear,reviews>index.html#reviews,connect>index.html#connect",o);}
 for(const p of ["index","gear","reviews"]){await go(BASE+p+".html");
  const refs=await ev(`[...document.querySelectorAll('a,[data-section]')].filter(a=>/videos\.html|#videos/.test(a.getAttribute('href')||'')||a.dataset.section==='videos').length+(document.getElementById('videos')?1:0)`);
  ok(T+`no Videos links/section on ${p}.html`,refs===0,"refs "+refs);}
 ok(T+"videos.html removed (404)",(await fetch(BASE+"videos.html")).status===404);
 await go(BASE+"index.html");
 ok(T+"hero secondary button → #reviews",await ev(`[...document.querySelectorAll('.hero-actions a')].map(a=>a.textContent.trim()+'>'+a.getAttribute('href')).join('|')`)==="Watch on YouTube>https://www.youtube.com/@dhekno|Browse reviews>index.html#reviews",
   await ev(`[...document.querySelectorAll('.hero-actions a')].map(a=>a.textContent.trim()+'>'+a.getAttribute('href')).join('|')`));
 ok(T+"section numbers 01–04 in order",await ev(`[...document.querySelectorAll('.sec-no')].map(e=>e.textContent).join(',')`)==="01,02,03,04");
 ok(T+"backgrounds alternate (no two charcoal sections adjacent)",await ev(`(()=>{const b=[...document.querySelectorAll('main > section, footer')].map(e=>getComputedStyle(e).backgroundColor);return b.every((c,i)=>i===0||c!==b[i-1])})()`),
   await ev(`[...document.querySelectorAll('main > section, footer')].map(e=>getComputedStyle(e).backgroundColor).join(' | ')`));
 await go(BASE+"index.html"); await ev(`window.__m=1`);
 for(const sid of ORDER.split(",")){
  if(mode==="mobile"){await ev(`document.getElementById('menuBtn').click()`);await sleep(300);ok(T+`menu opens (${sid})`,await ev(`document.getElementById('nav').classList.contains('open')&&getComputedStyle(document.getElementById('nav')).opacity==='1'`));}
  await ev(`document.querySelector('#nav a[data-section="${sid}"]').click()`);await sleep(1300);
  const s=await sec(sid);
  ok(T+`NAV ${sid.toUpperCase()} → #${sid}`,(Math.abs(s.top-s.h)<=3||(s.bottom&&s.top>=s.h-3))&&s.hash==="#"+s.hash.slice(1)&&s.hash==="#"+sid&&await ev(`window.__m===1`),`top ${s.top} header ${s.h}`);
  ok(T+`heading clear of sticky bar (${sid})`,s.hd===null||s.hd>=s.h,`h2 ${s.hd}`);
  ok(T+`active indicator = ${sid}`,s.active===sid,s.active);
  if(mode==="mobile")ok(T+`menu closes (${sid})`,!(await ev(`document.getElementById('nav').classList.contains('open')`)));
 }
 await ev(`history.back()`);await sleep(1300);let s=await sec("reviews");ok(T+"back → #reviews",s.hash==="#reviews"&&Math.abs(s.top-s.h)<=3,`${s.hash} ${s.top}`);
 await ev(`history.forward()`);await sleep(1300);s=await sec("connect");ok(T+"forward → #connect",s.hash==="#connect",s.hash);
 for(const [from,sid] of [["gear.html","about"],["gear.html","reviews"],["reviews.html","gear"],["reviews.html","connect"]]){
  await go(BASE+from); if(mode==="mobile"){await ev(`document.getElementById('menuBtn').click()`);await sleep(300);}
  const w=waitFor("Page.loadEventFired");await ev(`document.querySelector('#nav a[data-section="${sid}"]').click()`);await w;await sleep(1500);
  s=await sec(sid);ok(T+`from ${from} NAV → home #${sid}`,s.path==="/index.html"&&s.hash==="#"+sid&&(Math.abs(s.top-s.h)<=3||(s.bottom&&s.top>=s.h-3)),`${s.path}${s.hash} top ${s.top}${s.bottom?" (page bottom)":""}`);}
 for(const [sid,t] of [["gear","gear.html"],["reviews","reviews.html"]]){
  await go(BASE+"index.html");const w=waitFor("Page.loadEventFired");await ev(`document.querySelector('#${sid} .more-link').click()`);await w;await sleep(500);
  ok(T+`${sid} MORE → ${t}`,(await ev("location.pathname"))==="/"+t);}
 ok(T+"only MORE links open dedicated pages",(await (async()=>{await go(BASE+"index.html");return ev(`[...document.querySelectorAll('a[href$=".html"]')].filter(a=>/gear|reviews/.test(a.getAttribute('href'))).every(a=>a.classList.contains('more-link'))`)})()));
 // data + images per page
 const counts={index:`[document.querySelectorAll('#productGrid .product-card').length,document.querySelectorAll('#segmentGrid .segment-card').length].join('/')`,
  gear:`document.querySelectorAll('#productGrid .product-card').length+''`,
  reviews:`[document.querySelectorAll('.review-group').length,document.querySelectorAll('.review-row').length].join('/')`};
 const expect={index:"4/6",gear:"4",reviews:"6/13"};
 for(const p of Object.keys(counts)){await go(BASE+p+".html");
  ok(T+`data loaded on ${p}.html`,(await ev(counts[p]))===expect[p],await ev(counts[p]));
  await ev(`(async()=>{for(let y=0;y<document.documentElement.scrollHeight;y+=600){scrollTo(0,y);await new Promise(r=>setTimeout(r,120))}})()`);await sleep(1500);
  const broken=await ev(`[...document.images].filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.src).join(' ')`);
  ok(T+`no broken images on ${p}.html`,!broken,broken);
  ok(T+`no horizontal overflow on ${p}.html`,await ev(`document.documentElement.scrollWidth<=innerWidth`));
  ok(T+`no error notices on ${p}.html`,await ev(`!document.querySelector('.load-error,.dev-notice')`));}
 await go(BASE+"index.html");
 for(const sid of ["about","gear","reviews","connect"]){await ev(`document.getElementById('${sid}').scrollIntoView({behavior:'instant'})`);await sleep(500);
  const r=await send("Page.captureScreenshot",{format:"png"});writeFileSync(join(OUT,`${mode}-${sid}.png`),Buffer.from(r.result.data,"base64"));}
 await ev(`scrollTo(0,0)`);await sleep(300);const r=await send("Page.captureScreenshot",{format:"png"});writeFileSync(join(OUT,`${mode}-top.png`),Buffer.from(r.result.data,"base64"));
}
// file:// behaviour
await send("Emulation.clearDeviceMetricsOverride");
const ferr=errors.length; await go(`${pathToFileURL(join(ROOT,"index.html")).href}`);
ok("file:// shows single notice",(await ev(`document.querySelectorAll('.dev-notice').length`))===1);
const r=await send("Page.captureScreenshot",{format:"png"});writeFileSync(join(OUT,`file-mode.png`),Buffer.from(r.result.data,"base64"));
const httpErrors=errors.slice(0,ferr);
ok("no console errors over http",httpErrors.length===0,httpErrors.slice(0,5).join(" | "));
console.log(R.join("\n"));console.log(`\n${R.filter(x=>x.startsWith("PASS")).length}/${R.length} passed`);
ws.close();chrome.kill();process.exit(R.some(x=>x.startsWith("FAIL"))?1:0);
