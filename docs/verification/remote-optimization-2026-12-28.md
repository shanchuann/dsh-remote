# 远程控制体验优化、计时同步与横屏全屏验证（2026-12-28）

- 对应发布：Android App **0.1.36**（versionCode 36），Host 插件 **0.1.27**。
- 自动化：App TypeScript、ESLint 通过，**187/187** 测试通过；Host 插件 **122/122** 测试通过。
- 构建：`tools/dev/build-apk.ps1 -Abis "x86_64,arm64-v8a"` 完成 `BUILD SUCCESSFUL`（8m 40s，包含 clean prebuild 与原生模块编译）；APK `verify-apk.mjs` **19/19 PASS**，详见 [release-0.1.36-apk.md](release-0.1.36-apk.md)。

## Host 0.1.27

- 新增 `GET /v1/screens/:id/cursor`：`capture.mjs` 通过独立输入 worker 的 `CURSOR <index>` 命令读取当前电脑指针相对所选显示器的局部坐标；`service.mjs` 校验后返回 `{ x, y }`。鉴权、未知显示器和非法响应沿用现有错误映射。
- 抓屏与输入拆分：抓屏（`LIST`/`CAPTURE`）使用抓屏 worker，输入（`CLICK`/`TYPE`/`KEY`/`DRAG`/`SCROLL`/`MOVE`/`BUTTON`/`WHEEL`/`CURSOR`）使用独立输入 worker；两者启动时均预热并执行 `LIST`，释放时一并销毁。
- 基准（`.recon/bench-screen-worker.mjs`）：连续抓屏平均 **224.1ms** / 最大 **432.8ms** 时，输入通道 `cursor` 往返平均 **0.9ms** / 最大 **1.2ms**（基线 0.4ms），输入请求不再排队等待整帧抓取。
- 新增 `plugin/test/screens.test.mjs` 用例覆盖 `/cursor` 鉴权、参数透传与响应；Host 测试 **122/122** 通过。

## Android App 0.1.36

### 指针映射与即时反馈

- 远程画面在前台、已连接且已选择显示器时顺序轮询 `screenCursor`，约每 140ms 一次；返回坐标不变时沿用旧 state，避免每次轮询触发整页重渲染；轮询异常时退避 1.5s。
- 预览中用圆形指针标记显示电脑鼠标位置，超出所选显示器范围时隐藏；点按、拖动、滚动会先乐观更新标记到操作位置，点击状态行先显示「正在发送点击…」。

### 「深度求索中」计时与电脑端同步

- 计时起点使用 Host `turn/start.time`，并用 SSE `hello.serverTime` 记录 Host 与设备的时钟差后换算到手机时钟；不再在每次重连时从手机本地当前时间重新计时。
- 长回合修复：真实会话的快照只含最近 60 条消息（498 条事件）时不含 `turn/start`，此前真机仍显示 26 秒而电脑端已约 17 分钟。现在从快照 `turnOutline` 中未完成回合的 `seq` 补取一条 `beforeSeq` 历史边界页，解析 `turn/start.time` 后保存；`getSession`、快照重建和实时事件都会更新，并按回合计时序号阻止过期查询覆盖新回合。
- 单元测试覆盖：边界时间解析、长回合快照、重连保留用时、过期请求不覆盖新回合（`running-status.test.mjs`、`reliability.test.mjs`）。
- 模拟器实测：同一运行中的长回合首次打开显示 **43分29秒**（与 Host 起始时间计算一致）；断网超过 60 秒并出现重连提示后恢复，显示 **45分58秒**，用时连续且与 Host 一致。

### 鲸鱼像素动画 2x

- `pixel-whale-atlas.png` 重新从官方 `breach-atlas` 生成：每帧 **384×216**（原 192×108），10 列×14 行，整图 3840×3024，文件 955,639 bytes；10 列布局保证宽度不超过 4096 纹理上限。
- 点阵半径与 alpha 以 2x 超采样重建；局部截图对比确认轮廓与点阵边缘比原 1x 图集清晰，未增加额外鲸鱼角色。
- 保持从第 0 帧播放到透明末帧（136）后停止，结束区域回到空白，再点按从第 0 帧重播；模拟器验证结束前后鲸鱼区域像素一致，无闪回。

### 动效与触感

- 远程键盘：按键按压缩放使用共享 `SPRING_PRESS`，点按带 `selectionAsync` 触感；键盘展开以 `FadeInDown` 渐入。
- 触摸板：单指/双指触摸显示跟随手指的 36dp 光斑与缩放弹簧，松手渐隐；点按发送 `selectionAsync` 触感。
- 远程画面点按：使用 `TapRipple` 扩散并渐隐的圆环替代静态圈，650ms 后移除。
- 项目列表：项目卡片按压缩放并带触感，展开会话列表使用 `FadeInDown` 渐入。
- 新增动效统一携带 `ReduceMotion.System`，遵循系统减少动态效果设置。

### 横屏全屏与刷新图标

- 引入 Expo SDK 58 兼容的 `expo-screen-orientation@~58.0.4`。进入全屏时锁定 `LANDSCAPE`，按安全区与所选显示器宽高比计算画面尺寸，隐藏状态栏与其他界面；预览保持比例不拉伸。
- 退出按钮先将方向恢复为 `PORTRAIT_UP` 再退出；系统返回键优先退出全屏；离开页面、失焦或卸载时同样恢复竖屏。
- 模拟器实测：竖屏 `1080×2400` 点击全屏后为横屏 `2400×1080`，画面按高度铺满；退出按钮和系统返回键均回到 `1080×2400` 且仍停留在远程控制页，未发生 JS 崩溃。20:9 手机显示 16:9 电脑画面时两侧保留黑边。
- 右上角原时钟图标实际是「立即重新抓取电脑当前画面」；已替换为循环箭头 `RefreshIcon`，保留「刷新屏幕画面」无障碍标签并补充提示。

## 环境与范围

- 自动化和模拟器检查使用 Windows Host（DSH Desktop 0.4.0-rc.1）与 Android 模拟器；Host 0.1.27 的光标接口与拆分 worker 先通过临时加载的本地源码验证，发布后桌面 profile 已从 npm 更新到 0.1.27：`/v1/health` pluginVersion 0.1.27，`GET /v1/screens/screen-0/cursor` 用临时配对设备实测返回 200，随后撤销临时设备，`WireGuardTunnel$dshwg` 保持 Running。
- 计时、动效与横屏全屏在相同源码的本地测试包上完成；正式 0.1.36 release APK 由 `build-apk.ps1` 重新 prebuild 构建，`verify-apk.mjs` 19/19 PASS，并在模拟器覆盖安装成功（versionName 0.1.36 / versionCode 36），复测横屏全屏（1080×2400 → 2400×1080）、退出恢复（→ 1080×2400）与刷新图标显示，无 JS 错误。
- 真机未单独复测；iOS 不在本项目发布范围。
