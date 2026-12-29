# DSH Remote 移动协议 v1（草案，实现契约）

> 状态：**v1 冻结**（2026-11-11）。插件端与 App 端都按本文件实现；任何变更先改本文件并通知两端。
> 传输：局域网直连 / 内置 WireGuard 私网上的 HTTP/1.1 + JSON + SSE（Server-Sent Events），无外部运行时依赖。

## 0. 术语

- **Host**：运行 DeepSeek Harness 的电脑；插件 `dsh-remote` 以 Cordis 插件形式跑在 DSH 主进程内。
- **App**：手机端 React Native（Expo）应用，包名 `dev.dsh.remote`。
- **Device**：完成配对的一个 App 实例，持有长期 bearer token。
- **Session**：DSH 会话（`~/.dsh/sessions` 中的一份会话日志），由 Host 端 Agent 驱动。
- **Subscription**：App 对某个 session 打开的实时跟随流，服务端基于 DSH `sessionController.follow()` 实现。

## 1. 发现与配对

### 1.1 Host 启动

插件在 Host 上监听 `0.0.0.0:<port>`（默认 **8790**，可用配置 `port` 覆盖）。监听成功后：

1. 写 `<DSH_HOME>/plugins/dsh-remote/pairing.json`：`{ hostId, hostName, protocol: 1, port, addresses: [...], tailscaleUrl, pairingCode, pairingExpiresAt, updatedAt }`（不含 device token）。
2. 生成 `<DSH_HOME>/plugins/dsh-remote/pairing.png`（二维码）与 `pairing.txt`（便于 CLI 查看/复制）。
3. 通过 `ctx.logger.info` 打印：`dsh remote: http://<lan-ip>:8790 (pair code 123456)`。
4. 在 loopback 提供配对页：`http://127.0.0.1:8790/pair`（只允许 loopback 访问；显示二维码/验证码/设备列表）。

### 1.2 二维码负载

URI scheme，便于 App 扫码直接解析：

```
dshremote://pair?u=http%3A%2F%2F192.168.1.23%3A8790&c=123456&h=<hostId>&n=<hostName>
```

- `u`：Host 首选基地址（URL 编码），App 之后再拼 `/v1/...`。优先使用可识别的物理局域网地址；未检测到可用局域网地址时兼容地回退到旧备用地址或回环地址。当前远程访问由配对后的内置 WireGuard 提供。
- `alt`：可选备用基地址，仅为旧客户端保留的兼容字段（历史上承载 Tailscale 备用地址）；当前 Host 仍可能写入以支持旧版 App，但新 App 界面与远程方案以内置 WireGuard 为准。
- `c`：一次性配对码（6 位数字，TTL 10 分钟，配对成功即轮换）。
- `h`：hostId（稳定 UUID，用于识别同一台电脑）。
- `n`：可选，Host 显示名。

### 1.3 配对接口

`POST /v1/pair`（无需认证）

```json
{ "code": "123456", "deviceId": "optional-client-generated-uuid", "deviceName": "Pixel 9", "platform": "android", "appVersion": "0.1.0" }
```

成功 `200`：

```json
{
  "protocol": 1,
  "token": "<64-hex device token>",
  "deviceId": "<uuid>",
  "host": { "id": "<hostId>", "name": "DESKTOP-XXX", "platform": "win32", "dshVersion": "0.2.2-rc.1", "pluginVersion": "0.1.0" }
}
```

失败：`401 pairing-invalid` / `429 pairing-locked`（连续 5 次失败锁定 5 分钟）。

### 1.4 鉴权

除 `GET /v1/health`、`POST /v1/pair`、`GET /pair` 外，所有接口要求：

```
Authorization: Bearer <token>
```

SSE 与图片/附件下载额外允许 `?token=<token>`（EventSource 无法自定义 header）。token 持久化在 Host 的 `<DSH_HOME>/plugins/dsh-remote/devices.json`（只存 SHA-256）。

失败统一 `401 unauthorized`。

## 2. 通用约定

- Content-Type：`application/json; charset=utf-8`。
- 时间：毫秒 Unix 时间戳（number）。
- 错误响应：

```json
{ "error": { "code": "session-not-found", "message": "human readable", "details": {} } }
```

错误码：`invalid-argument`、`unauthorized`、`pairing-invalid`、`pairing-locked`、`protocol-unsupported`、`session-not-found`、`session-unavailable`、`stream-unavailable`、`approval-gone`、`rate-limited`、`internal`。
- 幂等：`POST .../prompt` 带客户端生成的 `requestId`（uuid），重复请求返回同样 accepted，不重复入队。

## 3. 接口

### 3.1 `GET /v1/health`

无需认证。

`tailscaleUrl` 是保留的兼容字段（历史 Tailscale 根地址，可能为 `null`）；`/v1/host` 和配对响应仍提供，不作为当前远程访问方案。内置 WireGuard 由 `/v1/vpn/peers` 与 `capabilities.wireguard` 提供；旧 `publicUrl`、`tunnel` 已移除，协议版本仍为 1，客户端应继续容忍可选字段。

```json
{ "ok": true, "name": "dsh-remote", "protocol": 1, "pluginVersion": "0.1.0", "dshVersion": "0.2.2-rc.1", "hostId": "...", "pairingRequired": true, "time": 1763000000000 }
```

### 3.2 `GET /v1/host`

```json
{
  "hostId": "...", "name": "DESKTOP", "platform": "win32", "dshVersion": "0.2.2-rc.1", "pluginVersion": "0.1.0",
  "protocol": 1,
  "capabilities": { "assistantStream": true, "approvals": true, "models": true, "problemQuestions": false, "attachments": false, "images": true, "wireguard": false },
  "defaultCwd": "D:\\Code\\demo",
  "devices": [ { "deviceId": "...", "name": "Pixel 9", "platform": "android", "createdAt": 1763000000000, "lastSeenAt": 1763000000000, "current": true } ]
}
```

### 3.3 会话列表

`GET /v1/sessions?limit=30&cursor=<opaque>`

```json
{
  "items": [{
    "sessionId": "session-...",
    "title": "修复登录 bug",
    "createdAt": 1763000000000,   // 冷会话可能为 0（Host 列表未携带创建时间）
    "updatedAt": 1763000005000,
    "cwd": "D:\\Code\\demo",
    "running": true,
    "active": true,
    "blank": false,
    "agentAvailable": true,
    "model": { "provider": "opencode-go", "model": "deepseek-v4.1-flash", "reasoningEffort": "high" },
    "lastMessage": null,          // 当前实现未计算（可空）；App 必须容错
    "parentSessionId": null,
    "origin": null,
    "agentPreset": "standard"
  }],
  "nextCursor": null
}
```

映射：DSH `sessionController.list()` 的行；`title` 取行内 projection title 或 `session/title` 事件；`lastMessage` 为最佳努力的最近一条用户/助手文本摘要（Host 端截断到 200 字符）。

插件 0.1.9 起，宿主提供 `workspaceRegistry` 时，每行还包含 `workspaceId`、`workspaceTitle`、`workspacePath`。项目成员关系以宿主注册表为准，`workspaceId: null` 表示电脑端“未分组”，不能仅凭相同 `cwd` 推断归属。不支持该服务的旧宿主省略这些字段。

插件 0.1.10 起，同一响应还包含 `workspaces: [{ id, title, path }]`，它是按桌面顺序返回的完整项目清单，不受会话 `limit` 或 `cursor` 限制，包含没有主对话的项目。手机必须依次读取全部会话分页，再将主对话按真实 ID 放入项目；不能从第一页的目录反推项目数量。清单为 `[]` 表示没有注册项目，缺少该字段才使用旧版兼容分组。有未分组的主对话时另显示“未分组”，其数量不计入注册项目数。

### 3.4 新建会话

`POST /v1/sessions`

```json
{ "cwd": "D:\\Code\\demo", "agentPreset": "standard" }
```

在已注册项目内新建时，使用 `{ "workspaceId": "...", "agentPreset": "standard" }`；`workspaceId` 与 `cwd` 互斥。兼容旧手机的 `cwd` 请求会先通过宿主 `workspaceRegistry.resolveByPath()` 解析已有项目，再以项目 ID 创建，确保电脑端归组；未注册目录继续作为未分组会话创建，不自动注册新项目。

→ `{ "sessionId": "session-...", "agentPreset": "standard" }`

### 3.5 会话详情（一次性快照）

`GET /v1/sessions/:id`

```json
{
  "sessionId": "...",
  "title": "...",
  "header": { "id": "...", "createdAt": 0, "cwd": "...", "agentPreset": "standard" },
  "state": { "active": true, "running": true, "queue": [], "pendingInput": [] },
  "projections": { "modelSelection": { "next": { "provider": "x", "model": "y" } } }
}
```

### 3.6 历史分页

`GET /v1/sessions/:id/history?beforeSeq=<n>&maxMessages=100`

```json
{ "records": [ { "type": "event", "event": { "type": "user/message", "seq": 12, "time": 1763000000000, "data": {} } } ], "cursor": 3, "hasMore": true }
```

- 记录顺序：**按 seq 升序**。
- `cursor` 是本次页面的**包含式**边界（DSH `events` 语义）；继续向前翻页时传 `beforeSeq = cursor - 1`。
- `event.data` 是 DSH 原始事件数据（见 §5）。

### 3.7 打开实时跟随流（App 进入聊天页时调用）

`POST /v1/sessions/:id/open`

```json
{ "maxMessages": 60, "turnWindow": { "minMessages": 40, "minTurns": 1 }, "assistantStream": true }
```

→ `{ "subscriptionId": "sub_...", "sessionId": "..." }`

随后在 `GET /v1/events` SSE 连接上收到：
1. `session.snapshot`（完整开场快照，含历史记录）
2. 之后持续：`session.event`、`session.assistant`、`session.state` …
3. 断开/重连后由 App 重新 `open`（服务端会重新发快照；不做增量回放）。同一 App 对同一 session 重复 open 会替换旧订阅。

`POST /v1/sessions/:id/close` → `{ "closed": true }`（幂等）。

### 3.8 发送消息

`POST /v1/sessions/:id/prompt`

```json
{
  "requestId": "uuid",
  "mode": "queue",
  "content": [ { "type": "text", "text": "帮我看看这个报错" } ],
  "clientTimeZone": "Asia/Shanghai"
}
```

→ `{ "accepted": true, "requestId": "uuid" }`；`mode` 可为 `queue`（下一轮）或 `steer`（当前轮插话）。

图片（可选，需 `capabilities.images`）：`{ "type": "image", "mediaType": "image/jpeg", "data": "<base64>", "name": "photo.jpg" }`（≤ 5 MB/张，最多 4 张）。

#### 等待队列（可选能力 `capabilities.queueActions`）

DSH 0.3 的 `session.state.queue` 会实时下发队列（Host 用 `observeState` 观察 inbox splice）。App 在输入框上方显示 Queue Dock；运行中发送默认 `mode: "queue"`。

`queue` 条目：`{ "id": "msg_...", "placement": "queued" | "steering", "requestId": "uuid?", "text": "...", "imageCount": 1, "fileCount": 0 }`。`placement: "context"` 的注入项不下发。`requestId` 与 App 发送 prompt 时的 `requestId` 相同，用于把乐观气泡交给队列行、避免重复显示。

- `POST /v1/sessions/:id/queue/:itemId`
  - 编辑：`{ "action": "edit", "text": "新内容" }`（仅文本；带图片/文件的队列项不可编辑）
  - 引导（steer 到当前轮）：`{ "action": "steer" }`
  - 删除：`{ "action": "remove" }`
  - → `{ "accepted": true }`；已处理/过期 → `404 not-found`，当前轮不再接受引导 → `409 session-unavailable`。

`session.state`（SSE `session.state` 与 `GET /v1/sessions/:id` 的 `state`）：`{ active, running, queue: QueueItem[] | null, pendingInput }`。

#### 内置 WireGuard 动态配置（可选能力 `capabilities.wireguard`，新版插件与 Android App）

Host 配置了 `vpnControlUrl` 后向控制面注册自己，得到独立私网和 Host peer；每台手机仍在**本机**生成 Curve25519 密钥对，只把公钥交给 Host。Host 通过控制面为手机分配独立 `/32` 地址并下发以下连接参数，手机内置 WireGuard 直接使用，无需安装或导入其他 App 的配置。

`POST /v1/vpn/peers`（需要手机设备 token）

```json
{ "publicKey": "<base64 WireGuard public key>", "name": "Pixel 9" }
```

→ `200`：

```json
{
  "endpoint": "203.0.113.5:51820",
  "serverPublicKey": "<base64>",
  "address": "10.67.0.19", "prefixLength": 32,
  "allowedIps": ["10.67.0.16/28"], "subnet": "10.67.0.16/28",
  "hostAddress": "10.67.0.18", "mtu": 1420
}
```

手机用本地私钥、`address/prefixLength`、`endpoint`、`serverPublicKey` 和 `allowedIps` 组装 wg-quick 风格配置；`AllowedIPs` 只含自己的 `/28`，是 split tunnel，不接管普通上网流量。连接后 Host 可通过 `http://<hostAddress>:<Host 端口>`（默认 8790）访问。

同一 `deviceId`+公钥重试幂等；改变公钥返回 409；设备被 `DELETE /v1/devices/:id` 撤销时 Host 同时调用控制面移除 WireGuard peer。控制 API 返回错误时本接口以 `503 feature-unavailable` 返回说明。Host 未启用时能力位为 `false`，旧 Host 不受影响。

#### 远程屏幕（可选能力 `capabilities.screens`，插件 0.1.21+；点击输入 `capabilities.screenInput`，插件 0.1.22+；键盘输入 `capabilities.screenKeyboard`，插件 0.1.23+；拖动/滚轮 `capabilities.screenPointer`，插件 0.1.24+；光标位置读取插件 0.1.27+）

- `GET /v1/screens`（需设备 token）→ `{ "screens": [{ "id": "screen-0", "name": "\\\\.\\DISPLAY1", "primary": true, "x": 0, "y": 0, "width": 1920, "height": 1080 }] }`。只枚举 Windows Host 当前可见的物理显示器；多显示器按系统顺序编号为 `screen-0`、`screen-1`…
- `GET /v1/screens/:id/frame`（需 `Authorization: Bearer <token>`）→ `200 image/jpeg`，`Cache-Control: no-store`、`X-Content-Type-Options: nosniff`。当前屏幕实时抓取，最长边缩放到 ≤1280px，JPEG 质量 60（插件 0.1.28+ 使用双线性缩放，抓屏更快）；不落盘。
 - `POST /v1/screens/:id/click`（需设备 token）body `{ "x": 960, "y": 540, "button": "left" }`；坐标是该显示器内以物理像素为单位的局部坐标，`button` 默认 `left`，可 `left/right/middle`。成功返回 `{ "clicked": true }`；越界/非整数/未知显示器 `400 invalid-argument`，桌面不可控 `409 stream-unavailable`。`capabilities.screenInput=true` 表示支持此接口。
- `POST /v1/screens/:id/type` body `{ "text": "你好" }`（1–2000 字符）→ `{ "typed": true }`；使用 Win32 `SendInput`（`KEYEVENTF_UNICODE`）把 Unicode 文字送到当前焦点窗口。`POST /v1/screens/:id/key` body `{ "key": "enter" }`，支持 `enter/tab/escape/backspace/delete/up/down/left/right/home/end/insert/space/pageup/pagedown/print-screen/f1…f12/a-z/0-9/volume-mute/volume-up/volume-down/media-next/media-prev/media-play-pause` → `{ "pressed": true }`。插件 0.1.26+ 支持可选 `modifiers`: `["ctrl","shift"]`（`ctrl/alt/shift/win` 去重数组），Host 按按下修饰键→按键→逆序释放执行组合键（如 `ctrl+shift+c`、`win+d`）。`capabilities.screenKeyboard=true` 表示支持基础键盘能力。
- `POST /v1/screens/:id/drag`（插件 0.1.24+）body `{ "fromX": 300, "fromY": 400, "toX": 900, "toY": 700, "button": "left" }`，按下、以 12 个插值点平滑移动（每步约 22ms）后释放 → `{ "dragged": true }`。`POST /v1/screens/:id/scroll` body `{ "x": 900, "y": 500, "deltaY": -360, "deltaX": 0 }`，`deltaY`/`deltaX` 为 -12000..12000 的滚轮增量（120 为一格），垂直用 `MOUSEEVENTF_WHEEL`、水平用 `MOUSEEVENTF_HWHEEL` 逐格发送 → `{ "scrolled": true }`。两者坐标同样为所选显示器内局部物理像素；`capabilities.screenPointer=true` 表示支持。
- 插件 0.1.26+ 新增触摸板输入：`POST /v1/screens/:id/move` body `{ "dx": 24, "dy": -13 }`（相对当前光标移动，整数且不同时为 0）→ `{ "moved": true }`；`POST /v1/screens/:id/button` body `{ "button": "left" | "right" | "middle" }` 在当前光标位置按下并释放 → `{ "clicked": true }`；`POST /v1/screens/:id/wheel` body `{ "deltaY": -120, "deltaX": 0 }` 在当前光标位置发送滚轮 → `{ "scrolled": true }`。`/move` 以 `Cursor.Position` + 虚拟屏幕边界钳制；`/button` 与 `/wheel` 不要求坐标，供触摸板使用。
- 插件 0.1.27+ 新增指针位置读取：`GET /v1/screens/:id/cursor`（需设备 token）→ `{ "x": 640, "y": 420 }`，返回当前电脑指针相对所选显示器的局部物理像素坐标；指针不在该显示器内时坐标可越界，由 App 隐藏标记。Host 将抓屏（`list`/`capture`）与输入（`click`/`type`/`key`/`drag`/`scroll`/`move`/`button`/`wheel`/`cursor`）拆分为两个预热的独立 PowerShell 工作进程，输入请求不再排队等待抓屏完成。
- 能力未启用 → `capabilities.screens=false`，接口返回 `503 feature-unavailable`。id 无效/该显示器已不存在 → `400 invalid-argument`；桌面锁定或抓取失败 → `409 stream-unavailable`。
- 屏幕捕获仅支持 Windows Host；macOS/Linux Host 能力位为 false。Host 的持久 PowerShell 工作进程使用 `SetProcessDpiAwarenessContext(PER_MONITOR_AWARE_V2)`，确保不同缩放显示器返回各自物理像素边界，不会在副屏向左偏移。App 项目页左滑进入远程屏幕页，按设计稿布局提供顶部品牌与动作按钮、模式/显示器下拉、远程画面、操作行与触控面板；点按/拖动预览均按 `floor(local/view * screen)` 映射并夹在边界内。App 0.1.37 使用双槽保留各自上一帧 URI、禁用 Android Image 淡入（`fadeDuration=0`），只让隐藏槽加载下一帧后瞬间切换；上一帧抵达约 32ms 后请求下一帧（失败时退避 700ms），5s 超时重试，页面失焦暂停轮询；前台每约 140ms 读取一次 `/cursor` 在预览中显示指针标记，点击/拖动/滚动时立即更新。全屏会锁定横屏并按安全区适配画面，退出或页面失焦恢复竖屏。Host 抓屏与输入各使用一个在服务创建时预热的持久 PowerShell 工作进程。手机输入法（文字/特殊键）与「按住说话」语音转写通过 `/type`、`/key` 发送；触控/滚动通过 `/click`、`/drag`、`/scroll` 发送；提醒设置仅存于 App 本地。

### 3.9 取消 / 重命名 / 选模型

消息操作扩展（插件 0.1.15+）：

- `POST /v1/sessions/:id/fork` `{ "atSeq": 42, "requestId": "uuid" }` → `{ "sessionId": "..." }`。包含指定消息的历史前缀，新对话沿用源项目；同一请求在十分钟内重试不会重复创建分支。
- `GET /v1/sessions/:id/feedback` → `{ "items": [...] }`，返回 DSH 已保存的消息反馈。
- `POST /v1/sessions/:id/feedback` `{ "messageId": "...", "rating": "positive", "ifVersion": null }`。`rating` 支持 `positive`、`negative` 和撤回用的 `null`；已有反馈必须带当前 `version`，版本冲突返回 409 并重新读取。
- Host 的 `capabilities.messageFork`、`capabilities.messageFeedback` 标明可用性。反馈直接使用 DSH `messageFeedback` 服务，不在手机端伪造保存成功。

- `POST /v1/sessions/:id/cancel` → `{ "accepted": true }`
- `POST /v1/sessions/:id/rename` `{ "title": "..." }` → `{ "title": "...", "seq": 42 }`
- `POST /v1/sessions/:id/model` `{ "provider": "...", "model": "...", "reasoningEffort": "high" }` → `{ "selected": { ... } }`
- `GET /v1/models` → DSH `modelCatalog` 原样：`{ default, routableProviders, groups: [{ id, name, models: [...] }], failures: [] }`

### 3.10 审批（可选能力）

当 Host 需要用户批准敏感工具调用时：

- REST 列表：`GET /v1/approvals` → `{ items: [Approval] }`
- SSE 推送：`approval.request` / `approval.resolved`
- 回答：`POST /v1/approvals/:approvalId` `{ "decision": "allow" | "reject" }`
  → `{ "resolved": true, "outcome": "allowed" | "rejected" }`；已过期/已由桌面回答 → `410 approval-gone`。

`Approval`：

```json
{ "id": "apr_...", "sessionId": "...", "tool": "pwsh", "callId": "call_...", "reason": "run command", "displayReason": "执行命令：npm install", "requestedAt": 1763000000000, "expiresAt": null }
```

DSH 0.3 的 `ApprovalRequestEvent` 字段是 `toolName` 与本地化对象 `displayReason`；Host 插件会将前者映射为 `tool`，并把 `displayReason` 按 `zh-CN` / `zh` / `en` 顺序转成字符串。SDK 只支持一次性 `allow` / `reject`（对应 DSH `allowed-once` / `rejected`），不宣称支持持久化「记住选择」。

### 3.11 设备管理

- `GET /v1/devices` → `{ items: [{ deviceId, name, platform, createdAt, lastSeenAt, current }] }`
- `DELETE /v1/devices/:deviceId` → `{ "removed": true }`（当前设备可删除自己；删除后 token 立即失效）

### 3.12 本地配对页

`GET /pair`（仅 loopback）：HTML 页面，展示二维码（QR 由插件生成，内联 SVG）、6 位配对码、有效期、已配对设备。中英文文案。

## 4. SSE 事件流 `GET /v1/events`

- Headers：`Content-Type: text/event-stream`、`Cache-Control: no-cache`、`Connection: keep-alive`。
- 心跳：每 15s 发送 `event: ping`，`data: {"t":<ms>}`。
 - 客户端空闲看门狗固定 **60s**：只有连续 60s 未收到任何 SSE 数据（含 15s 心跳）才丢弃连接并退避重连；App 切后台或短暂空闲不主动关闭/重连，前台回到仍存活的流时复用原连接，不重新 health/host 校验或重新 open。
- 帧格式（标准 SSE）：

```
id: 42
event: session.event
data: {"subscriptionId":"sub_...","sessionId":"...","event":{...}}

```

- 线程语义：所有事件均带 `subscriptionId`（全局事件如 `session.added` 除外）。
- 连接上限：每设备 1 条 SSE；重复连接会关闭旧连接（`event: connection.replaced`）。
- 事件类型：

| event | data |
|---|---|
| `hello` | `{ protocol, serverTime, hostId, subscriptions: [] }` |
| `session.snapshot` | `{ subscriptionId, sessionId, header, records, hasMore, cursor, projections }` |
| `session.event` | `{ subscriptionId, sessionId, event: SessionEvent }` |
| `session.assistant` | `{ subscriptionId, sessionId, frame: AssistantStreamFrame }` |
| `session.state` | `{ subscriptionId, sessionId, state: { active, running, queue, pendingInput } }`；queue 项结构见 §3.8 |
| `session.other` | 前向未知的 follow 帧，`{ subscriptionId, sessionId, frame }`，App 可忽略 |
| `subscription.closed` | `{ subscriptionId, sessionId, reason }` |
| `session.added` | `{ row: SessionRow }` |
| `session.removed` | `{ sessionId }` |
| `session.status` | `{ sessionId, running, active }` |
| `approval.request` | Approval |
| `approval.resolved` | `{ id, outcome }` |
| `error` | `{ code, message }`（连接级） |

## 5. 会话事件子集（App 必须渲染）

所有 `records[].event` / `session.event.event` 都是 DSH 原始 `SessionEvent`：`{ type, seq, time, data, surfaceOp?, sourceEventSeqs?, ignorable? }`。

App 渲染以下子集，其他类型忽略（可折叠显示）：

| type | data 关键字段 | App 展示 |
|---|---|---|
| `user/message` | `data = { role:"user", content:[{type:"text",text}|{type:"image",...}], source }` | 用户气泡 |
| `assistant/message` | `data = { message: { role:"assistant", content:[...] }, ... }` | 助手气泡（text/reasoning/tool-call 块） |
| `tool/call` | `{ callId, name, input }`（以实际为准） | 工具调用卡片 |
| `tool/result` | `data = { callId?, message:{ role:"tool", content:[...] }, isError }` | 工具结果（代码/文本/错误） |
| `turn/start` / `turn/end` | 边界数据 | 轮次分隔/停止按钮状态 |
| `session/title` | `{ title }` | 更新标题 |
| `model/selection` | `{ provider, model, reasoningEffort? }` | 顶部模型标签 |
| `working-directory/change` | `{ cwd }` | 顶部路径标签 |
| `compaction/*` | — | “上下文压缩”提示（可忽略） |
| `approval/asked` / `approval/decided` | `{ requestId, tool, outcome? }` | 审批卡片状态 |
| `todo/write` | todo 数组 | 可选：任务清单 |

`AssistantStreamFrame`（来自 follow 的 `assistantStream` 帧）：`{ type:"assistant-stream", ... }`，Host 端原样转发；包含 attempt 级 start/chunk/end 帧，chunk 携带增量文本/推理。App 用 `code-block`/`streaming-response` 组件渲染增量，收到 `assistant/message` 事件后用最终消息替换流式内容（按 seq/attempt 对齐）。

> 精确字段以 Host 端真实样本为准：集成时 Lead 会把真实抓包补到 `docs/wire-events.md`。App 端必须对缺失字段容错。

## 6. App 行为要求

1. **连接**：启动时若保存了 token，依次对保存的主地址与备用地址执行 `GET /v1/health` + `GET /v1/host` 校验，仅在网络错误或超时时尝试下一个地址；任一路由成功即恢复并记住可用地址，全部失败进入配对失败页。恢复中可取消并返回连接页，迟到的响应不得覆盖取消后的状态。
2. **重连**：SSE 断开按指数退避（1s/2s/4s… 最大 30s）重连，成功后对当前打开的会话重新 `open`（保留当前事件直至新快照替换），UI 显示“重连中”状态。
3. **前台/后台**：App 进入后台时保留 SSE 连接，不主动关闭或重连；客户端空闲看门狗固定 60s，只有连续一分钟无数据才断开。回到前台时若流仍存活则直接复用（不 health/host 校验、不重新打开会话）；若流已断开则立即重连 SSE，打开后恢复当前会话订阅。
4. **乐观消息**：发送后立即显示用户气泡（`pending` 状态），收到 `user/message`（同 `requestId` 或文本匹配）后转正；失败显示重试。运行中发送默认 `queue`；`session.state.queue` 出现同一 `requestId` 后由 Queue Dock 接管该行，不再重复显示乐观气泡。
5. **审批**：收到 `approval.request` 时用 beUI `MorphingModal` 在屏幕顶部弹出（「等待审批」、工具与理由、拒绝 / 允许一次），回答后立即关闭并显示结果；底部输入区不被审批卡替换。
6. **停止 / 队列**：`running` 且输入框为空时右下角是停止按钮；有文字/附件时变成发送按钮，点击按 `queue` 发送，清空后恢复停止。模型运行状态（鲸鱼尾巴 + 用时）固定在输入框上方（队列 Dock 之上）；排队行右侧提供编辑、删除、引导图标按钮：编辑只含文本的队列项，删除调用 `remove` 撤销排队，引导立即 `steer` 到当前轮。
7. **内置 WireGuard**：Host 支持且 App 内置隧道时，设置页可「连接内置 VPN」。首次调用 Android `VpnService` 授权，私钥存手机 SecureStore，只上传公钥；连接后客户端切到 `http://<hostAddress>:<原端口>`，断开时尝试回到原地址。无此能力/旧插件或非 Android 安装包不显示可用入口。
8. **安全**：token 存 `expo-secure-store`；明文 HTTP 仅限局域网；设置页显示当前 Host 并支持“断开/重新配对”。

## 7. 版本与兼容

- 协议版本 `1`。服务端在 `hello`/`health` 返回 `protocol`；App 只接受 `1`，否则提示升级。
- 未知 SSE 事件/未知 session 事件类型必须忽略而不是崩溃。
- 未知 JSON 字段必须容忍（向前兼容）。

## 8. 错误与限流（实现提示）

- 单设备请求限流 30 req/s（突发 60），超限 `429 rate-limited`。
- 会话 prompt 在 Host 端是串行队列，`accepted` 只代表入队成功；运行态以 `session.state`/事件为准。
- SSE 连接在 token 失效时发 `error unauthorized` 后关闭。

## 9. 真实宿主验证记录（2026-11-11，DSH 0.2.2-rc.1）

以下字段来自真实桌面版 DSH 宿主（隔离 DSH_HOME）抓包，两端实现以本节为准（与上文冲突时本节胜出）。

### 9.1 AssistantStreamFrame（SSE `session.assistant` 的 frame）

```json
{ "type": "start",   "attemptId": "session-...:1", "revision": 1, "turn": 1, "step": 1, "startedAfterSeq": 13 }
{ "type": "chunk",   "attemptId": "...", "revision": 2, "index": 0, "time": 1794388809188,
  "chunk": { "type": "block-start", "index": 0, "blockType": "text" } }
{ "type": "chunk",   "attemptId": "...", "revision": 3, "index": 1, "time": 1794388809189,
  "chunk": { "type": "text-delta", "index": 0, "text": "PONG" } }
{ "type": "chunk",   "chunk": { "type": "block-end", "index": 0, "block": { "type": "text", "text": "PONG" } } }
{ "type": "chunk",   "chunk": { "type": "usage", "usage": { "inputTokens": 9314, "outputTokens": 4 } } }
{ "type": "end",     "attemptId": "..." }
```

- App 只渲染 `chunk.type === "text-delta"`（追加 `chunk.text`）与 `chunk.type === "block-start"`（新块，可忽略）；其他 chunk 忽略。
- `attemptId` 用于把流式文本归入当前 assistant 气泡；收到 `assistant/message` 事件后用最终消息替换。

### 9.2 需要过滤的注入消息

`user/message` 事件的 `data.source.kind` 取值：

| source.kind | 含义 | App 处理 |
|---|---|---|
| `user` | 真实用户输入（含 `rpcId`） | **显示为用户气泡**，用 `rpcId` 匹配乐观消息 |
| `runtime-context` | 运行时上下文（工作目录/沙箱/审批策略/技能目录等） | 隐藏 |
| 其他（如 `user-question-reply`） | 系统注入 | 隐藏或只显示正文 |

因此 App 的 transcript 只渲染：`user/message` (source.kind === "user")、`assistant/message`、`tool/call`、`tool/result`、可选的 `turn/start|end` 分隔、`session/title`、`approval/asked|decided`、`todo/write`。

### 9.3 事件 data 结构（真实样本）

```json
// user/message
{ "content": [{ "type": "text", "text": "帮我看看这个报错" }],
  "source": { "kind": "user", "rpcId": "uuid", "clientTimeZone": "Asia/Shanghai" },
  "role": "user", "id": "uuid" }

// assistant/message
{ "turn": 1, "step": 1,
  "message": { "role": "assistant",
    "content": [{ "type": "text", "text": "PONG" }],
    "source": { "kind": "model", "provider": "opencode-go", "model": "deepseek-v4.1-flash" },
    "id": "uuid" },
  "usage": { "inputTokens": 9314, "outputTokens": 4 },
  "stream": [ ... ] }

// turn/start
{ "turn": 1 }
// turn/end
{ "turn": 1, "reason": { "kind": "completed" } }
// session/title
{ "title": "Exact PONG Reply Request", "messageSeqs": [8], "source": { "kind": "fallback" } }
```

### 9.4 follow 快照形状

```json
{ "type": "snapshot",
  "header": { "version": 4, "id": "session-...", "createdAt": 1794388800904, "cwd": "D:\\...", "isSeeded": false, "agentPreset": "standard" },
  "cursor": 19,
  "records": [ { "type": "event", "event": { "type": "user/message", "seq": 8, "time": ..., "data": {} } } ],
  "hasMore": false,
  "projections": { "asOfSeq": 19, "values": { "title": "...", "modelSelection": { "next": { "provider": "...", "model": "..." } } } },
  "assistantStream": null }
```

### 9.5 会话列表行（Host 侧映射后）

- `title` 来自 `projections.values.title`（LLM/fallback 生成），可能为 null。
- `model` 来自 `projections.values.modelSelection.next ?? lastUsed`。
- `cwd` 来自行 `cwd` 或 `projections.values.workingDirectory`。
- 列表行不含 `createdAt`（返回 0）、不含最近消息文本（`lastMessage` 返回 null）。

### 9.6 Host 端行为（App 依赖）

- `POST /v1/sessions/:id/open` 的 `session.snapshot` 包含 `maxMessages` 范围内的**全部**历史记录（含 system/message、注入的 user/message、request/header 等）；App 必须自行过滤渲染（§9.2）。
- turn 开始时连接会先收到 `session.state {running:true}`，结束后 `session.state {running:false}`（Host 由 turn/start、turn/end 合成）。
- `approval.request` 使用 90s 超时；超时后 Host 回退给桌面端回答者，App 端会收到 `approval.resolved`（outcome 可能为 `rejected`）。

### 9.7 工作流补充（插件 0.1.14 / Android 0.1.13）

- `session.snapshot.assistantStream` 保留 DSH 的 `{revision, activeAttempt?}` 基线；手机重建 `activeAttempt.stream` 中的 `text-chunks`、`reasoning-chunks` 和独立 `chunk`，随后追加实时 delta。避免进入正在输出的会话或重连时漏掉已输出的前半段。
- `tool/result` 的调用标识和错误标记可能位于 `data.message.toolCallId / source.callId / isError`。`tool/ptc-dispatch-start` 和 `tool/ptc-dispatch` 使用 `subCallId`，不得与 PTC 根工具混为同一个结果。保留 `meta` 来源、网页 URL、截断标记及图片块。
- 普通任务来自 `projections.values.todos` 和 `todo/write`；团队任务来自 `projections.values.agentTeam.tasks` 和 `team/task`，按 revision 合并。
- `GET /v1/sessions/:id/changes/:seq` 返回 DSH `workspaceChanges.summary(sessionId, seq)`；附加 `/:index` 返回对应 `diff`。`seq` 为原始 `workspace/changes` 事件序号。快照不存在返回 `{unavailable:true, reason:"snapshot-released"}`。
- `GET /v1/sessions/:id/file?path=...&format=text|bytes` 使用宿主 `workspaceFiles` 服务和会话工作区访问范围。文本预览从第 1 行开始最多 3000 行；原始文件下载限制 32 MiB。接口需要设备认证；图片可用 Authorization 请求头，不在 URL 放令牌。缺失文件 404、权限不足 403、能力不存在 503；原始响应禁缓存并设置 `nosniff`。
- `deliverables/presented` 保留文件路径与说明；回复末尾补充成功写入/编辑的文件链接。绝对路径、相对工作区路径和 `file:` 链接统一经认证文件接口读取，网页链接仍交给系统浏览器。
