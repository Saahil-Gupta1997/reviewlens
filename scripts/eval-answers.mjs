// Evaluates the AI answer step of ReviewLens on the app-reviews test questions, with the
// shipped prompt and the shipped quote check (lib/reviewlens/rag.ts).
//
// Every model gets the same evidence: the top 8 reviews from one fixed retriever, so
// differences come from the model, not from retrieval. Works with any OpenAI-compatible
// Chat Completions endpoint: OpenAI with your own key, or an open model served locally
// (for example Ollama at http://127.0.0.1:11434/v1, which needs no key).
//
//   EVAL_LLM_MODELS=gpt-4.1-mini,gpt-6-luna node scripts/eval-answers.mjs
//   EVAL_LLM_BASE_URL=http://127.0.0.1:11434/v1 EVAL_LLM_MODELS=qwen3:8b node scripts/eval-answers.mjs
//   node scripts/eval-answers.mjs --dry-run      # no network: a stub model, to test the harness
//
// The key is read from EVAL_LLM_API_KEY or from .cache/eval/llm-key (git-ignored). It is
// sent only to EVAL_LLM_BASE_URL and never printed or written anywhere.
//
// Writes raw answers to .cache/eval/answers/<model>.json (they quote review text, so they
// stay out of git) and per-question outcomes, without text, to eval/app-reviews/answers/.
import { build } from "esbuild";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DIR, isAnswerable, loadStudy } from "./eval-lib/study.mjs";

const DRY = process.argv.includes("--dry-run");
const BASE = (
  process.env.EVAL_LLM_BASE_URL || "https://api.openai.com/v1"
).replace(/\/$/, "");
const MODELS = (process.env.EVAL_LLM_MODELS || (DRY ? "stub" : "gpt-4.1-mini"))
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const RETRIEVER = process.env.EVAL_RETRIEVER || "S1";
const key = DRY
  ? ""
  : process.env.EVAL_LLM_API_KEY ||
    (existsSync(".cache/eval/llm-key")
      ? (await readFile(".cache/eval/llm-key", "utf8")).trim()
      : "");
if (!DRY && !key && !/127\.0\.0\.1|localhost/.test(BASE))
  throw Error(
    "No key: set EVAL_LLM_API_KEY or put it in .cache/eval/llm-key. A local endpoint needs none.",
  );

const bundle = path.resolve("work/eval/rag.mjs");
await build({
  entryPoints: ["lib/reviewlens/rag.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: bundle,
  logLevel: "silent",
});
const { RAG_EVIDENCE_LIMIT, ragRequest, verifiedFindings } = await import(
  pathToFileURL(bundle).href
);

const { questions } = await loadStudy();
const corpus = new Map(
  JSON.parse(await readFile(".cache/eval/app-reviews/corpus.json", "utf8")).map(
    (r) => [r.id, r],
  ),
);
const run = JSON.parse(
  await readFile(`${DIR}/runs/${RETRIEVER}.json`, "utf8"),
).results;
const test = questions.filter((q) => q.split === "test");

// Stub for --dry-run: quotes the first sentence of the first review, or abstains when the
// question shares no word with it. Exercises parsing, the quote check and scoring.
function stub(body) {
  const { question, reviews } = JSON.parse(body.messages[1].content);
  const first = reviews[0];
  const words = new Set(question.toLowerCase().match(/[a-z]{4,}/g) || []);
  const hit =
    first &&
    (first.text.toLowerCase().match(/[a-z]{4,}/g) || []).some((w) =>
      words.has(w),
    );
  if (!hit) return { findings: [], abstain: true };
  const quote = first.text.split(/(?<=[.!?])\s/)[0].slice(0, 120);
  return {
    findings: [
      { reviewId: first.id, quote, claim: "A reviewer mentions this." },
    ],
    abstain: false,
  };
}

async function complete(body) {
  if (DRY) return { content: JSON.stringify(stub(body)), usage: {} };
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${BASE}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120000),
    });
    if (res.ok) {
      const j = await res.json();
      return {
        content: j.choices?.[0]?.message?.content || "",
        usage: j.usage || {},
      };
    }
    // Retry rate limits and server errors; report others by status only (never the key).
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
      continue;
    }
    let code = "";
    try {
      code = (await res.json()).error?.code || "";
    } catch {
      // body was not JSON
    }
    throw Error(
      `Provider returned HTTP ${res.status}${code ? ` (${code})` : ""} for ${body.model}.`,
    );
  }
}

await mkdir(".cache/eval/answers", { recursive: true });
await mkdir(`${DIR}/answers`, { recursive: true });
for (const model of MODELS) {
  const raw = [];
  const outcomes = [];
  let inputTokens = 0;
  let outputTokens = 0;
  for (const q of test) {
    const evidence = run[q.id]
      .slice(0, RAG_EVIDENCE_LIMIT)
      .map(([id]) => corpus.get(id));
    const body = ragRequest(model, q.question, evidence);
    const started = Date.now();
    const { content, usage } = await complete(body);
    const ms = Date.now() - started;
    inputTokens += usage.prompt_tokens || 0;
    outputTokens += usage.completion_tokens || 0;
    let output = null;
    try {
      output = JSON.parse(content || "{}");
    } catch {
      // counted as invalid output below
    }
    const returned =
      Array.isArray(output?.findings) && !output?.abstain
        ? output.findings.length
        : 0;
    const verified = verifiedFindings(output, evidence);
    raw.push({
      question: q.id,
      evidence: evidence.map((r) => r.id),
      output,
      verified,
    });
    outcomes.push({
      question: q.id,
      kind: q.kind,
      validJson: output !== null,
      abstained: verified.length === 0,
      modelAbstained: !!output?.abstain,
      returned,
      verified: verified.length,
      citedRelevant: verified.filter((f) => q.relevant.has(f.reviewId)).length,
      evidenceRelevant: evidence.filter((r) => q.relevant.has(r.id)).length,
      cited: verified.map((f) => f.reviewId),
      ms,
    });
    process.stdout.write(".");
  }
  process.stdout.write("\n");
  const safe = model.replace(/[^a-z0-9.-]+/gi, "_");
  await writeFile(
    `.cache/eval/answers/${safe}.json`,
    JSON.stringify(raw, null, 2),
  );

  const ans = outcomes.filter((o) =>
    isAnswerable(test.find((q) => q.id === o.question)),
  );
  const abs = outcomes.filter((o) => o.kind === "absent");
  const sum = (xs, k) => xs.reduce((s, o) => s + o[k], 0);
  const summary = {
    model,
    endpoint: DRY ? "stub (dry run)" : new URL(BASE).host,
    retriever: RETRIEVER,
    evidencePerQuestion: RAG_EVIDENCE_LIMIT,
    run: new Date().toISOString().slice(0, 10),
    questions: { answerable: ans.length, absent: abs.length },
    invalidJson: outcomes.filter((o) => !o.validJson).length,
    answerableAnswered: ans.filter((o) => !o.abstained).length,
    answerableWithRelevantEvidence: ans.filter((o) => o.evidenceRelevant > 0)
      .length,
    answeredWhenEvidenceHadRelevant: ans.filter(
      (o) => o.evidenceRelevant > 0 && !o.abstained,
    ).length,
    absentAbstained: abs.filter((o) => o.abstained).length,
    findingsReturned: sum(outcomes, "returned"),
    findingsVerified: sum(outcomes, "verified"),
    quoteCheckPassRate: sum(outcomes, "returned")
      ? sum(outcomes, "verified") / sum(outcomes, "returned")
      : null,
    citationPrecision: sum(ans, "verified")
      ? sum(ans, "citedRelevant") / sum(ans, "verified")
      : null,
    tokens: { input: inputTokens, output: outputTokens },
    latencyMs: {
      median: [...outcomes.map((o) => o.ms)].sort((a, b) => a - b)[
        Math.floor(outcomes.length / 2)
      ],
    },
    outcomes,
  };
  await writeFile(
    `${DIR}/answers/${safe}.json`,
    JSON.stringify(summary, null, 2) + "\n",
  );
  console.log(
    `${model}: answered ${summary.answerableAnswered}/${ans.length} answerable, abstained ${summary.absentAbstained}/${abs.length} absent, ` +
      `quote check ${summary.findingsVerified}/${summary.findingsReturned}, citation precision ${summary.citationPrecision?.toFixed(2) ?? "–"}`,
  );
}
