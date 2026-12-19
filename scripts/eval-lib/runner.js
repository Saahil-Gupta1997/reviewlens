// Browser side of scripts/eval-dense.mjs. Runs in headless Chrome on the same runtime and
// settings as public/semantic-worker.js: Transformers.js 3.8.1, q8 weights, single-threaded
// WebAssembly. Everything is served from 127.0.0.1; remote models are disabled.
import {
  pipeline,
  env,
  AutoTokenizer,
  AutoModelForSequenceClassification,
} from "/runtime/transformers.min.js";
import { createBM25 } from "/bm25.mjs";

env.allowLocalModels = true;
env.allowRemoteModels = false;
env.localModelPath = "/models/";
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths = "/runtime/";
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;

let corpus, questions;
async function data(limitReviews, limitQuestions) {
  corpus ??= await (await fetch("/corpus.json")).json();
  questions ??= (await (await fetch("/questions.json")).json()).questions;
  return {
    docs: limitReviews ? corpus.slice(0, limitReviews) : corpus,
    qs: limitQuestions ? questions.slice(0, limitQuestions) : questions,
  };
}
const now = () => performance.now();

// Cold load: model files fetched and an inference session built, in a fresh page.
window.loadEmbedder = async (model) => {
  const t = now();
  const ex = await pipeline("feature-extraction", model, { dtype: "q8" });
  const ms = now() - t;
  await ex.dispose();
  return ms;
};
window.loadReranker = async (model) => {
  const t = now();
  await AutoTokenizer.from_pretrained(model);
  const m = await AutoModelForSequenceClassification.from_pretrained(model, {
    dtype: "q8",
  });
  const ms = now() - t;
  await m.dispose();
  return ms;
};

window.denseRun = async ({
  model,
  pooling,
  prefix,
  timedRuns,
  batch,
  limitReviews,
  limitQuestions,
}) => {
  const { docs, qs } = await data(limitReviews, limitQuestions);
  const ex = await pipeline("feature-extraction", model, { dtype: "q8" });
  const texts = docs.map((r) => r.text);
  let dim = 0;
  const embedAll = async () => {
    let out;
    for (let i = 0; i < texts.length; i += batch) {
      const o = await ex(texts.slice(i, i + batch), {
        pooling,
        normalize: true,
      });
      dim = o.dims[1];
      out ??= new Float32Array(texts.length * dim);
      out.set(o.data, i * dim);
    }
    return out;
  };
  let t = now();
  const E = await embedAll();
  const warmMs = now() - t;
  const embedMs = [];
  for (let k = 0; k < timedRuns; k++) {
    t = now();
    await embedAll();
    embedMs.push(now() - t);
  }
  // Exhaustive cosine search: vectors are L2-normalised, so cosine is the dot product.
  const search = async (q) => {
    const v = (await ex(prefix + q, { pooling, normalize: true })).data;
    const n = docs.length;
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let d = 0;
      const off = i * dim;
      for (let j = 0; j < dim; j++) d += v[j] * E[off + j];
      s[i] = d;
    }
    return [...Array(n).keys()]
      .sort((a, b) => s[b] - s[a] || a - b)
      .slice(0, 100)
      .map((i) => [docs[i].id, s[i]]);
  };
  await search("warm-up query");
  const results = {};
  const queryMs = {};
  for (let k = 0; k < Math.max(1, timedRuns); k++)
    for (const q of qs) {
      t = now();
      const r = await search(q.question);
      (queryMs[q.id] ??= []).push(now() - t);
      results[q.id] = r;
    }
  await ex.dispose();
  return { dim, reviews: docs.length, warmMs, embedMs, queryMs, results };
};

window.bm25Timing = async ({ timedRuns }) => {
  const { docs, qs } = await data();
  let t = now();
  const search = createBM25(docs);
  const buildMs = now() - t;
  search("warm-up query");
  const queryMs = {};
  for (let k = 0; k < timedRuns; k++)
    for (const q of qs) {
      t = now();
      search(q.question, 100);
      (queryMs[q.id] ??= []).push(now() - t);
    }
  return { buildMs, queryMs };
};

// Reorders the top `depth` of each list by cross-encoder logit; the rest keep their order.
window.rerankRun = async ({ model, lists, depth, timedRuns }) => {
  const { qs } = await data();
  const text = new Map(corpus.map((r) => [r.id, r.text]));
  const tok = await AutoTokenizer.from_pretrained(model);
  const m = await AutoModelForSequenceClassification.from_pretrained(model, {
    dtype: "q8",
  });
  const score = async (q, ids) => {
    const inputs = tok(new Array(ids.length).fill(q), {
      text_pair: ids.map((id) => text.get(id)),
      padding: true,
      truncation: true,
    });
    return Array.from((await m(inputs)).logits.data);
  };
  await score("warm-up query", lists[qs[0].id].slice(0, depth));
  const results = {};
  const queryMs = {};
  for (let k = 0; k < timedRuns; k++)
    for (const q of qs) {
      const ids = lists[q.id].slice(0, depth);
      const t = now();
      const s = ids.length ? await score(q.question, ids) : [];
      (queryMs[q.id] ??= []).push(now() - t);
      results[q.id] = ids
        .map((id, i) => [id, s[i], i])
        .sort((a, b) => b[1] - a[1] || a[2] - b[2])
        .map(([id, sc]) => [id, sc])
        .concat(lists[q.id].slice(depth).map((id) => [id, null]));
    }
  await m.dispose();
  return { queryMs, results };
};

window.ready = true;
