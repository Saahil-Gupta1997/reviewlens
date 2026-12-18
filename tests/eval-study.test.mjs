// The app-reviews study's scoring code: if these are wrong, every number in the report is.
import test from "node:test";
import assert from "node:assert/strict";
import { createBM25, stem, tokens } from "../scripts/eval-lib/bm25.mjs";
import {
  bootstrap,
  metrics,
  percentile,
  rrf,
} from "../scripts/eval-lib/study.mjs";
import {
  ragRequest,
  verifiedFindings,
  RAG_SYSTEM_PROMPT,
} from "../work/rag.mjs";
import { bm25Rank, bm25Tokens } from "../work/bm25.mjs";

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("metrics: nDCG, P@5, Recall@30 and MRR on a known ranking", () => {
  const m = metrics(["a", "x", "b", "y", "z"], new Set(["a", "b", "c"]));
  const dcg = 1 + 1 / Math.log2(4);
  const idcg = 1 + 1 / Math.log2(3) + 1 / Math.log2(4);
  close(m.ndcg10, dcg / idcg);
  close(m.p5, 2 / 5);
  close(m.recall30, 2 / 3);
  close(m.mrr10, 1);
  // Fewer than 5 results: missing positions count as misses. No results: all zero.
  close(metrics(["b"], new Set(["b"])).p5, 1 / 5);
  assert.deepEqual(metrics([], new Set(["a"])), {
    ndcg10: 0,
    p5: 0,
    recall30: 0,
    mrr10: 0,
  });
  close(metrics(["x", "x2", "a"], new Set(["a"])).mrr10, 1 / 3);
});

test("percentile interpolates like numpy; bootstrap is seeded and brackets the mean", () => {
  close(percentile([1, 2, 3, 4], 10), 1.3);
  close(percentile([5], 50), 5);
  const xs = [0, 0, 1, 1, 1, 0, 1, 0.5];
  const a = bootstrap(xs, 2000);
  assert.deepEqual(a, bootstrap(xs, 2000));
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  assert.ok(a[0] < m && m < a[1]);
});

test("rrf fuses by reciprocal rank and breaks ties by best rank, then corpus order", () => {
  const order = new Map(["a", "b", "c", "d"].map((id, i) => [id, i]));
  const fused = rrf(
    [
      ["a", "b", "c"],
      ["b", "d"],
    ],
    order,
  ).map((x) => x[0]);
  assert.deepEqual(fused, ["b", "a", "d", "c"]);
  // a and b tie on score and on best rank: corpus order decides.
  assert.deepEqual(
    rrf([["b"], ["a"]], order).map((x) => x[0]),
    ["a", "b"],
  );
});

test("bm25 tokens drop stopwords and stem lightly", () => {
  assert.equal(stem("crashes"), "crash");
  assert.equal(stem("issues"), "issue");
  assert.equal(stem("notifications"), "notification");
  assert.equal(stem("batteries"), "battery");
  assert.equal(stem("syncing"), "sync");
  assert.equal(stem("crashed"), "crash");
  assert.equal(stem("quickly"), "quick");
  assert.equal(stem("uses"), "use");
  assert.equal(stem("class"), "class");
  assert.deepEqual(tokens("Why does the app keep crashing?"), [
    "app",
    "keep",
    "crash",
  ]);
});

test("bm25 ranks the review that matches more rare terms first and ignores no-match reviews", () => {
  const search = createBM25([
    { id: "1", text: "Sync stopped working after the update" },
    { id: "2", text: "Great app, love it" },
    { id: "3", text: "Battery drain since update" },
  ]);
  assert.deepEqual(
    search("battery drain").map((x) => x[0]),
    ["3"],
  );
  assert.deepEqual(
    search("sync after update").map((x) => x[0]),
    ["1", "3"],
  );
  assert.deepEqual(search("video calls"), []);
});

test("rag: the shared request is the shipped prompt, and only exact quotes survive", () => {
  const evidence = [
    { id: "r1", text: "Push stopped working after the 5.2 update." },
  ];
  const body = ragRequest("m", "Does push work?", evidence);
  assert.equal(body.messages[0].content, RAG_SYSTEM_PROMPT);
  assert.deepEqual(JSON.parse(body.messages[1].content), {
    question: "Does push work?",
    reviews: [{ id: "r1", text: evidence[0].text }],
  });
  const good = {
    reviewId: "r1",
    quote: "Push stopped working",
    claim: "Push broke.",
  };
  assert.deepEqual(verifiedFindings({ findings: [good] }, evidence), [good]);
  assert.deepEqual(
    verifiedFindings({ findings: [good], abstain: true }, evidence),
    [],
  );
  assert.deepEqual(
    verifiedFindings({ findings: [{ ...good, reviewId: "r2" }] }, evidence),
    [],
  );
  assert.deepEqual(
    verifiedFindings({ findings: [{ ...good, quote: "Push stop" }] }, evidence),
    [],
  );
  assert.deepEqual(
    verifiedFindings(
      { findings: [{ ...good, quote: "Push stopped workin!" }] },
      evidence,
    ),
    [],
  );
  assert.deepEqual(verifiedFindings(null, evidence), []);
  assert.equal(
    verifiedFindings({ findings: Array(7).fill(good) }, evidence).length,
    5,
  );
});

test("the shipped BM25 ranks and scores exactly like the evaluated one", () => {
  // The product's copy (lib/reviewlens/bm25.ts) must be the system the study measured.
  const words =
    "sync push mail account crash crashes crashing slow fast imap gmail battery drains " +
    "draining notification notifications folder folders the a is not great terrible works";
  const vocab = words.split(" ");
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const docs = Array.from({ length: 300 }, (_, i) => ({
    id: `d${i}`,
    text: Array.from(
      { length: 3 + Math.floor(rand() * 25) },
      () => vocab[Math.floor(rand() * vocab.length)],
    ).join(" "),
  }));
  const evaluated = createBM25(docs);
  for (const q of [
    "Why does sync crash?",
    "battery draining notifications",
    "gmail imap folders slow",
    "the a is",
    "nothing matches zebra",
  ]) {
    assert.deepEqual(bm25Tokens(q), tokens(q), q);
    const want = evaluated(q, 100);
    const got = bm25Rank(docs, q, 100).map(([i, s]) => [docs[i].id, s]);
    assert.deepEqual(got, want, q);
  }
});
