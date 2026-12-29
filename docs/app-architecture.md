# Android App 架构

App 使用 Expo SDK 58、React Native 0.88、TypeScript 和 Expo Router。界面由 beUI Native 组件及聊天组件构成，通过 HTTP/JSON 和 SSE 访问 Host 插件。界面示例见[页面说明](screenshots.md)，通信字段见[协议 v1](protocol.md)。

## 模块划分

| 模块 | 职责 |
|---|---|
| `src/app/` | 连接、项目与会话列表、对话、远程屏幕、设置等路由页面 |
| `src/lib/client.ts` | HTTP 请求、认证、SSE 连接与事件分发（含屏幕列表/帧读取） |
| `src/lib/store.ts` | 连接生命周期、项目与会话状态、快照和增量事件、审批与模型操作 |
| `src/lib/pairing.ts` | Host 地址校验、二维码负载解析及配对信息 |
| `src/lib/types.ts` | HTTP 响应、SSE 载荷和功能能力声明 |
| `src/lib/transcript.ts` | 将会话事件与流式片段转换为界面渲染项 |
| `src/lib/voice.ts` | 本地语音模型状态、识别流程和语言选择 |
| `src/lib/wireguard.ts` | 内置 Android WireGuard 隧道状态、设备密钥 SecureStore、私网配置与恢复 |
| `src/lib/wireguard-config.ts` | 纯函数：校验 Host 下发的 WireGuard peer 配置、生成 wg-quick 文本和私网 Host URL |
| `modules/dsh-wireguard/` | Android 内置 `VpnService` + 官方 WireGuard tunnel：密钥生成、系统授权、连接/断开和状态事件 |
| `src/lib/running-status.ts` | 鲸鱼思考状态的文案与整秒用时格式；从事件/回合投影解析 Host 起始时间 |
| `src/components/chat/` | 消息、工具结果、任务面板、文件预览、输入与模型选择 |
| `src/components/morphing-modal/` | 从 beUI Native 引入的 MorphingModal，增加顶部锚点用于审批弹窗 |
| `src/components/common/` | 图标、连接状态及通用界面组件 |
| `modules/dsh-voice/` | Android 本地语音与原生交互模块 |


## 数据流

```mermaid
flowchart TD
    HOST[Host 插件] <-->|HTTP/JSON + SSE| CLIENT[RemoteClient]
    CLIENT --> STORE[zustand store]
    STORE --> PROJECTION[会话事件投影]
    PROJECTION --> UI[页面与聊天组件]
    UI -->|用户操作| STORE
    STORE -->|请求| CLIENT
```

`RemoteClient` 负责传输和事件分发，`useRemoteStore` 负责应用状态与连接生命周期。聊天组件从事件投影读取消息、工具调用和任务状态，页面不直接拼接协议请求。

## 连接与持久化

App 支持手动填写 Host 地址或扫描二维码。首次配对使用局域网地址；异地访问通过设置页的「远程访问（内置 WireGuard）」一键建立内置 VPN。二维码的旧备用地址字段仅作兼容，当前远程方案与界面文案均以内置 WireGuard 为准。网络配置及排查见[远程访问](remote-access.md)。

设备 token 保存在 SecureStore，地址、备用地址与设备显示信息保存在本地持久化存储中。App 启动时恢复已保存的连接，先尝试主地址，网络错误或超时后再尝试备用地址；恢复过程可取消，取消后的迟到响应会被忽略。SSE 保活期间切换到后台或短暂空闲不触发重连；客户端空闲看门狗固定 60s，只有连续一分钟没收到任何数据（含 15s 心跳）才丢弃连接并退避重连。回到前台时若 SSE 仍存活，`resume()` 复用会话订阅，只轻量刷新一次 Host 属性以更新能力位，不重新打开会话或重置快照；只有流已断开才立即 `connectEvents()`，打开后保留当前事件并重新 `open` 同步快照。SSE `open` 同样刷新 Host 能力，电脑端插件热更新后无需重启 App。SSE hello 的 serverTime 记录 Host 与设备时钟差，用于同步运行用时。内置 VPN 激活时，`connection-routes` 发布当前 Host 的私网路由，启动/前台/断线恢复均优先尝试该地址；仍停留在旧局域网地址的连接会自动切到私网地址并重试，后台恢复成功后失败页自动进入项目页。

认证失效时应进入重新配对流程。切换 Host 或会话后，旧订阅和迟到的响应不能覆盖当前页面状态。

最近查看的对话在内存中保留最多 4 份渲染状态（事件、运行状态、队列、审批、草稿消息等）；离开会话时仅关闭 Host 订阅并写入缓存，重新进入同一会话先用缓存立即显示，再后台拉取 `getSession` 并 `open` 刷新快照。Host 移除会话或断开连接时清除对应缓存，避免陈旧内容。

### 内置 WireGuard 动态连接

1. Host 插件配置 `vpnControlUrl`（以及可选的 `vpnEnrollToken`）后，自动向控制面注册 Host 公钥并取得独立 `/28` 和 Host peer；Windows 上首次通过一次 UAC 自动安装 `WireGuardTunnel$dshwg` 服务，旧版按需手动配置的隧道不受影响。
2. 手机在「设置 → 远程访问（内置 WireGuard）」点「连接内置 VPN」：原生模块在设备内生成 X25519 密钥对，私钥存入 SecureStore；`POST /v1/vpn/peers` 只上传公钥，Host 调用控制面为该 `deviceId` 分配独立 `/32`。
3. JS 用 Host 返回的 endpoint、服务器公钥、allowedIps 和本机私钥生成 wg-quick 文本，调用内置模块；首次由 Android 系统弹出一次 `VpnService` 授权。连接成功后客户端切到 `http://<hostAddress>:<原端口>`（原局域网地址保存为备用）。
4. App 冷启动恢复连接前会尝试恢复已保存的 VPN（系统授权仍在时无需再次弹窗）。断开/重新配对会断开内置隧道并清理该 Host 的密钥与配置。
5. `capabilities.wireguard` 只表示 Host 已配置动态 WireGuard；旧 Host、非 Android 构建或非 Windows Host 不显示可用连接按钮。

## 会话与事件

打开会话后，Host 发送快照及后续事件：

- 快照替换当前事件集，同时恢复标题、模型、任务和流式状态。
- 增量事件按序列号去重后追加，历史分页使用服务端返回的边界。
- 流式文本显示为临时回复，收到最终消息后与持久化记录合并。
- 发送消息时显示带请求标识的本地待确认项，收到宿主确认后去重。

「深度求索中」的起点由 Host `turn/start.time` 提供。快照只含最近消息，长回合的 `turn/start` 不在窗口内时，store 从 `turnOutline` 取当前未完成回合的 `seq`，请求一条 `beforeSeq` 边界页并保留时间戳；实时事件、重连快照与缓存切换沿用同一回合计时，过期查询不能覆盖新回合。

`transcript.ts` 负责事件投影，应保持可独立测试。用户消息、助手回复、工具调用与结果按各自标识关联，内部注入消息按来源过滤。文件改动依据宿主保存的快照展示，不能用当前文件内容代替缺失的历史快照。

## 输入与本地语音

对话输入支持文字、图片和语音转文字。语音模型由用户在设置中下载并校验，通过 sherpa-onnx 在 Android 本地运行，识别结果先写入草稿，由用户确认后发送。语音模型区域始终只有一个主操作按钮（下载模型 / 取消下载 / 删除模型）；首次下载用 beUI 弹窗确认模型、量化、语言、来源、大小与校验说明，完成后才可删除。

运行中发送默认 `mode: "queue"`。Host 通过 `observeState` 实时下发 `session.state.queue`（`queued` / `steering`）；输入框上方 Queue Dock 显示排队行，右侧有编辑、删除、引导图标按钮——编辑仅允许纯文本队列项，删除调用 queue remove 并乐观移除，引导调用 queue steer 把该条插入当前轮。收到与 prompt 相同 `requestId` 的队列项后，乐观气泡交给 Queue Dock，避免重复。运行中有草稿时右下角由停止变为发送，清空后恢复停止。模型运行状态固定在 Queue Dock 之上、随队列高度上移。

键盘出现时，输入区保持在键盘上方。输入区始终预留底部安全区，KeyboardAvoider 从键盘高度中扣除同一安全区，键盘收起时一步下降到最终位置，不再先落到底部再因安全区跳回。任务面板高度随任务内容自适应，不使用内部滚动；输入时可收起为摘要，键盘关闭后恢复。输入菜单的位置依赖输入区完成布局后的实际边界，相关记录见[菜单定位验证](verification/menu-anchor-2026-11-13.md)。

## 远程屏幕

项目页监听水平左滑手势（`activeOffsetX([-28, 999])`，仅连接 Host 时启用），进入 `/remote-display`。远程控制页参考 Sharkode 实机界面：顶部为「远程控制」标题与自定义键盘、刷新（循环箭头，立即重抓一帧）、重新检测、设置图标；下方左侧模式菜单（触控 / 滚动 / 仅查看）与右侧显示器菜单；中间为 16:9 实时画面；其下是最近动作/错误或显示器信息的状态行，以及分列两侧的工具栏（左侧：键盘展开时出现收起键盘按钮、全屏、粘贴剪贴板文字；右侧：电脑静音、远程快捷动作菜单；不保留中间拖拽条）；下半区根据输入状态切换为「鲸鱼像素动画 + 黑色按住说话条」或「RemoteKeyboard 自定义键盘 + RemoteTouchpad 触摸板」。

全屏按钮会先将手机锁定为横屏沉浸预览：隐藏状态栏、其余界面与底部提示，只保留按安全区和显示器比例适配的画面；右上角悬浮操作胶囊可收起成圆形、展开成胶囊（退出全屏、静音、粘贴剪贴板），收起时隐藏按钮不接收触控/无障碍焦点；Android 返回键先退出全屏，胶囊退出按钮、系统返回或页面失焦都会恢复竖屏；剪贴板按钮读取手机剪贴板文字并用 `/type` 发送到电脑（最多 2000 字符）；静音按钮发送 `volume-mute`；快捷动作菜单提供复制、粘贴、撤销、全选、切换窗口、显示桌面等修饰键组合。所有操作均在状态行显示结果或错误。

未展开键盘时，空白区展示用 DSH 官方 `home-whale` 137 帧 `breach-atlas` 生成的像素鲸鱼动画：素材经离线点阵渲染为 2 倍分辨率 RGBA 图集（384×216/帧，10 列×14 行）；`PixelWhale` 用 Reanimated 在 5.7 秒内从第 0 帧播放到透明末帧 136 后停住，播放结束回到空白，点按从第 0 帧重播，进入远程页时自动播放一次。展开键盘时，同一动画以较低透明度作为触摸板的背景。

`useIsFocused` 控制刷新轮询：上一帧加载完成后约 32ms 拉下一帧（加载失败时退避 700ms），5s 无响应自动重试，超时/失败保留旧帧；双槽各自保留 URI，仅隐藏槽指向下一帧，`Image` 设置 `fadeDuration={0}` 后加载完成即时切换，不淡入、不闪黑、不清空当前帧。进入页面/回到前台/SSE `open` 时调用 `refreshHost()`，在 Host 插件热更新或重启后无需重开 App 即获得新能力位；页面也总是先刷新 Host 再拉 `GET /v1/screens`。

触控模式用一个全屏 `Pressable` 覆盖预览：`onPress` 映射并 `POST /click` 左键；500ms `onLongPress` 发送右键；移动超过 10dp 即进入拖动并在画面上绘制选区，松手时 `POST /drag`（Host 端按下→12 步插值移动→释放）。滚动模式下滑动以 34px/格累计，转换为 120 的整数倍 `deltaY`，调用 `POST /scroll`，Host 用 `MOUSEEVENTF_WHEEL` 发送滚轮。仅查看模式不挂手势层、不发送输入。Host 插件 0.1.24 新增 `screenPointer` 能力、`/drag`、`/scroll` 及对应测试。

`RemoteKeyboard` 按参考图提供数字行 1–0、q–p、a–;、z–. 加 Shift/Bksp，以及 Fn/Ctrl/Win/Alt/Space/←/→/Enter；Shift 切换字母大写与数字/标点符号，Fn 将数字行切换为 F1–F10，Ctrl/Win/Alt 与 Shift 是可一次性消费的粘滞修饰键，随后按键通过 Host `/key` 的 `modifiers` 发送组合键；普通文字在 45ms 内合并为一次 `/type`，输入与组合键按 Promise 队列顺序执行。中/英键切换到系统输入法文本框，提交后返回键盘。

`RemoteTouchpad` 位于键盘下方，单指滑动按约 1.45 倍灵敏度累计为相对位移 `/move`，点按 `/button left`，双指滑动按 16px 一格换算滚轮 `/wheel`，双指轻点 `/button right`；移动请求合并到同一时刻一帧以避免 HTTP 队列膨胀。触摸板使用 `onStartShouldSetResponder`/`onResponderMove` 捕获手势，展开键盘时外层 ScrollView 禁止滚动。

远程键盘按键与项目卡片使用共享 `SPRING_PRESS` 做按压缩放，键盘按键、触摸板点按与项目卡片带触感反馈；键盘展开渐入，触摸板显示跟随手指的光斑，预览点按显示扩散消退的 `TapRipple`；这些动效统一使用 `ReduceMotion.System`。预览在连接且前台时每约 140ms 通过 `GET /v1/screens/:id/cursor` 更新纯鼠标箭头指针（无外圈圆环，坐标不变不触发重渲染），点击/拖动/滚轮时立即定位到操作点；Host 插件 0.1.27 将抓屏与输入拆分为两个预热的持久 PowerShell 工作进程。

语音与提醒功能保留：黑色「按住说话」条复用本地语音模块 `startVoice()`/`stopVoice()`，上滑 56dp 取消，转写结果在可编辑气泡中核对后调用 `/type` 发送；离开前台、切换模式或卸载会取消录音。「需要我时提醒」位于模式菜单与快捷操作菜单，打开三开关抽屉（本轮回复完成 / 需要审批或确认 / 需要补充信息），本地持久化；远程控制页前台检测任务结束或新增审批时在顶部显示提醒并触感提示。

Host 端抓屏与输入各使用一个在服务构造时预热的持久 PowerShell 工作进程（0.1.27+），抓屏与输入互不阻塞；0.1.27+ 新增 `GET /v1/screens/:id/cursor` 返回所选显示器的指针局部坐标。工作进程在加载 WinForms 前设置 Per-Monitor DPI Awareness v2；`Graphics.CopyFromScreen` 按各显示器物理边界抓取，最长边 ≤1280px、JPEG 质量 60、双线性缩放（0.1.28+）、不落盘。点击/拖动/滚动用 `SetCursorPos` + `mouse_event` 发到对应显示器局部像素；键盘用 `SendInput(KEYEVENTF_UNICODE)` 与 `keybd_event`。屏幕帧与动作均不落盘，插件卸载时释放工作进程；桌面锁定或抓取失败返回 `stream-unavailable`。

队列 Dock 的多个排队项按 PC 交互折叠/展开：单个排队项直接显示一行；多个时显示「N 条排队消息」折叠条与上下箭头，展开后逐行显示，编辑期间禁止折叠。排队项内容单行显示、尾部省略；编辑、删除与引导使用与 PC 一致的图标。队列 Dock 比输入框窄并在视觉上贴合输入框上边缘；消息列表底部随 footer 高度收缩，确保排队条增长时内容整体上推，不被覆盖。

## 界面约定

页面随系统切换浅色和深色主题，颜色使用主题 token。交互组件需处理系统安全区、软键盘、长文本及工具输出折叠。较长的消息列表、任务列表和文件内容分别管理滚动边界，避免输入区遮挡内容。

主页/对话滚动区的上下边缘使用 `BlurFadeEdge`（MaskedView 遮罩的真实模糊 + 页面色渐变），避免硬边裁切。模型运行状态使用 DSH Desktop 同款鲸鱼尾巴序列帧（60 帧、50ms，由 `running-whale@2x.png` 压成 alpha sprite sheet，在 Reanimated UI 线程位移），配「深度求索中，用时 N秒 ···」与整秒计时；工具执行仍保留九个点，用于区分「模型在工作」与「工具在运行」。计时与鲸鱼状态为 memo 叶子组件，秒级更新不触发消息列表重算。

`QueueDock` 在 App 侧通过 `normalizeQueue` 过滤 `context` 注入并对齐 `requestId`；`MessageList` 的 `renderItem` / `keyExtractor` 已稳定引用，`Composer`、`ChatHeader`、`TaskPanel` 使用 `memo`，会话页回调用 `useCallback` 固定，流式 token 到达时不重复渲染输入框、头部与任务面板。审批待确认时，`ApprovalSheet` 以 BeUI `MorphingModal` 顶部弹出，直接「拒绝 / 允许一次」；当前协议只支持一次性决定，未虚报 PC 的持久化授权。

模型选择、工具审批和会话操作由 store 调用客户端完成。功能是否可用应参考 Host 的能力声明，不能仅依据 App 版本判断。

## 开发检查

在仓库根目录运行：

```bash
npm --prefix app ci
npm --prefix app run typecheck
npm --prefix app run lint
npm --prefix app test
```

依赖安装需与当前 Expo SDK 兼容；涉及原生配置时，更新 `app.json`、Expo 配置插件或本地原生模块，再重新生成 Android 工程。不要仅修改生成目录作为持久修复。

APK 构建和原生语音依赖准备见 [Android 构建说明](build-android.md)。验证时需区分静态检查、隔离宿主测试、模拟器检查和实机结果，分别记录版本及检查范围。
