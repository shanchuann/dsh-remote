# Android 0.1.33 / Host 0.1.24 发布验证（2026-12-25）

- Android：`0.1.33`（versionCode 33），`dsh-remote-0.1.33-release.apk` 149,300,603 bytes，SHA-256 `6978aefee1d544b69ba5b2a1c7983a26a37d43bf92fa3f68754723d31e349ffd`；tag `android-v0.1.33`，发布提交 `cad9ef5 feat: complete remote pointer controls and stabilize live screen`。
- Host 插件：`dsh-remote-harness@0.1.24`，`dsh-remote-harness-0.1.24.tgz` 134,949 bytes，SHA-256 `d4414c8d39cfee12f3c032eba74fcf64a9a7ac201008e889f16ee9d702914f31`；npm `dist.shasum=7cb3ec00c532e8874e89b5d314d5c934adf093bc`，integrity `sha512-Qb8qsEV5PaXVFFuXY5hw3kM79SmxPlSDuapQD3ZGCDalNycRnX2vIo2HLtLcLaoV13OUC7WrTJ7RSmKsGkWSJQ==`，`latest=0.1.24`。
- GitHub Release：<https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.33>（APK、Host tgz、SHA256SUMS.txt；上传后 API digest 与服务端 SHA-256 一致）。
- npm workflow：[run 51754990170](https://github.com/shanchuann/dsh-remote/actions/runs/51754990170) 第一次因既有 `pairing-page` 计时测试偶发失败（与本次改动无关），rerun 后 success，Publish 步骤成功。
- 本机桌面 profile 依赖 `dsh-remote-harness` 已从 npm 更新为 0.1.24（非 link，node_modules/pnpm-lock 均 0.1.24），`/v1/health` pluginVersion 0.1.24，`WireGuardTunnel$dshwg` Running；插件热更新后模拟器 App 自动更新能力位。
- 构建：`assembleRelease` BUILD SUCCESSFUL 4m24s；APK `verify-apk.mjs` **19/19 PASS**；JS bundle 4,725,272 bytes，SHA-256 `1fdd2e5df98d94df1f531a9667310d7ca1af2f8bca827e016baf94577419d40b`；versionName 0.1.33 / versionCode 33；同签名。
- 自动化：App **179/179**、Host 插件 **120/120**；真实 Windows Host + Android 模拟器完整端到端通过（点按左键、长按右键、拖动、滚轮、刷新、重新检测、Host 能力自动更新、14 张连续预览亮度波动 0.001）。
- 详细记录：[remote-control-complete-2026-12-25.md](remote-control-complete-2026-12-25.md)、[release-0.1.33-apk.md](release-0.1.33-apk.md)。
