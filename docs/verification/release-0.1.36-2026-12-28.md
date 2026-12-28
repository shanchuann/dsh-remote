# Android 0.1.36 / Host 0.1.27 远程控制优化、计时同步与横屏全屏发布验证（2026-12-28）

- Android：`0.1.36`（versionCode 36），`dsh-remote-0.1.36-release.apk` **150,107,835 bytes**，SHA-256 `36574d1fa2effc8c002969d81d2fe99a94b80642139aaede8a805d641e965cbc`；tag `android-v0.1.36`，包含 App 代码提交 `68c7650` 及其后的发布验证/文档提交。
- GitHub Release：<https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.36>（APK、Host tgz、SHA256SUMS.txt 三个附件）。
- Host 插件：`dsh-remote-harness@0.1.27`，`dsh-remote-harness-0.1.27.tgz` **138,167 bytes**，SHA-256 `aec19d3e73a5e9182e5fbe3b22392d039b15ef2ff9b69f37a72de6f9e1beff22`；npm `dist.shasum=cc41a8fb085371e4daffa10805a7b686449be5c3`，integrity `sha512-bEm7pfb8f23LX+TvUojpqshxzWODZ6qkwaYIyAyAAb7ys1KjF6YK48cTYMsi5HFbZkTXm5WtpVXJkq6+WcusaA==`，`latest=0.1.27`。
- npm 工作流：<https://github.com/shanchuann/dsh-remote/actions/runs/52275433647>（`v0.1.27` 标签触发）一次成功，Publish 步骤完成可信发布并生成 provenance。
- 桌面 profile：`dsh-remote-harness` npm 依赖由 0.1.26 更新为 0.1.27（使用 DSH 内置 pnpm 11.28.5，`pnpm-lock.yaml` specifier/version 均为 0.1.27，node_modules 中实际版本 0.1.27）；`pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 已加入 0.1.27，追加 reload 标记后 `/v1/health` 返回 `pluginVersion: 0.1.27`、`dshVersion: 0.4.0-rc.1`；临时配对设备实测 `GET /v1/screens/screen-0/cursor` 返回 200，随后已撤销该临时设备，`WireGuardTunnel$dshwg` 保持 Running。
- 构建：`tools/dev/build-apk.ps1 -Abis "x86_64,arm64-v8a"` 完成 `BUILD SUCCESSFUL`（8m 40s，含 clean prebuild、原生模块编译与语音运行时校验）；APK `verify-apk.mjs` **19/19 PASS**；JS bundle 4,776,188 bytes，SHA-256 `73a4f6eca080f1a7bd7a21072b5e2c2eac741aec5ff04ece9ca1c5e6804c24af`；versionName 0.1.36 / versionCode 36；模拟器从 0.1.35 测试包直接覆盖安装成功。
- 自动化：App tsc / ESLint 通过、**187/187** 测试通过；Host 插件 **122/122** 测试通过；GitHub CI（main 代码提交 `68c7650`，运行 52275423813）成功。
- 端到端：Android 模拟器 + Windows Host；正式 0.1.36 release APK 复测横屏全屏（1080×2400 → 2400×1080）、退出恢复（→ 1080×2400）与刷新图标；计时同步、长回合补取起始时间、断网重连不重置、2x 鲸鱼、键盘/触摸板/项目卡片动效见专项记录。
- 详细记录：[remote-optimization-2026-12-28.md](remote-optimization-2026-12-28.md)、[release-0.1.36-apk.md](release-0.1.36-apk.md)。
