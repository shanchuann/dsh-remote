/** WireGuard-compatible X25519 keys generated locally with Node's built-in crypto. */
import { generateKeyPairSync } from "node:crypto";
export const WG_PUBLIC_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
function rawBase64(value) { return Buffer.from(value, "base64url").toString("base64"); }
export function generateWireGuardKeyPair() {
  const { privateKey, publicKey } = generateKeyPairSync("x25519");
  return {
    privateKey: rawBase64(privateKey.export({ format: "jwk" }).d),
    publicKey: rawBase64(publicKey.export({ format: "jwk" }).x),
  };
}
export function isValidWireGuardPublicKey(value) { return typeof value === "string" && WG_PUBLIC_KEY_RE.test(value); }
