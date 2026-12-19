# Postmortems

Five defects, two root causes. Four of the five showed confidence the code had not earned.
The other was a code path no test executed.

| # | Defect | Severity | Root cause | State |
| --- | --- | --- | --- | --- |
| [PM-1](#pm-1) | Rating questions returned wrong counts labelled "supported" | High | Confidence came from which branch ran, not how much of the question was understood | Fixed, regression-tested |
| [PM-2](#pm-2) | On-device model could not load in any browser; reported as a network problem | Critical (feature-level) | The feature was never executed, and the error handler guessed a cause | Fixed; feature then measured and cut |
| [PM-3](#pm-3) | AI answers labelled "supported" when only the quote was checked | Medium | Same as PM-1, in the generation path | Fixed, regression-tested |
| [PM-4](#pm-4) | Basic mode labelled off-topic word matches "supported" | High | Same as PM-1, hidden by a test set written in the product's own vocabulary | Fixed, regression-tested |
| [PM-5](#pm-5) | Complaint ranking labelled "supported" while missing most complaints | High | Same as PM-1: the counting was checked, the thing being counted was not | Label fixed, regression-tested; accuracy still below its bar |

---

<a id="pm-1"></a>
## PM-1: Rating conditions returned wrong counts

**Impact.** On a corpus with ratings `[5, 1, 5]`:

| Question | Returned | Correct |
| --- | --- | --- |
| "How many reviews are not five-star?" | 2 | **1** |
| "How many reviews are three-star or five-star?" | 0 | **2** |

Both were shown as `supported`, the status that means "this number is verified". This is the
worst damage class for this product: a confidently wrong number in the path the product exists
to make trustworthy.

**Detection.** Found by hand-checking an expected count against a fixture during a
walkthrough. A failing test was written before any fix.

**Root cause.** The parser took the first rating token and compared for equality, silently
dropping negation and alternatives. It answered anyway because confidence was attached to the
*code path*: any question reaching the calculation branch was marked `supported`. Nothing could
represent "I understood part of this question". Tests missed it because they were written for
the shapes the parser handled, not from the requirement.

**Fix.** Support exactly three rating conditions (exact, negated, explicit "or" alternatives).
Anything else (inequalities, compound conditions, ratings nested in averages or themes) gets a
clarification question instead of a number. Unrated reviews are excluded from rating matches;
percentage denominators stay as all reviews in scope, and the answer says so.

**Regression tests.** _rating questions preserve negation and explicit alternatives_ ·
_ambiguous rating expressions clarify instead of silently calculating_ · _low rated share and
average handle unrated records_ · _rating conditions remain deterministic through every answer
mode_ (Basic, on-device and OpenAI give identical numbers with the provider budget exhausted).

**Carried forward.** Every calculation path got an explicit clarification branch, now applied
to scope, date and comparison parsing too. Acceptance cases are written from requirements, not
the implementation.

---

<a id="pm-2"></a>
## PM-2: The on-device model could never have loaded

**Impact.** The worker imported Transformers.js from `dist/transformers.web.js`, the package's
declared browser export. That file isn't self-contained: it has an unresolved bare specifier
(`onnxruntime-common`), so the dynamic `import()` threw before any model download began. The
feature could not start in any browser. It shipped off by default behind a "limited evidence"
label, and the Basic fallback worked, so users lost a feature, not data.

**Why it went unnoticed.** The catch block mapped any error it didn't recognise to "check your
connection and allow downloads from Hugging Face and jsDelivr". The authoring sandbox really
did lack model access, so that explanation fit what everyone saw. The project's own documents
repeated it as the cause.

**Root cause.** The feature had never been executed. Tests used synthetic vectors and covered
chunking, cosine, ranking and the message protocol, all of which were correct. The one line
carrying the integration risk was the one line no test touched.

**Fix.**
- Import the self-contained `dist/transformers.min.js`, with a comment explaining why.
- Move diagnosis into `describeFailure()`. It names only conditions it actually recognises and
  otherwise says "could not load" and shows the real message. Four tests include the exact
  `SyntaxError` above.
- Add a standalone harness (`scripts/device-harness/`) to reproduce a real run.

Verified by execution: 24 reviews indexed on Chrome 152, seven queries at 22–38 ms.

**What it revealed.** With loading fixed, the feature could be measured for the first time.
It [missed its release gate](evaluation.md#results-development-split). Two failures were
stacked, and the first hid the second.

**Still open.** A CI job that loads the runtime in a real browser.

**Lesson.** "We couldn't test it in this environment" deserves the same scepticism as any
other unverified claim. Checking would have taken an hour.

---

<a id="pm-3"></a>
## PM-3: AI answers labelled "supported" when only the quote was checked

**Impact.** The OpenAI path set `status: "supported"` whenever one model-supplied quote of 10+
characters matched source text, and its summary said "AI found N supported review examples".
Matching proves the quote exists. It says nothing about whether the quote supports the model's
claim, so a genuine "Login fails every morning" quote paired with "customers are delighted with
login" would have been presented as supported. No live-provider run had happened, so no real
user saw a wrong answer; the exposure was the label's meaning.

**Detection.** Code review on 2026-12-18, three months after PM-1's fix.

**Root cause.** The same as PM-1. Confidence came from reaching a code path, not from what was
verified. PM-1's action ("confidence is derived from how much was verified") was applied to the
rating parser but not audited across the other answer paths.

**Fix.** A new status, `interpreted` ("quotes verified · claims not checked"), for AI findings.
`supported` is reserved for results produced or matched entirely by code
([DEC-11](decisions.md#dec-11)). Regression test: _a verified quote never makes a model claim
'supported'_, which uses a claim that contradicts its genuine quote and fails on the previous
code.

**Carried forward.** Each answer path's status is now checked against one question: what did
code actually verify? Measuring claim support itself (a faithfulness evaluation) remains open
([ISS-04](risks.md#issues)).

<a id="pm-4"></a>
## PM-4: Basic mode labelled off-topic word matches "supported"

**Impact.** Asked _"Do users like the cryptocurrency wallet?"_ about an email app, basic mode
returned eight reviews and labelled the answer `supported`. On 1,560 real reviews it did this
for 6 of 8 off-topic questions. When a question named no theme in the taxonomy, three reviews
sharing any word, such as "users", counted as support. Basic mode is the default and the live
demo, so this is the label most readers would see.

**Detection.** The [app-reviews study](evaluation.md#the-2026-12-study-real-reviews) on
2026-12-18, which recorded the whole answer path's status for every question, not only the
retriever's ranking. The 24 acceptance checks and the 24-review fixture never caught it: both
were written with the taxonomy's own vocabulary, so a question with no known theme and a
spurious word match never occurred in them.

**Root cause.** PM-1's again, a third time. After PM-3, every answer path was audited with one
question: what did code verify? This path passed the audit because a word match counts as
"matched by code" ([RISK-12](risks.md#ai-failure-modes-and-their-controls)). The control was
defined loosely enough to let it through.

**Fix.** An evidence answer is `supported` only when at least three cited reviews were
classified under a theme the question names; anything else is `limited`, and its summary says
the reviews share words with the question but weren't checked as on topic
([DEC-14](decisions.md#dec-14)). All 8 off-topic questions are now `limited`. Regression test:
_word overlap alone never makes an evidence answer 'supported' (ISS-10)_, which fails on the
previous engine.

**Carried forward.** A fictional test set inherits its author's blind spots. Behaviour checks
now run on real reviews as well: `scripts/eval-lexical.mjs` records every answer's status on
the real corpus, before and after each change.

<a id="pm-5"></a>
## PM-5: Complaint ranking labelled "supported" while missing most complaints

**Impact.** On 1,560 real reviews the app named crashes as the top complaint, marked "Evidence
available". By the labels it was syncing, with nearly twice as many. The rules behind the ranking had
caught 22% of the complaints. The product has no users yet, but this is its main answer.

**Detection.** Writing the [product brief](product-brief.md) on 2026-12-19 raised the question of what
the product is worth, and nobody had measured the rules that produce every complaint count.

**Root cause.** PM-1's again. The arithmetic was exact and tested, so the answer counted as verified.
What it counted had never been checked. The demo hid this, because its fictional reviews use the
rules' own words.

**The first fix was wrong too.** It kept the top label when the rules found a complaint in at least
70% of low-rated reviews. That measures whether the rules find something, not whether they are right.
On the test app they found something in 95% of low-rated reviews and a third of their flags were
wrong, so the label would have come back.

**Fix.** Theme-based answers, including comparisons that list theme changes, stay `limited` until the rules pass on an app they've never seen
([DEC-15](decisions.md#dec-15)). Regression tests: _theme counts and rankings stay 'limited' until the
rules pass on an unseen app (ISS-12)_ and _the accuracy shown to users is the measured accuracy of
these exact rules_.

**Carried forward.** A label must rest on a measurement of the thing it describes. A convenient signal
that moves with it isn't enough.
