import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { WireGuardControl, ControlError } from "../src/control.mjs";
import { createControlHttpServer } from "../src/http.mjs";

const key = () => randomBytes(32).toString("base64");
const SERVER_PUBLIC = key();
class FakeAdmin {
  constructor() { this.peers = new Map(); this.adds = []; this.removes = []; }
  async publicKey() { return SERVER_PUBLIC; }
  async addPeer(publicKey, ip) { this.adds.push([publicKey, ip]); this.peers.set(publicKey, ip); }
  async removePeer(publicKey) { this.removes.push(publicKey); this.peers.delete(publicKey); }
}
async function setup(options = {}) {
  const dir = await mkdtemp(join(tmpdir(), "wg-control-test-"));
  const admin = options.admin ?? new FakeAdmin();
  const stateFile = options.stateFile ?? join(dir, "state.json");
  const control = new WireGuardControl({ admin, stateFile, endpoint: "203.0.113.5:51820", enrollmentToken: options.enrollmentToken, now: () => 1700000000000 });
  await control.init();
  return { dir, admin, stateFile, control, async close() { await rm(dir, { recursive: true, force: true }); } };
}

test("enrollment allocates isolated /28 networks and protects host tokens", async () => {
  const h = await setup({ enrollmentToken: "enroll-once" });
  try {
    await assert.rejects(() => h.control.createNetwork({ hostPublicKey: key() }), (e) => e instanceof ControlError && e.status === 401);
    const hostA = key(); const hostB = key();
    const a = await h.control.createNetwork({ hostPublicKey: hostA, enrollmentToken: "enroll-once", name: "PC A" });
    const b = await h.control.createNetwork({ hostPublicKey: hostB, enrollmentToken: "enroll-once" });
    assert.equal(a.subnet, "10.67.0.16/28");
    assert.equal(a.hostAddress, "10.67.0.18");
    assert.equal(b.subnet, "10.67.0.32/28");
    assert.equal(b.hostAddress, "10.67.0.34");
    assert.match(a.hostToken, /^ht_/);
    assert.equal(a.server.publicKey, SERVER_PUBLIC);
    assert.equal(a.server.endpoint, "203.0.113.5:51820");
    assert.equal(a.server.address, "10.67.0.1");
    assert.deepEqual(h.admin.peers.get(hostA), "10.67.0.18/32");
    assert.deepEqual(h.admin.peers.get(hostB), "10.67.0.34/32");
    const snapshot = h.control.snapshot();
    assert.equal(JSON.stringify(snapshot).includes(a.hostToken), false, "host token must only be stored as a hash");
    await assert.rejects(() => h.control.getNetwork(a.networkId, "wrong"), (e) => e.status === 401);
    assert.equal((await h.control.getNetwork(a.networkId, a.hostToken)).name, "PC A");
    const dup = await h.control.createNetwork({ hostPublicKey: hostA, enrollmentToken: "enroll-once" }).catch((e) => e);
    assert.equal(dup.status, 409);
    assert.equal(dup.code, "key-in-use");
  } finally { await h.close(); }
});

test("devices receive distinct addresses, are idempotent and can be revoked", async () => {
  const h = await setup();
  try {
    const network = await h.control.createNetwork({ hostPublicKey: key() });
    const phoneKey = key();
    const first = await h.control.registerDevice(network.networkId, network.hostToken, { deviceId: "phone-1", publicKey: phoneKey, name: "Phone" });
    assert.equal(first.address, "10.67.0.19");
    assert.equal(first.prefixLength, 32);
    assert.equal(first.hostAddress, "10.67.0.18");
    assert.equal(first.subnet, "10.67.0.16/28");
    const again = await h.control.registerDevice(network.networkId, network.hostToken, { deviceId: "phone-1", publicKey: phoneKey });
    assert.equal(again.address, first.address);
    assert.equal(h.admin.peers.size, 2);
    await assert.rejects(() => h.control.registerDevice(network.networkId, network.hostToken, { deviceId: "phone-1", publicKey: key() }), (e) => e.status === 409 && e.code === "key-conflict");
    const second = await h.control.registerDevice(network.networkId, network.hostToken, { deviceId: "phone-2", publicKey: key() });
    assert.equal(second.address, "10.67.0.20");
    const other = await h.control.createNetwork({ hostPublicKey: key() });
    await assert.rejects(() => h.control.registerDevice(other.networkId, other.hostToken, { deviceId: "steal", publicKey: phoneKey }), (e) => e.status === 409 && e.code === "key-in-use");
    await assert.rejects(() => h.control.registerDevice(network.networkId, "bad-token", { deviceId: "x", publicKey: key() }), (e) => e.status === 401);
    await assert.rejects(() => h.control.registerDevice(network.networkId, network.hostToken, { deviceId: "x", publicKey: "bad" }), (e) => e.status === 400);
    assert.deepEqual(await h.control.removeDevice(network.networkId, network.hostToken, "phone-1"), { removed: true });
    assert.equal(h.admin.peers.has(phoneKey), false);
    assert.deepEqual(await h.control.removeDevice(network.networkId, network.hostToken, "phone-1"), { removed: false });
    const reused = await h.control.registerDevice(network.networkId, network.hostToken, { deviceId: "phone-3", publicKey: key() });
    assert.equal(reused.address, "10.67.0.19");
  } finally { await h.close(); }
});

test("a network fills at twelve devices and delete removes every peer", async () => {
  const h = await setup();
  try {
    const network = await h.control.createNetwork({ hostPublicKey: key() });
    for (let i = 0; i < 12; i += 1) await h.control.registerDevice(network.networkId, network.hostToken, { deviceId: "p" + i, publicKey: key() });
    await assert.rejects(() => h.control.registerDevice(network.networkId, network.hostToken, { deviceId: "overflow", publicKey: key() }), (e) => e.status === 409 && e.code === "network-full");
    const keysBefore = [...h.admin.peers.keys()].sort();
    assert.equal(keysBefore.length, 13);
    assert.deepEqual(await h.control.deleteNetwork(network.networkId, network.hostToken), { deleted: true });
    assert.equal(h.admin.peers.size, 0);
    assert.equal((await h.control.info()).networks, 0);
    const next = await h.control.createNetwork({ hostPublicKey: key() });
    assert.equal(next.subnet, "10.67.0.16/28", "address blocks are reusable after delete");
  } finally { await h.close(); }
});

test("restart re-applies persisted peers from the JSON state", async () => {
  const dir = await mkdtemp(join(tmpdir(), "wg-control-restart-"));
  const stateFile = join(dir, "state.json");
  try {
    const admin1 = new FakeAdmin();
    const one = new WireGuardControl({ admin: admin1, stateFile, endpoint: "203.0.113.5:51820" });
    await one.init();
    const network = await one.createNetwork({ hostPublicKey: key() });
    const device = await one.registerDevice(network.networkId, network.hostToken, { deviceId: "p", publicKey: key() });
    assert.equal(admin1.peers.size, 2);
    const admin2 = new FakeAdmin();
    const two = new WireGuardControl({ admin: admin2, stateFile, endpoint: "203.0.113.5:51820" });
    await two.init();
    assert.equal(admin2.peers.size, 2);
    assert.deepEqual([...admin2.peers.values()].sort(), ["10.67.0.18/32", device.address + "/32"].sort());
    assert.equal((await two.getNetwork(network.networkId, network.hostToken)).devices.length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("HTTP API creates a network, registers a device and rejects bad auth", async () => {
  const h = await setup({ enrollmentToken: "secret-enroll" });
  const http = createControlHttpServer({ control: h.control });
  await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + http.address().port;
  try {
    const health = await fetch(base + "/health").then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.server.publicKey, SERVER_PUBLIC);
    const denied = await fetch(base + "/v1/networks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hostPublicKey: key() }) });
    assert.equal(denied.status, 401);
    const hostKey = key();
    const createdResponse = await fetch(base + "/v1/networks", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer secret-enroll" }, body: JSON.stringify({ hostPublicKey: hostKey, name: "My PC" }) });
    assert.equal(createdResponse.status, 201);
    const created = await createdResponse.json();
    const phoneKey = key();
    const registeredResponse = await fetch(base + "/v1/networks/" + created.networkId + "/devices", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + created.hostToken }, body: JSON.stringify({ deviceId: "phone-1", publicKey: phoneKey }) });
    assert.equal(registeredResponse.status, 200);
    const registered = await registeredResponse.json();
    assert.equal(registered.address, "10.67.0.19");
    assert.equal(registered.server.publicKey, SERVER_PUBLIC);
    const removed = await fetch(base + "/v1/networks/" + created.networkId + "/devices/phone-1", { method: "DELETE", headers: { authorization: "Bearer " + created.hostToken } });
    assert.deepEqual(await removed.json(), { removed: true });
    const wrongPath = await fetch(base + "/nope");
    assert.equal(wrongPath.status, 404);
  } finally { await new Promise((resolve) => http.close(resolve)); await h.close(); }
});
