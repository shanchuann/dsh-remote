# Android 0.1.37 / Host 0.1.28 公网重连修复、远控界面与性能优化发布验证（2026-12-29）

- Android：`0.1.37`（versionCode 37），`dsh-remote-0.1.37-release.apk` **150,114,987 bytes**，SHA-256 `01b1e178e46fb4d7e449b1de488ecf920958512d39dc47c1551e966e5a65b3a1`；tag `android-v0.1.37`，包含 App 代码提交 `cab8e4a` 及其后的发布验证/文档提交。
- GitHub Release：<https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.37>（APK、Host tgz、SHA256SUMS.txt 三个附件）。
- Host 插件：`dsh-remote-harness@0.1.28`，`dsh-remote-harness-0.1.28.tgz` **138,165 bytes**，SHA-256 `cdf18ff95ffffc0ea2fea781c3f8a6e529ac25232675e446be13d193021e9ed7`；npm `dist.shasum=487eeaa0c9ad62c4a9a2adbf357a2575278efaaa`，integrity `sha512-b8yDVlBmrAPkpaqKxM6i5sC7v3BWdgwM5vrfgjLQMNzePwQqC/m2CkAvXetDKaptO+j2Nn0vSoVkvT0vlAt08A==`，`latest=0.1.28`。
- npm 工作流：<https://github.com/shanchuann/dsh-remote/actions/runs/52430020958>（`v0.1.28` 标签触发）一次成功，Publish 步骤完成可信发布并生成 provenance。
- 桌面 profile：`dsh-remote-harness` npm 依赖由 0.1.27 更新为 0.1.28（使用 DSH 内置 pnpm 11.28.5；`pnpm-lock.yaml` specifier/version 均为 0.1.28；`node_modules/dsh-remote-harness/src/screens/capture.mjs` 与本地源码哈希一致；`pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 已加入 0.1.28）。追加 reload 标记后 `/v1/health` 返回 `pluginVersion: 0.1.28`、`dshVersion: 0.4.0-rc.1`，`WireGuardTunnel$dshwg` 保持 Running。
- 线上抓帧核验（临时配对设备，验证后已撤销）：`GET /v1/screens/screen-0/frame` 连续 5 次均为 200 `image/jpeg`，**1280×720**，约 66.7KB；首次冷抓取 369.9ms，热身后 57.4–75.4ms。
- 构建：`tools/dev/build-apk.ps1 -Abis "x86_64,arm64-v8a"` 完成 `BUILD SUCCESSFUL`（8m 14s，含 clean prebuild、原生模块编译与语音运行时校验）；APK `verify-apk.mjs` **19/19 PASS**；JS bundle 4,783,340 bytes，SHA-256 `4214d95fa4baade16de73196421bab6b10daaafb2b619726e1352bdb9b194b4a`；versionName 0.1.37 / versionCode 37。
- 自动化：App tsc / ESLint 通过、**193/193** 测试通过；Host 插件 **122/122** 测试通过；GitHub CI（main 代码提交 `cab8e4a`，运行 52430010417）成功。
- 端到端：Android 模拟器 + Windows Host；验证了 VPN 路由自动恢复、纯箭头指针、两侧分组工具栏、全屏胶囊、关闭底部提示、远控帧刷新与错误退避；详见专项记录。
- 详细记录：[remote-control-refinement-2026-12-29.md](remote-control-refinement-2026-12-29.md)、[release-0.1.37-apk.md](release-0.1.37-apk.md)。
