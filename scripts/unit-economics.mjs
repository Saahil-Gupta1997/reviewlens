// What ReviewLens costs to run, from the real review corpus and the shipped prompt.
//
// No provider is called. Token counts are estimated as characters / 4, output is taken at the
// cap the app sends, and prices are constants below, read from the provider's pages on the
// date given. Re-run after changing a price:  node scripts/unit-economics.mjs
//
// Needs the corpus from scripts/eval-fetch.mjs and scripts/eval-corpus.mjs. Writes
// eval/app-reviews/unit-economics.json, which holds no review text.
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DIR, loadStudy, mean } from "./eval-lib/study.mjs";

const CHARS_PER_TOKEN = 4; // estimate for English; ASSUMPTION, not a tokenizer count
const READING_WPM = 238; // Brysbaert 2019, mean silent reading of English non-fiction
const PRICES = {
  readOn: "2026-12-19",
  source: "https://developers.openai.com/api/docs/pricing",
  embedding: { model: "text-embedding-3-small", input: 0.02 }, // $ per 1M tokens
  chat: {
    "gpt-4.1-mini": { input: 0.4, output: 1.6 },
    "gpt-6-luna": { input: 0.1, output: 0.5 },
  },
};
const CEILING = 2000; // reviews per dataset (DEC-07)
const ANCHORS = {
  hourlyCost: 75, // loaded cost of a product manager, $ per hour; ASSUMPTION
  monthlyPrice: 49, // Appbot Small on annual billing, read 2026-12-19 (appbot.co/plans)
};
// A model that tags every review with themes at import, with the counting left in code.
// Batch size, instruction length and output length are ASSUMPTIONS; nothing like this is built.
const CLASSIFIER = { batch: 20, instructionTokens: 800, outputPerReview: 15 };

const bundle = path.resolve("work/eval/rag.mjs");
await build({
  entryPoints: ["lib/reviewlens/rag.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: bundle,
  logLevel: "silent",
});
const { RAG_EVIDENCE_LIMIT, ragRequest } = await import(
  pathToFileURL(bundle).href
);

const { questions } = await loadStudy();
const corpus = JSON.parse(
  await readFile(".cache/eval/app-reviews/corpus.json", "utf8"),
);
const byId = new Map(corpus.map((r) => [r.id, r]));
const run = JSON.parse(await readFile(`${DIR}/runs/P.json`, "utf8")).results;
const tokens = (chars) => chars / CHARS_PER_TOKEN;
const usd = (n, perMillion) => (n * perMillion) / 1e6;
const round = (n, d = 6) => Number(n.toFixed(d));

const chars = corpus.reduce((s, r) => s + r.text.length, 0);
const words = corpus.reduce((s, r) => s + r.text.trim().split(/\s+/).length, 0);
const indexTokens = tokens(chars) * (CEILING / corpus.length);
const indexCost = usd(indexTokens, PRICES.embedding.input);

// One request per study question, over the reviews the shipped retriever returned.
let outputCap = 0;
const inputs = questions
  .filter((q) => run[q.id]?.length)
  .map((q) => {
    const evidence = run[q.id]
      .slice(0, RAG_EVIDENCE_LIMIT)
      .map(([id]) => byId.get(id));
    const body = ragRequest("any", q.question, evidence);
    outputCap = body.max_completion_tokens;
    return tokens(body.messages.reduce((s, m) => s + m.content.length, 0));
  });
const inputTokens = mean(inputs);

const perQuestion = Object.fromEntries(
  Object.entries(PRICES.chat).map(([model, p]) => [
    model,
    round(usd(inputTokens, p.input) + usd(outputCap, p.output)),
  ]),
);
const investigation = Object.fromEntries(
  Object.entries(perQuestion).map(([model, c]) => [
    model,
    round(indexCost + 20 * c, 4),
  ]),
);

const classifierInput =
  indexTokens + (CEILING / CLASSIFIER.batch) * CLASSIFIER.instructionTokens;
const classifierOutput = CEILING * CLASSIFIER.outputPerReview;
const classifyDataset = Object.fromEntries(
  Object.entries(PRICES.chat).map(([model, p]) => [
    model,
    round(usd(classifierInput, p.input) + usd(classifierOutput, p.output), 3),
  ]),
);

const result = {
  about:
    "Estimated provider cost, from the app-reviews corpus and the shipped prompt. No provider was called.",
  assumptions: {
    charsPerToken: CHARS_PER_TOKEN,
    outputTokensPerQuestion: `${outputCap} (the cap the app sends, so an upper bound on output)`,
    questionsPerInvestigation: 20,
    readingWordsPerMinute: READING_WPM,
  },
  prices: PRICES,
  corpus: { reviews: corpus.length, characters: chars, words },
  indexFullDataset: {
    reviews: CEILING,
    tokens: Math.round(indexTokens),
    usd: round(indexCost, 5),
  },
  perQuestion: {
    questions: inputs.length,
    meanInputTokens: Math.round(inputTokens),
    usd: perQuestion,
  },
  investigationUsd: investigation,
  themeClassifierPerDataset: { assumptions: CLASSIFIER, usd: classifyDataset },
  breakEven: {
    ...ANCHORS,
    minutesSavedPerMonth: Math.ceil(
      (ANCHORS.monthlyPrice / ANCHORS.hourlyCost) * 60,
    ),
  },
  readingTheCorpusOnce: {
    hours: round(words / READING_WPM / 60, 1),
    hoursAt2000: round(
      (words * (CEILING / corpus.length)) / READING_WPM / 60,
      1,
    ),
  },
};
await writeFile(
  `${DIR}/unit-economics.json`,
  `${JSON.stringify(result, null, 2)}\n`,
);
console.log(JSON.stringify(result, null, 2));
