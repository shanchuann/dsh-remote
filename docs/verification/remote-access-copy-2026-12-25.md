# 远程访问文案迁移：Tailscale → 内置 WireGuard（2026-12-25）

## 背景

动态 WireGuard 远程访问（Host 自动注册、每设备独立密钥与 `/32`、Android 内置 VPN）已经取代 Tailscale 成为当前远程方案，但连接页、设置页、电脑配对页/桌面设置页仍残留 Tailscale 指引。本次只迁移面向用户的文案与状态展示，不删除协议兼容字段与旧客户端回退能力。

## Android App 0.1.34 文案

| 位置 | 旧文案 | 新文案 |
|---|---|---|
| 连接页底部提示 | 支持局域网直连与 Tailscale 远程连接 / 远程连接前，请先在手机打开 Tailscale | 支持局域网直连与内置 WireGuard 远程访问 / 首次请在同一局域网配对，再到设置中连接内置 VPN |
| Host 地址占位 | http://100.x.y.z:8790 或局域网 IP | http://192.168.x.x:8790 或局域网 IP |
| 设置页连接方式 | 局域网 / Tailscale / 内置 WireGuard · HTTP + SSE | 局域网直连 / 内置 WireGuard 私网 · HTTP + SSE |
| 网络错误 | 无法连接 Host，请检查局域网或 Tailscale 连接 | 无法连接电脑，请检查局域网连接或到设置中连接内置 VPN |
| 设置卡片标题 | WireGuard 私网 | 远程访问（内置 WireGuard） |
| 状态与按钮 | VPN 已连接 / 未连接 / 连接 VPN / 断开 VPN | 内置 VPN 已连接 / 未连接 / 连接内置 VPN / 断开内置 VPN |
| 说明 | 连接后使用独立密钥和私网地址访问这台 Host… | 连接后可在异地通过独立密钥和私网地址访问这台电脑；不会接管普通上网流量… |
| 断开失败 | 当前不在原局域网/Tailscale，重新连接 VPN 后才能访问 Host | 当前不在原局域网，重新连接内置 VPN 后才能访问电脑 |

## Host 插件 0.1.25 文案与状态

- **电脑浏览器配对页 `/pair`**：标题「远程访问（内置 WireGuard）」；显示「电脑端已启用内置 WireGuard 远程访问服务」或尚未启用/如何配置；步骤说明同局域网扫码配对、手机设置开启内置 VPN、每设备独立密钥/不接管普通上网流量；移除全部 Tailscale 段。
- **桌面 DSH 设置页 `plugin/client/index.js`**：配对卡提示「同一局域网可直接连接；异地远程访问请配对后在手机「设置 → 远程访问（内置 WireGuard）」开启内置 VPN」；Host 地址副标题「局域网地址」；Tailscale 卡片替换为「远程访问（内置 WireGuard）」状态与使用说明；不再显示/复制 Tailscale 地址。
- **状态字段**：`pairingState` 与页面渲染输入新增 `wireguardConfigured = vpn.configured`，桌面/浏览器页据此显示已启用或未启用；当前状态下 Host 显示已启用。
- **地址列表**：当前界面过滤旧 Tailscale 适配器地址，仅展示局域网地址；内部 `tailscaleUrl` / `alt` 与二维码兼容逻辑保留给旧客户端。
- **元数据**：`plugin/package.json` 描述改为 “LAN and built-in WireGuard remote access…”，cordis patch 注释同步。

## 文档与当前说明

- 重写 `docs/remote-access.md`：内置 WireGuard 工作方式、Host 插件配置（`vpnControlUrl` / `vpnEnrollToken`）、首次同局域网配对、手机连接内置 VPN、排查表、自建控制面链接、旧 Tailscale/Cloudflare 迁移。
- 更新 `README.md`、`plugin/README.md`、`docs/architecture.md`、`docs/app-architecture.md`、`docs/protocol.md`、`docs/build-android.md`、`docs/mobile-parity.md`、`docs/realtime-window-plan.md`、`docs/screenshots.md`、`docs/publishing-npm.md` 的当前指引。历史验证记录保留原貌。
- 旧 Tailscale 仅作为协议兼容/迁移说明出现，不再作为当前操作步骤。

## 验证

| 项目 | 结果 |
|---|---|
| App tsc / ESLint | 0 error / 0 error |
| App 单测 | **179/179** 通过 |
| Host 插件测试 | **122/122** 通过（新增 WireGuard 配对状态/页面文案/桌面设置状态测试，更新 Tailscale 兼容测试只验证内部字段不回显旧文案） |
| 编译 APK 文案核验 | 8 条新文案均在 Hermes bundle 中；5 条旧 Tailscale 用户文案均不存在 |
| 实际运行 Host 0.1.25 | `http://127.0.0.1:8790/pair` 返回「远程访问（内置 WireGuard）」「电脑端已启用内置 WireGuard 远程访问服务」「连接内置 VPN」；页面不含 Tailscale / 旧地址标题 |
| 本机已安装插件包 | `client/index.js` 含新文案且不含 Tailscale；`src/pairing/page.mjs` 含新文案 |
| APK | `verify-apk.mjs` 19/19 PASS；versionName 0.1.34 / versionCode 34 |

说明：本次为文案/状态展示与文档迁移，未改动远程控制或 VPN 隧道协议行为；`tailscaleUrl`/`alt` 字段仅保留兼容。