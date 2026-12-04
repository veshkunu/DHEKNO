(() => {
  const DATA = { videos: "src/data/videos.json", products: "src/data/products.json" };
  const HOME_VIDEO_COUNT = 6;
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
    note.innerHTML = "Preview opened from disk — videos, gear and reviews load from JSON and need a local server. In the project folder run <code>npm run dev</code> and open the address it prints.";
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

  /* ---------- Video helpers ---------- */
  const fmtDate = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const playIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v16l14-8z"/></svg>';
  const ext = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 9l6-6M4 3h5v5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
  const hq = (v) => `https://i.ytimg.com/vi/${encodeURIComponent(v.youtubeVideoId)}/hqdefault.jpg`;
  const thumbFallback = (v) => `if(!this.dataset.fb){this.dataset.fb=1;this.src='${hq(v)}'}`;
  const sortVideos = (videos) => [...videos].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const pickFeatured = (videos) => videos.find((v) => v.featured) || videos[0];

  const videoCard = (v, { big = false, eager = false } = {}) => `
    <a class="video-card${big ? " featured" : ""}" href="${esc(v.youtubeUrl)}" target="_blank" rel="noopener">
      <div class="video-thumb">
        <img src="${esc(big ? v.thumbnail : hq(v))}" alt="" loading="${eager ? "eager" : "lazy"}" onerror="${thumbFallback(v)}">
        <span class="video-play">${playIcon}</span>
      </div>
      <div>
        <div class="video-meta"><span>${esc(v.category)}</span><span>${fmtDate(v.publishedAt)}</span></div>
        <h3>${esc(v.title)}</h3>
      </div>
    </a>`;

  /* =========================================================
     Renderers
     ========================================================= */
  async function renderHomeVideos(grid) {
    try {
      const { videos } = await getVideos();
      grid.innerHTML = sortVideos(videos).slice(0, HOME_VIDEO_COUNT)
        .map((v, i) => videoCard(v, { big: i === 0, eager: i < 3 })).join("");
    } catch (err) {
      console.error(err);
      grid.innerHTML = errorBox("Videos", "https://www.youtube.com/@dhekno/videos");
    }
  }

  async function renderVideosPage(featuredEl, gridEl) {
    let data;
    try { data = await getVideos(); } catch (err) {
      console.error(err);
      featuredEl.innerHTML = errorBox("Videos", "https://www.youtube.com/@dhekno/videos");
      return;
    }
    const videos = sortVideos(data.videos);
    const f = pickFeatured(videos);
    featuredEl.innerHTML = `
      <article class="feature">
        <a class="feature-media video-thumb" href="${esc(f.youtubeUrl)}" target="_blank" rel="noopener" aria-label="Play ${esc(f.title)} on YouTube">
          <img src="${esc(f.thumbnail)}" alt="" onerror="${thumbFallback(f)}">
          <span class="video-play">${playIcon}</span>
        </a>
        <div class="feature-copy">
          <p class="kicker">Latest video</p>
          <h2 id="featuredTitle">${esc(f.title)}</h2>
          <div class="video-meta"><span>${esc(f.category)}</span><span>${fmtDate(f.publishedAt)}</span></div>
          <p class="feature-desc">${esc(f.description)}</p>
          <a class="btn btn-primary" href="${esc(f.youtubeUrl)}" target="_blank" rel="noopener">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>
            Watch on YouTube
          </a>
        </div>
      </article>`;
    gridEl.innerHTML = videos.filter((v) => v !== f).map((v) => videoCard(v)).join("");
  }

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

  /* ---------- Products ---------- */
  async function renderProducts(grid, filters, limit) {
    let data;
    try { data = await loadJSON(DATA.products); } catch (err) {
      console.error(err);
      grid.innerHTML = errorBox("Gear");
      return;
    }
    const { categories = [], products = [] } = data;
    const card = (p) => `
      <article class="product-card">
        <div class="product-img"><img src="${esc(p.image)}" alt="${esc(`${p.brand} ${p.name}`)}" loading="lazy"></div>
        <div class="product-body">
          <span class="product-brand">${esc(p.brand)}</span>
          <h3 class="product-name">${esc(p.name)}</h3>
          ${p.variant ? `<span class="product-variant">${esc(p.variant)}</span>` : ""}
          <div class="product-foot">
            ${p.showPrice && p.price ? `<span class="product-price">${esc(p.price)}</span>` : ""}
            <a class="product-link" href="${esc(p.url)}" target="_blank" rel="noopener sponsored">View product ${ext}</a>
          </div>
        </div>
      </article>`;

    if (!filters) { // homepage preview
      grid.innerHTML = products.slice(0, limit || products.length).map(card).join("");
      return;
    }
    const catName = Object.fromEntries(categories.map((c) => [c.id, c.name]));
    const counts = products.reduce((m, p) => ((m[p.category] = (m[p.category] || 0) + 1), m), {});
    const tabs = [{ id: "all", name: "All" }, ...categories.filter((c) => counts[c.id])];
    filters.innerHTML = tabs.map((c, i) => `
      <button class="filter" role="tab" data-cat="${esc(c.id)}" aria-selected="${i === 0}">
        ${esc(c.name)}<span class="count">${c.id === "all" ? products.length : counts[c.id]}</span>
      </button>`).join("");
    filters.hidden = tabs.length <= 2; // a single category makes tabs redundant

    const show = (cat) => {
      const list = cat === "all" ? products : products.filter((p) => p.category === cat);
      grid.innerHTML = list.length ? list.map(card).join("") : `<p class="empty">New picks for ${esc(catName[cat] || "this category")} coming soon.</p>`;
    };
    filters.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter");
      if (!btn) return;
      $$(".filter", filters).forEach((b) => b.setAttribute("aria-selected", b === btn));
      show(btn.dataset.cat);
    });
    show("all");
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
  run($("#videoGrid"), "Loading videos", () => renderHomeVideos($("#videoGrid")));
  run($("#segmentGrid"), "Loading reviews", () => renderSegmentPreview($("#segmentGrid"), $("#reviewTotals")));
  run($("#featured"), "Loading videos", () => renderVideosPage($("#featured"), $("#allVideos")));
  run($("#reviewIndex"), "Loading reviews", () => renderReviewIndex($("#reviewIndex"), $("#segmentNav")));
  run($("#productGrid"), "Loading gear", () => renderProducts($("#productGrid"), $("#filters"), Number($("#productGrid").dataset.limit) || 0));

  Promise.allSettled(jobs).then(() => {
    settleHash();
    if (isHome) initScrollSpy();
  });
})();
