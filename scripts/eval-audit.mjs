// Builds the blind-labelling page for the agreement check.
// Run scripts/eval-corpus.mjs first.
//
// Writes .cache/eval/audit/index.html (git-ignored: it contains review text). The page
// shows the 100 reviews in eval/app-reviews/audit-sample.json with the codebook, and never
// Claude's labels. Open it in a browser, tag each review, then Export: it downloads
// labels-author.tsv in the same format as eval/app-reviews/labels-claude.tsv.
import { mkdir, readFile, writeFile } from "node:fs/promises";

const read = async (p) => JSON.parse(await readFile(p, "utf8"));
const corpus = await read(".cache/eval/app-reviews/corpus.json");
const codebook = await read("eval/app-reviews/codebook.json");
const sample = await read("eval/app-reviews/audit-sample.json");

const byId = new Map(corpus.map((r) => [r.id, r]));
const reviews = sample.ids.map((id) => {
  const r = byId.get(id);
  if (!r) throw new Error(`audit id ${id} is not in the corpus`);
  return { id, rating: r.rating, text: r.text };
});

const data = {
  storageKey: `reviewlens-audit:${sample.version}:${codebook.version}`,
  rules: codebook.rules,
  tags: Object.entries(codebook.tags).map(([id, about]) => ({ id, about })),
  reviews,
};
// Embedded in a <script>: escape "<" so review text can never close the tag.
const json = JSON.stringify(data).replace(/</g, "\\u003c");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ReviewLens: blind labelling</title>
<style>
  :root { --ink:#1d1d1b; --muted:#66645e; --line:#d9d6cf; --bg:#faf9f6; --neg:#b3261e; --pos:#1e6b3a; --focus:#2f5fb3; }
  * { box-sizing: border-box; }
  body { margin:0; font:15px/1.5 system-ui, sans-serif; color:var(--ink); background:var(--bg); }
  main { max-width: 980px; margin: 0 auto; padding: 24px 20px 64px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .muted { color: var(--muted); }
  details { background:#fff; border:1px solid var(--line); border-radius:8px; padding:10px 14px; margin:14px 0; }
  summary { cursor:pointer; font-weight:600; }
  dl { display:grid; grid-template-columns: 130px 1fr; gap: 4px 12px; margin: 10px 0 0; }
  dt { font-weight:600; } dd { margin:0; color: var(--muted); }
  .card { background:#fff; border:1px solid var(--line); border-radius:10px; padding:18px 20px; margin-top:14px; }
  .meta { display:flex; justify-content:space-between; color:var(--muted); font-size:13px; }
  .text { font-size:17px; margin: 10px 0 4px; white-space: pre-wrap; }
  .tags { display:grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap:8px; margin-top:16px; }
  .tag { display:flex; justify-content:space-between; align-items:center; gap:6px; padding:7px 10px; border:1px solid var(--line);
         border-radius:6px; background:#fff; cursor:pointer; font:inherit; color:inherit; text-align:left; }
  .tag:focus-visible, button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .tag .state { font-weight:700; min-width: 1.2em; text-align:right; }
  .tag[data-state="-"] { border-color: var(--neg); background:#fbeceb; }
  .tag[data-state="-"] .state { color: var(--neg); }
  .tag[data-state="+"] { border-color: var(--pos); background:#e9f4ec; }
  .tag[data-state="+"] .state { color: var(--pos); }
  .about { font-size:13px; color:var(--muted); min-height: 2.6em; margin-top: 10px; }
  .nav { display:flex; gap:8px; align-items:center; margin-top:16px; flex-wrap: wrap; }
  button.btn { font:inherit; padding:7px 14px; border-radius:6px; border:1px solid var(--line); background:#fff; cursor:pointer; }
  button.primary { background: var(--ink); color:#fff; border-color: var(--ink); }
  .grid { display:grid; grid-template-columns: repeat(25, 1fr); gap:3px; margin-top:16px; }
  .cell { height:14px; border-radius:2px; background: var(--line); border:0; padding:0; cursor:pointer; }
  .cell.done { background: var(--ink); }
  .cell.here { outline: 2px solid var(--focus); outline-offset: 1px; }
  .status { margin-left:auto; color: var(--muted); }
</style>
</head>
<body>
<main>
  <h1>Blind labelling: 100 K-9 Mail reviews</h1>
  <p class="muted">Tag each review with the codebook, without looking at Claude's labels. Click a topic to cycle it:
  off, <b style="color:var(--neg)">−</b> (problem, complaint, missing feature or request),
  <b style="color:var(--pos)">+</b> (praise, or works well). A review with no specific topic gets no tags.
  Your work saves in this browser as you go. Use Next to confirm each review, including ones with no tags.
  Keys: ← and → move between reviews.</p>
  <details><summary>Codebook rules</summary><ol id="rules"></ol></details>
  <details><summary>Topic definitions</summary><dl id="defs"></dl></details>
  <section class="card" aria-live="polite">
    <div class="meta"><span id="pos"></span><span id="rating"></span></div>
    <p class="text" id="text"></p>
    <div class="tags" id="tags" role="group" aria-label="Topics"></div>
    <p class="about" id="about">Hover or focus a topic to see its definition.</p>
    <div class="nav">
      <button class="btn" id="prev">← Previous</button>
      <button class="btn primary" id="next">Confirm and next →</button>
      <span class="status" id="status"></span>
      <button class="btn" id="export">Export labels-author.tsv</button>
    </div>
    <div class="grid" id="grid" aria-label="Progress"></div>
  </section>
</main>
<script id="data" type="application/json">${json}</script>
<script>
const D = JSON.parse(document.getElementById("data").textContent);
const saved = JSON.parse(localStorage.getItem(D.storageKey) || "{}");
const state = { at: saved.at || 0, labels: saved.labels || {}, done: saved.done || {} };
const $ = (id) => document.getElementById(id);
const save = () => localStorage.setItem(D.storageKey, JSON.stringify(state));

for (const r of D.rules) { const li = document.createElement("li"); li.textContent = r; $("rules").append(li); }
for (const t of D.tags) {
  const dt = document.createElement("dt"); dt.textContent = t.id;
  const dd = document.createElement("dd"); dd.textContent = t.about;
  $("defs").append(dt, dd);
}
const buttons = D.tags.map((t) => {
  const b = document.createElement("button");
  b.className = "tag"; b.type = "button"; b.title = t.about;
  b.innerHTML = '<span class="name"></span><span class="state"></span>';
  b.querySelector(".name").textContent = t.id;
  const show = () => { $("about").textContent = t.id + ": " + t.about; };
  b.addEventListener("mouseenter", show); b.addEventListener("focus", show);
  b.addEventListener("click", () => {
    const id = D.reviews[state.at].id;
    const cur = state.labels[id] || {};
    const next = { "": "-", "-": "+", "+": "" }[cur[t.id] || ""];
    if (next) cur[t.id] = next; else delete cur[t.id];
    state.labels[id] = cur; save(); render();
  });
  $("tags").append(b);
  return b;
});
const cells = D.reviews.map((r, i) => {
  const c = document.createElement("button");
  c.className = "cell"; c.type = "button"; c.title = "Review " + (i + 1);
  c.addEventListener("click", () => { state.at = i; save(); render(); });
  $("grid").append(c);
  return c;
});
function render() {
  const r = D.reviews[state.at];
  const cur = state.labels[r.id] || {};
  $("pos").textContent = "Review " + (state.at + 1) + " of " + D.reviews.length + " · " + r.id;
  $("rating").textContent = "★".repeat(r.rating) + "☆".repeat(5 - r.rating);
  $("text").textContent = r.text;
  D.tags.forEach((t, i) => {
    const s = cur[t.id] || "";
    buttons[i].dataset.state = s;
    buttons[i].querySelector(".state").textContent = s === "-" ? "−" : s;
    buttons[i].setAttribute("aria-pressed", s ? "true" : "false");
    buttons[i].setAttribute("aria-label", t.id + (s === "-" ? ", negative" : s === "+" ? ", positive" : ", off"));
  });
  cells.forEach((c, i) => {
    c.classList.toggle("done", !!state.done[D.reviews[i].id]);
    c.classList.toggle("here", i === state.at);
  });
  const n = D.reviews.filter((x) => state.done[x.id]).length;
  $("status").textContent = n + " of " + D.reviews.length + " confirmed";
  $("prev").disabled = state.at === 0;
}
function go(step, confirm) {
  if (confirm) state.done[D.reviews[state.at].id] = true;
  state.at = Math.max(0, Math.min(D.reviews.length - 1, state.at + step));
  save(); render();
}
$("prev").addEventListener("click", () => go(-1, false));
$("next").addEventListener("click", () => go(1, true));
document.addEventListener("keydown", (e) => {
  if (e.target.closest && e.target.closest("summary")) return;
  if (e.key === "ArrowRight") go(1, true);
  if (e.key === "ArrowLeft") go(-1, false);
});
$("export").addEventListener("click", () => {
  const missing = D.reviews.filter((r) => !state.done[r.id]);
  if (missing.length && !confirm(missing.length + " reviews are not confirmed yet. Export anyway?")) return;
  const lines = ["id\\ttags"].concat(D.reviews.filter((r) => state.done[r.id]).map((r) => {
    const cur = state.labels[r.id] || {};
    return r.id + "\\t" + D.tags.filter((t) => cur[t.id]).map((t) => t.id + cur[t.id]).join(" ");
  }));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines.join("\\n") + "\\n"], { type: "text/tab-separated-values" }));
  a.download = "labels-author.tsv"; a.click();
});
render();
</script>
</body>
</html>
`;

await mkdir(".cache/eval/audit", { recursive: true });
await writeFile(".cache/eval/audit/index.html", html);
console.log(
  `Wrote .cache/eval/audit/index.html: ${reviews.length} reviews, ${data.tags.length} topics.`,
);
