# 队列 Dock、固定运行状态与发送/停止切换（2026-12-24）

## 改动

- 「深度求索中，用时 …」从思考过程/消息列表移到会话页底部 footer，固定在输入框上方；有排队行时位于排队 Dock 之上并随高度上移；思考块只保留「思考过程」标题。
- 移除运行中「排队 / 同步插入」模式菜单和 `send-mode` 偏好文件。运行中发送固定为 `mode: "queue"`。
- 新增 Queue Dock：DSH 0.3 的 `session.state.queue`（由 `observeState` 实时下发）显示在输入框上方，每行右侧有「编辑」「引导」按钮。
- 编辑：仅纯文本队列项，行内 TextInput + 保存/取消/失败重试；引导：调用 DSH `updateQueue` 的 steer 动作把队列项插入当前轮，成功后乐观显示「正在引导」直到状态更新。
- 运行中输入框有文字/附件时，PromptInput `loading` 变为 false → 右下角从停止变为发送；发送后 draft 与图片清空，回到停止按钮。
- 插件新增：`capabilities.queueActions`、`mapSessionState/mapQueuedItem`、`observeState` 状态观察、`POST /v1/sessions/:id/queue/:itemId`（edit/steer/remove）与 DSH 错误映射。

## 验证

| 检查 | 结果 |
|---|---|
| App `tsc --noEmit` / ESLint | 通过（0 error） |
| App 单测 | 164/164 通过（含 normalizeQueue、session.state 队列合并、updateQueuedPrompt、待确认气泡去重） |
| Host 插件单测 | 110/110 通过（含 queue payload 映射、queue 路由 edit/steer/remove、observeState 与错误映射） |
| Expo Android export | 成功，2235 modules（新增 QueueDock 已打包） |
| APK 重打包 / 实机复验 | 本次未执行；上一版 0.1.25 的 APK 验证记录见 release-0.1.25-2026-12-24.md |

## 用法 / 边界

- 需要更新 Host 插件到包含 queueActions 的源码版本（尚未单独发版）；旧插件不会显示 Queue Dock 按钮。
- 带图片或文件的队列项不开放「编辑」（DSH 的 edit 只接受 text 内容），保留「引导」。
- 本记录为 0.1.26 时的状态；后续 0.1.28 已补齐 Queue Dock 删除（remove）图标与折叠/展开等 PC 对齐改动，见 `remote-display-2026-12-24.md` 与 `release-0.1.28-2026-12-24.md`。
