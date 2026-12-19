# Delivery: status, record and launch plan

## Status on 2026-12-19

**Overall: red for launch.** Search improved and is measured. The complaint rules were rewritten and
are far better, but missed their bar on the first of two attempts. No user has tried the product.

| Area | Status | Why | Next step |
| --- | --- | --- | --- |
| Search | Green | BM25 shipped: +0.15 nDCG@10 over the old search on real reviews (95% CI +0.08 to +0.23) | None |
| Complaint ranking | **Red** | 65% of complaints caught and 66% of flags correct on an unseen app; the bar is 70% for both. It stays in the product, marked "limited" ([DEC-15](decisions.md#dec-15)) | Find a method that clears the bar in rehearsal, then use the last Gate 2 attempt |
| AI mode | **Red** | The default model shuts down on 2027-01-14 ([RSK-09](risks.md#open-risks)); whether claims match their quotes is unmeasured ([ISS-04](risks.md#issues)) | Gate 1 |
| Public demo | Green | [Live](https://saahil-gupta1997.github.io/reviewlens/) since 2026-12-19, and checked there without signing in | None |
| User evidence | **Red** | None | Gate 3 |

**Decisions needed from the owner**

1. Accept or change the [no-launch recommendation](product-brief.md).
2. Confirm the launch plan's proposed dates.
3. Choose who tests `gpt-6-luna` with a real key before 2027-01-07.

**Decided 2026-12-19:** keep the complaint ranking, marked "limited" ([DEC-15](decisions.md#dec-15)).

## What was committed and what was delivered

The [first plan](https://github.com/Saahil-Gupta1997/reviewlens/blob/248c6c8/docs/delivery/program-plan.md)
was committed on 2026-09-12. It set priorities and acceptance criteria but **no target dates**, so
schedule variance can't be calculated, and none has been filled in afterwards. The table gives
elapsed days instead, from git and GitHub.

| Priority | Commitment | Outcome | Days |
| --- | --- | --- | --- |
| P0 | Run the on-device model in a real browser ([#3](https://github.com/Saahil-Gupta1997/reviewlens/issues/3)) | **Partly.** It ran, after fixing a defect that had stopped it loading anywhere. The issue was closed, but its 13-step acceptance test was never completed | 0 |
| P0 | Score it against the release bar ([#4](https://github.com/Saahil-Gupta1997/reviewlens/issues/4)) | Done. It failed, and the failure was published | 0 |
| P0 | Second labeller on the golden set ([#5](https://github.com/Saahil-Gupta1997/reviewlens/issues/5)) | **Replaced.** A new study on 1,560 real reviews got a blind second labelling of 100 (κ 0.86). The original 24-review set still has one labeller and still runs the CI gate ([ISS-11](risks.md#issues)) | 97 |
| P1 | Recorded walkthrough ([#10](https://github.com/Saahil-Gupta1997/reviewlens/issues/10)) | API replay after 1 day; recording of the real interface after 97 | 97 |
| P1 | A demo anyone can open ([#6](https://github.com/Saahil-Gupta1997/reviewlens/issues/6)) | Done. Built after 97 days, live after 98 | 98 |
| P1 | Keep the source review's own id ([ISS-02](risks.md#issues)) | Not started | 98, open |
| P2 | Signed session between gateway and Worker ([ISS-01](risks.md#issues)) | Not started; the API refuses to run without a declared gateway | 98, open |
| P2 | Check AI claims against their quotes ([ISS-04](risks.md#issues)) | Harness built, tested with stand-ins only; the run was left out on 2026-12-19 | 98, open |
| P2 | Theme rules for unfamiliar domains | First measured and rewritten on 2026-12-19. On an unseen app, complaints caught went from 7% to 65%; the bar is 70% | 98, open |

Raised later the same day: the [fp32 experiment](https://github.com/Saahil-Gupta1997/reviewlens/issues/8)
and the [misleading error message](https://github.com/Saahil-Gupta1997/reviewlens/issues/9), both
closed that day; and [publishing the two QA reports](https://github.com/Saahil-Gupta1997/reviewlens/issues/7),
still open, so the 71 closed findings can't be checked against their source.

**What the record shows**

- **Work that needed only a laptop was finished the same day. Work that needed another person or a
  public release took 97 days or more, or is still open.** The repository has no commits between 2026-09-15
  and 2026-12-18.
- **The theme rules were the biggest risk and had the lowest priority.** "Coverage on a new corpus"
  was a P2 while the three P0s served a feature that was later cut. One run against labelled reviews
  would have reversed that order.
- **An issue was closed without meeting its own acceptance criteria.**

**What changes:** every gate below has an owner, a date, and a pass bar written before the work
starts.

## Launch plan

Gates run in order, except Gate 1, which has an outside deadline. Dates are **proposed** until the
owner confirms them. Owner of every gate: Saahil Gupta.

| Gate | Proposed date | Pass | If it fails |
| --- | --- | --- | --- |
| **0. Publish the demo** | 2026-12-23 | `npm run verify` passes; the demo opens in a private window; the README states the ranking's measured limits. **Passed 2026-12-19** ([PR #15](https://github.com/Saahil-Gupta1997/reviewlens/pull/15)) | Turn Pages off, or revert the merge |
| **1. Replace the AI default model** | 2027-01-07 | One real question on `gpt-6-luna` returns a valid answer; the default is changed everywhere it is set | Remove the default and make the user choose a model, before 2027-01-14 |
| **2. Fix the complaint ranking** | 2027-01-16 | On a **new** app's labelled reviews: at least 70% of complaints caught, at least 70% of flags correct, and the right top complaint. **Attempt 1, 2026-12-19: failed**, 65% and 66%, top complaint right | Two attempts. Then remove the ranking from the product. One is left |
| **3. Five-PM study** | 2027-01-30 | See below | See below |
| **4. Private pilot with real customer reviews** | Set after Gate 3 | Closed first: [ISS-01](risks.md#issues) identity, [ISS-02](risks.md#issues) source ids, [ISS-04](risks.md#issues) AI claims, [ACC-04](risks.md#accepted-uncontrolled) personal data | No pilot |

Until Gate 2 passes, no complaint count, ranking or theme comparison is shown as "Evidence available"
([DEC-15](decisions.md#dec-15)).

The K-9 Mail and SMS Backup+ results have been seen, so they can guide a fix but can't be the test.
The 70% bars are a judgement about what a PM could defend in a meeting, not an industry standard.
They weren't lowered after the miss.

### Gate 3: the five-PM study

**Question:** does ReviewLens help a product manager reach a defensible finding faster than the
tools they already use?

- **Who:** five product managers who have worked with customer feedback and haven't seen
  ReviewLens.
- **Task:** "What is the biggest complaint, how many reviews mention it, and which two reviews
  prove it?" They do it once with ReviewLens and once with their own tools, on two comparable sets
  of real reviews. Alternate which comes first.
- **Data:** sets with labels, so answers can be marked right or wrong. The moderator's machine holds
  the reviews; they aren't shared, because the dataset's licence isn't stated.
- **Record:** minutes to an answer, whether the answer is right, whether they open a source review
  before trusting it, and whether they'd use it on their own reviews next week, naming which ones.

| Result | Decision |
| --- | --- |
| At least 4 of 5 get the right answer without help, the median is faster than with their own tools, **and** at least 3 of 5 name a real dataset they'd use it on | Plan the pilot |
| 2 or fewer get the right answer, **or** 1 or fewer open a source review before trusting an answer | **Stop.** Keep ReviewLens as a portfolio piece and record why |
| Anything between | Fix the biggest problem and repeat once with five new people. No third round |

Five people can show that something is badly wrong. They can't show how many buyers exist, so a
pass earns a pilot, not a launch.
