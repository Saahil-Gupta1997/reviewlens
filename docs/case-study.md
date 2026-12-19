# Case study: shipping an AI feature you can verify

## The problem

A product manager reading customer reviews needs two things a summary can't give them: how
common a complaint really is, and the reviews that prove it. A fluent paragraph hides both: what
the number is out of, and which customer said what.

ReviewLens is built around that gap. It imports reviews, computes every statistic in code,
ranks complaints over the whole dataset, and links every finding to the source review. It does
not recommend what to build, because that judgement is the PM's job.

The target user and need are a hypothesis ([ASM-01](risks.md#assumptions)), not yet validated
with users. When competitors were finally checked, in December 2026, four of six already advertised
links back to the source feedback. The [product brief](product-brief.md) recommends against a
commercial launch.

## What shipped

| Mode | How it works | Status |
| --- | --- | --- |
| **Basic analysis** | Deterministic calculations, keyword theme rules, keyword retrieval | Supported; [try it](https://saahil-gupta1997.github.io/reviewlens/) |
| **OpenAI RAG** | Server-side embeddings and generation over the user's own API key, quotes verified against source | Opt-in. Labelled `interpreted`, because claim faithfulness is unmeasured |
| On-device semantic search | MiniLM in a browser worker | Built, measured, **cut** ([DEC-09](decisions.md#dec-09)) |

Numbers come from code in every mode, so counting needs no API key. The counts are only as good as
the rules that sort reviews into themes, and on real reviews those rules fail
([evaluation](evaluation.md#theme-rules-on-real-reviews)).

## The decisions that mattered

**1. The model never produces a number** ([DEC-01](decisions.md#dec-01),
[DEC-02](decisions.md#dec-02)). Counts, percentages and rankings are computed over the full
scoped set. Retrieved examples are a separate API field and never a denominator, so "five reviews
mention login" can't pass for a share of all reviews. The cost: a bounded question grammar that asks users to rephrase rather than
guess.

**2. The client proposes, the server decides** ([DEC-05](decisions.md#dec-05)). Ranking can
happen anywhere, but the server accepts only exact substrings of reviews the user owns, inside
the requested scope. A tampered client or a hallucinating model can't put words in a
customer's mouth.

**3. A bar set before measurement, and a cut when it was missed**
([evaluation](evaluation.md)). On-device semantic search was the headline feature. The release
bar (recall ≥ 0.70, precision ≥ 0.50, absent-topic false positives ≤ 0.25) was written down
before any result existed. It scored 0.267 / 0.320 / 0.50 and was cut, with no threshold moved.
That test was too narrow to carry the conclusion: 24 fictional reviews and questions written to
defeat keyword search. So it was redone, pre-registered, on 1,560 real reviews with
retrieval-tuned models, hybrids and a reranker. Every one beat keyword search on quality, and
none could index 2,000 reviews in a browser within the 60-second bound. The cut stands, now
for the right reason ([DEC-13](decisions.md#dec-13)). The retest also found a cheaper win
(BM25, +0.15 nDCG@10) and an over-claiming answer path that the original test could not have
caught. Both shipped the same day, with the costs written down
([DEC-14](decisions.md#dec-14), [PM-4](postmortems.md#pm-4)).

**4. Fail closed, not documented** ([DEC-06](decisions.md#dec-06),
[DEC-11](decisions.md#dec-11)). An unauthenticated identity header went from a README warning
to a 503. AI answers went from "supported" to "quotes verified · claims not checked", and every
answer path now has to earn `supported` explicitly.

## How it was delivered

- **Build:** August–September 2026 in a Codex sandbox, exported to GitHub on 2026-09-11. Since
  then, every change merged to main after that first day has gone through a [pull request](https://github.com/Saahil-Gupta1997/reviewlens/pulls?q=is%3Apr)
  with CI: types, lint, automated tests, production build, rendered smoke test and a
  retrieval regression gate.
- **Commitments:** the first plan had priorities but no dates. Work that needed only a laptop was
  finished the same day; work that needed another person or a public release took 97 days or more, or is
  still open ([record](delivery.md#what-was-committed-and-what-was-delivered)).
- **QA:** two rounds, 21 defects and then a 50-item adversarial report: denominators, query
  parsing, negation, CSV edge cases, scoping, security headers. All were closed with
  regression tests ([PR #1](https://github.com/Saahil-Gupta1997/reviewlens/pull/1)).
- **Defects:** five [postmortems](postmortems.md). Four share a root cause: showing confidence
  the code hadn't earned. The second surfaced in code review three months after the first was
  fixed, so every other answer path was audited for the same pattern, and "limited" became the
  default that a path must override. The third slipped through that audit, because a shared word
  counted as "matched", and only real reviews exposed it. The fourth was the complaint ranking: the
  counting was exact, and what it counted was wrong.
- **Scope cuts:** on-device retrieval (too slow to index in a browser; [DEC-13](decisions.md#dec-13)), scale beyond 2,000 reviews per dataset
  ([DEC-07](decisions.md#dec-07)), and public multi-tenant hosting (no authenticated identity).
  The static demo makes the product visible without that risk ([DEC-12](decisions.md#dec-12)).

## What I'd do differently

- **Test the core before the headline.** Every evaluation tested search. Nobody checked
  the theme rules behind the complaint ranking until the business case asked what the product is
  worth. They caught 22% of the complaints on real reviews, and one run in September would have shown
  it. Rewritten, they catch 65% on an app they'd never seen, still short of the 70% bar, so the
  product says its counts are approximate
  ([evaluation](evaluation.md#the-rewritten-rules-on-an-unseen-app)).
- **Look at competitors and cost before building.** On-device search avoided about $0.0016 of API
  spend per dataset, and the main promise was already on sale elsewhere
  ([brief](product-brief.md)).
- **Measure first.** The golden set and gates came after the feature. Labelling 24 reviews
  takes about two hours and would have framed the whole build ([DEC-08](decisions.md#dec-08)).
- **Make the eval representative, not only adversarial.** The development questions were
  designed to defeat keyword search, so the 0.20 keyword baseline shows the test works, not
  that users need semantic search.
- **Pick the follow-up experiment by expected value.** After the gate failed, I tested
  quantization precision, the change least likely to fix a ranking problem. A retrieval-tuned
  model or hybrid ranking would have answered more.
- **Evaluate the AI path.** Whether AI claims match their quotes is still unmeasured. The harness
  is built and a run would cost cents, but I closed this round without it, so AI answers stay
  labelled "claims not checked" ([evaluation](evaluation.md#the-ai-answer-path)).

## Success metrics (defined, not yet instrumented)

| Metric | Definition | Target |
| --- | --- | --- |
| Time to verified finding | Import to a complaint the user has confirmed by opening a source review | Faster than reading the same reviews by hand |
| Useful-answer rate | Share of answers a domain reader marks useful, on a labelled sample (the `feedback` field already records useful / incorrect / unsupported) | ≥ 0.70 |
| Unsupported-claim rate | Share of AI findings whose quote does not support the claim, on a labelled rubric | ≤ 0.05 |
| Cost per investigation | Provider spend per completed investigation (the `usage` table already records requests and tokens per user per day) | To be set from measurement |

None of these has been measured. The [launch plan](delivery.md#launch-plan) says who measures what,
and what result stops the project. No time-saving, adoption or revenue result is
claimed. Definitions are written down now so the measurement can't be fitted to the result
later.

## Ownership

Codex implemented the application, worker, tests and evaluation harness, and drafted the
early documentation. Later clean-up and fixes were made with Claude. I set the product
boundary, the cost constraint, the acceptance criteria, the first golden set and its labels, its
release bars and the stopping rule. Claude designed and ran the 2026-12 study: its codebook,
questions, release bar, labels and harness. I labelled the 100-review audit blind, approved
replacing keyword search with BM25 and the stricter `supported` rule, chose to leave the
AI-answer run out, and chose to keep the complaint ranking marked "limited" after it missed its bar. Claude also drafted the product brief, the delivery record and the launch plan,
ran the theme-rule check, rewrote the rules, and labelled and ran their test; its recommendations
are proposals until I accept them. I found the rating defect by hand-checking a count, and I
made the call to cut the headline feature. Every commit since 2026-09-11 is reviewable in the
repository history.
