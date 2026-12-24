import test from "node:test";
import assert from "node:assert/strict";
import { describeApprovalRequest } from "../src/dsh/bridge.mjs";

test("DSH 0.3 approval requests keep toolName and localized displayReason", () => {
  assert.deepEqual(describeApprovalRequest({
    toolName: "pwsh",
    reason: "run command",
    displayReason: { en: "Run this command?", "zh-CN": "要运行这条命令吗？" }
  }), {
    tool: "pwsh",
    reason: "run command",
    displayReason: "要运行这条命令吗？"
  });
});

test("legacy string tool and displayReason shapes still map", () => {
  assert.deepEqual(describeApprovalRequest({ tool: "fs.edit", displayReason: "改文件" }), {
    tool: "fs.edit",
    reason: "approval required",
    displayReason: "改文件"
  });
  assert.deepEqual(describeApprovalRequest({}), { tool: "unknown", reason: "approval required", displayReason: null });
});
