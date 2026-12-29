# 移动端与 PC DSH 功能对照（2026-12-24）

对照对象：本机安装的 **DSH Desktop 0.3.0-rc.5**（`@deepseek-ai/dsh` 0.3.0-rc.5 及其 `dsh-client-ui-*` / `dsh-web-app` 包、`docs/user` 用户文档、`tool-catalog.zh.md`）与当前仓库的 **DSH Remote Android App**。

> 说明：这里只对照产品功能，不逐项抄录内部插件 API。PC 的「有」不等于手机必须照搬：手机优先保留「随时处理运行中的会话、审批与提醒」；密钥、插件安装、工作区管理和桌面调试工具留在电脑。

## 1. 本次补齐后已经对齐的能力

| 能力 | PC DSH 0.3 | 移动端现状 | 结论 |
|---|---|---|---|
| 项目 → 会话列表、创建会话 | 工作区/目录选择器、Session 列表、新建/重命名/归档 | 按项目/工作目录分组，支持展开、新建（已有 cwd/workspaceId）、下拉刷新 | 主流程已对齐；**目录浏览器、重命名、归档**未做，见 P1/P2 |
| 历史会话与长列表 | 分页历史、Turn 导航、跳转 | 分页加载更早历史、回到最新、轮次分隔、运行中状态；最近 4 个会话内存缓存，重进即时显示并后台同步 | 已对齐移动端所需部分 |
| 流式回复 / 思考 / 工具结果 | 流式文本、思考折叠、工具输入输出、工具组 | 流式 Markdown/代码块、思考折叠、工具输入输出、工具组、图片结果 | 已对齐 |
| 模型运行状态 | 鲸鱼尾巴动画 + 「深度求索中，用时 N秒 ···」+ shimmer | 同一鲸鱼尾巴序列帧、同一文案与整秒用时，固定在输入框上方、位于排队 Dock 之下并随高度上移；起始时间取自 Host `turn/start`，长回合快照不含该事件时按 `turnOutline` 序号补取边界页，并校正手机与电脑时钟差 | 已对齐；断线重连不重置用时 |
| 队列 / 插话 | 运行中可排队（queue）或插入当前轮（steer），PC 另有 Queue Dock 逐条编辑/删除/steer | **Queue Dock：Host 实时 queue 下发、单行省略预览、多个排队折叠/展开、PC 同款编辑/删除/引导图标、窄于输入框且贴合上沿；默认 queue，移除旧选择菜单** | 编辑/删除/引导与 PC 单条队列样式已对齐 |
| 工具审批 | 会话输入区接管为审批卡：等待提示、工具与理由、拒绝/允许一次 | **本次修复 DSH 0.3 的 `toolName` 与本地化 `displayReason`，并用 BeUI MorphingModal 在屏幕顶部弹出，直接「拒绝 / 允许一次」** | 一次性工具审批已对齐；PC 可选的「记住选择」没有对应协议能力 |
| 任务清单 / 团队任务 | Todo 列表、Agent Team、Task plan | 底部任务面板（收起/展开）、Team tasks | 已对齐可读部分 |
| 工作区改动与交付物 | diff、chips、deliverables 预览、文件预览 | 会话内 workspace changes/diff、deliverables、文本/图片附件预览 | 已对齐会话内只读能力；完整文件浏览器未做 |
| 消息操作 | 复制、赞/踩、重试、分支、引用、时间/用量 | 复制消息、赞/踩（Host 支持时）、分支会话、选区引用、时间与用量 | 基本对齐 |
| 图片附件 | 上传、粘贴、拖拽、多图 | 相册多选最多 4 张、≤5MB、图片发送与附件认证 URL | 移动端主场景已对齐；通用文件附件未做 |
| 子智能体 | 子智能体会话树、状态 | 头部「子智能体」入口 + 底部列表 + 可进入子会话 | 只读查看已对齐 |
| 分支 / Fork | Fork 已完成前缀到新会话 | 消息末尾「在新对话中分支」 | 已对齐 |
| 语音 | 实验性语音输入；TTS 朗读 | **手机本地 SenseVoiceSmall 离线听写**（模型确认弹窗、单一按钮、语言选择）；无朗读 | 输入有移动端本地优势；**朗读**未做（P2） |
| 连接与安全 | Web 登录、会话 cookie、权限 | 六位配对码、设备 token、逐设备撤销、局域网直连、内置动态 WireGuard 远程访问（每设备独立密钥 / `/32`，不导配置）、恢复可取消 | 移动端专用方案；动态 WireGuard 首版支持 Windows Host + Android |
| 设置与版本 | 通用设置、模型、账户、主题等 | 连接状态、Host 信息与版本、已配对设备、语音模型、远程访问（内置 WireGuard）、断开/重新配对 | 设备侧已对齐；模型/账户/插件设置在 PC |
| 远程屏幕查看与点击控制 | PC 上直接看本机屏幕；移动端支持通过 Host 实时查看、切换多显示器并点击控制 | **项目页左滑进入远程屏幕：设计稿同构 beUI 布局、模式/显示器菜单、双缓冲无闪烁画面、多屏 DPI 正确、点按屏幕发送鼠标左键、触控（点按左键/长按右键/拖动）、滚动（滑动发送滚轮）、自定义键盘（数字/QWERTY/修饰键/Fn/IME）、下方触摸板、DSH 鲸鱼像素动画、按住说话语音文字核对发送、需要我时提醒设置、实时电脑指针箭头（无外圈）、横屏沉浸全屏与可收起/展开的操作胶囊、两侧分组工具栏、按键/触摸板/卡片按压与触感反馈、错误重试** | Host 0.1.24+ 支持完整触控、键盘与触摸板；0.1.27+ 支持指针位置和抓屏/输入独立工作进程，0.1.28+ 抓屏降至 1280px/JPEG 60 并加快缩放（Windows Host）；旧 Host 仅查看 |
| 审批/问题历史 | 会话内回答结果 | 已决定的审批折叠进对话（ToolApproval 状态） | 已对齐 |

## 2. 部分实现 / 建议优先补齐（P1）

| 能力 | PC DSH 行为 | 移动端差距 | 建议 |
|---|---|---|---|
| `ask_user_question` 与计划审批 | 结构化问题、选项、自定义回答、多步、计划批准/继续规划 | `problemQuestions` 能力未开；没有回答面板 | **P1**：复用本次的顶部弹窗容器，新增 question/plan 资源；选项可点选，支持自定义文本与超时 |
| 审批可靠性 | 审批卡可在输入区接管、可记住选择、可被桌面端接管 | 手机超时（90s）后转交桌面；协议只有一次性 allow/reject；无本地提醒 | **P1**：后台本地通知告知待审批；推送需先做隐私和权限设计；可选记住选择要扩协议 |
| 会话搜索 | 搜索标题/内容、跳转定位 | 无搜索框、无全文检索 | **P1**：先做标题/项目名过滤（本地已载入数据），再评估 `/v1/search` 或宿主 session-query |
| 会话名称/归档/清理 | 重命名、归档、删除入口 | 只能显示 Host 返回标题，没有这些操作 | **P1/P2**：至少补重命名与归档（协议和 Host 已有能力时优先复用） |
| 通知与提醒 | Web 页面内提示、系统通知（视平台） | 无推送/本地通知，需要打开 App 才能看到审批 | **P1**：Android 前台服务/通知渠道仅通知“待审批/回复完成”，不带敏感正文预览 |
| 通用文件附件与插入引用 | 任意文件、拖拽、附件队列、`@` 引用 | 仅图片或读取消息里 Host 给的文件链接 | **P2**：文件选择、上传、引用和资源读取需要协议扩展与 Android SAF |

## 3. 可后续增加（P2）

| 能力 | PC DSH 0.3 | 移动端建议 |
|---|---|---|
| 命令 / 技能 / `@` 引用 | `dsh-commands`、skills、references、input-trigger、command palette | 输入框 `@` / `/` 补全，先只读技能目录；移动端键盘下成本较高 |
| Plan mode / Goal | 计划审批、目标面板、`exit_plan_mode` | 先支持只读计划/目标概览，批准流程并入问题弹窗 |
| 后台 Jobs / Schedule | jobs、schedule、定时任务、运行记录 | 只读列表、暂停/开启提醒；不把复杂的 cron 编辑搬上手机 |
| 用量 / 成本 | Token、turn usage、quota/stats、session stats | 消息底部已有用量；可增加会话级用量摘要 |
| 文件浏览器 / 终端 / 文档预览 | sidebar files、terminal、document preview、open-in-app | 只做只读文件预览与「在电脑打开」；终端输入留在 PC |
| 朗读 / 更多语音 | TTS 朗读、语音输入（实验性） | 可加 Android TTS 朗读当前回复；复用现有本地语音权限模型 |
| Agent Preset | 会话开始前选择 Preset / 模型 | 新建会话时选 host 暴露的 preset（需 `/v1/agent-presets` 或 host catalog 扩展） |
| 多窗口/多会话并行查看 | PC 可以切换多个 Session | 手机可先做最近会话快速切换与未读计数，不做无限 split view |

## 4. 不建议搬上手机（桌面专属）

| PC 能力 | 原因 |
|---|---|
| 插件管理 / 插件市场 / 安装脚本、MCP/connector 配置 | 会修改本机插件、执行脚本，安全面过大；手机只展示只读状态或跳转提示 |
| 模型提供商 / API Key / 网络代理 / 设置 | 凭据与系统代理属于桌面配置，不应经手机传输或展示 |
| 完整终端、文档编辑、Office 转换、浏览器自动化、电脑操作（computer use） | 依赖桌面软件与权限，手机作为观察/批准端更合适 |
| LiveShare 外部协作服务器、团队共享管理 | 需要额外服务与身份体系；移动端最多作为被分享的 reader |
| 全屏远程控制（键鼠注入） | 高风险，先做只读实时窗口；输入注入必须单独开启、逐次授权并审计 |

## 5. 路线图建议

1. **P1（影响日常使用，先做）**：问题/计划回答面板 → 待审批本地通知 → 会话重命名/归档/搜索。
2. **P2（增强）**：技能与命令补全、计划/目标只读面板、用量摘要、Android TTS、通用文件附件。
3. **P3（新体验）**：手机端电脑实时窗口，见 [手机端电脑实时窗口方案](realtime-window-plan.md)。先在局域网验证只读，再通过内置 WireGuard 私网用于异地。

## 6. 本次修改对应的移动端证据

- 运行状态：`app/src/components/loading-states/running-whale-status.tsx`、`app/src/components/chat/beautiful/thinking-state.tsx`、`app/src/lib/running-status.ts`。
- 队列/插话：`app/src/components/chat/queue-dock.tsx`、`app/src/app/session/[id].tsx`、`app/src/lib/state-updates.ts`、`app/src/lib/store.ts`、`plugin/src/dsh/bridge.mjs`。
- 发送/停止互斥：`app/src/components/chat/composer.tsx`（运行中有草稿时发送按钮，清空后恢复停止）。
- 顶部审批：`app/src/components/morphing-modal/`、`app/src/components/chat/approval-sheet.tsx`、`plugin/src/dsh/bridge.mjs`。
- 语音模型：`app/src/components/chat/voice-settings.tsx`、`app/src/lib/voice.ts`。
- 渐变边缘与性能：`app/src/components/common/blur-fade-edge.tsx`、`app/src/app/sessions.tsx`、`app/src/components/chat/chat-header.tsx`、`app/src/components/chat/keyboard-avoider.tsx`。
