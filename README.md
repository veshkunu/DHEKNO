# DHEKNO — Ride. Review. Repeat.

Static public site plus a small admin area. Public pages: `index.html` (home), `gear.html` (all gear,
the main discovery page) and `gear/product.html?id=<product-id>` (one reusable
product detail page). Homepage order matches the nav: Hero → About → Featured
Gear → Connect. ABOUT and CONNECT scroll to homepage sections (`index.html#about`,
`index.html#connect`); GEAR opens `gear.html` from every page.
`reviews.html` still exists but is no longer linked from anywhere.

## Run locally
Gear loads from JSON (`src/data/`). Browsers block that when a
page is opened straight from disk (`file://`), so use the dev server:

    npm install          # once: Vite + Supabase client
    npm run dev          # Vite → http://127.0.0.1:5173

The public pages are plain HTML/CSS/JS and also work under any static server
(`node tools/serve.mjs`). The admin pages need Vite: they use ES modules and the
Supabase settings in `.env` (copy `.env.example`; only the publishable key goes there).

## Admin (sign-in only so far)
    admin/login.html          email + password sign-in (Supabase Auth)
    admin/index.html          protected admin home (placeholder for the dashboard)
    admin/forgot-password.html  request a password-reset email
    admin/reset-password.html   choose a new password (opened from that email)
    src/admin/auth.js         reusable auth: checkAdminAccess, signInAdmin,
                              signOutAdmin, requireAdmin, logoutAndRedirect
    src/supabaseClient.js     Supabase client (reads VITE_* from .env)

- Access = a session verified with Supabase (`auth.getUser()`) **and** a row in
  `public.admin_roles` with role `admin` or `super_admin`, read fresh for that user.
  Nothing role-related is trusted from the browser.
- Protected pages start hidden and redirect to the login page unless access is
  confirmed. They re-check when the tab becomes visible again.
- Password reset: the email link must point at `/admin/reset-password.html` on
  an address listed in Supabase → Authentication → URL Configuration → Redirect
  URLs. The reset page only accepts a session created by that link; it changes the
  password, signs out everywhere and returns to sign in. A reset-link session cannot
  open the admin area.
- This is UI protection only. Supabase Row Level Security is what actually
  protects the data; every admin query must also be allowed by RLS.
- Add a protected page: give `<html>` the `auth-pending` class, add
  `<style>html.auth-pending .admin-shell{display:none}</style>`, wrap content in
  `.admin-shell`, and call `await requireAdmin()` from its module.

## Structure
    index.html, gear.html, styles.css, app.js
    gear/product.html         product detail (reads ?id=)
    reviews.html              unlinked review index (kept for now)
    src/data/videos.json      YouTube reviews + segments (feeds reviews.html only)
    src/data/products.json    curated gear
    public/images/branding/   creator photo
    public/images/products/   product images
    tools/update-videos.py    pulls new uploads from the YouTube feed
    tools/serve.mjs           dev server used by `npm run dev`
    tests/                    headless-Chrome checks (`npm test`)
    admin/, src/admin/        admin sign-in (see Admin below)

## Edit content
- **Reviews:** `src/data/videos.json` (each YouTube review, grouped by `segment`). Fields: `id`, `title`, `description`,
  `youtubeVideoId`, `youtubeUrl`, `thumbnail`, `category`, `publishedAt`, `featured`,
  `brand`, `segment` (one of the ids in `segments`; drives the Reviews index).
  `python tools/update-videos.py` adds new uploads and keeps your edits.
- **Gear:** `src/data/products.json`. `category` must match an id in `categories`;
  the Gear page shows a filter for each category that has products.
  **Add new products at the top of the list:** there is no date field, so
  "Newest First" sorting uses the order in this file.
  Price sorting uses only prices allowed to be shown (`showPrice: true`) that are
  a single number; products without one stay visible, after priced ones.
  The Gear page keeps category, search and sort in the URL (`?category=&q=&sort=`). Per product (leave unknown fields empty):
  - `id` (used in the URL), `name`, `brand`, `variant`, `description`
  - `images`: list of paths; the first is the card image
  - `specs`: `[{ "label": "Weight", "value": "1.4 kg" }]`
  - `onlineStores`: `[{ "name", "url", "price", "showPrice" }]`, one per seller.
    `showPrice: false` hides the price (Amazon Associates rules forbid
    manually-copied prices). Only http(s) URLs are shown.
  - `localStores`: `[{ "name", "address", "phone", "email", "price", "availability", "mapsUrl" }]`.
    Without `mapsUrl` the Get Directions button shows disabled.
- **Hero photo:** `public/images/branding/creator-kyt-helmet.jpg`. Replace with a
  higher-resolution export of the same photo, same filename, when available.

## Tests
    npm test

Starts a private Vite server on port 5199 (so it never clashes with your
`npm run dev`), runs every `tests/*.test.mjs` in headless Chrome, then stops it.
`npm test admin` runs only matching suites. Covered: admin sign-in, roles, route
protection and logout (Supabase is mocked in the browser: no real accounts or
network calls), navigation and section order, data rendering, images,
product cards and detail pages (sellers, price rules, local stores via a fixture),
Gear page category filter, search and sorting,
console errors, and the section loading indicator under slow/failing/fast loads.
Needs Google Chrome installed; set `CHROME_PATH` if it lives elsewhere.
