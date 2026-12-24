import test from "node:test";
import assert from "node:assert/strict";
import { createScreenCapture, normalizeScreenRows } from "../src/screens/capture.mjs";
import { pairDevice, request, startHarness } from "./helpers/harness.mjs";

test("screen normalization accepts PowerShell single-object and array results", () => {
  const one = normalizeScreenRows({ name: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1920, height: 1080 });
  assert.deepEqual(one, [{ id: "screen-0", name: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1920, height: 1080 }]);
  const two = normalizeScreenRows([
    { name: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1920, height: 1080 },
    { name: "\\\\.\\DISPLAY2", primary: false, x: 1920, y: 0, width: 2560, height: 1440 },
  ]);
  assert.deepEqual(two.map((item) => item.id), ["screen-0", "screen-1"]);
  assert.equal(two[1].width, 2560);
  assert.equal(normalizeScreenRows([{ width: 0, height: 100 }]).length, 0);
  assert.equal(normalizeScreenRows(null).length, 0);
});

test("non-Windows hosts advertise no screen support", async () => {
  const capture = createScreenCapture({ platform: "linux" });
  assert.equal(capture.supported, false);
  assert.deepEqual(await capture.list(), []);
  await assert.rejects(() => capture.capture("screen-0"), (error) => error.code === "screen-unavailable");
  capture.dispose();
});

test("authenticated screens API lists monitors and returns JPEG frames", async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 0x01, 0x02]);
  let disposed = 0;
  const clicks = [];
  const typed = [];
  const keys = [];
  const screens = {
    supported: true,
    async list() { return [{ id: "screen-0", name: "DISPLAY1", primary: true, x: 0, y: 0, width: 1920, height: 1080 }, { id: "screen-1", name: "DISPLAY2", primary: false, x: 1920, y: 0, width: 2560, height: 1440 }]; },
    async capture(id) { if (id !== "screen-0") { const error = new Error("显示器不存在，请刷新显示器列表"); error.code = "invalid-argument"; throw error; } return jpeg; },
    async click(id, x, y, button) { clicks.push([id, x, y, button]); if (id === "screen-9") { const error = new Error("显示器不存在，请刷新显示器列表"); error.code = "invalid-argument"; throw error; } },
    async typeText(id, text) { typed.push([id, text]); },
    async pressKey(id, key) { keys.push([id, key]); },
    dispose() { disposed += 1; }
  };
  const harness = await startHarness({ screenCapture: screens });
  try {
    const anonymous = await request(harness.baseUrl, "/v1/screens");
    assert.equal(anonymous.status, 401);
    const paired = await pairDevice(harness);
    const host = await request(harness.baseUrl, "/v1/host", { token: paired.token });
    assert.equal(host.body.capabilities.screens, true);
    assert.equal(host.body.capabilities.screenInput, true);
    assert.equal(host.body.capabilities.screenKeyboard, true);
    const listed = await request(harness.baseUrl, "/v1/screens", { token: paired.token });
    assert.equal(listed.status, 200);
    assert.deepEqual(listed.body.screens.map((item) => item.id), ["screen-0", "screen-1"]);
    assert.equal(listed.body.screens[1].primary, false);
    const frame = await fetch(harness.baseUrl + "/v1/screens/screen-0/frame", { headers: { authorization: "Bearer " + paired.token } });
    assert.equal(frame.status, 200);
    assert.equal(frame.headers.get("content-type"), "image/jpeg");
    assert.equal(frame.headers.get("cache-control"), "no-store");
    assert.deepEqual(Buffer.from(await frame.arrayBuffer()), jpeg);
    const invalid = await request(harness.baseUrl, "/v1/screens/screen-9/frame", { token: paired.token });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error.code, "invalid-argument");
    const unauthFrame = await request(harness.baseUrl, "/v1/screens/screen-0/frame");
    assert.equal(unauthFrame.status, 401);
    const missing = await request(harness.baseUrl, "/v1/screens/screen-0/frame", { token: paired.token, method: "POST" });
    assert.equal(missing.status, 405);
    const clicked = await request(harness.baseUrl, "/v1/screens/screen-0/click", { token: paired.token, method: "POST", body: { x: 100, y: 50 } });
    assert.equal(clicked.status, 200);
    assert.deepEqual(clicked.body, { clicked: true });
    assert.deepEqual(clicks[0], ["screen-0", 100, 50, "left"]);
    const rightClick = await request(harness.baseUrl, "/v1/screens/screen-0/click", { token: paired.token, method: "POST", body: { x: 9, y: 7, button: "right" } });
    assert.equal(rightClick.status, 200);
    assert.deepEqual(clicks[1], ["screen-0", 9, 7, "right"]);
    for (const badBody of [{ x: -1, y: 0 }, { x: 0.5, y: 0 }, { x: 0, y: 0, button: "side" }, {}]) {
      const bad = await request(harness.baseUrl, "/v1/screens/screen-0/click", { token: paired.token, method: "POST", body: badBody });
      assert.equal(bad.status, 400);
      assert.equal(bad.body.error.code, "invalid-argument");
    }
    const missingScreen = await request(harness.baseUrl, "/v1/screens/screen-9/click", { token: paired.token, method: "POST", body: { x: 0, y: 0 } });
    assert.equal(missingScreen.status, 400);
    const unauthClick = await request(harness.baseUrl, "/v1/screens/screen-0/click", { method: "POST", body: { x: 0, y: 0 } });
    assert.equal(unauthClick.status, 401);
    const typedResponse = await request(harness.baseUrl, "/v1/screens/screen-0/type", { token: paired.token, method: "POST", body: { text: "你好 DSH" } });
    assert.equal(typedResponse.status, 200);
    assert.deepEqual(typedResponse.body, { typed: true });
    assert.deepEqual(typed[0], ["screen-0", "你好 DSH"]);
    for (const badText of [{}, { text: "" }, { text: "x".repeat(2001) }]) {
      const bad = await request(harness.baseUrl, "/v1/screens/screen-0/type", { token: paired.token, method: "POST", body: badText });
      assert.equal(bad.status, 400);
    }
    const keyResponse = await request(harness.baseUrl, "/v1/screens/screen-0/key", { token: paired.token, method: "POST", body: { key: "enter" } });
    assert.equal(keyResponse.status, 200);
    assert.deepEqual(keyResponse.body, { pressed: true });
    assert.deepEqual(keys[0], ["screen-0", "enter"]);
    const badKey = await request(harness.baseUrl, "/v1/screens/screen-0/key", { token: paired.token, method: "POST", body: { key: "ctrl-alt-delete" } });
    assert.equal(badKey.status, 400);
    const unauthType = await request(harness.baseUrl, "/v1/screens/screen-0/type", { method: "POST", body: { text: "x" } });
    assert.equal(unauthType.status, 401);
  } finally { await harness.close(); assert.equal(disposed, 1); }
});
