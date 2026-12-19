// BM25 retrieval for review evidence. This is system S1 of the app-reviews study
// (eval/app-reviews/PREREGISTRATION.md), ported line for line from scripts/eval-lib/bm25.mjs:
// on 1,560 real reviews it beat the previous keyword retriever by +0.15 nDCG@10
// (95% CI +0.08 to +0.23). tests/eval-study.test.mjs checks that both copies rank identically,
// and scripts/eval-lexical.mjs checks it again on the full corpus.

// NLTK's English stopword list: generic function words only, nothing tuned to one corpus.
const STOPWORDS = new Set(
  (
    "i me my myself we our ours ourselves you your yours yourself yourselves he him his " +
    "himself she her hers herself it its itself they them their theirs themselves what " +
    "which who whom this that these those am is are was were be been being have has had " +
    "having do does did doing a an the and but if or because as until while of at by for " +
    "with about against between into through during before after above below to from up " +
    "down in out on off over under again further then once here there when where why how " +
    "all any both each few more most other some such no nor not only own same so than too " +
    "very s t can will just don should now d ll m o re ve y ain aren couldn didn doesn hadn " +
    "hasn haven isn ma mightn mustn needn shan shouldn wasn weren won wouldn"
  ).split(" "),
);

// Light suffix stemming, one rule per word: -ies, -es, -s, -ing, -ed, -ly. "-es" is only
// stripped after s, x, z, ch or sh ("crashes" -> "crash"), so "issues" -> "issue".
export function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.length > 4 && /(?:[sxz]|ch|sh)es$/.test(word))
    return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !/(?:ss|us|is)$/.test(word))
    return word.slice(0, -1);
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith("ly")) return word.slice(0, -2);
  return word;
}

export function bm25Tokens(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter((w) => !STOPWORDS.has(w))
    .map(stem);
}

/** Ranks docs against the query; returns [index, score] pairs, best first. Ties keep input order. */
export function bm25Rank(
  docs: readonly { text: string }[],
  query: string,
  limit = 100,
  { k1 = 1.2, b = 0.75 } = {},
): [number, number][] {
  const terms = new Set(bm25Tokens(query));
  if (!terms.size || !docs.length) return [];
  const n = docs.length;
  const lengths = new Float64Array(n);
  const df = new Map<string, number>();
  const tfs: Map<string, number>[] = [];
  docs.forEach((doc, i) => {
    const words = bm25Tokens(doc.text);
    lengths[i] = words.length;
    const tf = new Map<string, number>();
    for (const w of words) if (terms.has(w)) tf.set(w, (tf.get(w) || 0) + 1);
    for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1);
    tfs.push(tf);
  });
  const avg = lengths.reduce((s, x) => s + x, 0) / n;
  const scores = new Float64Array(n);
  // Sum term by term in query order, as the evaluated copy does, so floating-point totals
  // (and therefore ties) are identical.
  for (const w of terms) {
    const d = df.get(w);
    if (!d) continue;
    const idf = Math.log(1 + (n - d + 0.5) / (d + 0.5));
    for (let i = 0; i < n; i++) {
      const f = tfs[i].get(w);
      if (f)
        scores[i] +=
          (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * lengths[i]) / avg));
    }
  }
  const touched: number[] = [];
  for (let i = 0; i < n; i++) if (tfs[i].size) touched.push(i);
  return touched
    .sort((x, y) => scores[y] - scores[x] || x - y)
    .slice(0, limit)
    .map((i) => [i, scores[i]]);
}
