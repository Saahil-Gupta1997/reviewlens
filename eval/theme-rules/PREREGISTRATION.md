# Theme rules: test plan

Written 2026-12-19, before any theme rule was changed and before any review from the test apps
was read. It implements [Gate 2](../../docs/delivery.md#launch-plan).

## Question

Do the improved theme rules find and rank complaints well enough, on an app they weren't built on,
to be shown as evidence?

## Pass bar

All three, on the test app:

| Measure | Bar |
| --- | --- |
| Complaints caught: share of labelled (review, theme) complaints the rules also flag | ≥ 70% |
| Flags correct: share of flagged (review, theme) complaints the labels agree with | ≥ 70% |
| Top complaint: the rules' most frequent complaint theme is also the labels' most frequent, or within 10% of it | Yes |

A labelled complaint that fits no theme is tagged `other` and counts as **missed**. A product
manager doesn't care why a complaint is absent.

Intervals (95%, 10,000 bootstrap resamples over reviews) are reported. The point estimates decide.

## Attempts

Two at most. A failed attempt makes its app development data, so the second uses the second drawn
app. If both fail, the complaint ranking is removed from the product.

## Apps

- **Development:** K-9 Mail (already labelled), plus four apps from the end of the draw, which may be
  read to build vocabulary.
- **Test:** drawn at random by [draw.mjs](draw.mjs) (seed 20261219) from apps in the same dataset
  with at least 1,000 reviews of five words or more and at least 300 one- or two-star reviews.
  System services, root tools, lock screens, widgets, wallpapers, emulators and games are excluded,
  because ReviewLens is for teams whose app people open to do a task. The exclusions were chosen from
  package names and counts.
- **Sample:** 600 reviews of five words or more, drawn with the same seed. Reviews not in English are
  marked and dropped, since the product supports English only.

## Order of work

1. Commit this plan and the draw.
2. Improve the rules on development apps only. Commit. **The rules are then frozen.**
3. Label the test sample from its text alone: no star rating, no rule output. Commit the labels.
4. Run the frozen rules once. Report the result either way.

The rules may use a review's star rating, because the product has it.

## What each theme means

Labels use these definitions. `-` marks a complaint and `+` praise; a request for something missing is
a complaint. A review can carry several themes.

| Theme | Covers |
| --- | --- |
| `login` | Signing in, accounts, passwords, verification codes, being logged out |
| `performance` | Speed, lag, slow loading, freezing |
| `reliability` | Crashes, force closes, errors, bugs, or something that doesn't work or stopped working. Used as well as a more specific theme, not instead of it |
| `connectivity` | Connections, networks, servers, syncing, content not refreshing |
| `notifications` | Alerts, sounds and badges that tell the user something happened |
| `updates` | A new version made something better or worse |
| `usability` | Ease or difficulty of use, navigation, controls |
| `design` | Looks, layout, themes, fonts, icons |
| `features` | Something missing, removed or asked for; options and settings |
| `compatibility` | A named device, system version, screen size or storage card |
| `content` | Accuracy, amount or quality of what the app shows or produces |
| `data` | Lost, deleted or corrupted data, files or settings |
| `export` | Downloading, saving, exporting, sharing files |
| `ads` | Advertising |
| `price` | Cost, value, free or paid |
| `billing` | Payments, charges, refunds |
| `privacy` | Privacy, permissions, security, spam |
| `support` | Developers or support staff responding, or not |
| `battery` | Battery, data or storage use |
| `sound` | Audio quality or volume |
| `other` | A complaint that fits none of these |

## Known limits, before the result

- Claude writes the rules and the labels. Labelling after the rules are frozen stops the rules being
  fitted to the labels, but the labels could lean towards what the rules look for. An audit by the
  author would test that.
- One app, and Android reviews from 2016–2017.
- 70% is a judgement about what a product manager could defend in a meeting.
