// Downloads every pinned input of the app-reviews evaluation into .cache/eval/.
// The first run records each file's sha256 in eval/app-reviews/sources.json;
// later runs refuse any file whose hash differs.
//
//   node scripts/eval-fetch.mjs            # download what is missing, verify everything
//   node scripts/eval-fetch.mjs --record   # (re)record hashes after an intentional pin change
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";

const SOURCES = "eval/app-reviews/sources.json";
const CACHE = ".cache/eval";
const record = process.argv.includes("--record");
const sources = JSON.parse(await readFile(SOURCES, "utf8"));

const jobs = [];
const d = sources.dataset;
jobs.push({
  key: `dataset/${d.id}/${d.file}`,
  url: `https://huggingface.co/datasets/${d.id}/resolve/${d.revision}/${d.file}`,
});
for (const m of sources.models)
  for (const f of m.files)
    jobs.push({
      key: `models/${m.id}/${f}`,
      url: `https://huggingface.co/${m.id}/resolve/${m.revision}/${f}`,
    });
for (const f of sources.runtime.files)
  jobs.push({ key: `runtime/${f.as}`, url: f.url });

const sha = (buf) => createHash("sha256").update(buf).digest("hex");
let downloaded = 0,
  bytes = 0,
  changed = false;
for (const job of jobs) {
  const file = path.join(CACHE, job.key);
  let buf;
  if (existsSync(file)) buf = await readFile(file);
  else {
    const res = await fetch(job.url, {
      headers: { "User-Agent": "reviewlens-eval" },
    });
    if (!res.ok) throw Error(`${res.status} ${job.url}`);
    buf = Buffer.from(await res.arrayBuffer());
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file + ".part", buf);
    await rename(file + ".part", file);
    downloaded++;
    bytes += buf.length;
    console.log(`fetched ${job.key} (${(buf.length / 1e6).toFixed(1)} MB)`);
  }
  const hash = sha(buf);
  const pinned = sources.sha256[job.key];
  if (pinned && pinned !== hash && !record)
    throw Error(
      `sha256 mismatch for ${job.key}: expected ${pinned}, got ${hash}`,
    );
  if (!pinned || record) {
    sources.sha256[job.key] = hash;
    changed = true;
  }
}
if (changed) await writeFile(SOURCES, JSON.stringify(sources, null, 2) + "\n");
console.log(
  `${jobs.length} files verified; ${downloaded} downloaded (${(bytes / 1e6).toFixed(1)} MB)` +
    (changed ? "; hashes recorded in " + SOURCES : ""),
);
