# DSH Remote

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="app/assets/images/deepseek-whale-white.png" />
  <img src="app/assets/images/deepseek-whale.png" width="96" alt="DSH Remote 鲸鱼图标" />
</picture>

DSH Remote 是 DeepSeek Harness 的 Android 客户端。手机可通过局域网或内置 WireGuard 私网连接电脑上的 DSH，查看项目与会话、继续对话、处理工具审批，并在 Windows 电脑上使用远程控制。

[![npm](https://img.shields.io/npm/v/dsh-remote-harness?logo=npm&color=CB3837)](https://www.npmjs.com/package/dsh-remote-harness)
[![Android](https://img.shields.io/badge/Android-8.0%2B-3DDC84?logo=android&logoColor=white)](https://github.com/shanchuann/dsh-remote/releases/latest)
[![Protocol](https://img.shields.io/badge/protocol-v1-4D6BFE)](docs/protocol.md)
[![License](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

</div>

## 界面示例

以下六张截图来自 Android 实机，分别展示连接、项目、对话、远程控制、设置，以及对话生成与排队输入状态。截图中的项目名称、路径、会话内容、地址与设备状态均为使用示例。

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/connect.jpg" width="230" alt="连接页：DSH Remote 标识、Host 地址、配对码、设备名称、连接与扫描二维码按钮" /></td>
    <td width="33%"><img src="docs/screenshots/projects.jpg" width="230" alt="项目页：显示已连接的主机、24 个项目与 125 个对话，以及项目卡片列表" /></td>
    <td width="33%"><img src="docs/screenshots/chat.jpg" width="230" alt="对话页：会话标题与工作目录、子智能体菜单、消息内容、任务进度、输入框与本地语音入口" /></td>
  </tr>
  <tr>
    <td align="center">连接与配对</td>
    <td align="center">项目与会话</td>
    <td align="center">对话与任务进度</td>
  </tr>
  <tr>
    <td width="33%"><img src="docs/screenshots/remote-control.jpg" width="230" alt="远程控制页：模式与显示器菜单、Windows 桌面预览、点击状态、手机输入法、提醒设置与刷新按钮、按住说话" /></td>
    <td width="33%"><img src="docs/screenshots/settings.jpg" width="230" alt="设置页：连接状态与刷新、远程访问、本地语音模型与 Host 信息" /></td>
    <td width="33%"><img src="docs/screenshots/chat-running.jpg" width="230" alt="对话生成中：展开的思考过程、会话中的示例图片、排队输入占位与停止按钮" /></td>
  </tr>
  <tr>
    <td align="center">远程控制</td>
    <td align="center">设置与连接状态</td>
    <td align="center">对话生成与排队输入</td>
  </tr>
</table>

设置页截图采集自 Android 0.1.33。0.1.34 起，该页远程访问卡片已更名为「远程访问（内置 WireGuard）」，状态与按钮文案为「内置 VPN 已连接」「断开内置 VPN」；其余界面与当前版本一致。

「对话生成与排队输入」截图展示生成过程中的思考过程、底部生成状态、排队消息输入占位与停止按钮；消息中嵌入的图片为用户提交的示例对话内容。

各页面的操作说明见[界面示例](docs/screenshots.md)。

## 功能概览

DSH Remote 由 [Host 插件](plugin/)和 [Android App](app/)组成。Host 插件运行在 DSH 进程内，通过 DSH 提供的会话、模型、工作区与文件服务获取数据，并经 HTTP/JSON 和 SSE 向手机提供接口。App 使用 React Native 与 Expo 构建，界面基于 beUI Native 组件。

### 项目与会话

项目页按电脑上的工作目录组织会话。顶部状态栏显示当前连接的 Host 名称与连接状态，并提供设置入口；项目卡片列出文件夹名称、本地路径与对话数量。进入项目后可查看该项目下的主会话，也可新建会话。

对话页顶部显示当前会话标题、工作目录、子智能体切换入口与更多操作。消息区域展示历史消息、流式回复、思考过程、工具执行结果、任务进度、文件改动与交付图片。运行期间可以展开任务面板、回到最新消息或停止当前生成；断线恢复后会重新同步当前会话，「深度求索中」的用时与 Host 的真实回合起始时间保持同步，不会因重连重置。

输入区支持文字、图片与本地语音。运行中发送的消息默认进入等待队列，可在输入框上方的 Queue Dock 中逐条编辑、删除或引导当前轮次；存在多条排队消息时可折叠显示。软件键盘展开时，输入区保持在键盘上方。

### 远程控制

在项目页左滑进入远程控制页。顶部菜单用于选择「触控」「滚动」或「仅查看」模式，并切换所控制的显示器。控制画面采用双缓冲刷新，Host 插件更新或重连后会自动刷新能力信息；Host 0.1.27+ 会实时回传电脑指针位置（预览中只显示鼠标箭头），并将抓屏与输入拆分到独立工作进程；0.1.28+ 抓屏使用 1280px/JPEG 60 和更快的缩放，App 缩短帧间隔，让点击和键盘输入不再等待抓屏，画面也更流畅。

触控模式下，点按预览发送鼠标左键，长按发送右键，按住拖动可拖拽窗口或选择文字。滚动模式下，在预览上上下滑动可发送滚轮事件。仅查看模式不发送点击、拖动或键盘输入。

顶部工具栏提供自定义键盘、刷新画面（循环箭头图标，立即重新抓取一帧）、重新检测显示器与设置。自定义键盘采用数字行、QWERTY 字母区与 Tab、中/英、Shift、退格、Fn、Ctrl、Win、Alt、空格、方向键和 Enter，并支持 Shift 符号及 Ctrl/Alt/Win 组合键；中/英可切换到手机系统输入法输入中文。键盘展开后，下方空白区域作为触摸板：单指滑动移动电脑鼠标，点按左键，双指滑动发送滚轮，双指轻点右键。

画面下方的工具栏在两侧分组：左侧为全屏与粘贴剪贴板，右侧为电脑静音与远程快捷菜单（复制、粘贴、撤销、全选、切换窗口、显示桌面）。全屏预览进入后手机会旋转为横屏，不再显示底部操作提示，操作收进右上角可收起为圆形、展开为胶囊的悬浮按钮（退出、静音、粘贴剪贴板），退出或系统返回恢复竖屏；「需要我时提醒」位于模式菜单和快捷菜单中。「按住说话」在手机本地完成语音识别，松手后可编辑转写文本并发送到电脑当前焦点窗口，上滑取消录音。

未输入时页面中央展示来自 DSH 新对话界面的鲸鱼像素动画（官方 137 帧素材，2 倍分辨率图集）；播放结束回到空白，点按后从第 0 帧重播；键盘展开后同一动画作为触摸板背景。远程键盘按键、触摸板点按、画面点按与项目卡片提供按压缩放、触感、指尖光斑、扩散波纹与展开渐入，并遵循系统减少动态效果设置。远程控制需要 Host 插件 0.1.27 或更高版本。

### 连接与加密

Host 插件支持局域网直连与内置 WireGuard 远程访问。首次配对需让手机与电脑处于同一局域网，扫描二维码或输入 Host 地址与六位配对码。配对后，App 为设备保存独立 token；撤销设备后，该设备的 token 与 WireGuard peer 会一并失效。

异地访问通过 App 内置的 WireGuard 模块建立，不需要额外安装 VPN 应用。App 在手机本机生成密钥，仅向 Host 上传公钥；连接后使用独立私网地址访问电脑，不接管手机其他上网流量。

## 安装与连接

### 安装 Host 插件

在 DSH 桌面端打开「插件 → 添加插件 → 安装第三方插件」，输入 `dsh-remote-harness` 并使用 npm 官方源安装。启用后，可在「设置 → 远程控制」查看连接地址、二维码、配对码与已配对设备，也可在电脑浏览器访问 <http://127.0.0.1:8790/pair>。

通过 npm 包名安装后，DSH 插件页可以检测后续版本并提供更新入口。以本地 `.tgz`、`file:` 或脚本复制方式安装的插件不参与该更新检测。安装前可核对 npm 官方源上的版本：

```bash
npm view dsh-remote-harness version --registry https://registry.npmjs.org/
```

如需从本地打包，可在仓库根目录执行：

```bash
npm pack ./plugin --pack-destination ./dist
```

Electron 管理的 `desktop` profile 应通过桌面插件页安装，`dsh plugin --profile desktop add ...` 无法修改该 profile。支持热加载时，插件安装或更新后会自动生效；否则按 DSH 提示重启。发布流程与安装来源迁移见 [npm 发布说明](docs/publishing-npm.md)。

内置 WireGuard 动态配置自 Host 插件 0.1.20 起提供，要求 Windows 电脑已安装官方 WireGuard for Windows，并在 Host 插件中配置 `vpnControlUrl` 与可选的 `vpnEnrollToken`。

### 安装 Android App

当前 Android 版本为 [0.1.37](https://github.com/shanchuann/dsh-remote/releases/tag/android-v0.1.37)。安装包与 SHA-256 校验文件见 Release 附件；自行构建请参考 [Android 构建说明](docs/build-android.md)。

已配对设备启动时会先恢复已保存的内置 WireGuard 隧道；当内置 VPN 已启用时，App 会自动优先使用该 Host 的私网地址，并在旧的局域网连接失效时自动切换、重试，后台恢复成功后自动进入项目页。恢复期间可选择取消并返回连接页；恢复失败后可重试或返回连接，重试沿用原有配对信息。设置页显示的 Host 信息与插件版本来自电脑端实际运行状态。

### 局域网连接

1. 将手机与电脑接入同一局域网，并确认电脑防火墙允许访问 TCP 8790。
2. 在 App 中扫描电脑配对页的二维码，或输入 `http://<电脑局域网 IP>:8790` 与当前六位配对码。
3. 连接成功后，即可在项目页选择项目与会话。

### 内置 WireGuard 远程访问

1. 先在同一局域网完成配对。手机与电脑接入同一 Wi-Fi，按局域网连接步骤扫码，或输入 `http://<电脑局域网 IP>:8790` 与配对码。
2. 确认电脑已安装官方 WireGuard for Windows，Host 插件已配置 `vpnControlUrl` 与控制面连接。设置页的「远程访问（内置 WireGuard）」会显示是否已启用。Windows 首次安装 Host 隧道时可能弹出一次管理员授权。控制面部署见 [vpn-server/README.md](vpn-server/README.md)。
3. 在手机打开「设置 → 远程访问（内置 WireGuard）」，点击「连接内置 VPN」，并按 Android 系统提示允许 VPN 授权。连接成功后，App 会自动切换到 `http://<电脑私网地址>:8790`。
4. 异地使用时保持内置 VPN 连接即可。配对、对话、审批与远程控制均经 WireGuard 私网传输，不接管普通上网流量，也不需要在电脑或手机上另行安装其他 VPN 客户端。

完整部署、旧配置迁移与连接排查见[远程访问说明](docs/remote-access.md)。

## 本地语音输入

在「设置 → 本地语音输入」下载并校验约 241 MB 的 SenseVoice 模型。模型就绪后，点击对话输入框的麦克风开始录音，识别结果会填入草稿，确认后再发送。设置页同时提供自动、普通话、粤语、英语、日语与韩语识别语言选项。

语音识别使用 SenseVoiceSmall INT8、Silero VAD 与 sherpa-onnx，在手机 CPU 上运行，录音不上传。单次录音最长 90 秒；离开应用或切换会话时，当前录音会被取消。

## 架构与协议

```mermaid
flowchart LR
    DSH[DeepSeek Harness] -->|进程内宿主服务| HOST[Host 插件]
    HOST <-->|局域网 / 内置 WireGuard 私网 · HTTP/JSON + SSE| APP[Android App]
```

Host 插件使用 Node.js 内置模块与随包提供的二维码编码器，无第三方运行时 npm 依赖。局域网直连使用 HTTP；异地访问由自建 `vpn-server/` 控制面与内置 WireGuard 私网提供，App 内置 Android WireGuard 隧道，Windows Host 使用官方 WireGuard 隧道服务。

协议 v1 覆盖配对、设备、项目与会话、消息、模型、审批、远程屏幕与 WireGuard peer 接口。完整字段、事件与错误码见[协议文档](docs/protocol.md)，模块划分见[系统架构](docs/architecture.md)与 [App 架构](docs/app-architecture.md)。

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

原生语音依赖由 `npm --prefix app run voice:prepare` 下载并校验。APK 构建流程、Windows 环境问题与签名说明见 [Android 构建说明](docs/build-android.md)。

[验证记录索引](docs/verification/README.md)按日期记录检查对象、版本与结果。界面示例用于说明操作；历史报告仅适用于其标明的版本与检查范围。

```text
dsh-remote/
├── plugin/       Host 插件、桌面设置页、安装脚本与测试（含动态 WireGuard 客户端）
├── vpn-server/   动态 WireGuard 控制面（peer 管理 API、systemd 示例与测试）
├── app/          Android App、协议客户端、本地语音与内置 WireGuard 模块
├── docs/         架构、协议、构建、界面示例与验证记录
├── tools/        构建、资源处理与独立协议验证工具
└── dist/         本地构建产物，公开安装包通过 Releases 分发
```

## 访问控制与限制

插件默认监听 `0.0.0.0:8790`。配对码有效期为十分钟，成功配对后轮换，连续失败会锁定；Host 侧仅保存设备 token 的 SHA-256 摘要，可逐台撤销。配对页面仅允许本机访问。

局域网 HTTP 适用于可信网络，异地流量通过内置 WireGuard 私网加密传输。请勿将 8790 端口直接映射到公网。插件运行在 DSH 进程内，安装来源应可信。内置 WireGuard 目前要求 Windows Host、官方 WireGuard for Windows、Host 插件配置控制面地址；首次安装 Host 隧道会触发一次管理员 UAC。

手机端尚未提供 `ask_user_question` 回答面板、会话搜索与重命名/归档、系统推送通知、完整文件编辑与 Git 操作。自动化配置与插件管理仍在桌面端完成。App 内文件下载上限为 32 MiB；超过该大小的文件可通过 Release、局域网共享或数据线传输到手机。完整对照见[移动端与 PC DSH 功能对照](docs/mobile-parity.md)，电脑实时窗口的后续规划见[方案文档](docs/realtime-window-plan.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [界面示例](docs/screenshots.md) | 主要页面截图与操作说明 |
| [远程访问](docs/remote-access.md) | 内置 WireGuard 部署、旧配置迁移与连接排查 |
| [npm 发布](docs/publishing-npm.md) | 发布流程、认证与 DSH 插件页更新 |
| [系统架构](docs/architecture.md) | Host 桥接、网络服务与访问控制 |
| [App 架构](docs/app-architecture.md) | 客户端模块与状态管理 |
| [协议 v1](docs/protocol.md) | HTTP 接口、SSE 事件与抓包记录 |
| [Android 构建](docs/build-android.md) | 环境、构建命令与本机问题记录 |
| [移动端与 PC DSH 对照](docs/mobile-parity.md) | 已实现功能、缺口与优先级建议 |
| [电脑实时窗口方案](docs/realtime-window-plan.md) | 手机查看电脑屏幕的目标、协议与阶段规划 |
| [验证记录](docs/verification/README.md) | 各版本的检查范围与证据 |

## 许可证

[MIT](LICENSE) © shanchuann。DSH Remote 是社区项目，非 DeepSeek 官方产品。DeepSeek 图标与文字标识来自仓库内的品牌资源。
