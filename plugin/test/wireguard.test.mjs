import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WireGuardVpnManager } from "../src/vpn/manager.mjs";
import { resolveVpnControlSettings } from "../src/vpn/settings.mjs";
import { renderHostWireGuardConfig } from "../src/vpn/config.mjs";
import { generateWireGuardKeyPair, isValidWireGuardPublicKey } from "../src/vpn/keys.mjs";
import { pairDevice, request, startHarness } from "./helpers/harness.mjs";

const SERVER_KEY = "A".repeat(43) + "=";
const SECRET_HOST = "host-secret-token";
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });

test("Node generates valid WireGuard X25519 base64 key pairs", () => {
  const one = generateWireGuardKeyPair(); const two = generateWireGuardKeyPair();
  assert.equal(isValidWireGuardPublicKey(one.publicKey), true);
  assert.equal(isValidWireGuardPublicKey(one.privateKey), true);
  assert.notEqual(one.publicKey, two.publicKey);
  assert.notEqual(one.privateKey, one.publicKey);
});

test("host config is split-tunnel and points at the provisioned host address", () => {
  const config = renderHostWireGuardConfig({ privateKey: "P".repeat(43) + "=", address: "10.67.0.18", subnet: "10.67.0.16/28", server: { endpoint: "203.0.113.5:51820", publicKey: SERVER_KEY, mtu: 1420 } });
  assert.match(config, /Address = 10\.67\.0\.18\/32/);
  assert.match(config, /AllowedIPs = 10\.67\.0\.16\/28/);
  assert.match(config, /Endpoint = 203\.0\.113\.5:51820/);
  assert.match(config, /PersistentKeepalive = 25/);
  assert.equal(config.includes("0.0.0.0/0"), false);
});

test("manager enrolls the host once, installs its tunnel and registers phones with host auth", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dsh-vpn-manager-"));
  const stateFile = join(dir, "vpn.json");
  const calls = []; let phoneBody = null;
  const fetchImpl = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url, method: init.method, headers: init.headers, body });
    if (url === "https://control.example.test/v1/networks" && init.method === "POST") {
      return json({ networkId: "net_demo", hostToken: SECRET_HOST, subnet: "10.67.0.16/28", hostAddress: "10.67.0.18", server: { endpoint: "203.0.113.5:51820", publicKey: SERVER_KEY, mtu: 1420 } }, 201);
    }
    if (url.endsWith("/v1/networks/net_demo/devices") && init.method === "POST") {
      phoneBody = body;
      return json({ deviceId: body.deviceId, address: "10.67.0.19", prefixLength: 32, subnet: "10.67.0.16/28", hostAddress: "10.67.0.18", server: { endpoint: "203.0.113.5:51820", publicKey: SERVER_KEY, mtu: 1420 } });
    }
    if (url.endsWith("/devices/phone-1") && init.method === "DELETE") return json({ removed: true });
    return json({ error: { code: "not-found", message: "unexpected" } }, 404);
  };
  const installed = [];
  const tunnel = { ensure: async (config) => { installed.push(config); return { interfaceName: "dshwg" }; } };
  try {
    const manager = new WireGuardVpnManager({ stateFile, controlUrl: "https://control.example.test/", enrollToken: "enroll-secret", hostName: "Home PC", fetchImpl, tunnel });
    assert.equal(manager.configured, true);
    assert.equal(manager.available, false);
    await manager.initialize();
    assert.equal(manager.available, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://control.example.test/v1/networks");
    assert.equal(calls[0].headers.authorization, "Bearer enroll-secret");
    assert.equal(isValidWireGuardPublicKey(calls[0].body.hostPublicKey), true);
    assert.equal(calls[0].body.name, "Home PC");
    assert.equal(installed.length, 1);
    assert.match(installed[0], new RegExp("Address = 10\\.67\\.0\\.18/32"));
    assert.match(installed[0], /AllowedIPs = 10\.67\.0\.16\/28/);
    assert.match(installed[0], /PrivateKey = /);
    const saved = JSON.parse(await readFile(stateFile, "utf8"));
    assert.equal(saved.networkId, "net_demo");
    assert.equal(saved.hostToken, SECRET_HOST);
    assert.equal(JSON.stringify(manager.status).includes(SECRET_HOST), false);

    const peerKey = generateWireGuardKeyPair().publicKey;
    const peer = await manager.registerDevice({ deviceId: "phone-1", publicKey: peerKey, name: "My phone" });
    assert.deepEqual(peer, { endpoint: "203.0.113.5:51820", serverPublicKey: SERVER_KEY, address: "10.67.0.19", prefixLength: 32, allowedIps: ["10.67.0.16/28"], subnet: "10.67.0.16/28", hostAddress: "10.67.0.18", mtu: 1420 });
    assert.equal(calls[1].headers.authorization, "Bearer " + SECRET_HOST);
    assert.deepEqual(phoneBody, { deviceId: "phone-1", publicKey: peerKey, name: "My phone" });
    await assert.rejects(() => manager.registerDevice({ deviceId: "phone-2", publicKey: "bad" }), /公钥格式不正确/);
    assert.equal(await manager.revokeDevice("phone-1"), true);

    // A second manager process reuses the saved network and only re-ensures its tunnel.
    const secondCalls = []; const secondTunnel = { ensure: async () => { secondCalls.push("ensure"); } };
    const second = new WireGuardVpnManager({ stateFile, controlUrl: "https://control.example.test", enrollToken: "enroll-secret", fetchImpl: async () => { throw new Error("must not enroll twice"); }, tunnel: secondTunnel });
    await second.initialize();
    assert.equal(second.available, true);
    assert.deepEqual(secondCalls, ["ensure"]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("manager surfaces control-plane failures and clears state failures for retry", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dsh-vpn-manager-fail-"));
  try {
    let attempts = 0;
    const manager = new WireGuardVpnManager({
      stateFile: join(dir, "vpn.json"), controlUrl: "https://control.example.test", tunnel: { ensure: async () => {} },
      fetchImpl: async () => { attempts += 1; return json({ error: { code: "unauthorized", message: "bad enrollment" } }, 401); }
    });
    await assert.rejects(() => manager.initialize(), /bad enrollment/);
    assert.equal(manager.available, false);
    assert.match(manager.status.error, /bad enrollment/);
    await assert.rejects(() => manager.initialize(), /bad enrollment/);
    assert.equal(attempts, 2);
    await manager.registerDevice({ deviceId: "phone", publicKey: "bad" }).then(() => assert.fail(), (e) => assert.match(e.message, /公钥/));
    assert.equal(await manager.revokeDevice("phone"), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("plugin advertises WireGuard and exposes an authenticated peer enrollment endpoint", async () => {
  const registered = []; const revoked = [];
  const vpn = {
    configured: true, available: true,
    registerDevice: async (input) => { registered.push(input); return { endpoint: "203.0.113.5:51820", serverPublicKey: SERVER_KEY, address: "10.67.0.19", prefixLength: 32, allowedIps: ["10.67.0.16/28"], hostAddress: "10.67.0.18", mtu: 1420 }; },
    revokeDevice: async (id) => { revoked.push(id); return true; },
    initialize: async () => {},
    dispose: async () => {}
  };
  const harness = await startHarness({ vpnManager: vpn });
  try {
    const anonymous = await request(harness.baseUrl, "/v1/vpn/peers", { method: "POST", body: { publicKey: generateWireGuardKeyPair().publicKey } });
    assert.equal(anonymous.status, 401);
    const paired = await pairDevice(harness, { deviceName: "Pixel" });
    const host = await request(harness.baseUrl, "/v1/host", { token: paired.token });
    assert.equal(host.body.capabilities.wireguard, true);
    assert.equal(harness.runtime.pairingState().wireguardConfigured, true);
    const pairingPage = await request(harness.baseUrl, "/pair");
    assert.ok(pairingPage.text.includes("电脑端已启用内置 WireGuard 远程访问服务"));
    const key = generateWireGuardKeyPair().publicKey;
    const enrolled = await request(harness.baseUrl, "/v1/vpn/peers", { method: "POST", token: paired.token, body: { publicKey: key, name: "Pixel phone" } });
    assert.equal(enrolled.status, 200);
    assert.equal(enrolled.body.address, "10.67.0.19");
    assert.equal(enrolled.body.hostAddress, "10.67.0.18");
    assert.equal(registered.length, 1);
    assert.equal(registered[0].deviceId, paired.deviceId);
    assert.equal(registered[0].publicKey, key);
    assert.equal(registered[0].name, "Pixel phone");
    const missing = await request(harness.baseUrl, "/v1/vpn/peers", { method: "POST", token: paired.token, body: {} });
    assert.equal(missing.status, 400);
    const removed = await request(harness.baseUrl, "/v1/devices/" + paired.deviceId, { method: "DELETE", token: paired.token });
    assert.equal(removed.status, 200);
    assert.deepEqual(revoked, [paired.deviceId]);
  } finally { await harness.close(); }
});

test("legacy Host without VPN config advertises wireguard false and returns 503", async () => {
  const harness = await startHarness();
  try {
    const paired = await pairDevice(harness);
    const host = await request(harness.baseUrl, "/v1/host", { token: paired.token });
    assert.equal(host.body.capabilities.wireguard, false);
    assert.equal(harness.runtime.pairingState().wireguardConfigured, false);
    const result = await request(harness.baseUrl, "/v1/vpn/peers", { method: "POST", token: paired.token, body: { publicKey: generateWireGuardKeyPair().publicKey } });
    assert.equal(result.status, 503);
    assert.equal(result.body.error.code, "feature-unavailable");
  } finally { await harness.close(); }
});

test("VPN control settings load from plugin-private file and explicit config wins", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dsh-vpn-settings-"));
  try {
    const file = join(dir, "vpn-control.json");
    await writeFile(file, JSON.stringify({ controlUrl: "https://vpn.example.test", enrollToken: "file-token" }));
    assert.deepEqual(await resolveVpnControlSettings({ filePath: file }), { controlUrl: "https://vpn.example.test", enrollToken: "file-token" });
    assert.deepEqual(await resolveVpnControlSettings({ configUrl: "https://configured.example.test", configToken: "cfg", filePath: file }), { controlUrl: "https://configured.example.test", enrollToken: "cfg" });
    assert.deepEqual(await resolveVpnControlSettings({ configUrl: "https://configured.example.test", filePath: file }), { controlUrl: "https://configured.example.test", enrollToken: "file-token" });
    assert.deepEqual(await resolveVpnControlSettings({ filePath: join(dir, "absent.json") }), { controlUrl: undefined, enrollToken: undefined });
  } finally { await rm(dir, { recursive: true, force: true }); }
});
