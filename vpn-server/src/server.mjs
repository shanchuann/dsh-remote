/** Standalone entrypoint. Put behind an HTTPS reverse proxy; do not expose raw HTTP publicly. */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { WireGuardControl } from "./control.mjs";
import { createControlHttpServer } from "./http.mjs";
import { WgCli } from "./wg-cli.mjs";
const env = process.env;
const endpoint = env.DSH_WG_ENDPOINT || "";
if (!endpoint.includes(":")) { console.error("DSH_WG_ENDPOINT must be host:port (e.g. 203.0.113.5:51820)"); process.exit(2); }
const stateFile = env.DSH_WG_STATE || "/var/lib/dsh-wg-control/state.json";
await mkdir(dirname(stateFile), { recursive: true });
const admin = new WgCli({ interfaceName: env.DSH_WG_INTERFACE || "wg0", binary: env.DSH_WG_BIN || "wg" });
const control = new WireGuardControl({
  admin, stateFile, endpoint, enrollmentToken: env.DSH_WG_ENROLL_TOKEN || undefined,
  serverAddress: env.DSH_WG_SERVER_ADDRESS || "10.67.0.1", prefixLength: Number(env.DSH_WG_SERVER_PREFIX || 16), mtu: Number(env.DSH_WG_MTU || 1420),
  logger: console
});
await control.init();
const http = createControlHttpServer({ control, logger: console });
const host = env.DSH_WG_LISTEN_HOST || "127.0.0.1";
const port = Number(env.DSH_WG_LISTEN_PORT || 8797);
http.listen(port, host, () => console.log("dsh-wg-control listening on http://" + host + ":" + port + " for " + endpoint));
const shutdown = () => http.close(() => process.exit(0));
process.on("SIGTERM", shutdown); process.on("SIGINT", shutdown);
