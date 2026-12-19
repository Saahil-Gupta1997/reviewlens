// Checks the shipped theme rules (classifyAspects in lib/reviewlens/intelligence.ts) against
// the labels of the app-reviews study. The rules decide every complaint count and the
// complaint ranking, and the retrieval study didn't test them.
//
// Exploratory: not part of the pre-registration. The mapping from product themes to label
// topics below was written, and committed, before this script was first run.
//
//   node scripts/eval-themes.mjs     (after eval-fetch.mjs and eval-corpus.mjs)
//
// Writes eval/app-reviews/theme-rules.json: counts only, no review text.
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DIR, loadStudy } from "./eval-lib/study.mjs";

// Product theme -> label topics that mean the same thing. Themes with no clear counterpart in
// an email app (billing, delivery, food...) and "support", which the codebook splits
// differently, are left out of the per-theme comparison but still count towards coverage.
const MAPPING = {
  login: ["auth"],
  performance: ["speed"],
  reliability: ["crash", "reliability"],
  usability: ["usability"],
  battery: ["battery"],
  connectivity: ["sync"],
};

const outfile = path.resolve("work/eval/intelligence.mjs");
await build({
  entryPoints: ["lib/reviewlens/intelligence.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile,
  logLevel: "silent",
});
const { TAXONOMY, classifyAspects, stats } = await import(
  pathToFileURL(outfile).href
);

const corpus = JSON.parse(
  await readFile(".cache/eval/app-reviews/corpus.json", "utf8"),
);
const { labels } = await loadStudy();
const reviews = corpus.map((r) => ({
  ...r,
  rating: r.rating ?? null,
  aspects: classifyAspects(r.text),
}));
const st = stats(reviews);
const round = (x) => (Number.isFinite(x) ? Number(x.toFixed(3)) : null);

// How often the rules and the labels agree that a review mentions a topic at all ("mention"),
// and that it complains about it ("complaint").
function compare(predicted, actual) {
  const hit = [...predicted].filter((id) => actual.has(id)).length;
  return {
    rules: predicted.size,
    labels: actual.size,
    both: hit,
    precision: round(hit / predicted.size),
    recall: round(hit / actual.size),
  };
}
const themes = Object.entries(MAPPING).map(([key, topics]) => {
  const ruleIds = (polarity) =>
    new Set(
      reviews
        .filter((r) =>
          r.aspects.some(
            (a) => a.key === key && (!polarity || a.sentiment === polarity),
          ),
        )
        .map((r) => r.id),
    );
  const labelIds = (signs) =>
    new Set(
      corpus
        .filter((r) =>
          (labels.get(r.id) ?? []).some((t) =>
            topics.some((topic) => signs.some((s) => t === topic + s)),
          ),
        )
        .map((r) => r.id),
    );
  return {
    theme: key,
    label: TAXONOMY.find((t) => t.key === key).label,
    topics,
    mention: compare(ruleIds(), labelIds(["+", "-"])),
    complaint: compare(ruleIds("negative"), labelIds(["-"])),
  };
});

const topicComplaints = new Map();
for (const r of corpus)
  for (const t of labels.get(r.id) ?? [])
    if (t.endsWith("-"))
      topicComplaints.set(
        t.slice(0, -1),
        (topicComplaints.get(t.slice(0, -1)) ?? 0) + 1,
      );

const labelled = corpus.filter((r) => (labels.get(r.id) ?? []).length).length;
const complained = corpus.filter((r) =>
  (labels.get(r.id) ?? []).some((t) => t.endsWith("-")),
);
const caught = complained.filter((r) =>
  classifyAspects(r.text).some((a) => a.sentiment === "negative"),
).length;

const total = (side, field) => themes.reduce((s, t) => s + t[side][field], 0);
const pooled = (side) => ({
  precision: round(total(side, "both") / total(side, "rules")),
  recall: round(total(side, "both") / total(side, "labels")),
});

const result = {
  about:
    "Shipped theme rules against the app-reviews labels. Exploratory, one app, labels by Claude (blind audit kappa 0.86).",
  reviews: corpus.length,
  coverage: {
    rulesAnyTheme: round(st.coverage),
    labelsAnyTopic: round(labelled / corpus.length),
  },
  reviewsWithAComplaint: {
    labels: complained.length,
    alsoFlaggedByAnyRule: caught,
    share: round(caught / complained.length),
  },
  mappedThemes: themes,
  pooled: { mention: pooled("mention"), complaint: pooled("complaint") },
  complaintRanking: {
    product: st.themes
      .slice(0, 8)
      .map((t) => ({ theme: t.label, complaints: t.negative })),
    labels: [...topicComplaints]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([topic, complaints]) => ({ topic, complaints })),
  },
};
await writeFile(
  `${DIR}/theme-rules.json`,
  `${JSON.stringify(result, null, 2)}\n`,
);
console.log(JSON.stringify(result, null, 1));
