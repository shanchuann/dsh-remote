# Android 0.1.31 / Host 0.1.23 发布验证（2026-12-24）

## 发布对象

- Android：`0.1.31`（versionCode 31），`dsh-remote-0.1.31-release.apk` 149,273,171 bytes，SHA-256 `67950f527d9080493f3f9857e5512e1d11689eb6fe4ef8d8309a7eefac59d5e9`；tag `android-v0.1.31`，发布提交 `c728e8a feat: add phone keyboard input for remote screen`。
- Host 插件：`dsh-remote-harness@0.1.23`，`dsh-remote-harness-0.1.23.tgz` 133,647 bytes，SHA-256 `2dc67f426236df022b5d3fae0b7c16fed440476d8ec7f4668a452b80552ffecc`；tag `v0.1.23`。
- GitHub Release：<https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.31>（APK、tgz、SHA256SUMS.txt）。

## 本轮新增（继续补齐参考图中的手机输入法）

- 顶部键盘图标打开 beUI「手机输入法」面板：文本输入、发送按钮、Tab/Esc/Enter/⌫/方向键按钮、关闭按钮；发送成功提示「已向电脑输入文字」。
- Host 0.1.23 新增 `capabilities.screenKeyboard`、`POST /v1/screens/:id/type`（Unicode SendInput）与 `POST /v1/screens/:id/key`（enter/tab/escape/backspace/delete/上下左右/home/end）。
- 先点击屏幕聚焦电脑窗口后可直接用手机输入法输入文字/按键。

## 验证结果

| 项目 | 结果 |
|---|---|
| App tsc / ESLint | 0 error / 0 error |
| App 单测 | **177/177** 通过 |
| Host 插件单测 | **120/120** 通过 |
| 真实键盘输入 | 临时第二屏 WinForms TextBox 收到「DSH验证 abc 123」；Escape KeyDown 回调确认；越界/未知按键 400；临时设备已撤销 |
| APK | `assembleRelease` BUILD SUCCESSFUL（2m55s）；`verify-apk.mjs` **19/19 PASS**；JS bundle 4,697,836 bytes，SHA-256 `a74f0d7bfd6e1e999395ef94da605088888e9ae0c7454bd77d1e2254cb912740`；同签名 `fac61745…` |
| npm 发布 | [Actions run 51608878410](https://github.com/shanchuann/dsh-remote/actions/runs/51608878410) 成功；npm 官方 registry `latest=0.1.23`、`dist.shasum=633a84b979e33c6e45f9d1d5190156de227eef9f`、`dist.integrity=sha512-aQrH+wHjNpuKYhKGvIy7LBFG8SaOmYhLzJ42UT/k38mLSdfBJLnm4rJo/RkTEEUgY1ZhDK9JC/b4I+4iITKhWg==` |
| 桌面 profile | npm 依赖 0.1.22→0.1.23，pnpm-lock specifier/version 0.1.23，非 link；自动热重载后 `/v1/health` `pluginVersion: 0.1.23`，`screenKeyboard=true`，`WireGuardTunnel$dshwg` Running |
| 更新后线上 API | 临时设备：host 200 `screenKeyboard=true`；`/type` 200 `{typed:true}`，TextBox 文本成功；`/key` escape 200 `{pressed:true}` 且回调触发；badKey 400；迁移后临时设备 DELETE 200 撤销 |

## 说明

- 参考图中的「按住说话」语音输入与提醒设置还未实现；本轮只补齐了手机输入法文字/按键输入。
- 0.1.30 的 Queue Dock 贴合、0.1.29 的远程控制布局/点击/双缓冲/DPI 修复全部保留。
- 仍无 ADB 真机连接，最终手机端视觉/输入验收需用户安装 0.1.31；Host 端真实 TextBox 输入已验证。
- 详细功能记录：[remote-keyboard-2026-12-24.md](remote-keyboard-2026-12-24.md)、[release-0.1.31-apk.md](release-0.1.31-apk.md)。
