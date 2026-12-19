// Builds the app-reviews evaluation corpus from the pinned dataset file.
// Run scripts/eval-fetch.mjs first.
//
// Writes .cache/eval/app-reviews/corpus.json (review text; git-ignored, because the
// dataset's licence is not stated) and eval/app-reviews/corpus.meta.json (committed:
// counts and a fingerprint, so labels can be checked against exactly this corpus).
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { asyncBufferFromFile, parquetReadObjects } from "hyparquet";

const sources = JSON.parse(
  await readFile("eval/app-reviews/sources.json", "utf8"),
);
const { id, file, subset } = sources.dataset;
const rows = await parquetReadObjects({
  file: await asyncBufferFromFile(`.cache/eval/dataset/${id}/${file}`),
});

// Row position in the pinned file is the review's identity: the dataset has no id column.
const corpus = rows
  .map((r, row) => ({ row, ...r }))
  .filter((r) => r.package_name === subset.package_name)
  .map((r) => ({
    id: `r${r.row}`,
    text: String(r.review).trim(),
    rating: Number(r.star),
    date: String(r.date),
  }));

const json = JSON.stringify(corpus);
const meta = {
  product: subset.product,
  package_name: subset.package_name,
  reviews: corpus.length,
  sha256: createHash("sha256").update(json).digest("hex"),
  stars: Object.fromEntries(
    [1, 2, 3, 4, 5].map((s) => [
      s,
      corpus.filter((r) => r.rating === s).length,
    ]),
  ),
  empty: corpus.filter((r) => !r.text).length,
  medianLength: corpus.map((r) => r.text.length).sort((a, b) => a - b)[
    corpus.length >> 1
  ],
  distinctTexts: new Set(corpus.map((r) => r.text.toLowerCase())).size,
  firstId: corpus[0].id,
  lastId: corpus.at(-1).id,
};
await mkdir(".cache/eval/app-reviews", { recursive: true });
await writeFile(".cache/eval/app-reviews/corpus.json", json);
await writeFile(
  "eval/app-reviews/corpus.meta.json",
  JSON.stringify(meta, null, 2) + "\n",
);
console.log(meta);
