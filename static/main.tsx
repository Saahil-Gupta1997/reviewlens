import { createRoot } from "react-dom/client";
import "../app/globals.css";
import "./static.css";
import Workspace from "@/components/reviewlens/workspace";
import {
  handleWorkspaceRequest,
  installFetchAdapter,
  localStore,
} from "@/lib/reviewlens/browser-api";

const REPO = "https://github.com/Saahil-Gupta1997/reviewlens";
const STORAGE_KEY = "reviewlens-static-demo-v1";

// First visit: open straight into the fictional demo dataset instead of an empty workspace.
const firstVisit = localStorage.getItem(STORAGE_KEY) === null;
const store = localStore(STORAGE_KEY);
if (firstVisit)
  handleWorkspaceRequest(store, {
    method: "POST",
    body: { action: "demo", uploadId: "demo-dataset" },
  });
installFetchAdapter(store);

function DemoBanner() {
  return (
    <div className="static-demo-banner" role="note">
      <span>
        <strong>Live demo.</strong> Basic analysis runs entirely in your browser;
        data stays on this device. OpenAI mode needs the full app.
      </span>
      <span className="static-demo-links">
        <a href={`${REPO}/blob/main/docs/case-study.md`}>Case study</a>
        <a href={`${REPO}/blob/main/docs/evaluation.md`}>Evaluation</a>
        <a href={REPO}>Source</a>
      </span>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <>
    <DemoBanner />
    <Workspace staticDemo />
  </>,
);
