# Evaluation

**Summary.** On-device semantic search was cut in 2026-09 for poor quality, on a test that
couldn't carry that conclusion: 24 fictional reviews and questions written to defeat keyword
search. A pre-registered study on 1,560 real app reviews reverses the reason but not the
decision. Every in-browser retriever beat the keyword search then shipped, by up to +0.27 nDCG@10,
but none can index 2,000 reviews within the 60-second bound, so the cut stands on cost
([DEC-13](decisions.md#dec-13)). The study also found two things worth more than the feature,
and both are now shipped ([DEC-14](decisions.md#dec-14)):

- **BM25 was a free upgrade.** No download, sub-millisecond queries, and +0.15 nDCG@10 over the
  old retriever (95% CI +0.08 to +0.23). As shipped, with the product's existing rules on top,
  it measures +0.18 (+0.11 to +0.27).
- **Basic mode over-claimed.** It labelled 6 of 8 off-topic questions `supported`. Now all 8
  are `limited` ([PM-4](postmortems.md#pm-4)).

**The complaint rules were rewritten and still miss their bar.** A check on the same reviews found
that they caught 22% of labelled complaints and put the wrong one first. The new rules were tested
once on an app they had never seen: 65% caught and 66% of flags correct, against a bar of 70% for
both. Complaint counts are now always marked "limited"
([below](#the-rewritten-rules-on-an-unseen-app)).

The labels hold up: on a 100-review blind audit, the author and Claude agree with κ 0.86
(95% CI 0.82–0.90). Faithfulness of AI answers has not been measured
([below](#the-ai-answer-path)).

## The 2026-12 study: real reviews

Method in the [pre-registration](../eval/app-reviews/PREREGISTRATION.md), committed before any
review was labelled or any system ran. Labelling and deviations in the
[labelling record](../eval/app-reviews/LABELLING.md). Every number below comes from the
generated [report](../eval/app-reviews/REPORT.md).

| | |
| --- | --- |
| Corpus | All 1,560 Google Play reviews of the open-source K-9 Mail app in `sealuzh/app_reviews` (2016), pinned by hash. Review text isn't committed: the dataset states no licence |
| Questions | 73 ordinary product questions, written by Claude before any review was labelled. 65 have relevant reviews; 8 ask about topics absent from the corpus. Seeded split: 21 dev, 52 test |
| Labels | Every review tagged against a frozen 25-topic codebook, so all systems are scored against the same complete relevance set. Labelled by Claude, then checked by the author blind on 100 reviews outside the codebook's own sample: κ 0.86 (95% CI 0.82–0.90) against a pre-set floor of 0.60 ([details](../eval/app-reviews/LABELLING.md#agreement-check)) |
| Systems | The keyword retriever shipped at the time ("old keyword" below); BM25; three in-browser embedding models, including the MiniLM model cut in 2026-09; each model fused with BM25; a cross-encoder reranker on the best hybrid |
| Bar | Written before any system ran, all four required on test. **B1** nDCG@10 at least +0.05 over the old keyword retriever, interval above 0. **B2** P@5 not below it. **B3** abstains on ≥ 80% of absent-topic questions while answering ≥ 90% of the rest. **B4** ≤ 60 MB download, 2,000 reviews indexed in ≤ 60 s, query p95 ≤ 300 ms |
| Costs | Headless Chrome 159 on a Ryzen 7 6800H laptop, single-threaded WebAssembly, one review per call: how the app runs the model |

### Results (test: 46 questions with answers, 6 without)

| System | nDCG@10 (95% CI) | Δ vs old keyword (95% CI) | P@5 | Absent abstained · answerable answered | Download | Index 2,000 | Query p95 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Old keyword | 0.413 (0.331–0.495) | – | 0.409 | 0/6 · 46/46 | 0 | – | in-process |
| BM25 | 0.564 (0.472–0.655) | +0.151 (0.079–0.230) | 0.552 | 4/6 · 46/46 | 0 | – | 0.3 ms |
| MiniLM-L6 (cut in 2026-09) | 0.595 (0.506–0.679) | +0.182 (0.096–0.276) | 0.591 | 6/6 · 23/46 | 23.7 MB | 79 s | 22 ms |
| bge-small-en-v1.5 | 0.663 (0.583–0.739) | +0.250 (0.163–0.342) | 0.648 | 6/6 · 37/46 | 34.7 MB | 153 s | 51 ms |
| BM25 + bge-small | 0.654 (0.567–0.738) | +0.242 (0.173–0.317) | 0.635 | 4/6 · 46/46 | 34.7 MB | 153 s | 51 ms |
| BM25 + bge-small + reranker | 0.687 (0.606–0.766) | +0.274 (0.199–0.352) | 0.683 | 6/6 · 30/46 | 58.6 MB | 153 s | 9,771 ms |
| _Shipped now: BM25 + product rules ([DEC-14](decisions.md#dec-14))_ | _0.597 (0.502–0.690)_ | _+0.184 (0.106–0.267)_ | _0.574_ | _1/6 · 46/46_ | _0_ | _–_ | _in-process_ |
| **Bar** | | ≥ +0.05, CI > 0 | ≥ 0.409 | ≥ 5/6 · ≥ 42/46 | ≤ 60 MB | ≤ 60 s | ≤ 300 ms |

The other three systems (arctic-embed-xs, alone and fused; MiniLM fused) are in the
[report](../eval/app-reviews/REPORT.md). The shipped row, in italics, was measured after
DEC-14 was taken and is not part of the pre-registered comparison. "Old keyword" is the
retriever at pre-registration, rebuilt from git for every run. Downloads exclude the 22.5 MB model runtime, which
any on-device model needs once.

**Decision: the cut stands** ([DEC-13](decisions.md#dec-13)). The pre-registered rule picks
one candidate, the best on dev among systems that meet B4. None does, so none was tested
against the quality bounds, and no bound was moved.

### What the results show

1. **The 2026-09 cut used the wrong evidence.** The MiniLM model that was cut beats the
   old keyword retriever by +0.18 here, with an interval well above zero. On real reviews and
   ordinary questions its quality was never the blocker.
2. **The cost is indexing, not search.** Searches take 22–51 ms. Indexing is the problem: the
   app embeds one review at a time on one thread, about 40 ms per review for MiniLM and 76 ms
   for bge-small. Batching 16 reviews per call was slower in a smoke test (21.6 s against
   8.9 s for 200 reviews), so the obvious fix doesn't help. Multi-threading, WebGPU, or
   indexing in the background and keeping the index between visits might. None was tested;
   each would be a new candidate under a bar set first. A slower phone would make this worse.
3. **No score threshold makes abstention work.** Thresholds set on dev transfer badly. The
   pure embedding systems abstain on every absent-topic question but also refuse 9–23 of the
   46 answerable ones. BM25 and the hybrids answer everything, including 2 of the 6
   absent-topic questions. Absent and answerable scores overlap: for bge-small, the absent
   questions' top scores run 0.60–0.67 while a tenth of answerable questions score below
   0.66. The [2026-09 threshold sweep](#threshold-sweep) found the same. Abstention needs a
   different mechanism, such as checking that the question's topic occurs in the corpus at
   all.
4. **The reranker helps ranking but can't run in a browser at this size:** +0.03 nDCG@10 over
   its hybrid, at 9.8 s per query (p95).
5. **BM25 was a free improvement.** No download, under a millisecond, and +0.15 nDCG@10 and
   +0.14 P@5 over the old keyword retriever. It was a pre-registered baseline, not a candidate, so
   switching to it was a separate decision ([DEC-14](decisions.md#dec-14)), taken with the CI
   gate re-pinned and the costs recorded. It wins on questions that name a theme as well as on
   those that don't.
6. **Embeddings help most where the words differ** (descriptive; the groups are small). On the
   16 test questions whose words overlap least with their relevant reviews, BM25 scores 0.39
   and bge-small 0.64. On the 14 with the most overlap, 0.67 and 0.75. That is the direction
   the original feature assumed.

### The basic answer path, before and after DEC-14

The retriever is one part of the basic answer. The study also recorded what the whole answer
path (`answerQuestion`) returns for every question, [before](../eval/app-reviews/runs/basic-answers-before.json)
and [after](../eval/app-reviews/runs/basic-answers.json) the fix:

| Questions | Before | After |
| --- | --- | --- |
| 46 answerable (test) | 44 `supported`, 2 `clarify` | 10 `supported`, 36 `limited` |
| 8 off-topic (dev and test) | 6 `supported`, 1 `limited`, 1 `clarify` | 8 `limited` |

Before, asked _"Do users like the cryptocurrency wallet?"_ of an email app, it returned eight
reviews and called the answer `supported`. With no taxonomy theme named, three reviews sharing
any word, such as "users", counted as support. That was the root cause of
[PM-1](postmortems.md#pm-1) and [PM-3](postmortems.md#pm-3) a third time
([PM-4](postmortems.md#pm-4)). Now `supported` needs three cited reviews classified under a
theme the question names. 35 of the 46 answerable questions name no theme, so their evidence
is shown as `limited`: on topic or not, nothing has checked it. Separately, 3 of the 65
answerable questions had gone to `clarify` because "change" or "compare" triggered the
comparison route; they now get evidence.

### What this study can't show

- **Other products.** One app, one store, one year, English only.
- **Unbiased questions.** Claude wrote the codebook, then the questions, then the labels. The
  blind audit checks the labels, not whether these are the questions a product manager would ask.
- **Detail-level relevance.** A review on the right topic but the wrong detail still counts.
- **Labels independent of the codebook.** Both labellers used the same topic definitions, so
  κ measures how consistently they are applied, not whether they are the right topics.
- **Costs on other devices.** One laptop was measured.

## Theme rules on real reviews

**The old rules didn't hold up.** The theme rules (`classifyAspects`) decide every complaint count and
the ranking. The study above tested search, not these rules, so on 2026-12-19 the version then
shipped, rules-v2, was checked against the same labels. This check is exploratory, not pre-registered. The mapping from product themes to
label topics was committed (b9ea97b) before the first run.

| Theme | Complaints by the labels | Flagged by the rules | Both | Caught | Flags correct |
| --- | --- | --- | --- | --- | --- |
| Connectivity & sync | 202 | 44 | 32 | 16% | 73% |
| Crashes & reliability | 106 | 89 | 27 | 25% | 30% |
| Ease of use | 91 | 12 | 7 | 8% | 58% |
| Battery | 67 | 17 | 17 | 25% | 100% |
| Login | 65 | 26 | 24 | 37% | 92% |
| Speed | 64 | 33 | 26 | 41% | 79% |
| **All six** | **595** | **221** | **133** | **22%** | **60%** |

- The rules recognised a theme in 32% of reviews; the labels give a topic to 87%.
- Asked for the most common complaint, the app answered "Crashes & reliability", 89 of 1,560, and
  marked it `supported` ("Evidence available" on screen). By the labels, sync has nearly twice as many complaints as crashes and
  reliability together.
- **Why they missed.** The rules matched whole words, so "crash" didn't match "crashes" and "sync"
  didn't match "syncing". Several of this app's main complaints (updates, messages, notifications)
  had no theme at all.

**Limits.** One app. Labels by Claude, with a blind audit at κ 0.86. Part of the low score for
Crashes & reliability is a difference in definition: the rules count any "bug" or "error", while the
labels file those under the feature that broke. The misses don't have that excuse.

Data: [theme-rules.json](../eval/app-reviews/theme-rules.json).

### The rewritten rules on an unseen app

**Result: not passed.** The [test plan](../eval/theme-rules/PREREGISTRATION.md) fixed the bar before
any rule changed. Rules-v3 was then written on other apps and frozen, and the freeze commit's own
hash picked the test app: SMS Backup+, 600 reviews. Claude labelled them from text alone and
committed the labels before the rules ran on them, once.

| On 598 English reviews | Bar | Old rules | New rules (95% CI) | |
| --- | --- | --- | --- | --- |
| Labelled complaints caught | ≥ 70% | 7% | **65%** (61–69) | Missed |
| Flagged complaints that are correct | ≥ 70% | 70%, on very few flags | **66%** (62–71) | Missed |
| Top complaint right | Yes | Yes | Yes | Met |

- **It was close, but not bad luck.** The interval for complaints caught stops below 70%. Four
  rehearsals on 12 other unseen apps had caught 51%, 58%, 65% and 63%, so gains had stopped.
  The forecast written before the app was drawn said 64% and 71%.
- **What works.** Crashes & reliability, the largest theme: 78% caught, 83% correct. The top complaint
  was right, or within 10% of it, in all five tests.
- **What doesn't.** Requests for missing features (45% caught) are phrased in too many ways for a
  word list. Devices and Android versions (43% correct) are often mentioned in passing, as in "my new
  phone", without being the problem.
- **One dominant topic didn't cause this.** Without the backup-and-restore theme the result is
  66% and 66%.
- **A trained model didn't beat the rules.** Afterwards, as an exploration, a small model was trained
  on the labels from every other app. It caught 46% of complaints at the setting where 70% of its
  flags were right ([script](../eval/theme-rules/explore-model.mjs)).

**A signal that looked safe wasn't.** The first fix let a ranking keep the top label when the rules
found a complaint in at least 70% of 1–2 star reviews. On the test app they found one in 95%, so the
ranking would have read "Evidence available" with a third of its flags wrong. Finding *a* complaint
isn't finding the *right* one. Complaint counts are now "limited" whatever the dataset, with the
measured accuracy beside them ([DEC-15](decisions.md#dec-15)).

**Limits.** One app. Claude wrote the rules and the labels, and nobody has audited these labels. The
plan was amended before the freeze: the first draw had named its apps while the rules were still
being written, so it was withdrawn. Both facts are in the plan.

Data: [scores](../eval/theme-rules/results-first.json),
[rehearsals](../eval/theme-rules/rehearsals.json),
[labelling notes](../eval/theme-rules/labelling-notes.md). The review text isn't published, because
the dataset's licence isn't stated.

## The AI answer path

**Not measured.** Whether AI claims are supported by the quotes they cite is unknown. The run was
prepared, then left out of this round on 2026-12-19, so AI findings keep the label "quotes
verified · claims not checked" ([DEC-11](decisions.md#dec-11), [ISS-04](risks.md#issues)).

What exists is [`scripts/eval-answers.mjs`](../scripts/eval-answers.mjs), tested only with stub
embeddings and a stub model. It sends the 52 test questions through the server's own prompt and
quote check (`lib/reviewlens/rag.ts`), over evidence retrieved the way AI mode retrieves it. It
records how often a model answers and abstains, how many quotes pass the check, and whether the
cited reviews are relevant by the labels. It doesn't judge whether a quote supports its claim;
that needs a separate pass over the saved answers, with a sample checked by hand. It needs an
OpenAI key or a local OpenAI-compatible model.

One deadline doesn't wait for that run: OpenAI shuts down the default model, `gpt-4.1-mini`, on
2027-01-14 ([RSK-09](risks.md#open-risks)).

## The 2026-09 experiment (superseded)

The first evaluation, kept because the decision log and postmortems cite it. Its conclusion is
replaced by the study above.

### What is measured, and on what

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

### Metrics

| Metric | Definition |
| --- | --- |
| Recall@5 | Relevant reviews in the top five ÷ all relevant reviews; mean over relevant-topic questions |
| Precision (key `precision_at_5`) | Relevant hits ÷ results returned (up to five); mean over relevant-topic questions. Not fixed-denominator precision@5 |
| MRR | Reciprocal rank of the first relevant hit; mean over relevant-topic questions |
| Absent-topic false positives | Absent-topic questions returning anything ÷ absent-topic questions. With two questions this can only be 0, 0.5 or 1 |
| Latency | Lexical: in-process. Semantic: paired browser worker round-trips ([DEC-10](decisions.md#dec-10)), excluding model download and indexing |

### Results (development split)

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

#### Per case (q8)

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

#### Threshold sweep

None of 66 floors from −0.05 to 0.60 clears the quality bounds
([report](../eval/reports/threshold-sweep.md)). Relevant and irrelevant scores overlap, so no
global cutoff fixes the ranking.

#### Precision experiment

Changing only q8 → fp32 (same model revision, preprocessing, labels and ranking) did not help:
recall 0.200, precision 0.300, one absent-topic false positive. Model load took 7.8 s for q8
and 34.5 s for fp32 in single uncontrolled runs. The pre-recorded stopping rule (cut the
feature if fp32 recall stays below 0.50) was applied.

### What the experiment did not test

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
before measurement, then candidates. [The 2026-12 study](#the-2026-12-study-real-reviews)
did exactly that and tested all four.

### What would make the numbers trustworthy

What this list asked for in 2026-09, and where it stands:

- **A second, independent labeller, with agreement reported.** Done: a blind audit of 100
  reviews, κ 0.86.
- **A larger, realistic corpus and question set.** Done: 1,560 real reviews, 73 questions.
- **Confidence intervals in the generated reports.** Done: every metric in the
  [report](../eval/app-reviews/REPORT.md) has a bootstrap interval.
- **A browser-capable CI job that loads the model runtime.** Not done.
  `scripts/eval-dense.mjs` now loads it in headless Chrome, but nothing runs it in CI, which is
  how the [load defect](postmortems.md#pm-2) survived ([ISS-09](risks.md#issues)).

## Gates

| Gate | Runs | Bounds | Purpose |
| --- | --- | --- | --- |
| Regression | Every CI run (`npm run eval`) | recall ≥ 0.12, precision ≥ 0.29, absent FP ≤ 0.30, p95 ≤ 250 ms | Tripwire pinned at the shipped retriever on the 24-review fixture; re-pinned for BM25 by [DEC-14](decisions.md#dec-14). Passing means "not worse", not "good". Moving it to real reviews is [ISS-11](risks.md#issues) |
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

## Also verified, separately

- **24 in-app acceptance cases** (Quality tab, `lib/reviewlens/evaluate.ts`): routing, exact
  calculations, scope, abstention, ingestion. Synthetic, written from the requirements.
- **OpenAI path:** quote verification, budget enforcement and token accounting are tested
  against a simulated provider. Generated-answer faithfulness has **not** been measured against
  a live model ([above](#the-ai-answer-path)). That is why AI answers are labelled
  [`interpreted`](decisions.md#dec-11), not `supported`.

## Reproduce

The 2026-12 study. Downloads are pinned and hash-checked; nothing needs a key.

```bash
node scripts/eval-fetch.mjs       # dataset, models and runtime into .cache/ (about 140 MB)
node scripts/eval-corpus.mjs      # builds the corpus; checks its fingerprint
node scripts/eval-lexical.mjs     # old and shipped retrievers, BM25, basic answer path before/after
node scripts/eval-dense.mjs       # embedding, hybrid and reranker runs in headless Chrome (about 40 min)
node scripts/eval-score.mjs       # scores the committed runs into results.json and REPORT.md
node scripts/eval-agreement.mjs   # label agreement, once labels-author.tsv exists
node scripts/eval-themes.mjs      # the old theme rules against the labels
node eval/theme-rules/sample.mjs first   # the unseen app's reviews, into .cache/
node eval/theme-rules/score.mjs first    # old and new rules against its labels
node scripts/unit-economics.mjs   # estimated running cost; calls no provider
```

`eval-score.mjs` needs only the committed runs, so anyone can re-score without a browser.

The 2026-09 experiment:

```bash
npm run eval                                    # lexical regression gate (CI)
npm run eval -- --hits eval/captured-hits.json --timings eval/captured-hits.meta.json   # q8: exits non-zero
npm run eval -- --hits eval/captured-hits-fp32.json                                     # fp32: exits non-zero
node scripts/threshold-sweep.mjs                # 66-floor sweep
```

To capture new on-device hits, serve `scripts/device-harness/` (`node scripts/device-harness/serve.mjs`)
and open it in a browser. It runs the shipped worker unmodified.
