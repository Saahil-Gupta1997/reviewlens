# Decision log

Each entry records the decision, why, what it cost, and the evidence that would reverse it.
Reversibility sets how much analysis a decision deserves: a one-way door earns a week, a
two-way door earns an afternoon.

Status: **Active** · **Superseded** · **Answered**

| ID | Decision | Date | Status | Door |
| --- | --- | --- | --- | --- |
| [DEC-01](#dec-01) | Calculate statistics in code, never from the model | 2026-08 | Active | One-way |
| [DEC-02](#dec-02) | Retrieved examples are never a prevalence denominator | 2026-08 | Active | One-way |
| [DEC-03](#dec-03) | Run semantic retrieval on-device instead of a hosted service | 2026-08 | Superseded by DEC-09 | Two-way |
| [DEC-04](#dec-04) | Ship a 0.30 similarity floor, labelled as uncalibrated | 2026-09 | Answered | Two-way |
| [DEC-05](#dec-05) | The server re-verifies every quote and scope claim from the client | 2026-08 | Active | One-way |
| [DEC-06](#dec-06) | Refuse to serve without a declared identity gateway | 2026-09-12 | Active | Two-way |
| [DEC-07](#dec-07) | Cap datasets at 2,000 reviews; do not build for scale | 2026-09-12 | Active | Two-way |
| [DEC-08](#dec-08) | Label data and measure a baseline before the next retrieval change | 2026-09-12 | Active | Two-way |
| [DEC-09](#dec-09) | Close on-device retrieval as a product feature; keep it as an experiment | 2026-09-12 | Superseded by DEC-13 | Two-way |
| [DEC-10](#dec-10) | Semantic latency requires paired browser timings, or it is not measured | 2026-09-12 | Active | Two-way |
| [DEC-11](#dec-11) | A matched quote never makes a model claim "supported" | 2026-12-18 | Active | Two-way |
| [DEC-12](#dec-12) | Publish the demo as a static, client-side build | 2026-12-18 | Active | Two-way |
| [DEC-13](#dec-13) | Keep on-device retrieval closed: the blocker is indexing cost, not quality | 2026-12-18 | Active | Two-way |

Dates before 2026-09-11 predate the repository: the build happened in a sandbox without
version control and was exported as one commit (see the README).

---

<a id="dec-01"></a>
## DEC-01: Calculate statistics in code, never from the model

Counts, percentages, averages, complaint rankings and comparisons are computed
deterministically over the full scoped set, in every answer mode. A model may select and
quote evidence. It never produces a number.

**Why.** A wrong quotation is visible to the reader. A wrong denominator is not, and it
travels into a roadmap decision. It also means the core product works with no API key.

**Cost.** Natural-language coverage is bounded: the parser handles a defined grammar and asks
for clarification outside it. Users get "please rephrase" where a general LLM would give a
fluent, possibly wrong answer.

**Would reverse it.** A labelled evaluation showing a model computing scoped aggregates over
2,000 reviews with zero denominator errors.

<a id="dec-02"></a>
## DEC-02: Retrieved examples are never a prevalence denominator

Retrieval returns up to 5–8 examples. Ranking and prevalence use the entire scoped set. They
are separate fields in the API response, so a caller cannot conflate them.

**Why.** "Five reviews mention login problems" is the most common way review tooling misleads:
five is the retrieval limit, not the population. Pinned by the test _prevalence counts all
relevant reviews regardless of retrieved example count_.

<a id="dec-03"></a>
## DEC-03: Run semantic retrieval on-device instead of a hosted service

Quantized MiniLM in a browser worker, single-threaded WebAssembly, vectors cached in
IndexedDB, so semantic search costs nothing per request and needs no key.

**Cost.** First-run model download from a public CDN, device memory and storage pressure,
cache eviction, no cross-device sync. Low cost of being wrong, because Basic analysis is a
complete fallback.

**Outcome.** Measured on 2026-09-12 and failed its gate. Superseded by [DEC-09](#dec-09).

<a id="dec-04"></a>
## DEC-04: Ship a 0.30 similarity floor, labelled as uncalibrated

Passages below cosine 0.30 were suppressed. The value was chosen by inspection and documented
everywhere as a heuristic, not a probability. Absent-topic false positives were made a gated
metric so the floor's consequence would be measured even while the floor was unprincipled.

**Answered 2026-09-12.** A sweep of 66 floors from −0.05 to 0.60 found none that clears the
quality bounds: relevant and irrelevant scores overlap, so the problem is ranking, not the
cutoff. See [evaluation](evaluation.md#threshold-sweep).

<a id="dec-05"></a>
## DEC-05: The server re-verifies every quote and scope claim from the client

The browser ranks; the server re-filters candidates to the owned, scoped set, accepts only
exact substrings of owned review text, caps at five and de-duplicates. The client proposes;
the server decides.

**Limit.** This rejects fabricated and out-of-scope text. It does not show that a real quote
is relevant or that it supports a claim. See [DEC-11](#dec-11).

<a id="dec-06"></a>
## DEC-06: Refuse to serve without a declared identity gateway

Tenant isolation depends on `oai-authenticated-user-id`, injected by a gateway in front of
the Worker and unauthenticated at the application layer. This used to be a README warning.
Now, without `IDENTITY_GATEWAY` set, the API returns 503.

**Why.** A risk that depends on a deployer reading the README is not a control, and the
failure (any tenant reading any other tenant's reviews) is severe.

**Limit.** This makes an insecure deployment refuse to start. It does not authenticate the
header. The real fix is a signed session or mTLS between gateway and Worker ([ISS-01](risks.md#issues)).

<a id="dec-07"></a>
## DEC-07: Cap datasets at 2,000 reviews; do not build for scale

Each question loads the full dataset into Worker memory; embeddings are JSON text in D1.
Limits: 2,000 reviews per dataset, 20 datasets per user.

**Why.** At this ceiling it is correct, simple, and has no index to keep in sync.

**Where it breaks.** Memory and latency grow linearly. Around 20,000 reviews per dataset,
replace it with vector storage and an approximate-nearest-neighbour index rather than
extending it.

<a id="dec-08"></a>
## DEC-08: Label data and measure a baseline before the next retrieval change

No further retrieval work starts until a labelled set exists for it, the current approach is
measured on it, and the acceptance bar is written into `eval/thresholds.json`.

**Why.** This release built the feature first and measured afterwards. The labelling could
have been done in week one.

**Followed 2026-12-18.** The [app-reviews study](evaluation.md#the-2026-12-study-real-reviews)
was pre-registered, and every review labelled, before any system ran.

<a id="dec-09"></a>
## DEC-09: Close on-device retrieval as a product feature; keep it as an experiment

**Superseded 2026-12-18 by [DEC-13](#dec-13),** which keeps the feature closed for a different
reason: on real reviews the quality was fine and the cost was not.

q8 and fp32 MiniLM both missed the release gate on the development set. The feature is removed
from the supported workflow. Source, captured data and the standalone harness stay for
inspection. No threshold was relaxed.

**Scope of the conclusion.** This closes *this configuration*: a general-purpose
sentence-similarity model, pure dense retrieval, one global floor. It does not show that
semantic retrieval cannot work here. A retrieval-tuned model, hybrid lexical-plus-dense
ranking or a reranker would each be a new candidate. Under DEC-08, any of them needs a
larger labelled set and a bar agreed before measurement. See
[what the experiment did not test](evaluation.md#what-the-experiment-did-not-test).

<a id="dec-10"></a>
## DEC-10: Semantic latency requires paired browser timings, or it is not measured

An earlier evaluator timed reading saved hit IDs and reported sub-millisecond semantic
latency. That number is withdrawn. Semantic latency now counts only with timing metadata
paired to the exact hit file (SHA-256, browser, scope, per-case duration). Without it, the
latency gate reports NOT_MEASURED and cannot pass.

<a id="dec-11"></a>
## DEC-11: A matched quote never makes a model claim "supported"

The OpenAI path labelled an answer `supported` whenever one model quote of 10+ characters
matched source text. That shows the quote exists, not that it supports the claim. A real
"Login fails every morning" quote paired with "customers are delighted with login" passed.

AI findings now carry the status `interpreted` ("quotes verified · claims not checked").
`supported` is reserved for results produced or matched entirely by code.

**Why.** It is the same root cause as the [rating defect](postmortems.md#pm-1): confidence
derived from the code path, not from what was verified. Pinned by _a verified quote never
makes a model claim 'supported'_, which fails on the previous code.

**Would reverse it.** A claim-support check (entailment or a calibrated LLM judge) with a
measured error rate on a labelled set.

<a id="dec-12"></a>
## DEC-12: Publish the demo as a static, client-side build

Readers could not try the product: the hosted workspace is private, and a public multi-tenant
deployment is blocked by [ISS-01](risks.md#issues). Basic analysis is deterministic and needs
no secrets, so it runs entirely in the browser on a static host. The demo stores datasets in
the visitor's own browser, so there is no server, no tenancy and no shared data to protect.

**Cost.** The static demo has no OpenAI mode and no server-side history. It uses the same
analytics code as the server (`lib/reviewlens/`), so answers match; the API adapter is
separate code with its own tests.

<a id="dec-13"></a>
## DEC-13: Keep on-device retrieval closed: the blocker is indexing cost, not quality

DEC-09 closed on-device retrieval because MiniLM missed a quality bar on 24 fictional reviews.
A [pre-registered study](evaluation.md#the-2026-12-study-real-reviews) on 1,560 real reviews
retested it with two retrieval-tuned models, hybrids with BM25 and a reranker. Every system
beat the shipped keyword retriever on nDCG@10, the best by +0.27 (95% CI +0.20 to +0.35). None
met the cost bound: indexing 2,000 reviews took 79–153 s in a single-threaded browser against a
60 s bound. The pre-registered rule tests only a candidate that meets the cost bound, so none
was tested, and no bound was moved.

**Why keep the 60 s bound.** A user who imports reviews and waits two and a half minutes before
the first answer has a worse product than one using keyword search, which answers at once.
The bound was set before measurement for that reason; relaxing it after seeing the results
would make the bar meaningless.

**Cost.** Better ranking is left unused. The measured gap is large enough to be worth a cheaper
route to it.

**Labels.** Checked by a blind audit of 100 reviews: κ 0.86, above the pre-set 0.60 floor
([labelling record](../eval/app-reviews/LABELLING.md#agreement-check)).

**Would reverse it.** A configuration that indexes 2,000 reviews within 60 s on the same class
of machine, for example multi-threaded WebAssembly, WebGPU, or indexing in the background with
the index kept between visits, measured under the same bar.
