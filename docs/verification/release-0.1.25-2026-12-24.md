# Android 0.1.25 / Host 0.1.19 发布验证（2026-12-24）

## 发布对象

- Android：`0.1.25`（versionCode 25），`dsh-remote-0.1.25-release.apk`，tag `android-v0.1.25`。
- Host 插件：`dsh-remote-harness@0.1.19`，npm 包与 `dsh-remote-harness-0.1.19.tgz`，tag `v0.1.19`。
- 附件校验：`dist/SHA256SUMS.txt`。

## 本版包含

- 任务面板高度随内容自适应，移除固定高度上限与内部 ScrollView；任务多时不再出现嵌套滚动。
- 主界面/对话页上下边缘改为模糊渐变遮罩。
- 文本选中高亮改为半透明品牌色，修复黑色遮挡。
- 语音模型下载单一主按钮 + BeUI 弹窗确认模型；就绪后仅保留删除按钮。
- 模型思考改为 DSH Desktop 同款鲸鱼尾巴动画 + 「深度求索中，用时 N秒 ···」；工具执行仍为九点。
- 键盘收起一步落到安全区内的最终位置，不再回弹。
- 运行中支持排队 / 同步插入并持久化选择，乐观气泡显示已排队 / 已插入。
- 工具审批改为 beUI MorphingModal 顶部弹窗，直接拒绝 / 允许一次；修复 DSH 0.3 `toolName` / 本地化 `displayReason` 映射。
- 启动恢复连接可取消；二维码配对与恢复均为局域网优先、Tailscale 回退。
- 性能：Composer / ChatHeader / TaskPanel memo，列表回调稳定化，计时改为叶子组件整秒更新，鲸鱼序列帧在 UI 线程播放。
- 文档：`docs/mobile-parity.md`、`docs/realtime-window-plan.md`。

## 验证

| 项目 | 结果 |
|---|---|
| App typecheck / ESLint / 单测 | tsc 0 error、ESLint 0 error 0 warning、163/163 pass |
| Host 插件单测 | 107/107 pass |
| Android JS bundle | 实际打包进 release APK：`assets/index.android.bundle` 4,577,920 bytes（sha256 `226e1088f17335cf…`） |
| APK 验证 `verify-apk.mjs` | 19/19 PASS（`docs/verification/release-0.1.25-apk.md`） |
| APK 版本 | `dev.dsh.remote` 0.1.25，versionCode 25，minSdk 24 / targetSdk 36，arm64-v8a + x86_64 |
| 签名 | 与 0.1.24 相同 Android Debug 证书，SHA-256 digest `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c` |
| API 35 模拟器 | `adb install -r` 成功；冷启动成功，无 FATAL EXCEPTION；dumpsys 显示 versionName=0.1.25 / versionCode=25；启动截屏通过 |
| APK SHA-256 | `5377221f2d52ce6c0eba57bf1d9bb1065debe9c62e96145a02ded1d3f1338fee` |
| 插件 tgz SHA-256 | `ee5e4055e0a18f3395a3dafdb1b206b79974c91c4f00685488a40ffd080101d7` |
| npm 发布 | `v0.1.19` 标签工作流成功（[run 51506047885](https://github.com/shanchuann/dsh-remote/actions/runs/51506047885)），registry `latest` 为 0.1.19，SHA-1 `aea4d941a2cad173af0e78cb306060beb1ee2746` |
| GitHub Release | `android-v0.1.25` 已发布：APK、`dsh-remote-harness-0.1.19.tgz`、`SHA256SUMS.txt` 三个附件已上传 |

## 备注

- 模拟器只做安装/冷启动/版本与崩溃检查；深色模式、键盘收尾帧、顶部审批弹窗与多种任务数量下的视觉截图留给后续实机复验。
- 既有 `tools/dev/patch-override.mjs` 工作区改动不属于本版发布内容，未提交。