// Draws the test app for the theme-rule study by the rule in PREREGISTRATION.md.
// Prints and stores names and counts only. No review text is read into view.
//   node eval/theme-rules/draw.mjs first|second <freeze commit>
//   node eval/theme-rules/draw.mjs rehearsal[2,3…]   three more development apps, too small for the test
// The seed is the first 8 hex digits of the freeze commit, so nobody can know the app while the
// rules are being written, and anyone can repeat the draw.
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { asyncBufferFromFile, parquetReadObjects } from "hyparquet";
import { rng } from "../../scripts/eval-lib/study.mjs";

const [attempt, commit] = process.argv.slice(2);
const isRehearsal = /^rehearsal\d?$/.test(attempt ?? "");
if (!isRehearsal && (!["first", "second"].includes(attempt) || !commit))
  throw new Error("Usage: draw.mjs rehearsal[2,3…] | first|second <freeze commit>");
const draw = JSON.parse(await readFile("eval/theme-rules/draw.json", "utf8"));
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
const used = [
  ...draw.development,
  ...draw.withdrawn,
  ...Object.keys(draw)
    .filter((k) => k.startsWith("rehearsal"))
    .flatMap((k) => draw[k]),
  ...Object.values(draw.tests).map((t) => t.app),
];
const eligible = [...apps]
  .filter(
    ([name, a]) =>
      a.usable >= 1000 &&
      a.lowRated >= 300 &&
      !EXCLUDED.includes(name) &&
      !used.includes(name),
  )
  .map(([name]) => name)
  .sort();
const save = () =>
  writeFile("eval/theme-rules/draw.json", `${JSON.stringify(draw, null, 2)}\n`);
if (isRehearsal) {
  if (draw[attempt]) throw new Error(`The ${attempt} apps are already drawn`);
  const pool = [...apps]
    .filter(
      ([name, a]) =>
        a.usable >= 200 &&
        a.usable < 1000 &&
        a.lowRated >= 60 &&
        !EXCLUDED.includes(name) &&
        !used.includes(name),
    )
    .map(([name]) => name)
    .sort();
  const random = rng(draw.developmentSeed);
  draw[attempt] = [];
  while (draw[attempt].length < 3)
    draw[attempt].push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  await save();
  console.log(draw[attempt], `eligible for the test: ${eligible.length}`);
  process.exit(0);
}
const hash = execFileSync("git", ["rev-parse", commit], {
  encoding: "utf8",
}).trim();
const seed = parseInt(hash.slice(0, 8), 16);
if (draw.tests[attempt]) throw new Error(`The ${attempt} app is already drawn`);
const app = eligible[Math.floor(rng(seed)() * eligible.length)];
draw.tests[attempt] = { freeze: hash, seed, eligible, app };
await save();
console.log(draw.tests[attempt]);
