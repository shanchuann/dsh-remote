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
  await assert.rejects(() => capture.drag("screen-0", 0, 0, 1, 1), (error) => error.code === "screen-unavailable");
  await assert.rejects(() => capture.scroll("screen-0", 0, 0, 120, 0), (error) => error.code === "screen-unavailable");
  capture.dispose();
});

test("authenticated screens API lists monitors and returns JPEG frames", async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 0x01, 0x02]);
  let disposed = 0;
  const clicks = [];
  const typed = [];
  const keys = [];
  const dragged = [];
  const scrolled = [];
  const moved = [];
  const buttons = [];
  const wheeled = [];
  const cursorReads = [];
  const screens = {
    supported: true,
    async list() { return [{ id: "screen-0", name: "DISPLAY1", primary: true, x: 0, y: 0, width: 1920, height: 1080 }, { id: "screen-1", name: "DISPLAY2", primary: false, x: 1920, y: 0, width: 2560, height: 1440 }]; },
    async capture(id) { if (id !== "screen-0") { const error = new Error("显示器不存在，请刷新显示器列表"); error.code = "invalid-argument"; throw error; } return jpeg; },
    async click(id, x, y, button) { clicks.push([id, x, y, button]); if (id === "screen-9") { const error = new Error("显示器不存在，请刷新显示器列表"); error.code = "invalid-argument"; throw error; } },
    async typeText(id, text) { typed.push([id, text]); },
    async pressKey(id, key, modifiers = []) { keys.push([id, key, modifiers]); },
    async drag(id, fromX, fromY, toX, toY, button) { dragged.push([id, fromX, fromY, toX, toY, button]); },
    async scroll(id, x, y, deltaY, deltaX) { scrolled.push([id, x, y, deltaY, deltaX]); },
    async move(id, dx, dy) { moved.push([id, dx, dy]); },
    async button(id, button) { buttons.push([id, button]); },
    async wheel(id, deltaY, deltaX) { wheeled.push([id, deltaY, deltaX]); },
    async cursor(id) { cursorReads.push(id); return { x: 640, y: 420 }; },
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
    assert.equal(host.body.capabilities.screenPointer, true);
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
    assert.deepEqual(keys[0], ["screen-0", "enter", []]);
    const badKey = await request(harness.baseUrl, "/v1/screens/screen-0/key", { token: paired.token, method: "POST", body: { key: "ctrl-alt-delete" } });
    assert.equal(badKey.status, 400);
    const combo = await request(harness.baseUrl, "/v1/screens/screen-0/key", { token: paired.token, method: "POST", body: { key: "c", modifiers: ["ctrl", "shift"] } });
    assert.equal(combo.status, 200);
    assert.deepEqual(keys[1], ["screen-0", "c", ["ctrl", "shift"]]);
    const fnKey = await request(harness.baseUrl, "/v1/screens/screen-0/key", { token: paired.token, method: "POST", body: { key: "f11" } });
    assert.equal(fnKey.status, 200);
    const muteKey = await request(harness.baseUrl, "/v1/screens/screen-0/key", { token: paired.token, method: "POST", body: { key: "volume-mute" } });
    assert.equal(muteKey.status, 200);
    for (const badBody of [{ key: "c", modifiers: ["meta"] }, { key: "c", modifiers: ["ctrl", "ctrl"] }, { key: "c", modifiers: "ctrl" }, { key: "not-a-key" }]) {
      const bad = await request(harness.baseUrl, "/v1/screens/screen-0/key", { token: paired.token, method: "POST", body: badBody });
      assert.equal(bad.status, 400);
    }
    const unauthType = await request(harness.baseUrl, "/v1/screens/screen-0/type", { method: "POST", body: { text: "x" } });
    assert.equal(unauthType.status, 401);
    const dragResponse = await request(harness.baseUrl, "/v1/screens/screen-1/drag", { token: paired.token, method: "POST", body: { fromX: 100, fromY: 200, toX: 300, toY: 400 } });
    assert.equal(dragResponse.status, 200);
    assert.deepEqual(dragResponse.body, { dragged: true });
    assert.deepEqual(dragged[0], ["screen-1", 100, 200, 300, 400, "left"]);
    const rightDrag = await request(harness.baseUrl, "/v1/screens/screen-0/drag", { token: paired.token, method: "POST", body: { fromX: 1, fromY: 2, toX: 3, toY: 4, button: "right" } });
    assert.equal(rightDrag.status, 200);
    assert.deepEqual(dragged[1], ["screen-0", 1, 2, 3, 4, "right"]);
    for (const badBody of [{}, { fromX: -1, fromY: 0, toX: 1, toY: 1 }, { fromX: 0, fromY: 0, toX: 1.5, toY: 1 }, { fromX: 0, fromY: 0, toX: 1, toY: 1, button: "side" }]) {
      const bad = await request(harness.baseUrl, "/v1/screens/screen-0/drag", { token: paired.token, method: "POST", body: badBody });
      assert.equal(bad.status, 400);
    }
    const scrollResponse = await request(harness.baseUrl, "/v1/screens/screen-1/scroll", { token: paired.token, method: "POST", body: { x: 960, y: 540, deltaY: -360 } });
    assert.equal(scrollResponse.status, 200);
    assert.deepEqual(scrollResponse.body, { scrolled: true });
    assert.deepEqual(scrolled[0], ["screen-1", 960, 540, -360, 0]);
    const horizontalScroll = await request(harness.baseUrl, "/v1/screens/screen-0/scroll", { token: paired.token, method: "POST", body: { x: 5, y: 6, deltaY: 0, deltaX: 120 } });
    assert.equal(horizontalScroll.status, 200);
    assert.deepEqual(scrolled[1], ["screen-0", 5, 6, 0, 120]);
    for (const badBody of [{}, { x: 0, y: 0, deltaY: 0 }, { x: 0, y: 0, deltaY: 12001 }, { x: 0.5, y: 0, deltaY: 120 }, { x: 0, y: 0, deltaY: "120" }]) {
      const bad = await request(harness.baseUrl, "/v1/screens/screen-0/scroll", { token: paired.token, method: "POST", body: badBody });
      assert.equal(bad.status, 400);
    }
    const unauthDrag = await request(harness.baseUrl, "/v1/screens/screen-0/drag", { method: "POST", body: { fromX: 0, fromY: 0, toX: 1, toY: 1 } });
    assert.equal(unauthDrag.status, 401);
    const moveResponse = await request(harness.baseUrl, "/v1/screens/screen-0/move", { token: paired.token, method: "POST", body: { dx: 24, dy: -13 } });
    assert.equal(moveResponse.status, 200);
    assert.deepEqual(moveResponse.body, { moved: true });
    assert.deepEqual(moved[0], ["screen-0", 24, -13]);
    for (const badBody of [{}, { dx: 0, dy: 0 }, { dx: 1.5, dy: 2 }, { dx: 10001, dy: 0 }]) {
      const bad = await request(harness.baseUrl, "/v1/screens/screen-0/move", { token: paired.token, method: "POST", body: badBody });
      assert.equal(bad.status, 400);
    }
    const buttonResponse = await request(harness.baseUrl, "/v1/screens/screen-0/button", { token: paired.token, method: "POST", body: { button: "right" } });
    assert.equal(buttonResponse.status, 200);
    assert.deepEqual(buttonResponse.body, { clicked: true });
    assert.deepEqual(buttons[0], ["screen-0", "right"]);
    const badButton = await request(harness.baseUrl, "/v1/screens/screen-0/button", { token: paired.token, method: "POST", body: { button: "side" } });
    assert.equal(badButton.status, 400);
    const wheelResponse = await request(harness.baseUrl, "/v1/screens/screen-0/wheel", { token: paired.token, method: "POST", body: { deltaY: -240 } });
    assert.equal(wheelResponse.status, 200);
    assert.deepEqual(wheelResponse.body, { scrolled: true });
    assert.deepEqual(wheeled[0], ["screen-0", -240, 0]);
    for (const badBody of [{}, { deltaY: 0 }, { deltaY: 12001 }, { deltaY: 1.5 }]) {
      const bad = await request(harness.baseUrl, "/v1/screens/screen-0/wheel", { token: paired.token, method: "POST", body: badBody });
      assert.equal(bad.status, 400);
    }
    assert.equal((await request(harness.baseUrl, "/v1/screens/screen-0/move", { method: "POST", body: { dx: 1, dy: 1 } })).status, 401);
    const cursorResponse = await request(harness.baseUrl, "/v1/screens/screen-1/cursor", { token: paired.token });
    assert.equal(cursorResponse.status, 200);
    assert.deepEqual(cursorResponse.body, { x: 640, y: 420 });
    assert.deepEqual(cursorReads, ["screen-1"]);
    assert.equal((await request(harness.baseUrl, "/v1/screens/screen-0/cursor")).status, 401);
  } finally { await harness.close(); assert.equal(disposed, 1); }
});
