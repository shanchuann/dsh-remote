/** Minimal HTTP front for the WireGuard peer control service. */
import { createServer } from "node:http";
import { ControlError } from "./control.mjs";
export function createControlHttpServer({ control, logger, bodyLimit = 16 * 1024 }) {
  async function readBody(req) {
    const chunks = []; let size = 0;
    for await (const chunk of req) { size += chunk.length; if (size > bodyLimit) throw new ControlError(413, "invalid-argument", "request body too large"); chunks.push(chunk); }
    if (size === 0) return {};
    try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new ControlError(400, "invalid-argument", "body must be JSON"); }
  }
  const bearer = (req) => { const value = req.headers.authorization; return typeof value === "string" && /^Bearer\s+/i.test(value) ? value.replace(/^Bearer\s+/i, "").trim() : null; };
  const send = (res, status, body) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }); res.end(JSON.stringify(body)); };
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
      if (pathname === "/health" && req.method === "GET") return send(res, 200, control.info());
      if (pathname === "/v1/networks" && req.method === "POST") {
        const body = await readBody(req); const token = bearer(req);
        const result = await control.createNetwork({ ...body, ...(token === null ? {} : { enrollmentToken: token }) });
        return send(res, 201, result);
      }
      let match = /^\/v1\/networks\/([^/]+)$/.exec(pathname);
      if (match && req.method === "GET") return send(res, 200, await control.getNetwork(decodeURIComponent(match[1]), bearer(req)));
      if (match && req.method === "DELETE") return send(res, 200, await control.deleteNetwork(decodeURIComponent(match[1]), bearer(req)));
      match = /^\/v1\/networks\/([^/]+)\/devices$/.exec(pathname);
      if (match && req.method === "POST") return send(res, 200, await control.registerDevice(decodeURIComponent(match[1]), bearer(req), await readBody(req)));
      match = /^\/v1\/networks\/([^/]+)\/devices\/([^/]+)$/.exec(pathname);
      if (match && req.method === "DELETE") return send(res, 200, await control.removeDevice(decodeURIComponent(match[1]), bearer(req), decodeURIComponent(match[2])));
      throw new ControlError(404, "not-found", "unknown endpoint " + pathname);
    } catch (error) {
      if (!(error instanceof ControlError)) logger?.warn?.("wg-control: request failed: " + (error?.stack ?? error));
      const status = error instanceof ControlError ? error.status : 500;
      send(res, status, { error: { code: error instanceof ControlError ? error.code : "internal", message: error instanceof ControlError ? error.message : "internal error" } });
    }
  });
}
