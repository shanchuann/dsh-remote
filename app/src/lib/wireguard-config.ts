/** Pure WireGuard config builders (no React Native imports; exercised by node tests). */
import type { WireGuardPeer } from './types';

const WG_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const CIDR_RE = /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$|^[0-9a-fA-F:]+\/\d{1,3}$/;

export function isWireGuardKey(value: unknown): value is string {
  return typeof value === 'string' && WG_KEY_RE.test(value);
}

export function normalizeWireGuardPeer(value: unknown): WireGuardPeer | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const endpoint = typeof raw.endpoint === 'string' ? raw.endpoint.trim() : '';
  if (!endpoint || !endpoint.includes(':')) return null;
  if (!isWireGuardKey(raw.serverPublicKey)) return null;
  const address = typeof raw.address === 'string' ? raw.address.trim() : '';
  const hostAddress = typeof raw.hostAddress === 'string' ? raw.hostAddress.trim() : '';
  if (!IPV4_RE.test(address) || !IPV4_RE.test(hostAddress)) return null;
  const allowedIps = Array.isArray(raw.allowedIps) ? raw.allowedIps.filter((item): item is string => typeof item === 'string' && CIDR_RE.test(item)) : [];
  if (allowedIps.length === 0) return null;
  const prefixLength = typeof raw.prefixLength === 'number' && Number.isInteger(raw.prefixLength) && raw.prefixLength >= 1 && raw.prefixLength <= 32 ? raw.prefixLength : 32;
  const mtu = typeof raw.mtu === 'number' && Number.isInteger(raw.mtu) && raw.mtu >= 1280 && raw.mtu <= 1500 ? raw.mtu : 1420;
  return {
    endpoint, serverPublicKey: raw.serverPublicKey, address, prefixLength, allowedIps,
    ...(typeof raw.subnet === 'string' && CIDR_RE.test(raw.subnet) ? { subnet: raw.subnet } : {}),
    hostAddress, mtu,
  };
}

/** Text consumed by WireGuard's Config.parse on Android (and by wg-quick). */
export function buildWireGuardConfigText(privateKey: string, peer: WireGuardPeer): string {
  if (!isWireGuardKey(privateKey)) throw new Error('WireGuard 私钥格式不正确');
  const normalized = normalizeWireGuardPeer(peer);
  if (!normalized) throw new Error('Host 返回的 WireGuard 配置不完整');
  return [
    '[Interface]',
    'PrivateKey = ' + privateKey,
    'Address = ' + normalized.address + '/' + (normalized.prefixLength ?? 32),
    'MTU = ' + (normalized.mtu ?? 1420),
    '',
    '[Peer]',
    'PublicKey = ' + normalized.serverPublicKey,
    'Endpoint = ' + normalized.endpoint,
    'AllowedIPs = ' + normalized.allowedIps.join(', '),
    'PersistentKeepalive = 25',
    '',
  ].join('\n');
}

/** DSH Host URL reached after the peer is up. The public port is the same as the paired Host port. */
export function wireGuardHostBaseUrl(hostAddress: string, currentBaseUrl: string): string {
  if (!IPV4_RE.test(hostAddress)) throw new Error('WireGuard Host 地址无效');
  let port = '8790';
  try {
    const current = new URL(currentBaseUrl);
    port = current.port || (current.protocol === 'https:' ? '443' : '80');
  } catch { /* fall back to the default DSH Remote port */ }
  return 'http://' + hostAddress + (port === '80' ? '' : ':' + port);
}
