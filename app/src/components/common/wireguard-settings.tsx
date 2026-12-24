import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { useRemoteStore } from '../../lib/store';
import {
  buildWireGuardConfigText,
  normalizeWireGuardPeer,
  wireGuardHostBaseUrl,
} from '../../lib/wireguard-config';
import {
  clearWireGuardProfile,
  connectEmbeddedWireGuard,
  disconnectEmbeddedWireGuard,
  loadOrCreateWireGuardKeyPair,
  prepareEmbeddedWireGuard,
  refreshWireGuard,
  saveWireGuardProfile,
  setWireGuardError,
  useWireGuard,
  wireGuardSupported,
  type WireGuardProfile,
} from '../../lib/wireguard';
import { AppButton } from './app-button';
import { SectionCard } from './screen';

function lastLine(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error ?? '');
  return text.split(/\n/).map((line) => line.trim()).filter(Boolean).slice(-1)[0] ?? 'WireGuard 操作失败';
}

/** One-tap embedded WireGuard for the currently paired Host (Android native tunnel). */
export function WireGuardSettings() {
  const host = useRemoteStore((state) => state.host);
  const connection = useRemoteStore((state) => state.connection);
  const actions = useRemoteStore((state) => state.actions);
  const phase = useWireGuard((state) => state.phase);
  const active = useWireGuard((state) => state.active);
  const nativeError = useWireGuard((state) => state.error);
  const profile = useWireGuard((state) => state.profile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const hostId = host?.hostId;
  const enabled = host?.capabilities?.wireguard === true && typeof hostId === 'string' && hostId.length > 0;
  const vpnBaseUrl = profile?.vpnBaseUrl;
  const usingVpnUrl = typeof vpnBaseUrl === 'string' && connection.baseUrl === vpnBaseUrl;

  useFocusEffect(useCallback(() => {
    if (!wireGuardSupported) return;
    void refreshWireGuard(hostId);
  }, [hostId]));

  const connect = useCallback(async () => {
    if (!wireGuardSupported) { setError('当前安装包不支持内置 WireGuard VPN'); return; }
    if (!hostId || !enabled) { setError('当前 Host 未启用动态 WireGuard 服务'); return; }
    setBusy(true);
    setError(undefined);
    try {
      const pairedBaseUrl = connection.baseUrl ?? profile?.directBaseUrl;
      if (!pairedBaseUrl) throw new Error('当前连接缺少 Host 地址');
      const directBaseUrl = profile && usingVpnUrl ? profile.directBaseUrl : pairedBaseUrl;
      const keys = await loadOrCreateWireGuardKeyPair(hostId);
      let peer = profile?.peer ? normalizeWireGuardPeer(profile.peer) : null;
      if (!peer) peer = await actions.requestWireGuardPeer(keys.publicKey, host?.name);
      if (!peer) throw new Error('Host 返回的 WireGuard 配置无效');
      const configText = buildWireGuardConfigText(keys.privateKey, peer);
      const granted = await prepareEmbeddedWireGuard();
      if (!granted) throw new Error('需要在系统提示中允许 VPN 连接');
      await connectEmbeddedWireGuard(configText);
      const vpnBaseUrl = profile?.vpnBaseUrl ?? wireGuardHostBaseUrl(peer.hostAddress, directBaseUrl);
      const nextProfile: WireGuardProfile = {
        hostId, peer, vpnBaseUrl, directBaseUrl,
        createdAt: profile?.createdAt ?? Date.now(),
      };
      await saveWireGuardProfile(nextProfile);
      if (connection.baseUrl !== vpnBaseUrl) {
        try {
          await actions.switchBaseUrl(vpnBaseUrl, directBaseUrl);
        } catch (switchError) {
          throw new Error('VPN 已建立，但无法通过私网连接 Host：' + lastLine(switchError));
        }
      }
    } catch (cause) {
      setError(lastLine(cause));
      if (!useWireGuard.getState().error) setWireGuardError(cause);
    } finally {
      setBusy(false);
    }
  }, [actions, connection.baseUrl, enabled, host, hostId, profile, usingVpnUrl]);

  const disconnect = useCallback(async () => {
    setBusy(true);
    setError(undefined);
    try {
      await disconnectEmbeddedWireGuard();
      if (profile && connection.baseUrl === profile.vpnBaseUrl) {
        try { await actions.switchBaseUrl(profile.directBaseUrl); }
        catch { setError('VPN 已断开；当前不在原局域网/Tailscale，重新连接 VPN 后才能访问 Host'); }
      }
    } finally { setBusy(false); }
  }, [actions, connection.baseUrl, profile]);

  const forget = useCallback(async () => {
    if (!hostId) return;
    setBusy(true); setError(undefined);
    try {
      await disconnectEmbeddedWireGuard();
      if (profile && connection.baseUrl === profile.vpnBaseUrl) {
        try { await actions.switchBaseUrl(profile.directBaseUrl); }
        catch { setError('VPN 配置已清除；原连接地址当前不可达，请重新配对'); }
      }
      await clearWireGuardProfile(hostId);
    } finally { setBusy(false); }
  }, [actions, connection.baseUrl, hostId, profile]);

  return (
    <SectionCard title="WireGuard 私网">
      {!wireGuardSupported ? (
        <Text className="py-1 text-sm leading-5 text-muted">当前安装包不支持内置 VPN（需要新版 Android APK）。</Text>
      ) : !enabled ? (
        <Text className="py-1 text-sm leading-5 text-muted">当前 Host 未启用动态 WireGuard 服务。更新并配置 Host 插件后重新配对即可使用。</Text>
      ) : (
        <View className="gap-3 py-1">
          <View className="flex-row items-center gap-2">
            <View className={'h-2 w-2 rounded-full ' + (active ? 'bg-success' : phase === 'error' ? 'bg-destructive' : 'bg-muted')} />
            <Text className="text-sm font-medium text-foreground">
              {active ? 'VPN 已连接' : busy || phase === 'preparing' || phase === 'connecting' ? '正在连接 VPN…' : 'VPN 未连接'}
            </Text>
            {profile ? <Text className="ml-auto text-xs text-muted">{profile.peer.address}</Text> : null}
          </View>
          <Text className="text-xs leading-5 text-muted">
            连接后使用独立密钥和私网地址访问这台 Host；不会接管普通上网流量。首次连接需要允许 Android 的 VPN 授权。
          </Text>
          {profile ? (
            <Text className="text-xs leading-5 text-muted">
              Host 私网地址：{profile.peer.hostAddress} · 网络 {profile.peer.allowedIps.join('、')}
            </Text>
          ) : null}
          {error || nativeError ? (
            <Text className="text-xs leading-5 text-destructive">{error ?? nativeError}</Text>
          ) : null}
          <View className="gap-2">
            {active ? (
              <AppButton variant="secondary" loading={busy} disabled={busy} onPress={() => void disconnect()}>断开 VPN</AppButton>
            ) : (
              <AppButton loading={busy} disabled={busy || !enabled} onPress={() => void connect()}>连接 VPN</AppButton>
            )}
            {profile && !active ? (
              <AppButton variant="ghost" disabled={busy} onPress={() => void forget()}>忘记此 VPN 配置</AppButton>
            ) : null}
          </View>
        </View>
      )}
    </SectionCard>
  );
}
