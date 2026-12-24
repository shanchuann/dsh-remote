/** WireGuard CLI adapter used by the control service. */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);
export class WgCli {
  constructor({ interfaceName = "wg0", binary = "wg", run = exec } = {}) { this.interfaceName = interfaceName; this.binary = binary; this.run = run; }
  async publicKey() { const { stdout } = await this.run(this.binary, ["show", this.interfaceName, "public-key"]); return String(stdout).trim(); }
  async addPeer(publicKey, allowedIp) { await this.run(this.binary, ["set", this.interfaceName, "peer", publicKey, "allowed-ips", allowedIp]); }
  async removePeer(publicKey) { await this.run(this.binary, ["set", this.interfaceName, "peer", publicKey, "remove"]); }
}
