// Records the real workspace UI, driven through the static demo build, as captioned frames
// and a GIF. Every frame is a screenshot of the running app; only the caption bar is added.
//
//   npm run build:static
//   node scripts/capture-ui.mjs        # needs Chrome or Edge (or CHROME_PATH) and ffmpeg
//
// Output: work/ui-frames/*.png, docs/demo/reviewlens-ui.gif, docs/demo/reviewlens-ui.png
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const WIDTH = 1280,
  HEIGHT = 800,
  APP_PORT = 4174,
  CDP_PORT = 9333,
  SECONDS_PER_FRAME = 3.5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function browserPath() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw Error("No Chrome or Edge found. Set CHROME_PATH.");
  return found;
}
function stop(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32")
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
  else child.kill("SIGTERM");
}
async function until(check, what, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch {
      // not ready yet
    }
    await sleep(150);
  }
  throw Error("Timed out waiting for " + what);
}

if (!existsSync("dist-static/index.html"))
  throw Error("Run `npm run build:static` first.");
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "preview",
    "--config",
    "vite.static.config.ts",
    "--host",
    "127.0.0.1",
    "--port",
    String(APP_PORT),
    "--strictPort",
  ],
  { stdio: "ignore" },
);
const profile = await mkdtemp(path.join(tmpdir(), "reviewlens-capture-"));
const browser = spawn(
  browserPath(),
  [
    "--headless=new",
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${profile}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ],
  { stdio: "ignore" },
);

try {
  const app = `http://127.0.0.1:${APP_PORT}/`;
  await until(async () => (await fetch(app)).ok, "the static demo server");
  const target = await until(async () => {
    const list = await (
      await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)
    ).json();
    return list.find((t) => t.type === "page");
  }, "the browser");

  // Minimal DevTools protocol client.
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 0;
  const pending = new Map();
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const p = pending.get(message.id);
    if (!p) return;
    pending.delete(message.id);
    if (message.error) p.reject(Error(message.error.message));
    else p.resolve(message.result);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails)
      throw Error(r.exceptionDetails.exception?.description || expression);
    return r.result.value;
  };
  // Find by visible text: el('button', 'Ask ReviewLens').
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.el = (sel, text) => [...document.querySelectorAll(sel)]
      .find((e) => !text || e.textContent.trim().includes(text));`,
  });
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const has = (text) =>
    evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`);
  const waitText = (text) => until(() => has(text), JSON.stringify(text));
  async function click(find) {
    const at = await until(
      () =>
        evaluate(`(() => {
          const e = ${find};
          if (!e) return null;
          e.scrollIntoView({ block: "center" });
          const b = e.getBoundingClientRect();
          return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        })()`),
      find,
    );
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
      await send("Input.dispatchMouseEvent", {
        type,
        x: at.x,
        y: at.y,
        button: "left",
        clickCount: 1,
      });
    await sleep(300);
  }
  async function ask(question, expect) {
    await click(`el('textarea')`);
    await evaluate(`el('textarea').select()`);
    await send("Input.insertText", { text: question });
    await click(`el('button.btn.primary', 'Ask ReviewLens')`);
    await waitText(expect);
    await evaluate(`(() => {
      const p = el('.answer-panel');
      window.scrollTo(0, p.getBoundingClientRect().top + scrollY - 24);
    })()`);
    await sleep(300);
  }

  const frames = [];
  async function frame(caption) {
    await evaluate(`(() => {
      let bar = document.getElementById("capture-caption");
      if (!bar) {
        bar = document.createElement("div");
        bar.id = "capture-caption";
        bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:2147483647;" +
          "display:flex;gap:18px;align-items:center;padding:16px 32px;" +
          "background:rgba(15,23,42,.95);color:#f8fafc;" +
          "font:500 21px/1.35 system-ui,'Segoe UI',sans-serif";
        bar.append(document.createElement("b"), document.createElement("span"));
        bar.firstChild.style.color = "#93c5fd";
        document.body.append(bar);
      }
      bar.firstChild.textContent = ${JSON.stringify(`${frames.length + 1} / 7`)};
      bar.lastChild.textContent = ${JSON.stringify(caption)};
    })()`);
    await sleep(200);
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    const file = `work/ui-frames/${String(frames.length + 1).padStart(2, "0")}.png`;
    await writeFile(file, Buffer.from(data, "base64"));
    frames.push(file);
    console.log("captured", file, "-", caption);
  }

  await mkdir("work/ui-frames", { recursive: true });
  await send("Page.navigate", { url: app });
  await waitText("Leading complaints");
  await evaluate("localStorage.clear()");
  await send("Page.reload");
  await waitText("Leading complaints");

  await frame(
    "20 fictional reviews, analysed in your browser. Every number is computed in code.",
  );
  await click(`el('[role=tab]', 'Ask ReviewLens')`);
  await ask("What percentage are two-star?", "4 of 20 reviews");
  await frame("A calculation shows its denominator: 4 of 20 reviews, not a sample.");
  await ask(
    "What negative do most people point to?",
    "most frequently identified complaint",
  );
  await frame(
    "Complaints are ranked over every review, and marked limited: the theme rules missed their accuracy bar.",
  );
  await click(`el('button.citation-pill')`);
  await waitText("Source review");
  await sleep(500);
  await frame("Every finding opens the exact review it came from.");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape" });
  await sleep(500);
  await ask("What are EU customers saying about login?", "EU");
  await frame(
    "Scope from plain English: only EU reviews are searched. Matches not checked as on-topic say so.",
  );
  await click(`el('[role=tab]', 'Compare')`);
  await sleep(600);
  await evaluate("window.scrollTo(0, el('[role=tablist]').getBoundingClientRect().top + scrollY - 24)");
  await frame("Compare versions over the same scope. Differences are observational, not causal.");
  await click(`el('[role=tab]', 'Quality')`);
  await click(`el('button', 'Run acceptance checks')`);
  await until(
    () => evaluate(`/24\\s*(\\/|of)\\s*24/.test(document.body.innerText)`),
    "acceptance results",
  );
  await evaluate("window.scrollTo(0, el('[role=tablist]').getBoundingClientRect().top + scrollY - 24)");
  await sleep(300);
  await frame("24 acceptance checks run in the page: calculations, scope, abstention, import.");
  ws.close();

  await copyFile(frames[2], "docs/demo/reviewlens-ui.png");
  const ffmpeg = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-framerate",
      `1/${SECONDS_PER_FRAME}`,
      "-i",
      "work/ui-frames/%02d.png",
      "-vf",
      "scale=1000:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none",
      "-loop",
      "0",
      "docs/demo/reviewlens-ui.gif",
    ],
    { stdio: "inherit" },
  );
  if (ffmpeg.error || ffmpeg.status !== 0)
    console.log("ffmpeg unavailable: frames are in work/ui-frames/.");
  else console.log("Wrote docs/demo/reviewlens-ui.gif and docs/demo/reviewlens-ui.png");
} finally {
  stop(browser);
  stop(server);
  await sleep(500);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
