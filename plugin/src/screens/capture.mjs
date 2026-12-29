/** Persistent Windows screen capture and pointer-click worker for the remote display page. */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const VALID_ID = /^screen-(\d{1,2})$/;
const CLICK_BUTTONS = new Set(["left", "right", "middle"]);
const PRESS_KEYS = new Set(["enter", "tab", "escape", "backspace", "delete", "up", "down", "left", "right", "home", "end", "insert", "space", "pageup", "pagedown", "print-screen", "volume-mute", "volume-up", "volume-down", "media-next", "media-prev", "media-play-pause", ...Array.from({ length: 12 }, (_, index) => "f" + (index + 1)), ..."abcdefghijklmnopqrstuvwxyz0123456789"]);
const KEY_MODIFIERS = new Set(["ctrl", "alt", "shift", "win"]);
export class ScreenCaptureError extends Error { constructor(code, message) { super(message); this.name = "ScreenCaptureError"; this.code = code; } }
export function normalizeScreenRows(value) {
  const rows = Array.isArray(value) ? value : value && typeof value === "object" ? [value] : [];
  return rows.map((raw, index) => {
    const x = Number(raw?.x), y = Number(raw?.y), width = Number(raw?.width), height = Number(raw?.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
    return { id: "screen-" + index, name: typeof raw?.name === "string" && raw.name.length > 0 ? raw.name : "DISPLAY" + (index + 1), primary: raw?.primary === true, x: Number.isFinite(x) ? Math.round(x) : 0, y: Number.isFinite(y) ? Math.round(y) : 0, width: Math.round(width), height: Math.round(height) };
  }).filter(Boolean);
}
const WORKER_SCRIPT = "$ErrorActionPreference = 'Stop'\nAdd-Type -Namespace DshScreenNative -Name Dpi -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"user32.dll\")] public static extern bool SetProcessDpiAwarenessContext(System.IntPtr value); [System.Runtime.InteropServices.DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware();'\n$perMonitor = $false\ntry { $perMonitor = [DshScreenNative.Dpi]::SetProcessDpiAwarenessContext([IntPtr]::new(-4)) } catch {}\nif (-not $perMonitor) { [DshScreenNative.Dpi]::SetProcessDPIAware() | Out-Null }\nAdd-Type -AssemblyName System.Windows.Forms\nAdd-Type -AssemblyName System.Drawing\nAdd-Type -Namespace DshScreenNative -Name Input -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"user32.dll\", SetLastError=true)] public static extern bool SetCursorPos(int X, int Y); [System.Runtime.InteropServices.DllImport(\"user32.dll\", SetLastError=true)] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, System.UIntPtr dwExtraInfo);'\nAdd-Type -Namespace DshScreenNative -Name Keyboard -MemberDefinition '[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public System.IntPtr dwExtraInfo; } [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Explicit, Size=40)] public struct INPUT { [System.Runtime.InteropServices.FieldOffset(0)] public uint type; [System.Runtime.InteropServices.FieldOffset(8)] public KEYBDINPUT ki; } [System.Runtime.InteropServices.DllImport(\"user32.dll\", SetLastError=true)] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize); [System.Runtime.InteropServices.DllImport(\"user32.dll\", SetLastError=true)] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, System.UIntPtr dwExtraInfo); [System.Runtime.InteropServices.DllImport(\"user32.dll\")] public static extern uint MapVirtualKey(uint uCode, uint uMapType); public static int SendText(string text) { int sent=0; foreach (char c in text) { INPUT[] a=new INPUT[2]; a[0].type=1; a[0].ki.wScan=c; a[0].ki.dwFlags=4; a[1].type=1; a[1].ki.wScan=c; a[1].ki.dwFlags=6; sent += (int)SendInput(2,a,System.Runtime.InteropServices.Marshal.SizeOf(typeof(INPUT))); } return sent; } public static void SendKey(byte vk, bool extended) { byte scan=(byte)MapVirtualKey(vk,0); uint flags=extended ? 1u : 0u; keybd_event(vk,scan,flags,System.UIntPtr.Zero); keybd_event(vk,scan,flags | 2u,System.UIntPtr.Zero); }'\nfunction Send-Line([string]$Text) { [Console]::Out.WriteLine($Text); [Console]::Out.Flush() }\nfunction Send-Screens {\n  $list = @()\n  $screens = [System.Windows.Forms.Screen]::AllScreens\n  for ($i = 0; $i -lt $screens.Length; $i++) {\n    $s = $screens[$i]\n    $list += [pscustomobject]@{ id = ('screen-{0}' -f $i); name = [string]$s.DeviceName; primary = [bool]$s.Primary; x = [int]$s.Bounds.X; y = [int]$s.Bounds.Y; width = [int]$s.Bounds.Width; height = [int]$s.Bounds.Height }\n  }\n  if ($list.Count -eq 0) { Send-Line '[]' } else { Send-Line (ConvertTo-Json -InputObject $list -Compress) }\n}\nfunction Send-Frame([int]$index) {\n  $screens = [System.Windows.Forms.Screen]::AllScreens\n  if ($index -lt 0 -or $index -ge $screens.Length) { Send-Line 'ERR screen-not-found'; return }\n  $b = $screens[$index].Bounds\n  $rawW = [int]$b.Width; $rawH = [int]$b.Height\n  if ($rawW -le 0 -or $rawH -le 0) { Send-Line 'ERR invalid screen bounds'; return }\n  $ratio = [Math]::Min(1.0, 1280.0 / [double]$rawW)\n  $w = [Math]::Max(1, [int][Math]::Round($rawW * $ratio)); $h = [Math]::Max(1, [int][Math]::Round($rawH * $ratio))\n  $src = [System.Drawing.Bitmap]::new($rawW, $rawH)\n  $g = [System.Drawing.Graphics]::FromImage($src)\n  try { $g.CopyFromScreen($b.Left, $b.Top, 0, 0, [System.Drawing.Size]::new($rawW, $rawH)) } finally { $g.Dispose() }\n  if ($ratio -lt 1.0) {\n    $out = [System.Drawing.Bitmap]::new($w, $h); $g2 = [System.Drawing.Graphics]::FromImage($out)\n    try { $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBilinear; $g2.DrawImage($src, 0, 0, $w, $h) } finally { $g2.Dispose(); $src.Dispose() }\n  } else { $out = $src }\n  $ms = [System.IO.MemoryStream]::new()\n  try {\n    $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1\n    $ep = [System.Drawing.Imaging.EncoderParameters]::new(1)\n    $ep.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [long]60)\n    try { $out.Save($ms, $enc, $ep) } finally { $ep.Dispose() }\n    Send-Line ('OK ' + [Convert]::ToBase64String($ms.ToArray()))\n  } finally { $ms.Dispose(); $out.Dispose() }\n}\nfunction Send-Click([int]$index, [int]$localX, [int]$localY, [string]$button) {\n  $screens = [System.Windows.Forms.Screen]::AllScreens\n  if ($index -lt 0 -or $index -ge $screens.Length) { Send-Line 'ERR screen-not-found'; return }\n  $b = $screens[$index].Bounds\n  if ($localX -lt 0 -or $localY -lt 0 -or $localX -ge $b.Width -or $localY -ge $b.Height) { Send-Line 'ERR coordinate-out-of-bounds'; return }\n  $x = [int]$b.X + $localX; $y = [int]$b.Y + $localY\n  if (-not [DshScreenNative.Input]::SetCursorPos($x, $y)) { Send-Line 'ERR cursor-failed'; return }\n  if ($button -eq 'right') { $down = 0x0008; $up = 0x0010 }\n  elseif ($button -eq 'middle') { $down = 0x0020; $up = 0x0040 }\n  else { $down = 0x0002; $up = 0x0004 }\n  [DshScreenNative.Input]::mouse_event([uint32]$down, 0, 0, 0, [UIntPtr]::Zero)\n  Start-Sleep -Milliseconds 25\n  [DshScreenNative.Input]::mouse_event([uint32]$up, 0, 0, 0, [UIntPtr]::Zero)\n  Send-Line 'OK'\n}\nfunction Send-Drag([int]$index, [int]$fromX, [int]$fromY, [int]$toX, [int]$toY, [string]$button) {\n  $screens = [System.Windows.Forms.Screen]::AllScreens\n  if ($index -lt 0 -or $index -ge $screens.Length) { Send-Line 'ERR screen-not-found'; return }\n  $b = $screens[$index].Bounds\n  if ($fromX -lt 0 -or $fromY -lt 0 -or $toX -lt 0 -or $toY -lt 0 -or $fromX -ge $b.Width -or $toX -ge $b.Width -or $fromY -ge $b.Height -or $toY -ge $b.Height) { Send-Line 'ERR coordinate-out-of-bounds'; return }\n  $sx = [int]$b.X + $fromX; $sy = [int]$b.Y + $fromY; $ex = [int]$b.X + $toX; $ey = [int]$b.Y + $toY\n  if (-not [DshScreenNative.Input]::SetCursorPos($sx, $sy)) { Send-Line 'ERR cursor-failed'; return }\n  if ($button -eq 'right') { $down = 0x0008; $up = 0x0010 } elseif ($button -eq 'middle') { $down = 0x0020; $up = 0x0040 } else { $down = 0x0002; $up = 0x0004 }\n  [DshScreenNative.Input]::mouse_event([uint32]$down, 0, 0, 0, [UIntPtr]::Zero)\n  try {\n    $steps = 12\n    for ($i = 1; $i -le $steps; $i++) {\n      $x = [int][Math]::Round($sx + ($ex - $sx) * ($i / [double]$steps))\n      $y = [int][Math]::Round($sy + ($ey - $sy) * ($i / [double]$steps))\n      [void][DshScreenNative.Input]::SetCursorPos($x, $y)\n      Start-Sleep -Milliseconds 22\n    }\n  } finally { [DshScreenNative.Input]::mouse_event([uint32]$up, 0, 0, 0, [UIntPtr]::Zero) }\n  Send-Line 'OK'\n}\nfunction Send-Scroll([int]$index, [int]$localX, [int]$localY, [int]$deltaY, [int]$deltaX) {\n  $screens = [System.Windows.Forms.Screen]::AllScreens\n  if ($index -lt 0 -or $index -ge $screens.Length) { Send-Line 'ERR screen-not-found'; return }\n  $b = $screens[$index].Bounds\n  if ($localX -lt 0 -or $localY -lt 0 -or $localX -ge $b.Width -or $localY -ge $b.Height) { Send-Line 'ERR coordinate-out-of-bounds'; return }\n  if (-not [DshScreenNative.Input]::SetCursorPos([int]$b.X + $localX, [int]$b.Y + $localY)) { Send-Line 'ERR cursor-failed'; return }\n  foreach ($axis in @(@{ d = $deltaY; flag = 0x0800 }, @{ d = $deltaX; flag = 0x1000 })) {\n    $remaining = [int]$axis.d\n    while ($remaining -ne 0) {\n      $chunk = [Math]::Sign($remaining) * [Math]::Min(120, [Math]::Abs($remaining))\n      $data = [BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$chunk), 0)\n      [DshScreenNative.Input]::mouse_event([uint32]$axis.flag, 0, 0, $data, [UIntPtr]::Zero)\n      $remaining -= $chunk\n      Start-Sleep -Milliseconds 8\n    }\n  }\n  Send-Line 'OK'\n}\nfunction Send-Key([string]$name) {\n  switch ($name.ToLowerInvariant()) {\n    'enter' { [DshScreenNative.Keyboard]::SendKey([byte]0x0D, $false); break }\n    'tab' { [DshScreenNative.Keyboard]::SendKey([byte]0x09, $false); break }\n    'escape' { [DshScreenNative.Keyboard]::SendKey([byte]0x1B, $false); break }\n    'backspace' { [DshScreenNative.Keyboard]::SendKey([byte]0x08, $false); break }\n    'delete' { [DshScreenNative.Keyboard]::SendKey([byte]0x2E, $true); break }\n    'up' { [DshScreenNative.Keyboard]::SendKey([byte]0x26, $true); break }\n    'down' { [DshScreenNative.Keyboard]::SendKey([byte]0x28, $true); break }\n    'left' { [DshScreenNative.Keyboard]::SendKey([byte]0x25, $true); break }\n    'right' { [DshScreenNative.Keyboard]::SendKey([byte]0x27, $true); break }\n    'home' { [DshScreenNative.Keyboard]::SendKey([byte]0x24, $true); break }\n    'end' { [DshScreenNative.Keyboard]::SendKey([byte]0x23, $true); break }\n    default { Send-Line 'ERR invalid-key'; return }\n  }\n  Send-Line 'OK'\n}\n$script:VirtualKeys = @{ enter=0x0D; tab=0x09; escape=0x1B; backspace=0x08; delete=0x2E; up=0x26; down=0x28; left=0x25; right=0x27; home=0x24; end=0x23; insert=0x2D; pageup=0x21; pagedown=0x22; space=0x20; 'print-screen'=0x2C; 'volume-mute'=0xAD; 'volume-up'=0xAF; 'volume-down'=0xAE; 'media-next'=0xB0; 'media-prev'=0xB1; 'media-play-pause'=0xB3 }\nfunction Send-Cursor([int]$index) {\n  $screens = [System.Windows.Forms.Screen]::AllScreens\n  if ($index -lt 0 -or $index -ge $screens.Length) { Send-Line 'ERR screen-not-found'; return }\n  $b = $screens[$index].Bounds; $p = [System.Windows.Forms.Cursor]::Position\n  Send-Line (([int]($p.X - $b.X)).ToString() + ' ' + ([int]($p.Y - $b.Y)).ToString())\n}\nfunction Resolve-KeyCode([string]$name) {\n  $n = $name.ToLowerInvariant()\n  if ($script:VirtualKeys.ContainsKey($n)) { return [int]$script:VirtualKeys[$n] }\n  if ($n -match '^f(1[0-2]|[1-9])$') { return 0x70 + [int]$Matches[1] - 1 }\n  if ($n -match '^[a-z0-9]$') { return [int][char]::ToUpperInvariant($n[0]) }\n  return -1\n}\nfunction Send-KeyCombo([string]$spec) {\n  $tokens = $spec.Split('+')\n  if ($tokens.Length -lt 1 -or $tokens[$tokens.Length - 1].Length -eq 0) { Send-Line 'ERR invalid-key'; return }\n  $keyName = $tokens[$tokens.Length - 1].ToLowerInvariant()\n  $modMap = @{ ctrl=0x11; shift=0x10; alt=0x12; win=0x5B }\n  $vkMods = @()\n  for ($i = 0; $i -lt $tokens.Length - 1; $i++) {\n    $mod = $tokens[$i].ToLowerInvariant()\n    if (-not $modMap.ContainsKey($mod)) { Send-Line 'ERR invalid-key'; return }\n    $vkMods += [byte]$modMap[$mod]\n  }\n  $vk = Resolve-KeyCode $keyName\n  if ($vk -lt 0) { Send-Line 'ERR invalid-key'; return }\n  $extended = @('delete','up','down','left','right','home','end','insert','pageup','pagedown','volume-mute','volume-up','volume-down','media-next','media-prev','media-play-pause') -contains $keyName\n  foreach ($mod in $vkMods) { $mf = 0; if ($mod -eq 0x5B) { $mf = 1 }; [DshScreenNative.Keyboard]::keybd_event([byte]$mod, 0, [uint32]$mf, [UIntPtr]::Zero) }\n  $kflags = 0; if ($extended) { $kflags = 1 }\n  [DshScreenNative.Keyboard]::keybd_event([byte]$vk, 0, [uint32]$kflags, [UIntPtr]::Zero)\n  Start-Sleep -Milliseconds 12\n  [DshScreenNative.Keyboard]::keybd_event([byte]$vk, 0, [uint32]($kflags -bor 2), [UIntPtr]::Zero)\n  for ($i = $vkMods.Length - 1; $i -ge 0; $i--) { $m = $vkMods[$i]; $mf = 2; if ($m -eq 0x5B) { $mf = 3 }; [DshScreenNative.Keyboard]::keybd_event([byte]$m, 0, [uint32]$mf, [UIntPtr]::Zero) }\n  Send-Line 'OK'\n}\nfunction Send-Move([int]$dx, [int]$dy) {\n  $pos = [System.Windows.Forms.Cursor]::Position\n  $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen\n  $nx = [Math]::Max($vs.Left, [Math]::Min($vs.Right - 1, $pos.X + $dx))\n  $ny = [Math]::Max($vs.Top, [Math]::Min($vs.Bottom - 1, $pos.Y + $dy))\n  if (-not [DshScreenNative.Input]::SetCursorPos([int]$nx, [int]$ny)) { Send-Line 'ERR cursor-failed'; return }\n  Send-Line 'OK'\n}\nfunction Send-Button([string]$button) {\n  if ($button -eq 'right') { $down = 0x0008; $up = 0x0010 } elseif ($button -eq 'middle') { $down = 0x0020; $up = 0x0040 } else { $down = 0x0002; $up = 0x0004 }\n  [DshScreenNative.Input]::mouse_event([uint32]$down, 0, 0, 0, [UIntPtr]::Zero)\n  Start-Sleep -Milliseconds 20\n  [DshScreenNative.Input]::mouse_event([uint32]$up, 0, 0, 0, [UIntPtr]::Zero)\n  Send-Line 'OK'\n}\nfunction Send-Wheel([int]$deltaY, [int]$deltaX) {\n  foreach ($axis in @(@{ d = $deltaY; flag = 0x0800 }, @{ d = $deltaX; flag = 0x1000 })) {\n    $remaining = [int]$axis.d\n    while ($remaining -ne 0) {\n      $chunk = [Math]::Sign($remaining) * [Math]::Min(120, [Math]::Abs($remaining))\n      $data = [BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$chunk), 0)\n      [DshScreenNative.Input]::mouse_event([uint32]$axis.flag, 0, 0, $data, [UIntPtr]::Zero)\n      $remaining -= $chunk\n      Start-Sleep -Milliseconds 8\n    }\n  }\n  Send-Line 'OK'\n}\nwhile ($true) {\n  $line = [Console]::In.ReadLine()\n  if ($null -eq $line) { break }\n  $line = $line.Trim()\n  try {\n    if ($line -eq 'LIST') { Send-Screens }\n    elseif ($line.StartsWith('CURSOR ')) { Send-Cursor ([int]$line.Substring(7)) }\n    elseif ($line.StartsWith('CAPTURE ')) { Send-Frame ([int]$line.Substring(8)) }\n    elseif ($line.StartsWith('CLICK ')) {\n      $parts = $line.Split(' ')\n      if ($parts.Length -ne 5) { Send-Line 'ERR invalid-click' }\n      else { Send-Click ([int]$parts[1]) ([int]$parts[2]) ([int]$parts[3]) $parts[4] }\n    }\n    elseif ($line.StartsWith('TYPE ')) {\n      $text = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line.Substring(5)))\n      if ($text.Length -gt 0) { [void][DshScreenNative.Keyboard]::SendText($text) }\n      Send-Line 'OK'\n    }\n    elseif ($line.StartsWith('KEY ')) { Send-KeyCombo $line.Substring(4) }\n    elseif ($line.StartsWith('MOVE ')) {\n      $parts = $line.Split(' ')\n      if ($parts.Length -ne 3) { Send-Line 'ERR invalid-move' } else { Send-Move ([int]$parts[1]) ([int]$parts[2]) }\n    }\n    elseif ($line.StartsWith('BUTTON ')) { Send-Button $line.Substring(7) }\n    elseif ($line.StartsWith('WHEEL ')) {\n      $parts = $line.Split(' ')\n      if ($parts.Length -ne 3) { Send-Line 'ERR invalid-wheel' } else { Send-Wheel ([int]$parts[1]) ([int]$parts[2]) }\n    }\n    elseif ($line.StartsWith('DRAG ')) {\n      $parts = $line.Split(' ')\n      if ($parts.Length -ne 7) { Send-Line 'ERR invalid-drag' }\n      else { Send-Drag ([int]$parts[1]) ([int]$parts[2]) ([int]$parts[3]) ([int]$parts[4]) ([int]$parts[5]) ([string]$parts[6]) }\n    }\n    elseif ($line.StartsWith('SCROLL ')) {\n      $parts = $line.Split(' ')\n      if ($parts.Length -ne 6) { Send-Line 'ERR invalid-scroll' }\n      else { Send-Scroll ([int]$parts[1]) ([int]$parts[2]) ([int]$parts[3]) ([int]$parts[4]) ([int]$parts[5]) }\n    }\n    elseif ($line -eq 'QUIT') { break }\n    else { Send-Line 'ERR unknown command' }\n  } catch { Send-Line ('ERR ' + $_.Exception.Message) }\n}";
export class PowerShellWorker {
  constructor(options) { this.options = options; this.child = null; this.buffer = ""; this.pending = []; this.lastStderr = ""; this.disposed = false; this.scriptDir = null; this.scriptPath = null; }
  start() {
    if (this.child !== null || this.disposed) return;
    if (this.scriptPath === null) {
      // The worker outgrew Windows' ~32K command-line limit, so launch it from a
      // per-worker temp script instead of -EncodedCommand.
      const dir = mkdtempSync(join(tmpdir(), "dsh-remote-screen-"));
      this.scriptDir = dir;
      this.scriptPath = join(dir, "worker.ps1");
      writeFileSync(this.scriptPath, "\uFEFF" + WORKER_SCRIPT, "utf8");
    }
    const command = this.options.powershellPath ?? "powershell.exe";
    const args = ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", this.scriptPath];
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
    if (this.scriptDir !== null) { try { rmSync(this.scriptDir, { recursive: true, force: true }); } catch { /* best effort */ } this.scriptDir = null; this.scriptPath = null; }
  }
}
function screenIndex(id) {
  const match = VALID_ID.exec(id);
  if (!match || Number(match[1]) > 31) throw new ScreenCaptureError("invalid-argument", "显示器编号无效");
  return Number(match[1]);
}
export function createScreenCapture(options = {}) {
  const platform = options.platform ?? process.platform;
  if (platform !== "win32") return { supported: false, async list() { return []; }, async capture() { throw new ScreenCaptureError("screen-unavailable", "远程屏幕展示目前仅支持 Windows Host"); }, async click() { throw new ScreenCaptureError("screen-unavailable", "远程屏幕点击目前仅支持 Windows Host"); }, async typeText() { throw new ScreenCaptureError("screen-unavailable", "远程键盘输入目前仅支持 Windows Host"); }, async pressKey() { throw new ScreenCaptureError("screen-unavailable", "远程键盘输入目前仅支持 Windows Host"); }, async move() { throw new ScreenCaptureError("screen-unavailable", "远程触摸板目前仅支持 Windows Host"); }, async button() { throw new ScreenCaptureError("screen-unavailable", "远程触摸板目前仅支持 Windows Host"); }, async wheel() { throw new ScreenCaptureError("screen-unavailable", "远程触摸板目前仅支持 Windows Host"); }, async cursor() { throw new ScreenCaptureError("screen-unavailable", "远程指针位置目前仅支持 Windows Host"); }, async drag() { throw new ScreenCaptureError("screen-unavailable", "远程拖动目前仅支持 Windows Host"); }, async scroll() { throw new ScreenCaptureError("screen-unavailable", "远程滚动目前仅支持 Windows Host"); }, dispose() {} };
  const worker = new PowerShellWorker(options);
  const inputWorker = new PowerShellWorker(options);
  // Warm both persistent STA workers at startup: the capture worker streams frames,
  // while clicks/typing/touchpad use their own queue and never wait behind a capture.
  void worker.request("LIST").catch(() => undefined);
  void inputWorker.request("LIST").catch(() => undefined);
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
      const line = (await inputWorker.request("CLICK " + index + " " + x + " " + y + " " + kind)).trim();
      if (line === "OK") return;
      if (line === "ERR screen-not-found") throw new ScreenCaptureError("invalid-argument", "显示器不存在，请刷新显示器列表");
      if (line === "ERR coordinate-out-of-bounds") throw new ScreenCaptureError("invalid-argument", "点击坐标超出显示器范围");
      throw new ScreenCaptureError("screen-unavailable", "无法点击电脑屏幕" + (line.startsWith("ERR ") ? "：" + line.slice(4) : ""));
    },
    async typeText(id, text) {
      const index = screenIndex(id);
      if (typeof text !== "string" || text.length === 0 || text.length > 2000) throw new ScreenCaptureError("invalid-argument", "输入文字长度需为 1–2000 个字符");
      const line = (await inputWorker.request("TYPE " + Buffer.from(text, "utf8").toString("base64"))).trim();
      if (line === "OK") return;
      throw new ScreenCaptureError("screen-unavailable", "无法向电脑输入文字" + (line.startsWith("ERR ") ? "：" + line.slice(4) : ""));
    },
    async pressKey(id, key, modifiers = []) {
      screenIndex(id);
      if (typeof key !== "string" || !PRESS_KEYS.has(key)) throw new ScreenCaptureError("invalid-argument", "不支持的按键");
      if (!Array.isArray(modifiers) || modifiers.length > 4 || modifiers.some((item) => !KEY_MODIFIERS.has(item)) || new Set(modifiers).size !== modifiers.length) throw new ScreenCaptureError("invalid-argument", "修饰键无效");
      const spec = [...modifiers, key].join("+");
      const line = (await inputWorker.request("KEY " + spec)).trim();
      if (line === "OK") return;
      if (line === "ERR invalid-key") throw new ScreenCaptureError("invalid-argument", "不支持的按键组合");
      throw new ScreenCaptureError("screen-unavailable", "无法向电脑发送按键" + (line.startsWith("ERR ") ? "：" + line.slice(4) : ""));
    },
    async drag(id, fromX, fromY, toX, toY, button = "left") {
      const index = screenIndex(id);
      for (const value of [fromX, fromY, toX, toY]) if (!Number.isInteger(value) || value < 0) throw new ScreenCaptureError("invalid-argument", "拖动坐标无效");
      const kind = button === undefined ? "left" : button;
      if (!CLICK_BUTTONS.has(kind)) throw new ScreenCaptureError("invalid-argument", "鼠标按键无效");
      const line = (await inputWorker.request("DRAG " + index + " " + fromX + " " + fromY + " " + toX + " " + toY + " " + kind)).trim();
      if (line === "OK") return;
      if (line === "ERR screen-not-found") throw new ScreenCaptureError("invalid-argument", "显示器不存在，请刷新显示器列表");
      if (line === "ERR coordinate-out-of-bounds") throw new ScreenCaptureError("invalid-argument", "拖动坐标超出显示器范围");
      throw new ScreenCaptureError("screen-unavailable", "无法拖动电脑鼠标" + (line.startsWith("ERR ") ? "：" + line.slice(4) : ""));
    },
    async scroll(id, x, y, deltaY, deltaX = 0) {
      const index = screenIndex(id);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) throw new ScreenCaptureError("invalid-argument", "滚动坐标无效");
      if (!Number.isInteger(deltaY) || !Number.isInteger(deltaX) || Math.abs(deltaY) > 12000 || Math.abs(deltaX) > 12000 || (deltaY === 0 && deltaX === 0)) throw new ScreenCaptureError("invalid-argument", "滚动距离无效");
      const line = (await inputWorker.request("SCROLL " + index + " " + x + " " + y + " " + deltaY + " " + deltaX)).trim();
      if (line === "OK") return;
      if (line === "ERR screen-not-found") throw new ScreenCaptureError("invalid-argument", "显示器不存在，请刷新显示器列表");
      if (line === "ERR coordinate-out-of-bounds") throw new ScreenCaptureError("invalid-argument", "滚动坐标超出显示器范围");
      throw new ScreenCaptureError("screen-unavailable", "无法滚动电脑页面" + (line.startsWith("ERR ") ? "：" + line.slice(4) : ""));
    },
    async move(id, dx, dy) {
      screenIndex(id);
      if (!Number.isInteger(dx) || !Number.isInteger(dy) || Math.abs(dx) > 10000 || Math.abs(dy) > 10000 || (dx === 0 && dy === 0)) throw new ScreenCaptureError("invalid-argument", "指针位移无效");
      const line = (await inputWorker.request("MOVE " + dx + " " + dy)).trim();
      if (line === "OK") return;
      if (line === "ERR cursor-failed") throw new ScreenCaptureError("screen-unavailable", "无法移动电脑鼠标指针");
      throw new ScreenCaptureError("screen-unavailable", "无法移动电脑鼠标指针" + (line.startsWith("ERR ") ? "：" + line.slice(4) : ""));
    },
    async button(id, button = "left") {
      screenIndex(id);
      if (!CLICK_BUTTONS.has(button)) throw new ScreenCaptureError("invalid-argument", "鼠标按键无效");
      const line = (await inputWorker.request("BUTTON " + button)).trim();
      if (line === "OK") return;
      throw new ScreenCaptureError("screen-unavailable", "无法点击电脑鼠标" + (line.startsWith("ERR ") ? "：" + line.slice(4) : ""));
    },
    async wheel(id, deltaY, deltaX = 0) {
      screenIndex(id);
      if (!Number.isInteger(deltaY) || !Number.isInteger(deltaX) || Math.abs(deltaY) > 12000 || Math.abs(deltaX) > 12000 || (deltaY === 0 && deltaX === 0)) throw new ScreenCaptureError("invalid-argument", "滚动距离无效");
      const line = (await inputWorker.request("WHEEL " + deltaY + " " + deltaX)).trim();
      if (line === "OK") return;
      throw new ScreenCaptureError("screen-unavailable", "无法滚动电脑页面" + (line.startsWith("ERR ") ? "：" + line.slice(4) : ""));
    },
    async cursor(id) {
      const index = screenIndex(id);
      const line = (await inputWorker.request("CURSOR " + index)).trim();
      const match = /^(-?\d+) (-?\d+)$/.exec(line);
      if (!match) throw new ScreenCaptureError("screen-unavailable", "无法读取电脑鼠标指针位置");
      return { x: Number(match[1]), y: Number(match[2]) };
    },
    dispose() { worker.dispose(); inputWorker.dispose(); }
  };
}
