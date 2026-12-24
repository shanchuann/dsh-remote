# Android 0.1.30 发布验证（2026-12-24）

- Android：`0.1.30`（versionCode 30），`dsh-remote-0.1.30-release.apk` 149,267,315 bytes，SHA-256 `5186d15a48c6ced95b31d5dbb6c6026479be6375988dec52020f1ecca040dc08`；tag `android-v0.1.30`，发布提交 `736215a fix: attach queue dock to rounded composer`。
- GitHub Release：<https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.30>；附件 APK、`dsh-remote-harness-0.1.22.tgz`、`SHA256SUMS.txt`。
- 本批仅修 Queue Dock 与输入框贴合：额外 10dp 下移嵌入圆角输入框，内部同步加 10dp 底部 padding 以免遮挡控件。
- 验证：App tsc / ESLint 通过、**176/176** 单测通过；APK `verify-apk.mjs` **19/19 PASS**；JS bundle 4,691,980 bytes，SHA-256 `a2c76d0ae51a26833cd762af0317880f7eb1a8010859dcb9d4c67bdaceeb712f`。
- Host 插件 0.1.22 未变，npm latest 仍为 0.1.22；桌面 profile 已运行 0.1.22。未触发 npm 工作流。
- 本批记录：[queue-dock-gap-2026-12-24.md](queue-dock-gap-2026-12-24.md)、[release-0.1.30-apk.md](release-0.1.30-apk.md)。
