# DSH Remote

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="app/assets/images/deepseek-whale-white.png" />
  <img src="app/assets/images/deepseek-whale.png" width="96" alt="DSH Remote 鲸鱼图标" />
</picture>

通过 Android 手机访问电脑上正在运行的 DeepSeek Harness，查看项目、继续会话并处理工具审批。支持局域网直连与内置 WireGuard 远程访问，无需另外安装 VPN 客户端。

[![npm](https://img.shields.io/npm/v/dsh-remote-harness?logo=npm&color=CB3837)](https://www.npmjs.com/package/dsh-remote-harness)
[![Android](https://img.shields.io/badge/Android-8.0%2B-3DDC84?logo=android&logoColor=white)](https://github.com/shanchuann/dsh-remote/releases/latest)
[![Protocol](https://img.shields.io/badge/protocol-v1-4D6BFE)](docs/protocol.md)
[![License](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

</div>

## 界面示例

以下为 Android 实机界面，依次展示连接、项目列表、对话输入和本地语音设置。其中的项目名称、路径和会话内容仅为使用示例。

<table>
  <tr>
    <td width="25%"><img src="docs/screenshots/connect.png" width="240" alt="连接页：输入 Host 地址、六位配对码和设备名称，也可扫描二维码" /></td>
    <td width="25%"><img src="docs/screenshots/projects.png" width="240" alt="项目列表：按电脑上的工作目录组织会话" /></td>
    <td width="25%"><img src="docs/screenshots/chat.png" width="240" alt="对话页：查看回复与工具结果，键盘展开时继续输入" /></td>
    <td width="25%"><img src="docs/screenshots/voice-settings.png" width="240" alt="设置页：SenseVoice 本地语音模型已就绪，可选择识别语言" /></td>
  </tr>
  <tr>
    <td align="center">连接与配对</td>
    <td align="center">项目与会话</td>
    <td align="center">对话输入</td>
    <td align="center">本地语音设置</td>
  </tr>
</table>

图 1 中连接页的“公网连接”为旧版界面文案；当前远程访问使用内置 WireGuard，连接页与设置页文案已在后续版本更新。各页面的操作说明见[界面示例](docs/screenshots.md)。

## 功能与组成

DSH Remote 由 [Host 插件](plugin/)和 [Android App](app/)组成。插件运行在 DSH 进程内，调用 `sessionController` 等宿主服务，通过 HTTP/JSON 和 SSE 向手机提供接口。App 使用 React Native、Expo SDK 58 和 beUI Native 构建。

- 按项目浏览主会话，在对话页查看子智能体；支持新建会话及模型切换。
- 查看历史消息、流式回复、鲸鱼尾巴思考状态与用时、思考过程和工具结果；支持任务面板、文件改动与交付图片预览。
- 发送文字和图片，或使用 Android 本地语音识别生成可编辑的文字草稿。运行中发送默认进入排队，输入框上方 Queue Dock 可逐条编辑、删除或引导（steer）；多个排队可折叠，内容单行省略；有文字时停止按钮会变为发送。
- 在手机顶部弹窗中批准或拒绝工具请求，停止正在生成的回复；断线后自动重连并重新订阅当前会话；切后台或短暂空闲时复用存活连接（60 秒无数据才断开），重进最近会话先用缓存即时显示。
- **远程控制**：项目页左滑进入远程控制页，稳定实时查看 Windows 电脑画面，支持双显示器切换、自适应刷新、切前台/重连自动刷新 Host 能力。触控模式：点按左键、长按右键、按住拖动；滚动模式：上下滑动发送滚轮；仅查看模式不发送输入。另提供手机输入法（文字与 Tab/Esc/Enter/退格/方向键）、按住说话本地语音转写发送、需要我时提醒设置（需要 Host 插件 0.1.24+）。
- 使用六位配对码添加设备，每台设备独立认证，可在设置中撤销访问。
- 内置 WireGuard 远程访问（Windows Host + Android）：Host 自动注册，手机在「设置 → 远程访问（内置 WireGuard）」点「连接内置 VPN」，首次允许 Android VPN 授权即可；每台设备动态生成独立密钥和私网地址，无需安装额外 VPN 应用或导入配置。

会话和工作目录由电脑上的 DSH 管理，手机保存连接信息与设备凭据。电脑需要保持运行。

## 安装与连接

### 安装 Host 插件

打开 DSH 桌面端的“插件 → 添加插件 → 安装第三方插件”，输入 `dsh-remote-harness`，使用 npm 官方源安装。启用后，进入“设置 → 远程控制”查看连接地址、二维码、配对码和已配对设备。也可在电脑浏览器访问 <http://127.0.0.1:8790/pair>。

通过 npm 包名安装后，DSH 插件页可以检测后续版本并提供更新入口。本地 `.tgz`、`file:` 或脚本复制方式安装的插件不参与 npm 更新检测。

内置 WireGuard 动态配置从 Host 插件 0.1.20 起提供，需要 Windows 电脑已安装官方 WireGuard for Windows。安装前可核对官方源版本：

```bash
npm view dsh-remote-harness version --registry https://registry.npmjs.org/
```

如果 registry 尚未提供所需版本，可在仓库根目录打包：

```bash
npm pack ./plugin --pack-destination ./dist
```

在同一桌面安装入口填写生成的 `.tgz` 绝对路径。Electron 管理的 `desktop` profile 应通过桌面插件页安装；`dsh plugin --profile desktop add ...` 无法修改该 profile。支持热加载时安装后会生效，否则按 DSH 提示重启。发布及安装来源迁移见 [npm 发布说明](docs/publishing-npm.md)。

### 安装 Android App

当前 Android 版本为 [0.1.33](https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.33)，安装包及 SHA-256 校验文件见 Release 附件。需要自行构建时，参见 [Android 构建说明](docs/build-android.md)。

已配对设备启动时会先尝试恢复已保存的内置 WireGuard 隧道，再依次尝试保存的主地址和备用地址。恢复期间可点“取消”返回连接页；恢复失败后可选择“重试”或“返回连接”；重试沿用原有配对信息。设置页的插件版本由电脑端 Host 返回，打开设置页和页面停留期间会刷新；电脑更新插件后，以实际运行的版本为准。

### 局域网连接

1. 手机和电脑接入同一局域网，确认电脑防火墙允许访问 TCP 8790。
2. 在 App 中扫描电脑配对页的二维码，或输入 `http://<电脑局域网 IP>:8790` 和当前六位配对码。
3. 连接成功后，选择项目和会话。

### 内置 WireGuard 远程访问

1. **先在同一局域网完成配对**：手机和电脑接入同一 Wi-Fi，按“局域网连接”步骤扫码或输入 `http://<电脑局域网 IP>:8790` 与配对码。
2. **确认电脑端已启用远程访问服务**：电脑需安装官方 WireGuard for Windows，Host 插件配置 `vpnControlUrl`（及可选的 `vpnEnrollToken`）并已连接控制面。设置页的「远程访问（内置 WireGuard）」会显示启用状态；Windows 首次自动安装 Host 隧道时可能弹出一次管理员授权。自建控制面步骤见 [vpn-server/README.md](vpn-server/README.md)。
3. **手机开启内置 VPN**：打开 App「设置 → 远程访问（内置 WireGuard）」，点「连接内置 VPN」，首次按 Android 系统提示允许 VPN 授权。手机在本机生成独立密钥，只把公钥交给电脑；连接成功后自动切到 `http://<电脑私网地址>:8790`。
4. **异地使用**：保持内置 VPN 连接即可，配对、聊天与远程控制都经独立 WireGuard 私网传输，不接管手机普通上网流量。无需在手机或电脑额外安装其他 VPN 客户端，也不用手动导入 WireGuard 配置。

完整部署、旧配置迁移与连接排查见[远程访问说明](docs/remote-access.md)。
## 本地语音输入

在“设置 → 本地语音输入”下载并校验约 241 MB 的 SenseVoice 模型，可选择官方源或国内镜像。模型就绪后，点击对话输入框的麦克风录音，识别结果填入草稿，确认后再发送。

语音识别使用 SenseVoiceSmall INT8、Silero VAD 和 sherpa-onnx，在手机 CPU 上运行，录音不上传。支持自动检测、普通话、粤语、英语、日语和韩语，单次录音最多 90 秒。离开应用或切换会话会取消当前语音输入。

## 架构与协议

```mermaid
flowchart LR
    DSH[DeepSeek Harness] -->|进程内宿主服务| HOST[Host 插件]
    HOST <-->|局域网 / 内置 WireGuard 私网 · HTTP/JSON + SSE| APP[Android App]
```

Host 插件使用 Node.js 内置模块和随包提供的 QR 编码器，无第三方运行时 npm 依赖。局域网直连使用 HTTP；异地访问由自建 `vpn-server/` 控制面与内置 WireGuard 私网提供，App 内置 Android WireGuard 隧道，Windows Host 使用官方 WireGuard 隧道服务。

协议 v1 覆盖配对、设备、项目与会话、消息、模型和审批。详细字段、事件及错误码见[协议文档](docs/protocol.md)，模块划分见[系统架构](docs/architecture.md)和 [App 架构](docs/app-architecture.md)。

## 开发与验证

```bash
# Host 插件测试
node plugin/test/run-all.mjs
node --test vpn-server/test/*.test.mjs

# App 依赖与检查
npm --prefix app ci
npm --prefix app run typecheck
npm --prefix app run lint
npm --prefix app test
```

原生语音依赖由 `npm --prefix app run voice:prepare` 下载并校验。APK 构建流程、Windows 环境问题及签名说明见 [Android 构建说明](docs/build-android.md)。

[验证记录索引](docs/verification/README.md)按日期记录检查对象和结果。界面示例用于说明操作；不同版本的历史报告不作为当前全部功能已通过验收的结论。

```text
dsh-remote/
├── plugin/       Host 插件、桌面设置页、安装脚本和测试（含动态 WireGuard 客户端）
├── vpn-server/   动态 WireGuard 控制面（peer 管理 API、systemd 示例与测试）
├── app/          Android App、协议客户端、本地语音与内置 WireGuard 模块
├── docs/         架构、协议、构建、示例图片和验证记录
├── tools/        构建、资源处理及独立协议验证工具
└── dist/         本地构建产物，公开安装包通过 Releases 分发
```

## 访问控制与限制

插件默认监听 `0.0.0.0:8790`。配对码有效期为十分钟，成功配对后轮换，连续失败会锁定；设备 token 在 Host 侧仅保存 SHA-256 摘要，可逐台撤销。配对页面仅允许本机访问。

局域网 HTTP 适用于可信网络，异地远程流量通过内置 WireGuard 私网加密传输。不要将 8790 端口直接映射到公网。插件在 DSH 进程内运行，安装来源应可信。内置 WireGuard 目前需要 Windows Host、已安装官方 WireGuard for Windows、Host 插件配置控制面地址；首次自动安装 Host 隧道会弹一次管理员 UAC。

手机端尚未提供 `ask_user_question` 回答面板、会话搜索与重命名/归档、推送通知、完整文件编辑与 Git 操作。自动化配置和插件管理仍在桌面端完成。完整对照见[移动端与 PC DSH 功能对照](docs/mobile-parity.md)，电脑实时窗口见[方案规划](docs/realtime-window-plan.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [界面示例](docs/screenshots.md) | 四个主要页面及操作说明 |
| [远程访问](docs/remote-access.md) | 内置 WireGuard 部署、旧配置迁移与连接排查 |
| [npm 发布](docs/publishing-npm.md) | 发布、认证和 DSH 插件页更新 |
| [系统架构](docs/architecture.md) | Host 桥接、网络服务与访问控制 |
| [App 架构](docs/app-architecture.md) | 客户端模块与状态管理 |
| [协议 v1](docs/protocol.md) | HTTP 接口、SSE 事件与抓包记录 |
| [Android 构建](docs/build-android.md) | 环境、构建命令与本机问题记录 |
| [移动端与 PC DSH 对照](docs/mobile-parity.md) | 已实现、缺口与优先级建议 |
| [电脑实时窗口方案](docs/realtime-window-plan.md) | 手机查看电脑屏幕的目标、协议与阶段规划 |
| [验证记录](docs/verification/README.md) | 各版本的检查范围与证据 |

## 许可证

[MIT](LICENSE) © shanchuann。DSH Remote 是社区项目，非 DeepSeek 官方产品。DeepSeek 图标与文字标识来自仓库内的品牌资源。