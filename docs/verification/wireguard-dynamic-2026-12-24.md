# 动态 WireGuard（内置隧道）实现验证（2026-12-24）

## 已实现

- **控制面 `vpn-server/`**：独立 Node 服务，零 npm 依赖；Host 注册后分配独立 `10.67.x.y/28`；设备用 `hostToken` 注册，自动分配稳定 `/32` 并 `wg set wg0 peer ... allowed-ips`；支持幂等、吊销、删除网络、跨网络公钥冲突、每网 12 台设备上限；状态 JSON 0600、Host token 只存 SHA-256；启动时从状态重放 peer。
- **Host 插件**：`server/src/vpn/manager.mjs` 在 Host 本地生成 X25519 密钥，只上传公钥；首次注册网络后保存 `vpn.json`（0600）；Windows 用 PowerShell 一次性 UAC 调用已安装的 WireGuard for Windows，安装/复用 `WireGuardTunnel$dshwg` 系统服务并生成 split-tunnel Host 配置；暴露 `POST /v1/vpn/peers`（设备 token 鉴权）、`capabilities.wireguard`，设备撤销会同步调用控制面吊销。配置项 `vpnControlUrl` / `vpnEnrollToken`；未配置时能力位为 false。
- **Android App 原生模块 `modules/dsh-wireguard/`**：使用官方 `com.wireguard.android:tunnel:1.0.20260102`（`GoBackend` + `VpnService`）；Kotlin 暴露 `generateKeyPair / prepare / connect / disconnect / status`；`prepare` 走系统一次授权 ActivityResult；手机私钥只在设备 SecureStore。
- **App JS/UI**：`wireguard-config.ts` 纯函数生成配置和私网 Host URL；store 新增 `requestWireGuardPeer`、`switchBaseUrl`；设置页新增 `WireGuard 私网` 卡片，支持连接/断开/忘记配置；连接后自动切到 `http://<hostAddress>:<原端口>`，冷启动尝试恢复隧道；断开/重新配对清理配置和密钥。
- 文档已补充 `docs/protocol.md`、`docs/app-architecture.md`、`docs/mobile-parity.md`、`README.md` 与 `vpn-server/README.md`。

## 本轮验证结果

| 检查 | 结果 |
|---|---|
| App `tsc --noEmit` / ESLint | 通过（0 error） |
| App 单测 | **169/169** 通过（含 pure WireGuard 配置校验/生成/Host URL，以及 store peer/URL 切换测试） |
| Host 插件测试 | **117/117** 通过（含动态 WireGuard manager、Host 路由鉴权、旧 Host 能力关闭、插件私有配置文件读取） |
| `vpn-server` 测试 | **5/5** 通过（网络分配、隔离/冲突、幂等、吊销、容量、持久化恢复、HTTP API） |
| WireGuard Android Kotlin 编译 | `:dsh-wireguard:compileDebugKotlin` 成功 |
| Release APK 构建 | 版本 `0.1.26` / versionCode 26；`:app:assembleRelease` 成功（arm64-v8a + x86_64，debug 签名测试包）；发布产物 `dsh-remote-0.1.26-release.apk`（本地同内容测试副本 `dsh-remote-0.1.26-wireguard-test.apk`），SHA-256 `629b8a9d4b2cf86242c0ad469a4a06fe56f11b39b13b99138e19608fc385ea41`，与 0.1.25 同签名可覆盖升级 |
| APK 结构检查 | 合并清单含 `INTERNET`、`BIND_VPN_SERVICE`、`com.wireguard.android.backend.GoBackend$VpnService`；含 `libwg-go.so` / `libwg-quick.so`（arm64-v8a、x86_64）与 `assets/index.android.bundle` |

## 尚未做 / 边界

- 控制面已部署在独立 HTTPS 域名 `https://vpn.shanchuann.cn`（A → `62.234.170.92`，Let's Encrypt 证书已签发；`dsh-wg-control` systemd enabled/active，仅监听 `127.0.0.1:8797`，由 Nginx 反代，复用 uqbank 前端已配置的 ACME 8000 端口验证通道）。服务器 `wg0` 已追加 `10.67.0.1/16` 并保留原有 `10.66.0.1/24` 与两个静态 peer；已通过公网 HTTPS 实测创建网络（`10.67.0.16/28`，Host `.18`、手机 `.19`）、实际写入 `wg0` peer、删除网络并清理 peer。Host 已实际接入：发布后桌面 profile 的依赖已切回 npm 官方源 `dsh-remote-harness@0.1.20`（`pnpm-lock.yaml` 的 specifier/version 均为 `0.1.20`，原临时本地链接已移除），Host 插件由 `0.1.19` 升级为 `0.1.20` 并自动热重载，私有 `vpn-control.json` 指向该 HTTPS 地址；插件自动注册网络 `net_87e663114495c28fa9df2bda`，分配 Host `10.67.0.18/32`（`10.67.0.16/28`），`WireGuardTunnel$dshwg` 为 Running/Automatic，`dshwg` 网卡 `10.67.0.18` 已与服务器握手成功；原 `WireGuardTunnel$pc` / `10.66.0.0/24` 静态方案仍保留。首次插件自动装隧道未成功，本次用同一份 `C:\ProgramData\DSH Remote\WireGuard\dshwg.conf` 经管理员脚本补装并确认；代码已修正异步 service 安装等待与自动添加防火墙规则。
- Host 端实测：从本机重新配对临时测试设备（已撤销），`POST /v1/vpn/peers` 返回 `10.67.0.19/32`、`hostAddress=10.67.0.18`；服务器 `wg show wg0 allowed-ips` 同时出现 Host `.18` 与新设备 `.19`；撤销设备后 `.19` 被移除，仅保留 `.18`。测试设备未留在 devices.json。
- Android 真机：用户确认安装 0.1.26 后软件本体内置 VPN 成功连接并远程访问 Host。首次授权/地址切换的逐步自动断言未录制；发布包与 npm/registry 结果见 `release-0.1.26-2026-12-24.md`。
- 首版 Host 自动隧道只支持 **Windows**（需要已安装 WireGuard for Windows）；Linux/macOS Host 的实现及 iOS 内置隧道不在本轮范围。
- 临时加在 `glimpse3d.shanchuann.cn` 的 `/dsh-vpn-api/` 已撤回并恢复原配置；当前只保留 `vpn.shanchuann.cn` HTTPS 入口。正式多用户部署建议独立于已运行生产业务容器的腾讯云轻量实例。
