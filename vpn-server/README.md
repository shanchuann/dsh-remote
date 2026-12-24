# DSH Remote WireGuard 控制面（`dsh-wg-control`）

这是动态 WireGuard 方案的服务器端 peer 管理服务，**不是数据面**。数据面仍由 `/etc/wireguard/wg0.conf` 的 WireGuard 提供。

## 它做什么

- `POST /v1/networks`：Host 首次启用时注册公钥，分配一条独立的 `10.67.x.y/28` 私网和只返回一次的 `hostToken`。
- `POST /v1/networks/:id/devices`：Host 用 `hostToken` 为手机注册公钥；服务器分配稳定的 `/32` 地址并调用 `wg set wg0 peer ... allowed-ips ...`。同一 `deviceId` 重试幂等。
- `DELETE /v1/networks/:id/devices/:deviceId`：设备被移除时吊销 WireGuard peer。
- `DELETE /v1/networks/:id`：删除整条网络的所有 peer。
- `GET /health`：公开的存活/服务器公钥/网络数量信息。

每台主机最多 12 台手机。网络之间用独立 /28 隔离；Host 注册时只上报 Host 公钥，手机私钥永远留在手机内。控制服务不保存 Host/手机私钥，也不转发 DSH 流量。状态文件默认 `0600`，`hostToken` 只存 SHA-256。

## WireGuard 数据面准备

1. 在 `/etc/wireguard/wg0.conf` 的 `[Interface]` 里同时配置：

   ```ini
   Address = 10.66.0.1/24, 10.67.0.1/16
   ListenPort = 51820
   ```

   前者保留现有个人隧道，后者是动态网络用的服务器地址。
2. 启动 `wg-quick@wg0`。控制服务只做增删 peer（`wg set wg0 peer ...`），不会重写 wg0.conf，也不会删除未登记的旧 peer。
3. 控制服务每次启动会从自己的状态文件重新执行 `wg set`，因此 wg0 的 systemd 启动顺序应为 `After=wg-quick@wg0.service`。
4. 腾讯云防火墙只需要 TCP 443（HTTPS API）与 UDP 51820（WireGuard）。不要让控制服务端口直接暴露公网。

## 运行

要求 Node.js 20+，没有 npm 依赖：

```bash
cd /opt/dsh-wg-control
DSH_WG_ENDPOINT=203.0.113.5:51820 \
DSH_WG_ENROLL_TOKEN='<SPACE_ENROLL_TOKEN>' \
DSH_WG_STATE=/var/lib/dsh-wg-control/state.json \
DSH_WG_LISTEN_HOST=127.0.0.1 DSH_WG_LISTEN_PORT=8797 \
node src/server.mjs
```

`DSH_WG_ENDPOINT` 必须是客户端能访问的公网 IPv4（或域名）加 `:` 端口；当前公网 IP 为 `62.234.170.92` 时填 `62.234.170.92:51820`。`DSH_WG_ENROLL_TOKEN` 未设置时允许任何人注册网络（只适合内网调试）；公网部署应设置，并把同一个值配置到 Host 插件的 `vpnEnrollToken`。

### systemd 示例

`/etc/dsh-wg-control.env`（权限 600）：

```ini
DSH_WG_ENDPOINT=62.234.170.92:51820
DSH_WG_ENROLL_TOKEN=replace-with-a-random-enrollment-token
DSH_WG_STATE=/var/lib/dsh-wg-control/state.json
DSH_WG_LISTEN_HOST=127.0.0.1
DSH_WG_LISTEN_PORT=8797
```

`/etc/systemd/system/dsh-wg-control.service`：

```ini
[Unit]
Description=DSH Remote WireGuard peer control API
After=network-online.target wg-quick@wg0.service
Wants=network-online.target
Requires=wg-quick@wg0.service

[Service]
Type=simple
EnvironmentFile=/etc/dsh-wg-control.env
ExecStart=/usr/bin/env node /opt/dsh-wg-control/src/server.mjs
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
```

### HTTPS 反向代理

不要把 8797 直接开放公网。用已有 HTTPS 站点的 location 把 API 代理到本机，例如：

```nginx
location /dsh-vpn-api/ {
    proxy_pass http://127.0.0.1:8797/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    client_max_body_size 16k;
}
```

控制 API 地址就是 `https://<域名>/dsh-vpn-api`。Host 插件配置：

```json
{ "vpnControlUrl": "https://<域名>/dsh-vpn-api", "vpnEnrollToken": "<ENROLL_TOKEN>" }
```

## 测试

```bash
node --test vpn-server/test/*.test.mjs
```

测试用假 WireGuard 命令验证分配、隔离、幂等、吊销、容量、重启恢复和认证，不需要真实 `wg` 接口。
