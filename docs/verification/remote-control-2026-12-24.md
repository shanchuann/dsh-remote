# 远程控制界面重设计、点击交互与画面修复验证（2026-12-24）

## 本轮改动

### 依据参考图重排远程控制页（beUI）

- 项目页左滑仍进入 `/remote-display`；移除旧的 `ScreenTitle`、显示器横向药丸列表。
- 顶部品牌栏：左侧 `DSH Remote` 品牌字标（斜体），右侧 4 个 beUI `Button` 图标（键盘/操作说明、时钟/刷新当前帧、扫描/重新检测显示器、齿轮/设置）。
- 选择器行：左侧 beUI `Menu` 显示「触控 / 仅查看」模式；右侧 beUI `Menu` 选择显示器（`MenuRadioGroup` + `MenuRadioItem`，显示主/副屏及分辨率）；下拉均由达意 `Menu` 构建。
- 中间大画面卡片：圆角 20、黑色背景、按当前显示器宽高比布局（`aspectRatio`），取代固定容器。
- 画面下方操作行：左侧铃铛（触感反馈开关）、文件夹加号（刷新当前画面）；中间居中拖动条；右侧 beUI `Button`「回到底部」。
- 底部控制面板：大圆角 beUI 风格卡片，显示「点按屏幕控制电脑」、当前显示器摘要、状态标签（触控中/仅查看）、帮助文本、最后点击结果/错误提示及「暂停屏幕点击 / 开启屏幕点击」按钮。

### 远程点击交互

- Host 插件新增 `POST /v1/screens/:id/click`（需设备 token）body `{x,y,button?}`；`x/y` 为该显示器局部物理像素整数，`button` 默认 `left`（也支持 `right`/`middle`）。
- 新增能力 `capabilities.screenInput`（0.1.22+）；旧 Host 或未启用时页面仅查看并提示升级。
- 持久 PowerShell 工作进程新增 `CLICK <index> <x> <y> <button>` 命令，使用 `SetCursorPos` + `mouse_event` 发送鼠标按键；越界/无效参数返回 400，桌面不可控返回 409。
- App 用 `screenPointForTap` 纯函数把画面点击坐标按比例映射到物理像素并 clamp 到边缘；`onPress` 调 `actions.clickScreen`，显示触点圆环、成功文字、触感反馈与失败提示。
- 本机真实验证：在第二显示器创建临时 WinForms 按钮，按实际按钮中心坐标调用点击命令，按钮触发并写入成功标记（2026-12-24T14:03:47Z）；临时窗口已关闭。

### 闪烁与第二屏偏移修复

- **闪烁根因**：旧实现每秒更换单一 `<Image>` 的 `source` 查询串，加载期间当前画面清空重绘。新实现采用两个固定 `<Image>` 槽位双缓冲：只在隐藏槽加载完成 `onLoad` 后切换 `opacity`，当前可见槽从不清空；串行调度下一帧（加载完成后 900ms 请求下一帧），4s 无回调兜底；失败保留上一帧并显示重试提示。
- **第二屏偏左根因**：旧持久 PowerShell 仅调用 `SetProcessDPIAware()`（system DPI aware），在混合缩放多屏上 `Screen.AllScreens` 返回缩放过/偏移的边界（本机为 `x=2400,y=-265,2400×1350`），`CopyFromScreen` 从错误物理原点抓取。现在在加载 WinForms 前调用 `SetProcessDpiAwarenessContext(PER_MONITOR_AWARE_V2)`（失败才回退）。实测边界恢复为 `screen-0 1920×1080@0,0`、`screen-1 1920×1080@1920,-212`。
- 画面使用容器宽高比 = 显示器宽高比 + `resizeMode=contain`，切换第二屏按新的正确尺寸重新等比布局。

## 验证结果

| 项目 | 结果 |
|---|---|
| App tsc / ESLint | 0 error / 0 error |
| App 单测 | **176/176** 通过（新增 clickScreen 与 screenPointForTap 测试） |
| Host 插件单测 | **120/120** 通过（screens 测试新增 click/认证/参数边界） |
| 真实显示器枚举（修复后） | screen-0 1920×1080 @0,0；screen-1 1920×1080 @1920,-212 |
| 真实抓帧 | 两屏有效 JPEG；热身后约 100–340ms/帧 |
| 真实远程点击 | 第二屏临时 WinForms 按钮收到点击并写出标记；耗时路径 SetCursorPos + mouse_event 成功 |
| Android APK | `assembleRelease` BUILD SUCCESSFUL（3m48s）；`dist/dsh-remote-0.1.29-release.apk` 149,267,215 bytes，SHA-256 `b77343be3241790fd69c27dafb3da116b96ab86700fdb4b64cd357c8ffdd09fb`；`verify-apk.mjs` **19/19 PASS**；JS bundle 4,691,884 bytes，SHA-256 `b25e046b86ee23d53bbc8de42931edbcfce98dff4bb5fddeab4ed4b373933ff2`；versionCode 29 / 0.1.29；同 debug 证书 |
| 包内容确认 | JS 含「点按屏幕控制电脑」「触控中」「已点击」「screenInput」「/click」「screenPointForTap」等字符串；旧提示不在 |
| Host 插件 tgz | `dsh-remote-harness-0.1.22.tgz` 132,124 bytes，SHA-256 `6f19268f772006e7305e68a927597dffa68c4290f94b65769612a2e3b1997b27` |

## 备注

- 页面设计参考的是「Sharkode」截图；按用户要求沿用参考的布局结构与 beUI 风格，品牌字标使用 DSH Remote，不复制 Sharkode 商标。
- 本轮未能在真机截图验收；APK 编译与静态测试通过，Host 端真实抓帧/点击已验证。
