/** wg-quick-style text for the host's own Windows WireGuard tunnel. */
export function renderHostWireGuardConfig({ privateKey, address, server, subnet }) {
  if (typeof privateKey !== "string" || privateKey.length === 0) throw new Error("host WireGuard private key is missing");
  if (typeof address !== "string" || address.length === 0) throw new Error("host WireGuard address is missing");
  if (!server || typeof server.endpoint !== "string" || typeof server.publicKey !== "string") throw new Error("WireGuard server information is missing");
  return [
    "[Interface]",
    "PrivateKey = " + privateKey,
    "Address = " + address + "/32",
    "MTU = " + (Number.isFinite(server.mtu) ? server.mtu : 1420),
    "",
    "[Peer]",
    "PublicKey = " + server.publicKey,
    "Endpoint = " + server.endpoint,
    "AllowedIPs = " + subnet,
    "PersistentKeepalive = 25",
    ""
  ].join("\n");
}
