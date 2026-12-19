// The public demo and the full app share one interface, but only the full app has a server,
// sign-in and stored keys. Each version may only describe itself.
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Workspace, { SettingsPanel } from "../work/workspace.mjs";

const render = (component, props) =>
  renderToStaticMarkup(createElement(component, props));
const settings = (staticDemo) =>
  render(SettingsPanel, {
    staticDemo,
    configuration: { configured: false, model: "gpt-4.1-mini" },
    usage: null,
    onSaved() {},
  });

test("the demo's settings claim no sign-in, server checks or key storage", () => {
  const demo = settings(true);
  assert.doesNotMatch(
    demo,
    /signed-in|identity|ownership|encrypted|Private by default/i,
  );
  assert.match(demo, /no account and no server/);
  // No field that invites a visitor to type a key the demo would refuse.
  assert.doesNotMatch(demo, /<input|<button/);
});

test("the full app keeps its sign-in, ownership and key statements", () => {
  const app = settings(false);
  assert.match(app, /signed-in identity/);
  assert.match(app, /Keys are encrypted before storage/);
  assert.match(app, /type="password"/);
});

test("the masthead says where the data is", () => {
  assert.match(
    render(Workspace, { staticDemo: true }),
    /Saved in this browser/,
  );
  assert.doesNotMatch(
    render(Workspace, { staticDemo: true }),
    /Private workspace|Saved privately/,
  );
  assert.match(render(Workspace, {}), /Private workspace/);
});
