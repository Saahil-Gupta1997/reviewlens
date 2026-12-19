// BM25 (system S1 in eval/app-reviews/PREREGISTRATION.md). Pure ESM with no dependencies:
// Node scores with it, and the browser runner loads the same file to time it.

// NLTK's English stopword list: generic function words only, nothing tuned to this corpus.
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
// stripped after s, x, z, ch or sh ("crashes" -> "crash"), so "issues" -> "issue" matches
// "issue". A stem must keep at least 3 letters.
export function stem(word) {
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

export function tokens(text) {
  return (
    String(text)
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) || []
  )
    .filter((w) => !STOPWORDS.has(w))
    .map(stem);
}

export function createBM25(docs, { k1 = 1.2, b = 0.75 } = {}) {
  const lengths = new Float64Array(docs.length);
  const postings = new Map(); // term -> [docIndex, termFrequency][]
  docs.forEach((doc, i) => {
    const words = tokens(doc.text);
    lengths[i] = words.length;
    const tf = new Map();
    for (const w of words) tf.set(w, (tf.get(w) || 0) + 1);
    for (const [w, f] of tf) {
      if (!postings.has(w)) postings.set(w, []);
      postings.get(w).push([i, f]);
    }
  });
  const avg = lengths.reduce((s, x) => s + x, 0) / Math.max(1, docs.length);
  const n = docs.length;

  return function search(query, limit = 100) {
    const scores = new Float64Array(n);
    const touched = new Set();
    for (const term of new Set(tokens(query))) {
      const list = postings.get(term);
      if (!list) continue;
      const idf = Math.log(1 + (n - list.length + 0.5) / (list.length + 0.5));
      for (const [i, f] of list) {
        scores[i] +=
          (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * lengths[i]) / avg));
        touched.add(i);
      }
    }
    // Ties keep corpus order, like the shipped retriever.
    return [...touched]
      .sort((x, y) => scores[y] - scores[x] || x - y)
      .slice(0, limit)
      .map((i) => [docs[i].id, scores[i]]);
  };
}
