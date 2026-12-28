# 远程自定义键盘、触摸板和鲸鱼像素动画验证（2026-12-28）

## 交付范围

- **自定义遥控键盘**（`app/src/components/remote/remote-keyboard.tsx`）：按参考图的数字行、QWERTY 小写字母、标点和功能键布局实现。键位包括数字 1–0、q–p、a–;、z–.，以及 Tab、中/英、Shift、Bksp、Fn、Ctrl、Win、Alt、Space、←、→、Enter。
- Shift 切换字母大写和数字/标点符号标签（1→! 等）；Fn 把数字行切换为 F1–F10；Ctrl/Win/Alt/Shift/Fn 带高亮粘滞状态，下一次按键携带修饰后自动释放。普通文字 45ms 批处理为 `/type`，功能键与组合键按 Promise 队列顺序发 `/key`；含 Ctrl/Win/Alt 的字母/数字发送真实组合键。
- **中/英**：切换到手机系统输入法文本框，输入并发送后自动收起系统键盘返回自定义键盘。
- **触摸板**（`app/src/components/remote/touchpad.tsx`）：键盘下方空白区域作为触摸板。单指滑动按约 1.45 倍灵敏度发送相对位移 `/move`；点按发送当前光标 `/button left`；双指滑动累计 16px 一格发送 `/wheel`；双指轻点发送 `/button right`。移动请求合并为同一时刻一帧，避免 HTTP 队列堆积；触摸板以半透明鲸鱼动画为背景并带鼠标指针提示。
- **鲸鱼像素动画**（`app/src/components/remote/pixel-whale.tsx` + `app/assets/images/pixel-whale-atlas.png`）：移植 DSH 新对话界面的官方 `home-whale` 素材。从 `app.asar` 的 `breach-atlas.webp`（137 帧、12 列×12 行）按官方红/绿通道（半径/透明度）离屏重绘为 2304×1296 透明点阵图集；Reanimated 用 5.7 秒线性进度驱动帧位置，静息显示第 45 帧，点按鲸鱼或进入页面自动播放完整跃出序列，动画结束回到静息。展开键盘时作为触摸板背景。修复了初版图集纵向溢出问题（现在裁剪窗口严格等于单帧高度，不再露出相邻帧）。
- **参考图工具栏**：顶部四个图标（自定义键盘、刷新、重扫、设置）；画面下方操作行包括键盘收起（展开时）、全屏、粘贴手机剪贴板文字、拖拽条、电脑静音和快捷动作菜单（复制 Ctrl+C、粘贴 Ctrl+V、撤销 Ctrl+Z、全选 Ctrl+A、切换窗口 Alt+Tab、显示桌面 Win+D、提醒设置、操作说明）。全屏提供沉浸预览与退出按钮，Android 返回键可退出。
- **语音与提醒**：黑色「按住说话」条恢复参考图样式，本地语音转写核对气泡与上滑取消逻辑保留；提醒入口移至模式菜单与快捷菜单，原三开关抽屉保留。
- **Host 插件 0.1.26**：扩展 `/v1/screens/:id/key` 支持修饰键；新增 `/move`（相对光标移动）、`/button`（当前光标点击 left/right/middle）、`/wheel`（当前光标滚轮）；新增 `space/insert/pageup/pagedown/f1..f12/a-z/0-9` 及音量、媒体等按键。PowerShell worker 增加 `Send-KeyCombo`、`Send-Move`、`Send-Button`、`Send-Wheel`。
- **worker 启动修复**：扩展后的 PowerShell 脚本超过 Windows 命令行 `-EncodedCommand` 长度限制，改为写入每次启动临时 `.ps1` 文件并用 `-File` 启动，dispose 时删除；Host 测试不再出现 ENAMETOOLONG。

## 运行时验证（Android 模拟器 1080×2400，release APK 0.1.35，真实 Windows Host 0.1.26）

| 项目 | 结果 |
|---|---|
| 0.1.35 自定义键盘布局 | 截图确认数字行、QWERTY、Tab/中/英/Shift/Bksp/Fn/Ctrl/Win/Alt/Space/←/→/Enter 全部可见，触摸板位于键盘下方并填充剩余空间 |
| 普通字输入 | 点击预览内临时 TextBox 获得焦点后，点 a、s、d → Host 文件内容 `asd` |
| Shift 符号 | Shift+1 → 文本 `asd!` |
| Ctrl 修饰状态 | 点击 Ctrl 后按钮高亮；再按 a → App 状态 `已发送按键 ctrl+a` 且 Ctrl 高亮自动清除 |
| 触摸板 | 单指轻点触摸板 → App 状态 `触摸板：左键点击`；底部背景显示鲸鱼 |
| 鲸鱼像素动画 | 点按鲸鱼后连续截图 10 张，帧序列为跃起→拱身→水花→空白→静息，各帧不同；静息帧正确居中、单帧不串行 |
| 全屏 | 点击全屏进入仅画面/退出按钮预览；Android 返回键退出（最终构建将外层改为全黑铺满） |
| 无崩溃 | logcat 无 FATAL EXCEPTION / ReactNativeJS Error |
| Host worker | `Send-KeyCombo` 在临时输入窗口记录到 ControlKey ctrl=True、ShiftKey shift=True、C ctrl=True、F5；组合标志正确 |
| Host API 测试 | 新增 modifier/key 列表、move/button/wheel 正常、非法参数/未授权返回 400/401；Host 测试 122/122 |

## 限制与说明

- 截图中当前桌面正在显示用户浏览器页面，属于验证环境内容，不随发布包分发。
- 双指滑动/双指轻点依赖 Android 多点触摸；模拟器自动化通过 `adb input` 无法合成多指手势，因此该两项由类型检查、手势代码审查与 Host `/wheel` 单元测试覆盖，建议在实体手机复核。
- Ctrl+A 在临时 WinForms TextBox 中的选区替换语义受测试窗口影响，不作为失败；App 已确认修饰键状态和组合键发送反馈，Host worker 已确认 Ctrl/Shift 标志。
- 音量静音、剪贴板粘贴、快捷动作菜单与完整移植自 DSH 的点阵动画均在类型检查中；快捷菜单/剪贴板调用依赖真实手机剪贴板与音量状态，建议实机体验确认。
