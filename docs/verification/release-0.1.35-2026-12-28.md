# Android 0.1.35 / Host 0.1.26 远程键盘、触摸板与鲸鱼像素动画发布验证（2026-12-28）

- Android：`0.1.35`（versionCode 35），`dsh-remote-0.1.35-release.apk` **149,648,303 bytes**，SHA-256 `f255b16456d4160d51e257a9cf5268be068ca57be1d8f521cff9b799bffcaf51`；tag `android-v0.1.35`，包含 App 代码提交 `a1d79f3` 及其后的鲸鱼裁剪/全屏黑底修复提交。
- Host 插件：`dsh-remote-harness@0.1.26`，`dsh-remote-harness-0.1.26.tgz` 137,820 bytes，SHA-256 `509525136b509119c4ef3531dbaa15bc838bb21aa16500df6ba3f9497002f8a6`；npm `dist.shasum=ec0855bab26a97c12f244c8fe2db704d19c2f838`，integrity `sha512-KjnCbK73FjN37c+8/3wGpCkhxEO+O+L+dv9KLY0hs1XXOiqNvtIEkujQ/3OvjNGdmSAeY6S9yvTYRwZ5Mpw42Q==`，`latest=0.1.26`。
- GitHub Release：<https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.35>（APK、Host tgz、SHA256SUMS.txt）。
- npm workflow：<https://github.com/shanchuann/dsh-remote/actions/runs/52253891635> 一次成功，Publish 完成。
- 桌面 profile：npm 依赖 0.1.25 → 0.1.26（node_modules 非 link），热重载后 `/v1/health` pluginVersion 0.1.26、dshVersion 0.4.0-rc.1；WireGuardTunnel$dshwg Running。
- 构建：`assembleRelease` 最终成功（首次 6m20s，修复鲸鱼裁剪 3m16s，最后全屏修复 3m19s）；APK `verify-apk.mjs` **19/19 PASS**；JS bundle 4,755,328 bytes，SHA-256 `58e8b4ad91874a227293637abbf89245a7f7d3c7e3f0ae5851942753da5050c2`；versionName 0.1.35 / versionCode 35；同签名。
- 自动化：App **180/180**、Host 插件 **122/122**。
- 端到端：Android 模拟器 + Host 0.1.26；自定义键盘打字/Shift符号/修饰键反馈、触摸板点按、鲸鱼 137 帧动画与静息帧、全屏与返回键、无崩溃均见专项记录。
- 详细记录：[remote-keyboard-touchpad-whale-2026-12-28.md](remote-keyboard-touchpad-whale-2026-12-28.md)、[release-0.1.35-apk.md](release-0.1.35-apk.md)。
