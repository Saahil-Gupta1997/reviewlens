# Pre-registration: retrieval on real app reviews

Written 2026-12-18. Committed before any review was labelled and before any retriever ran on
this corpus. Any change after this commit is listed in the report as a deviation, with its
reason.

## The decision this informs

The first evaluation cut on-device semantic search after it missed its bar on 24 fictional
reviews and 7 questions written to defeat keyword search
([evaluation](../../docs/evaluation.md)). It tested one general-purpose model and no
alternatives. This study asks: **on real reviews and ordinary questions, does any in-browser
semantic or hybrid retriever beat the shipped keyword retriever by enough to justify its
download and latency?** If one does, the feature is reopened with that configuration. If none
does, the cut stands, now on evidence that can carry it.

## Data

- **Corpus:** all 1,560 Google Play reviews of K-9 Mail in `sealuzh/app_reviews`, pinned in
  [sources.json](sources.json), built by `scripts/eval-corpus.mjs`
  ([fingerprint](corpus.meta.json)). Review text isn't committed because the dataset's licence
  isn't stated.
- **Questions:** 74 in [questions.json](questions.json). 60 are answerable, each mapped to
  whole codebook topics and a polarity. 14 are absent topics: 8 near the email domain, 6 far
  from it. Split stratified by kind, seeded: 18 + 4 dev, 42 + 10 test.
- **Labels:** every review is tagged with the frozen [codebook](codebook.json). A review is
  relevant to a question if it has one of the question's tags with matching polarity. Tagging
  the whole corpus, rather than pooling top results, gives every system the same complete
  relevance set: no system is favoured for having been in the pool.

## Who labels, and how agreement is checked

- Claude, the AI assistant used on this project, tags all 1,560 reviews. No retriever output
  exists when it does.
- While tagging, any review that touches an absent-topic question is recorded. That question
  then becomes answerable, with those reviews as its relevant set.
- The author independently tags a seeded random sample of 100 reviews, without seeing
  Claude's tags.
- Reported:
  - micro-averaged Cohen's κ over (review, tag) pairs;
  - κ per tag, for tags with at least 5 positives in the sample;
  - polarity agreement on shared tags.
- Labels are not edited before agreement is computed.
- **If micro κ < 0.60**, all results are provisional and the release decision waits for a
  reconciled label set.

## Systems

| ID    | System                        | Details                                                                                                                                                  |
| ----- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S0    | Shipped keyword retriever     | `searchEvidence` from `lib/reviewlens/intelligence.ts`, unchanged, limit 100                                                                             |
| S1    | BM25                          | k1 = 1.2, b = 0.75. Lowercase, alphanumeric tokens, fixed English stopword list, light suffix stemming (-s, -es, -ies, -ing, -ed, -ly)                   |
| D1    | all-MiniLM-L6-v2, q8          | Mean pooling, no prefix: the model cut in the first evaluation                                                                                           |
| D2    | snowflake-arctic-embed-xs, q8 | CLS pooling; query prefix "Represent this sentence for searching relevant passages: "                                                                    |
| D3    | bge-small-en-v1.5, q8         | CLS pooling; same query prefix                                                                                                                           |
| H1–H3 | Hybrid                        | Reciprocal rank fusion, k = 60, of S1's and D1/D2/D3's top 100                                                                                           |
| R     | Reranked hybrid               | ms-marco-MiniLM-L-6-v2 cross-encoder, q8, reorders the top 30 of the best hybrid on dev                                                                  |
| O     | Reference only                | OpenAI text-embedding-3-small, 256 dims, as the AI mode ships. Run only if a key is available. Server-side, so it is not eligible for the in-browser bar |

Dense systems use cosine similarity over L2-normalised embeddings, searching all reviews
exhaustively, with inputs truncated at the tokenizer's maximum length. Models run in headless
Chrome on Transformers.js 3.8.1, single-threaded WebAssembly: the app's own runtime and
settings.

## Metrics

- Computed on answerable test questions with binary relevance:
  - **primary: nDCG@10**;
  - secondary: P@5 (the evidence a user sees), Recall@30 (what the AI mode would read) and
    MRR@10.
- Uncertainty: paired bootstrap over test questions, 10,000 resamples, percentile 95%
  intervals, seed 20261218.
- **Abstention.**
  - Each system's confidence signal is its top result's score:
    - S0: abstains by returning nothing;
    - S1: raw BM25;
    - D: cosine;
    - R: reranker logit;
    - H: abstains only when both of its components would.
  - The threshold is the 10th percentile of top scores on answerable dev questions, so about
    90% of them still get an answer.
  - Reported on test: the abstention rate on absent questions, and the answer rate on
    answerable ones.
- **Cost.** Each is measured on this machine, single-threaded, with one warm-up and three
  timed runs:
  - download size (model and tokenizer files);
  - cold load time;
  - time to embed all 1,560 reviews (also extrapolated to 2,000, the product limit);
  - query latency p50/p95 over all 74 questions, covering embedding, search and reranking.
- **Strata reported** (descriptive only, too small for decisions):
  - lexical overlap tertile: the share of relevant reviews containing at least one stemmed
    content word from the question;
  - polarity;
  - single- vs multi-topic questions.

## Choosing one candidate

Among D1–D3, H1–H3 and R, the single system with the best **dev** nDCG@10 that meets the cost
bounds (B4) is the candidate. Only that candidate is tested against the bar, so the decision
rests on one comparison. Every system's test results are still reported.

## Release bar (all four must hold on test)

|     | Bound                                                                                             |
| --- | ------------------------------------------------------------------------------------------------- |
| B1  | nDCG@10 at least 0.05 above S0, with the 95% interval of the difference above 0                   |
| B2  | P@5 not below S0's                                                                                |
| B3  | Abstains on at least 80% of absent test questions while answering at least 90% of answerable ones |
| B4  | Downloads ≤ 60 MB in total; embedding 2,000 reviews takes ≤ 60 s; query p95 ≤ 300 ms              |

## What this study cannot show

- **Generalisation.** One app, one store, one year (2016), English only. Results don't carry
  over to other products without re-labelling.
- **Question bias.** The questions were written by one person, who knew the codebook.
- **Topic-level relevance.** A review about the right topic but the wrong detail still counts
  as relevant.
- **Retrieval only.** Whether AI answers built on these results are faithful is a separate
  evaluation.
