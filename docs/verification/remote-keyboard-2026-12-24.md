# 手机输入法（远程文字与按键输入）验证（2026-12-24）

## 本轮补齐（参考图 123394 的手机键盘交互）

- 顶部键盘图标：Host 支持 `capabilities.screenKeyboard` 时，切换底部「手机输入法」面板（打开时不改变远程画面）；旧 Host 仍退回操作说明。
- 手机输入法面板：beUI 风格圆角卡片，`手机输入法` 标签、单行 beUI 输入框、发送箭头（`Button size=icon variant=primary`）、横向特殊键按钮（Tab / Esc / Enter / ⌫ / ← ↑ ↓ →），关闭按钮；发送成功清空输入并显示「已向电脑输入文字」。
- 键盘焦点：先点按远程屏幕即可让目标电脑窗口获得焦点，输入文字经 Host 发送到当前焦点窗口。
- Host 插件 0.1.23：`POST /v1/screens/:id/type`（Unicode 文本 1–2000 字符；Win32 `SendInput` + `KEYEVENTF_UNICODE`）与 `POST /v1/screens/:id/key`（enter/tab/escape/backspace/delete/up/down/left/right/home/end）；新增 `capabilities.screenKeyboard`。
- 兼容性：`screenKeyboard` 未开启（0.1.22 及更早）时页面退回原操作说明；点击仍由 `screenInput` 独立控制。

## 验证结果

| 项目 | 结果 |
|---|---|
| App tsc / ESLint | 0 error / 0 error |
| App 单测 | **177/177** 通过（新增 typeScreenText/pressScreenKey 转发测试） |
| Host 插件单测 | **120/120** 通过（screens 测试新增 type/key 与参数校验） |
| 真实输入 | 在第二屏临时 WinForms TextBox 中，`typeText` 发送「DSH验证 abc 123」后文本完全一致；`pressKey('escape')` 触发 KeyDown 回调并写字确认；临时窗口已关闭 |
| Android APK | `assembleRelease` BUILD SUCCESSFUL（2m55s）；`dist/dsh-remote-0.1.31-release.apk` 149,273,171 bytes，SHA-256 `67950f527d9080493f3f9857e5512e1d11689eb6fe4ef8d8309a7eefac59d5e9`；`verify-apk.mjs` **19/19 PASS**；versionName 0.1.31 / versionCode 31；同签名 `fac61745…` |
| JS bundle | 4,697,836 bytes，SHA-256 `a74f0d7bfd6e1e999395ef94da605088888e9ae0c7454bd77d1e2254cb912740`；含「手机输入法」「输入文字发送到电脑」「已向电脑输入文字」「screenKeyboard」「/type」「/key」 |
| Host 插件包 | `dsh-remote-harness-0.1.23.tgz` 133,647 bytes，SHA-256 `2dc67f426236df022b5d3fae0b7c16fed440476d8ec7f4668a452b80552ffecc` |

备注：语音「按住说话」、提醒设置等其它参考内容尚未在本轮实现。
