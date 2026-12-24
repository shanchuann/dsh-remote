/** Persistent Windows screen capture and pointer-click worker for the remote display page. */
import { spawn } from "node:child_process";
const VALID_ID = /^screen-(\d{1,2})$/;
const CLICK_BUTTONS = new Set(["left", "right", "middle"]);
export class ScreenCaptureError extends Error { constructor(code, message) { super(message); this.name = "ScreenCaptureError"; this.code = code; } }
export function normalizeScreenRows(value) {
  const rows = Array.isArray(value) ? value : value && typeof value === "object" ? [value] : [];
  return rows.map((raw, index) => {
    const x = Number(raw?.x), y = Number(raw?.y), width = Number(raw?.width), height = Number(raw?.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
    return { id: "screen-" + index, name: typeof raw?.name === "string" && raw.name.length > 0 ? raw.name : "DISPLAY" + (index + 1), primary: raw?.primary === true, x: Number.isFinite(x) ? Math.round(x) : 0, y: Number.isFinite(y) ? Math.round(y) : 0, width: Math.round(width), height: Math.round(height) };
  }).filter(Boolean);
}
const WORKER_SCRIPT = "$ErrorActionPreference = 'Stop'\nAdd-Type -Namespace DshScreenNative -Name Dpi -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"user32.dll\")] public static extern bool SetProcessDpiAwarenessContext(System.IntPtr value); [System.Runtime.InteropServices.DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware();'\n$perMonitor = $false\ntry { $perMonitor = [DshScreenNative.Dpi]::SetProcessDpiAwarenessContext([IntPtr]::new(-4)) } catch {}\nif (-not $perMonitor) { [DshScreenNative.Dpi]::SetProcessDPIAware() | Out-Null }\nAdd-Type -AssemblyName System.Windows.Forms\nAdd-Type -AssemblyName System.Drawing\nAdd-Type -Namespace DshScreenNative -Name Input -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"user32.dll\", SetLastError=true)] public static extern bool SetCursorPos(int X, int Y); [System.Runtime.InteropServices.DllImport(\"user32.dll\", SetLastError=true)] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, System.UIntPtr dwExtraInfo);'\nfunction Send-Line([string]$Text) { [Console]::Out.WriteLine($Text); [Console]::Out.Flush() }\nfunction Send-Screens {\n  $list = @()\n  $screens = [System.Windows.Forms.Screen]::AllScreens\n  for ($i = 0; $i -lt $screens.Length; $i++) {\n    $s = $screens[$i]\n    $list += [pscustomobject]@{ id = ('screen-{0}' -f $i); name = [string]$s.DeviceName; primary = [bool]$s.Primary; x = [int]$s.Bounds.X; y = [int]$s.Bounds.Y; width = [int]$s.Bounds.Width; height = [int]$s.Bounds.Height }\n  }\n  if ($list.Count -eq 0) { Send-Line '[]' } else { Send-Line (ConvertTo-Json -InputObject $list -Compress) }\n}\nfunction Send-Frame([int]$index) {\n  $screens = [System.Windows.Forms.Screen]::AllScreens\n  if ($index -lt 0 -or $index -ge $screens.Length) { Send-Line 'ERR screen-not-found'; return }\n  $b = $screens[$index].Bounds\n  $rawW = [int]$b.Width; $rawH = [int]$b.Height\n  if ($rawW -le 0 -or $rawH -le 0) { Send-Line 'ERR invalid screen bounds'; return }\n  $ratio = [Math]::Min(1.0, 1600.0 / [double]$rawW)\n  $w = [Math]::Max(1, [int][Math]::Round($rawW * $ratio)); $h = [Math]::Max(1, [int][Math]::Round($rawH * $ratio))\n  $src = [System.Drawing.Bitmap]::new($rawW, $rawH)\n  $g = [System.Drawing.Graphics]::FromImage($src)\n  try { $g.CopyFromScreen($b.Left, $b.Top, 0, 0, [System.Drawing.Size]::new($rawW, $rawH)) } finally { $g.Dispose() }\n  if ($ratio -lt 1.0) {\n    $out = [System.Drawing.Bitmap]::new($w, $h); $g2 = [System.Drawing.Graphics]::FromImage($out)\n    try { $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic; $g2.DrawImage($src, 0, 0, $w, $h) } finally { $g2.Dispose(); $src.Dispose() }\n  } else { $out = $src }\n  $ms = [System.IO.MemoryStream]::new()\n  try {\n    $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1\n    $ep = [System.Drawing.Imaging.EncoderParameters]::new(1)\n    $ep.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [long]68)\n    try { $out.Save($ms, $enc, $ep) } finally { $ep.Dispose() }\n    Send-Line ('OK ' + [Convert]::ToBase64String($ms.ToArray()))\n  } finally { $ms.Dispose(); $out.Dispose() }\n}\nfunction Send-Click([int]$index, [int]$localX, [int]$localY, [string]$button) {\n  $screens = [System.Windows.Forms.Screen]::AllScreens\n  if ($index -lt 0 -or $index -ge $screens.Length) { Send-Line 'ERR screen-not-found'; return }\n  $b = $screens[$index].Bounds\n  if ($localX -lt 0 -or $localY -lt 0 -or $localX -ge $b.Width -or $localY -ge $b.Height) { Send-Line 'ERR coordinate-out-of-bounds'; return }\n  $x = [int]$b.X + $localX; $y = [int]$b.Y + $localY\n  if (-not [DshScreenNative.Input]::SetCursorPos($x, $y)) { Send-Line 'ERR cursor-failed'; return }\n  if ($button -eq 'right') { $down = 0x0008; $up = 0x0010 }\n  elseif ($button -eq 'middle') { $down = 0x0020; $up = 0x0040 }\n  else { $down = 0x0002; $up = 0x0004 }\n  [DshScreenNative.Input]::mouse_event([uint32]$down, 0, 0, 0, [UIntPtr]::Zero)\n  Start-Sleep -Milliseconds 25\n  [DshScreenNative.Input]::mouse_event([uint32]$up, 0, 0, 0, [UIntPtr]::Zero)\n  Send-Line 'OK'\n}\nwhile ($true) {\n  $line = [Console]::In.ReadLine()\n  if ($null -eq $line) { break }\n  $line = $line.Trim()\n  try {\n    if ($line -eq 'LIST') { Send-Screens }\n    elseif ($line.StartsWith('CAPTURE ')) { Send-Frame ([int]$line.Substring(8)) }\n    elseif ($line.StartsWith('CLICK ')) {\n      $parts = $line.Split(' ')\n      if ($parts.Length -ne 5) { Send-Line 'ERR invalid-click' }\n      else { Send-Click ([int]$parts[1]) ([int]$parts[2]) ([int]$parts[3]) $parts[4] }\n    }\n    elseif ($line -eq 'QUIT') { break }\n    else { Send-Line 'ERR unknown command' }\n  } catch { Send-Line ('ERR ' + $_.Exception.Message) }\n}";
export class PowerShellWorker {
  constructor(options) { this.options = options; this.child = null; this.buffer = ""; this.pending = []; this.lastStderr = ""; this.disposed = false; }
  start() {
    if (this.child !== null || this.disposed) return;
    const encoded = Buffer.from(WORKER_SCRIPT, "utf16le").toString("base64");
    const command = this.options.powershellPath ?? "powershell.exe";
    const args = ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded];
    const child = (this.options.spawnImpl ?? spawn)(command, args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    this.child = child; this.buffer = ""; this.lastStderr = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => this.#onData(chunk));
    child.stderr.on("data", (chunk) => { this.lastStderr = (this.lastStderr + String(chunk)).slice(-500); });
    child.on("error", (error) => this.#onExit(child, "屏幕捕获进程启动失败：" + error.message));
    child.on("exit", () => this.#onExit(child, "屏幕捕获进程已退出"));
  }
  #onData(chunk) {
    this.buffer += chunk;
    let newline;
    while ((newline = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, newline).replace(/\r$/, "");
      this.buffer = this.buffer.slice(newline + 1);
      const pending = this.pending.shift();
      if (pending !== undefined) pending.resolve(line);
    }
  }
  #onExit(child, reason) {
    if (this.child !== child) return;
    this.child = null;
    const detail = this.lastStderr.trim().split(/\r?\n/).filter(Boolean).slice(-1)[0];
    const pending = this.pending.splice(0);
    for (const item of pending) item.reject(new ScreenCaptureError("screen-unavailable", detail ? reason + "：" + detail : reason));
  }
  request(command) {
    if (this.disposed) return Promise.reject(new ScreenCaptureError("screen-unavailable", "屏幕控制已停止"));
    this.start();
    return new Promise((resolve, reject) => {
      this.pending.push({ resolve, reject });
      try { this.child.stdin.write(command + "\n"); }
      catch (error) { const index = this.pending.findIndex((item) => item.resolve === resolve); if (index >= 0) this.pending.splice(index, 1); reject(new ScreenCaptureError("screen-unavailable", "无法发送屏幕控制命令：" + error.message)); }
    });
  }
  dispose() {
    this.disposed = true;
    const child = this.child; this.child = null;
    const pending = this.pending.splice(0);
    for (const item of pending) item.reject(new ScreenCaptureError("screen-unavailable", "屏幕控制已停止"));
    if (child !== null) { try { child.stdin.write("QUIT\n"); child.stdin.end(); child.kill(); } catch { /* already gone */ } }
  }
}
function screenIndex(id) {
  const match = VALID_ID.exec(id);
  if (!match || Number(match[1]) > 31) throw new ScreenCaptureError("invalid-argument", "显示器编号无效");
  return Number(match[1]);
}
export function createScreenCapture(options = {}) {
  const platform = options.platform ?? process.platform;
  if (platform !== "win32") return { supported: false, async list() { return []; }, async capture() { throw new ScreenCaptureError("screen-unavailable", "远程屏幕展示目前仅支持 Windows Host"); }, async click() { throw new ScreenCaptureError("screen-unavailable", "远程屏幕点击目前仅支持 Windows Host"); }, dispose() {} };
  const worker = new PowerShellWorker(options);
  return {
    supported: true,
    async list() {
      const line = (await worker.request("LIST")).trim();
      if (line === "") throw new ScreenCaptureError("screen-unavailable", "无法读取电脑显示器");
      if (line.startsWith("ERR ")) throw new ScreenCaptureError("screen-unavailable", "无法读取电脑显示器：" + line.slice(4));
      try { return normalizeScreenRows(JSON.parse(line)); } catch { throw new ScreenCaptureError("screen-unavailable", "无法解析电脑显示器信息"); }
    },
    async capture(id) {
      const index = screenIndex(id);
      const line = (await worker.request("CAPTURE " + index)).trim();
      if (line === "ERR screen-not-found") throw new ScreenCaptureError("invalid-argument", "显示器不存在，请刷新显示器列表");
      if (!line.startsWith("OK ")) throw new ScreenCaptureError("screen-unavailable", "无法截取电脑屏幕" + (line.startsWith("ERR ") ? "：" + line.slice(4) : ""));
      const data = Buffer.from(line.slice(3), "base64");
      if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) throw new ScreenCaptureError("screen-unavailable", "电脑返回了无效的屏幕图像");
      return data;
    },
    async click(id, x, y, button = "left") {
      const index = screenIndex(id);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) throw new ScreenCaptureError("invalid-argument", "点击坐标无效");
      const kind = button === undefined ? "left" : button;
      if (!CLICK_BUTTONS.has(kind)) throw new ScreenCaptureError("invalid-argument", "鼠标按键无效");
      const line = (await worker.request("CLICK " + index + " " + x + " " + y + " " + kind)).trim();
      if (line === "OK") return;
      if (line === "ERR screen-not-found") throw new ScreenCaptureError("invalid-argument", "显示器不存在，请刷新显示器列表");
      if (line === "ERR coordinate-out-of-bounds") throw new ScreenCaptureError("invalid-argument", "点击坐标超出显示器范围");
      throw new ScreenCaptureError("screen-unavailable", "无法点击电脑屏幕" + (line.startsWith("ERR ") ? "：" + line.slice(4) : ""));
    },
    dispose() { worker.dispose(); }
  };
}
