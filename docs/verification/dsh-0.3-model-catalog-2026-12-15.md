# DSH 0.3 模型目录兼容修复（2026-12-15）

## 问题

在 DSH 0.3.0-rc.2 上进入会话时，手机端加载模型目录会显示：

```text
Host 内部错误（model catalog failed: this.controller.modelCatalog is not a function）
```

`GET /v1/health` 显示运行版本为 `0.3.0-rc.2`。该版本的 `sessionController` 已不再提供 `modelCatalog()`；
模型目录改由 `@deepseek-ai/dsh-api-settings-controller` 的 `ModelController.catalog()`（`models` 命名空间）提供。
`DshBridge.modelCatalog()` 仍直接调用旧方法，抛出的 TypeError 被 `mapBridgeError()` 包装成 `internal`。

## 改动

- `DshBridge.modelCatalog()` 优先调用 `ctx.get('modelController').catalog()`。
- 保留 `sessionController.modelCatalog()` 回退分支，兼容旧版 DSH。
- 两个接口都不存在时抛出 `feature-unavailable`，不再泄漏 TypeError。
- 新增 `plugin/test/bridge-models.test.mjs`，覆盖 0.3 新接口、旧版回退和缺失能力三条路径。
- 插件版本升至 0.1.18。

## 验证

- `node --test plugin/test/bridge-models.test.mjs`：3/3 通过。
- `node plugin/test/run-all.mjs`：105/105 通过。
- 使用隔离的 `DSH_HOME=.testhome/dsh030` 和 `probe` profile，通过 DSH CLI 安装本轮 0.1.18 候选 tgz，启动真实 DSH 0.3.0-rc.2 Web 宿主（插件监听 127.0.0.1:8797）。
- `GET /v1/health` 返回 `pluginVersion: 0.1.18`、`dshVersion: 0.3.0-rc.2`。完成临时设备配对后，`GET /v1/models` 返回 **200**：

  ```json
  {"default":{"provider":"deepseek-official","model":"deepseek-flash"},"routableProviders":[],"groups":[],"failures":[]}
  ```

  隔离环境未配置模型提供方，`groups` 为空符合预期；接口本身已正常返回，不再抛 TypeError。`GET /v1/sessions?limit=2` 同时返回 200。
- 未对用户桌面 profile 做写入；上述真宿主检查使用临时 profile，检查完成后已停止该进程。

## 发布结果

`v0.1.18` 指向发布提交 `1f0b9fe4de96284dbbe2137d3ca1482c5553198f`。[GitHub Actions 运行 49519549713](https://github.com/shanchuann/dsh-remote/actions/runs/49519549713) 成功完成发布元数据检查、插件测试、npm trusted publishing 与 provenance。随后核对 npm 官方 registry：`latest` 为 **0.1.18**，包的 SHA-1 为 `71de2a61107916d1ebede41e5484542dcefb27dc`，与发布前 `npm pack` 的候选包一致。
