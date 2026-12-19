// Bundles the answer engine as it was at a commit, so a published result keeps reproducing
// after the engine changes.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function engineAt(commit, files) {
  const dir = `work/eval/engine-${commit}`;
  await mkdir(dir, { recursive: true });
  for (const f of files)
    await writeFile(
      `${dir}/${f}`,
      execFileSync("git", ["show", `${commit}:lib/reviewlens/${f}`], {
        encoding: "utf8",
        maxBuffer: 1 << 26,
      }),
    );
  const outfile = path.resolve(`${dir}/engine.mjs`);
  await build({
    entryPoints: [`${dir}/intelligence.ts`],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile,
    logLevel: "silent",
  });
  return import(pathToFileURL(outfile).href);
}
