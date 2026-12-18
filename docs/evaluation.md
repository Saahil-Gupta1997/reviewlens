# Evaluation

**Summary.** On-device semantic retrieval was given a bar before it was measured, missed it on
three of four bounds, and was cut ([DEC-09](decisions.md#dec-09)). The failure is clear even
on a small sample: the upper end of semantic recall's confidence interval is below the bar.
The comparison with keyword search is not: on this data the two cannot be told apart.
The experiment also left the standard alternatives untested, so it closes one configuration,
not the question.

## What is measured, and on what

| | |
| --- | --- |
| Corpus | 24 fictional SaaS reviews ([`examples/validation/`](../examples/validation/ReviewLens_Validation_Reviews.json)) |
| Questions | 14: seven development, seven holdout. Development = five with relevant reviews, two absent-topic |
| Labels | One annotator (me), who also wrote the questions. No inter-annotator agreement |
| Question design | Chosen to **separate retrieval mechanisms, not to be representative**. Four of the five relevant development questions share no vocabulary with their answers by design (for example _"Which customers are locked out of their accounts?"_ against reviews that say "Login is broken"). The fifth tests sentiment discrimination |

That design choice matters for reading the baseline. Keyword search scoring recall@5 = 0.20
shows the questions do what they were built to do. It does **not** show how often real users
phrase questions without the reviews' vocabulary. That frequency is the number that would
justify a semantic feature, and it has not been measured.

## Metrics

| Metric | Definition |
| --- | --- |
| Recall@5 | Relevant reviews in the top five ÷ all relevant reviews; mean over relevant-topic questions |
| Precision (key `precision_at_5`) | Relevant hits ÷ results returned (up to five); mean over relevant-topic questions. Not fixed-denominator precision@5 |
| MRR | Reciprocal rank of the first relevant hit; mean over relevant-topic questions |
| Absent-topic false positives | Absent-topic questions returning anything ÷ absent-topic questions. With two questions this can only be 0, 0.5 or 1 |
| Latency | Lexical: in-process. Semantic: paired browser worker round-trips ([DEC-10](decisions.md#dec-10)), excluding model download and indexing |

## Gates

| Gate | Runs | Bounds | Purpose |
| --- | --- | --- | --- |
| Regression | Every CI run (`npm run eval`) | recall ≥ 0.19, precision ≥ 0.17, absent FP ≤ 0.30, p95 ≤ 250 ms | Tripwire pinned at the lexical baseline. Passing means "not worse", not "good" |
| Semantic release | When captured hits are supplied (`--hits`) | recall ≥ 0.70, precision ≥ 0.50, absent FP ≤ 0.25, p95 ≤ 1,500 ms | The bar for shipping semantic retrieval default-on |
| Holdout | Release candidates only (`--holdout --confirm`) | Same as the candidate's gate | Measured once per candidate; every run is appended to `eval/holdout-runs.log` |

Rules: bounds are written before the thing is measured, and changing one needs a dated entry
in the [decision log](decisions.md). The semantic bounds were recorded after the feature was
built but before any captured result, and have not changed. No holdout run has been recorded,
because no candidate has passed development. The log shows what this harness ran; it cannot
prove nobody looked at public holdout labels some other way.

The gates are wired into CI with the rest of `npm run verify`: types, lint, the automated test
suite, production build and smoke test. Test coverage percentage, bundle size and load are
deliberately not gated: no budget has been agreed for them, and a gate would imply a claim the
product does not make.

## Results (development split)

| Retriever | Recall@5 | Precision | MRR | Absent FP | p95 |
| --- | --- | --- | --- | --- | --- |
| Lexical (shipped) | 0.200 | 0.180 | 0.400 | 0/2 | ~13 ms (in-process) |
| MiniLM q8, on-device | 0.267 | 0.320 | 0.400 | 1/2 | 38 ms (7 browser queries) |
| MiniLM fp32, on-device | 0.200 | 0.300 | 0.400 | 1/2 | not measured |
| **Release bar** | ≥ 0.70 | ≥ 0.50 | n/a | ≤ 0.25 | ≤ 1,500 ms |

Conditions: Chrome 152, Windows 11, `Xenova/all-MiniLM-L6-v2` at revision `751bff3`,
Transformers.js 3.8.1, WASM single-threaded, mean pooling, normalized 384-dimension vectors,
0.30 similarity floor. First-run indexing of 24 reviews took 11.2 s including the model
download. Generated reports: [q8](../eval/reports/semantic-q8.md),
[fp32](../eval/reports/semantic-fp32.md).

**How much these numbers can carry.** Bootstrapping over the five questions (20,000
resamples) gives:

- **Semantic recall: 95% interval 0.00–0.67.** Its upper end is below the 0.70 bar, so the
  gate failure holds up despite the small sample.
- **Semantic minus lexical recall: −0.20 to +0.40.** The interval includes zero. On this data,
  "semantic beats lexical" is not established.

### Per case (q8)

| Case | Question | Result |
| --- | --- | --- |
| D1 | "Which customers are locked out of their accounts?" | Recall 0. Returned three customer-support reviews; all five login-failure reviews ranked below them |
| D2 | "Does anything take a long time to appear on screen?" | Recall 1.00, precision 0.60 |
| D3 | "Is anyone struggling to get assistance from the team?" | Recall 0, but both correct reviews ranked #1 and #2 and were cut by the 0.30 floor |
| D4 | "Who is happy with signing in?" | Recall 0.33, precision 1.00 |
| D5 | "Can people get their information out of the product?" | Recall 0. Correct reviews ranked #3 and #8 |
| D6 | Battery life (absent) | Correct: returned nothing |
| D7 | Delivery or shipping (absent) | False positive: "The price is acceptable. I have no other comments." |

D1 was the case the feature existed for, and the ranking was wrong rather than the cutoff.
"Customer support was unhelpful" outscored "Login is broken. I cannot access my workspace."
One plausible reading is that the shared word "customers" dominated. That is a known weakness
of general-purpose sentence embeddings used for question-to-passage search.

### Threshold sweep

None of 66 floors from −0.05 to 0.60 clears the quality bounds
([report](../eval/reports/threshold-sweep.md)). Relevant and irrelevant scores overlap, so no
global cutoff fixes the ranking.

### Precision experiment

Changing only q8 → fp32 (same model revision, preprocessing, labels and ranking) did not help:
recall 0.200, precision 0.300, one absent-topic false positive. Model load took 7.8 s for q8
and 34.5 s for fp32 in single uncontrolled runs. The pre-recorded stopping rule (cut the
feature if fp32 recall stays below 0.50) was applied.

## What the experiment did not test

In hindsight, the follow-up experiment was the lowest-value one available. Quantization
precision rarely changes ranking order, and it didn't here. The alternatives most likely to
move the result were never tried:

1. **A retrieval-tuned embedding model.** `all-MiniLM-L6-v2` is a general-purpose
   sentence-similarity model. Small models trained for question-to-passage search
   (`multi-qa-MiniLM-L6-cos-v1`, `bge-small-en-v1.5`, `e5-small-v2`) are a similar size and run
   in the same runtime.
2. **Hybrid ranking.** Lexical and dense rankings fused, for example with reciprocal-rank
   fusion. Lexical had zero absent-topic false positives; dense had better recall on D2. The
   two fail differently.
3. **A reranker** over the top candidates.
4. **A representative question set.** The current one measures the hardest case only.

The conclusion is therefore narrow: this configuration fails this bar on this data. Reopening
it follows [DEC-08](decisions.md#dec-08): a larger labelled set first, then a bar agreed
before measurement, then candidates.

## What would make the numbers trustworthy

- A second, independent annotator; resolve disagreements (the "locked out" label for
  VAL-016 is debatable) and report agreement.
- A larger, realistic corpus and question set, so one question no longer moves recall by 0.20.
  With two absent-topic questions, a single error is a 50% false-positive rate.
- Confidence intervals in the generated reports, not only in this document.
- A browser-capable CI job that loads the model runtime. No existing test executes it, which
  is how the [load defect](postmortems.md#pm-2) survived.

## Also verified, separately

- **24 in-app acceptance cases** (Quality tab, `lib/reviewlens/evaluate.ts`): routing, exact
  calculations, scope, abstention, ingestion. Synthetic, written from the requirements.
- **OpenAI path:** quote verification, budget enforcement and token accounting are tested
  against a simulated provider. Generated-answer faithfulness has **not** been measured against
  a live model. That is why AI answers are labelled
  [`interpreted`](decisions.md#dec-11), not `supported`.

## Reproduce

```bash
npm run eval                                    # lexical regression gate (CI)
npm run eval -- --hits eval/captured-hits.json --timings eval/captured-hits.meta.json   # q8: exits non-zero
npm run eval -- --hits eval/captured-hits-fp32.json                                     # fp32: exits non-zero
node scripts/threshold-sweep.mjs                # 66-floor sweep
```

To capture new on-device hits, serve `scripts/device-harness/` (`node scripts/device-harness/serve.mjs`)
and open it in a browser. It runs the shipped worker unmodified.
