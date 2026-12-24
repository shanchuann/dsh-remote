/**
 * Dynamic WireGuard peer registry for DSH Remote.
 *
 * A host is enrolled once and owns a private /28. Its computer and each of its
 * phones get individual /32 peers inside that /28. A host token authorises
 * adding/removing phones in that host's own network; keys never leave the
 * device that generated them and the server only stores public keys.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export const WG_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
export class ControlError extends Error {
  constructor(status, code, message) { super(message); this.name = "ControlError"; this.status = status; this.code = code; }
}
const fail = (status, code, message) => { throw new ControlError(status, code, message); };
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const digestEqual = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a); const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};
const ipToInt = (ip) => ip.split(".").reduce((value, part) => (value << 8) + Number(part), 0) >>> 0;
const intToIp = (value) => [24, 16, 8, 0].map((shift) => String((value >>> shift) & 255)).join(".");
const clone = (value) => JSON.parse(JSON.stringify(value));

export class WireGuardControl {
  constructor(options) {
    this.admin = options.admin;
    this.stateFile = options.stateFile;
    this.endpoint = String(options.endpoint ?? "");
    this.serverAddress = options.serverAddress ?? "10.67.0.1";
    this.prefixLength = options.prefixLength ?? 16;
    this.mtu = options.mtu ?? 1420;
    this.networkPrefixLength = options.networkPrefixLength ?? 28;
    this.enrollmentToken = typeof options.enrollmentToken === "string" && options.enrollmentToken.length > 0 ? options.enrollmentToken : null;
    this.now = options.now ?? Date.now;
    this.logger = options.logger;
    this.state = { version: 1, networks: {} };
    this.serverPublicKey = null;
    this.queue = Promise.resolve();
  }

  async init() {
    await mkdir(dirname(this.stateFile), { recursive: true });
    try {
      const parsed = JSON.parse(await readFile(this.stateFile, "utf8"));
      if (parsed && parsed.version === 1 && parsed.networks && typeof parsed.networks === "object") this.state = parsed;
    } catch (error) { if (error?.code !== "ENOENT") throw error; }
    this.serverPublicKey = await this.admin.publicKey();
    if (!WG_KEY_RE.test(this.serverPublicKey)) throw new Error("WireGuard interface returned an invalid public key");
    // Re-apply persisted peers on every start so a control-service restart or
    // server reboot reconstructs the runtime WireGuard peer set from state.
    for (const network of Object.values(this.state.networks)) {
      await this.admin.addPeer(network.hostPublicKey, network.hostAddress + "/32");
      for (const device of Object.values(network.devices ?? {})) await this.admin.addPeer(device.publicKey, device.address + "/32");
    }
    return this;
  }

  #serial(fn) {
    const run = this.queue.then(fn, fn);
    this.queue = run.then(() => undefined, () => undefined);
    return run;
  }

  async #persist() {
    const temp = this.stateFile + ".tmp-" + process.pid + "-" + randomBytes(4).toString("hex");
    await writeFile(temp, JSON.stringify(this.state, null, 2) + "\n", { mode: 0o600 });
    await rename(temp, this.stateFile);
  }

  serverInfo() {
    return { endpoint: this.endpoint, publicKey: this.serverPublicKey, address: this.serverAddress, prefixLength: this.prefixLength, mtu: this.mtu };
  }

  info() { return { ok: true, networks: Object.keys(this.state.networks).length, server: this.serverInfo() }; }

  #networkBase(index) {
    const bits = this.networkPrefixLength;
    const hostBits = 32 - bits;
    const hostMask = hostBits === 0 ? 0 : (2 ** hostBits - 1);
    const base = ipToInt(this.serverAddress) & ~hostMask;
    return (base + index * (2 ** hostBits)) >>> 0;
  }

  #networkCapacity() { return Math.floor((2 ** (32 - this.prefixLength)) / (2 ** (32 - this.networkPrefixLength))); }

  #networkFor(network) {
    const base = ipToInt(network.subnet.split("/")[0]);
    const offsets = Object.values(network.devices ?? {}).map((device) => ipToInt(device.address) - base);
    const used = new Set(offsets);
    let free = null;
    for (let offset = 3; offset <= 14; offset += 1) if (!used.has(offset)) { free = offset; break; }
    return { base, free };
  }

  #allPublicKeys() {
    const entries = [];
    for (const network of Object.values(this.state.networks)) {
      entries.push({ key: network.hostPublicKey, networkId: network.id, kind: "host" });
      for (const device of Object.values(network.devices ?? {})) entries.push({ key: device.publicKey, networkId: network.id, kind: "device" });
    }
    return entries;
  }

  #authenticate(networkId, token) {
    const network = this.state.networks[networkId];
    if (!network) fail(404, "network-not-found", "VPN network not found");
    if (typeof token !== "string" || !digestEqual(sha256(token), network.hostTokenHash)) fail(401, "unauthorized", "invalid host token");
    return network;
  }

  async createNetwork(input) {
    const body = input ?? {};
    if (this.enrollmentToken !== null) {
      if (typeof body.enrollmentToken !== "string" || !digestEqual(sha256(body.enrollmentToken), sha256(this.enrollmentToken))) fail(401, "unauthorized", "invalid enrollment token");
    }
    if (typeof body.hostPublicKey !== "string" || !WG_KEY_RE.test(body.hostPublicKey)) fail(400, "invalid-argument", "hostPublicKey must be a WireGuard base64 public key");
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : "DSH Host";
    return this.#serial(async () => {
      if (this.#allPublicKeys().some((entry) => entry.key === body.hostPublicKey)) fail(409, "key-in-use", "this WireGuard key is already registered");
      let index = -1;
      const capacity = this.#networkCapacity();
      const used = new Set(Object.values(this.state.networks).map((network) => ipToInt(network.subnet.split("/")[0])));
      for (let i = 1; i < capacity; i += 1) { if (!used.has(this.#networkBase(i))) { index = i; break; } }
      if (index < 0) fail(503, "network-capacity", "VPN address space is full");
      const base = this.#networkBase(index);
      const subnet = intToIp(base) + "/" + this.networkPrefixLength;
      const hostAddress = intToIp(base + 2);
      const id = "net_" + randomBytes(12).toString("hex");
      const hostToken = "ht_" + randomBytes(32).toString("base64url");
      const network = { id, name, subnet, hostAddress, hostPublicKey: body.hostPublicKey, hostTokenHash: sha256(hostToken), createdAt: this.now(), devices: {} };
      await this.admin.addPeer(network.hostPublicKey, hostAddress + "/32");
      this.state.networks[id] = network;
      try { await this.#persist(); } catch (error) { delete this.state.networks[id]; await this.admin.removePeer(body.hostPublicKey).catch(() => {}); throw error; }
      this.logger?.info?.("wg-control: created network " + id + " " + subnet);
      return { networkId: id, hostToken, subnet, hostAddress, server: this.serverInfo() };
    });
  }

  async getNetwork(networkId, token) {
    return this.#serial(async () => {
      const network = this.#authenticate(networkId, token);
      return {
        networkId: network.id, name: network.name, subnet: network.subnet, hostAddress: network.hostAddress,
        createdAt: network.createdAt, server: this.serverInfo(),
        devices: Object.values(network.devices ?? {}).map((device) => ({ deviceId: device.deviceId, name: device.name, address: device.address, createdAt: device.createdAt }))
      };
    });
  }

  async registerDevice(networkId, token, input) {
    const body = input ?? {};
    if (typeof body.publicKey !== "string" || !WG_KEY_RE.test(body.publicKey)) fail(400, "invalid-argument", "publicKey must be a WireGuard base64 public key");
    if (typeof body.deviceId !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(body.deviceId)) fail(400, "invalid-argument", "deviceId is required");
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : "DSH Remote device";
    return this.#serial(async () => {
      const network = this.#authenticate(networkId, token);
      const existing = network.devices?.[body.deviceId];
      if (existing) {
        if (existing.publicKey !== body.publicKey) fail(409, "key-conflict", "device already has a different WireGuard key");
        return this.#deviceReply(network, existing);
      }
      if (this.#allPublicKeys().some((entry) => entry.key === body.publicKey)) fail(409, "key-in-use", "this WireGuard key is already registered");
      const { free } = this.#networkFor(network);
      if (free === null) fail(409, "network-full", "this VPN network already has the maximum number of devices");
      const address = intToIp(ipToInt(network.hostAddress) + (free - 2));
      const device = { deviceId: body.deviceId, publicKey: body.publicKey, address, name, createdAt: this.now() };
      await this.admin.addPeer(device.publicKey, address + "/32");
      network.devices = network.devices ?? {}; network.devices[device.deviceId] = device;
      try { await this.#persist(); } catch (error) { delete network.devices[device.deviceId]; await this.admin.removePeer(device.publicKey).catch(() => {}); throw error; }
      this.logger?.info?.("wg-control: registered device " + device.deviceId + " at " + address);
      return this.#deviceReply(network, device);
    });
  }

  #deviceReply(network, device) {
    return { deviceId: device.deviceId, address: device.address, prefixLength: 32, subnet: network.subnet, hostAddress: network.hostAddress, server: this.serverInfo() };
  }

  async removeDevice(networkId, token, deviceId) {
    return this.#serial(async () => {
      const network = this.#authenticate(networkId, token);
      const device = network.devices?.[deviceId];
      if (!device) return { removed: false };
      await this.admin.removePeer(device.publicKey).catch(() => {});
      delete network.devices[deviceId];
      await this.#persist();
      return { removed: true };
    });
  }

  async deleteNetwork(networkId, token) {
    return this.#serial(async () => {
      const network = this.#authenticate(networkId, token);
      const peers = [network.hostPublicKey, ...Object.values(network.devices ?? {}).map((device) => device.publicKey)];
      for (const key of peers) await this.admin.removePeer(key).catch(() => {});
      delete this.state.networks[networkId];
      await this.#persist();
      return { deleted: true };
    });
  }

  /** Redacted snapshot for tests / diagnostics. */
  snapshot() { return clone({ version: this.state.version, networks: this.state.networks }); }
}
