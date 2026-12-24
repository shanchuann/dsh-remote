/**
 * Automatic Windows host tunnel installer.
 *
 * The plugin itself runs as the desktop user. Installing a WireGuard tunnel
 * service needs the signed WireGuard for Windows driver, so the first call
 * raises one UAC prompt and runs a small PowerShell helper elevated. Later
 * starts find the already-running Windows service and do not prompt again.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
const execFileAsync = promisify(execFile);
export const HOST_TUNNEL_NAME = "dshwg";
export const HOST_TUNNEL_SERVICE = "WireGuardTunnel$" + HOST_TUNNEL_NAME;
const quotePs = (value) => "'" + String(value).replace(/'/g, "''") + "'";

export function windowsTunnelScript(source, destination, options = {}) {
  const subnet = typeof options.subnet === "string" && /^[0-9a-fA-F:.]+\/\d{1,3}$/.test(options.subnet) ? options.subnet : null;
  const port = Number.isInteger(options.port) && options.port > 0 && options.port <= 65535 ? options.port : 8790;
  const firewall = subnet === null ? [] : [
    "    $ruleName = " + quotePs("DSH Remote (WireGuard " + subnet + ")"),
    "    if (-not (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue)) {",
    "        New-NetFirewallRule -DisplayName $ruleName -Description " + quotePs("Allow DSH Remote from the WireGuard private mesh " + subnet) + " -Direction Inbound -Action Allow -Protocol TCP -LocalPort " + port + " -RemoteAddress " + quotePs(subnet) + " -Profile Any | Out-Null",
    "    }",
    ""
  ];
  return [
    "$ErrorActionPreference = 'Stop'",
    "$src = " + quotePs(source),
    "$dst = " + quotePs(destination),
    "$dir = Split-Path -Parent $dst",
    "New-Item -ItemType Directory -Force -Path $dir | Out-Null",
    "Copy-Item -LiteralPath $src -Destination $dst -Force",
    "icacls.exe $dst /inheritance:r /grant:r 'SYSTEM:(F)' 'BUILTIN\\Administrators:(F)' | Out-Null",
    "$wg = Join-Path $env:ProgramFiles 'WireGuard\\wireguard.exe'",
    "if (-not (Test-Path -LiteralPath $wg)) { throw 'WireGuard for Windows is not installed' }",
    "$svc = Get-Service " + quotePs("WireGuardTunnel$" + HOST_TUNNEL_NAME) + " -ErrorAction SilentlyContinue",
    "if ($svc) { & $wg /uninstalltunnelservice " + HOST_TUNNEL_NAME + "; Start-Sleep -Seconds 1 }",
    "& $wg /installtunnelservice $dst",
    "Start-Sleep -Seconds 3",
    "$svc = Get-Service " + quotePs("WireGuardTunnel$" + HOST_TUNNEL_NAME) + " -ErrorAction SilentlyContinue",
    "if (-not $svc -or $svc.Status -ne 'Running') { throw 'installtunnelservice did not start' }",
    ...firewall,
    ""
  ].join("\n");
}

export class HostTunnel {
  constructor(options = {}) {
    this.platform = options.platform ?? process.platform;
    this.supported = this.platform === "win32";
    this.dataDir = options.dataDir;
    this.run = options.run ?? execFileAsync;
    this.env = options.env ?? process.env;
    this.programData = options.programData ?? (options.env?.ProgramData ?? this.env.ProgramData ?? "C:\\ProgramData");
    this.exists = options.exists ?? existsSync;
    this.logger = options.logger;
    this.interfaceName = options.interfaceName ?? HOST_TUNNEL_NAME;
  }
  get serviceName() { return "WireGuardTunnel$" + this.interfaceName; }
  async isRunning() {
    if (this.platform !== "win32") return false;
    try { const result = await this.run("sc.exe", ["query", this.serviceName]); return /\bRUNNING\b/.test(String(result.stdout ?? "")); }
    catch { return false; }
  }
  async ensure(configText, options = {}) {
    if (this.platform !== "win32") throw new Error("内置 WireGuard 自动配置目前仅支持 Windows Host");
    if (await this.isRunning()) return { interfaceName: this.interfaceName, serviceName: this.serviceName, alreadyRunning: true };
    const programFiles = this.env.ProgramFiles ?? this.env.PROGRAMFILES ?? "C:\\Program Files";
    const wireguardExe = join(programFiles, "WireGuard", "wireguard.exe");
    if (!this.exists(wireguardExe)) throw new Error("未安装 WireGuard for Windows，请先安装官方客户端后重试");
    await mkdir(this.dataDir, { recursive: true });
    const source = join(this.dataDir, this.interfaceName + ".conf");
    const helper = join(this.dataDir, "install-host-tunnel.ps1");
    const destination = join(this.programData, "DSH Remote", "WireGuard", this.interfaceName + ".conf");
    const subnet = options.subnet;
    const port = options.port ?? 8790;
    await writeFile(source, configText, { mode: 0o600 });
    await writeFile(helper, windowsTunnelScript(source, destination, { subnet, port }), "utf8");
    const command = "Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File'," + quotePs(helper) + ")";
    try {
      await this.run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { windowsHide: true, timeout: 180000 });
    } catch (error) {
      const detail = String(error?.stderr ?? error?.message ?? error).trim().split(/\r?\n/)[0];
      throw new Error("安装 WireGuard Host 隧道未完成（需要管理员授权）" + (detail ? "：" + detail : ""));
    } finally {
      await rm(source, { force: true }).catch(() => {});
      await rm(helper, { force: true }).catch(() => {});
    }
    if (!(await this.isRunning())) throw new Error("WireGuard Host 隧道服务未启动，请查看 Windows 服务 WireGuardTunnel$" + this.interfaceName);
    return { interfaceName: this.interfaceName, serviceName: this.serviceName, alreadyRunning: false };
  }
}
