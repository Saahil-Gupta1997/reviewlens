// Scores the app-reviews retrieval study exactly as eval/app-reviews/PREREGISTRATION.md
// specifies, from the committed runs, labels and questions. No model or browser needed.
//
//   node scripts/eval-score.mjs
//
// Writes eval/app-reviews/results.json and eval/app-reviews/REPORT.md.
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { tokens } from "./eval-lib/bm25.mjs";
import {
  DIR,
  SEED,
  bootstrap,
  isAnswerable,
  loadStudy,
  mean,
  metrics,
  percentile,
} from "./eval-lib/study.mjs";

// P is the retriever shipped after the study (DEC-14). It was not pre-registered and plays no
// part in the decision; it is scored so the shipped change is measured, not assumed.
// OAI (hosted embeddings, as the app's AI mode retrieves) is written by eval-answers.mjs and
// is likewise exploratory: scored when present, never a candidate.
const SYSTEMS = ["S0", "S1", "D1", "D2", "D3", "H1", "H2", "H3", "R", "P"];
if (existsSync(`${DIR}/runs/OAI.json`)) SYSTEMS.push("OAI");
const CANDIDATES = ["D1", "D2", "D3", "H1", "H2", "H3", "R"];
const BAR = {
  minGain: 0.05,
  maxDownloadBytes: 60e6,
  maxEmbed2000Ms: 60000,
  maxQueryP95Ms: 300,
  minAbstain: 0.8,
  minAnswer: 0.9,
};
const read = async (p) => JSON.parse(await readFile(p, "utf8"));

const { questions, labels } = await loadStudy();
const runs = Object.fromEntries(
  await Promise.all(
    SYSTEMS.map(async (s) => [
      s,
      (await read(`${DIR}/runs/${s}.json`)).results,
    ]),
  ),
);
const costs = await read(`${DIR}/runs/costs.json`);
const basicNow = (await read(`${DIR}/runs/basic-answers.json`)).results;
const basicBefore = (await read(`${DIR}/runs/basic-answers-before.json`))
  .results;
const agreement = existsSync(`${DIR}/agreement.json`)
  ? await read(`${DIR}/agreement.json`)
  : null;
const corpus = existsSync(".cache/eval/app-reviews/corpus.json")
  ? await read(".cache/eval/app-reviews/corpus.json")
  : null;

const ids = (s, q) => runs[s][q.id].map((x) => x[0]);
const top = (s, q) => runs[s][q.id][0]?.[1] ?? null;
const sets = {
  devAnswerable: questions.filter((q) => q.split === "dev" && isAnswerable(q)),
  testAnswerable: questions.filter(
    (q) => q.split === "test" && isAnswerable(q),
  ),
  testAbsent: questions.filter((q) => q.split === "test" && !isAnswerable(q)),
};
const per = (s, qs, m) => qs.map((q) => metrics(ids(s, q), q.relevant)[m]);

// --- quality -------------------------------------------------------------------------------
const quality = {};
for (const s of SYSTEMS) {
  const row = { devNdcg10: mean(per(s, sets.devAnswerable, "ndcg10")) };
  for (const m of ["ndcg10", "p5", "recall30", "mrr10"]) {
    const xs = per(s, sets.testAnswerable, m);
    row[m] = { mean: mean(xs), ci95: bootstrap(xs) };
  }
  const base = per("S0", sets.testAnswerable, "ndcg10");
  const diff = per(s, sets.testAnswerable, "ndcg10").map((x, i) => x - base[i]);
  row.ndcg10VsS0 = { mean: mean(diff), ci95: bootstrap(diff) };
  quality[s] = row;
}

// --- abstention ------------------------------------------------------------------------------
// Threshold: 10th percentile of top-result scores on answerable dev questions. S0 abstains by
// returning nothing; a hybrid abstains only when both of its components would.
const thresholds = {};
for (const s of ["S1", "D1", "D2", "D3", "R", "OAI"].filter((s) =>
  SYSTEMS.includes(s),
))
  thresholds[s] = percentile(
    sets.devAnswerable.map((q) => top(s, q) ?? -Infinity),
    10,
  );
const abstains = (s, q) => {
  if (s === "S0" || s === "P") return runs[s][q.id].length === 0;
  if (s.startsWith("H"))
    return abstains("S1", q) && abstains(`D${s.slice(1)}`, q);
  const t = top(s, q);
  return t === null || t < thresholds[s];
};
const abstention = Object.fromEntries(
  SYSTEMS.map((s) => [
    s,
    {
      threshold: thresholds[s] ?? null,
      absentAbstained: sets.testAbsent.filter((q) => abstains(s, q)).length,
      absentTotal: sets.testAbsent.length,
      answerableAnswered: sets.testAnswerable.filter((q) => !abstains(s, q))
        .length,
      answerableTotal: sets.testAnswerable.length,
    },
  ]),
);

// --- cost ----------------------------------------------------------------------------------
const median = (xs) => percentile(xs, 50);
const qMs = (byQ) =>
  Object.fromEntries(Object.entries(byQ).map(([q, xs]) => [q, median(xs)]));
const add = (...maps) =>
  Object.fromEntries(
    Object.keys(maps[0]).map((q) => [q, maps.reduce((s, m) => s + m[q], 0)]),
  );
const C = costs.systems;
const bm25Q = qMs(C.S1.queryMs);
const cost = {
  S0: null,
  S1: { downloadBytes: 0, coldLoadMs: 0, embed2000Ms: 0, query: bm25Q },
};
for (const d of ["D1", "D2", "D3"]) {
  const c = C[d];
  cost[d] = {
    downloadBytes: c.downloadBytes,
    coldLoadMs: median(c.coldLoad.timedMs),
    embed2000Ms: (median(c.embedCorpus.timedMs) * 2000) / c.embedCorpus.reviews,
    query: qMs(c.queryMs),
  };
  cost[`H${d.slice(1)}`] = { ...cost[d], query: add(cost[d].query, bm25Q) };
}
const H = C.R.reranks;
cost.R = {
  downloadBytes: cost[H].downloadBytes + C.R.downloadBytes,
  coldLoadMs: cost[H].coldLoadMs + median(C.R.coldLoad.timedMs),
  embed2000Ms: cost[H].embed2000Ms,
  query: add(cost[H].query, qMs(C.R.rerankMs)),
};
for (const s of Object.keys(cost)) {
  if (!cost[s]) continue;
  const xs = Object.values(cost[s].query);
  cost[s].queryP50Ms = percentile(xs, 50);
  cost[s].queryP95Ms = percentile(xs, 95);
  delete cost[s].query;
  cost[s].meetsB4 =
    cost[s].downloadBytes <= BAR.maxDownloadBytes &&
    cost[s].embed2000Ms <= BAR.maxEmbed2000Ms &&
    cost[s].queryP95Ms <= BAR.maxQueryP95Ms;
}

// --- candidate and bar -------------------------------------------------------------------------
const bar = (s) => {
  const q = quality[s];
  const a = abstention[s];
  return {
    B1: q.ndcg10VsS0.mean >= BAR.minGain && q.ndcg10VsS0.ci95[0] > 0,
    B2: q.p5.mean >= quality.S0.p5.mean,
    B3:
      a.absentAbstained / a.absentTotal >= BAR.minAbstain &&
      a.answerableAnswered / a.answerableTotal >= BAR.minAnswer,
    B4: cost[s].meetsB4,
  };
};
const eligible = CANDIDATES.filter((s) => cost[s].meetsB4).sort(
  (a, b) => quality[b].devNdcg10 - quality[a].devNdcg10,
);
const candidate = eligible[0] ?? null;
const bestOnDev = [...CANDIDATES].sort(
  (a, b) => quality[b].devNdcg10 - quality[a].devNdcg10,
)[0];
const bars = Object.fromEntries(CANDIDATES.map((s) => [s, bar(s)]));
const passes = candidate && Object.values(bars[candidate]).every(Boolean);
const provisional = !agreement || agreement.microKappa < 0.6;

// --- strata (descriptive) ----------------------------------------------------------------------
const textOf = corpus
  ? new Map(corpus.map((r) => [r.id, new Set(tokens(r.text))]))
  : null;
const overlap = (q) => {
  const words = new Set(tokens(q.question));
  const rel = [...q.relevant];
  return (
    rel.filter((id) => [...words].some((w) => textOf.get(id).has(w))).length /
    rel.length
  );
};
const strata = {};
if (textOf) {
  const sorted = [...sets.testAnswerable].sort(
    (a, b) => overlap(a) - overlap(b),
  );
  const third = Math.ceil(sorted.length / 3);
  const groups = {
    "overlap: low": sorted.slice(0, third),
    "overlap: mid": sorted.slice(third, 2 * third),
    "overlap: high": sorted.slice(2 * third),
    "polarity: neg": sets.testAnswerable.filter((q) => q.polarity === "neg"),
    "polarity: pos": sets.testAnswerable.filter((q) => q.polarity === "pos"),
    "polarity: any": sets.testAnswerable.filter((q) => q.polarity === "any"),
    "single topic": sets.testAnswerable.filter(
      (q) => (q.tags?.length || 1) === 1,
    ),
    "multi topic": sets.testAnswerable.filter((q) => (q.tags?.length || 1) > 1),
  };
  for (const [g, qs] of Object.entries(groups))
    if (qs.length)
      strata[g] = {
        questions: qs.length,
        ...Object.fromEntries(
          SYSTEMS.map((s) => [s, mean(per(s, qs, "ndcg10"))]),
        ),
      };
}

const results = {
  scored: new Date().toISOString().slice(0, 10),
  seed: SEED,
  questions: {
    devAnswerable: sets.devAnswerable.length,
    testAnswerable: sets.testAnswerable.length,
    testAbsent: sets.testAbsent.length,
    relevantPerTestQuestion: {
      min: Math.min(...sets.testAnswerable.map((q) => q.relevant.size)),
      median: percentile(
        sets.testAnswerable.map((q) => q.relevant.size),
        50,
      ),
      max: Math.max(...sets.testAnswerable.map((q) => q.relevant.size)),
    },
  },
  labels: {
    file: "labels-claude.tsv",
    reviews: labels.size,
    agreement: agreement
      ? { microKappa: agreement.microKappa, ci95: agreement.microKappaCI95 }
      : "pending",
  },
  provisional,
  quality,
  abstention,
  cost,
  runtimeBytes: costs.runtimeBytes,
  machine: costs.machine,
  candidate,
  bestOnDevIgnoringCost: bestOnDev,
  bars,
  decision: candidate
    ? passes
      ? `${candidate} meets all four bounds: reopen on-device semantic search with ${candidate}.`
      : `${candidate} misses ${Object.entries(bars[candidate])
          .filter(([, v]) => !v)
          .map(([k]) => k)
          .join(", ")}: the cut stands.`
    : "No in-browser system meets the cost bounds (B4): the cut stands.",
  strata,
  basicAnswerPath: Object.fromEntries(
    [
      ["testAnswerable", sets.testAnswerable],
      ["absent", questions.filter((q) => q.kind === "absent")],
    ].map(([name, qs]) => {
      const tally = (basic) =>
        qs.reduce((t, q) => {
          t[basic[q.id].status] = (t[basic[q.id].status] || 0) + 1;
          return t;
        }, {});
      return [
        name,
        {
          questions: qs.length,
          before: tally(basicBefore),
          after: tally(basicNow),
          namedNoTheme: qs.filter((q) => !basicNow[q.id].themes.length).length,
        },
      ];
    }),
  ),
};
await writeFile(`${DIR}/results.json`, JSON.stringify(results, null, 2) + "\n");

// --- report ------------------------------------------------------------------------------------
const f = (x, d = 3) => (x === null || x === undefined ? "–" : x.toFixed(d));
const ci = (c) => `${f(c[0])} to ${f(c[1])}`;
const mb = (b) => (b / 1e6).toFixed(1);
const sec = (ms) => (ms / 1000).toFixed(1);
const ok = (v) => (v ? "yes" : "**no**");
const desc = {
  S0: "Shipped keyword retriever",
  S1: "BM25",
  D1: "MiniLM-L6 (cut in 2026)",
  D2: "arctic-embed-xs",
  D3: "bge-small-en-v1.5",
  H1: "BM25 + MiniLM",
  H2: "BM25 + arctic-xs",
  H3: "BM25 + bge-small",
  R: `${H} + reranker`,
  P: "Shipped since DEC-14: BM25 + product rules (after the decision)",
  OAI: "Hosted text-embedding-3-small, as the AI mode retrieves (exploratory)",
};
const lines = [];
const p = (s = "") => lines.push(s);
p("# Results: retrieval on real app reviews");
p();
p(
  `Generated by \`node scripts/eval-score.mjs\` on ${results.scored} from the committed runs. Method: [pre-registration](PREREGISTRATION.md); labels: [labelling record](LABELLING.md).`,
);
p();
p(
  provisional
    ? "> **Provisional.** The author's blind labels for the agreement check are not in yet (or agreement is below κ 0.60). The release decision waits for them."
    : `> Label agreement: micro κ ${f(agreement.microKappa, 2)} (95% CI ${f(agreement.microKappaCI95[0], 2)} to ${f(agreement.microKappaCI95[1], 2)}) on the 100-review blind audit.`,
);
p();
p("## Decision");
p();
p(`**${results.decision}**`);
p();
if (candidate) {
  const b = bars[candidate];
  p(
    `Candidate, chosen on dev nDCG@10 among systems that meet the cost bounds: **${candidate} (${desc[candidate]})**.`,
  );
  p();
  p("| Bound | Requirement | Result | Met |");
  p("| --- | --- | --- | --- |");
  const q = quality[candidate];
  const a = abstention[candidate];
  p(
    `| B1 | nDCG@10 ≥ S0 + 0.05, interval above 0 | ${f(q.ndcg10VsS0.mean, 3)} (95% CI ${ci(q.ndcg10VsS0.ci95)}) | ${ok(b.B1)} |`,
  );
  p(
    `| B2 | P@5 ≥ S0 (${f(quality.S0.p5.mean)}) | ${f(q.p5.mean)} | ${ok(b.B2)} |`,
  );
  p(
    `| B3 | Abstain on ≥ 80% of absent, answer ≥ 90% of answerable | ${a.absentAbstained}/${a.absentTotal} abstained, ${a.answerableAnswered}/${a.answerableTotal} answered | ${ok(b.B3)} |`,
  );
  p(
    `| B4 | ≤ 60 MB, embed 2,000 ≤ 60 s, query p95 ≤ 300 ms | ${mb(cost[candidate].downloadBytes)} MB, ${sec(cost[candidate].embed2000Ms)} s, ${f(cost[candidate].queryP95Ms, 0)} ms | ${ok(b.B4)} |`,
  );
} else {
  p(
    `No D, H or R system met B4, so no candidate was tested. The best on dev quality, ignoring cost, was ${bestOnDev} (${desc[bestOnDev]}).`,
  );
}
p();
p(`## Quality on test (${sets.testAnswerable.length} answerable questions)`);
p();
{
  const r = results.questions.relevantPerTestQuestion;
  p(
    `Means with 95% percentile-bootstrap intervals over questions (10,000 resamples). Δ is the paired difference from S0. Relevant reviews per question: median ${r.median}, range ${r.min}–${r.max}.`,
  );
}
p();
p(
  "| System | | nDCG@10 | Δ nDCG@10 vs S0 | P@5 | Recall@30 | MRR@10 | Dev nDCG@10 |",
);
p("| --- | --- | --- | --- | --- | --- | --- | --- |");
for (const s of SYSTEMS) {
  const q = quality[s];
  p(
    `| ${s} | ${desc[s]} | ${f(q.ndcg10.mean)} (${ci(q.ndcg10.ci95)}) | ${s === "S0" ? "–" : `${q.ndcg10VsS0.mean >= 0 ? "+" : ""}${f(q.ndcg10VsS0.mean)} (${ci(q.ndcg10VsS0.ci95)})`} | ${f(q.p5.mean)} | ${f(q.recall30.mean)} | ${f(q.mrr10.mean)} | ${f(q.devNdcg10)} |`,
  );
}
p();
p("## Every system against the bar");
p();
p("Only the candidate is tested for the decision. This table is descriptive.");
p();
p(
  "| System | B1 | B2 | B3 abstained / answered | B4 | Download | Cold load | Embed 2,000 | Query p50 / p95 |",
);
p("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const s of CANDIDATES) {
  const b = bars[s];
  const a = abstention[s];
  const c = cost[s];
  p(
    `| ${s} | ${ok(b.B1)} | ${ok(b.B2)} | ${ok(b.B3)} ${a.absentAbstained}/${a.absentTotal}, ${a.answerableAnswered}/${a.answerableTotal} | ${ok(b.B4)} | ${mb(c.downloadBytes)} MB | ${sec(c.coldLoadMs)} s | ${sec(c.embed2000Ms)} s | ${f(c.queryP50Ms, 0)} / ${f(c.queryP95Ms, 0)} ms |`,
  );
}
{
  const a = abstention.S0;
  const b = abstention.S1;
  p(
    `| S0 | – | – | ${a.absentAbstained}/${a.absentTotal}, ${a.answerableAnswered}/${a.answerableTotal} | – | 0 | – | – | – |`,
  );
  p(
    `| S1 | – | – | ${b.absentAbstained}/${b.absentTotal}, ${b.answerableAnswered}/${b.answerableTotal} | – | 0 | – | – | ${f(cost.S1.queryP50Ms, 1)} / ${f(cost.S1.queryP95Ms, 1)} ms |`,
  );
  const c = abstention.P;
  p(
    `| P | – | – | ${c.absentAbstained}/${c.absentTotal}, ${c.answerableAnswered}/${c.answerableTotal} | – | 0 | – | – | – |`,
  );
}
p();
p(
  `Downloads count model and tokenizer files only, as pre-registered. The Transformers.js runtime adds ${mb(costs.runtimeBytes)} MB once for any on-device model. Embedding time is the median of three timed runs over all ${C.D1.embedCorpus.reviews} reviews, scaled to 2,000. Query latency is each question's median of three runs, then p50 and p95 over all 74 questions. Hybrid latency adds BM25's; R adds reranking to ${H}.`,
);
p();
p(
  `Machine: ${costs.machine.cpu}, ${costs.machine.logicalCores} logical cores, ${costs.machine.memoryGB} GB, ${costs.machine.os}, ${costs.machine.browser}, single-threaded WebAssembly. ${costs.note}`,
);
p();
if (Object.keys(strata).length) {
  p("## Strata (test, nDCG@10, descriptive only)");
  p();
  p(
    "Lexical overlap is the share of a question's relevant reviews that contain at least one of its stemmed content words. The groups are too small for decisions.",
  );
  p();
  p(`| Stratum | Questions | ${SYSTEMS.join(" | ")} |`);
  p(`| --- | --- | ${SYSTEMS.map(() => "---").join(" | ")} |`);
  for (const [g, row] of Object.entries(strata))
    p(
      `| ${g} | ${row.questions} | ${SYSTEMS.map((s) => f(row[s], 2)).join(" | ")} |`,
    );
  p();
}
{
  const b = results.basicAnswerPath;
  const st = (x) =>
    Object.entries(x)
      .sort(([k1], [k2]) => k1.localeCompare(k2))
      .map(([k, v]) => `${v} ${k}`)
      .join(", ");
  p("## The basic answer path, before and after DEC-14");
  p();
  p(
    "The retriever is one part of the basic-mode answer. This is what the whole answer path (`answerQuestion`) returns for the same questions: [before](runs/basic-answers-before.json), at the pre-registration commit, and [after](runs/basic-answers.json) the retriever switch and the status fix.",
  );
  p();
  p("| Questions | Before | After |");
  p("| --- | --- | --- |");
  p(
    `| ${b.testAnswerable.questions} answerable (test) | ${st(b.testAnswerable.before)} | ${st(b.testAnswerable.after)} |`,
  );
  p(
    `| ${b.absent.questions} absent (dev and test) | ${st(b.absent.before)} | ${st(b.absent.after)} |`,
  );
  p();
  p(
    `Before, a question that names no taxonomy theme fell back to shared words, and three or more matching reviews were labelled \`supported\`; words such as "users" were enough. After, \`supported\` needs at least three cited reviews classified under a theme the question names. ${b.testAnswerable.namedNoTheme} of the ${b.testAnswerable.questions} answerable test questions name no theme, so their answers are \`limited\`: the evidence is shown, but nothing checks that it is on topic.`,
  );
  p();
}
p("## Abstention thresholds");
p();
p(
  "10th percentile of each system's top score on answerable dev questions: " +
    Object.entries(thresholds)
      .map(([s, t]) => `${s} ${f(t, 3)}`)
      .join(", ") +
    ". S0 and P abstain only by returning nothing; a hybrid only when both its parts would.",
);
p();
await writeFile(`${DIR}/REPORT.md`, lines.join("\n"));
console.log(results.decision);
console.log(
  `provisional: ${provisional}; candidate: ${candidate}; best on dev: ${bestOnDev}`,
);
for (const s of SYSTEMS)
  console.log(
    `${s.padEnd(3)} test nDCG@10 ${f(quality[s].ndcg10.mean)}  dev ${f(quality[s].devNdcg10)}  P@5 ${f(quality[s].p5.mean)}`,
  );
