# Android 0.1.34 / Host 0.1.25 文案迁移发布验证（2026-12-25）

- Android：`0.1.34`（versionCode 34），`dsh-remote-0.1.34-release.apk` 149,300,575 bytes，SHA-256 `c840db4b1bf76fa1fa92a2ee2cd1a07b36998ebcf54fb70a91f72ed5d9385483`；tag `android-v0.1.34`，发布提交 `602bcdd fix: update remote access copy for built-in WireGuard`。
- Host 插件：`dsh-remote-harness@0.1.25`，`dsh-remote-harness-0.1.25.tgz` 135,528 bytes，SHA-256 `be1568fad8fad3115d41c57f53b7e1642a754018f966021f425539b1f4771656`；npm `dist.shasum=de715c9700196b951eed5be18d8fe6a6968138f2`，integrity `sha512-IYYAaZmGruWc8706NqFVjdtvSuYxD5HP0r3WTBZ4Uzir1M2nAXhdDMSm1TOs6cVbzQmDXue9ay2aNdwTBI5ecQ==`，`latest=0.1.25`。
- GitHub Release：<https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.34>（APK、Host tgz、SHA256SUMS.txt）。
- npm workflow：[run 51761479986](https://github.com/shanchuann/dsh-remote/actions/runs/51761479986) 第一次运行即 success，Publish 完成，npm 官方源已可读取 0.1.25。
- 桌面 profile：`dsh-remote-harness` npm 依赖 0.1.24 → 0.1.25（非 link，node_modules 0.1.25），append reload 后自动重载；`/v1/health` pluginVersion 0.1.25；`WireGuardTunnel$dshwg` Running。
- 构建：`assembleRelease` BUILD SUCCESSFUL 3m28s；APK `verify-apk.mjs` **19/19 PASS**；JS bundle 4,725,244 bytes，SHA-256 `927ff95daaf5b182a57e2e914e4f404c182607b4aee3c8c372a427ad55c98ba9`；versionName 0.1.34 / versionCode 34；同签名。
- 自动化：App **179/179**；Host 插件 **122/122**。
- 线上核验：Host 0.1.25 `/pair` 显示内置 WireGuard 已启用、连接内置 VPN 指引且无 Tailscale 文案；编译 APK 包含全部新文案且不含旧 Tailscale 指引。
- 详细记录：[remote-access-copy-2026-12-25.md](remote-access-copy-2026-12-25.md)、[release-0.1.34-apk.md](release-0.1.34-apk.md)。
- 本版本仅文案、状态与文档迁移，不改动远程控制/VPN 协议；Tailscale 字段仅保留兼容。当前桌面已更新到 Host 0.1.25，手机升级 0.1.34 后连接页/设置页显示内置 WireGuard 指引。
