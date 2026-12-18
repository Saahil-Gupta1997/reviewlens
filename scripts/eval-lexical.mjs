// Runs the two keyword systems of the app-reviews study over all 74 questions:
//   S0  the shipped retriever, searchEvidence from lib/reviewlens/intelligence.ts, unchanged
//   S1  BM25 (scripts/eval-lib/bm25.mjs)
// and records what the shipped basic answer path (answerQuestion) says to each question.
// Run scripts/eval-corpus.mjs first. Writes eval/app-reviews/runs/S0.json, S1.json and
// basic-answers.json: review ids, scores and statuses only, never review text.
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
const { answerQuestion, classifyAspects, searchEvidence, TAXONOMY, hasTerm } =
  await import(pathToFileURL(bundle).href);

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

// The whole basic answer path, not only its retriever: status and citation count per question.
const basic = Object.fromEntries(
  questions.map((q) => {
    const a = answerQuestion(reviews, q.question);
    const themes = TAXONOMY.filter((t) =>
      t.terms.some((term) => hasTerm(q.question.toLowerCase(), term)),
    ).map((t) => t.key);
    return [
      q.id,
      { status: a.status, citations: (a.citations || []).length, themes },
    ];
  }),
);
await writeFile(
  `${DIR}/runs/basic-answers.json`,
  JSON.stringify(
    {
      about:
        "answerQuestion(reviews, question) from lib/reviewlens/intelligence.ts, unchanged: the shipped basic-mode answer. themes lists the taxonomy themes the question names; none means evidence was found by shared words only.",
      results: basic,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "basic answers: statuses recorded for",
  questions.length,
  "questions",
);
