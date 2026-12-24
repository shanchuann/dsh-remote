/** Resolve optional per-Host WireGuard control settings without putting secrets in code. */
import { readFile } from "node:fs/promises";
const nonEmpty = (value) => typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
export async function resolveVpnControlSettings({ configUrl, configToken, filePath, logger } = {}) {
  let controlUrl = nonEmpty(configUrl);
  let enrollToken = nonEmpty(configToken);
  if ((!controlUrl || !enrollToken) && typeof filePath === "string" && filePath.length > 0) {
    try {
      const parsed = JSON.parse(await readFile(filePath, "utf8"));
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        controlUrl ??= nonEmpty(parsed.controlUrl) ?? nonEmpty(parsed.vpnControlUrl);
        enrollToken = nonEmpty(configToken) ?? nonEmpty(parsed.enrollToken) ?? nonEmpty(parsed.vpnEnrollToken);
      }
    } catch (error) {
      if (error?.code !== "ENOENT") logger?.warn?.("dsh-remote: could not read VPN control settings: " + error.message);
    }
  }
  return { controlUrl, enrollToken };
}
