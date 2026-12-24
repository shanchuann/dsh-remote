/** Dynamic per-device WireGuard onboarding for a DSH Remote Host. */
import { readFile } from "node:fs/promises";
import { renderHostWireGuardConfig } from "./config.mjs";
import { generateWireGuardKeyPair, isValidWireGuardPublicKey } from "./keys.mjs";
import { writeJsonAtomic } from "../state/atomic.mjs";

const REQUEST_TIMEOUT_MS = 15000;
const STATE_VERSION = 1;
function isRecord(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function requireString(value, name) { if (typeof value !== "string" || value.length === 0) throw new Error("WireGuard 配置服务返回缺少 " + name); return value; }
function controlUrlOf(value) { const url = new URL(value); if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("vpnControlUrl 必须是 http(s) 地址"); url.search = ""; url.hash = ""; return url.toString().replace(/\/+$/, ""); }

export class WireGuardVpnManager {
  constructor(options = {}) {
    this.stateFile = options.stateFile;
    this.controlUrl = options.controlUrl ? controlUrlOf(options.controlUrl) : null;
    this.enrollToken = typeof options.enrollToken === "string" && options.enrollToken.length > 0 ? options.enrollToken : null;
    this.hostName = options.hostName ?? "DSH Host";
    this.localPort = Number.isInteger(options.localPort) ? options.localPort : 8790;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.tunnel = options.tunnel ?? null;
    this.logger = options.logger;
    this.state = null;
    this.tunnelReady = false;
    this.lastError = null;
    this.initPromise = null;
  }
  get configured() { return this.controlUrl !== null && this.tunnel !== null && this.tunnel.supported !== false; }
  get available() { return this.configured && this.state !== null && this.tunnelReady; }
  get status() { return { configured: this.configured, available: this.available, networkId: this.state?.networkId, error: this.lastError }; }

  async initialize() {
    if (!this.configured) throw new Error("Host 尚未配置 WireGuard VPN 服务");
    if (this.initPromise !== null) return this.initPromise;
    this.initPromise = this.#initialize().then((value) => { this.lastError = null; return value; }, (error) => { this.lastError = error?.message ?? String(error); this.initPromise = null; throw error; });
    return this.initPromise;
  }
  async #initialize() {
    if (this.state === null) await this.#loadState();
    if (!this.tunnelReady && this.state !== null) {
      await this.tunnel.ensure(renderHostWireGuardConfig({ privateKey: this.state.hostPrivateKey, address: this.state.hostAddress, server: this.state.server, subnet: this.state.subnet }), { subnet: this.state.subnet, port: this.localPort });
      this.tunnelReady = true;
    }
    if (this.state === null) {
      const keys = generateWireGuardKeyPair();
      const created = await this.#request("POST", "/v1/networks", { hostPublicKey: keys.publicKey, name: this.hostName }, this.enrollToken);
      if (!isRecord(created) || typeof created.networkId !== "string" || typeof created.hostToken !== "string" || typeof created.subnet !== "string" || !isRecord(created.server)) throw new Error("WireGuard 配置服务返回格式不正确");
      const server = {
        endpoint: requireString(created.server.endpoint, "server.endpoint"),
        publicKey: requireString(created.server.publicKey, "server.publicKey"),
        mtu: Number.isInteger(created.server.mtu) ? created.server.mtu : 1420
      };
      if (!isValidWireGuardPublicKey(server.publicKey)) throw new Error("WireGuard 配置服务返回的服务器公钥无效");
      const state = { version: STATE_VERSION, controlUrl: this.controlUrl, networkId: created.networkId, hostToken: created.hostToken, hostPrivateKey: keys.privateKey, hostPublicKey: keys.publicKey, hostAddress: requireString(created.hostAddress, "hostAddress"), subnet: created.subnet, server, createdAt: Date.now() };
      await writeJsonAtomic(this.stateFile, state);
      this.state = state;
      await this.tunnel.ensure(renderHostWireGuardConfig({ privateKey: state.hostPrivateKey, address: state.hostAddress, server: state.server, subnet: state.subnet }), { subnet: state.subnet, port: this.localPort });
      this.tunnelReady = true;
      this.logger?.info?.("dsh-remote: WireGuard host enrolled in network " + state.networkId + " (" + state.hostAddress + ", " + state.subnet + ")");
    }
    return this.state;
  }
  async #loadState() {
    try {
      const parsed = JSON.parse(await readFile(this.stateFile, "utf8"));
      if (!isRecord(parsed) || parsed.version !== STATE_VERSION || typeof parsed.networkId !== "string" || typeof parsed.hostToken !== "string" || typeof parsed.hostPrivateKey !== "string" || typeof parsed.hostAddress !== "string" || typeof parsed.subnet !== "string" || !isRecord(parsed.server)) return;
      if (parsed.controlUrl !== this.controlUrl) { this.logger?.warn?.("dsh-remote: ignoring WireGuard state enrolled with a different control server"); return; }
      this.state = parsed;
    } catch (error) { if (error?.code !== "ENOENT") this.logger?.warn?.("dsh-remote: could not read WireGuard state: " + error.message); }
  }
  async #request(method, path, body, token) {
    if (this.controlUrl === null) throw new Error("未配置 WireGuard 配置服务地址");
    let response;
    try {
      const headers = { accept: "application/json" };
      if (token !== null) headers.authorization = "Bearer " + token;
      if (body !== undefined) headers["content-type"] = "application/json";
      response = await this.fetchImpl(this.controlUrl + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (error) { throw new Error("无法连接 WireGuard 配置服务：" + (error?.message ?? error)); }
    let data = null;
    try { data = await response.json(); } catch { /* handled below */ }
    if (!response.ok) { const message = isRecord(data) && isRecord(data.error) && typeof data.error.message === "string" ? data.error.message : "HTTP " + response.status; throw new Error("WireGuard 配置服务拒绝请求：" + message); }
    return data;
  }

  /** Register a phone public key with the control service and return the data needed to build its config. */
  async registerDevice({ deviceId, publicKey, name }) {
    if (typeof deviceId !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(deviceId)) throw new Error("deviceId 格式不正确");
    if (!isValidWireGuardPublicKey(publicKey)) throw new Error("客户端公钥格式不正确");
    await this.initialize();
    const state = this.state;
    const data = await this.#request("POST", "/v1/networks/" + encodeURIComponent(state.networkId) + "/devices", { deviceId, publicKey, ...(typeof name === "string" && name.trim() ? { name: name.trim().slice(0, 80) } : {}) }, state.hostToken);
    if (!isRecord(data) || typeof data.address !== "string" || !data.address) throw new Error("WireGuard 配置服务返回的设备地址无效");
    return {
      endpoint: state.server.endpoint,
      serverPublicKey: state.server.publicKey,
      address: data.address,
      prefixLength: Number.isInteger(data.prefixLength) ? data.prefixLength : 32,
      allowedIps: [state.subnet],
      subnet: state.subnet,
      hostAddress: state.hostAddress,
      mtu: Number.isInteger(state.server.mtu) ? state.server.mtu : 1420
    };
  }
  async revokeDevice(deviceId) {
    if (!this.state) return false;
    try { await this.#request("DELETE", "/v1/networks/" + encodeURIComponent(this.state.networkId) + "/devices/" + encodeURIComponent(deviceId), undefined, this.state.hostToken); return true; }
    catch (error) { this.logger?.warn?.("dsh-remote: failed to revoke WireGuard device " + deviceId + ": " + error.message); return false; }
  }
  async dispose() { /* tunnels persist across Host restarts; nothing to close here */ }
}
