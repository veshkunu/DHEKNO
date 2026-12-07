// Section loading indicator under slow / failing / fast JSON loads (desktop + mobile, reduced motion).
// Drives headless Chrome over the DevTools protocol — no dependencies.
// Run with `npm test`, which starts a private Vite server and passes its address as TEST_BASE.
// Screenshots go to tests/output/ (git-ignored). Override Chrome with CHROME_PATH.
import { spawn } from "node:child_process"; import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join, dirname } from "node:path";
import { mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE=process.env.TEST_BASE||"http://localhost:5173/", OUT=process.argv[2]||join(ROOT,"tests","output");
const chrome=spawn(CHROME,["--headless=new","--remote-debugging-port=9337","--hide-scrollbars",`--user-data-dir=${mkdtempSync(join(tmpdir(),"l-"))}`,"--window-size=1440,900","about:blank"]);
const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let ws,id=0; const P=new Map(), W=[], errs=[]; let mode="pass";
for(let i=0;i<40;i++){try{const t=(await (await fetch("http://127.0.0.1:9337/json")).json()).find(x=>x.type==="page");ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);break}catch{await sleep(250)}}
const send=(method,params={})=>new Promise(r=>{const i=++id;P.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
ws.onmessage=async m=>{const d=JSON.parse(m.data);if(d.id&&P.has(d.id)){P.get(d.id)(d);P.delete(d.id)}
 if(d.method==="Fetch.requestPaused"){const rid=d.params.requestId;
   if(mode==="slow"){await sleep(1800);send("Fetch.continueRequest",{requestId:rid})}
   else if(mode==="fail"){await sleep(600);send("Fetch.failRequest",{requestId:rid,errorReason:"Failed"})}
   else send("Fetch.continueRequest",{requestId:rid});}
 if(d.method==="Runtime.exceptionThrown")errs.push(d.params.exceptionDetails.text);
 if(d.method)W.filter(w=>w.m===d.method).forEach(w=>{w.r(d);W.splice(W.indexOf(w),1)})};
const ev=async e=>(await send("Runtime.evaluate",{expression:e,awaitPromise:true,returnByValue:true})).result.result.value;
mkdirSync(OUT,{recursive:true});
const R=[]; const ok=(n,c,i="")=>R.push(`${c?"PASS":"FAIL"}  ${n}${i?"  — "+i:""}`);
await send("Page.enable");await send("Runtime.enable");
await send("Fetch.enable",{patterns:[{urlPattern:"*.json*"}]});
// record whether a loader was EVER inserted
await send("Page.addScriptToEvaluateOnNewDocument",{source:`window.__loaders=new Set();new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.nodeType===1&&n.classList.contains('loader'))window.__loaders.add(n.parentElement.id)}).observe(document,{childList:true,subtree:true});`});
const pages={"index.html":["productGrid"],"gear.html":["productGrid"],"gear/product.html?id=bbg-motocross-red":["productDetail"],"reviews.html":["reviewIndex"]};
const nav=async u=>{await send("Page.navigate",{url:u})};
for(const vp of ["desktop","mobile"]){
 if(vp==="mobile")await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:2,mobile:true});
 for(const [p,ids] of Object.entries(pages)){
  // slow
  mode="slow"; await nav(BASE+p); await sleep(400);
  for(let i=0;i<50&&!(await ev(`${JSON.stringify(ids)}.every(id=>document.getElementById(id)?.querySelector('.loader'))`));i++)await sleep(100); // cold start
  const during=await ev(`${JSON.stringify(ids)}.map(id=>{const el=document.getElementById(id),l=el&&el.querySelector('.loader');return id+':'+(l?'loader('+l.querySelector('.loader-label').textContent+','+Math.round(l.querySelector('.moto').getBoundingClientRect().width)+'px)':'none')+':'+el.getAttribute('aria-busy')}).join(' ')`);
  ok(`[${vp}] ${p}: loader shown in each section while slow`,ids.every(id=>during.includes(id+":loader(")),during);
  ok(`[${vp}] ${p}: page not blocked (header + hero/heading visible)`,await ev(`!!document.querySelector('.site-header') && getComputedStyle(document.querySelector('main')).visibility==='visible' && !document.querySelector('.loader-overlay')`));
  if(vp==="desktop"&&p==="index.html"){await ev(`document.getElementById('gear').scrollIntoView({behavior:'instant'})`);await sleep(200);const r=await send("Page.captureScreenshot",{format:"png"});writeFileSync(join(OUT,"loader-desktop.png"),Buffer.from(r.result.data,"base64"));}
  if(vp==="mobile"&&p==="gear.html"){const r=await send("Page.captureScreenshot",{format:"png"});writeFileSync(join(OUT,"loader-mobile.png"),Buffer.from(r.result.data,"base64"));}
  await sleep(2600);
  const after=await ev(`[document.querySelectorAll('.loader').length,document.querySelectorAll('[aria-busy]').length,document.querySelectorAll('.product-card,.pd-grid,.review-row').length].join('/')`);
  ok(`[${vp}] ${p}: loader removed, content rendered`,/^0\/0\/[1-9]/.test(after),after);
  // fail
  mode="fail"; await nav(BASE+p); await sleep(2200);
  const fail=await ev(`${JSON.stringify(ids)}.map(id=>id+':'+(document.getElementById(id).querySelector('.load-error')?'error':'none')+(document.getElementById(id).querySelector('.loader')?'+loader':'')).join(' ')`);
  ok(`[${vp}] ${p}: error message on failure, loader gone`,ids.every(id=>fail.includes(id+":error"))&&!fail.includes("+loader"),fail);
  // fast
  mode="pass"; await nav(BASE+p); await sleep(1500);
  const ever=await ev(`[...window.__loaders].join(',')`);
  ok(`[${vp}] ${p}: no loader flash on fast load`,ever==="",ever||"never shown");
 }
}
// reduced motion
await send("Emulation.clearDeviceMetricsOverride");
await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
mode="slow"; await nav(BASE+"gear.html"); await sleep(700);
const rm=await ev(`(()=>{const m=document.querySelector('.moto');const w=m.querySelector('.moto-wheel');return getComputedStyle(m).animationName+'|'+getComputedStyle(w).animationName})()`);
ok("reduced motion: bike and wheels static",rm==="none|none",rm);
const r=await send("Page.captureScreenshot",{format:"png",clip:{x:400,y:300,width:640,height:420,scale:1}});writeFileSync(join(OUT,"loader-reduced.png"),Buffer.from(r.result.data,"base64"));
await sleep(2500); mode="pass";
ok("no JS exceptions",errs.length===0,errs.join(" | "));
console.log(R.join("\n"));console.log(`\n${R.filter(x=>x.startsWith("PASS")).length}/${R.length} passed`);
ws.close();chrome.kill();process.exit(R.some(x=>x.startsWith("FAIL"))?1:0);
