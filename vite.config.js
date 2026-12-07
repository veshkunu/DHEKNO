// Vite dev server (`npm run dev`) and production build (`npm run build` -> dist/).
// The public site is plain HTML/CSS/JS; the admin pages (admin/*.html) use ES
// modules from src/admin/ plus the Supabase client, which Vite resolves and fills
// with VITE_* values from .env (or the host's environment variables at build time).
//
// `public/` holds ordinary site assets referenced as public/images/..., so Vite's
// special public-dir handling is turned off.
import { cpSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

// Every HTML page the site serves. Add new pages here so they are built.
const pages = [
  "index.html",
  "gear.html",
  "gear/product.html",
  "reviews.html",
  "admin/index.html",
  "admin/login.html",
  "admin/forgot-password.html",
  "admin/reset-password.html",
];

// Files the public pages load at runtime by path, which Vite does not bundle:
// app.js (a classic script), the JSON data it fetches, and the images it references.
const runtimeFiles = ["app.js", "src/data", "public"];

const copyRuntimeFiles = {
  name: "copy-runtime-files",
  apply: "build",
  writeBundle(options) {
    for (const path of runtimeFiles) {
      cpSync(resolve(root, path), resolve(options.dir, path), { recursive: true });
    }
  },
};

export default {
  publicDir: false,
  // Multi-page site: unknown URLs return 404 instead of falling back to index.html.
  appType: "mpa",
  build: {
    rollupOptions: {
      input: Object.fromEntries(pages.map((page) => [page.replace(/\.html$/, ""), resolve(root, page)])),
    },
  },
  plugins: [copyRuntimeFiles],
};
