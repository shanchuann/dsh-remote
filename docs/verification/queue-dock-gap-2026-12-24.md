# Queue Dock 与输入框贴合修复（2026-12-24）

## 问题

0.1.29 的 Queue Dock 外层已有 12dp 负下边距，只抵消了 Composer 的 12dp 顶部内边距，令排队条底边恰好停在胶囊输入框圆角顶部的中点。输入框是 28dp 半径的大圆角，靠两侧的顶边向下弯，排队条（左右各比输入框窄 8dp）与它之间因此露出可见缝隙。

## 修复

- Queue Dock 外层下边距由 `-12dp` 调整为 `-22dp`（继续抵消 12dp 顶部间距，并额外向下嵌入输入框 10dp）。
- Queue Dock 内部增加 10dp 底部 padding，使被输入框覆盖的只有这块新增内边距，不会遮住行内文字或图标；行高和可点按区域保持不变。
- 选择 10dp 嵌入覆盖输入框在排队条左右边位置约 8.4dp 的圆角弧线；Queue Dock 底边平直无下边框，输入框绘制在更上层，两侧边框直接汇入胶囊轮廓，视觉上成为一体。

## 验证

| 项目 | 结果 |
|---|---|
| App tsc / ESLint | 0 error / 0 error |
| App 单测 | **176/176** 通过 |
| Host 插件 | 本批无 Host 改动，0.1.22 保持运行 |
| Android APK | `assembleRelease` BUILD SUCCESSFUL（3m24s）；`dist/dsh-remote-0.1.30-release.apk` 149,267,315 bytes，SHA-256 `5186d15a48c6ced95b31d5dbb6c6026479be6375988dec52020f1ecca040dc08`；`verify-apk.mjs` **19/19 PASS**；versionName 0.1.30 / versionCode 30；同签名 `fac61745…` |
| JS bundle | 4,691,980 bytes，SHA-256 `a2c76d0ae51a26833cd762af0317880f7eb1a8010859dcb9d4c67bdaceeb712f` |

备注：手机端实际视觉由用户安装 0.1.30 验收；几何关系按当前 28dp 胶囊半径与 24dp Queue Dock 边距计算。
