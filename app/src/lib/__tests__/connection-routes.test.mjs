import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectionCandidates, getActiveVpnRoute, setActiveVpnRoute } from '../connection-routes.ts';

test('connection candidates prefer the active VPN URL for the same Host and keep LAN fallbacks', () => {
  const route = { hostId: 'host-a', vpnBaseUrl: 'http://10.67.0.18:8790', directBaseUrl: 'http://192.168.1.7:8790' };
  setActiveVpnRoute(route);
  try {
    assert.deepEqual(getActiveVpnRoute(), route);
    assert.deepEqual(connectionCandidates({
      hostId: 'host-a', baseUrl: 'http://192.168.1.7:8790', altBaseUrl: 'http://legacy.example:8790',
    }, getActiveVpnRoute()), ['http://10.67.0.18:8790', 'http://192.168.1.7:8790', 'http://legacy.example:8790']);
  } finally { setActiveVpnRoute(null); }
});

test('connection candidates ignore a VPN route for another or unknown Host', () => {
  const route = { hostId: 'host-a', vpnBaseUrl: 'http://10.67.0.18:8790', directBaseUrl: 'http://192.168.1.7:8790' };
  setActiveVpnRoute(route);
  try {
    assert.deepEqual(connectionCandidates({ hostId: 'host-b', baseUrl: 'http://192.168.2.7:8790' }, getActiveVpnRoute()), ['http://192.168.2.7:8790']);
    assert.deepEqual(connectionCandidates({ baseUrl: 'http://192.168.2.7:8790' }, getActiveVpnRoute()), ['http://192.168.2.7:8790']);
  } finally { setActiveVpnRoute(null); }
});

test('connection candidates keep saved order when no VPN route is active and remove duplicates', () => {
  assert.equal(getActiveVpnRoute(), null);
  assert.deepEqual(connectionCandidates({
    hostId: 'host-a', baseUrl: 'http://192.168.1.7:8790', altBaseUrl: 'http://192.168.1.7:8790',
  }, null), ['http://192.168.1.7:8790']);
  assert.deepEqual(connectionCandidates({ hostId: 'host-a', baseUrl: 'http://192.168.1.7:8790', altBaseUrl: 'http://backup.local:8790' }, null), [
    'http://192.168.1.7:8790', 'http://backup.local:8790',
  ]);
});
