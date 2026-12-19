// Draws the test apps for the theme-rule study from the rule in PREREGISTRATION.md.
// Prints and stores names and counts only. No review text is read into view.
//   node eval/theme-rules/draw.mjs
import { readFile, writeFile } from "node:fs/promises";
import { asyncBufferFromFile, parquetReadObjects } from "hyparquet";
import { rng } from "../../scripts/eval-lib/study.mjs";

const SEED = 20261219;
// Not apps a person opens to do a task: system services, root tools, lock screens, widgets,
// wallpapers, emulators and games. K-9 Mail is the development app.
const EXCLUDED = [
  "com.google.android.gms",
  "com.google.android.marvin.talkback",
  "com.koushikdutta.superuser",
  "com.nilhcem.hostseditor",
  "com.achep.acdisplay",
  "net.nurik.roman.dashclock",
  "net.nurik.roman.muzei",
  "org.ppsspp.ppsspp",
  "com.opendoorstudios.ds4droid",
  "com.reicast.emulator",
  "com.watabou.pixeldungeon",
  "com.fsck.k9",
];
export const MIN_WORDS = 5;
export const words = (text) => String(text).trim().split(/\s+/).length;

const { dataset } = JSON.parse(
  await readFile("eval/app-reviews/sources.json", "utf8"),
);
const rows = await parquetReadObjects({
  file: await asyncBufferFromFile(
    `.cache/eval/dataset/${dataset.id}/${dataset.file}`,
  ),
  columns: ["package_name", "review", "star"],
});
const apps = new Map();
for (const r of rows) {
  const a = apps.get(r.package_name) ?? { usable: 0, lowRated: 0 };
  if (words(r.review) >= MIN_WORDS) a.usable++;
  if (Number(r.star) <= 2) a.lowRated++;
  apps.set(r.package_name, a);
}
const eligible = [...apps]
  .filter(
    ([name, a]) =>
      a.usable >= 1000 && a.lowRated >= 300 && !EXCLUDED.includes(name),
  )
  .map(([name]) => name)
  .sort();
const random = rng(SEED);
const order = [...eligible];
for (let i = order.length - 1; i > 0; i--) {
  const j = Math.floor(random() * (i + 1));
  [order[i], order[j]] = [order[j], order[i]];
}
const result = {
  seed: SEED,
  eligible,
  firstTest: order[0],
  secondTest: order[1],
  development: ["com.fsck.k9", ...order.slice(-4)],
};
await writeFile(
  "eval/theme-rules/draw.json",
  `${JSON.stringify(result, null, 2)}\n`,
);
console.log(result);
