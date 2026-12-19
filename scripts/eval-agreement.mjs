// Measures agreement between Claude's labels and the author's blind labels on the audit
// sample, as the pre-registration specifies.
//
//   node scripts/eval-agreement.mjs [path/to/labels-author.tsv]
//
// Default input: eval/app-reviews/labels-author.tsv. Writes eval/app-reviews/agreement.json.
import { readFile, writeFile } from "node:fs/promises";

const dir = "eval/app-reviews";
const authorPath = process.argv[2] || `${dir}/labels-author.tsv`;
const codebook = JSON.parse(await readFile(`${dir}/codebook.json`, "utf8"));
const sample = JSON.parse(await readFile(`${dir}/audit-sample.json`, "utf8"));
const TAGS = Object.keys(codebook.tags);

function parse(text, name) {
  const rows = new Map();
  const lines = text.replace(/\r\n/g, "\n").split("\n").filter(Boolean);
  if (lines[0] !== "id\ttags")
    throw new Error(`${name}: header must be "id<TAB>tags"`);
  for (const line of lines.slice(1)) {
    const [id, tags = ""] = line.split("\t");
    if (rows.has(id)) throw new Error(`${name}: ${id} appears twice`);
    const labels = new Map();
    for (const t of tags.split(" ").filter(Boolean)) {
      const tag = t.slice(0, -1);
      const pol = t.slice(-1);
      if (!TAGS.includes(tag) || !"+-".includes(pol))
        throw new Error(`${name}: bad tag ${t} on ${id}`);
      if (labels.has(tag)) throw new Error(`${name}: ${tag} twice on ${id}`);
      labels.set(tag, pol);
    }
    rows.set(id, labels);
  }
  return rows;
}

const claude = parse(
  await readFile(`${dir}/labels-claude.tsv`, "utf8"),
  "labels-claude.tsv",
);
const author = parse(await readFile(authorPath, "utf8"), authorPath);
const ids = sample.ids;
const missing = ids.filter((id) => !author.has(id));
const extra = [...author.keys()].filter((id) => !ids.includes(id));
if (missing.length || extra.length) {
  throw new Error(
    `author labels must cover exactly the ${ids.length} audit ids` +
      (missing.length
        ? `; missing ${missing.length} (e.g. ${missing.slice(0, 3)})`
        : "") +
      (extra.length
        ? `; ${extra.length} not in the sample (e.g. ${extra.slice(0, 3)})`
        : ""),
  );
}

// Cohen's kappa on binary decisions; null when chance agreement is 1 (no variation).
function kappa(pairs) {
  const n = pairs.length;
  let both = 0,
    a = 0,
    b = 0,
    agree = 0;
  for (const [x, y] of pairs) {
    if (x) a++;
    if (y) b++;
    if (x && y) both++;
    if (x === y) agree++;
  }
  const po = agree / n;
  const pe = (a / n) * (b / n) + (1 - a / n) * (1 - b / n);
  return {
    kappa: pe === 1 ? null : (po - pe) / (1 - pe),
    observed: po,
    claudePositives: a,
    authorPositives: b,
    bothPositive: both,
  };
}

const pairsFor = (reviewIds, tags) =>
  reviewIds.flatMap((id) =>
    tags.map((t) => [claude.get(id).has(t), author.get(id).has(t)]),
  );

const micro = kappa(pairsFor(ids, TAGS));

// Percentile bootstrap over reviews, seeded, for the micro kappa.
let seed = 20261218;
const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const boots = [];
for (let i = 0; i < 2000; i++) {
  const draw = ids.map(() => ids[Math.floor(rand() * ids.length)]);
  const k = kappa(pairsFor(draw, TAGS)).kappa;
  if (k !== null) boots.push(k);
}
boots.sort((x, y) => x - y);
const ci = [
  boots[Math.floor(0.025 * boots.length)],
  boots[Math.ceil(0.975 * boots.length) - 1],
];

const perTag = TAGS.map((t) => ({ tag: t, ...kappa(pairsFor(ids, [t])) }))
  .filter((r) => Math.max(r.claudePositives, r.authorPositives) >= 5)
  .sort((x, y) => (x.kappa ?? -1) - (y.kappa ?? -1));

let shared = 0,
  samePolarity = 0;
for (const id of ids) {
  for (const [t, pol] of claude.get(id)) {
    if (author.get(id).has(t)) {
      shared++;
      if (author.get(id).get(t) === pol) samePolarity++;
    }
  }
}

const result = {
  computed: new Date().toISOString().slice(0, 10),
  sample: sample.version,
  reviews: ids.length,
  decisions: ids.length * TAGS.length,
  microKappa: micro.kappa,
  microKappaCI95: ci,
  observedAgreement: micro.observed,
  claudeTags: micro.claudePositives,
  authorTags: micro.authorPositives,
  sharedTags: shared,
  polarityAgreement: shared ? samePolarity / shared : null,
  perTag: perTag.map((r) => ({
    tag: r.tag,
    kappa: r.kappa,
    claude: r.claudePositives,
    author: r.authorPositives,
    both: r.bothPositive,
  })),
  verdict:
    micro.kappa >= 0.6
      ? "labels usable (micro kappa >= 0.60)"
      : "results provisional (micro kappa < 0.60): reconcile labels before the release decision",
};
await writeFile(
  `${dir}/agreement.json`,
  JSON.stringify(result, null, 2) + "\n",
);

const f = (x) => (x === null ? "n/a" : x.toFixed(2));
console.log(
  `Micro kappa ${f(micro.kappa)} (95% CI ${f(ci[0])} to ${f(ci[1])}) over ${result.decisions} decisions`,
);
console.log(
  `Tags: Claude ${micro.claudePositives}, author ${micro.authorPositives}, shared ${shared}; polarity agreement ${f(result.polarityAgreement)}`,
);
for (const r of perTag)
  console.log(
    `  ${r.tag.padEnd(14)} kappa ${f(r.kappa)}  (Claude ${r.claudePositives}, author ${r.authorPositives}, both ${r.bothPositive})`,
  );
console.log(result.verdict);
