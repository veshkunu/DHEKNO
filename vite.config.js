// Vite dev server (`npm run dev`). The public site is plain HTML/CSS/JS and needs no
// build; the admin pages (admin/*.html) use ES modules from src/admin/ plus the
// Supabase client, which Vite resolves and fills with VITE_* values from .env.
//
// `public/` holds ordinary site assets referenced as public/images/..., so Vite's
// special public-dir handling is turned off.
export default {
  publicDir: false,
  // Multi-page site: unknown URLs return 404 instead of falling back to index.html.
  appType: "mpa",
};
