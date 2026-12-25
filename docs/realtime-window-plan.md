# 手机端「电脑实时窗口」方案规划

> 状态：**方案规划，未实现**。目标是在手机上实时看到电脑当前的屏幕状态（先只读），复用现有配对、设备 token、局域网优先与内置 WireGuard 远程访问链路。

## 1. 目标与边界

### 要解决的问题

- 用户离开电脑后，想确认 DSH 当前运行到哪、是否卡在某个权限/对话框、电脑是否锁屏或休眠。
- 现有移动端只能看会话文本和工具结果，无法判断「桌面上现在发生了什么」。
- 需要低打扰：只在手机主动打开时显示；默认只查看 DSH 窗口；不偷偷采集、不常驻录制。

### MVP 范围（建议 v1）

1. **只读**：手机只能看，不能点击、输入、拖拽或控制电脑。
2. **默认看 DSH 桌面窗口**：可选扩展到整块显示器，但必须每次显式选择。
3. **手动开启、随时停止**：手机点「实时窗口」→ 电脑端出现可见的「手机正在查看」提示 → 开始传输。
4. **局域网直连优先，内置 WireGuard 私网兜底**：复用现有 `connection.baseUrl`、`altBaseUrl` 与内置 VPN 切换后的私网地址顺序。
5. **Android 优先**：当前客户端只有 Android 正式构建；iOS 可在同一协议上后补。

### 非目标（v1 不做）

- 远程键鼠控制（输入注入）、剪贴板同步、音频、录屏回放、多手机同时观看。
- 公网中转/云录制；不引入第三方云，只在用户自己的电脑与手机之间传输。

## 2. 可选实现路线对比

| 路线 | 延迟/帧率 | 带宽 | 手机依赖 | 实现成本 | 结论 |
|---|---|---|---|---|---|
| A. 定时截图（HTTP 单张 JPEG/WebP → App 每 2–5 秒刷新） | 200–500ms 级，2–5fps | 200KB/s–1.5MB/s（视质量） | 只用现有 `fetch` + `Image` | 最低 | **P0 先做**，用于「确认状态」往往已够 |
| B. 帧流（WebSocket / MJPEG 分片 + 软件 JPEG） | 5–15fps，100–300ms | 1–4Mbps | 现有 JS 运行时 + `Image`/原生 ImageView | 中 | **P1** 实时窗口 MVP |
| C. WebRTC + H.264/AV1 硬件编解码 | 15–30fps，<100ms（局域网） | 自适应 0.5–2.5Mbps | 需加 `react-native-webrtc` 原生模块，重做 dev build | 高 | P2 目标形态；最省电、延迟最低 |
| D. 仅桌面端发起屏幕共享网页（浏览器 WebRTC） | 低 | 低 | 手机浏览器/内置网页 | 中高 | 需要另开网页登录，体验割裂，不采用为主路线 |

**推荐：A → B → C 分阶段，先把只读、授权、协议、隐私做好，再追求帧率。**

## 3. 总体架构

```mermaid
flowchart LR
    subgraph PC[电脑 · DSH Desktop]
      CAP[Capture seam<br/>DSH window / display] --> ENC[Encoder<br/>JPEG → H.264] --> HOST[Host 插件<br/>screen session + ticket]
      HOST --- AUTH[设备 token + 单次 consent]
    end
    HOST -->|LAN 优先 · HTTP REST + 二进制流/WS| NET[局域网或内置 WireGuard 私网]
    NET --> APP[Android App · 实时窗口页]
    APP -->|POST open / 心跳 / close| HOST
```

### Host 侧

- **捕获源**：优先 Electron 当前 DSH 窗口：`BrowserWindow.webContents.capturePage()` / `beginFrameSubscription`（只拿 DSH 窗口，避开了整屏隐私）。整屏则走 `desktopCapturer.getSources({ types: ['window', 'screen'] })`，Windows 上可选 Windows Graphics Capture；macOS 需系统「屏幕录制」权限。
- **编码**：路线 A 用 `nativeImage.toJPEG(quality)`；路线 B 用 Media Foundation / ffmpeg 硬件 H.264，按需关键帧；AV1 仅在设备支持时。
- **会话**：`ScreenShareService` 管理 `streamId`、`ticket`、`createdAt`、`expiresAt`、`paused`、`sourceId`、最后一次心跳。无手机在看时不捕获、不编码。
- **可见提示**：电脑端状态栏/窗口角标「手机正在查看屏幕」；点此可立即停止。DSH 锁屏、最小化或超过 30 秒无心跳时自动停。
- **不引入新端口**：复用 `8790` HTTP listener；二进制帧用同端口 WebSocket upgrade 或 HTTP chunked stream，便于内置 WireGuard 三层私网与防火墙只放一个端口。

### App 侧

- 入口：会话页更多菜单 →「查看电脑屏幕」；或设置页「实时窗口」。
- 全屏 Viewer 顶部状态条：`电脑屏幕 · 局域网 / 内置 WireGuard · 延迟 · 质量` + 暂停 / 停止按钮。
- 路线 A/B：`Image`/原生 `ImageView` 渲染最新帧（`react-native` 基础能力）；路线 C：Android `SurfaceView`（WebRTC）。
- 生命周期：切后台、锁屏、来电、关闭 Viewer 即停止拉流；回来不自动恢复，要重新点开始。

## 4. 协议草案（协议 v1 向后兼容）

先在 `/v1/host` 的 `capabilities` 增加可选字段，旧 App 不认识就忽略：

```json
{ "capabilities": { "screenView": true, "screenViewTransports": ["jpeg", "websocket"] } }
```

新增接口（均要求现有 `Authorization: Bearer <device-token>`，沿用 Host 的速率限制与审计）：

1. `GET /v1/screen/sources` → `{ items: [{ id, kind: 'window'|'display', title, width, height, primary }] }`
   - 默认只返回 DSH 窗口和一个「整个屏幕」选项（是否返回 display 可配置，默认关闭）。
2. `POST /v1/screen/sessions` `{ sourceId, maxFps, maxWidth, quality }` →
   `{ streamId, ticket, expiresAt, transport: 'jpeg'|'websocket', width, height }`
   - 每次请求都会在电脑端触发可见提示；同一设备同一时间只保留一个 stream。
3. 路线 A：`GET /v1/screen/sessions/:id/frame?ticket=...` → `image/jpeg`（+ `X-Frame-Seq`、`X-Frame-Time`）；App 循环拉取并根据耗时退避。
4. 路线 B：`GET /v1/screen/sessions/:id/stream?ticket=...` 升级为 WebSocket：二进制 JPEG 帧 / H.264 NAL，文本 JSON 控制帧 `state`、`pong`、`end`。
5. `POST /v1/screen/sessions/:id/heartbeat`、`DELETE /v1/screen/sessions/:id`（幂等）。
6. 控制权在电脑：`GET /v1/screen/status` 返回旁观提示状态；电脑端「停止」即推 `screen.ended`，ticket 立刻失效。

安全细节：ticket 短时（例如 60 秒）且一次性换取会话；WS/帧 URL 不在访问日志写完整 ticket；响应 `Cache-Control: no-store`。协议版本号仍为 1，新增可选能力/路由；旧 Host 没有 capability 时 App 隐藏入口。

## 5. 权限、隐私与安全清单

- **每次开启都要电脑端可见同意？** v1 建议：手机发请求后，电脑端只弹一次「允许手机查看屏幕（仅本次）」或显示 5 秒倒计时确认；至少必须有可见指示和随时可停止。后续可加「仅本次可信局域网自动允许」偏好，但默认关闭。
- **默认只抓 DSH 窗口**，避免看到密码管理器、聊天软件等；整屏需要额外开关和提示「整屏包含桌面所有内容」。
- 复用现有设备 token 和配对体系，不新建云端账号；不向公网暴露；不存录像、不写磁盘帧缓存（内存 ring buffer 最多 2 帧）。
- App 截屏/录屏时 viewer 内屏幕内容同样可见，这是用户主动打开的视图；切到最近任务时用系统安全 FLAG 遮罩（Android）。
- 审计：Host 记录 `screen.open/close`（设备名、来源、时长，不记画面），可在设置页设备列表看到最近使用。
- 速率限制：每设备每 10 秒最多 3 次 open；设备撤销后立即断开已有流。
- 远程访问仍走内置 WireGuard 的端到端加密；局域网 HTTP 仅限可信 Wi-Fi（与现有提示一致）。

## 6. 性能预算与降级策略

| 项 | 建议目标 | 措施 |
|---|---|---|
| 捕获分辨率 | 自适应 720p 默认（1080p 上限） | 抓窗口时按手机屏宽等比缩放；`maxWidth` 由 App 提议 |
| 帧率 | A: 2–5fps；B: 8–15fps；C: 15–30fps | 静态画面时降帧；滚动/视频时升帧；用 ContentObserver/帧变化检测 |
| 码率 | LAN 1–4Mbps；内置 WireGuard 0.5–1.5Mbps | 按 RTT 与丢帧反馈自适应；只保留最新帧，允许丢帧 |
| 端到端延迟 | LAN <200ms（B）/ <100ms（C）；内置 WireGuard 私网 <400ms | 小 GOP、2 秒关键帧、编码器低延迟模式、手机硬件解码 |
| 电脑 CPU/GPU | 捕获时 <15% 单核增量 | 路线 B 起走硬件编码；无硬件时降级 2fps JPEG |
| 手机内存/温度 | 额外内存 <30MB，10 分钟不热降频 | 不缓存历史帧；`SurfaceView`；热就降 fps |
| 空闲 | 无查看时 0 捕获、0 编码 | 无手机 viewer 不创建 timer；前后台/锁屏即停 |

Android 低端机建议在路线 B 岔口前先量测：现有 `Image` 逐帧 JPEG 解码 720p 10fps 是否可承受；不行就直接上 WebRTC 或限定 480p。

## 7. 分阶段交付

### Phase 0 — 快照确认（约 1 周）

- Host 增加 `screenView` capability、source 列表、单张 JPEG 获取（`GET /v1/screen/frame?source=dsh-window`）。
- 手机加「截一张电脑屏幕」入口（不进入实时流）。验证 DSH 窗口 capturePage、权限、防火墙、局域网/内置 WireGuard 均可达。

### Phase 1 — 低频实时窗口 MVP（约 2–3 周）

- 上文章节 4 的 screen session + ticket + WS 帧流，默认 2–5fps JPEG。
- 全屏 Viewer 页、顶部状态条、暂停/停止、电脑端「手机正在查看」提示与电脑端停止。
- 生命周期：后台/锁屏即停；5 秒超时无心跳自动停；切源（DSH 窗口 ↔ 整屏）一次确认。
- 验收：局域网 720p 5fps 端到端 <500ms，内置 WireGuard 1.5Mbps 内可用；关闭后 1 秒内停止捕获。

### Phase 2 — 硬件实时流（约 3–4 周）

- H.264 硬件编码（Media Foundation NVENC/QSV/AMF 或 ffmpeg 可选）、WebSocket 帧流；再评估 WebRTC（信令复用现有 SSE/HTTP，不新开端口）。
- 自适应码率/帧率、画中画、网络质量提示；只读不变。

### Phase 3 — 可选的交互能力（需再次评审）

- 只读之外的鼠标点击、键盘输入、滚动需要单独权限预设、逐次确认、键鼠事件审计、紧急停止；不属于本方案承诺。
- 可先做「把电脑上的 DSH 窗口带到前台」「在电脑打开链接」两个低风险动作。

## 8. 验收清单

- [ ] 手机能看到 DSH 窗口当前画面；电脑端出现明显「正在被查看」标识并可一键停止。
- [ ] 未配对/ token 撤销/ ticket 过期/心跳超时均拒绝；停止后不再产生帧。
- [ ] 局域网优先，不可达时内置 WireGuard 可用；两者都不可达时给出与聊天一致的错误。
- [ ] 手机切后台、锁屏、退出页面 1 秒内停止拉流。
- [ ] 抓屏期间聊天滚动、输入、流式回复不出现明显掉帧。
- [ ] 抓屏默认不读取整屏；整屏模式必须显式同意。
- [ ] 不新增公网端口、不落盘视频、不写日志画面数据。

## 9. 待拍板的决策

1. 入口范围：只做「DSH 窗口」还是要支持整块屏幕/多显示器？（建议 v1 只做 DSH 窗口，整屏 P2）
2. 是否允许「电脑端无需确认、仅靠手机请求就算同意」？建议至少第一次或每次 viewer 打开时给电脑端提示。
3. 最低 Android 版本与目标机型；是否接受为 WebRTC 增加原生依赖重新打包。
4. 是否需要 iPad/平板横屏；当前 App `orientation=portrait`。
5. 是否要录屏回放（本方案明确不做）。
