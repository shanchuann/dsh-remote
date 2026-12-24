# 远程屏幕展示与 Queue Dock 细化验证（2026-12-24）

## 本批改动（随 App 0.1.28 / Host 插件 0.1.21 发布）

### Queue Dock / 会话页

- 移除「排队中 · N」「正在引导」文本；排队的 steering 行不再留在 Dock（由后续用户消息/转正接管）。
- 多个排队消息时显示与 PC 一致的队列图标 + `N 条排队消息` 折叠条：默认折叠，点击/上下箭头展开或折叠；编辑/删除/引导进行中禁止折叠。单个排队消息不显示折叠条。
- 排队文本仅显示一行，超出省略号；图片/文件以 `图片 ×N` 等摘要并入同一行。
- 编辑/引导/删除均使用 PC 同款 16px 图标；删除按钮调用 Host queue `remove`，成功后立即从本地队列移除，失败保留队列并显示错误；删除/引导期间暂时禁用其他队列操作，防止并发。
- 排队 Dock 比输入框窄并在视觉上贴合输入框上沿，不再使用独立的圆角卡片和文字按钮。
- 修复 footer 覆盖消息：`BlurTargetView` 底部为 footer 高度预留空间，消息列表 `bottomInset=0`；排队条增高/展开时消息区缩小并整体上推。`BlurFadeEdge` 移到消息区与 footer 边界。
- 运行中占位提示由 `运行中：发送将排队到下一条…` 改为 `发送排队的消息`，不再带运行时冒号。

### 远程屏幕

- 项目页绑定横向左滑手势（Gesture Handler `Pan`，`activeOffsetX([-28, 999])`、`failOffsetY([-24,24])`，仅连接时启用），向左滑动 72px 进入 `/remote-display`。
- 新页面调用 `GET /v1/screens` 检测显示器：2 个及以上显示横向切换卡片（主显示器标注、分辨率）；单屏直接展示。
- `GET /v1/screens/:id/frame` 持久 PowerShell 工作进程（DPI aware）使用 `System.Windows.Forms.Screen` + `Graphics.CopyFromScreen` 抓取，按最长边 1600px、JPEG 68 输出；客户端 `<Image>` 每秒刷新，使用 Bearer 头。
- Host 能力 `capabilities.screens`；仅 Windows Host 支持，旧 Host/不支持时页面给出说明；抓取失败显示重试提示。
- 插件退出/重载时 dispose 捕获进程；帧不落盘。

## 验证结果

| 项目 | 结果 |
|---|---|
| App `tsc --noEmit` / ESLint | 通过（0 error），含 React Compiler purity/effect 规则 |
| App 单测 | **174/174** 通过（含 loadScreens、queue remove 与长连接/缓存回归） |
| Host 插件测试 | **120/120** 通过（新增 3 个屏幕/接口/认证测试） |
| 本机真实屏幕枚举 | Windows Host 检测到 2 屏：`screen-0 1920×1080` 主屏、`screen-1 2400×1350` |
| 本机真实抓帧 | 两个屏幕均抓到有效 JPEG（约 99KB / 69KB）；worker 热身后续抓帧约 150–590ms |
| 隔离真实 Host 路由 | `/v1/screens` 200（2 屏）；`/v1/screens/screen-0/frame` 200 `image/jpeg`、约 106KB；`screen-9` 400 invalid-argument；`capabilities.screens=true` |
| Android APK 构建 | 最终 0.1.28 `assembleRelease` BUILD SUCCESSFUL（3m48s）；`dist/dsh-remote-0.1.28-release.apk` 149,026,119 bytes，SHA-256 `1a03efd9831a5021054d3fb8e983360f3d35c54e28d4a37945d0ea2498e5be13`；versionName 0.1.28 / code 28，与 0.1.26 相同 debug 证书 `fac61745…`，可覆盖升级 |
| APK `verify-apk.mjs` | **19/19 PASS**；JS bundle 4,623,844 bytes，SHA-256 `3e8bf145228bffbd172c2b4fbf47dbe344b06a5dd06f7162d9aea134804ec6f1`；包内确认包含 `remote-display`、`删除排队消息`、`条排队消息`、`发送排队的消息`、`loadScreens`，旧提示已移除 |

## 发布

- App `0.1.28` 与 Host 插件 `0.1.21` 已发布；GitHub Release、npm 注册表核验、桌面 profile 从 npm 更新及线上屏幕接口实测见 `release-0.1.28-2026-12-24.md`。
- 真机上的 Queue Dock 实际视觉/手势与远程屏幕点击切换由用户进行最终验收；Host 本机接口与抓帧已由隔离真实宿主及线上服务验证。
