# Product brief: should ReviewLens launch?

**Recommendation: no commercial launch.** Publish the free demo with its complaint counts marked
"limited", then test the product with five product managers. Their results decide whether it gets any more work.

Decision owner: Saahil Gupta · Status: **proposed**, 2026-12-19 · Drafted with Claude

Three facts drive this:

1. **The core answer isn't good enough on real reviews.** The complaint rules were rewritten after
   failing their first check. On an app they had never seen they catch 65% of complaints, up from 7%,
   and get the top one right. The bar, set in advance, was 70%
   ([details](#is-the-core-product-good-enough)).
2. **Source links aren't a differentiator.** Four of the six vendors checked already advertise
   answers that lead back to the original feedback.
3. **Running cost doesn't matter either way.** A full investigation costs an estimated four cents or
   less. Price won't win this, and cost won't lose it.

## Who it's for

A product manager at a small software company who exports reviews to a spreadsheet and has to
defend a claim such as "sync is our biggest complaint" to people who will question it.

This is a hypothesis. No product manager has used ReviewLens
([ASM-01](risks.md#assumptions)).

## What they can use today

Read from the vendors' own pages on 2026-12-19. "Not stated" means not found on the pages read,
which doesn't show the feature is missing.

| Option | Entry price | AI answers linked to source feedback |
| --- | --- | --- |
| Spreadsheet, or pasting into a chatbot | Already owned | Manual |
| [Appbot](https://appbot.co/plans/) | $49 a month; [Ask Appbot](https://appbot.co/features/ask-appbot/) is listed on Large, from $166 (both billed annually) | Yes, and it says figures trace to specific reviews |
| [Enterpret](https://www.enterpret.com/pricing) | $250 a month per workspace | [Yes](https://www.enterpret.com/platform/enterpret-agent) |
| [Dovetail](https://dovetail.com/pricing/) | $4,800 a year plus credits, marked "coming soon" | Yes |
| [Thematic](https://getthematic.com/pricing) | $25,000 a year | [Yes](https://getthematic.com/product/agentic-answers) |
| [Unwrap](https://www.unwrap.ai/pricing) | From $24,000 a year | Not stated |
| [AppFollow](https://appfollow.io/pricing) | None shown; contact form | Not stated |

Appbot is the closest: it's built for app reviews, starts at $49 a month, and on its
$166 plan makes nearly the same promise as ReviewLens.

**Where ReviewLens is behind:** no store or helpdesk connections, 2,000 reviews per dataset,
English only, fixed themes, and source links that open the imported text rather than the
customer's original record ([ISS-02](risks.md#issues)).

**What's left that is different:** it labels an answer "limited" when nothing has checked that the
evidence is on topic, it publishes its own error rates with the data behind them, and the demo
needs no account or key. Whether any buyer cares is untested.

## Is the core product good enough?

Not yet. The [December study](evaluation.md#the-2026-12-study-real-reviews) tested search. Writing
this brief exposed a gap: nobody had tested the theme rules, which produce every complaint count
and the ranking. [Checking them](evaluation.md#theme-rules-on-real-reviews) against the study's
labels gave:

| On 1,560 K-9 Mail reviews, with the old rules | Result |
| --- | --- |
| Reviews where the rules recognise any theme | 32% (labels: 87%) |
| Labelled complaints caught, six comparable themes | 22% |
| Flagged complaints that match the labels, same themes | 60% |
| Top complaint among those themes, by the rules | Crashes & reliability, 89 reviews |
| Top complaint among those themes, by the labels | Sync, 202 reviews |

The arithmetic was exact and the input was wrong, and the app still gave that ranking its top label,
"Evidence available". The demo hid the problem, because its fictional reviews mostly use words the
rules know.

The rules were then rewritten and tested once on a different app, SMS Backup+:

| On 598 reviews of an unseen app | Bar | Old rules | New rules |
| --- | --- | --- | --- |
| Labelled complaints caught | 70% | 7% | 65% |
| Flagged complaints that match the labels | 70% | 70% | 66% |
| Top complaint right | Yes | Yes | Yes |

So the ranking is useful for deciding what to read first, and not for quoting a number in a meeting,
which is what the target user needs. Every complaint count now says so
([DEC-15](decisions.md#dec-15)).

## Unit economics

From [`scripts/unit-economics.mjs`](../scripts/unit-economics.mjs): the real corpus, the shipped
prompt and OpenAI's [list prices](https://developers.openai.com/api/docs/pricing) on 2026-12-19.
Tokens are estimated at four characters each and output is taken at the app's cap. No provider was
called.

| Cost to run AI mode | `gpt-4.1-mini` (default today) | `gpt-6-luna` (its replacement) |
| --- | --- | --- |
| Index 2,000 reviews, once | $0.0016 | $0.0016 |
| One question, upper estimate | $0.0018 | $0.0006 |
| One investigation: index plus 20 questions | $0.038 | $0.013 |

Hosting adds Cloudflare's [$5 a month minimum](https://developers.cloudflare.com/workers/platform/pricing/)
for a paid plan. Support, connectors and sales would be the real costs, and they aren't estimated
here.

**The value side is arithmetic, not evidence.** Reading 2,000 reviews of this length once takes
about 4.1 hours at [238 words a minute](https://doi.org/10.1016/j.jml.2019.104047), before any
tagging. At an assumed $75 an hour, a $49 monthly tool pays for itself by saving 40 minutes a
month. Whether ReviewLens saves any time is what the user test measures.

**What this says about an earlier decision.** On-device search was built so that semantic search
would need no key and no API spend ([DEC-03](decisions.md#dec-03)). The spend it avoided was about
$0.0016 a dataset, and the decision record contains no estimate of it. Avoiding the key was a real
benefit; avoiding the cost wasn't. A cost estimate now comes before any build that is justified by
cost.

## Options considered

| Option | For | Against |
| --- | --- | --- |
| Launch commercially | Cheap to run | Complaint counts are wrong by about a third on real data, competitors already sell the main promise, and there is no user evidence |
| **Publish free with counts marked "limited", test with five PMs** | Cheapest way to learn whether the idea is worth anything | Five people find large problems; they can't prove demand |
| Stop now | No more effort | The main assumption stays untested |

Better keyword rules were the free option, and they stopped improving just short of the bar. What's
left is to let a language model tag each review's themes at import and keep all counting in code. That
would cost an estimated $0.03 per 2,000 reviews on `gpt-6-luna` and need a key. It is untested, and it
has to pass the same bar.

## What would change this recommendation

The [launch plan](delivery.md#launch-plan) sets the bars in advance. In short: if the ranking
passes on a new app's reviews and at least four of five product managers finish the task, faster
than with their own tools, a private pilot is worth planning. If not, ReviewLens stays a portfolio
piece.
