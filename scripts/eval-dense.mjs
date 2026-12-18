// Runs the in-browser systems of the app-reviews study in headless Chrome:
//   D1–D3  dense retrieval with three embedding models
//   H1–H3  reciprocal rank fusion of S1 (BM25) with each D
//   R      cross-encoder reranking of the top 30 of the hybrid with the best dev nDCG@10
// and measures their costs (cold load, embedding the corpus, query latency).
//
//   node scripts/eval-fetch.mjs && node scripts/eval-corpus.mjs && node scripts/eval-lexical.mjs
//   node scripts/eval-dense.mjs            # full run (writes runs/*.json and runs/costs.json)
//   node scripts/eval-dense.mjs --smoke    # 200 reviews, 5 questions, D1 only, writes nothing
//
// Needs Chrome or Edge (or CHROME_PATH). Uses only the pinned files in .cache/eval.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os, { tmpdir } from "node:os";
import path from "node:path";
import {
  DIR,
  loadStudy,
  metrics,
  mean,
  rrf,
  isAnswerable,
} from "./eval-lib/study.mjs";

const SMOKE = process.argv.includes("--smoke");
const TIMED = SMOKE ? 1 : 3;
const CDP_PORT = 9334;
const PREFIX = "Represent this sentence for searching relevant passages: ";
const DENSE = [
  {
    system: "D1",
    model: "Xenova/all-MiniLM-L6-v2",
    pooling: "mean",
    prefix: "",
  },
  {
    system: "D2",
    model: "Snowflake/snowflake-arctic-embed-xs",
    pooling: "cls",
    prefix: PREFIX,
  },
  {
    system: "D3",
    model: "Xenova/bge-small-en-v1.5",
    pooling: "cls",
    prefix: PREFIX,
  },
];
const RERANKER = "Xenova/ms-marco-MiniLM-L-6-v2";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// --- static server for the runner page, runtime, models and corpus -----------------------
const routes = [
  ["/runtime/", ".cache/eval/runtime/"],
  ["/models/", ".cache/eval/models/"],
];
const files = {
  "/runner.js": "scripts/eval-lib/runner.js",
  "/bm25.mjs": "scripts/eval-lib/bm25.mjs",
  "/corpus.json": ".cache/eval/app-reviews/corpus.json",
  "/questions.json": `${DIR}/questions.json`,
};
const TYPES = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".wasm": "application/wasm",
};
const server = createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (url === "/") {
    res.writeHead(200, { "content-type": "text/html" });
    return res.end(
      '<!doctype html><meta charset="utf-8"><script type="module" src="/runner.js"></script>',
    );
  }
  let file = files[url];
  for (const [prefix, dir] of routes)
    if (!file && url.startsWith(prefix)) file = dir + url.slice(prefix.length);
  if (!file || file.includes("..") || !existsSync(file)) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, {
    "content-type": TYPES[path.extname(file)] || "application/octet-stream",
    "cache-control": "no-store",
  });
  res.end(await readFile(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const ORIGIN = `http://127.0.0.1:${server.address().port}/`;

// --- headless Chrome over the DevTools protocol --------------------------------------------
function browserPath() {
  const found = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ]
    .filter(Boolean)
    .find((p) => existsSync(p));
  if (!found) throw Error("No Chrome or Edge found. Set CHROME_PATH.");
  return found;
}
const profile = await mkdtemp(path.join(tmpdir(), "reviewlens-eval-"));
const browser = spawn(
  browserPath(),
  [
    "--headless=new",
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ],
  { stdio: "ignore" },
);
async function until(check, what, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await check();
      if (v) return v;
    } catch {
      // not ready yet
    }
    await sleep(200);
  }
  throw Error("Timed out waiting for " + what);
}

let send;
let evaluate;
try {
  const target = await until(async () => {
    const list = await (
      await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)
    ).json();
    return list.find((t) => t.type === "page");
  }, "the browser");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 0;
  const pending = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (m.error) p.reject(Error(m.error.message));
    else p.resolve(m.result);
  };
  send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails)
      throw Error(
        r.exceptionDetails.exception?.description || r.exceptionDetails.text,
      );
    return r.result.value;
  };
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  const fresh = async () => {
    await send("Page.navigate", { url: ORIGIN });
    await until(() => evaluate("window.ready === true"), "the runner page");
  };
  const call = async (fn, arg) => {
    await fresh();
    return evaluate(`${fn}(${JSON.stringify(arg)})`);
  };

  const chrome = (await send("Browser.getVersion")).product;
  const study = await loadStudy();
  const order = new Map(
    JSON.parse(
      await readFile(".cache/eval/app-reviews/corpus.json", "utf8"),
    ).map((r, i) => [r.id, i]),
  );
  const sizeOf = async (model) => {
    const dir = `.cache/eval/models/${model}`;
    const names = [
      "config.json",
      "tokenizer.json",
      "tokenizer_config.json",
      "special_tokens_map.json",
      "onnx/model_quantized.onnx",
    ];
    let bytes = 0;
    for (const n of names) bytes += (await stat(`${dir}/${n}`)).size;
    return bytes;
  };
  const runtimeBytes = (
    await Promise.all(
      [
        "transformers.min.js",
        "ort-wasm-simd-threaded.jsep.wasm",
        "ort-wasm-simd-threaded.jsep.mjs",
      ].map((f) => stat(`.cache/eval/runtime/${f}`)),
    )
  ).reduce((s, x) => s + x.size, 0);

  // Cold load: one warm-up and three timed fresh-page loads per model.
  const coldLoad = async (fn, model) => {
    const ms = [];
    for (let k = 0; k < 1 + TIMED; k++) ms.push(await call(fn, model));
    return { warmUpMs: ms[0], timedMs: ms.slice(1) };
  };

  const costs = {
    measured: new Date().toISOString().slice(0, 10),
    machine: {
      cpu: os.cpus()[0].model.trim(),
      logicalCores: os.cpus().length,
      memoryGB: Math.round(os.totalmem() / 2 ** 30),
      os: `${os.type()} ${os.release()}`,
      browser: chrome,
      threads: 1,
    },
    note: "Cold load is measured from a local server with the HTTP cache off: it covers reading the files and building the inference session, not network transfer. Download sizes are listed separately.",
    runtimeBytes,
    systems: {},
  };
  const dense = {};
  const round = (x) => (x === null ? null : Math.round(x * 1e5) / 1e5);
  const writeRun = async (system, about, results) => {
    if (SMOKE) return;
    const body = Object.entries(results)
      .map(
        ([q, list]) =>
          `    ${JSON.stringify(q)}: ${JSON.stringify(list.map(([id, s]) => [id, round(s)]))}`,
      )
      .join(",\n");
    await writeFile(
      `${DIR}/runs/${system}.json`,
      `{\n  "system": ${JSON.stringify(system)},\n  "about": ${JSON.stringify(about)},\n  "results": {\n${body}\n  }\n}\n`,
    );
  };

  if (!SMOKE) {
    log("BM25 timing");
    costs.systems.S1 = {
      downloadBytes: 0,
      ...(await call("bm25Timing", { timedRuns: TIMED })),
    };
  }

  for (const d of SMOKE ? DENSE.slice(0, 1) : DENSE) {
    log(`${d.system} ${d.model}: cold load`);
    const load = await coldLoad("loadEmbedder", d.model);
    log(`${d.system}: embedding the corpus and running the questions`);
    const r = await call("denseRun", {
      ...d,
      timedRuns: TIMED,
      batch: 1,
      ...(SMOKE ? { limitReviews: 200, limitQuestions: 5 } : {}),
    });
    dense[d.system] = r.results;
    costs.systems[d.system] = {
      model: d.model,
      pooling: d.pooling,
      queryPrefix: d.prefix,
      dimensions: r.dim,
      downloadBytes: await sizeOf(d.model),
      coldLoad: load,
      embedCorpus: {
        reviews: r.reviews,
        warmUpMs: r.warmMs,
        timedMs: r.embedMs,
      },
      queryMs: r.queryMs,
    };
    log(
      `${d.system}: load ${load.timedMs.map((x) => x.toFixed(0)).join("/")} ms, embed ${r.embedMs.map((x) => (x / 1000).toFixed(1)).join("/")} s`,
    );
    await writeRun(
      d.system,
      `Dense retrieval, ${d.model} q8, ${d.pooling} pooling, cosine over all reviews.`,
      r.results,
    );
  }
  if (SMOKE) {
    const first = Object.entries(dense.D1)[0];
    log("smoke ok:", first[0], first[1].slice(0, 3));
  } else {
    // Hybrids, then pick the best on dev for the reranker.
    const s1 = JSON.parse(
      await readFile(`${DIR}/runs/S1.json`, "utf8"),
    ).results;
    const hybrids = {};
    for (const d of DENSE) {
      const h = `H${d.system.slice(1)}`;
      hybrids[h] = Object.fromEntries(
        Object.keys(s1).map((q) => [
          q,
          rrf(
            [s1[q].map((x) => x[0]), dense[d.system][q].map((x) => x[0])],
            order,
          ),
        ]),
      );
      await writeRun(
        h,
        `Reciprocal rank fusion (k = 60) of S1 and ${d.system} top 100.`,
        hybrids[h],
      );
    }
    const dev = study.questions.filter(
      (q) => q.split === "dev" && isAnswerable(q),
    );
    const devScore = Object.fromEntries(
      Object.entries(hybrids).map(([h, res]) => [
        h,
        mean(
          dev.map(
            (q) =>
              metrics(
                res[q.id].map((x) => x[0]),
                q.relevant,
              ).ndcg10,
          ),
        ),
      ]),
    );
    const best = Object.entries(devScore).sort((a, b) => b[1] - a[1])[0][0];
    log("dev nDCG@10 of hybrids:", devScore, "-> reranking", best);

    log(`R ${RERANKER}: cold load`);
    const load = await coldLoad("loadReranker", RERANKER);
    const lists = Object.fromEntries(
      Object.entries(hybrids[best]).map(([q, l]) => [q, l.map((x) => x[0])]),
    );
    const r = await call("rerankRun", {
      model: RERANKER,
      lists,
      depth: 30,
      timedRuns: TIMED,
    });
    costs.systems.R = {
      model: RERANKER,
      reranks: best,
      depth: 30,
      selectedBy: { devNdcg10: devScore },
      downloadBytes: await sizeOf(RERANKER),
      coldLoad: load,
      rerankMs: r.queryMs,
    };
    await writeRun(
      "R",
      `${RERANKER} q8 cross-encoder reorders the top 30 of ${best}; positions 31-100 keep ${best}'s order (score null).`,
      r.results,
    );
    await writeFile(
      `${DIR}/runs/costs.json`,
      JSON.stringify(costs, null, 2) + "\n",
    );
    log("wrote runs and costs");
  }
} finally {
  if (browser.exitCode === null) {
    if (process.platform === "win32")
      spawnSync("taskkill", ["/pid", String(browser.pid), "/T", "/F"]);
    else browser.kill("SIGTERM");
  }
  server.close();
  await sleep(300);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
