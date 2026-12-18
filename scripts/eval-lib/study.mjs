// Shared pieces of the app-reviews retrieval study: loading the committed study files,
// relevance sets, ranking metrics, a seeded RNG and the paired bootstrap.
import { readFile } from "node:fs/promises";

export const DIR = "eval/app-reviews";
export const SEED = 20261218;
const json = async (p) => JSON.parse(await readFile(p, "utf8"));

export async function loadStudy() {
  const questionsFile = await json(`${DIR}/questions.json`);
  const absent = await json(`${DIR}/absent-topics.json`);
  const labelText = await readFile(`${DIR}/labels-claude.tsv`, "utf8");
  const labels = new Map(
    labelText
      .replace(/\r\n/g, "\n")
      .split("\n")
      .slice(1)
      .filter(Boolean)
      .map((line) => {
        const [id, tags = ""] = line.split("\t");
        return [id, tags.split(" ").filter(Boolean)];
      }),
  );
  const questions = questionsFile.questions
    .filter((q) => !(q.id in absent.dropped))
    .map((q) => {
      const converted = absent.converted[q.id];
      const kind = q.kind === "absent" && converted ? "converted" : q.kind;
      return { ...q, kind, relevant: relevantSet(q, converted, labels) };
    });
  return { questions, labels, absent };
}

function relevantSet(q, converted, labels) {
  if (converted) return new Set(converted.relevant);
  if (q.kind === "absent") return new Set();
  const wanted = q.tags.flatMap((t) =>
    q.polarity === "neg"
      ? [t + "-"]
      : q.polarity === "pos"
        ? [t + "+"]
        : [t + "-", t + "+"],
  );
  const set = new Set();
  for (const [id, tags] of labels)
    if (tags.some((t) => wanted.includes(t))) set.add(id);
  return set;
}

// Answerable for scoring: written answerable, or converted from absent by labelling.
export const isAnswerable = (q) => q.kind !== "absent";

// Binary-relevance metrics on a ranked list of review ids.
export function metrics(ranked, relevant) {
  const hit = ranked.map((id) => relevant.has(id));
  let dcg = 0;
  for (let i = 0; i < Math.min(10, hit.length); i++)
    if (hit[i]) dcg += 1 / Math.log2(i + 2);
  let idcg = 0;
  for (let i = 0; i < Math.min(10, relevant.size); i++)
    idcg += 1 / Math.log2(i + 2);
  const first = hit.slice(0, 10).indexOf(true);
  return {
    ndcg10: idcg ? dcg / idcg : 0,
    p5: hit.slice(0, 5).filter(Boolean).length / 5,
    recall30: relevant.size
      ? hit.slice(0, 30).filter(Boolean).length / relevant.size
      : 0,
    mrr10: first < 0 ? 0 : 1 / (first + 1),
  };
}

// mulberry32: small, seeded, reproducible across machines.
export function rng(seed = SEED) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

// Linear-interpolation percentile (numpy's default), p in [0, 100].
export function percentile(xs, p) {
  const s = [...xs].sort((a, b) => a - b);
  const pos = ((s.length - 1) * p) / 100;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

// Percentile bootstrap over questions. `values` is an array of per-question numbers (a
// metric, or a paired difference); returns the 95% interval of their mean.
export function bootstrap(values, resamples = 10000, seed = SEED) {
  const r = rng(seed);
  const means = new Float64Array(resamples);
  for (let k = 0; k < resamples; k++) {
    let s = 0;
    for (let i = 0; i < values.length; i++)
      s += values[Math.floor(r() * values.length)];
    means[k] = s / values.length;
  }
  means.sort();
  return [percentile(means, 2.5), percentile(means, 97.5)];
}

// Reciprocal rank fusion of ranked id lists, k = 60. Ties keep the better best-rank, then
// the earlier id in corpus order.
export function rrf(lists, order, k = 60, limit = 100) {
  const score = new Map();
  const best = new Map();
  for (const list of lists)
    list.forEach((id, i) => {
      score.set(id, (score.get(id) || 0) + 1 / (k + i + 1));
      best.set(id, Math.min(best.get(id) ?? Infinity, i));
    });
  return [...score.keys()]
    .sort(
      (a, b) =>
        score.get(b) - score.get(a) ||
        best.get(a) - best.get(b) ||
        order.get(a) - order.get(b),
    )
    .slice(0, limit)
    .map((id) => [id, score.get(id)]);
}
