// Scores the theme rules against labels, next to the rules they replace.
//   node eval/theme-rules/score.mjs dev [--show]     development apps, as often as needed
//   node eval/theme-rules/score.mjs rehearsal        three more development apps, labelled first
//   node eval/theme-rules/score.mjs first|second     a test app: run once, after the freeze
// Reads labels-<set>.tsv and the sample in .cache. Writes results-<set>.json (no review text).
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { percentile, rng } from "../../scripts/eval-lib/study.mjs";

const BEFORE = "e63039b"; // last commit with the old rules (rules-v2)
const BAR = 0.7;
const TIE = 0.9; // the top complaint may be within 10% of the labels' largest
const RESAMPLES = 10000;
const set = process.argv[2];
const show = process.argv.includes("--show");
if (!/^(dev|rehearsal\d?|first|second)$/.test(set ?? ""))
  throw new Error("Usage: score.mjs dev|rehearsal[2,3…]|first|second [--show]");

async function bundle(entry, out) {
  const outfile = path.resolve(out);
  await build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile,
    logLevel: "silent",
  });
  return import(pathToFileURL(outfile).href);
}
// One folder per set, so sets can be scored at the same time.
const TMP = `work/eval/score-${set}`;
await mkdir(`${TMP}/before`, { recursive: true });
for (const f of ["intelligence.ts", "types.ts", "bm25.ts"])
  await writeFile(
    `${TMP}/before/${f}`,
    execFileSync("git", ["show", `${BEFORE}:lib/reviewlens/${f}`], {
      encoding: "utf8",
      maxBuffer: 1 << 26,
    }),
  );
const before = await bundle(
  `${TMP}/before/intelligence.ts`,
  `${TMP}/before.mjs`,
);
const after = await bundle(
  "lib/reviewlens/intelligence.ts",
  `${TMP}/after.mjs`,
);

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
const sample = JSON.parse(
  await readFile(`.cache/eval/theme-rules/${set}.json`, "utf8"),
);
const reviews = sample.filter((r) => {
  if (!labels.has(r.id)) throw new Error(`No label for ${r.id}`);
  return !labels.get(r.id).includes("x"); // not in English
});
const pick = (id, sign) =>
  new Set(
    labels
      .get(id)
      .filter((t) => t.endsWith(sign))
      .map((t) => t.slice(0, -1)),
  );
const round = (x) => (Number.isFinite(x) ? Number(x.toFixed(3)) : null);
const count = (sets) => {
  const n = new Map();
  for (const s of sets) for (const k of s) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

function evaluate(engine) {
  const rows = reviews.map((r) => {
    const aspects = engine.classifyAspects(r.text, r.rating);
    const of = (s) =>
      new Set(aspects.filter((a) => a.sentiment === s).map((a) => a.key));
    const flagged = of("negative");
    const labelled = pick(r.id, "-");
    return {
      r,
      aspects,
      flagged,
      labelled,
      hit: [...flagged].filter((k) => labelled.has(k)).length,
    };
  });
  const sums = (xs) => {
    let hit = 0,
      flagged = 0,
      labelled = 0;
    for (const x of xs) {
      hit += x.hit;
      flagged += x.flagged.size;
      labelled += x.labelled.size;
    }
    return {
      caught: hit / labelled,
      correct: hit / flagged,
      hit,
      flagged,
      labelled,
    };
  };
  const all = sums(rows);
  const random = rng();
  const boot = { caught: [], correct: [] };
  for (let i = 0; i < RESAMPLES; i++) {
    const s = sums(rows.map(() => rows[Math.floor(random() * rows.length)]));
    boot.caught.push(s.caught);
    boot.correct.push(s.correct);
  }
  const ci = (xs) => {
    const sorted = [...xs].sort((a, b) => a - b);
    return [round(percentile(sorted, 2.5)), round(percentile(sorted, 97.5))];
  };
  const byLabels = count(rows.map((x) => x.labelled));
  const byRules = count(rows.map((x) => x.flagged));
  const top = byRules[0]?.[0];
  const labelCount = new Map(byLabels);
  const topOk = (labelCount.get(top) ?? 0) >= TIE * byLabels[0][1];
  const low = rows.filter((x) => x.r.rating <= 2);
  const themes = [...new Set([...byLabels, ...byRules].map(([k]) => k))].map(
    (k) => {
      const l = rows.filter((x) => x.labelled.has(k)).length,
        f = rows.filter((x) => x.flagged.has(k)).length,
        b = rows.filter((x) => x.labelled.has(k) && x.flagged.has(k)).length;
      return {
        theme: k,
        labelled: l,
        flagged: f,
        both: b,
        caught: round(b / l),
        correct: round(b / f),
      };
    },
  );
  return {
    summary: {
      caught: round(all.caught),
      caughtCI: ci(boot.caught),
      correct: round(all.correct),
      correctCI: ci(boot.correct),
      complaints: {
        labelled: all.labelled,
        flagged: all.flagged,
        both: all.hit,
      },
      topByLabels: byLabels.slice(0, 5),
      topByRules: byRules.slice(0, 5),
      topComplaintOk: topOk,
      coverage: round(
        rows.filter((x) => x.aspects.length).length / rows.length,
      ),
      lowRatedExplained: round(
        low.filter((x) => x.flagged.size).length / low.length,
      ),
      pass: all.caught >= BAR && all.correct >= BAR && topOk,
    },
    themes,
    rows,
  };
}
const a = evaluate(before);
const b = evaluate(after);
// Ties the result to the exact rules it measured (line endings aside).
const rulesHash = createHash("sha256")
  .update(
    (await readFile("lib/reviewlens/themes.ts", "utf8")).replace(/\r\n/g, "\n"),
  )
  .digest("hex");
const result = {
  set,
  rulesHash,
  reviews: reviews.length,
  dropped: sample.length - reviews.length,
  before: a.summary,
  after: b.summary,
  themesAfter: b.themes,
};
await writeFile(
  `eval/theme-rules/results-${set}.json`,
  `${JSON.stringify(result, null, 2)}\n`,
);
const line = (s) =>
  `caught ${s.caught} [${s.caughtCI}]  correct ${s.correct} [${s.correctCI}]  top: rules ${s.topByRules[0]} / labels ${s.topByLabels[0]} ok=${s.topComplaintOk}  coverage ${s.coverage}  low-rated explained ${s.lowRatedExplained}  PASS=${s.pass}`;
console.log(`${set}: ${reviews.length} reviews (${result.dropped} dropped)`);
console.log("before", line(a.summary));
console.log("after ", line(b.summary));
console.table(b.themes);
if (show && !["first", "second"].includes(set))
  for (const x of b.rows) {
    const missed = [...x.labelled].filter((k) => !x.flagged.has(k));
    const wrong = [...x.flagged].filter((k) => !x.labelled.has(k));
    if (missed.length || wrong.length)
      console.log(
        `${x.r.id} ${x.r.rating}* MISSED ${missed} | WRONG ${wrong} | ${x.r.text.slice(0, 260)}`,
      );
  }
