// Runs the keyword systems of the app-reviews study over all questions:
//   S0  the retriever shipped when the study was pre-registered: searchEvidence from
//       lib/reviewlens/intelligence.ts at commit 05100e4, bundled from git, unchanged
//   S1  BM25 (scripts/eval-lib/bm25.mjs)
//   P   the retriever shipped by DEC-14: searchEvidence at commit e63039b
// and records what each version of the basic answer path (answerQuestion) says to each
// question. It also checks that the product's BM25 (lib/reviewlens/bm25.ts) ranks exactly like
// S1 on the whole corpus.
// Run scripts/eval-corpus.mjs first. Writes eval/app-reviews/runs/S0.json, S1.json, P.json,
// basic-answers-before.json and basic-answers.json: review ids, scores and statuses only,
// never review text.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import { createBM25 } from "./eval-lib/bm25.mjs";
import { engineAt } from "./eval-lib/engine-at.mjs";
import { DIR } from "./eval-lib/study.mjs";

const BASELINE_COMMIT = "05100e4";
const AFTER_COMMIT = "e63039b"; // the engine the study reported after DEC-14

const corpus = JSON.parse(
  await readFile(".cache/eval/app-reviews/corpus.json", "utf8"),
);
const { questions } = JSON.parse(
  await readFile(`${DIR}/questions.json`, "utf8"),
);

async function bundle(entry, out) {
  const outfile = path.resolve(out);
  await build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile,
    logLevel: "silent",
  });
  return import(pathToFileURL(outfile).href);
}

const before = await engineAt(BASELINE_COMMIT, ["intelligence.ts", "types.ts"]);
const after = await engineAt(AFTER_COMMIT, [
  "intelligence.ts",
  "types.ts",
  "bm25.ts",
]);
const today = await bundle(
  "lib/reviewlens/intelligence.ts",
  "work/eval/intelligence.mjs",
);
const { bm25Rank } = await bundle(
  "lib/reviewlens/bm25.ts",
  "work/eval/bm25.mjs",
);

// Reviews as the app builds them on import (lib/reviewlens/ingest.ts), in corpus order.
const reviewsFor = (engine) =>
  corpus.map((r) => ({
    id: r.id,
    text: r.text,
    rating: r.rating,
    date: r.date,
    product: "K-9 Mail",
    version: "",
    region: "",
    source: "Google Play",
    aspects: engine.classifyAspects(r.text),
  }));
const reviewsBefore = reviewsFor(before);
const reviewsAfter = reviewsFor(after);
const bm25 = createBM25(corpus);

const round = (x) => Math.round(x * 1e5) / 1e5;
const ids = (list) => list.map((r) => [r.id, null]);
const runs = {
  S0: {
    about: `Retriever shipped at pre-registration: searchEvidence(reviews, question, 100) from lib/reviewlens/intelligence.ts at ${BASELINE_COMMIT}. No scores: it ranks by theme or token matches and abstains by returning nothing.`,
    run: (q) => ids(before.searchEvidence(reviewsBefore, q.question, 100)),
  },
  S1: {
    about: "BM25, k1 1.2, b 0.75; scores are raw BM25.",
    run: (q) => bm25(q.question, 100).map(([id, s]) => [id, round(s)]),
  },
  P: {
    about:
      "Retriever shipped since DEC-14: searchEvidence(reviews, question, 100) from the working tree. BM25 (S1) with the product's question stopwords and its complaint filter. Not pre-registered; measured after the decision.",
    run: (q) => ids(after.searchEvidence(reviewsAfter, q.question, 100)),
  },
};

// The product's BM25 must be S1, on every question of the real corpus.
for (const q of questions) {
  const want = bm25(q.question, 100);
  const got = bm25Rank(corpus, q.question, 100).map(([i, s]) => [
    corpus[i].id,
    s,
  ]);
  assert.deepEqual(
    got,
    want,
    `lib/reviewlens/bm25.ts differs from S1 on ${q.id}`,
  );
}
console.log(`bm25 port: identical to S1 on all ${questions.length} questions`);

await mkdir(`${DIR}/runs`, { recursive: true });
for (const [system, { about, run }] of Object.entries(runs)) {
  const results = Object.fromEntries(questions.map((q) => [q.id, run(q)]));
  const body = Object.entries(results)
    .map(([q, list]) => `    ${JSON.stringify(q)}: ${JSON.stringify(list)}`)
    .join(",\n");
  await writeFile(
    `${DIR}/runs/${system}.json`,
    `{\n  "system": ${JSON.stringify(system)},\n  "about": ${JSON.stringify(about)},\n  "results": {\n${body}\n  }\n}\n`,
  );
  const empty = Object.values(results).filter((l) => !l.length).length;
  console.log(
    `${system}: ${questions.length} questions, ${empty} with no results`,
  );
}

// The whole basic answer path, not only its retriever: status and citation count per question.
for (const [file, engine, reviews, label] of [
  ["basic-answers-before", before, reviewsBefore, `at ${BASELINE_COMMIT}`],
  ["basic-answers", after, reviewsAfter, `at ${AFTER_COMMIT} (after DEC-14)`],
]) {
  const results = Object.fromEntries(
    questions.map((q) => {
      const a = engine.answerQuestion(reviews, q.question);
      const themes = engine.TAXONOMY.filter((t) =>
        t.terms.some((term) => engine.hasTerm(q.question.toLowerCase(), term)),
      ).map((t) => t.key);
      return [
        q.id,
        { status: a.status, citations: (a.citations || []).length, themes },
      ];
    }),
  );
  await writeFile(
    `${DIR}/runs/${file}.json`,
    JSON.stringify(
      {
        about: `answerQuestion(reviews, question) from lib/reviewlens/intelligence.ts ${label}: the basic-mode answer. themes lists the taxonomy themes the question names; none means evidence can only be found by shared words.`,
        results,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`${file}: statuses recorded for ${questions.length} questions`);
}

// The engine as it is today isn't part of the published study, but it must never give an
// off-topic question the top label.
const reviewsToday = reviewsFor(today);
for (const q of questions.filter((q) => q.id.startsWith("a")))
  assert.notEqual(
    today.answerQuestion(reviewsToday, q.question).status,
    "supported",
    q.question,
  );
console.log("working tree: no off-topic question is 'supported'");
