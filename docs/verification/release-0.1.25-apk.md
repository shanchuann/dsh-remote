# DSH Remote Android APK 构建验证报告

- 生成时间：2026-12-24T03:59:45.784Z
- APK：`D:\Code\dsh-remote\app\android\app\build\outputs\apk\release\app-release.apk`
- 大小：135.14 MB，SHA-256：`5377221f2d52ce6c0eba57bf1d9bb1065debe9c62e96145a02ded1d3f1338fee`
- 包名：`dev.dsh.remote`，版本：0.1.25（code 25）
- 启动 Activity：`dev.dsh.remote.MainActivity`
- 变体：release，JS bundle：assets/index.android.bundle ✅（4577920 bytes，sha256 226e1088f17335cf…）
- 明文 HTTP：android:usesCleartextTraffic = true ✅
- ABIs：arm64-v8a, x86_64；签名证书：unknown
- minSdk/targetSdk：24 / 36，badging native-code：arm64-v8a, x86_64
- 结果：**PASS** — pass 19 / fail 0 / warn 0

## 检查项

| # | 检查 | 结果 | 说明 |
|---|---|---|---|
| 1 | `apk.exists` | ✅ PASS | {"path":"D:\\Code\\dsh-remote\\app\\android\\app\\build\\outputs\\apk\\release\\app-release.apk","file":"app-release.apk","variant":"release"} |
| 2 | `apk.size` | ✅ PASS | {"bytes":141705190,"mb":135.14} |
| 3 | `apk.sha256` | ✅ PASS | {"sha256":"5377221f2d52ce6c0eba57bf1d9bb1065debe9c62e96145a02ded1d3f1338fee"} |
| 4 | `apk.aapt2-available` | ✅ PASS | {"aapt2":"D:\\Android\\Sdk\\build-tools\\37.0.0\\aapt2.exe"} |
| 5 | `apk.badging` | ✅ PASS | {"packageName":"dev.dsh.remote","versionName":"0.1.25","launchableActivity":"dev.dsh.remote.MainActivity","sdkVersion":"24","targetSdkVersion":"36","nativeCode":["arm64-v8a","x86_64"]} |
| 6 | `apk.package-name` | ✅ PASS | {"packageName":"dev.dsh.remote"} |
| 7 | `apk.launcher-activity` | ✅ PASS | {"launchableActivity":"dev.dsh.remote.MainActivity"} |
| 8 | `apk.contents` | ✅ PASS | {"totalEntries":1354,"dex":["classes.dex"]} |
| 9 | `apk.js-bundle` | ✅ PASS | {"present":true} |
| 10 | `apk.native-abis` | ✅ PASS | {"abis":["arm64-v8a","x86_64"]} |
| 11 | `apk.manifest-cleartext` | ✅ PASS | {"usesCleartextTraffic":true} |
| 12 | `apk.signature` | ✅ PASS | {"apksigner":"D:\\Android\\Sdk\\build-tools\\37.0.0\\apksigner.bat","signer":"unknown","debugCert":false} |
| 13 | `apk.extract` | ✅ PASS | {"extractDir":"D:\\Code\\dsh-remote\\tools\\verify\\.apk-extract"} |
| 14 | `apk.js-bundle-size` | ✅ PASS | {"bytes":4577920,"sha256":"226e1088f17335cfe88d47079d429de64e5e26b5d77443378e1efb424e732d56","expected":null} |
| 15 | `app.icon.resources` | ✅ PASS | {"names":["ic_launcher","ic_launcher_foreground","ic_launcher_monochrome","ic_launcher_round"],"densities":{"ic_launcher":["__id","mdpi","hdpi","xhdpi","xxhdpi","xxxhdpi","anydpi-v26"],"ic_launcher_foreground":["__id","mdpi","hdpi","xhdpi", |
| 16 | `app.icon.densities` | ✅ PASS | {"densities":["mdpi","hdpi","xhdpi","xxhdpi","xxxhdpi"]} |
| 17 | `app.icon.adaptive-xml` | ✅ PASS | {"file":"res/BW.xml","foregroundRef":"0x7f0f0001","monochromeRef":"0x7f0f0002"} |
| 18 | `app.icon.deepseek-foreground` | ✅ PASS | {"foregroundHash":"a8bc5874524038b1e11a2229d1d07729867b5c3fe4bf3a771119844d2e8420bf","monochromeHash":"a8bc5874524038b1e11a2229d1d07729867b5c3fe4bf3a771119844d2e8420bf","foregroundEqualsMonochrome":true,"extractedTo":"D:\\Code\\dsh-remote\\ |
| 19 | `app.icon.monochrome-alpha-mask` | ✅ PASS | {"monochromeHash":"a8bc5874524038b1e11a2229d1d07729867b5c3fe4bf3a771119844d2e8420bf","identicalToForeground":true,"note":"themed icon uses alpha mask; identical fg/mono accepted per Lead"} |

## 图标资源

- 提取的图标（可直接打开检查 deepseek 图形）：`D:\Code\dsh-remote\tools\verify\.apk-icons\foreground-xxxhdpi.webp`、`D:\Code\dsh-remote\tools\verify\.apk-icons\monochrome-xxxhdpi.webp`、`D:\Code\dsh-remote\tools\verify\.apk-icons\round-xxxhdpi.webp`、`D:\Code\dsh-remote\tools\verify\.apk-icons\launcher-xxxhdpi.webp`
- foreground SHA-256：`a8bc5874524038b1e11a2229d1d07729867b5c3fe4bf3a771119844d2e8420bf`
- monochrome SHA-256：`a8bc5874524038b1e11a2229d1d07729867b5c3fe4bf3a771119844d2e8420bf`（与 foreground 相同；Android 13 主题图标用 alpha 蒙版自行着色，按约定可接受）

## APK 内容摘要

- 条目总数：1354
- dex：classes.dex
- mipmap launcher 图标：undefined 个
