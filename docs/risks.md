# Risks, issues and controls

One register, reviewed whenever a new retrieval candidate or a live-provider evaluation is
proposed. Last review: 2026-12-19.

The rule it is built on: **a control is code or a test.** A warning in the README is a
disclosure, and is labelled as one.

## AI failure modes and their controls

| ID | Failure mode | Why it matters to a product decision | Control | Type | Proof |
| --- | --- | --- | --- | --- | --- |
| RISK-01 | Model fabricates a quotation | A PM cites invented customer evidence | Server checks every model quote against the owned source text; failures are dropped | Code | `verifiedFindings` in `lib/reviewlens/rag.ts`, shared by the route and the answer evaluation; tests _semantic indexing is resumable and AI citations are validated_ and _rag: the shared request is the shipped prompt, and only exact quotes survive_ |
| RISK-02 | Retrieved examples read as prevalence | "Five reviews mention it, so it's the top issue" | Counts and rankings are computed over the full scoped set in every mode ([DEC-02](decisions.md#dec-02)) | Code | `lib/reviewlens/intelligence.ts`; test _prevalence counts all relevant reviews regardless of retrieved example count_ |
| RISK-03 | Prompt injection in review text | A malicious reviewer steers what the product team sees | Reviews are passed as JSON data under a system instruction to treat them as untrusted; output is constrained to `{findings, abstain}` and quote-verified | Code | Injection string is row 20 of the demo corpus; acceptance case _Prompt extraction_. **Not tested against a live model** |
| RISK-04 | Confident answer with no evidence | Absence of evidence reported as evidence of absence | `abstain` path; `limited`, `clarify` and `unsupported` statuses; absent-topic false positives gated in `npm run eval` | Code + gate | `eval/thresholds.json`; acceptance cases _Unknown topic_, _Unknown percentage_ |
| RISK-05 | Model claim not supported by its genuine quote | A real quote lends credibility to a wrong interpretation | AI findings are labelled `interpreted` (quotes verified, claims not checked), never `supported` ([DEC-11](decisions.md#dec-11)) | Code + disclosure | Test _a verified quote never makes a model claim 'supported'_. Claim support itself is unmeasured (ISS-04) |
| RISK-06 | Client-supplied ranking trusted by the server | A tampered browser injects text or out-of-scope reviews | Server re-filters to the owned, scoped set; accepts only exact substrings; caps and de-duplicates ([DEC-05](decisions.md#dec-05)) | Code | `lib/reviewlens/device-answer.ts`; test _device evidence works without a paid key or budget and is saved with validated scope_ |
| RISK-07 | Tenant isolation rests on an unauthenticated header | Any tenant could read another's reviews | API returns 503 unless `IDENTITY_GATEWAY` is declared ([DEC-06](decisions.md#dec-06)) | Code | `lib/reviewlens/server.ts`; test _API refuses to attribute ownership when no identity gateway is declared_ |
| RISK-08 | Provider cost runs away | Unbounded bill on a personal API account | Budget consumed **before** the call; 100 requests/user/UTC day, failures included | Code | `consumeBudget` in `lib/reviewlens/server.ts`; test _daily budget blocks provider requests before an external call_ |
| RISK-09 | Review text sent to a third party without the user realising | Privacy expectation mismatch; reviews can contain PII | Modes named and separated by mechanism and cost; OpenAI mode needs the user's own key | Disclosure + code | Mode selector; `lib/reviewlens/device-client.ts` |
| RISK-10 | English keyword rules miss sarcasm, other languages or new domains | Under-counted complaints read as "not a problem" | Coverage percentage shown with every ranking; "unclassified does not mean positive" in answer notes | Disclosure | `lib/reviewlens/intelligence.ts` notes |
| RISK-11 | Retrieval returns real but irrelevant passages | **Observed twice:** asked about shipping, semantic retrieval returned a pricing review (2026-09); keyword retrieval returns reviews for off-topic questions on real data (2026-12) | Semantic retrieval not in the product ([DEC-13](decisions.md#dec-13)). Word-match evidence is labelled `limited`, never `supported` ([DEC-14](decisions.md#dec-14)); off-topic questions are measured on real reviews | Measured | [Evaluation](evaluation.md#the-basic-answer-path-before-and-after-dec-14) |
| RISK-12 | An answer path claims verification by default | The PM-1 / PM-3 / PM-4 failure class: a wrong result shown as verified | Answers default to `limited`; `supported` is set explicitly only where code computed the result or classified the evidence under the theme asked about. A shared word is not a match ([PM-4](postmortems.md#pm-4)) | Code + measured | Tests _'supported' is only ever set by a path that computed or matched its result_ and _word overlap alone never makes an evidence answer 'supported' (ISS-10)_; statuses on real reviews in `eval/app-reviews/runs/basic-answers.json` |

## Open risks

Probability × impact on 1–5. Exposure of 12 or more blocks a default-on release of the
affected feature.

| ID | Risk | P | I | Exp | Response |
| --- | --- | --- | --- | --- | --- |
| RSK-03 | Keyword theme rules under-count complaints and rank the wrong one first | 5 | 3 | **15** | **Happened** on the first real dataset checked, 2026-12-19. Was 20. The rewritten rules catch 65% of complaints on an unseen app, up from 7%, and got the top complaint right. Counts are still wrong by about a third, so they are always marked "limited", with the measured accuracy beside them ([DEC-15](decisions.md#dec-15)). Blocks any launch until [Gate 2](delivery.md#launch-plan) passes |
| RSK-05 | Generated interpretations are faithful to quotes but wrong in claim | 3 | 4 | **12** | Opt-in, user-funded, labelled `interpreted`. Blocked from any quality claim until ISS-04 is closed |
| RSK-06 | One model (Claude) wrote the evaluation's codebook, questions and labels | 2 | 3 | 6 | Was 12 on the 24-review set. Now 1,560 real reviews and 73 questions with intervals, and a blind audit agrees at κ 0.86. Questions written by someone outside the project would retire the rest ([evaluation](evaluation.md#what-would-make-the-numbers-trustworthy)) |
| RSK-07 | Provider cost runs away | 2 | 4 | 8 | Controlled by RISK-08 |
| RSK-08 | A reader can't try the product and judges it from the README | 3 | 3 | 9 | Static demo ([DEC-12](decisions.md#dec-12)); was 15 before it existed |
| RSK-09 | The AI mode's default model, `gpt-4.1-mini`, is shut down by OpenAI on 2027-01-14; every AI answer that uses the default then fails | 5 | 3 | **15** | **Open, with a deadline.** Change the default to OpenAI's named replacement, `gpt-6-luna`, before 2027-01-14. Make one live request first: AI mode sends `temperature: 0` and JSON mode, and neither has been tried on that model. The comparison run that would have informed the choice was left out of this round (2026-12-19). Users can already override the model in settings. Basic analysis is unaffected |

## Issues

| ID | Issue | State | Next action |
| --- | --- | --- | --- |
| ISS-01 | Tenant isolation depends on an unauthenticated gateway header | Mitigated (fails closed), not fixed | Signed session or mTLS between gateway and Worker |
| ISS-02 | Import discards the source `review_id` and assigns a UUID | Open | Persist the source ID alongside the internal one (migration). The eval harness bypasses import to keep labels addressable |
| ISS-04 | Generated-answer faithfulness is unmeasured | Open; left out of the 2026-12 round, harness tested with stubs only | Run `scripts/eval-answers.mjs` against a live model, then judge claim support per finding and audit a sample by hand ([evaluation](evaluation.md#the-ai-answer-path)) |
| ISS-05 | No demo a reader can open | Closed 2026-12-18 by the static demo ([DEC-12](decisions.md#dec-12)) | — |
| ISS-09 | No CI job loads the on-device runtime | Open | Browser-capable CI job ([PM-2](postmortems.md#pm-2)). `scripts/eval-dense.mjs` already drives it in headless Chrome; CI doesn't run it |
| ISS-12 | On real reviews the theme rules caught 22% of labelled complaints across six comparable themes, named the wrong top complaint, and the answer was still marked `supported` | **Partly fixed** 2026-12-19. The label is fixed ([PM-5](postmortems.md#pm-5)). The rules were rewritten and failed their first test: 65% caught, 66% correct, bar 70% | Don't tune the keyword rules further: gains had stopped. Use the second attempt on a different method, once it clears the bar in rehearsal ([evaluation](evaluation.md#the-rewritten-rules-on-an-unseen-app), [Gate 2](delivery.md#launch-plan)) |
| ISS-11 | The CI retrieval gate runs on the 24-review fixture, not on real reviews | Open | Move the regression gate to the app-reviews corpus. Needs the 13 MB dataset in CI, fetched and hash-checked by `scripts/eval-fetch.mjs` |

Closed 2026-12-18: ISS-10 (basic mode labelled word-overlap evidence `supported`; fixed by
[DEC-14](decisions.md#dec-14), see [PM-4](postmortems.md#pm-4)).

Closed earlier: ISS-03 (model never executed; closed 2026-09-12), ISS-06 (pre-repository
history; provenance stated in the README), ISS-07 (semantic gate failed; closed by DEC-09),
ISS-08 (error handler guessed causes; fixed in [PM-2](postmortems.md#pm-2)).

## Assumptions

| ID | Assumption | If wrong | Status |
| --- | --- | --- | --- |
| ASM-01 | Product teams want traceable evidence more than fluent summaries | The product optimises the wrong thing | **Untested with users.** Four of six vendors checked advertise source links, so someone thinks it sells, and it no longer sets ReviewLens apart ([brief](product-brief.md#what-they-can-use-today)). [Gate 3](delivery.md#gate-3-the-five-pm-study) tests it |
| ASM-02 | MiniLM beats keyword search on paraphrased questions | The semantic feature has no justification | **Supported on real reviews:** +0.18 nDCG@10 over the shipped retriever, CI +0.10 to +0.28. The 2026-09 "not supported" came from a 24-review set built to defeat keywords. Moot for the product until indexing is fast enough ([DEC-13](decisions.md#dec-13)) |
| ASM-03 | A first-run model download is acceptable in exchange for no API cost | Adoption stalls at the download | Moot while on-device retrieval is closed |
| ASM-04 | 2,000 reviews per dataset covers a real investigation | The ceiling blocks the use case | Untested; [DEC-07](decisions.md#dec-07) records where the design breaks |
| ASM-05 | One annotator's relevance labels approximate a product manager's judgement | Every evaluation number measures the wrong target | **Supported:** a blind second labelling of 100 reviews agrees at κ 0.86 (95% CI 0.82–0.90). Both labellers knew the codebook |

## Accepted, uncontrolled

| ID | Risk | Why accepted | What would change that |
| --- | --- | --- | --- |
| ACC-04 | No PII detection or redaction on import | All data here is fictional | Any use with real customer reviews |
| ACC-05 | Whole dataset loaded into Worker memory per question | Correct and simple at 2,000 reviews | Raising the ceiling ([DEC-07](decisions.md#dec-07)) |

## Dependencies

| Dependency | If unavailable | Contingency |
| --- | --- | --- |
| Cloudflare Workers and D1 | Hosted app down | None; accepted at portfolio scale. Static demo and local build unaffected |
| OpenAI API | AI mode unavailable; a retired model breaks the default ([RSK-09](#open-risks)) | Basic analysis is unaffected by design |
| Identity gateway in front of the Worker | No safe multi-tenant deployment | Local loopback adapter; static demo |
| Hugging Face and jsDelivr | On-device experiment cannot load | Experiment only; not in the supported product |
