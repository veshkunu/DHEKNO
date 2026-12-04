// Optional: the site also runs under Vite's dev server (`npx vite`) without code changes.
// `public/` holds ordinary site assets referenced as public/images/..., so Vite's
// special public-dir handling is turned off. No build step is needed — deploy the
// folder as-is (JSON in src/data is fetched at runtime).
export default {
  publicDir: false,
};
