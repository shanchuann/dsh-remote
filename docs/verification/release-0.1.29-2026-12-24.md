# Android 0.1.29 / Host 0.1.22 发布验证（2026-12-24）

## 发布对象

- Android：`0.1.29`（versionCode 29），`dsh-remote-0.1.29-release.apk`（149,267,215 bytes，SHA-256 `b77343be3241790fd69c27dafb3da116b96ab86700fdb4b64cd357c8ffdd09fb`），tag `android-v0.1.29`，Release：<https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.29>。
- Host 插件：`dsh-remote-harness@0.1.22`，`dsh-remote-harness-0.1.22.tgz`（132,124 bytes，SHA-256 `6f19268f772006e7305e68a927597dffa68c4290f94b65769612a2e3b1997b27`），tag `v0.1.22`。
- 发布提交：`debf54c feat: redesign remote control with screen clicks and DPI fixes`。
- GitHub Release 附件：APK 149,267,215 bytes、tgz 132,124 bytes、`SHA256SUMS.txt` 192 bytes。

## 本版包含（按设计参考与反馈）

- 远程控制页按参考图布局用 beUI Button/Menu 重排：顶部品牌 + 键盘/刷新/扫描/设置图标，下方「触控 / 仅查看」与显示器两个菜单，大画面卡片、铃铛/刷新/拖拽条/「回到底部」操作行、底部 beUI 控制面板。
- **点击屏幕控制电脑**：新 `POST /v1/screens/:id/click`、`capabilities.screenInput`，点击映射物理像素并用 Win32 鼠标事件发送；支持触控/仅查看模式、触点反馈、成功与失败提示。
- **闪烁修复**：双 `<Image>` 槽位双缓冲，仅隐藏槽 `onLoad` 完成后切换 opacity；顺序刷新，失败保留上一帧；默认约 900ms 一帧。
- **副屏偏移修复**：PowerShell worker 以 Per-Monitor DPI Awareness v2 启动，返回真实显示器物理边界并正确抓取、点击；修复前副屏 2400×1350@2400,-265，修复后 1920×1080@1920,-212。
- 0.1.28 的 Queue Dock 删除/折叠/图标、60s 长连接、会话缓存继续保留。

## 验证结果

| 项目 | 结果 |
|---|---|
| App tsc / ESLint | 0 error / 0 error |
| App 单测 | **176/176** 通过 |
| Host 插件单测 | **120/120** 通过 |
| 显示器 DPI | 本机真实枚举修复后：screen-0 1920×1080@0,0；screen-1 1920×1080@1920,-212 |
| 本机真实点击（隔离 worker） | 在第二屏临时 WinForms 按钮按真实中心坐标点击，按钮回调写入成功标记 |
| APK | `assembleRelease` BUILD SUCCESSFUL（3m48s）；`verify-apk.mjs` **19/19 PASS**；versionName 0.1.29 / versionCode 29；同 debug 签名 `fac61745…`；JS bundle 4,691,884 bytes，SHA-256 `b25e046b86ee23d53bbc8de42931edbcfce98dff4bb5fddeab4ed4b373933ff2` |
| 包内容 | JS 含「点按屏幕控制电脑」「触控中」「已点击」「screenInput」「/click」「screenPointForTap」等，旧提示不在 |
| npm 发布 | [Actions run 51603388406](https://github.com/shanchuann/dsh-remote/actions/runs/51603388406) 成功；npm 官方 registry `latest=0.1.22`、`dist.shasum=a1e6bd48f5458d3dd1ae3d8319cb4b7a42e42ec3`、`dist.integrity=sha512-ieM41sumcYcz3P2UK8CENtkV6wY+3coTaeoPsBcgT2Zb2k5YX6yb9fNjTGBMQF1EBBLE0DeWNgEXaWoitoK4LA==` |
| 桌面 profile | npm 依赖 0.1.21→0.1.22；pnpm-lock specifier/version 0.1.22；node_modules 实际 npm 目录非 link；自动热重载后 `/v1/health` 返回 `pluginVersion: 0.1.22`，配对文件刷新，`WireGuardTunnel$dshwg` Running |
| 更新后线上 API | 临时设备：`/v1/host` 200，`screens=true, screenInput=true`；`/v1/screens` 200 返回修正后的 2 屏；副屏 `frame` 200 `image/jpeg` 108,009 bytes；`POST /v1/screens/screen-1/click` 200 `{clicked:true}`，真实临时窗口按钮回调成功；越界点击 400；临时设备 DELETE 200 撤销 |

## 备注

- 当前无 Android 真机连接（`adb devices` 为空），最终 APK 的安装与触控/布局视觉验收由用户完成；Host 端点击、抓帧、DPI 和 App 静态/单测、APK 编译已验证。
- `tools/dev/patch-override.mjs` 用户原有未暂存改动仍保留，不在本版提交内。
- 详见功能验证记录：[remote-control-2026-12-24.md](remote-control-2026-12-24.md)、[release-0.1.29-apk.md](release-0.1.29-apk.md)。
