// Runs every *.test.mjs in this folder against a private Vite dev server.
// Usage: npm test
// Starts its own Vite server on TEST_PORT (default 5199) so it never clashes with a
// `npm run dev` you already have open, passes its address to each suite as TEST_BASE,
// and stops it afterwards. Admin pages need Vite (ES modules + .env values).
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const PORT = Number(process.env.TEST_PORT || 5199);

const server = await createServer({
  root: ROOT,
  configFile: join(ROOT, "vite.config.js"),
  logLevel: "error",
  // forwardConsole off: suites trigger browser errors on purpose (failed loads).
  server: { host: "127.0.0.1", port: PORT, strictPort: true, hmr: false, forwardConsole: false },
});
await server.listen();
const BASE = `http://localhost:${PORT}/`;

let failed = 0;
const only = process.argv.slice(2);
for (const file of readdirSync(HERE).filter((f) => f.endsWith(".test.mjs") && (!only.length || only.some((o) => f.includes(o)))).sort()) {
  console.log(`\n▶ ${file}`);
  const code = await new Promise((r) => spawn(process.execPath, [join(HERE, file)], { stdio: "inherit", env: { ...process.env, TEST_BASE: BASE } }).on("exit", r));
  if (code !== 0) failed++;
}
await server.close();
console.log(failed ? `\n${failed} suite(s) failed` : "\nAll suites passed");
process.exit(failed ? 1 : 0);
