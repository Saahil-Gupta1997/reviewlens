/**
 * The workspace API contract (app/api/workspace/route.ts), implemented in the browser for
 * the static demo. Basic analysis only: datasets live in the visitor's own browser, so
 * there is no server, no tenancy and nothing shared to protect (docs/decisions.md, DEC-12).
 *
 * Calculations, parsing, ingestion and filter validation are the same modules the Worker
 * uses. Only storage differs, and OpenAI and on-device modes are refused with a reason.
 */
import { parseFile, normalizeImport, LIMITS } from "./ingest";
import { answerQuestion, METHOD } from "./intelligence";
import { demoReviews } from "./demo";
import { runEvaluation } from "./evaluate";
import { parseFilters, FilterError } from "./filters";
import type { Answer, Dataset, Mapping, Review } from "./types";

type Evaluation = ReturnType<typeof runEvaluation>;
type StoredDataset = Dataset & { reviews: Review[] };
type StoredAnswer = {
  id: string;
  datasetId: string;
  createdAt: string;
  payload: Answer;
  feedback: string | null;
};
export type DemoState = {
  version: 1;
  datasets: StoredDataset[];
  answers: StoredAnswer[];
  evaluations: Evaluation[];
};
export interface DemoStore {
  read(): DemoState;
  write(state: DemoState): void;
}
export type DemoResponse = { status: number; body: unknown };

const HISTORY_PER_DATASET = 50;
const empty = (): DemoState => ({
  version: 1,
  datasets: [],
  answers: [],
  evaluations: [],
});

export const STATIC_DEMO_NOTICE = {
  openai:
    "OpenAI mode needs your own API key and runs in the full app (npm run demo). This static demo runs Basic analysis only.",
  device:
    "On-device semantic search was tested and cut because indexing took too long. It is not part of this demo.",
  settings:
    "API keys are never stored in the static demo. Run the full app locally to use OpenAI mode.",
};

class DemoError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export function memoryStore(initial: DemoState = empty()): DemoStore {
  let state = structuredClone(initial);
  return {
    read: () => structuredClone(state),
    write: (next) => {
      state = structuredClone(next);
    },
  };
}

export function localStore(key = "reviewlens-static-demo-v1"): DemoStore {
  return {
    read() {
      try {
        const value = JSON.parse(localStorage.getItem(key) || "null");
        return value?.version === 1 ? value : empty();
      } catch {
        return empty();
      }
    },
    write(state) {
      try {
        localStorage.setItem(key, JSON.stringify(state));
      } catch {
        throw new DemoError(
          "This browser's storage is full. Delete a dataset and retry.",
          507,
        );
      }
    },
  };
}

const meta = (d: StoredDataset): Dataset => {
  const copy: Dataset = { ...d };
  delete copy.reviews;
  return copy;
};
const newest = <T extends { createdAt: string }>(a: T, b: T) =>
  b.createdAt.localeCompare(a.createdAt);

function owned(state: DemoState, id: unknown) {
  const d = state.datasets.find((x) => x.id === id);
  if (!d) throw new DemoError("Dataset not found.", 404);
  return d;
}

function filters(value: unknown) {
  try {
    return parseFilters(value);
  } catch (e) {
    if (e instanceof FilterError) throw new DemoError(e.message);
    throw e;
  }
}

function get(store: DemoStore, query: string): DemoResponse {
  const state = store.read(),
    id = new URLSearchParams(query).get("dataset");
  if (id) {
    const d = owned(state, id);
    return {
      status: 200,
      body: {
        dataset: d,
        history: state.answers
          .filter((a) => a.datasetId === id)
          .sort(newest)
          .slice(0, HISTORY_PER_DATASET)
          .map((a) => ({ ...a.payload, feedback: a.feedback })),
        indexed: 0,
      },
    };
  }
  return {
    status: 200,
    body: {
      datasets: [...state.datasets].sort(newest).slice(0, 20).map(meta),
      settings: {
        configured: false,
        keyInvalid: false,
        model: "gpt-4.1-mini",
        embeddingModel: "text-embedding-3-small",
      },
      usage: null,
      evaluation: [...state.evaluations].sort(newest)[0] || null,
    },
  };
}

function post(store: DemoStore, body: Record<string, unknown>): DemoResponse {
  const state = store.read();
  if (body.action === "settings")
    throw new DemoError(STATIC_DEMO_NOTICE.settings);
  if (body.action === "import" || body.action === "demo") {
    if (body.name !== undefined && typeof body.name !== "string")
      throw new DemoError("Give this dataset a valid name.");
    const name = String(
      body.name ||
        (body.action === "demo" ? "Release feedback · demo" : "Uploaded reviews"),
    )
      .trim()
      .slice(0, 100);
    if (!name) throw new DemoError("Give this dataset a name.");
    const uploadId = String(body.uploadId || crypto.randomUUID());
    if (!/^[a-zA-Z0-9-]{1,80}$/.test(uploadId))
      throw new DemoError("Upload identifier is invalid.");
    const existing = state.datasets.find((d) => d.id === uploadId);
    if (existing)
      return {
        status: 200,
        body: {
          id: uploadId,
          issues: [],
          accepted: existing.count,
          rejected: existing.rejected,
          duplicates: existing.duplicates,
        },
      };
    if (state.datasets.length >= LIMITS.datasets)
      throw new DemoError(
        "You can save up to 20 datasets. Delete an unused dataset first.",
      );
    let result: {
      reviews: Review[];
      issues: { row: number; message: string; level?: "warning" | "error" }[];
      duplicates: number;
    };
    let filename = "reviewlens_demo_reviews.csv";
    if (body.action === "demo")
      result = {
        reviews: demoReviews().map((r) => ({ ...r, id: crypto.randomUUID() })),
        issues: [],
        duplicates: 0,
      };
    else {
      if (typeof body.content !== "string" || typeof body.filename !== "string")
        throw new DemoError("Choose a review file.");
      filename = body.filename.slice(0, 160);
      try {
        result = normalizeImport(
          parseFile(body.content, filename),
          body.mapping as Mapping,
        );
      } catch (e) {
        throw new DemoError(e instanceof Error ? e.message : "Invalid upload.");
      }
    }
    if (!result.reviews.length)
      throw new DemoError(
        `No valid reviews were found. ${result.issues
          .slice(0, 3)
          .map((x) => `Row ${x.row}: ${x.message}`)
          .join(" ")}`,
      );
    state.datasets.push({
      id: uploadId,
      name,
      filename,
      createdAt: new Date().toISOString(),
      count: result.reviews.length,
      rejected: result.issues.filter((i) => i.level !== "warning").length,
      duplicates: result.duplicates,
      method: METHOD,
      reviews: result.reviews,
    });
    store.write(state);
    return {
      status: 201,
      body: {
        id: uploadId,
        issues: result.issues.slice(0, 50),
        accepted: result.reviews.length,
        duplicates: result.duplicates,
      },
    };
  }
  if (body.action === "evaluate") {
    const evaluation = runEvaluation();
    state.evaluations = [evaluation, ...state.evaluations].slice(0, 10);
    store.write(state);
    return { status: 200, body: evaluation };
  }
  if (typeof body.datasetId !== "string")
    throw new DemoError("Choose a dataset.");
  if (body.action === "delete") {
    owned(state, body.datasetId);
    state.datasets = state.datasets.filter((d) => d.id !== body.datasetId);
    state.answers = state.answers.filter((a) => a.datasetId !== body.datasetId);
    store.write(state);
    return { status: 200, body: { deleted: true } };
  }
  const dataset = owned(state, body.datasetId);
  if (body.action === "feedback") {
    if (!["useful", "incorrect", "unsupported"].includes(String(body.feedback)))
      throw new DemoError("Choose a valid feedback type.");
    const answer = state.answers.find(
      (a) => a.id === body.answerId && a.datasetId === dataset.id,
    );
    if (!answer) throw new DemoError("Answer not found.", 404);
    answer.feedback = String(body.feedback);
    store.write(state);
    return { status: 200, body: { saved: true } };
  }
  if (body.action === "index") throw new DemoError(STATIC_DEMO_NOTICE.openai);
  if (body.action === "ask") {
    if (
      typeof body.question !== "string" ||
      !body.question.trim() ||
      body.question.length > 1000
    )
      throw new DemoError("Enter a question of up to 1,000 characters.");
    if (body.searchMode === "device")
      throw new DemoError(STATIC_DEMO_NOTICE.device);
    const started = performance.now();
    const a = answerQuestion(
      dataset.reviews,
      body.question,
      filters(body.filters),
    );
    // Same routing as the Worker: OpenAI is only consulted for evidence questions, so
    // calculations still answer when AI mode is selected.
    if (
      body.useAI &&
      a.count > 0 &&
      a.intent === "Review evidence" &&
      a.status !== "clarify" &&
      a.status !== "unsupported"
    )
      throw new DemoError(STATIC_DEMO_NOTICE.openai);
    a.latencyMs = Math.round(performance.now() - started);
    state.answers.push({
      id: a.id,
      datasetId: dataset.id,
      createdAt: a.createdAt,
      payload: a,
      feedback: null,
    });
    const mine = state.answers
      .filter((x) => x.datasetId === dataset.id)
      .sort(newest);
    const keep = new Set(mine.slice(0, HISTORY_PER_DATASET).map((x) => x.id));
    state.answers = state.answers.filter(
      (x) => x.datasetId !== dataset.id || keep.has(x.id),
    );
    store.write(state);
    return { status: 200, body: a };
  }
  throw new DemoError("Unknown operation.");
}

/** Handle one request against the workspace contract. Never throws. */
export function handleWorkspaceRequest(
  store: DemoStore,
  request: { method: string; query?: string; body?: unknown },
): DemoResponse {
  try {
    if (request.method === "GET") return get(store, request.query || "");
    const body = request.body;
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new DemoError("Request body must be a JSON object.");
    return post(store, body as Record<string, unknown>);
  } catch (e) {
    return e instanceof DemoError
      ? { status: e.status, body: { error: e.message } }
      : {
          status: 500,
          body: {
            error:
              "The operation could not be completed. Your existing datasets are safe. Please retry.",
          },
        };
  }
}

/**
 * Route the page's `fetch('/api/workspace…')` calls to the adapter. Every other request
 * goes to the network unchanged.
 */
export function installFetchAdapter(
  store: DemoStore,
  path = "/api/workspace",
) {
  const network = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input, init) => {
    const raw =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const url = new URL(raw, globalThis.location?.href);
    if (!url.pathname.endsWith(path)) return network(input, init);
    if (init?.signal?.aborted)
      throw new DOMException("The request was cancelled.", "AbortError");
    const method = (init?.method || "GET").toUpperCase();
    let body: unknown;
    if (method !== "GET")
      try {
        body = JSON.parse(String(init?.body ?? ""));
      } catch {
        body = null;
      }
    const result = handleWorkspaceRequest(store, {
      method,
      query: url.search,
      body,
    });
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { "Content-Type": "application/json" },
    });
  };
}
