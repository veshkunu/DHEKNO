// Navigation, section order, data rendering, images, console errors (desktop + 390px mobile).
// Drives headless Chrome over the DevTools protocol — no dependencies.
// Run with `npm test`, which starts a private Vite server and passes its address as TEST_BASE.
// Screenshots go to tests/output/ (git-ignored). Override Chrome with CHROME_PATH.
import { spawn } from "node:child_process"; import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join, dirname } from "node:path";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE=process.env.TEST_BASE||"http://localhost:5173/", OUT=process.argv[2]||join(ROOT,"tests","output");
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
const ORDER="about,gear,connect";
const NAV="about>index.html#about,gear>gear.html,connect>index.html#connect";
const SCROLL_NAV=["about","connect"]; // GEAR opens gear.html instead of scrolling
const PRODUCTS=JSON.parse(readFileSync(join(ROOT,"src","data","products.json"),"utf8")).products;
const PD=id=>BASE+"gear/product.html?id="+encodeURIComponent(id);
for(const mode of ["desktop","mobile"]){
 if(mode==="mobile")await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:2,mobile:true});
 const T=`[${mode}] `;
 await go(BASE+"index.html");
 const order=await ev(`[...document.querySelectorAll('main > section[id], footer[id]')].map(s=>s.id).join(',')`);
 ok(T+"homepage order Hero → About → Featured Gear → Connect",order===ORDER&&await ev(`document.querySelector('.hero').nextElementSibling.id`)==="about",order);
 ok(T+"Featured Gear kicker",await ev(`document.querySelector('#gear .kicker').textContent.trim()`)==="02Featured gear");
 for(const p of ["index.html","gear.html","gear/product.html?id="+PRODUCTS[0].id]){await go(BASE+p);
  const o=await ev(`[...document.querySelectorAll('#nav a')].map(a=>a.textContent.trim().toLowerCase()+'>'+a.getAttribute('href').replace('../','')).join(',')`);
  ok(T+`nav ABOUT, GEAR, CONNECT on ${p}`,o===NAV,o);
  const refs=await ev(`[...document.querySelectorAll('a,[data-section]')].filter(a=>/videos|reviews\.html|#reviews/.test(a.getAttribute('href')||'')||/videos|reviews/.test(a.dataset.section||'')).length+(document.getElementById('videos')||document.getElementById('reviews')?1:0)`);
  ok(T+`no Videos/Reviews links or sections on ${p}`,refs===0,"refs "+refs);}
 ok(T+"videos.html removed (404)",(await fetch(BASE+"videos.html")).status===404);
 await go(BASE+"index.html");
 const hero=await ev(`[...document.querySelectorAll('.hero-actions a')].map(a=>a.textContent.trim()+'>'+a.getAttribute('href')).join('|')`);
 ok(T+"hero buttons: YouTube + Explore gear",hero==="Watch on YouTube>https://www.youtube.com/@dhekno|Explore gear>gear.html",hero);
 ok(T+"section numbers 01–03 in order",await ev(`[...document.querySelectorAll('.sec-no')].map(e=>e.textContent).join(',')`)==="01,02,03");
 const bgs=await ev(`[...document.querySelectorAll('main > section')].map(e=>getComputedStyle(e).backgroundColor).join(' | ')`);
 ok(T+"section backgrounds alternate",bgs.split(" | ").every((c,i,a)=>i===0||c!==a[i-1]),bgs);
 await go(BASE+"index.html"); await ev(`window.__m=1`);
 for(const sid of SCROLL_NAV){
  if(mode==="mobile"){await ev(`document.getElementById('menuBtn').click()`);await sleep(300);ok(T+`menu opens (${sid})`,await ev(`document.getElementById('nav').classList.contains('open')&&getComputedStyle(document.getElementById('nav')).opacity==='1'`));}
  await ev(`document.querySelector('#nav a[data-section="${sid}"]').click()`);await sleep(1300);
  const s=await sec(sid);
  ok(T+`NAV ${sid.toUpperCase()} → #${sid}`,(Math.abs(s.top-s.h)<=3||(s.bottom&&s.top>=s.h-3))&&s.hash==="#"+sid&&await ev(`window.__m===1`),`top ${s.top} header ${s.h}`);
  ok(T+`heading clear of sticky bar (${sid})`,s.hd===null||s.hd>=s.h,`h2 ${s.hd}`);
  ok(T+`active indicator = ${sid}`,s.active===sid,s.active);
  if(mode==="mobile")ok(T+`menu closes (${sid})`,!(await ev(`document.getElementById('nav').classList.contains('open')`)));
 }
 await ev(`history.back()`);await sleep(1300);let s=await sec("about");ok(T+"back → #about",s.hash==="#about"&&Math.abs(s.top-s.h)<=3,`${s.hash} ${s.top}`);
 await ev(`history.forward()`);await sleep(1300);s=await sec("connect");ok(T+"forward → #connect",s.hash==="#connect",s.hash);
 for(const [from,sid] of [["gear.html","about"],["gear.html","connect"],["gear/product.html?id="+PRODUCTS[0].id,"about"],["gear/product.html?id="+PRODUCTS[0].id,"connect"]]){
  await go(BASE+from); if(mode==="mobile"){await ev(`document.getElementById('menuBtn').click()`);await sleep(300);}
  const w=waitFor("Page.loadEventFired");await ev(`document.querySelector('#nav a[data-section="${sid}"]').click()`);await w;await sleep(1500);
  s=await sec(sid);ok(T+`from ${from.split("?")[0]} NAV → home #${sid}`,s.path==="/index.html"&&s.hash==="#"+sid&&(Math.abs(s.top-s.h)<=3||(s.bottom&&s.top>=s.h-3)),`${s.path}${s.hash} top ${s.top}${s.bottom?" (page bottom)":""}`);}
 await go(BASE+"index.html");{const w=waitFor("Page.loadEventFired");await ev(`document.querySelector('#gear .more-link').click()`);await w;await sleep(500);}
 ok(T+"Featured Gear 'Explore All Gear' → gear.html",(await ev("location.pathname"))==="/gear.html");
 await go(BASE+"index.html");ok(T+"Featured Gear link text",await ev(`document.querySelector('#gear .more-link').textContent.trim()`)==="Explore All Gear →");
 // NAV GEAR opens the full Gear page from every page
 for(const from of ["index.html","index.html#about","gear.html","gear/product.html?id="+PRODUCTS[0].id]){
  await go(BASE+from); if(mode==="mobile"){await ev(`document.getElementById('menuBtn').click()`);await sleep(300);}
  const w=waitFor("Page.loadEventFired");await ev(`document.querySelector('#nav a[data-section="gear"]').click()`);await w;await sleep(800);
  const st=await ev(`({path:location.pathname,hash:location.hash,active:[...document.querySelectorAll('#nav a.is-active')].map(a=>a.dataset.section).join(),cards:document.querySelectorAll('#productGrid .product-card').length,open:document.getElementById('nav').classList.contains('open')})`);
  ok(T+`from ${from.split("?")[0]} NAV GEAR → gear.html`,st.path==="/gear.html"&&!st.hash&&st.active==="gear"&&st.cards===PRODUCTS.length&&!st.open,JSON.stringify(st));}
 await go(BASE+"gear/product.html?id="+PRODUCTS[0].id);ok(T+"product page highlights GEAR",await ev(`[...document.querySelectorAll('#nav a.is-active')].map(a=>a.dataset.section).join()`)==="gear");
 await go(BASE+"gear.html");ok(T+"gear page highlights GEAR",await ev(`[...document.querySelectorAll('#nav a.is-active')].map(a=>a.dataset.section).join()`)==="gear");

 // data + images per page
 const pages={"index.html":String(Math.min(4,PRODUCTS.length)),"gear.html":String(PRODUCTS.length),["gear/product.html?id="+PRODUCTS[0].id]:"1"};
 for(const [p,want] of Object.entries(pages)){await go(BASE+p);
  const got=await ev(`String(document.querySelectorAll('#productGrid .product-card').length||document.querySelectorAll('.pd-grid').length)`);
  ok(T+`data loaded on ${p.split("?")[0]}`,got===want,got);
  await ev(`(async()=>{for(let y=0;y<document.documentElement.scrollHeight;y+=600){scrollTo(0,y);await new Promise(r=>setTimeout(r,120))}})()`);await sleep(1500);
  const broken=await ev(`[...document.images].filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.src).join(' ')`);
  ok(T+`no broken images on ${p.split("?")[0]}`,!broken,broken);
  ok(T+`no horizontal overflow on ${p.split("?")[0]}`,await ev(`document.documentElement.scrollWidth<=innerWidth`));
  ok(T+`no error notices on ${p.split("?")[0]}`,await ev(`!document.querySelector('.load-error,.dev-notice')`));}

 // every card opens its own detail page
 await go(BASE+"gear.html");
 const hrefs=await ev(`[...document.querySelectorAll('#productGrid a.product-card')].map(a=>a.getAttribute('href')).join(',')`);
 ok(T+"gear cards link to gear/product.html?id=…",hrefs===PRODUCTS.map(p=>"gear/product.html?id="+encodeURIComponent(p.id)).join(","),hrefs);
 ok(T+"cards contain no nested/external links",await ev(`[...document.querySelectorAll('#productGrid .product-card a')].length===0`));
 {const w=waitFor("Page.loadEventFired");await ev(`document.querySelector('#productGrid .product-card').click()`);await w;await sleep(1200);}
 ok(T+"clicking a card opens its detail page",await ev(`location.pathname+location.search`)==="/gear/product.html?id="+encodeURIComponent(PRODUCTS[0].id));
 for(const p of PRODUCTS){await go(PD(p.id));
  const d=await ev(`(()=>{const i=document.querySelector('.pd-info');return {name:i.querySelector('h1').textContent,brand:i.querySelector('.kicker').textContent,title:document.title,
   sellers:[...document.querySelectorAll('.seller')].map(a=>a.getAttribute('href')+'|'+a.target+'|'+a.rel+'|'+a.querySelector('.seller-price').textContent),
   img:document.getElementById('pdMainImg')?.naturalWidth||0,empty:document.querySelector('#pdStores + .pd-empty')?.textContent||''}})()`);
  const want=p.onlineStores.map(o=>`${o.url}|_blank|noopener sponsored|${o.showPrice?o.price:"Check price on "+o.name}`);
  ok(T+`${p.id}: name, brand, image`,d.name===p.name&&d.brand===p.brand&&d.img>0&&d.title.startsWith(p.brand+" "+p.name),JSON.stringify([d.name,d.brand,d.img]));
  ok(T+`${p.id}: seller links + showPrice respected`,JSON.stringify(d.sellers)===JSON.stringify(want),d.sellers.join(" ; "));
  ok(T+`${p.id}: local stores empty state`,/No local stores/.test(d.empty));
  if(p.onlineStores.every(o=>!o.showPrice))ok(T+`${p.id}: no price anywhere on page`,!(await ev(`/₹/.test(document.querySelector('main').textContent)`)));}
 await go(PD("does-not-exist"));
 ok(T+"unknown id → Product not found",await ev(`document.querySelector('.pd-missing h1')?.textContent`)==="Product not found");
 await go(BASE+"gear/product.html");
 ok(T+"missing id → Product not found",await ev(`!!document.querySelector('.pd-missing')`));

 // fixture: multiple images, sellers, specs, stores (with and without map link), hostile values
 await send("Fetch.enable",{patterns:[{urlPattern:"*products.json*"}]});
 const fx={categories:[{id:"helmets",name:"Helmets"}],products:[{id:"fx",name:"Test <img src=x onerror=alert(1)>",brand:"Brand",category:"helmets",variant:"Gloss",
  images:[PRODUCTS[0].images[0],PRODUCTS[1].images[0],PRODUCTS[2].images[0]],description:"Desc",specs:[{label:"Weight",value:"1.4 kg"},{label:"Shell",value:"Fibreglass"}],
  onlineStores:[{name:"Amazon",url:"https://example.com/a",price:"₹1",showPrice:false},{name:"Flipkart",url:"https://example.com/f",price:"₹2",showPrice:true},{name:"Bad",url:"javascript:alert(1)"}],
  localStores:[{name:"Store One",address:"MG Road, Kochi",phone:"+91 98765 43210",price:"₹3",availability:"In stock",mapsUrl:"https://maps.google.com/?q=x"},{name:"Store Two",address:"Thrissur"}]}]};
 const body=Buffer.from(JSON.stringify(fx)).toString("base64");
 const onPause=d=>{if(d.method==="Fetch.requestPaused")send("Fetch.fulfillRequest",{requestId:d.params.requestId,responseCode:200,responseHeaders:[{name:"Content-Type",value:"application/json"}],body});};
 const prev=ws.onmessage;ws.onmessage=m=>{prev(m);onPause(JSON.parse(m.data));};
 await go(PD("fx"));
 for(let i=0;i<30&&!(await ev(`!!document.querySelector('.pd-info h1')`));i++)await sleep(100);
 const f=await ev(`(()=>({thumbs:document.querySelectorAll('.pd-thumb').length,specs:[...document.querySelectorAll('.spec-list div')].map(d=>d.textContent.trim().replace(/\\s+/g,' ')).join(';'),
  sellers:[...document.querySelectorAll('.seller')].map(a=>a.querySelector('.seller-name').textContent+':'+a.querySelector('.seller-price').textContent).join(';'),
  dir:[...document.querySelectorAll('.store .dir-btn')].map(b=>b.tagName+':'+(b.getAttribute('href')||'')+':'+b.disabled+':'+getComputedStyle(b).cursor).join(';'),
  contact:document.querySelector('.store-contact a')?.getAttribute('href'),stock:document.querySelector('.store-stock')?.textContent,
  injected:!!document.querySelector('.pd-info h1 img'),h1:document.querySelector('.pd-info h1').textContent}))()`);
 ok(T+"fixture: gallery thumbnails",f.thumbs===3,String(f.thumbs));
 await ev(`document.querySelectorAll('.pd-thumb')[2].click()`);await sleep(200);
 ok(T+"fixture: thumbnail switches main image",await ev(`document.getElementById('pdMainImg').getAttribute('src')===document.querySelectorAll('.pd-thumb')[2].dataset.src&&document.querySelectorAll('.pd-thumb')[2].getAttribute('aria-pressed')==='true'`));
 ok(T+"fixture: specifications",f.specs==="Weight1.4 kg;ShellFibreglass",f.specs);
 ok(T+"fixture: multiple sellers, unsafe URL dropped, prices per showPrice",f.sellers==="Amazon:Check price on Amazon;Flipkart:₹2",f.sellers);
 ok(T+"fixture: Get Directions link vs disabled button",f.dir==="A:https://maps.google.com/?q=x:undefined:pointer;BUTTON::true:not-allowed",f.dir);
 ok(T+"fixture: store contact + price/availability",f.contact==="tel:+919876543210"&&f.stock==="₹3 · In stock",f.contact+" "+f.stock);
 ok(T+"fixture: HTML in data is escaped",!f.injected&&f.h1.includes("<img"),f.h1);
 const before=await ev(`location.href`);await ev(`document.querySelector('.store .dir-btn[disabled]').click()`);await sleep(300);
 ok(T+"fixture: disabled directions does nothing",await ev(`location.href`)===before);
 ok(T+"fixture: no overflow with stores/specs",await ev(`document.documentElement.scrollWidth<=innerWidth`));
 {const r=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:true});writeFileSync(join(OUT,`${mode}-product-fixture.png`),Buffer.from(r.result.data,"base64"));}
 ws.onmessage=prev;await send("Fetch.disable");

 // screenshots
 await go(BASE+"index.html");
 for(const sid of ["about","gear","connect"]){await ev(`document.getElementById('${sid}').scrollIntoView({behavior:'instant'})`);await sleep(500);
  const r=await send("Page.captureScreenshot",{format:"png"});writeFileSync(join(OUT,`${mode}-${sid}.png`),Buffer.from(r.result.data,"base64"));}
 await ev(`scrollTo(0,0)`);await sleep(300);{const r=await send("Page.captureScreenshot",{format:"png"});writeFileSync(join(OUT,`${mode}-top.png`),Buffer.from(r.result.data,"base64"));}
 for(const [n,u] of [["gear",BASE+"gear.html"],["product",PD(PRODUCTS[2].id)]]){await go(u);const r=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:true});writeFileSync(join(OUT,`${mode}-${n}-page.png`),Buffer.from(r.result.data,"base64"));}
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
