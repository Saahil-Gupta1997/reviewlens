// Runs the two keyword systems of the app-reviews study over all 74 questions:
//   S0  the shipped retriever, searchEvidence from lib/reviewlens/intelligence.ts, unchanged
//   S1  BM25 (scripts/eval-lib/bm25.mjs)
// Run scripts/eval-corpus.mjs first. Writes eval/app-reviews/runs/S0.json and S1.json:
// review ids and scores only, never review text.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { createBM25 } from "./eval-lib/bm25.mjs";
import { DIR } from "./eval-lib/study.mjs";

const corpus = JSON.parse(
  await readFile(".cache/eval/app-reviews/corpus.json", "utf8"),
);
const { questions } = JSON.parse(
  await readFile(`${DIR}/questions.json`, "utf8"),
);

// Bundle the shipped module as-is so S0 is exactly what the app runs.
const bundle = path.resolve("work/eval/intelligence.mjs");
await build({
  entryPoints: ["lib/reviewlens/intelligence.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: bundle,
  logLevel: "silent",
});
const { classifyAspects, searchEvidence } = await import(
  pathToFileURL(bundle).href
);

// Reviews as the app builds them on import (lib/reviewlens/ingest.ts), in corpus order.
const reviews = corpus.map((r) => ({
  id: r.id,
  text: r.text,
  rating: r.rating,
  date: r.date,
  product: "K-9 Mail",
  version: "",
  region: "",
  source: "Google Play",
  aspects: classifyAspects(r.text),
}));
const bm25 = createBM25(corpus);

const round = (x) => Math.round(x * 1e5) / 1e5;
const runs = {
  S0: {
    system: "S0",
    about:
      "Shipped keyword retriever, searchEvidence(reviews, question, 100). No scores: it ranks by theme or token matches and abstains by returning nothing.",
    results: Object.fromEntries(
      questions.map((q) => [
        q.id,
        searchEvidence(reviews, q.question, 100).map((r) => [r.id, null]),
      ]),
    ),
  },
  S1: {
    system: "S1",
    about: "BM25, k1 1.2, b 0.75; scores are raw BM25.",
    results: Object.fromEntries(
      questions.map((q) => [
        q.id,
        bm25(q.question, 100).map(([id, s]) => [id, round(s)]),
      ]),
    ),
  },
};

await mkdir(`${DIR}/runs`, { recursive: true });
for (const run of Object.values(runs)) {
  const body = Object.entries(run.results)
    .map(([q, list]) => `    ${JSON.stringify(q)}: ${JSON.stringify(list)}`)
    .join(",\n");
  await writeFile(
    `${DIR}/runs/${run.system}.json`,
    `{\n  "system": ${JSON.stringify(run.system)},\n  "about": ${JSON.stringify(run.about)},\n  "results": {\n${body}\n  }\n}\n`,
  );
  const empty = Object.values(run.results).filter((l) => !l.length).length;
  console.log(
    `${run.system}: ${questions.length} questions, ${empty} with no results`,
  );
}
