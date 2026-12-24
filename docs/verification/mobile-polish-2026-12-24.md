# 移动端交互与性能整改（2026-12-24）

## 范围

- 任务面板随内容自适应高度，移除内部 ScrollView 固定高度（后续 0.1.25 发布包含）
- 主界面上下硬边 → 模糊渐变遮罩
- 语音模型下载只保留一个主按钮，下载前用 BeUI 弹窗确认模型信息
- 模型思考状态改为 DSH Desktop 同款鲸鱼尾巴 + 「深度求索中，用时 N秒 ···」整秒用时
- 键盘收起时输入区一步落到安全区内的最终位置
- 运行中支持「排队 / 同步插入」发送方式与持久化
- 工具审批改为 BeUI MorphingModal 顶部弹窗，修复 DSH 0.3 审批字段映射
- 流式渲染期间减少 Composer / ChatHeader / TaskPanel 的重复渲染

## 环境与对照

- Host 对照：DSH Desktop 0.3.0-rc.5（安装路径 `D:\DSH\resources\app.asar`；`@deepseek-ai/dsh` 0.3.0-rc.5）
- 鲸鱼素材来源：`dsh-client-ui-chat/src/client/assets/running-whale@2x.png`（APNG，28×28，60 帧 × 50ms）；转成 48×48 帧 / 2880×48 alpha sprite sheet：`app/assets/images/running-whale-sprite.png`（51,342 字节）。
- 对照文档：[移动端与 PC DSH 功能对照](../mobile-parity.md)、[电脑实时窗口方案](../realtime-window-plan.md)

## 检查结果

| 检查 | 结果 |
|---|---|
| `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` | 通过（0 error） |
| App 单测（`node --test src/lib/__tests__/*.test.{mjs,ts}`） | 163/163 通过（移除固定高度布局测试后） |
| 插件单测（`node plugin/test/run-all.mjs`） | 107/107 通过 |
| 变更文件 ESLint（app-owned） | 通过（0 error；vendored 目录按 `eslint.config.js` ignore） |
| `node node_modules/expo/bin/cli export --platform android` | 成功打包 2236 modules，含 `running-whale-sprite.png` |
| APK 重打包 / 模拟器实机复验 | 0.1.25 已构建并验证，见 [release-0.1.25-2026-12-24.md](release-0.1.25-2026-12-24.md) |

## 关键行为与测试

- 时间标签：`runningStatusLabel(0) === '深度求索中，用时 1秒 ···'`；`formatRunElapsed(65_000) === '1分5秒'`（`running-status.test.mjs`）。
- 发送模式：默认 queue，偏好可持久化；store 在 `FakeClient.prompt` 收到 `mode: 'queue' | 'steer'`，待确认状态依次为 `queued` / `steered`；transcript 保留 `pendingStatus`（`reliability.test.mjs`、`running-status.test.mjs`）。
- 审批字段：DSH 0.3 的 `toolName` 与本地化对象 `displayReason` 转换为移动协议 `tool` / 字符串（`plugin/test/approval-bridge.test.mjs`）。
- 键盘：输入区底部 padding 恒为 `insets.bottom + 12`，`KeyboardAvoider` 使用 `keyboardVerticalOffset={-insets.bottom}`；键盘展开总位移与旧实现一致，关闭时从 `kbHeight - inset` 单调到 0。
- 性能：鲸鱼状态计时只在叶子组件更新（1s）；`RunningWhaleTail` / `RunningWhaleStatus` / `Composer` / `ChatHeader` / `TaskPanel` memo；`MessageList` renderItem/keyExtractor 稳定引用。

## 未覆盖 / 后续

- 还需要实机/模拟器视觉复验（模糊遮罩在 Android 模糊目标上的实际观感、顶部审批弹窗安全区、键盘关闭收尾帧）。
- 队列 Dock（逐条编辑/删除/提前 steer）、`ask_user_question` 与计划审批、会话搜索/重命名/归档、通知见 parity 文档 P1/P2。