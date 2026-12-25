# 远程控制完整验证（2026-12-25）

## 实现的技术栈

- **App**：Expo SDK 58 / React Native 0.88 + Hermes，Expo Router 文件路由，beUI 组件与 Uniwind/Tailwind token，Zustand store。与电脑之间用 REST + SSE：REST 拉 Host 描述/显示器/JPEG 帧并发送输入动作；SSE 维持会话与全局事件（任务开始/结束、审批）。
- **Host 插件**：DSH Desktop 的 Node 插件（`dsh-remote-harness`），HTTP 服务在电脑本机监听 8790，经局域网/Tailscale/WireGuard 供手机访问。
- **Windows 桌面采集与输入**：Host 启动一个持久 PowerShell STA 工作进程（stdin/stdout 行协议）。采集由 WinForms `Screen.AllScreens` 枚举显示器、`Graphics.CopyFromScreen` 拷贝屏幕、`System.Drawing` 缩放到最长边 ≤1600px 并编码 JPEG（质量 68）；输入由 P/Invoke `SetCursorPos`、`mouse_event`、`SendInput(KEYEVENTF_UNICODE)`、`keybd_event` 注入鼠标/键盘。工作进程加载 WinForms 前调用 `SetProcessDpiAwarenessContext(PER_MONITOR_AWARE_V2)`，多显示器/混合缩放按物理边界坐标。
- **传输**：JPEG 以 `GET /v1/screens/:id/frame?seq=n` 返回；点击/拖动/滚动/键盘为独立短 POST，延迟与画面刷新解耦。

## 两个问题的根因

### 1. 画面一直闪

- 早期每次刷新清空非活动图片槽的 `source`，使 Android 反复销毁/重载；同时 React Native Android `Image` 默认 `fadeDuration=300ms`，在 `onLoad` 立即切可见时原生淡入尚未完成，于是每帧从透明淡入看起来像整屏闪烁。
- 修复：两个槽各自保留上一帧 URI，只把隐藏槽指向下一帧；加载完成后瞬间切换可见槽；全部 `Image` 设置 `fadeDuration={0}`；当前槽永不清空。上一帧加载完约 220ms 后拉下一帧，5s 超时重试，失焦暂停轮询；Host 服务构造时预热持久 PowerShell 工作进程，减少首帧等待。
- 实测：Android 模拟器 0.1.33 + Host 0.1.24 连续 14 次截图，预览区灰度均值全部 238.10，最大-最小 **0.001**，无暗帧/透明帧；14 张内容哈希均不同，说明画面在刷新且稳定。

### 2. 触控没有反应

- App 只在旧 `host.capabilities.screenInput === true` 时挂载触控手势层；但此前 `resume()` 在 SSE 仍存活时直接返回，SSE `open`/重连也只刷新会话列表，从不刷新 Host 描述。电脑端插件热更新/重启后，手机仍保留旧 `capabilities` 快照（缺少 `screenInput`/`screenKeyboard`/`screenPointer`），于是预览没有手势层，或按钮因能力位为 false 被禁用，看起来就是点不动。
- 修复：SSE `open`、重连、App 回前台以及远程控制页聚焦时都重新 `GET /v1/host` 并更新 store；远程页先刷新 Host 再拉显示器。手势层不再仅由能力位决定是否挂载，总是尝试向当前 Host 发送动作，旧版/失败时在预览下方状态行显示明确错误。
- 实测：模拟器 App 已连接并显示旧 0.1.23 能力警告；电脑端 npm 热更新 Host 到 0.1.24 后，**无需重启 App 或重新配对**，警告自动消失，画面与操作继续工作。

## 界面与全部控件

- 顶部：正常字重「远程控制」+ 刷新画面 / 重新检测显示器 / 设置；所有按钮有禁用态或状态反馈。
- 模式菜单：触控 / 滚动 / 仅查看（附说明），显示器菜单含主/副屏与分辨率。
- 预览卡：16:9 双缓冲 JPEG；状态行紧邻预览显示最近成功动作或红色错误；工具行三枚带文字按钮：手机输入法、提醒设置、刷新画面。
- 触控模式：点按=左键；长按 500ms=右键；按住移动超过 10dp=拖动，画面实时显示选区，松手调用 Host `/drag`（按下→12 步插值移动→释放）。
- 滚动模式：上下滑动按每 34px 一格换算成 120 的整数倍滚轮增量，Host 用 `MOUSEEVENTF_WHEEL`（水平 `MOUSEEVENTF_HWHEEL`）逐格发送。
- 仅查看：不挂手势层、不发送输入，键盘/语音禁用并给出原因。
- 手机输入法：紧凑卡片文字输入 + 发送 + Tab/Esc/Enter/退格/方向键；键盘面板打开时不含多余空白。
- 语音：按住说话本地识别，上滑 56dp 取消，转写文字进入可编辑核对气泡，点箭头发送 `/type`。
- 提醒设置：底部抽屉三开关（本轮回复完成/需要审批或确认/需要补充信息），AsyncStorage 持久化；前台检测任务结束/新增审批显示顶部提醒并触感反馈。
- 内容自适应卡片，无 `flex-1` 空白拉伸；移除了重复无反馈的「回到底部」「触感开关」与装饰性拖拽条。

## Host 0.1.24 新增协议

- `capabilities.screenPointer`：Host 支持 `/drag`、`/scroll`。
- `POST /v1/screens/:id/drag` `{fromX,fromY,toX,toY,button?}` → `{dragged:true}`；12 步插值，finally 确保松开鼠标。
- `POST /v1/screens/:id/scroll` `{x,y,deltaY,deltaX?}` → `{scrolled:true}`；整数增量，|delta|≤12000，非零。
- 复用已有 `/click`（left/right/middle）、`/type`、`/key`、`/frame`；能力与坐标校验、鉴权测试已覆盖。

## 端到端验证（真实 Windows Host + Android 模拟器 release APK）

设备：`dsh-remote` AVD，1080×2400；安装 `dist/dsh-remote-0.1.33-release.apk`；通过 `10.0.2.2:8790` 临时配对到本机 Host 0.1.24；Host 屏幕临时 WinForms 目标记录真实 Win32 鼠标事件。

| 操作 | App 反馈 | Host 目标窗口实测 |
|---|---|---|
| 模拟器点按预览 (360,624) | `已点击 主显示器 · 610, 383` | MouseDown/MouseUp Left |
| 长按预览 (430,650) 850ms | `已右键点击 主显示器 · 746, 433` | 单独长按仅 MouseDown/MouseUp Right，无额外左键 |
| 预览滑动 (320,640)→(520,760) | `已拖动鼠标 · 533,414 → 914,643` | MouseDown Left → 12 条 MouseMove Left → MouseUp Left |
| 切换滚动模式后上滑 (500,800)→(500,550) | `已滚动电脑页面` | `MouseWheel -120` 多次 |
| 点击「刷新画面」 | `屏幕画面已刷新` | 下一帧快速加载，无黑屏 |
| 点击顶部重新检测 | `已检测到 2 个显示器` | `/v1/screens` 重新枚举 |
| 打开「手机输入法」 | 紧凑输入面板显示，Tab/Esc/Enter/退格/方向键 | `/type`、`/key` 已在 0.1.23 用真实 TextBox 验证；本版未改协议 |
| 打开「提醒设置」 | 三开关底部抽屉正常显示、可切换持久化 | 本地 AsyncStorage |
| Host 0.1.23→0.1.24 热更新 | 旧插件警告自动消失，`screenPointer` 可用，无需重启 App | 插件新版本返回全部能力位 |

自动化：App tsc/ESLint 通过、**179/179** 单测；Host **120/120** 测试；APK `verify-apk.mjs` **19/19 PASS**。

## 仍需真机确认

- 无实体 Android 手机连接，验证为 Android 模拟器；麦克风录音、触感强度与实际手机品牌手势冲突需真机体验确认。
- 「需要补充信息」提醒依赖 Host 上报 question 类型审批/事件；当前 DSH 协议主要上报工具审批，该开关已持久化，等待 Host 上报即可触发。
