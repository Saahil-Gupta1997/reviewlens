# ReviewLens

**Customer review analytics built to be checked.** Every count shows what it's out of, every
finding opens the review behind it, and answers say what was and wasn't verified. Testing it on
real reviews showed which parts hold up, and led to a recommendation not to launch.

**[Try the live demo](https://saahil-gupta1997.github.io/reviewlens/)**: runs in your browser, no
sign-up, fictional data. · [Product brief](docs/product-brief.md) ·
[Case study](docs/case-study.md) · [Evaluation](docs/evaluation.md) ·
[Delivery](docs/delivery.md)

![ReviewLens: a calculated percentage with its denominator, a complaint ranking marked as limited evidence, a source review, regional scope, a version comparison, and 24 acceptance checks](docs/demo/reviewlens-ui.gif)

_Real screenshots of the static demo, captured by [`scripts/capture-ui.mjs`](scripts/capture-ui.mjs)._

A portfolio project by **Saahil Gupta** for AI product and technical program management.

## The decisions, in one minute

| Decision | Evidence |
| --- | --- |
| **Recommend against a commercial launch** ([brief](docs/product-brief.md)) | Complaint counts still miss their accuracy bar after a rewrite, and competitors already sell the main promise. Running cost isn't the obstacle: an estimated four cents or less per investigation |
| **Cut the headline AI feature, then retested the cut** ([DEC-13](docs/decisions.md#dec-13)) | On-device semantic search missed a bar set in advance. That first test was too small, so it was redone on 1,560 real reviews: the quality was good, but indexing took 79–153 s against a 60 s limit. It stays cut |
| **Ship the simple baseline instead** ([DEC-14](docs/decisions.md#dec-14)) | BM25, a standard keyword-ranking formula, beat the old search by +0.15 nDCG@10 (95% CI +0.08 to +0.23) with nothing to download |
| **Keep arithmetic away from the model** ([DEC-01](docs/decisions.md#dec-01)) | Counts and percentages are computed in code over every review in scope, never over the handful a search returns |
| **Make answers earn the top label**, `supported` in code and "Evidence available" on screen ([DEC-11](docs/decisions.md#dec-11), [postmortems](docs/postmortems.md)) | Four defects had shown more confidence than the code had earned. All four labels are fixed |
| **Rewrite the complaint rules, then keep them labelled "limited"** ([DEC-15](docs/decisions.md#dec-15)) | On an app they had never seen, they went from catching 7% of complaints to 65%. The bar, set in advance, was 70%, so every complaint count says it is approximate |

## What was measured

Search was tested on 1,560 real reviews of one email app, and the complaint rules on 598 of a
backup app. Both bars were written first. Claude wrote the questions and labels. The author checked
100 of the search labels blind (κ 0.86); nobody has checked the complaint labels.

| | Result | Verdict |
| --- | --- | --- |
| Search: old keyword → BM25 | nDCG@10 0.41 → 0.56 | Shipped; 0.60 with the product's own rules on top |
| Search: best in-browser AI model | nDCG@10 0.66, 153 s to index 2,000 reviews | Better, too slow |
| Off-topic questions given the top label | 6 of 8 → 0 of 8 | Fixed |
| Complaints caught by the theme rules, on an unseen app | 7% → 65%; 66% of flags are correct; the top complaint is right | **Below the 70% bar.** Shown as "limited" ([Gate 2](docs/delivery.md#launch-plan)) |
| AI answers: do claims match their quotes? | Not measured | AI answers are labelled "claims not checked" |
| Users, time saved, revenue | None | [Five-PM study](docs/delivery.md#gate-3-the-five-pm-study) designed, not run |

## Run it

| | Command | Needs |
| --- | --- | --- |
| Static demo, locally | `npm ci && npm run build:static && npm run preview:static` | Node 24 |
| Full app (Worker, D1, optional OpenAI) | `npm ci && npm run demo`, then open http://127.0.0.1:8788 | Node 24, Bash, GNU `timeout` (Linux or WSL) |
| Every gate | `npm run verify`: types, lint, tests, build, retrieval regression gate, static build | Same as the full app |

The full app's local adapter is single-user, persists to `.reviewlens-local/`, and must never
be exposed to a network. On Windows, keep the project in a short folder path: from a very long one,
Cloudflare's local runtime crashes at startup. A [captured API replay](docs/demo/captured-workflow.json) shows the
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

- **Treat complaint counts as approximate.** On real reviews of an app they weren't written for,
  the rules miss about a third of complaints, and about a third of what they flag is wrong. The
  demo's fictional reviews look cleaner than real ones will.
- English only. Counts are of reviews, not people, and comparisons don't show cause.
- 2,000 reviews per dataset, 20 datasets, 2 MB per file
  ([DEC-07](docs/decisions.md#dec-07)).
- AI mode is opt-in with your own OpenAI key. Its default model shuts down on 2027-01-14
  ([RSK-09](docs/risks.md#open-risks)).
- The full app is single-user until identity is authenticated, not just declared
  ([ISS-01](docs/risks.md#issues)).

## Who built what

Codex built the application in August–September 2026, in a sandbox without version control. It was
exported to GitHub on 2026-09-11 as one large commit, so some decisions predate the history. Claude
made the later fixes, ran the December study and drafted the brief.
[What Saahil decided and did](docs/case-study.md#ownership).

[Decisions](docs/decisions.md) · [Postmortems](docs/postmortems.md) ·
[Risks and controls](docs/risks.md) · [Security](SECURITY.md) ·
[Contributing](CONTRIBUTING.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) ·
[Licence](LICENSE)
