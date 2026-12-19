// Draws the labelling samples for the theme-rule study. Text stays in .cache (git-ignored).
//   node eval/theme-rules/sample.mjs dev      60 reviews from each development app
//   node eval/theme-rules/sample.mjs first    600 reviews of the first test app
//   node eval/theme-rules/sample.mjs second   600 reviews of the second test app
// The labelling sheet (<set>.sheet.txt) has ids and text only: no star rating.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { asyncBufferFromFile, parquetReadObjects } from "hyparquet";
import { rng } from "../../scripts/eval-lib/study.mjs";

const MIN_WORDS = 5;
const OUT = ".cache/eval/theme-rules";
const set = process.argv[2];
const draw = JSON.parse(await readFile("eval/theme-rules/draw.json", "utf8"));
const plan = {
  dev: { apps: draw.development, each: 60 },
  first: { apps: [draw.firstTest], each: 600 },
  second: { apps: [draw.secondTest], each: 600 },
}[set];
if (!plan) throw new Error("Usage: sample.mjs dev|first|second");

const { dataset } = JSON.parse(
  await readFile("eval/app-reviews/sources.json", "utf8"),
);
const rows = (
  await parquetReadObjects({
    file: await asyncBufferFromFile(
      `.cache/eval/dataset/${dataset.id}/${dataset.file}`,
    ),
  })
).map((r, i) => ({
  id: `r${i}`,
  app: r.package_name,
  text: String(r.review).replace(/\s+/g, " ").replace(/"{2,}/g, '"').trim(),
  rating: Number(r.star),
}));
const random = rng(draw.seed);
const sample = plan.apps.flatMap((app) => {
  const pool = rows.filter(
    (r) => r.app === app && r.text.split(" ").length >= MIN_WORDS,
  );
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, plan.each);
});
await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}/${set}.json`, JSON.stringify(sample));
await writeFile(
  `${OUT}/${set}.sheet.txt`,
  sample.map((r) => `${r.id}\t${r.text}`).join("\n") + "\n",
);
console.log(`${set}: ${sample.length} reviews`);
