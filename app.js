(() => {
  // Pages in sub-folders (gear/product.html) set data-root="../" so the
  // root-relative data and image paths below still resolve.
  const ROOT = document.body.dataset.root || "";
  // videos.json feeds the (now unlinked) reviews.html index only.
  const DATA = { videos: ROOT + "src/data/videos.json", products: ROOT + "src/data/products.json" };
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const page = document.body.dataset.page;
  const isHome = page === "home";
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* =========================================================
     Navigation
     ========================================================= */
  const header = $(".site-header");
  const nav = $("#nav");
  const menuBtn = $("#menuBtn");
  const navLinks = $$("a[data-section]", nav);

  const setMenu = (open) => {
    nav.classList.toggle("open", open);
    menuBtn.setAttribute("aria-expanded", open);
  };
  menuBtn.addEventListener("click", () => setMenu(!nav.classList.contains("open")));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });
  document.addEventListener("click", (e) => {
    if (nav.classList.contains("open") && !e.target.closest(".nav")) setMenu(false);
  });

  const onScrollHeader = () => header.classList.toggle("scrolled", window.scrollY > 8);
  window.addEventListener("scroll", onScrollHeader, { passive: true });
  onScrollHeader();
  $$(".year").forEach((el) => (el.textContent = new Date().getFullYear()));

  // Sections carry scroll-margin-top (CSS) equal to the sticky header height,
  // so scrollIntoView lands headings just below the bar.
  const scrollToId = (id, smooth = true) => {
    const el = id && document.getElementById(id);
    if (!el) return false;
    el.scrollIntoView({ behavior: smooth && !reducedMotion ? "smooth" : "instant", block: "start" });
    return true;
  };

  if (isHome) {
    // On the homepage, "index.html#x" links scroll in place — no reload.
    history.scrollRestoration = "manual";
    document.addEventListener("click", (e) => {
      const a = e.target.closest('a[href^="index.html#"], a[href^="#"]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
      const id = a.getAttribute("href").split("#")[1];
      if (!document.getElementById(id)) return;
      e.preventDefault();
      setMenu(false);
      if (location.hash !== "#" + id) history.pushState({ id }, "", "#" + id);
      scrollToId(id);
    });
    // Back / forward between sections.
    window.addEventListener("popstate", () => {
      const id = location.hash.slice(1);
      if (!scrollToId(id)) window.scrollTo({ top: 0, behavior: reducedMotion ? "instant" : "smooth" });
    });
  } else {
    // Dedicated pages: highlight the nav item for this page's section.
    navLinks.forEach((a) => a.classList.toggle("is-active", a.dataset.section === page));
    navLinks.forEach((a) => a.addEventListener("click", () => setMenu(false)));
  }

  /* ---------- Scroll-spy (homepage) ---------- */
  function initScrollSpy() {
    const sections = navLinks
      .map((a) => document.getElementById(a.dataset.section))
      .filter(Boolean)
      .sort((a, b) => a.offsetTop - b.offsetTop);
    let ticking = false;
    const update = () => {
      ticking = false;
      const line = header.offsetHeight + window.innerHeight * 0.35;
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      let current = null;
      for (const s of sections) if (s.getBoundingClientRect().top <= line) current = s.id;
      if (atBottom) current = "connect";
      navLinks.forEach((a) => {
        const on = a.dataset.section === current;
        a.classList.toggle("is-active", on);
        on ? a.setAttribute("aria-current", "location") : a.removeAttribute("aria-current");
      });
    };
    window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  /* ---------- Land on #hash after async content renders ---------- */
  let userScrolled = false;
  ["wheel", "touchstart", "keydown"].forEach((ev) => window.addEventListener(ev, () => (userScrolled = true), { once: true, passive: true }));
  const settleHash = () => { if (location.hash && !userScrolled) scrollToId(decodeURIComponent(location.hash.slice(1)), false); };

  /* =========================================================
     Data helpers
     ========================================================= */
  const loadJSON = async (url) => {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.json();
  };
  // Opened straight from disk: browsers block fetch() of local JSON on file://.
  // Explain once, at the top, instead of repeating it in every section.
  if (location.protocol === "file:") {
    const note = document.createElement("p");
    note.className = "dev-notice";
    note.setAttribute("role", "status");
    note.innerHTML = "Preview opened from disk — gear loads from JSON and need a local server. In the project folder run <code>npm run dev</code> and open the address it prints.";
    header.after(note);
  }
  const errorBox = (what, link) =>
    `<p class="load-error">${what} couldn't load right now.${link ? ` <a class="text-link" href="${link}" target="_blank" rel="noopener">Watch on YouTube <span>→</span></a>` : ""}</p>`;

  /* ---------- Section loading indicator (small riding motorcycle) ---------- */
  // Inline SVG so each instance animates independently; ~64px wide.
  const MOTO_SVG = `
    <svg class="moto" viewBox="0 0 72 40" width="64" height="36" aria-hidden="true" focusable="false">
      <path class="moto-frame" d="M14 30 29 25M58 30 55 16.5"/>
      <g class="moto-wheel"><circle class="tyre" cx="14" cy="30" r="7.5"/><circle class="rim" cx="14" cy="30" r="4.8"/><path d="M14 30V25.2M14 30l4.2 2.4M14 30l-4.2 2.4"/></g>
      <g class="moto-wheel"><circle class="tyre" cx="58" cy="30" r="7.5"/><circle class="rim" cx="58" cy="30" r="4.8"/><path d="M58 30V25.2M58 30l4.2 2.4M58 30l-4.2 2.4"/></g>
      <path class="moto-body" d="M3 12.5 17 17.5h7l5-4.5 11-.6 7 1.2 6.5-4.6 6 4 4.5 5-4 3-6 2.8-10 2.6H30l-4-3-6-2.6-9-3.4Z"/>
      <path class="moto-accent" d="M33 19.5 55.5 16"/>
    </svg>`;
  const loaderHTML = (label) => `
    <div class="loader" role="status" aria-live="polite">
      <div class="loader-track">${MOTO_SVG}</div>
      <span class="loader-label">${esc(label)}</span>
    </div>`;
  // Show the loader only if loading is actually slow (avoids a flash when data is
  // instant or cached). Returns a stop() to call when content or an error is ready.
  const LOADER_DELAY = 120;
  function showLoader(el, label) {
    if (!el) return () => {};
    let done = false;
    const t = setTimeout(() => {
      if (done || el.childElementCount) return; // content already there
      el.setAttribute("aria-busy", "true");
      el.innerHTML = loaderHTML(label);
    }, LOADER_DELAY);
    return () => { done = true; clearTimeout(t); el.removeAttribute("aria-busy"); };
  }
  let videosPromise;
  const getVideos = () => (videosPromise ||= loadJSON(DATA.videos));

  /* ---------- Review (video) helpers ---------- */
  const fmtDate = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const ext = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 9l6-6M4 3h5v5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
  const hq = (v) => `https://i.ytimg.com/vi/${encodeURIComponent(v.youtubeVideoId)}/hqdefault.jpg`;
  const sortVideos = (videos) => [...videos].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  /* =========================================================
     Renderers
     ========================================================= */
  /* ---------- Reviews: grouped by segment ---------- */
  const groupBySegment = ({ segments = [], videos = [] }) =>
    segments
      .map((s) => ({ ...s, items: sortVideos(videos.filter((v) => v.segment === s.id)) }))
      .filter((s) => s.items.length);

  async function renderSegmentPreview(grid, totalsEl) {
    try {
      const data = await getVideos();
      const groups = groupBySegment(data);
      const reviewed = data.videos.filter((v) => v.segment);
      const brands = new Set(reviewed.map((v) => v.brand)).size;
      totalsEl.textContent = `${reviewed.length} reviews across ${brands} brands — newest first in each segment.`;
      grid.innerHTML = groups.map((g) => `
        <a class="segment-card" href="reviews.html#seg-${esc(g.id)}">
          <div class="segment-top">
            <h3>${esc(g.name)}</h3>
            <span class="segment-count">${String(g.items.length).padStart(2, "0")}</span>
          </div>
          <ul>${g.items.map((v) => `<li>${esc(v.title)}</li>`).join("")}</ul>
        </a>`).join("");
    } catch (err) {
      console.error(err);
      grid.innerHTML = errorBox("Reviews");
    }
  }

  async function renderReviewIndex(indexEl, navEl) {
    let data;
    try { data = await getVideos(); } catch (err) {
      console.error(err);
      indexEl.innerHTML = errorBox("Reviews", "https://www.youtube.com/@dhekno/videos");
      return;
    }
    const groups = groupBySegment(data);
    navEl.innerHTML = groups.map((g) =>
      `<a class="filter" href="#seg-${esc(g.id)}">${esc(g.name)}<span class="count">${g.items.length}</span></a>`).join("");
    indexEl.innerHTML = groups.map((g) => `
      <section class="review-group" id="seg-${esc(g.id)}">
        <div class="review-group-head">
          <h2>${esc(g.name)}</h2>
          <span>${g.items.length} ${g.items.length === 1 ? "review" : "reviews"}</span>
        </div>
        ${g.items.map((v) => `
          <a class="review-row" href="${esc(v.youtubeUrl)}" target="_blank" rel="noopener">
            <span class="review-thumb"><img src="${esc(hq(v))}" alt="" loading="lazy"></span>
            <span class="review-main">
              <span class="review-brand">${esc(v.brand)}</span>
              <span class="review-title">${esc(v.title)}</span>
            </span>
            <span class="review-date">${fmtDate(v.publishedAt)}</span>
            <span class="review-go">Watch ${ext}</span>
          </a>`).join("")}
      </section>`).join("");
  }

  /* ---------- Products: data helpers ---------- */
  let productsPromise;
  const getProducts = () => (productsPromise ||= loadJSON(DATA.products));
  // Local paths in the JSON are relative to the site root.
  const asset = (path = "") => (/^(https?:)?\/\//.test(path) || path.startsWith("/") ? path : ROOT + path);
  // Only web links leave the site; anything else (javascript:, data:, typos) is dropped.
  const webUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch { return ""; } };
  const images = (p) => (p.images?.length ? p.images : p.image ? [p.image] : []);
  // Older single-seller entries (url/store/price/showPrice) still work.
  const onlineStores = (p) => p.onlineStores ?? (p.url ? [{ name: p.store, url: p.url, price: p.price, showPrice: p.showPrice }] : []);
  // Prices are shown only where the seller allows it (showPrice false = e.g. Amazon Associates rules).
  const shownPrice = (s) => (s.showPrice && s.price ? s.price : "");
  // "₹4,020" → 4020. Anything that isn't exactly one positive number (blank,
  // "On request", ranges) is not a usable price and never counts as 0.
  const priceValue = (text) => {
    const nums = String(text || "").match(/\d[\d,]*(?:\.\d+)?/g);
    if (!nums || nums.length !== 1) return null;
    const n = Number(nums[0].replace(/,/g, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  // The one price a product may display (card + price sort): the lowest valid
  // displayable online price. Hidden (showPrice false) prices are never used.
  const displayPrice = (p) => {
    const shown = onlineStores(p).map(shownPrice).filter(Boolean);
    const valued = shown.map((text) => ({ text, value: priceValue(text) })).filter((x) => x.value !== null);
    if (valued.length) return valued.reduce((a, b) => (b.value < a.value ? b : a));
    return { text: shown[0] || "", value: null };
  };
  const productHref = (p) => `${ROOT}gear/product.html?id=${encodeURIComponent(p.id)}`;
  const arrow = '<span class="arrow" aria-hidden="true">→</span>';

  /* ---------- Gear page: search / filter / sort ---------- */
  const fold = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // Every word typed must appear in the product's name or brand.
  const matchesQuery = (p, q) => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    const hay = fold(`${p.brand} ${p.name}`);
    return words.every((w) => hay.includes(w));
  };
  const byName = (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true });
  // No product carries a date, so "newest" is the order in products.json
  // (add new products at the top). Every sort falls back to that order on ties,
  // which keeps results stable.
  const SORTS = {
    "newest": () => 0,
    "name-asc": (a, b) => byName(a.p, b.p),
    "name-desc": (a, b) => byName(b.p, a.p),
    "price-asc": (a, b) => (a.price === null) - (b.price === null) || (a.price ?? 0) - (b.price ?? 0),
    "price-desc": (a, b) => (a.price === null) - (b.price === null) || (b.price ?? 0) - (a.price ?? 0),
  };
  const sortProducts = (list, sort) =>
    list
      .map((p, i) => ({ p, i, price: displayPrice(p).value }))
      .sort((a, b) => (SORTS[sort] || SORTS.newest)(a, b) || a.i - b.i)
      .map((x) => x.p);

  /* ---------- Products: grid (homepage preview + gear page) ---------- */
  async function renderProducts(grid, filters, limit) {
    let data;
    try { data = await getProducts(); } catch (err) {
      console.error(err);
      grid.innerHTML = errorBox("Gear");
      return;
    }
    const { categories = [], products = [] } = data;
    const card = (p) => {
      const price = displayPrice(p).text;
      const img = images(p)[0];
      return `
      <a class="product-card" href="${esc(productHref(p))}">
        <div class="product-img">${img ? `<img src="${esc(asset(img))}" alt="${esc(`${p.brand} ${p.name}`)}" loading="lazy">` : ""}</div>
        <div class="product-body">
          <span class="product-brand">${esc(p.brand)}</span>
          <h3 class="product-name">${esc(p.name)}</h3>
          ${p.variant ? `<span class="product-variant">${esc(p.variant)}</span>` : ""}
          <div class="product-foot">
            ${price ? `<span class="product-price">${esc(price)}</span>` : ""}
            <span class="product-link">View details ${arrow}</span>
          </div>
        </div>
      </a>`;
    };

    if (!filters) { // homepage preview
      grid.innerHTML = products.slice(0, limit || products.length).map(card).join("");
      return;
    }

    // Gear page: category + search + sort, all applied together.
    const search = $("#gearSearch"), clear = $("#gearSearchClear"), sortSel = $("#gearSort"), countEl = $("#resultsCount");
    const catName = Object.fromEntries(categories.map((c) => [c.id, c.name]));
    const counts = products.reduce((m, p) => ((m[p.category] = (m[p.category] || 0) + 1), m), {});
    // Only categories that actually have products, in the order of `categories`.
    const tabs = [{ id: "all", name: "All Gear" }, ...categories.filter((c) => counts[c.id])];
    filters.innerHTML = tabs.map((c) => `
      <button class="filter" type="button" data-cat="${esc(c.id)}" aria-pressed="false">
        ${esc(c.name)}<span class="count">${c.id === "all" ? products.length : counts[c.id]}</span>
      </button>`).join("");

    // State lives in the URL (?category=&q=&sort=) so Back from a product page restores it.
    const params = new URLSearchParams(location.search);
    const state = {
      cat: tabs.some((t) => t.id === params.get("category")) ? params.get("category") : "all",
      q: params.get("q") || "",
      sort: SORTS[params.get("sort")] ? params.get("sort") : "newest",
    };
    search.value = state.q;
    sortSel.value = state.sort;

    const syncUrl = () => {
      const q = new URLSearchParams();
      if (state.cat !== "all") q.set("category", state.cat);
      if (state.q.trim()) q.set("q", state.q.trim());
      if (state.sort !== "newest") q.set("sort", state.sort);
      const qs = q.toString();
      history.replaceState(history.state, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
    };

    const update = () => {
      $$(".filter", filters).forEach((b) => b.setAttribute("aria-pressed", b.dataset.cat === state.cat));
      clear.hidden = !state.q;
      const inCat = state.cat === "all" ? products : products.filter((p) => p.category === state.cat);
      const list = sortProducts(inCat.filter((p) => matchesQuery(p, state.q)), state.sort);
      const where = state.cat === "all" ? "" : ` in ${catName[state.cat]}`;
      countEl.textContent = list.length === products.length
        ? `${list.length} ${list.length === 1 ? "product" : "products"}`
        : `${list.length} of ${products.length} products${where}${state.q.trim() ? ` matching “${state.q.trim()}”` : ""}`;
      grid.innerHTML = list.length ? list.map(card).join("") : `
        <div class="empty gear-empty">
          <p>No gear matches${state.q.trim() ? ` “${esc(state.q.trim())}”` : ""}${esc(where)}.</p>
          <p>Try a brand or product name, or browse everything.</p>
          <div class="gear-empty-actions">
            ${state.q ? `<button class="btn btn-ghost btn-sm" type="button" data-reset="q">Clear search</button>` : ""}
            ${state.cat !== "all" ? `<button class="btn btn-ghost btn-sm" type="button" data-reset="all">Show all gear</button>` : ""}
          </div>
        </div>`;
      syncUrl();
    };

    filters.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter");
      if (!btn) return;
      state.cat = btn.dataset.cat;
      update();
    });
    search.addEventListener("input", () => { state.q = search.value; update(); });
    search.addEventListener("keydown", (e) => { if (e.key === "Escape" && search.value) { e.stopPropagation(); clearSearch(); } });
    const clearSearch = () => { search.value = state.q = ""; update(); search.focus(); };
    clear.addEventListener("click", clearSearch);
    sortSel.addEventListener("change", () => { state.sort = sortSel.value; update(); });
    grid.addEventListener("click", (e) => {
      const r = e.target.closest("[data-reset]");
      if (!r) return;
      if (r.dataset.reset === "q") clearSearch();
      else { state.cat = "all"; state.q = search.value = ""; update(); }
    });
    update();
  }

  /* ---------- Product detail (gear/product.html?id=…) ---------- */
  const pin = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="9.5" r="2.5" fill="currentColor"/></svg>';

  async function renderProductDetail(el) {
    let data;
    try { data = await getProducts(); } catch (err) {
      console.error(err);
      el.innerHTML = errorBox("This product");
      return;
    }
    const { categories = [], products = [] } = data;
    const id = new URLSearchParams(location.search).get("id");
    const p = products.find((x) => x.id === id);
    if (!p) {
      el.innerHTML = `
        <div class="pd-missing">
          <h1>Product not found</h1>
          <p>This product isn't in the collection${id ? "" : " — no product was specified"}. It may have been removed or the link may be incomplete.</p>
          <a class="btn btn-ghost" href="${ROOT}gear.html">Browse all gear</a>
        </div>`;
      document.title = "Product not found — DheKnO.";
      return;
    }
    const title = `${p.brand} ${p.name}`;
    document.title = `${title} — DheKnO.`;
    const category = categories.find((c) => c.id === p.category)?.name;
    const imgs = images(p);
    const sellers = onlineStores(p).filter((s) => webUrl(s.url));
    const stores = p.localStores || [];
    const specs = (p.specs || []).filter((s) => s && s.label && s.value);

    const gallery = `
      <div class="pd-gallery">
        <div class="pd-main product-img">${imgs[0] ? `<img id="pdMainImg" src="${esc(asset(imgs[0]))}" alt="${esc(title)}">` : ""}</div>
        ${imgs.length > 1 ? `
        <div class="pd-thumbs" role="group" aria-label="Product images">
          ${imgs.map((src, i) => `
            <button class="pd-thumb product-img" type="button" data-src="${esc(asset(src))}" aria-pressed="${i === 0}" aria-label="Image ${i + 1} of ${imgs.length}">
              <img src="${esc(asset(src))}" alt="" loading="lazy">
            </button>`).join("")}
        </div>` : ""}
      </div>`;

    const sellerList = sellers.length ? `
      <ul class="seller-list">
        ${sellers.map((s) => {
          const price = shownPrice(s);
          return `
          <li>
            <a class="seller" href="${esc(webUrl(s.url))}" target="_blank" rel="noopener sponsored">
              <span class="seller-name">${esc(s.name || "Online store")}</span>
              <span class="seller-price">${price ? esc(price) : `Check price on ${esc(s.name || "the store")}`}</span>
              <span class="seller-go">Buy ${ext}</span>
            </a>
          </li>`;
        }).join("")}
      </ul>` : `<p class="pd-empty">No online sellers listed yet.</p>`;

    const storeCard = (s) => {
      const maps = webUrl(s.mapsUrl);
      const phone = s.phone ? String(s.phone) : "";
      const tel = phone.replace(/[^\d+]/g, "");
      const price = s.price ? String(s.price) : "";
      return `
        <li class="store">
          <div class="store-head">
            <h3>${esc(s.name || "Local store")}</h3>
            ${price || s.availability ? `<p class="store-stock">${[price, s.availability].filter(Boolean).map(esc).join(" · ")}</p>` : ""}
          </div>
          ${s.address ? `<p class="store-address">${esc(s.address)}</p>` : ""}
          ${phone || s.email ? `<p class="store-contact">
            ${phone ? `<a href="tel:${esc(tel)}">${esc(phone)}</a>` : ""}
            ${s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : ""}
          </p>` : ""}
          ${maps
            ? `<a class="dir-btn" href="${esc(maps)}" target="_blank" rel="noopener">${pin} Get Directions</a>`
            : `<button class="dir-btn" type="button" disabled>${pin} Get Directions<span class="sr-only"> (no map link for this store)</span></button>`}
        </li>`;
    };

    el.innerHTML = `
      <article class="pd-grid">
        ${gallery}
        <div class="pd-info">
          <p class="kicker">${esc(p.brand)}</p>
          <h1>${esc(p.name)}</h1>
          ${p.variant || category ? `<p class="pd-meta">${[p.variant, category].filter(Boolean).map(esc).join(" · ")}</p>` : ""}
          ${p.description ? `<p class="pd-desc">${esc(p.description)}</p>` : ""}
          <h2 class="pd-h">Buy online</h2>
          ${sellerList}
        </div>
      </article>
      ${specs.length ? `
      <section class="pd-block" aria-labelledby="pdSpecs">
        <h2 class="pd-h" id="pdSpecs">Specifications</h2>
        <dl class="spec-list">${specs.map((s) => `<div><dt>${esc(s.label)}</dt><dd>${esc(s.value)}</dd></div>`).join("")}</dl>
      </section>` : ""}
      <section class="pd-block" aria-labelledby="pdStores">
        <h2 class="pd-h" id="pdStores">Local stores</h2>
        ${stores.length ? `<ul class="store-list">${stores.map(storeCard).join("")}</ul>` : `<p class="pd-empty">No local stores listed for this product yet.</p>`}
      </section>`;

    const main = $("#pdMainImg", el);
    el.addEventListener("click", (e) => {
      const t = e.target.closest(".pd-thumb");
      if (!t || !main) return;
      main.src = t.dataset.src;
      $$(".pd-thumb", el).forEach((b) => b.setAttribute("aria-pressed", b === t));
    });
  }

  /* ---------- Reveal on scroll ---------- */
  if ("IntersectionObserver" in window && !reducedMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -10% 0px" });
    $$(".section-head, .about-grid, .footer-cta, .channel-cta-inner").forEach((el) => {
      el.classList.add("reveal");
      io.observe(el);
    });
  }

  /* =========================================================
     Boot
     ========================================================= */
  const jobs = [];
  // Each section loads independently with its own inline loader; nothing blocks the page.
  const run = (el, label, render) => {
    if (!el) return;
    const stop = showLoader(el, label);
    jobs.push(render().finally(stop));
  };
  run($("#reviewIndex"), "Loading reviews", () => renderReviewIndex($("#reviewIndex"), $("#segmentNav")));
  run($("#productGrid"), "Loading gear", () => renderProducts($("#productGrid"), $("#filters"), Number($("#productGrid").dataset.limit) || 0));
  run($("#productDetail"), "Loading gear", () => renderProductDetail($("#productDetail")));

  Promise.allSettled(jobs).then(() => {
    settleHash();
    if (isHome) initScrollSpy();
  });
})();
