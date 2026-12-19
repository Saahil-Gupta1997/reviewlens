import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
await mkdir("work", { recursive: true });
for (const name of [
  "intelligence",
  "ingest",
  "evaluate",
  "device-answer",
  "provider-errors",
  "browser-api",
  "rag",
  "bm25",
])
  await build({
    entryPoints: [`lib/reviewlens/${name}.ts`],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: `work/${name}.mjs`,
  });
// The interface, so tests can render what each version says about itself.
await build({
  entryPoints: ["components/reviewlens/workspace.tsx"],
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  packages: "external",
  alias: {
    "next/link": "./static/next-link.tsx",
    "@/lib/reviewlens/device-client": "./static/device-client.ts",
    "@": ".",
  },
  outfile: "work/workspace.mjs",
});
await writeFile(
  "work/api-entry.ts",
  `import {GET,POST} from '../app/api/workspace/route';export default {fetch(request:Request){return request.method==='GET'?GET(request):POST(request);}};`,
);
await build({
  entryPoints: ["work/api-entry.ts"],
  bundle: true,
  platform: "browser",
  format: "esm",
  external: ["cloudflare:workers"],
  outfile: "work/api-worker.mjs",
});
const r = spawnSync(
  process.execPath,
  [
    "--test",
    "tests/reviewlens-engine.test.mjs",
    "tests/reviewlens-api.test.mjs",
    "tests/device-search.test.mjs",
    "tests/eval-timing.test.mjs",
    "tests/browser-api.test.mjs",
    "tests/interface-claims.test.mjs",
    "tests/eval-study.test.mjs",
  ],
  { stdio: "inherit" },
);
process.exit(r.status ?? 1);
