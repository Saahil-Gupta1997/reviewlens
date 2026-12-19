# ReviewLens

**Review analytics a product manager can verify.** Every number is computed in code, every
finding opens the review it came from, and AI output is labelled by what was actually checked.

**[Try the live demo](https://saahil-gupta1997.github.io/reviewlens/)**: runs in your
browser, no sign-up, fictional data. · [Case study](docs/case-study.md) ·
[Evaluation](docs/evaluation.md)

![ReviewLens: a calculated percentage with its denominator, a complaint ranking over the whole dataset, a source review, regional scope, a version comparison, and 24 acceptance checks](docs/demo/reviewlens-ui.gif)

_Real screenshots of the static demo, captured by [`scripts/capture-ui.mjs`](scripts/capture-ui.mjs)._

A portfolio project by **Saahil Gupta** for AI product and technical program management.

## Why it's built this way

- **The model never produces a number.** Counts, percentages and complaint rankings are
  computed over the full scoped dataset in every mode. Retrieved examples never become the
  denominator, which is the most common way review tooling misleads.
  ([DEC-01, DEC-02](docs/decisions.md))
- **The client proposes, the server decides.** Ranking can happen anywhere, but only exact
  text from reviews the user owns, inside the requested scope, is ever shown as evidence.
  ([DEC-05](docs/decisions.md#dec-05))
- **Confidence must be earned.** Answers default to "limited". Only results computed or
  matched by code are labelled supported; AI findings are labelled "quotes verified · claims
  not checked" until faithfulness is measured. ([DEC-11](docs/decisions.md#dec-11),
  [postmortems](docs/postmortems.md)) Evaluating on real reviews found one more path where a
  shared word counted as a match; it's fixed ([PM-4](docs/postmortems.md#pm-4)).
- **A bar before the measurement, and a retest when the test was wrong.** On-device semantic
  search missed a bar set in advance and was cut. That test used 24 fictional reviews, so it
  was redone, pre-registered, on 1,560 real ones. Quality turned out fine and cost didn't: the
  cut stands, for a different reason. ([Evaluation](docs/evaluation.md),
  [DEC-13](docs/decisions.md#dec-13))

## What the evaluation shows

1,560 real app reviews, 73 questions, bar written before any system ran. Test split, 95%
intervals in brackets. Questions and labels are by Claude; the author checked the labels blind
on 100 reviews (κ 0.86).

| Retriever | nDCG@10 | vs old keyword | Index 2,000 reviews in-browser | Outcome |
| --- | --- | --- | --- | --- |
| Old keyword | 0.41 | – | – | Replaced |
| BM25 | 0.56 | +0.15 (+0.08 to +0.23) | none needed | Shipped, with existing product rules: 0.60 ([DEC-14](docs/decisions.md#dec-14)) |
| Best embedding model (bge-small) | 0.66 | +0.25 (+0.16 to +0.34) | 153 s | Too slow to index |
| Hybrid + reranker | 0.69 | +0.27 (+0.20 to +0.35) | 153 s, 9.8 s per query | Too slow |
| **Bar** | | ≥ +0.05, interval above 0 | ≤ 60 s | |

No in-browser system met the cost bound, so none was a candidate and the cut stands. BM25,
measured as a baseline, was the free win and now ships. The [evaluation](docs/evaluation.md)
covers what this does and doesn't show, and what would reopen semantic search. Faithfulness of
AI answers has not been measured.

## Modes

| Mode | How it works | Status |
| --- | --- | --- |
| Basic analysis | Deterministic calculations, keyword theme rules, BM25 retrieval | Supported, and in the live demo |
| OpenAI RAG | Server-side embeddings and generation with the user's own key; quotes verified against source | Opt-in. Claims labelled unchecked: live faithfulness is unmeasured |
| On-device semantic search | MiniLM in a browser worker | Cut: ranks better than keyword search on real reviews, but indexing is too slow ([DEC-13](docs/decisions.md#dec-13)). Source and harness kept in `scripts/device-harness/` |

## Run it

| | Command | Needs |
| --- | --- | --- |
| Static demo, locally | `npm ci && npm run build:static && npm run preview:static` | Node 24 |
| Full app (Worker, D1, optional OpenAI) | `npm ci && npm run demo`, then open http://127.0.0.1:8788 | Node 24, Bash, GNU `timeout` (Linux or WSL) |
| Every gate | `npm run verify`: types, lint, tests, build, retrieval regression gate, static build | Same as the full app |

The full app's local adapter is single-user, persists to `.reviewlens-local/`, and must never
be exposed to a network. A [captured API replay](docs/demo/captured-workflow.json) shows the
production Worker build answering the same questions as the demo; a test enforces that the two
agree.

## Architecture

```mermaid
flowchart LR
  UI["Workspace UI (React)"] -->|fetch /api/workspace| API["Worker API: ownership, scope, quote checks"]
  UI -.->|static demo| ADAPTER["In-browser adapter: same contract, localStorage"]
  API --> CORE["Shared analytics: lib/reviewlens"]
  ADAPTER --> CORE
  API --> DB[("D1: reviews, answers")]
  API -->|opt-in, user's key| OPENAI["OpenAI embeddings and generation"]
```

React and TypeScript on a Cloudflare Worker with D1. Ingestion, parsing, calculations and
filter validation live in `lib/reviewlens/` and are shared by the Worker and the static demo.
Deploying the full app needs a trusted identity gateway (`IDENTITY_GATEWAY`; without it the
API returns 503 rather than trust a client-supplied header), the D1 binding `DB`, and
`KEY_ENCRYPTION_SECRET` for optional key storage. Migrations are append-only.

## Limits

- Fictional data only. No accuracy, time-saving, adoption or business result is claimed. The
  product metrics are [defined but not instrumented](docs/case-study.md#success-metrics-defined-not-yet-instrumented).
- English keyword theme rules miss sarcasm, other languages and unfamiliar domains.
  Unclassified does not mean positive; coverage is shown with every ranking.
- Counts are of reviews, not unique people. Comparisons are observational, not causal.
- 2,000 reviews per dataset, 20 datasets, 2 MB per file; the design deliberately stops there
  ([DEC-07](docs/decisions.md#dec-07)).
- The full app is single-tenant until identity is authenticated, not just declared
  ([ISS-01](docs/risks.md#issues)).

## Provenance

Built August–September 2026 in a hosted Codex sandbox without version control, then exported
to GitHub on 2026-09-11 as one commit. That is why the history opens with 25,000 lines and some
decisions predate the repository. Every change since has been reviewable here. Later fixes were
made with Claude. [Who did what](docs/case-study.md#ownership).

## Documentation

[Case study](docs/case-study.md) · [Evaluation](docs/evaluation.md) ·
[Decisions](docs/decisions.md) · [Postmortems](docs/postmortems.md) ·
[Risks and controls](docs/risks.md) · [Security](SECURITY.md) ·
[Contributing](CONTRIBUTING.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) ·
[Licence](LICENSE)
