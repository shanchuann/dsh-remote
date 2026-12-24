import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWireGuardConfigText, normalizeWireGuardPeer, wireGuardHostBaseUrl } from '../wireguard-config.ts';

const SERVER_KEY = 'A'.repeat(43) + '=';
const CLIENT_KEY = 'B'.repeat(43) + '=';
const peer = {
  endpoint: '203.0.113.5:51820',
  serverPublicKey: SERVER_KEY,
  address: '10.67.0.19',
  prefixLength: 32,
  allowedIps: ['10.67.0.16/28'],
  subnet: '10.67.0.16/28',
  hostAddress: '10.67.0.18',
  mtu: 1420,
};

test('normalizeWireGuardPeer validates required fields and tolerates bad optional values', () => {
  assert.deepEqual(normalizeWireGuardPeer(peer), peer);
  assert.equal(normalizeWireGuardPeer(null), null);
  assert.equal(normalizeWireGuardPeer({ ...peer, serverPublicKey: 'not-a-key' }), null);
  assert.equal(normalizeWireGuardPeer({ ...peer, address: '999.0.0.1' }), null);
  assert.equal(normalizeWireGuardPeer({ ...peer, endpoint: 'missing-port' }), null);
  assert.equal(normalizeWireGuardPeer({ ...peer, allowedIps: ['bad'] }), null);
  const loose = normalizeWireGuardPeer({ ...peer, prefixLength: 999, mtu: 100 });
  assert.equal(loose?.prefixLength, 32);
  assert.equal(loose?.mtu, 1420);
});

test('buildWireGuardConfigText builds a split-tunnel wg-quick config using only a phone key', () => {
  const text = buildWireGuardConfigText(CLIENT_KEY, peer);
  assert.match(text, /\[Interface\]\nPrivateKey = B+=\nAddress = 10\.67\.0\.19\/32/);
  assert.match(text, /\[Peer\]\nPublicKey = A+=\nEndpoint = 203\.0\.113\.5:51820\nAllowedIPs = 10\.67\.0\.16\/28/);
  assert.match(text, /PersistentKeepalive = 25/);
  assert.equal(text.includes('0.0.0.0/0'), false);
  assert.throws(() => buildWireGuardConfigText('bad', peer), /私钥格式/);
});

test('wireGuardHostBaseUrl keeps the paired Host port when switching to the tunnel address', () => {
  assert.equal(wireGuardHostBaseUrl('10.67.0.18', 'http://192.168.1.5:8790'), 'http://10.67.0.18:8790');
  assert.equal(wireGuardHostBaseUrl('10.67.0.18', 'https://100.80.1.2'), 'http://10.67.0.18:443');
  assert.equal(wireGuardHostBaseUrl('10.67.0.18', 'http://192.168.1.5'), 'http://10.67.0.18');
  assert.throws(() => wireGuardHostBaseUrl('not-ip', 'http://192.168.1.5:8790'), /Host 地址/);
});
