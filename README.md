# DHEKNO — Ride. Review. Repeat.

Static site, no build step. Pages: `index.html` (home, with previews) plus
`videos.html`, `gear.html`, `reviews.html` (full lists, reached via each section's MORE link).
Homepage order matches the nav: Hero → About → Videos → Gear → Reviews → Connect.
Nav items always scroll to homepage sections (`index.html#about` etc.).

## Run locally
Videos, gear and reviews load from JSON (`src/data/`). Browsers block that when a
page is opened straight from disk (`file://`), so use the dev server:

    npm run dev          # zero-dependency Node server → http://localhost:5173

No `npm install` needed. Alternatives: `npx vite` (config included), VS Code
"Live Server", or `python -m http.server`.

## Structure
    index.html, videos.html, gear.html, reviews.html, styles.css, app.js
    src/data/videos.json      video list (both pages read it)
    src/data/products.json    curated gear
    public/images/branding/   creator photo
    public/images/products/   product images
    tools/update-videos.py    pulls new uploads from the YouTube feed
    tools/serve.mjs           dev server used by `npm run dev`
    tests/                    headless-Chrome checks (`npm test`)

## Edit content
- **Videos:** `src/data/videos.json`. Fields: `id`, `title`, `description`,
  `youtubeVideoId`, `youtubeUrl`, `thumbnail`, `category`, `publishedAt`, `featured`,
  `brand`, `segment` (one of the ids in `segments`; drives the Reviews index).
  Set `"featured": true` on one entry to pin it on the Videos page (otherwise newest).
  `python tools/update-videos.py` adds new uploads and keeps your edits.
- **Gear:** `src/data/products.json`. `category` must match an id in `categories`;
  tabs appear once 2+ categories have products. `showPrice: false` hides price
  (Amazon Associates rules forbid manually-copied prices).
- **Hero photo:** `public/images/branding/creator-kyt-helmet.jpg`. Replace with a
  higher-resolution export of the same photo, same filename, when available.

## Tests
    npm test

Starts the dev server if needed and runs every `tests/*.test.mjs` in headless
Chrome (no dependencies): navigation and section order, data rendering, images,
console errors, and the section loading indicator under slow/failing/fast loads.
Needs Google Chrome installed; set `CHROME_PATH` if it lives elsewhere.
