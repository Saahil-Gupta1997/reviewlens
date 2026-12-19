# Labelling record

Written 2026-12-18, after tagging and before any retriever ran on this corpus.

## What was labelled

- **Who:** Claude, the AI assistant used on this project.
- **What:** all 1,560 reviews, tagged against the frozen [codebook](codebook.json).
- **How:** 12 batches of 130 reviews, in corpus order. Each batch showed only the review id,
  star rating and text. No retriever output existed yet.
- **Output:** [labels-claude.tsv](labels-claude.tsv) holds review ids and tags only. Review
  text isn't committed because the dataset's licence isn't stated.

| Count                  | Value                                                          |
| ---------------------- | -------------------------------------------------------------- |
| Reviews                | 1,560                                                          |
| Reviews with no tag    | 198 (12.7%)                                                    |
| Tags per review, mean  | 1.95                                                           |
| Most frequent `-` tags | update 250, messages 213, sync 202, provider 147, platform 123 |
| Most frequent `+` tags | reliability 115, open-free 107, customization 97, usability 92 |

These counts describe the corpus. They are not results.

## Absent-topic questions

The pre-registered rule says: if labelling finds reviews that touch an absent-topic question,
that question becomes answerable, with those reviews as its relevant set. To apply it:

- reviews were flagged while tagging;
- after tagging, a keyword sweep was run for each of the 14 absent questions, and every hit
  was read by hand.

Full decisions and reasons are in [absent-topics.json](absent-topics.json). In short:

- **Became answerable (5 questions, 1–4 relevant reviews each):**
  - a04 Dropbox;
  - a05 scheduled send;
  - a06 calendar;
  - a07 smartwatch;
  - a08 read receipts.

  All five ask about a feature the app lacks or barely has. Reviewers ask for it anyway.

- **Dropped (1): a01 subscription price.** K-9 has no subscription. Price talk is spread across
  the `open-free` tag, which also covers licence and privacy. A relevant set couldn't be built
  without new labelling. a01 is a dev question, so dropping it changes no test result.
- **Still absent (8):**
  - Near the email domain: a02 video calls and a03 AI-written reply suggestions.
  - Far from it: a09, a10, a11, a12, a13 and a14.

  a09 ("Are deliveries arriving late?") doubles as a keyword trap: one review says the app
  "doesn't deliver" emails.

**What this does to the bar.** B3 is the bar for declining to answer questions about absent
topics. It now rests on 6 test questions, so a system must decline on at least 5 of the 6.
That is a coarse measure, and the report will say so.

## Deviations from the pre-registration

1. **Keyword sweep added for absent topics.** The pre-registration only said absent-topic
   reviews would be recorded while tagging. The sweep found 4 reviews the tagging pass had
   not flagged: two for a06 and two for a08. It ran before any retriever.
2. **a01 dropped,** for the reason above.
3. **Audit sample drawn from outside the codebook's derivation sample.** The codebook was
   written from 150 seeded reviews that Claude had already read. An audit drawn from those
   reviews would flatter agreement. The 100 audit reviews are therefore drawn from the other
   1,410 ([audit-sample.json](audit-sample.json)).

**Correction (2026-12-19).** The pre-registration's limits say the questions "were written by one
person". They were written by Claude, which also wrote the codebook and labelled the reviews. The
pre-registration is left as committed. The consequence is a stronger limit than it states: one
model shaped the topics, the questions and the labels, and the blind audit tests only the labels.

## Agreement check

The author labels the 100 audit reviews blind, using the same codebook. Labels must not be
edited before agreement is computed. `node scripts/eval-agreement.mjs` reports:

- micro-averaged Cohen's κ over the 2,500 (review, tag) presence decisions;
- κ per tag, for tags with at least 5 positives;
- polarity agreement on the tags both labellers gave.

If micro κ < 0.60, every retrieval result is reported as provisional, and the release decision
waits for a reconciled label set.

**Result (2026-12-18):** micro κ **0.86** (95% CI 0.82–0.90) over 2,500 decisions; observed
agreement 97.9%. Claude gave 201 tags, the author 217, and 183 were shared. Polarity agreed on
all 183. Every tag with at least 5 positives has κ ≥ 0.70. The weakest is `usability` (0.71):
the author applied it 23 times and Claude 14, all 14 inside the author's 23. Claude's labels
under-tag usability, so usability questions have slightly incomplete relevance sets. Every system
is scored against the same sets, but the effect on each hasn't been measured. Labels are usable as they stand; no reconciliation was needed.
Details in [agreement.json](agreement.json); the author's labels are in
[labels-author.tsv](labels-author.tsv), committed unedited.
