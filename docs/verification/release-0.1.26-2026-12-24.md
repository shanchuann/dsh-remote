# Android 0.1.26 / Host 0.1.20 发布验证（2026-12-24）

## 发布对象

- Android：`0.1.26`（versionCode 26），`dsh-remote-0.1.26-release.apk`，tag `android-v0.1.26`，Release：<https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.26>。
- Host 插件：`dsh-remote-harness@0.1.20`，npm 包与 `dsh-remote-harness-0.1.20.tgz`，tag `v0.1.20`。
- 附件校验：`dist/SHA256SUMS.txt`。
- 发布提交：`727793f feat: release 0.1.26 with embedded WireGuard and queue dock`。

## 本版包含

- 内置动态 WireGuard 私网：Host 自动注册/独立网段，手机内置 Android `VpnService` 隧道，每设备独立密钥与 `/32`，设置页一键连接；控制面 `vpn-server/`。
- Queue Dock：Host 实时队列、编辑/引导按钮、正在引导显示；默认排队，移除排队/同步插入选择菜单。
- 运行中有草稿时停止按钮变发送，发送清空后恢复停止；「深度求索中，用时 N 秒」固定在输入框上方、排队列表上方并随高度上移。
- 项目页连接胶囊移到右上角，设置按钮并入胶囊。
- 控制面配置/部署：`https://vpn.shanchuann.cn`；正式绑定前验证过 `glimpse3d.shanchuann.cn` 临时路径并以 404 确认旧路径已撤回。

## 验证

| 项目 | 结果 |
|---|---|
| App typecheck / ESLint / 单测 | tsc 0 error、ESLint 0 error；**169/169** pass |
| Host 插件单测 | **117/117** pass |
| WireGuard 控制面单测 | **5/5** pass |
| Android Kotlin 原生模块 | `:dsh-wireguard:compileDebugKotlin` 成功；release APK 构建成功 |
| APK 验证 `verify-apk.mjs` | **19/19 PASS**（`docs/verification/release-0.1.26-apk.md`） |
| APK 版本 / 签名 | `dev.dsh.remote` 0.1.26，versionCode 26，minSdk 24 / targetSdk 36，arm64-v8a + x86_64；与 0.1.25 相同 debug 签名，可覆盖升级 |
| APK JS bundle | 4,611,504 bytes，SHA-256 `40d310f4fd133ffde56e5ae0581dfbea606c11d1da9d5aac48d7cfe897524de3` |
| APK SHA-256 | `629b8a9d4b2cf86242c0ad469a4a06fe56f11b39b13b99138e19608fc385ea41` |
| 插件 tgz SHA-256 | `f87db810aa70913c6dc607e57027fe98ba19cf5413ad771d1550095f56061a84` |
| 控制面公网 / 真实 wg0 | `https://vpn.shanchuann.cn/health` 正常；实际创建/删除测试网络时 `wg show wg0` 出现并清理 Host/手机 peer |
| Host 实机 | 桌面 DSH profile 已安装 npm 官方源 Host 插件 0.1.20（发布前用本地链接联调，发布成功后已切回 registry，无本地 link 依赖）；控制面自动注册，`dshwg` 为 `10.67.0.18/32`，`WireGuardTunnel$dshwg` Running/Automatic，与服务器握手成功；`POST /v1/vpn/peers` 临时设备获 `.19`，撤销后 `.19` 被移除 |
| Android 实机 | 用户确认新 APK 的软件本体内置 VPN 成功连接并远程访问 Host |
| npm 发布 | `v0.1.20` 标签触发的 GitHub Actions run `51548852686` 成功（publish step success）；npm 官方 registry `latest = 0.1.20`，version `0.1.20`，`dist.shasum = 20a6fd76ae6128471e7a6a71e3dfbce1f63dd84d`，`dist.integrity = sha512-5O74qBYrcNeRqfjLxXJvGb/5bQLScA6GdqWBwWeRvf8ZKUXzTY13c4Xct73eXXs2zpksRVA40U4xl/kRxFzd8w==` |
| GitHub Release | `android-v0.1.26` 已发布，三个附件：APK 149,013,779 bytes、tgz 126,867 bytes、`SHA256SUMS.txt` |

## 备注

- 发布前已核对 npm registry 从处理中转为可查询后，`latest` 指向 0.1.20。
- 既有 `tools/dev/patch-override.mjs` 本地改动不属于本版发布内容，仍未暂存/提交。
- `.recon/` 部署脚本/私钥/令牌、`dist/` 发布二进制属于本地不提交内容。
