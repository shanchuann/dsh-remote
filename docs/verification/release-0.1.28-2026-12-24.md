# Android 0.1.28 / Host 0.1.21 发布验证（2026-12-24）

## 发布对象

- Android：`0.1.28`（versionCode 28），`dsh-remote-0.1.28-release.apk`（149,026,119 bytes，SHA-256 `1a03efd9831a5021054d3fb8e983360f3d35c54e28d4a37945d0ea2498e5be13`），tag `android-v0.1.28`，Release：<https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.28>。
- Host 插件：`dsh-remote-harness@0.1.21`，`dsh-remote-harness-0.1.21.tgz`（130,869 bytes，SHA-256 `64032b16113a1efd393790b3116d52a1e0371e02e32507a12ed1f42802ab1f26`），tag `v0.1.21`。
- 发布提交：`b1f9c37 feat: release 0.1.28 with remote screen and connection improvements`。
- Release 附件：APK 149,026,119 bytes、tgz 130,869 bytes、`SHA256SUMS.txt` 192 bytes（均从 GitHub release 核对）。

## 本版包含（本轮用户需求逐项）

1. **Queue Dock 对齐 PC**：移除「排队中 · N」「正在引导」文字；内容只显示一行、超出省略号；编辑/引导/删除使用 PC 同款图标；多个排队消息默认折叠为 `N 条排队消息`，点击展开/折叠；排队条比输入框略窄并贴合输入框上沿；footer 预留高度使消息内容整体上推不重叠。
2. **队列删除**：行内删除按钮调用 Host queue `remove`，成功后立即从本地队列移除；失败保留；删除/引导期间禁用并发操作。
3. **输入提示**：运行中改为「发送排队的消息」，无「运行中：」冒号前缀。
4. **远程屏幕**：项目页向左滑动进入 `/remote-display`，实时显示 Windows 电脑当前屏幕并检测多显示器，顶部切换主屏/副屏；Host 插件新增 `GET /v1/screens` / `GET /v1/screens/:id/frame`（Bearer、`image/jpeg`、`Cache-Control:no-store`、`capabilities.screens`）。持久 PowerShell 工作进程使用 DPI-aware `Screen.AllScreens` + `CopyFromScreen`，最长边 1600px、JPEG 质量 68，卸载时 dispose。
5. **长连接**：SSE 空闲看门狗固定 60 秒（原 45 秒）；切后台/短暂空闲不主动断开或重连；前台时若流仍存活直接复用，不 health/host、不重新 open；流已断开才恢复 SSE 并在打开后重新 open 当前会话（保留事件直至新快照）。
6. **重进对话加载更快**：内存 LRU 保存最近 4 个会话状态；离开后重进同一会话立即显示缓存（`loading=false`），再后台 `getSession` + `open` 刷新最新详情/快照；断开、移除、重新连接时清缓存。

## 验证结果

| 项目 | 结果 |
|---|---|
| App TypeScript / ESLint | tsc 0 error、ESLint 0 error |
| App 单测 | **174/174** 通过 |
| Host 插件单测 | **120/120** 通过（新增 screens API/认证/错误与归一化测试） |
| APK 构建与校验 | 0.1.28 `assembleRelease` BUILD SUCCESSFUL（3m48s）；`verify-apk.mjs` **19/19 PASS**；versionCode 28 / versionName 0.1.28；签名与 0.1.26 相同 `fac61745…`，可覆盖升级 |
| APK JS bundle | 4,623,844 bytes，SHA-256 `3e8bf145228bffbd172c2b4fbf47dbe344b06a5dd06f7162d9aea134804ec6f1`；包内含 `remote-display`、`删除排队消息`、`条排队消息`、`发送排队的消息`、`loadScreens`，旧「运行中：发送将排队…」文案已不在 |
| 本机真实屏幕枚举 | Windows Host 检测到 2 屏：`screen-0 1920×1080` 主屏、`screen-1 2400×1350` |
| 真实抓帧 | 两个屏幕均输出有效 JPEG（约 99KB / 69KB）；复用工作进程热身后续抓帧约 150–590ms |
| npm 发布 | [Actions run 51593544203](https://github.com/shanchuann/dsh-remote/actions/runs/51593544203) 成功；npm 官方 registry `latest = 0.1.21`、`dist.shasum = 8c0cab3cd745e6f8592636098b69bade8349d30b`、`dist.integrity = sha512-VEM5InIGqLEUcuQNnsXOyPT5V9Z40+NpPcoZ+s5WARHkmkJDTHkj9Nf9StmE8sg5NK2ZtoZ6w8raF5Eg4mvxZA==` |
| GitHub Release | `android-v0.1.28` 已发布，三附件大小与校验见上 |
| 桌面 profile 更新 | 依赖由 npm `0.1.20` 更新为 `0.1.21`（pnpm-lock specifier/version 均为 0.1.21，node_modules 是 npm 安装目录、非 link）；append reload 标记后自动重载，`pairing.json` 重新生成，`/v1/health` 返回 `pluginVersion: 0.1.21`，`WireGuardTunnel$dshwg` 保持 Running |
| 更新后线上屏幕接口 | 用临时配对设备：`/v1/host` 200 且 `capabilities.screens=true`；`/v1/screens` 200 返回 2 屏（1920×1080、2400×1350）；`screen-0/frame` 200 `image/jpeg` 有效 JPEG 240,232 bytes、542ms、`cache-control:no-store`；`screen-99/frame` 400；临时设备已 DELETE 200 撤销 |
| 发布前测试 APK | 0.1.27 测试构建曾通过；最终正式附件只保留 0.1.28 release（旧 0.1.27 测试文件已从 dist 清理） |

## 备注与后续

- 本轮无 Android 真机连接可安装；最终 APK 的手机端视觉/手势验收由用户安装 0.1.28 release 完成。桌面端真实屏幕抓帧、认证、多屏列表和线上运行插件均已实测。
- 现有 `tools/dev/patch-override.mjs` 本地修改仍未暂存、未提交，不属于本版发布内容。
- Host 0.1.21 的远程屏幕仅 Windows 支持；旧 Host 或非 Windows Host `capabilities.screens=false`，App 会提示不支持。
- 详细功能记录：[remote-display-2026-12-24.md](remote-display-2026-12-24.md)、[connection-cache-2026-12-24.md](connection-cache-2026-12-24.md)、[release-0.1.28-apk.md](release-0.1.28-apk.md)。
