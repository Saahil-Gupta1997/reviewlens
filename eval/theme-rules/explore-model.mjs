// Exploratory, run after the first test failed: would a small model trained on the labels do
// better than the keyword rules? One logistic regression per theme, each app predicted by a model
// trained on the other apps. The features are the review's words, the rules' own output and the
// star rating.
//
// Not part of the pre-registered test. The rules were written from the development apps, so their
// output is flattering there; only the test app's column is a fair comparison.
//
//   node eval/theme-rules/explore-model.mjs     (after sample.mjs for every set; about 30 s)
//
// Writes explore-model.json: scores only, no review text.
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SETS = [
  "dev",
  "rehearsal",
  "rehearsal2",
  "rehearsal3",
  "rehearsal4",
  "first",
];
const TEST_APP = "com.zegoggles.smssync";
const THRESHOLDS = [0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5];
const EPOCHS = 25;
const RATE = 0.3;

const outfile = path.resolve("work/eval/explore-model.mjs");
await build({
  entryPoints: ["lib/reviewlens/themes.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile,
  logLevel: "silent",
});
const { TAXONOMY, classifyAspects } = await import(pathToFileURL(outfile).href);
const THEMES = TAXONOMY.map((t) => t.key);

const words = (text) =>
  text
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .match(/[a-z']+|\d+/g) ?? [];

const rows = [];
for (const set of SETS) {
  const labels = new Map(
    (await readFile(`eval/theme-rules/labels-${set}.tsv`, "utf8"))
      .replace(/\r/g, "")
      .split("\n")
      .slice(1)
      .filter(Boolean)
      .map((line) => {
        const [id, tags = ""] = line.split("\t");
        return [id, tags.split(" ").filter(Boolean)];
      }),
  );
  const reviews = JSON.parse(
    await readFile(`.cache/eval/theme-rules/${set}.json`, "utf8"),
  );
  for (const r of reviews) {
    const tags = labels.get(r.id);
    if (tags.includes("x")) continue;
    const w = words(r.text);
    const aspects = classifyAspects(r.text, r.rating);
    rows.push({
      app: r.app,
      truth: new Set(
        tags.filter((t) => t.endsWith("-")).map((t) => t.slice(0, -1)),
      ),
      words: new Set(w.flatMap((x, i) => (i ? [x, `${w[i - 1]} ${x}`] : [x]))),
      rules: aspects.map((a) => `rule:${a.key}:${a.sentiment}`),
      rating: `rating:${r.rating}`,
      flagged: aspects
        .filter((a) => a.sentiment === "negative")
        .map((a) => a.key),
    });
  }
}

function train(data, { useWords, useRules, l2 }) {
  const index = new Map();
  const add = (k) => index.has(k) || index.set(k, index.size);
  if (useWords) {
    const seen = new Map();
    for (const r of data)
      for (const w of r.words) seen.set(w, (seen.get(w) ?? 0) + 1);
    for (const [w, n] of seen) if (n >= 4 && n < data.length / 2) add(w);
  }
  for (const r of data) {
    if (useRules) r.rules.forEach(add);
    add(r.rating);
  }
  const encode = (r) =>
    [...r.words, ...r.rules, r.rating].flatMap((k) => index.get(k) ?? []);
  const X = data.map(encode);
  const models = {};
  for (const theme of THEMES) {
    const y = data.map((r) => (r.truth.has(theme) ? 1 : 0));
    const positives = y.reduce((a, b) => a + b, 0);
    if (positives < 5) continue;
    const w = new Float64Array(index.size);
    const g2 = new Float64Array(index.size).fill(1e-6);
    let bias = Math.log(positives / (y.length - positives));
    let biasG2 = 1e-6;
    for (let epoch = 0; epoch < EPOCHS; epoch++)
      for (let i = 0; i < X.length; i++) {
        const j = (i * 7919 + epoch * 31) % X.length; // a fixed shuffle, so runs repeat
        const z = X[j].reduce((sum, k) => sum + w[k], bias);
        const error = 1 / (1 + Math.exp(-z)) - y[j];
        biasG2 += error * error;
        bias -= (RATE * error) / Math.sqrt(biasG2);
        for (const k of X[j]) {
          const g = error + l2 * w[k];
          g2[k] += g * g;
          w[k] -= (RATE * g) / Math.sqrt(g2[k]);
        }
      }
    models[theme] = { w, bias };
  }
  return (r) => {
    const x = encode(r);
    return Object.entries(models).map(([theme, m]) => [
      theme,
      1 / (1 + Math.exp(-x.reduce((sum, k) => sum + m.w[k], m.bias))),
    ]);
  };
}

const round = (x) => (Number.isFinite(x) ? Number(x.toFixed(3)) : null);
function score(data, flags) {
  let both = 0,
    flagged = 0,
    labelled = 0;
  for (const r of data) {
    const f = flags(r);
    labelled += r.truth.size;
    flagged += f.length;
    both += f.filter((t) => r.truth.has(t)).length;
  }
  return { caught: round(both / labelled), correct: round(both / flagged) };
}

const apps = [...new Set(rows.map((r) => r.app))];
const test = rows.filter((r) => r.app === TEST_APP);
const variants = [
  ["words and rating", { useWords: true, useRules: false, l2: 0.02 }],
  ["words, rules and rating", { useWords: true, useRules: true, l2: 0.02 }],
  [
    "words, rules and rating, stronger regularisation",
    { useWords: true, useRules: true, l2: 0.08 },
  ],
  ["rules and rating", { useWords: false, useRules: true, l2: 0.01 }],
];
const models = variants.map(([name, options]) => {
  const predicted = new Map();
  for (const app of apps) {
    const model = train(
      rows.filter((r) => r.app !== app),
      options,
    );
    for (const r of rows) if (r.app === app) predicted.set(r, model(r));
  }
  return {
    name,
    testApp: THRESHOLDS.map((threshold) => ({
      threshold,
      ...score(test, (r) =>
        predicted
          .get(r)
          .filter(([, p]) => p > threshold)
          .map(([theme]) => theme),
      ),
    })),
  };
});
const result = {
  about:
    "Exploratory, after the first test failed. Per-theme logistic regression, each app predicted by a model trained on the others; scores are on the test app.",
  reviews: rows.length,
  apps: apps.length,
  rulesAlone: score(test, (r) => r.flagged),
  models,
  anyPasses: models.some((m) =>
    m.testApp.some((s) => s.caught >= 0.7 && s.correct >= 0.7),
  ),
};
await writeFile(
  "eval/theme-rules/explore-model.json",
  JSON.stringify(result, null, 2) + "\n",
);
console.log("rules alone", result.rulesAlone);
for (const m of models)
  console.log(
    m.name,
    m.testApp.map((s) => `${s.threshold}: ${s.caught}/${s.correct}`).join("  "),
  );
console.log("any pass:", result.anyPasses);
