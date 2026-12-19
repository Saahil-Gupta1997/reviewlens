// The static demo's in-browser implementation of the workspace API contract.
import test from "node:test";
import assert from "node:assert/strict";
import {
  handleWorkspaceRequest,
  installFetchAdapter,
  localStore,
  memoryStore,
  STATIC_DEMO_NOTICE,
} from "../work/browser-api.mjs";

const call = (store, body, query = "") =>
  handleWorkspaceRequest(store, {
    method: body ? "POST" : "GET",
    query,
    body,
  });
function withDemo() {
  const store = memoryStore();
  const r = call(store, { action: "demo", uploadId: "demo-1" });
  assert.equal(r.status, 201);
  return store;
}

test("demo import is persisted and idempotent", () => {
  const store = withDemo();
  assert.equal(call(store, { action: "demo", uploadId: "demo-1" }).status, 200);
  const list = call(store).body;
  assert.equal(list.datasets.length, 1);
  assert.equal(list.datasets[0].count, 20);
  assert.equal(list.datasets[0].reviews, undefined, "list omits review bodies");
  assert.equal(list.settings.configured, false);
  assert.equal(call(store, undefined, "?dataset=demo-1").body.dataset.reviews.length, 20);
});

test("calculations answer exactly, with their denominator", () => {
  const store = withDemo();
  const a = call(store, {
    action: "ask",
    datasetId: "demo-1",
    question: "What percentage are two-star?",
  }).body;
  assert.equal(a.status, "supported");
  assert.equal(a.metric.numerator, 4);
  assert.equal(a.metric.denominator, 20);
});

test("AI mode is refused for evidence questions but never blocks a calculation", () => {
  const store = withDemo();
  const evidence = call(store, {
    action: "ask",
    datasetId: "demo-1",
    question: "What are customers saying about login?",
    useAI: true,
  });
  assert.equal(evidence.status, 400);
  assert.equal(evidence.body.error, STATIC_DEMO_NOTICE.openai);
  const calc = call(store, {
    action: "ask",
    datasetId: "demo-1",
    question: "How many reviews are there?",
    useAI: true,
  });
  assert.equal(calc.status, 200);
  assert.equal(calc.body.metric.value, 20);
});

test("on-device search, indexing and key storage are refused with a reason", () => {
  const store = withDemo();
  const device = call(store, {
    action: "ask",
    datasetId: "demo-1",
    question: "Anything about login?",
    searchMode: "device",
  });
  assert.equal(device.status, 400);
  assert.equal(device.body.error, STATIC_DEMO_NOTICE.device);
  assert.equal(call(store, { action: "index", datasetId: "demo-1" }).status, 400);
  const key = call(store, { action: "settings", key: "sk-not-stored-0123456789" });
  assert.equal(key.status, 400);
  assert.equal(key.body.error, STATIC_DEMO_NOTICE.settings);
  assert.doesNotMatch(JSON.stringify(store.read()), /sk-not-stored/);
});

test("filters are validated by the same rules as the Worker", () => {
  const store = withDemo();
  for (const filters of [
    { rating: "6" },
    { from: "2026-02-30" },
    { from: "2026-03-01", to: "2026-01-01" },
    [],
  ]) {
    const r = call(store, {
      action: "ask",
      datasetId: "demo-1",
      question: "How many reviews are there?",
      filters,
    });
    assert.equal(r.status, 400, JSON.stringify(filters));
  }
});

test("history, feedback and deletion behave like the Worker", () => {
  const store = withDemo();
  const a = call(store, {
    action: "ask",
    datasetId: "demo-1",
    question: "What is the average rating?",
  }).body;
  assert.equal(
    call(store, { action: "feedback", datasetId: "demo-1", answerId: a.id, feedback: "useful" }).status,
    200,
  );
  assert.equal(
    call(store, { action: "feedback", datasetId: "demo-1", answerId: a.id, feedback: "great" }).status,
    400,
  );
  const history = call(store, undefined, "?dataset=demo-1").body.history;
  assert.equal(history[0].id, a.id);
  assert.equal(history[0].feedback, "useful");
  assert.equal(call(store, { action: "delete", datasetId: "demo-1" }).status, 200);
  assert.equal(call(store, undefined, "?dataset=demo-1").status, 404);
  assert.equal(store.read().answers.length, 0, "answers deleted with their dataset");
  assert.equal(call(store, { action: "ask", datasetId: "missing", question: "x" }).status, 404);
});

test("history is bounded per dataset", () => {
  const store = withDemo();
  for (let i = 0; i < 55; i++)
    call(store, { action: "ask", datasetId: "demo-1", question: "How many reviews are there?" });
  assert.equal(store.read().answers.length, 50);
});

test("malformed requests return errors, not exceptions", () => {
  const store = memoryStore();
  assert.equal(handleWorkspaceRequest(store, { method: "POST", body: null }).status, 400);
  assert.equal(call(store, { action: "nope" }).status, 400);
  assert.equal(call(store, { action: "import", filename: "x.csv" }).status, 400);
  assert.equal(call(store, { action: "demo", uploadId: "bad id!" }).status, 400);
});

test("a full browser store reports a recoverable error", () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {
      throw new DOMException("quota", "QuotaExceededError");
    },
  };
  try {
    const r = call(localStore(), { action: "demo", uploadId: "demo-1" });
    assert.equal(r.status, 507);
    assert.match(r.body.error, /storage is full/);
  } finally {
    delete globalThis.localStorage;
  }
});

test("the fetch adapter answers only the workspace API and passes everything else through", async () => {
  const original = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (input) => {
    seen.push(String(input));
    return new Response("network");
  };
  try {
    installFetchAdapter(memoryStore());
    const created = await fetch("http://demo.test/reviewlens/api/workspace", {
      method: "POST",
      body: JSON.stringify({ action: "demo", uploadId: "demo-1" }),
    });
    assert.equal(created.status, 201);
    const list = await (await fetch("http://demo.test/api/workspace")).json();
    assert.equal(list.datasets.length, 1);
    assert.equal(await (await fetch("http://demo.test/favicon.svg")).text(), "network");
    assert.deepEqual(seen, ["http://demo.test/favicon.svg"]);
    const aborted = new AbortController();
    aborted.abort();
    await assert.rejects(
      fetch("http://demo.test/api/workspace", { signal: aborted.signal }),
      { name: "AbortError" },
    );
  } finally {
    globalThis.fetch = original;
  }
});
