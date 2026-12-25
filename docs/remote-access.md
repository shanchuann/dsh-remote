# 远程访问：内置 WireGuard

DSH Remote 通过**局域网直连**或**内置 WireGuard 私网**访问电脑上的 DSH 与远程控制。异地访问不再要求手机和电脑加入第三方 VPN 网络；App 内置 Android VPN / WireGuard 隧道，Windows Host 使用官方 WireGuard 隧道服务，由自建控制面为每台设备和每台 Host 分配密钥与私网地址。

## 工作方式

- **控制面**（`vpn-server/`，部署在公网 HTTPS 域名后）：管理 Host 与设备的公钥；为每个 Host 网络分配 `10.67.x.y/28` 私网，为每台手机分配独立 `/32`；调用 `wg set` 增删 peer。
- **数据面**：服务器上的 WireGuard `wg0`（UDP 51820）。Host 与手机都作为 peer 连接服务器，在 `10.67.0.0/16` 私网内通信；Host 隧道带 `PersistentKeepalive = 25`，可在 NAT / 移动网络后保持可达。
- **Host 插件**：配置 `vpnControlUrl`（及可选的 `vpnEnrollToken`）后自动在 Host 本机生成 X25519 密钥，只上传公钥；Windows 首次运行会安装并启动 `WireGuardTunnel$dshwg` 服务，`AllowedIPs` 仅包含分配的私网网段。
- **Android App**：使用内置原生 WireGuard 模块。每台手机在本机生成 X25519 密钥，私钥保存于 SecureStore，仅通过 `POST /v1/vpn/peers` 上传公钥。首次连接弹出 Android VPN 授权，不接管普通上网流量。
- **协议兼容**：`tailscaleUrl` / 二维码 `alt` 等旧字段暂保留用于旧客户端兼容，但当前界面与文档以局域网直连和内置 WireGuard 为准。

## 首次配对与开启远程访问

1. **准备电脑端**：Windows 电脑安装官方 [WireGuard for Windows](https://www.wireguard.com/install/)。Host 插件版本 ≥ 0.1.20（当前版本见 npm），在 Host 插件配置中设置 `vpnControlUrl` 和 `vpnEnrollToken`（若控制面启用了注册令牌）。部署控制面见 [vpn-server/README.md](../vpn-server/README.md)。
2. **同一局域网配对**：手机与电脑连接同一 Wi-Fi。电脑打开「设置 → 远程控制」显示二维码与配对码；手机 App 扫描二维码，或填写 `http://<电脑局域网 IP>:8790` 与六位配对码。
3. **手机开启内置 VPN**：打开 App「设置 → 远程访问（内置 WireGuard）」；状态应显示「电脑端已启用内置 WireGuard 远程访问服务」。点击「连接内置 VPN」，首次按 Android 系统提示允许 VPN 授权。
4. **确认连接**：连接成功后状态显示「内置 VPN 已连接」，App 自动切换到 `http://<电脑私网地址>:<原端口>`（例如 `http://10.67.0.18:8790`）。之后离开局域网仍可继续聊天、审批与远程控制。
5. 在 App 中「断开内置 VPN」会断开隧道并尝试切回原局域网地址；「忘记此 VPN 配置」会清理该 Host 的本机密钥与配置，下次连接重新注册。

电脑端配对页面的「远程访问（内置 WireGuard）」卡片会显示是否已启用该服务。

## Host 插件配置

在启用插件的 profile 中配置示例：

```yaml
- id: dsh-remote
  config:
    port: 8790
    host: "0.0.0.0"
    vpnControlUrl: "https://vpn.example.com/dsh-vpn-api"
    vpnEnrollToken: "<与服务器 DSH_WG_ENROLL_TOKEN 相同>"
```

- `vpnControlUrl`：控制面 HTTPS API 地址（反向代理后的路径可带前缀）。
- `vpnEnrollToken`：可选；公网部署应与服务器 `DSH_WG_ENROLL_TOKEN` 一致。未设置时只适合内网调试。
- Host 私钥与网络信息保存在插件数据目录 `vpn.json`，不要手动复制或外传。

自建控制面、WireGuard `wg0`、systemd 与 Nginx 示例详见 [vpn-server/README.md](../vpn-server/README.md)。控制面只开 TCP 443（HTTPS API）与 UDP 51820（WireGuard）；不要把控制服务端口或 8790 直接暴露到公网。

## 手机端排查

| 现象 | 检查/处理 |
|---|---|
| 设置页提示「电脑端尚未启用内置 WireGuard 远程访问」 | 确认 Host 插件已配置 `vpnControlUrl` 并运行成功；刷新设置页/重新配对；旧插件需升级。 |
| 连接提示未安装 WireGuard for Windows | 在电脑安装官方 WireGuard for Windows，然后重试。 |
| 首次连接迟迟无响应或提示需要管理员授权 | 允许 Windows UAC 一次，让插件安装并启动 `WireGuardTunnel$dshwg` 服务；可在「服务」中确认其 Running。 |
| 提示需要在系统提示中允许 VPN 连接 | 重新点击连接，并在 Android 系统弹窗选择允许；若此前拒绝，到系统应用 VPN 设置中允许或重装 App 后重试。 |
| 局域网能连，离开 Wi-Fi 断线 | 到 App 设置页确认已点「连接内置 VPN」且显示已连接；电脑 Host 隧道需保持运行、控制面 `wg0` 正常。 |
| 断开 VPN 后提示当前不在原局域网 | 属于预期：断开后 App 会切回保存的局域网地址；此时仅局域网可用，重新连接内置 VPN 即可远程访问。 |
| 已撤销某台设备 | Host 删除设备 token 并同步吊销其 WireGuard peer；该手机需重新配对。 |
| 需要确认电脑 tunnel 状态 | Windows 运行 `Get-Service 'WireGuardTunnel$dshwg'`；状态 Running 表示 Host 隧道服务已启动。 |

## 安全与限制

- 每台手机与 Host 使用独立密钥；手机私钥永不离开手机，Host 私钥仅保存在电脑本机，控制面不保存任何私钥。
- 同一 Host 的不同手机获得独立 `/32`，不同 Host 网络分配独立 `/28` 隔离；最多 12 台设备/网络（控制面限制）。
- WireGuard 隧道只接管分配的私网网段，不接管手机其他上网流量；局域网 HTTP 仅应用于可信 Wi-Fi。
- 插件仍有 DSH 宿主进程权限；安装来源应可信，及时在电脑端撤销不用的设备。
- 目前内置 VPN 需要 **Windows Host + 官方 WireGuard for Windows + Android 内置模块**；其他 Host 平台与非 Android 构建不显示可用入口。

## 从旧方案迁移

- **旧 Tailscale 配置**：无需继续为 DSH Remote 配置 Tailscale。升级 Host 插件与 App 后按上面步骤在同一局域网重新配对，再到设置页连接内置 VPN。旧 App/旧插件可能仍使用 `tailscaleUrl` 字段，协议层暂时保留以兼容。
- **旧 Cloudflare / 静态公网隧道**：`cloudflare`、`publicUrl` 配置已忽略，不再发布公网地址；请移除旧隧道并停用外部进程。不要把 8790 直接端口转发到公网。
- 迁移后可在电脑配对页确认「电脑端已启用内置 WireGuard 远程访问服务」，在手机设置页确认「内置 VPN 已连接」。
