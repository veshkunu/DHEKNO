// Runs every *.test.mjs in this folder against the local dev server.
// Usage: npm test        (starts tools/serve.mjs on :5173 if nothing is listening, stops it afterwards)
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const URL_ = "http://localhost:5173/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const up = async () => { try { return (await fetch(URL_)).ok; } catch { return false; } };

let server = null;
if (!(await up())) {
  server = spawn(process.execPath, [join(ROOT, "tools", "serve.mjs")], { stdio: "ignore" });
  for (let i = 0; i < 40 && !(await up()); i++) await sleep(250);
  if (!(await up())) { console.error("Dev server did not start on :5173"); server.kill(); process.exit(1); }
}

let failed = 0;
for (const file of readdirSync(HERE).filter((f) => f.endsWith(".test.mjs")).sort()) {
  console.log(`\n▶ ${file}`);
  const code = await new Promise((r) => spawn(process.execPath, [join(HERE, file)], { stdio: "inherit" }).on("exit", r));
  if (code !== 0) failed++;
}
server?.kill();
console.log(failed ? `\n${failed} suite(s) failed` : "\nAll suites passed");
process.exit(failed ? 1 : 0);
