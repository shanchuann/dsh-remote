# Android 0.1.32 发布验证（2026-12-25）

- Android：`0.1.32`（versionCode 32），`dsh-remote-0.1.32-release.apk` 149,288,763 bytes，SHA-256 `74b70596207babda3eb90a0e3db00ee0af13e16b6608ec0baac4270dd8a9231b`；tag `android-v0.1.32`，发布提交 `bc251d5 feat: add hold-to-talk voice input and reminders`。
- GitHub Release：<https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.32>（APK、`dsh-remote-harness-0.1.23.tgz`、`SHA256SUMS.txt`）。
- 本批为 App 改动：按住说话（本地语音转写可编辑气泡，确认后 `/type` 发送到电脑，上滑取消）、「需要我时提醒」底部抽屉三开关持久化及前台提醒通知；并随包包含左上角正常「远程控制」无斜体、图片 `fadeDuration={0}` + 双槽保留旧帧的闪烁修复。
- 验证：App tsc / ESLint 通过、**178/178** 单测通过；Host 插件 **120/120** 保持通过；APK `verify-apk.mjs` **19/19 PASS**；JS bundle 4,713,428 bytes，SHA-256 `3a6f350fd2db44ae74bf299a01b7cddc5b9e408566008850f37ebebe65cb9e96`。
- Host 插件 0.1.23 未变，npm latest 仍为 0.1.23；未触发 npm 发布工作流。
- 详细记录：[remote-voice-reminders-2026-12-25.md](remote-voice-reminders-2026-12-25.md)、[release-0.1.32-apk.md](release-0.1.32-apk.md)。
