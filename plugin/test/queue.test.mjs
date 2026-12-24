import test from "node:test";
import assert from "node:assert/strict";
import { DshBridge, mapQueuedItem, mapSessionState } from "../src/dsh/bridge.mjs";
import { pairDevice, request, startHarness } from "./helpers/harness.mjs";

test("DSH queue state maps text, images and placement for mobile", () => {
  const raw = {
    cursor: 5, active: true, running: true, pendingInput: ["approval"],
    queue: [
      { id: "m1", placement: "queued", rpcId: "req-1", content: [{ type: "text", text: "first line" }, { type: "image", attachment: { hash: "x" } }] },
      { id: "m2", placement: "steering", rpcId: "req-2", content: [{ type: "text", text: "steer me" }] },
      { id: "ctx", placement: "context", content: [{ type: "text", text: "hidden" }] }
    ]
  };
  const state = mapSessionState(raw);
  assert.equal(state.cursor, 5);
  assert.equal(state.running, true);
  assert.deepEqual(state.queue, [
    { id: "m1", placement: "queued", requestId: "req-1", text: "first line", imageCount: 1 },
    { id: "m2", placement: "steering", requestId: "req-2", text: "steer me" }
  ]);
  assert.deepEqual(state.pendingInput, ["approval"]);
  assert.equal(mapSessionState({ active: false, running: false, queue: null, pendingInput: [] }).queue, null);
  assert.equal(mapQueuedItem({ id: "x", placement: "queued", content: [] }).text, "");
});

test("queue edit, steer and remove routes forward DSH queue actions", async () => {
  const harness = await startHarness();
  try {
    const paired = await pairDevice(harness);
    const path = "/v1/sessions/session-1/queue/m1";
    const edit = await request(harness.baseUrl, path, { method: "POST", token: paired.token, body: { action: "edit", text: "改好了" } });
    assert.equal(edit.status, 200);
    assert.deepEqual(edit.body, { accepted: true });
    assert.deepEqual(harness.bridge.queueCalls[0], {
      sessionId: "session-1", itemId: "m1", action: { kind: "edit", content: [{ type: "text", text: "改好了" }] }
    });
    const steer = await request(harness.baseUrl, path, { method: "POST", token: paired.token, body: { action: "steer" } });
    assert.equal(steer.status, 200);
    assert.deepEqual(harness.bridge.queueCalls[1].action, { kind: "steer" });
    const remove = await request(harness.baseUrl, path, { method: "POST", token: paired.token, body: { action: "remove" } });
    assert.equal(remove.status, 200);
    assert.deepEqual(harness.bridge.queueCalls[2].action, { kind: "remove" });
    const empty = await request(harness.baseUrl, path, { method: "POST", token: paired.token, body: { action: "edit", text: "   " } });
    assert.equal(empty.status, 400);
    const bad = await request(harness.baseUrl, path, { method: "POST", token: paired.token, body: { action: "jump" } });
    assert.equal(bad.status, 400);
    const anonymous = await request(harness.baseUrl, path, { method: "POST", body: { action: "steer" } });
    assert.equal(anonymous.status, 401);
  } finally { await harness.close(); }
});

test("bridge observes DSH queue state and maps queue errors", async () => {
  const controller = {
    async *follow(_request, signal) {
      yield { type: "snapshot", header: { id: "s1" }, records: [], hasMore: false, cursor: 0 };
      await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
    },
    async *observeState(_request, signal) {
      yield { cursor: 3, active: true, running: true, pendingInput: [], queue: [
        { id: "m1", placement: "queued", rpcId: "req-1", content: [{ type: "text", text: "later" }] }
      ] };
      await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
    },
    async updateQueue(request) {
      if (request.itemId === "gone") { const error = new Error("queued item is no longer pending"); error.code = "session/queue-item-not-found"; throw error; }
      return { accepted: true };
    }
  };
  const bridge = new DshBridge({ get: () => undefined }, {});
  bridge.controller = controller;
  const frames = [];
  const handle = await bridge.openFollow("s1", {}, (kind, payload) => frames.push({ kind, payload }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  const state = frames.find((entry) => entry.kind === "state");
  assert.ok(state);
  assert.deepEqual(state.payload.queue, [{ id: "m1", placement: "queued", requestId: "req-1", text: "later" }]);
  await handle.subscription.close();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(bridge.follows.size, 0);
  assert.deepEqual(await bridge.updateQueue("s1", "m1", { kind: "steer" }), { accepted: true });
  await assert.rejects(() => bridge.updateQueue("s1", "gone", { kind: "steer" }), (error) => error.code === "not-found");
  assert.equal(bridge.hostInfo().capabilities.queueActions, true);
});